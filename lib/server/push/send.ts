import "server-only";
import { createHash, type KeyObject } from "node:crypto";
import { PUSH_RETRY } from "@/lib/config/limits";
import { inDnd, pushMessage, readPrefs, targetUrl } from "@/lib/data/notifyRules";
import { pushEndpointOk, pushServiceOf } from "@/lib/data/pushEndpoint";
import type { PushTestView } from "@/lib/data/types";
import { PUSH_TEXT } from "@/lib/text/notify";
import type { Db } from "../db";
import { describeError } from "../handle";
import { fillItems, toNotification } from "../notify/items";
import { viewersOf } from "../notify/viewers";
import { readSecret } from "../secrets";
import { encryptPayload, vapidAuth, vapidKey } from "./webpush";

/**
 * 기기 알림 보내기(웹 푸시 · 백엔드 B13 · D8 4-5 · 실험 24 ~ 26).
 *
 * 차례(받는 사람 한 명마다):
 *   ① 그 사람의 가장 새 안 읽은 알림 — **지금도 볼 수 있나**를 알림 창과 같은 함수로 다시 봐요(못 보게 됐으면 안 보냄 — D7 S10)
 *   ② 기기 — **로그인 줄이 살아 있는** 기기만(로그아웃 · 비밀번호 바꿈 · 내보내짐 · 로그인이 끝남 = 0 · S9 · X1-14)
 *   ③ 방해 금지 시간이면 보내지 않고 세어 둬요(held) → 끝난 뒤 처음 보내는 알림에 "방해 금지 동안 알림 N개"(실험 26 · Z39)
 *   ④ 글 = 홈 이름 · 무슨 일만(제목 · 닉네임 · 내용 0 — D8 15장 ④ · S10) → 기기마다 암호로 잠가(RFC 8291) 보내요
 *   ⑤ 서비스가 "이제 없는 기기"(404 · 410)라고 하면 그 줄을 지워요 · 정해진 서비스 주소가 아니면 보내지 않아요(Z39)
 *   ⑥ 연결이 끊기거나 429 · 5xx면 짧게 쉬고 두 번까지 다시 보내요(PUSH_RETRY · 같은 Topic이라 폰에는 하나만) — 403 · 404 · 410은 다시 안 보냄
 *   ⑦ 받는 사람 한 명마다 **기록 한 줄**(29 문서 4장 3번): `[push] role=owner devices=1 sent=1 gone=0 failed=0 answers=google:201 tries=1 ms=120` ·
 *      안 보냈으면 `[push] role=owner skip=no_device ms=8`. 기기 주소 · 사람 이름과 번호 · 글 내용은 적지 않아요(서비스 이름 · 숫자 · 역할만).
 * 기기 알림은 늦거나 빠질 수 있어요 — 종 모양 목록이 늘 정답이에요(D8 4-5 "못 믿는 점").
 */

type Raw = Record<string, unknown>;

/** 기기 알림 서비스에 한 번 보내기 — 시험은 가짜 길을 끼워요(작업 공간 · 자동 시험은 바깥 서비스에 닿지 않아요) */
export type PushTransport = (endpoint: string, init: { headers: Record<string, string>; body: Uint8Array }) => Promise<{ status: number }>;

/** 기기 알림에 붙는 아이콘 — 홈 화면 아이콘과 같은 그림(lib/server/appIcon.tsx) */
export const PUSH_ICON = "/api/app-icon/192.png";
/** 기다리는 끝(밀리초) — 서비스가 늦어도 서버 시간을 오래 붙잡지 않게 */
export const PUSH_TIMEOUT_MS = 8000;
/** 기기가 꺼져 있을 때 서비스가 들고 있는 시간(초) — 하루 */
export const PUSH_TTL_SEC = 86_400;

const httpTransport: PushTransport = async (endpoint, init) => {
  const res = await fetch(endpoint, { method: "POST", headers: init.headers, body: init.body as BodyInit, redirect: "manual", signal: AbortSignal.timeout(PUSH_TIMEOUT_MS) });
  await res.arrayBuffer().catch(() => undefined);
  return { status: res.status };
};
let transport: PushTransport = httpTransport;
/** 시험용: 보내는 길을 바꿔 끼워요(null = 진짜 길로) */
export function _setPushTransportForTests(t: PushTransport | null): void {
  transport = t ?? httpTransport;
}

