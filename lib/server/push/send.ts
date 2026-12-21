import "server-only";
import { createHash } from "node:crypto";
import { inDnd, pushMessage, readPrefs } from "@/lib/data/notifyRules";
import { pushEndpointOk } from "@/lib/data/pushEndpoint";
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

export type PushResult = { to: string; sent: number; gone: number; held: boolean; skipped?: "none" | "unseen" | "no_device" | "no_keys" };

/** 받는 사람들에게 기기 알림(저장이 끝난 뒤 · 답을 보낸 뒤에 — 문의 ctx.later) */
export async function sendPushes(db: Db, toIds: readonly string[], opts: { origin: string; now?: Date; log?: (line: string) => void }): Promise<PushResult[]> {
  const now = opts.now ?? new Date();
  const log = opts.log ?? console.error;
  const out: PushResult[] = [];
  const [pub, priv] = await Promise.all([readSecret(db, "vapid_public"), readSecret(db, "vapid_private")]);
  if (!pub || !priv) return toIds.map((to) => ({ to, sent: 0, gone: 0, held: false, skipped: "no_keys" }));
  const key = vapidKey(pub, priv);
  const [home] = (await db`select name from app.home_public limit 1`) as unknown as Raw[];
  const homeName = (home?.name as string | undefined) ?? "";
  const viewers = await viewersOf(db, toIds);
  for (const to of new Set(toIds)) {
    const r: PushResult = { to, sent: 0, gone: 0, held: false };
    out.push(r);
    try {
      // ② 살아 있는 로그인에 매인 기기만(정해진 서비스 주소만)
      const devices = ((await db`
        select d.endpoint, d.p256dh, d.auth from app.push_devices d
          join app.sessions s on s.token_hash = d.session_hash and s.member_id = d.member_id and s.expires_at > ${now}::timestamptz
         where d.member_id = ${to}
         order by d.added_at`) as unknown as Raw[]).filter((d) => pushEndpointOk(d.endpoint));
      if (!devices.length) {
        r.skipped = "no_device";
        continue;
      }
      // ① 가장 새 안 읽은 알림 · 지금도 볼 수 있나
      const [row] = (await db`select * from app.notifications where to_id = ${to} and read_at is null order by created_at desc, id desc limit 1`) as unknown as Raw[];
      const v = viewers.get(to);
      if (!row || !v) {
        r.skipped = "none";
        continue;
      }
      const n = toNotification(row);
      const [item] = await fillItems(db, v, [n]);
      if (!item || item.gone) {
        r.skipped = "unseen";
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
        continue;
      }
      const held = Number(p?.held ?? 0);
      if (held > 0) await db`update app.notify_prefs set held = greatest(held - ${held}, 0) where member_id = ${to}`;
      // ④ 글(홈 이름 · 무슨 일만)
      const msg = pushMessage(homeName, { kind: item.kind, count: item.count, pct: item.pct, to: item.to, group: n.group_key, world: n.ref_kind === "room" ? item.title : null }, held);
      const plaintext = Buffer.from(JSON.stringify({ t: msg.title, b: msg.body, u: msg.url, g: tagOf(msg.tag), i: PUSH_ICON }), "utf8");
      await Promise.all(
        devices.map(async (d) => {
          const endpoint = d.endpoint as string;
          try {
            const body = encryptPayload({ p256dh: d.p256dh as string, auth: d.auth as string, plaintext });
            const res = await transport(endpoint, {
              headers: {
                Authorization: vapidAuth(endpoint, key, pub, opts.origin, now),
                "Content-Encoding": "aes128gcm",
                "Content-Type": "application/octet-stream",
                TTL: String(PUSH_TTL_SEC),
                Urgency: "normal",
                Topic: tagOf(msg.tag),
              },
              body,
            });
            if (res.status === 404 || res.status === 410) {
              // ⑤ 그 기기는 이제 안 받아요 — 줄을 지워요(그 사람 것만)
              await db`delete from app.push_devices where endpoint = ${endpoint} and member_id = ${to}`;
              r.gone++;
            } else if (res.status >= 200 && res.status < 300) r.sent++;
            else log(`[push] status=${res.status} host=${new URL(endpoint).hostname}`);
          } catch (err) {
            log(`[push] failed host=${new URL(endpoint).hostname} ${describeError(err)}`);
          }
        }),
      );
    } catch (err) {
      log(`[push] failed ${describeError(err)}`);
    }
  }
  return out;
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