/** 건너뛴 까닭 — none = 안 읽은 알림이 없음 · unseen = 이제 볼 수 없는 것 · no_device = 살아 있는 로그인에 매인 기기가 없음 · no_keys = 서버의 열쇠가 없음 */
export type PushSkip = "none" | "unseen" | "no_device" | "no_keys";
export type PushResult = { to: string; sent: number; gone: number; failed: number; held: boolean; skipped?: PushSkip };

type LogLine = (line: string) => void;
/** 기록 한 줄 — 잘 간 것은 보통 기록 · 안 간 것은 오류 기록으로(서버 기록에서 골라 보기 쉽게) */
const sayTo =
  (log: LogLine | undefined) =>
  (line: string, bad = false): void =>
    (log ?? (bad ? console.error : console.info))(line);

type Device = { endpoint: string; p256dh: string; auth: string };
const deviceOf = (d: Raw): Device => ({ endpoint: d.endpoint as string, p256dh: d.p256dh as string, auth: d.auth as string });
type Letter = { title: string; body: string; url: string; tag: string };
/** 기기 하나에 보낸 답 — status = 서비스가 준 숫자(못 닿았으면 null) · why = 못 닿은 까닭의 짧은 이름 · tries = 보낸 횟수 */
type Answer = { status: number | null; why: string | null; tries: number };

/** 오류의 짧은 이름만(ECONNRESET · TimeoutError …) — 오류 글에는 주소가 섞일 수 있어서 안 써요 */
function shortWhy(err: unknown): string {
  const e = (err ?? {}) as { name?: unknown; code?: unknown; cause?: { code?: unknown; name?: unknown } | null };
  for (const x of [e.cause?.code, e.code, e.cause?.name, e.name]) if (typeof x === "string" && /^[A-Za-z0-9_]{2,40}$/.test(x)) return x;
  return "unknown";
}

const isGone = (a: Answer) => a.status === 404 || a.status === 410;
const isSent = (a: Answer) => a.status !== null && a.status >= 200 && a.status < 300;
/** 다시 보내 볼 만한 답인가 — 못 닿음 · 너무 많이 보냄(429) · 서비스 쪽 고장(5xx)만 */
const worthAgain = (a: Answer) => a.status === null || a.status === 429 || a.status >= 500;

/** 기기 하나에 보내기 — 글을 그 기기의 열쇠로 잠그고 · 서명하고 · (끊기면) 다시 보내요. 알림과 시험 알림이 같은 길을 써요 */
async function deliver(d: Device, letter: Letter, v: { key: KeyObject; pub: string; origin: string; now: Date }): Promise<Answer> {
  let headers: Record<string, string>;
  let body: Uint8Array;
  try {
    const plaintext = Buffer.from(JSON.stringify({ t: letter.title, b: letter.body, u: letter.url, g: tagOf(letter.tag), i: PUSH_ICON }), "utf8");
    body = encryptPayload({ p256dh: d.p256dh, auth: d.auth, plaintext });
    headers = {
      Authorization: vapidAuth(d.endpoint, v.key, v.pub, v.origin, v.now),
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      TTL: String(PUSH_TTL_SEC),
      // 급함 = 화면이 꺼져 쉬는 폰에도 바로(보통이면 폰이 깨어날 때까지 서비스가 미룰 수 있어요 — RFC 8030 5.3 · 29 문서 4장 1번)
      Urgency: "high",
      Topic: tagOf(letter.tag),
    };
  } catch {
    return { status: null, why: "encrypt", tries: 0 }; // 기기 열쇠가 망가짐 — 다시 해도 같아서 안 보내요
  }
  for (let i = 0; ; i++) {
    let a: Answer;
    try {
      a = { status: (await transport(d.endpoint, { headers, body })).status, why: null, tries: i + 1 };
    } catch (err) {
      a = { status: null, why: shortWhy(err), tries: i + 1 };
    }
    const wait = retryWaits[i];
    if (!worthAgain(a) || wait === undefined) return a;
    await new Promise((ok) => setTimeout(ok, wait));
  }
}
let retryWaits: readonly number[] = PUSH_RETRY.waitsMs;
/** 시험용: 다시 보내기까지 쉬는 시간(null = 진짜 값) */
export function _setPushWaitsForTests(ms: readonly number[] | null): void {
  retryWaits = ms ?? PUSH_RETRY.waitsMs;
}

/** 기록에 적을 답들 — 서비스 이름과 숫자(또는 짧은 까닭)만 */
const answersText = (list: readonly { d: Device; a: Answer }[]) => `answers=${list.map((x) => `${pushServiceOf(x.d.endpoint)}:${x.a.status ?? x.a.why}`).join(",")} tries=${list.map((x) => x.a.tries).join(",")}`;

/** 받는 사람들에게 기기 알림(저장이 끝난 뒤 · 답을 보낸 뒤에 — 문의 ctx.later) */
export async function sendPushes(db: Db, toIds: readonly string[], opts: { origin: string; now?: Date; log?: LogLine }): Promise<PushResult[]> {
  const now = opts.now ?? new Date();
  const say = sayTo(opts.log);
  const out: PushResult[] = [];
  const [pub, priv] = await Promise.all([readSecret(db, "vapid_public"), readSecret(db, "vapid_private")]);
  if (!pub || !priv) {
    say("[push] skip=no_keys", true);
    return toIds.map((to) => ({ to, sent: 0, gone: 0, failed: 0, held: false, skipped: "no_keys" }));
  }
  const key = vapidKey(pub, priv);
  const [home] = (await db`select name from app.home_public limit 1`) as unknown as Raw[];
  const homeName = (home?.name as string | undefined) ?? "";
  const viewers = await viewersOf(db, toIds);
  // 보내기는 사람마다 따로 기다려요 — 한 사람의 기기가 늦거나 다시 보내는 중이어도 다음 사람의 알림이 밀리지 않게
  const jobs: Promise<void>[] = [];
  for (const to of new Set(toIds)) {
    const r: PushResult = { to, sent: 0, gone: 0, failed: 0, held: false };
    out.push(r);
    const v = viewers.get(to);
    const started = performance.now();
    const line = (what: string, bad = false) => say(`[push] role=${v?.role ?? "none"} ${what} ms=${Math.round(performance.now() - started)}`, bad);
    const broke = (err: unknown) => say(`[push] failed ${describeError(err)}`, true);
    const skip = (why: PushSkip) => {
      r.skipped = why;
      line(`skip=${why}`);
    };
    try {
      // ② 살아 있는 로그인에 매인 기기만(정해진 서비스 주소만)
      const devices = ((await db`
        select d.endpoint, d.p256dh, d.auth from app.push_devices d
          join app.sessions s on s.token_hash = d.session_hash and s.member_id = d.member_id and s.expires_at > ${now}::timestamptz
         where d.member_id = ${to}
         order by d.added_at`) as unknown as Raw[]).filter((d) => pushEndpointOk(d.endpoint)).map(deviceOf);
      if (!devices.length) {
        skip("no_device");
        continue;
      }
      // ① 가장 새 안 읽은 알림 · 지금도 볼 수 있나
      const [row] = (await db`select * from app.notifications where to_id = ${to} and read_at is null order by created_at desc, id desc limit 1`) as unknown as Raw[];
      if (!row || !v) {
        skip("none");
        continue;
      }
      const n = toNotification(row);
      const [item] = await fillItems(db, v, [n]);
      if (!item || item.gone) {
        skip("unseen");
        continue;
      }
      // ③ 방해 금지 — 세어 두고 끝
      const [p] = (await db`select kinds, site, dnd, held from app.notify_prefs where member_id = ${to}`) as unknown as Raw[];
      const prefs = readPrefs(p);
      if (inDnd(prefs.dnd, now)) {
        // 시각은 홈의 시간대 처음 값으로(화면의 날 세기 · 디데이와 같은 기준 — D10-B11 175)
        await db`
          insert into app.notify_prefs (member_id, held, updated_at) values (${to}, 1, ${now}::timestamptz)
          on conflict (member_id) do update set held = app.notify_prefs.held + 1`;
        r.held = true;
        line("skip=dnd");
        continue;
      }
      const held = Number(p?.held ?? 0);
      if (held > 0) await db`update app.notify_prefs set held = greatest(held - ${held}, 0) where member_id = ${to}`;
      // ④ 글(홈 이름 · 무슨 일만)
      const msg = pushMessage(homeName, { kind: item.kind, count: item.count, pct: item.pct, to: item.to, group: n.group_key, world: n.ref_kind === "room" ? item.title : null }, held);
      const send = async () => {
        const list = await Promise.all(devices.map(async (d) => ({ d, a: await deliver(d, msg, { key, pub, origin: opts.origin, now }) })));
        for (const { d, a } of list) {
          if (isSent(a)) r.sent++;
          else if (isGone(a)) {
            // ⑤ 그 기기는 이제 안 받아요 — 줄을 지워요(그 사람 것만)
            r.gone++;
            await db`delete from app.push_devices where endpoint = ${d.endpoint} and member_id = ${to}`;
          } else r.failed++;
        }
        line(`devices=${devices.length} sent=${r.sent} gone=${r.gone} failed=${r.failed} ${answersText(list)}`, r.sent < devices.length);
      };
      jobs.push(send().catch(broke));
    } catch (err) {
      broke(err);
    }
  }
  await Promise.all(jobs);
  return out;
}

/**
 * 시험 알림 — 제어판의 [시험 알림 보내기](주인만 · 권한과 횟수는 문이 봐요 · 29 문서 4장 5번).
 * **지금 이 로그인에 매인 이 기기 하나로만** 보내고 서비스의 답을 돌려줘요. 진짜 알림과 같은 길(deliver)이라 답도 같아요.
 * 방해 금지 시간이어도 보내요(지금 눌러서 보는 것이라서). 종 모양에는 아무것도 안 생겨요.
 */
export async function sendTestPush(db: Db, to: { memberId: string; sessionHash: string; endpoint: string | null }, opts: { origin: string; now: Date; log?: LogLine }): Promise<PushTestView> {
  const say = sayTo(opts.log);
  const [row] = (await db`
    select d.endpoint, d.p256dh, d.auth from app.push_devices d
      join app.sessions s on s.token_hash = d.session_hash and s.member_id = d.member_id and s.expires_at > ${opts.now}::timestamptz
     where d.member_id = ${to.memberId} and d.session_hash = ${to.sessionHash} and d.endpoint = ${to.endpoint ?? ""}`) as unknown as Raw[];
  const [pub, priv] = await Promise.all([readSecret(db, "vapid_public"), readSecret(db, "vapid_private")]);
  if (!row || !pushEndpointOk(row.endpoint) || !pub || !priv) {
    say(`[push] test skip=${row ? "no_keys" : "no_device"}`);
    return { state: "off" };
  }
  const d = deviceOf(row);
  const [home] = (await db`select name from app.home_public limit 1`) as unknown as Raw[];
  const letter = { title: (home?.name as string | undefined) ?? "", body: PUSH_TEXT.test, url: targetUrl({ t: "admin", section: "trash", tab: "ver" }), tag: "push_test" };
  const a = await deliver(d, letter, { key: vapidKey(pub, priv), pub, origin: opts.origin, now: opts.now });
  if (isGone(a)) await db`delete from app.push_devices where endpoint = ${d.endpoint} and member_id = ${to.memberId}`;
  say(`[push] test ${answersText([{ d, a }])}`, !isSent(a));
  return { state: isSent(a) ? "ok" : isGone(a) ? "gone" : a.status === null ? "unreached" : "refused", service: pushServiceOf(d.endpoint), status: a.status, why: a.why, tries: a.tries };
}

/** 같은 자리의 알림을 서비스 · 기기가 하나로 바꿔 끼우는 표(Topic · tag — 32자 · 내용 없는 지문) */
export function tagOf(group: string): string {
  return createHash("sha256").update(`v2push\n${group}`).digest("base64url").slice(0, 32);
}

/* ── 문 안에서 차례에 넣기 ─────────────────────────────────── */

type Queue = { to: Set<string>; origin: string };
const queues = new WeakMap<object, Queue>();

/** 우리 홈의 주소(보내는 사람 표시의 sub — https://<호스트>) */
export function originOf(headers: Headers): string {
  const host = (headers.get("x-forwarded-host") ?? headers.get("host") ?? "localhost").split(",")[0]!.trim().toLowerCase();
  return `https://${host}`;
}

/**
 * 이 문이 만든 알림의 받는 사람을 기기 알림 차례에 넣어요 — 문 하나에 보내기는 한 번(저장이 끝난 뒤 · 답을 보낸 뒤 · ctx.later).
 * 문이 거절 · 오류로 끝나면 보내지 않아요(알림도 없던 일이라서).
 */
export function queuePush(ctx: { headers: Headers; now: Date; later(fn: (db: Db) => Promise<void>): void }, to: readonly string[]): void {
  let q = queues.get(ctx);
  if (!q) {
    const fresh: Queue = { to: new Set(), origin: originOf(ctx.headers) };
    queues.set(ctx, fresh);
    q = fresh;
    ctx.later(async (db) => {
      await sendPushes(db, [...fresh.to], { origin: fresh.origin, now: new Date() });
    });
  }
  for (const id of to) q.to.add(id);
}
