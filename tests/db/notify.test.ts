import { createDecipheriv, createECDH, createHmac, randomBytes } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PUSH_DEVICES, PUSH_RETRY, PUSH_TEST } from "@/lib/config/limits";
import { runDaily } from "@/lib/data/fake/notify";
import { FAKE_POST_PASSWORD } from "@/lib/data/fake/seed";
import { _resetAllForTests, getDb, mutate, setSession } from "@/lib/data/fake/store";
import type { NotifyItem, NotifyPage, PushTestView } from "@/lib/data/types";
import { dailyCalendarNotes } from "@/lib/server/notify/daily";
import { _setHashCostForTests } from "@/lib/server/password";
import { _setPushTransportForTests, _setPushWaitsForTests, sendPushes, type PushTransport } from "@/lib/server/push/send";
import { todayKey } from "@/lib/widgets/ddayMath";
import { SHEET } from "../access/sheet";
import type { Person } from "../access/types";
import { BUDGET, KB, doorMeter, overBudget } from "../budget/meter";
import { PERSON_ID } from "../seed/people";
import { SEED_HASH_LOGN, delegatesOf } from "../seed/seedDb";
import { LOGIN, PW, browserKit, fake, fakeAs, restoreDb, snapshotDb, type Browser, type R, type Snap } from "./browser";
import { connect } from "./helpers";

/**
 * 정답지 — B13(알림 · 알림 설정 · 기기 알림 기기 · 알림 만들기 · 기기 알림 보내기)의 줄을 **서버 문**(api)과 **가짜 문**(fake)에 해 봐요.
 *
 * - via에 fake가 있는 줄은 같은 일을 가짜 문에도 하고 **답이 같은지** 견줘요(25 문서 2장 2번). 새로 생긴 알림 번호 · 때는 두 문이 다르게 지어서 빼고 견줘요.
 * - 기기 알림은 바깥 서비스에 닿지 않게 **보내는 길을 바꿔 끼워**(PushTransport) 받은 몸을 기기의 열쇠로 풀어 봐요(RFC 8291 — 진짜 기기가 하는 일과 같음).
 * - 가짜 문의 "날마다 도는 일 흉내"(종 모양을 열 때 하루 한 번)는 오늘 이미 돈 것으로 둬요(서버는 B14의 날마다 도는 길이 해요 — 두 문을 같은 처음 모습으로).
 * - 줄마다 해 보는 일은 아래 PROBES에(표를 직접 읽는 inner 줄 G11은 inner.test.ts). B13에서 켠 줄이 여기 없으면 떨어져요.
 */
const sql = connect(12);
_setHashCostForTests(SEED_HASH_LOGN);
let metering: ReturnType<typeof doorMeter> | null = null;
const { Browser } = browserKit(sql, () => metering);

type Spec = "all" | "none" | `only:${string}` | `except:${string}`;
const DENY = { ok: false, error: "forbidden" };
const bad = (...fields: string[]) => ({ ok: false, error: "invalid", fields });
const GUESTY = ["guest", "pending", "rejected", "left"] as const;
const PAGE = { page: 1, per: 6 };
const ORIGIN = "https://home.test";

/** 견줄 때 빼는 칸 — 새로 지은 번호 · 때(두 문이 다르게 지어요) */
const NEW = new Set(["id", "at", "created_at"]);
function norm(x: unknown, drop: ReadonlySet<string> = new Set()): unknown {
  if (Array.isArray(x)) return x.map((v) => norm(v, drop));
  if (x && typeof x === "object")
    return Object.fromEntries(
      Object.entries(x as Record<string, unknown>)
        .filter(([k, v]) => v !== null && v !== undefined && !drop.has(k))
        .map(([k, v]) => [k, norm(v, drop)]),
    );
  return x;
}

async function setDelegates(spec: Spec) {
  const d = delegatesOf(spec);
  await sql`update app.home_private set delegates = ${sql.json(d)}`;
  mutate((db) => {
    db.home_private.delegates = { ...db.home_private.delegates, ...d };
  });
}
/** 그 사람으로(서버 = 그 사람의 브라우저 · 가짜 = 그 사람의 로그인) · keep = "이 기기에서 로그인 유지" */
async function as(who: Person, spec: Spec = "all", keep = false): Promise<Browser> {
  await setDelegates(spec);
  const b = new Browser();
  if (who !== "guest" && who !== "left") await b.signIn(who as keyof typeof LOGIN, keep);
  if (who !== "co2") fakeAs(who);
  if (keep && who !== "co2" && who !== "guest" && who !== "left") setSession({ id: PERSON_ID[who], keepLogin: true });
  return b;
}
/** 가짜 문만 그 사람으로(서버 쪽 브라우저는 이미 있을 때) */
function fakeTo(who: Person, keep = false) {
  fakeAs(who);
  if (keep && who !== "guest" && who !== "left") setSession({ id: PERSON_ID[who], keepLogin: true });
}
async function both(b: Browser, name: string, ...args: unknown[]): Promise<[R, R]> {
  const s = (await b.call(name, ...args)).body;
  const f = await fake(name, ...args);
  return [s, f];
}
async function sameAnswer(b: Browser, name: string, args: unknown[], want?: unknown, drop: ReadonlySet<string> = new Set()): Promise<R> {
  const [s, f] = await both(b, name, ...args);
  expect(norm(s, drop), `서버 ${name}(${JSON.stringify(args).slice(0, 100)})`).toEqual(norm(f, drop));
  if (want !== undefined) expect(norm(s, drop), name).toEqual(norm(want, drop));
  return s;
}
/** 그 사람의 알림 창 첫 쪽 — 두 문이 같은 답(새 번호 · 때는 빼고) */
async function listOf(who: Person, drop: ReadonlySet<string> = NEW): Promise<NotifyPage> {
  const b = await as(who);
  return (await sameAnswer(b, "notify_list", [PAGE], undefined, drop)).data as NotifyPage;
}
/** 서버 DB의 그 사람 알림 줄 */
async function notesOf(who: Person) {
  return sql`select kind, ref_kind, ref_id, group_key, count, actor_id, entry, what, day, read_at is not null as read from app.notifications where to_id = ${PERSON_ID[who]!} order by created_at, id`;
}

/** 두 DB에 같은 글을 휴지통으로 / 되살리기 */
async function trash(id: string, on: boolean) {
  await sql`update app.posts set deleted_at = ${on ? new Date() : null} where id = ${id}`;
  mutate((db) => {
    db.posts.find((p) => p.id === id)!.deleted_at = on ? new Date().toISOString() : null;
  });
}

/* ── 기기 알림: 바깥 서비스 대신 받는 곳 · 기기 열쇠 ───────────── */

type Device = { endpoint: string; p256dh: string; auth: string; ecdh: ReturnType<typeof createECDH>; authKey: Buffer };
let seq = 0;
function newDevice(host = "fcm.googleapis.com"): Device {
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  const authKey = randomBytes(16);
  return { endpoint: `https://${host}/fcm/send/t${++seq}-${randomBytes(6).toString("hex")}`, p256dh: ecdh.getPublicKey().toString("base64url"), auth: authKey.toString("base64url"), ecdh, authKey };
}
const reg = (d: Device) => ({ endpoint: d.endpoint, ua: "시험 · 크롬", keys: { p256dh: d.p256dh, auth: d.auth } });

const hmac = (k: Uint8Array, d: Uint8Array) => createHmac("sha256", k).update(d).digest();
/** 기기가 하는 일 — 받은 몸을 기기의 열쇠로 풀어요(RFC 8291 · 8188) */
function decrypt(d: Device, body: Uint8Array): Record<string, string> {
  const b = Buffer.from(body);
  const salt = b.subarray(0, 16);
  const idlen = b[20]!;
  const asPublic = b.subarray(21, 21 + idlen);
  const ct = b.subarray(21 + idlen);
  const ua = d.ecdh.getPublicKey();
  const ikm = hmac(hmac(d.authKey, d.ecdh.computeSecret(asPublic)), Buffer.concat([Buffer.from("WebPush: info\0", "latin1"), ua, asPublic, Buffer.from([1])])).subarray(0, 32);
  const prk = hmac(salt, ikm);
  const cek = hmac(prk, Buffer.concat([Buffer.from("Content-Encoding: aes128gcm\0", "latin1"), Buffer.from([1])])).subarray(0, 16);
  const nonce = hmac(prk, Buffer.concat([Buffer.from("Content-Encoding: nonce\0", "latin1"), Buffer.from([1])])).subarray(0, 12);
  const dec = createDecipheriv("aes-128-gcm", cek, nonce);
  dec.setAuthTag(ct.subarray(ct.length - 16));
  const plain = Buffer.concat([dec.update(ct.subarray(0, ct.length - 16)), dec.final()]);
  expect(plain[plain.length - 1], "마지막 묶음 표시").toBe(2);
  return JSON.parse(plain.subarray(0, plain.length - 1).toString("utf8")) as Record<string, string>;
}

type Sent = { endpoint: string; headers: Record<string, string>; body: Uint8Array };
let sent: Sent[] = [];
let answer: (endpoint: string) => number = () => 201;
const stub: PushTransport = async (endpoint, init) => {
  sent.push({ endpoint, headers: init.headers, body: init.body });
  return { status: answer(endpoint) };
};

/* ── 처음 모습 ─────────────────────────────────────────────── */

let snap: Snap;
let events: unknown[] = [];
beforeAll(async () => {
  snap = await snapshotDb(sql);
  events = [...(await sql`select id from app.calendar_events`)].map((r) => r.id);
});
beforeEach(async () => {
  _resetAllForTests();
  // 가짜 문의 "날마다 도는 일 흉내"는 오늘 이미 돈 것으로(서버는 B14의 날마다 도는 길 — 두 문을 같은 처음 모습으로)
  mutate((db) => {
    db.job_state.daily_on = todayKey();
  });
  fakeAs("guest");
  sent = [];
  answer = () => 201;
  _setPushTransportForTests(stub);
  _setPushWaitsForTests(PUSH_RETRY.waitsMs.map(() => 1)); // 쉬는 시간만 짧게(횟수는 그대로)
});
afterEach(async () => {
  metering = null;
  _setPushTransportForTests(null);
  _setPushWaitsForTests(null);
  await sql`delete from app.push_devices`;
  await sql`delete from app.calendar_events where id <> all(${events as string[]})`;
  await sql`update app.posts set deleted_at = null where id in ('p-일기-all')`;
  await sql`update app.boards set view = 'all' where id = (select board_id from app.posts where id = 'p-일기-all') and view <> 'all'`;
  await sql`delete from app.comments where created_at > now() - interval '1 hour'`;
  await sql`delete from app.memo_entries where created_at > now() - interval '1 hour'`;
  await restoreDb(sql, snap);
});
afterAll(async () => {
  _setPushTransportForTests(null);
  await restoreDb(sql, snap);
  await sql.end();
});

/** 서버 · 가짜 두 곳에 기기 하나(그 사람 · 로그인 유지) */
async function deviceFor(who: Person, d = newDevice()): Promise<{ b: Browser; d: Device }> {
  const b = await as(who, "all", true);
  const [s, f] = await both(b, "push_device_add", reg(d));
  expect(s.ok, `${who} 기기 등록(서버)`).toBe(true);
  expect(f.ok, `${who} 기기 등록(가짜)`).toBe(true);
  return { b, d };
}

const PROBES: Record<string, () => Promise<void>> = {
  /* ── Z36: 종 숫자 · 알림 창 = 내 것만 · 두 문이 같은 답 ── */
  Z36: async () => {
    for (const who of ["guest", "pending", "rejected", "world_only", "member1", "member2", "co", "owner", "left"] as const) {
      const b = await as(who);
      const c = await sameAnswer(b, "notify_count", []);
      const l = await sameAnswer(b, "notify_list", [PAGE]);
      if ((GUESTY as readonly string[]).includes(who)) {
        expect(norm(c), `${who} 종 숫자`).toEqual(DENY);
        expect(norm(l), `${who} 알림 창`).toEqual(DENY);
        continue;
      }
      const page = l.data as NotifyPage;
      const mine = await notesOf(who);
      expect(page.total, `${who} 내 알림 수`).toBe(mine.length);
      expect((c.data as { unread: number }).unread, `${who} 안 읽은 수`).toBe(mine.filter((n) => !n.read).length);
    }
    // 모바일 한 쪽(5줄) · 없는 쪽은 마지막 쪽으로
    const o = await as("owner");
    await sameAnswer(o, "notify_list", [{ page: 9, per: 5 }]);
    // "사이트 안"을 끄면 숫자 칸이 site: false(목록은 그대로)
    await sameAnswer(o, "notify_prefs_set", [{ site: false }], undefined, new Set(["push_key"]));
    expect((await sameAnswer(o, "notify_count", [])).data).toMatchObject({ site: false });
  },

  /* ── Z37: 알림 설정 = 내 것만 · 역할마다 종류 · 공개 열쇠만 ── */
  Z37: async () => {
    const [pub] = await sql`select value from app.home_secrets where name = 'vapid_public'`;
    const [priv] = await sql`select value from app.home_secrets where name = 'vapid_private'`;
    for (const who of ["guest", "pending", "rejected", "world_only", "member1", "member2", "co", "owner", "left"] as const) {
      for (const spec of ["all", "none"] as const) {
        const b = await as(who, spec);
        const s = await sameAnswer(b, "notify_prefs_get", [null], undefined, new Set(["push_key"]));
        if ((GUESTY as readonly string[]).includes(who)) {
          expect(norm(s)).toEqual(DENY);
          continue;
        }
        expect((s.data as { push_key: string }).push_key, `${who} 공개 열쇠`).toBe(pub!.value);
        expect(JSON.stringify(s), "비밀 열쇠 0").not.toContain(priv!.value as string);
      }
    }
    // 고친 것도 내 줄에만(남의 줄 0) · 다시 읽어도 같은 값
    const m = await as("member1");
    await sameAnswer(m, "notify_prefs_set", [{ kinds: { memo: false }, dnd: { on: true, from: "22:30", to: "07:00" } }], undefined, new Set(["push_key"]));
    expect((await sql`select member_id from app.notify_prefs`).map((r) => r.member_id)).toEqual([PERSON_ID.member1]);
    await as("member2");
    const other = (await (await as("member2")).call("notify_prefs_get", null)).body.data as { kinds: { key: string; on: boolean }[]; dnd: { on: boolean } };
    expect(other.kinds.every((k) => k.on) && other.dnd.on === false, "멤버 2의 설정은 처음 값 그대로").toBe(true);
  },

  /* ── Z38: 이 기기 끄기 = 내 줄만 · 같은 기기를 다른 사람이 켜면 앞사람 줄은 빠짐 ── */
  Z38: async () => {
    const { d: d1 } = await deviceFor("member1");
    const { b: b2, d: d2 } = await deviceFor("member2");
    fakeTo("member2", true);
    await sameAnswer(b2, "push_device_remove", [d1.endpoint], { ok: true, data: { devices: 1 } });
    expect((await sql`select member_id from app.push_devices order by member_id`).map((r) => r.member_id)).toEqual([PERSON_ID.member1, PERSON_ID.member2]);
    await sameAnswer(b2, "push_device_remove", [d2.endpoint], { ok: true, data: { devices: 0 } });
    // 같은 기기(주소)를 멤버 2가 켜면 멤버 1의 줄은 빠져요
    await sameAnswer(b2, "push_device_add", [reg(d1)], { ok: true, data: { devices: 1 } });
    expect((await sql`select member_id from app.push_devices`).map((r) => r.member_id)).toEqual([PERSON_ID.member2]);
    expect(getDb().push_devices.map((p) => p.member_id)).toEqual([PERSON_ID.member2]);
    // 모양이 아닌 주소
    await sameAnswer(b2, "push_device_remove", ["javascript:alert(1)/x"], bad("endpoint"));
  },

  /* ── S22: 기기 등록 = 로그인 유지만 · PUSH_DEVICES대까지 · 정해진 서비스 주소만 ── */
  S22: async () => {
    // 로그인 유지 없이 들어온 로그인 — 막힘 + 까닭(두 문이 같은 답)
    const plain = await as("member1", "all", false);
    await sameAnswer(plain, "push_device_add", [reg(newDevice())], { ok: false, error: "blocked", reason: "need_keep_login" });
    // 손님 · 승인 대기 = 거절
    for (const who of ["guest", "pending", "rejected"] as const) await sameAnswer(await as(who), "push_device_add", [reg(newDevice())], DENY);
    // 로그인 유지 — 됨 · 여섯째부터 가장 오래된 것이 빠짐
    const keep = await as("member1", "all", true);
    const list: Device[] = [];
    for (let i = 0; i < PUSH_DEVICES + 1; i++) {
      const d = newDevice();
      list.push(d);
      await sameAnswer(keep, "push_device_add", [reg(d)], { ok: true, data: { devices: Math.min(i + 1, PUSH_DEVICES) } });
    }
    const left = (await sql`select endpoint from app.push_devices where member_id = ${PERSON_ID.member1!}`).map((r) => r.endpoint);
    expect(left.sort()).toEqual(list.slice(1).map((d) => d.endpoint).sort());
    // 정해진 서비스가 아닌 주소 · 열쇠 모양이 틀림 — 값이 틀림(서버). 가짜 문도 주소 모양이 틀리면 같은 답
    for (const host of ["evil.example", "127.0.0.1", "fcm.googleapis.com.evil.example"]) {
      const r = (await keep.call("push_device_add", reg(newDevice(host)))).body;
      expect(norm(r), host).toEqual(bad("endpoint"));
    }
    expect(norm((await keep.call("push_device_add", { ...reg(newDevice()), endpoint: "https://fcm.googleapis.com:8443/fcm/send/x1234567890" })).body)).toEqual(bad("endpoint"));
    expect(norm((await keep.call("push_device_add", { ...reg(newDevice()), keys: { p256dh: "AAAA", auth: "BBBB" } })).body)).toEqual(bad("keys"));
    expect(Number((await sql`select count(*)::int as n from app.push_devices`)[0]!.n)).toBe(PUSH_DEVICES);
  },

  /* ── S21: 남의 기기 주소로 로그아웃 — 0줄 지워짐 ── */
  S21: async () => {
    const { d } = await deviceFor("member1");
    for (const who of ["guest", "member2", "owner"] as const) {
      const b = await as(who);
      await b.call("sign_out", d.endpoint);
      await fake("sign_out", d.endpoint);
      expect(Number((await sql`select count(*)::int as n from app.push_devices where endpoint = ${d.endpoint}`)[0]!.n), `${who}가 보낸 로그아웃`).toBe(1);
      expect(getDb().push_devices.filter((p) => p.endpoint === d.endpoint), `${who} 가짜`).toHaveLength(1);
    }
  },

  /* ── S9: 로그아웃 · 비밀번호 바꿈 · 내보내짐 · 로그인이 끝남 — 그 기기 줄 0 · 그 뒤 보내기 0 ── */
  S9: async () => {
    // ① 그 기기에서 로그아웃(주소를 싣지 않아도 — 로그인 줄에 매어 둠)
    let { b } = await deviceFor("member1");
    await b.call("sign_out", null);
    expect(Number((await sql`select count(*)::int as n from app.push_devices`)[0]!.n), "로그아웃").toBe(0);
    // ② 비밀번호를 바꿈(내 정보 — 이 기기는 다시 로그인해도 기기 줄은 없음)
    ({ b } = await deviceFor("member1"));
    expect((await b.call("account_password", { current: PW, next: "newpassword12" })).body.ok).toBe(true);
    expect(Number((await sql`select count(*)::int as n from app.push_devices`)[0]!.n), "비밀번호 바꿈").toBe(0);
    await restoreDb(sql, snap);
    // ③ 내보내짐(멤버 줄이 지워지면 같이)
    await deviceFor("member1");
    const o = await as("owner");
    expect((await o.call("member_kick", PERSON_ID.member1)).body.ok).toBe(true);
    expect(Number((await sql`select count(*)::int as n from app.push_devices`)[0]!.n), "내보내짐").toBe(0);
    await restoreDb(sql, snap);
    // ④ 로그인이 끝남 — 줄이 남아 있어도 보내지 않아요
    const { d } = await deviceFor("member1");
    await sql`update app.sessions set expires_at = now() - interval '1 minute' where member_id = ${PERSON_ID.member1!}`;
    const r = await sendPushes(sql, [PERSON_ID.member1!], { origin: ORIGIN });
    expect(r[0]!.skipped).toBe("no_device");
    expect(sent.filter((x) => x.endpoint === d.endpoint)).toHaveLength(0);
  },

  /* ── S10: 기기 알림 글 = 홈 이름 · 무슨 일만 / 좁혀진 글은 안 보냄 ── */
  S10: async () => {
    const { d } = await deviceFor("member1");
    const m2 = await as("member2");
    expect((await m2.call("comment_create", "p-일기-all", { body: "댓글 CANARY-s10 내용" })).body.ok).toBe(true);
    expect(sent).toHaveLength(1);
    const msg = decrypt(d, sent[0]!.body);
    const [home] = await sql`select name from app.home_public`;
    expect(msg.t).toBe(home!.name);
    expect(msg.b).toBe("댓글이 2개 달렸어요"); // 처음 모습의 안 읽은 댓글 알림(n-seed-5)에 합쳐져요
    expect(msg.u).toMatch(/^\/b\/[^/]+\/[^/]+#comments$/);
    const text = JSON.stringify(msg);
    const [p] = await sql`select title from app.posts where id = 'p-일기-all'`;
    for (const no of ["CANARY-", p!.title as string, "은행잎", "밤송이", "솔방울"]) expect(text, `글에 ${no} 0`).not.toContain(no);
    // 머리말: 보내는 사람 표시 · 잠근 몸
    const h = sent[0]!.headers;
    expect(h["Content-Encoding"]).toBe("aes128gcm");
    expect(h.Authorization).toMatch(/^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=[\w-]+$/);
    // 보내기 직전에 글을 휴지통으로 — 안 보냄
    sent = [];
    await trash("p-일기-all", true);
    const r = await sendPushes(sql, [PERSON_ID.member1!], { origin: ORIGIN });
    expect(r[0]!.skipped).toBe("unseen");
    expect(sent).toHaveLength(0);
  },

  /* ── Z39: 방해 금지 · 안 받는 기기 · 정해진 서비스만 · 저장이 끝난 뒤에만 ── */
  Z39: async () => {
    const { b, d } = await deviceFor("member1");
    // 방해 금지(하루 내내 — 시작 = 끝) — 보내지 않고 세어 둠
    expect((await b.call("notify_prefs_set", { dnd: { on: true, from: "00:00", to: "00:00" } })).body.ok).toBe(true);
    const m2 = await as("member2");
    await m2.call("comment_create", "p-일기-all", { body: "방해 금지 중" });
    await m2.call("comment_create", "p-일기-all", { body: "방해 금지 중 2" });
    expect(sent).toHaveLength(0);
    expect((await sql`select held from app.notify_prefs where member_id = ${PERSON_ID.member1!}`)[0]!.held).toBe(2);
    // 끝난 뒤 처음 보내는 알림에 "방해 금지 동안 알림 2개"
    expect((await b.call("notify_prefs_set", { dnd: { on: false } })).body.ok).toBe(true);
    await m2.call("comment_create", "p-일기-all", { body: "끝난 뒤" });
    expect(sent).toHaveLength(1);
    expect(decrypt(d, sent[0]!.body).b).toBe("방해 금지 동안 알림 2개 · 댓글이 4개 달렸어요");
    expect((await sql`select held from app.notify_prefs where member_id = ${PERSON_ID.member1!}`)[0]!.held).toBe(0);
    // 서비스가 "없는 기기"(410)라고 하면 그 줄을 지워요
    sent = [];
    answer = () => 410;
    await m2.call("comment_create", "p-일기-all", { body: "없는 기기" });
    expect(sent).toHaveLength(1);
    expect(Number((await sql`select count(*)::int as n from app.push_devices`)[0]!.n)).toBe(0);
    // 정해진 서비스가 아닌 주소가 DB에 있어도(옛 자료 · 손으로 넣음) 보내지 않아요
    answer = () => 201;
    sent = [];
    const [s] = await sql`select token_hash from app.sessions where member_id = ${PERSON_ID.member1!} order by made_at desc limit 1`;
    const evil = newDevice("evil.example");
    await sql`insert into app.push_devices (endpoint, member_id, session_hash, p256dh, auth) values (${evil.endpoint}, ${PERSON_ID.member1!}, ${s!.token_hash}, ${evil.p256dh}, ${evil.auth})`;
    const r = await sendPushes(sql, [PERSON_ID.member1!], { origin: ORIGIN });
    expect(r[0]!.skipped).toBe("no_device");
    expect(sent).toHaveLength(0);
    // 문이 거절로 끝나면(알림도 없던 일) 보내지 않아요
    await sql`delete from app.push_devices`;
    await deviceFor("member1");
    sent = [];
    expect((await m2.call("comment_create", "p-일기-all", { body: "" })).body.ok).toBe(false);
    expect(sent).toHaveLength(0);
  },

  /* ── G11-door: 남의 알림 번호로 [읽음] — 값이 틀림 · 아무것도 안 바뀜 ── */
  "G11-door": async () => {
    const before = await notesOf("member1");
    for (const who of ["member2", "co", "owner"] as const) {
      const b = await as(who);
      await sameAnswer(b, "notify_read", [["n-seed-5"]], bad("ids"));
      const mixed = (await sql`select id from app.notifications where to_id = ${PERSON_ID[who]!} limit 1`).map((r) => r.id as string);
      await sameAnswer(b, "notify_read", [[...mixed, "n-seed-5"]], bad("ids"));
      const page = (await sameAnswer(b, "notify_list", [PAGE], undefined, NEW)).data as NotifyPage;
      expect(page.items.some((i) => i.id === "n-seed-5"), `${who} 창에 남의 알림 0`).toBe(false);
    }
    expect(await notesOf("member1")).toEqual(before);
    // 내 것은 됨(두 문이 같은 수)
    const m = await as("member1");
    await sameAnswer(m, "notify_read", [["n-seed-5"]], { ok: true, data: { count: 1 } });
    await sameAnswer(m, "notify_read", ["all"]);
    await sameAnswer(m, "notify_read", [[]], bad("ids"));
  },

  /* ── G12: 그사이 못 보게 된 글의 알림 — 볼 수 없는 글(제목 · 게시판 · 갈 곳 0) ── */
  G12: async () => {
    const seedGone = (await listOf("member2")).items.find((i) => i.kind === "comment")!;
    expect(seedGone).toMatchObject({ gone: true, title: null, where: null, to: null }); // 처음 모습: 휴지통 글의 댓글 알림
    const live = (await listOf("member1")).items.find((i) => i.id === "n-seed-5")!;
    expect(live.gone).toBe(false);
    // 휴지통으로 → 볼 수 없는 글 → 되살리면 그대로
    await trash("p-일기-all", true);
    const gone = (await listOf("member1")).items.find((i) => i.id === "n-seed-5")!;
    expect(gone).toMatchObject({ gone: true, title: null, where: null, to: null });
    await trash("p-일기-all", false);
    expect((await listOf("member1")).items.find((i) => i.id === "n-seed-5")!.gone).toBe(false);
    // 게시판을 공동 작성자부터로 좁힘 → 멤버 1에게 볼 수 없는 글
    const [b] = await sql`select board_id from app.posts where id = 'p-일기-all'`;
    await sql`update app.boards set view = 'co' where id = ${b!.board_id}`;
    mutate((db) => {
      db.boards.find((x) => x.id === b!.board_id)!.view = "co";
    });
    const narrowed = (await listOf("member1")).items.find((i) => i.id === "n-seed-5")!;
    expect(narrowed).toMatchObject({ gone: true, title: null, where: null, to: null });
  },

  /* ── G15: 가입 신청 알림에 닉네임 0 · 맡기기가 빠진 뒤에도 0 ── */
  G15: async () => {
    const g = await as("guest", "all");
    const j = { nickname: "새이웃", login_id: "newneighbor", password: "longpassword1", password2: "longpassword1", age_ok: true };
    const [s, f] = await both(g, "join_apply", j);
    expect([s.ok, f.ok]).toEqual([true, true]);
    for (const who of ["owner", "co"] as const) {
      const page = await listOf(who);
      const join = page.items.find((i) => i.kind === "join")!;
      expect(join, `${who} 가입 알림`).toMatchObject({ count: 2, who: null, whom: null, to: { t: "admin", section: "members", tab: "pending" } });
      expect(JSON.stringify(page), `${who} 창에 신청자 이름 0`).not.toContain("새이웃");
    }
    // 공동 작성자의 "가입 승인" 맡기기를 끔 — 옛 알림은 갈 곳 0 · 이름 0 / 새 신청 알림은 안 감
    await setDelegates("except:approve");
    const co = await as("co", "except:approve");
    const after = (await sameAnswer(co, "notify_list", [PAGE], undefined, NEW)).data as NotifyPage;
    expect(after.items.find((i) => i.kind === "join")).toMatchObject({ who: null, to: null });
    const before = (await notesOf("co")).length;
    const g2 = await as("guest", "except:approve");
    await both(g2, "join_apply", { ...j, nickname: "새이웃둘", login_id: "newneighbor2" });
    expect((await notesOf("co")).length).toBe(before);
    expect((await notesOf("co")).find((n) => n.kind === "join")!.count, "합쳐지지도 않음").toBe(2);
  },

  /* ── G17: 알림 만들기 규칙 ── */
  G17: async () => {
    const compareAll = async (what: string) => {
      for (const who of ["world_only", "member1", "member2", "co", "owner"] as const) {
        const page = await listOf(who, new Set([...NEW, "entry"])); // 새로 이어진 낱장 번호는 두 문이 다르게 지어요
        expect(page.total, `${what} · ${who}`).toBe((await notesOf(who)).length);
      }
    };
    // ① 내가 한 일은 나에게 0(내 글에 내 댓글)
    const m1 = await as("member1");
    const before1 = await notesOf("member1");
    await sameAnswer(m1, "comment_create", ["p-일기-all", { body: "내 글에 내 댓글" }], undefined, NEW);
    expect(await notesOf("member1")).toEqual(before1);
    // ② 남이 단 댓글 → 쓴 사람에게 · 안 읽은 줄에 합쳐짐(n-seed-5 → 2개)
    const m2 = await as("member2");
    await sameAnswer(m2, "comment_create", ["p-일기-all", { body: "멤버 2의 댓글" }], undefined, NEW);
    expect((await notesOf("member1")).filter((n) => n.group_key === "post:p-일기-all:comments" && !n.read).map((n) => n.count)).toEqual([2]);
    // ③ 손님 댓글이 몰려도 한 줄
    const g = await as("guest");
    for (const i of [1, 2]) await sameAnswer(g, "comment_create", ["p-일기-all", { body: `손님 ${i}`, guest_name: `지나가는손님${i}` }], undefined, NEW);
    expect((await notesOf("member1")).filter((n) => n.group_key === "post:p-일기-all:comments" && !n.read)).toHaveLength(1);
    await compareAll("댓글 뒤");
    // ④ 비밀번호 글: 비밀번호를 푼 멤버 2가 댓글 → 쓴 사람(멤버 1)에게 / 멤버 1이 그 댓글에 답글 → 멤버 2에게 0(X1-83)
    const m2b = await as("member2");
    expect((await m2b.call("post_unlock", "p-일기-pw", FAKE_POST_PASSWORD)).body.ok).toBe(true);
    expect((await fake("post_unlock", "p-일기-pw", FAKE_POST_PASSWORD)).ok).toBe(true);
    const c = await sameAnswer(m2b, "comment_create", ["p-일기-pw", { body: "B13 시험 · 푼 멤버의 댓글" }], undefined, NEW);
    expect((await notesOf("member1")).some((n) => n.group_key === "post:p-일기-pw:comments")).toBe(true);
    // 시험 자료에 "비밀번호 글 댓글 …"(주인의 댓글)이 있어서 겹치지 않는 글로 찾아요
    const [sc] = await sql`select id from app.comments where post_id = 'p-일기-pw' and author_id = ${PERSON_ID.member2!} and body::text like '%B13 시험 · 푼 멤버의 댓글%'`;
    const fc = getDb().comments.find((x) => x.post_id === "p-일기-pw" && x.author_id === PERSON_ID.member2 && JSON.stringify(x.body).includes("B13 시험 · 푼 멤버의 댓글"))!;
    void c;
    const m1b = await as("member1");
    await m1b.call("comment_create", "p-일기-pw", { body: "답글", parent_id: sc!.id });
    await fake("comment_create", "p-일기-pw", { body: "답글", parent_id: fc.id });
    expect((await notesOf("member2")).some((n) => n.group_key === "post:p-일기-pw:comments"), "비밀번호를 푼 멤버 2에게 0").toBe(false);
    expect(getDb().notifications.some((n) => n.to_id === PERSON_ID.member2 && n.group_key === "post:p-일기-pw:comments")).toBe(false);
    // ⑤ 끈 종류 0
    const m1c = await as("member1");
    await sameAnswer(m1c, "notify_read", ["all"]);
    await sameAnswer(m1c, "notify_prefs_set", [{ kinds: { comment: false } }], undefined, new Set(["push_key"]));
    const off = await notesOf("member1");
    await sameAnswer(await as("member2"), "comment_create", ["p-일기-all", { body: "끈 뒤" }], undefined, NEW);
    expect(await notesOf("member1")).toEqual(off);
    // ⑥ 메모 잇기 — 그 타래에 쓴 적 있는 사람에게(이은 사람 빼고 · 처음 이어진 낱장을 가리킴)
    const o = await as("owner");
    await sameAnswer(o, "memo_append", ["p-memo-walk", { body: { v: 1, blocks: [{ t: "p", c: [{ text: "이어 씀" }] }] } }], undefined, NEW);
    await compareAll("메모 뒤");
    // ⑦ 손님 · 승인 대기는 받지 않아요(종 모양이 없어요)
    for (const who of ["pending", "rejected"] as const) expect(await notesOf(who), who).toHaveLength(0);
  },

  /* ── G17-count: "N개" = 아직 안 처리하고 안 본 것만(고침 2026-12-17) ── */
  "G17-count": async () => {
    const open = async (who: Person, group: string) => {
      const s = (await notesOf(who)).filter((n) => n.group_key === group && !n.read).map((n) => n.count as number);
      const f = getDb().notifications.filter((n) => n.to_id === PERSON_ID[who] && n.group_key === group && n.read_at === null).map((n) => n.count);
      expect(s, `${who} ${group} 서버 = 가짜`).toEqual(f);
      return s;
    };
    const clear = async (who: Person) => void (await sameAnswer(await as(who), "notify_read", ["all"]));
    // ① 가입 신청 — 종 모양을 안 누르고 바로 처리
    await clear("owner");
    await clear("co");
    const apply = async (n: string) => {
      const g = await as("guest");
      await both(g, "join_apply", { nickname: `새이웃${n}`, login_id: `newneighbor${n}`, password: "longpassword1", password2: "longpassword1", age_ok: true });
      const [m] = await sql`select id from app.members where login_id = ${`newneighbor${n}`}`;
      return { g, s: m!.id as string, f: getDb().members.find((x) => x.login_id === `newneighbor${n}`)!.id };
    };
    const decide = async (a: { s: string; f: string }, approve: boolean) => {
      const o = await as("owner");
      expect((await o.call("join_decide", a.s, { approve })).body.ok).toBe(true);
      expect((await fake("join_decide", a.f, { approve })).ok).toBe(true);
    };
    const a = await apply("1");
    expect([await open("owner", "join"), await open("co", "join")]).toEqual([[1], [1]]);
    await decide(a, true);
    expect([await open("owner", "join"), await open("co", "join")], "처리했으면 안 눌러도 읽음(같이 맡은 사람도)").toEqual([[], []]);
    const b = await apply("2");
    expect(await open("owner", "join"), "이미 승인한 사람은 안 세요").toEqual([1]);
    const c = await apply("3");
    expect(await open("owner", "join")).toEqual([2]);
    await decide(b, false);
    expect(await open("owner", "join"), "둘 가운데 하나를 거절").toEqual([1]);
    // 신청한 본인이 취소 — 신청하면 바로 그 사람으로 로그인돼 있어요
    expect((await c.g.call("join_cancel")).body.ok).toBe(true);
    setSession({ id: c.f, keepLogin: false });
    expect((await fake("join_cancel")).ok).toBe(true);
    expect([await open("owner", "join"), await open("co", "join")]).toEqual([[], []]);

    // ② 메모 — 타래를 바로 열어 봄
    const G = "memo:p-memo-walk";
    const write = async () => {
      const o = await as("owner");
      await new Promise((r) => setTimeout(r, 3)); // 때가 겹치지 않게
      const [s, f] = await both(o, "memo_append", "p-memo-walk", { body: { v: 1, blocks: [{ t: "p", c: [{ text: "이어 씀" }] }] } });
      return { s: (s.data as { id: string }).id, f: (f.data as { id: string }).id };
    };
    const at = async (e: { s: string; f: string }) => ({ s: ((await sql`select created_at from app.memo_entries where id = ${e.s}`)[0]!.created_at as Date).toISOString(), f: getDb().memo_entries.find((x) => x.id === e.f)!.created_at });
    const look = async (who: Person, e: { s: string; f: string }, noticed?: number) => {
      const m = await as(who);
      const t = await at(e);
      // noticed = 읽음이 된 줄 수(화면이 종 숫자에서 빼요) — 없으면 칸이 없어요
      expect((await m.call("memo_seen", "p-memo-walk", t.s)).body).toEqual({ ok: true, data: { seen: t.s, ...(noticed ? { noticed } : {}) } });
      expect(await fake("memo_seen", "p-memo-walk", t.f)).toEqual({ ok: true, data: { seen: t.f, ...(noticed ? { noticed } : {}) } });
    };
    await clear("member1");
    const e1 = await write();
    expect(await open("member1", G)).toEqual([1]);
    await look("member1", e1, 1);
    expect(await open("member1", G), "타래를 봤으면 읽음").toEqual([]);
    const e2 = await write();
    expect(await open("member1", G), "새로 온 메모는 하나 — 이미 본 것은 안 세요").toEqual([1]);
    const e3 = await write();
    const e4 = await write();
    expect(await open("member1", G)).toEqual([3]);
    await look("member1", e2);
    expect(await open("member1", G), "첫 것까지만 봤으면 둘").toEqual([2]);
    expect((await notesOf("member1")).find((n) => n.group_key === G && !n.read)!.entry, "누르면 아직 안 본 첫 낱장으로").toBe(e3.s);
    const o = await as("owner");
    expect((await o.call("memo_entry_delete", e3.s)).body.ok).toBe(true);
    expect((await fake("memo_entry_delete", e3.f)).ok).toBe(true);
    expect(await open("member1", G), "지운 낱장은 빠짐").toEqual([1]);
    // 이 고침 전에 남은 줄(이미 본 타래인데 안 읽음) — 다음 메모부터 바로 맞아요
    await look("member1", e4, 1);
    await sql`update app.notifications set read_at = null, count = 2, entry = ${e1.s} where id = (select id from app.notifications where to_id = ${PERSON_ID.member1!} and group_key = ${G} order by created_at desc limit 1)`;
    mutate((db) => {
      const n = db.notifications.filter((x) => x.to_id === PERSON_ID.member1 && x.group_key === G).sort((x, y) => y.created_at.localeCompare(x.created_at))[0]!;
      Object.assign(n, { read_at: null, count: 2, entry: e1.f });
    });
    await write();
    expect(await open("member1", G), "전에는 3이 됐어요").toEqual([1]);

    // ③ 댓글 — 글에서 바로 펼쳐 봄 · 남의 줄은 그대로
    const C = "post:p-일기-all:comments";
    const say = async (text: string) => {
      const m2 = await as("member2");
      await new Promise((r) => setTimeout(r, 3));
      const [s, f] = await both(m2, "comment_create", "p-일기-all", { body: text });
      return { s: (s.data as { id: string }).id, f: (f.data as { id: string }).id };
    };
    await clear("member1");
    const c1 = await say("하나");
    await say("둘");
    expect(await open("member1", C)).toEqual([2]);
    const m2 = await as("member2");
    expect((await m2.call("comment_delete", c1.s)).body.ok).toBe(true);
    expect((await fake("comment_delete", c1.f)).ok).toBe(true);
    expect(await open("member1", C), "지운 댓글은 빠짐").toEqual([1]);
    await sameAnswer(await as("owner"), "notify_read", [{ post: "p-일기-all" }], { ok: true, data: { count: 0 } });
    expect(await open("member1", C), "남이 봐도 내 줄은 그대로").toEqual([1]);
    const m1 = await as("member1");
    await sameAnswer(m1, "notify_read", [{ post: "no-such" }], { ok: true, data: { count: 0 } });
    for (const x of [{ post: 3 }, { post: "" }, {}]) await sameAnswer(m1, "notify_read", [x], bad("ids"));
    await sameAnswer(m1, "notify_read", [{ post: "p-일기-all" }], { ok: true, data: { count: 1 } });
    expect(await open("member1", C)).toEqual([]);
    await say("셋");
    expect(await open("member1", C)).toEqual([1]);
    for (const who of ["guest", "pending"] as const) await sameAnswer(await as(who), "notify_read", [{ post: "p-일기-all" }], DENY);
  },

  /* ── G19: 알림 설정 — 끌 수 없는 종류 · 모르는 종류 · 틀린 시각 ── */
  G19: async () => {
    for (const who of ["member1", "co", "owner"] as const) {
      const b = await as(who);
      const before = await sql`select * from app.notify_prefs order by member_id`;
      for (const [patch, field] of [
        [{ kinds: { co_backup: false } }, "kinds"],
        [{ kinds: { storage: false } }, "kinds"],
        [{ kinds: { backup_due: false } }, "kinds"],
        [{ kinds: { zzz: true } }, "kinds"],
        [{ kinds: { memo: "no" } }, "kinds"],
        [{ dnd: { from: "25:00" } }, "dnd_from"],
        [{ dnd: { to: "7:00" } }, "dnd_to"],
        [{ dnd: { on: "yes" } }, "dnd"],
        [{ site: 1 }, "site"],
        ["patch", "patch"],
      ] as const)
        await sameAnswer(b, "notify_prefs_set", [patch], bad(field));
      expect(await sql`select * from app.notify_prefs order by member_id`, `${who} 아무것도 안 바뀜`).toEqual(before);
    }
  },

  /* ── B10-b: 공동 작성자의 다시 정하기 코드 → 주인에게 알림 · 코드 글자 0 ── */
  "B10-b": async () => {
    const co = await as("co");
    const r = await co.call("member_reset_code", PERSON_ID.member1);
    await fake("member_reset_code", PERSON_ID.member1);
    expect(r.body.ok).toBe(true);
    const code = (r.body.data as { code: string }).code;
    const page = await listOf("owner");
    const item = page.items.find((i) => i.kind === "co_reset")!;
    expect(item).toMatchObject({ who: "도토리", whom: "밤송이", to: { t: "admin", section: "members", tab: "list" } });
    expect(JSON.stringify(page)).not.toContain(code);
    expect(JSON.stringify(await sql`select * from app.notifications`)).not.toContain(code);
    // 주인이 만들면 아무에게도
    const total = Number((await sql`select count(*)::int as n from app.notifications`)[0]!.n);
    await (await as("owner")).call("member_reset_code", PERSON_ID.member2);
    expect(Number((await sql`select count(*)::int as n from app.notifications`)[0]!.n)).toBe(total);
  },

  /* ── H6: 일정 알림 '멤버에게도' — 손쪽 0 · '나만'은 만든 사람 · 같은 날 두 번 안 감 ── */
  H6: async () => {
    const today = todayKey();
    const o = await as("owner");
    const made: string[] = []; // 시험 자료의 이달 일정이 마침 오늘이면(달마다 하루) 그 알림도 와서, 여기서 만든 둘만 세요
    for (const alarm of ["all", "me"] as const) {
      const s = (await o.call("calendar_event_create", { start: today, name: `오늘 일정 ${alarm}`, alarm })).body;
      expect(s.ok).toBe(true);
      const id = (s.data as { id: string }).id;
      made.push(id);
      mutate((db) => {
        db.calendar_events.push({ id, name: `오늘 일정 ${alarm}`, start: today, end: null, color: 0, alarm, by: PERSON_ID.owner! });
      });
    }
    const got = await dailyCalendarNotes(sql, { origin: ORIGIN, push: false });
    mutate((db) => {
      runDaily(db, new Date(), true);
    });
    const fakeGot = new Set(getDb().notifications.filter((n) => n.kind === "calendar").map((n) => n.to_id));
    for (const who of ["guest", "pending", "rejected", "world_only", "left", "member1", "member2", "co", "owner"] as const) {
      const id = PERSON_ID[who];
      const want = who === "owner" ? 2 : ["member1", "member2", "co"].includes(who) ? 1 : 0;
      const rows = id ? await sql`select group_key from app.notifications where to_id = ${id} and kind = 'calendar' and ref_id = any(${made})` : [];
      expect(rows.length, `${who} 일정 알림(서버)`).toBe(want);
      expect(id ? fakeGot.has(id) : false, `${who} 일정 알림(가짜)`).toBe(want > 0);
    }
    const memberish = (await sql`select id from app.members where role in ('member', 'co', 'owner')`).map((r) => r.id as string);
    expect(got.sort()).toEqual(memberish.sort());
    // 같은 날 두 번 안 감
    expect(await dailyCalendarNotes(sql, { origin: ORIGIN, push: false })).toEqual([]);
    // 알림 창의 줄(두 문이 같은 답) — 갈 곳은 그날의 캘린더
    const page = await listOf("member1");
    expect(page.items.find((i) => i.kind === "calendar")).toMatchObject({ title: "오늘 일정 all", to: { t: "day", date: today } });
  },

  /* ── Z40: 홈 화면 아이콘 길 · 웹 앱 설명서(tests/db/appicon.test.ts에서 — 여기서는 그 시험이 있는지만) ── */
  Z40: async () => {
    const { existsSync } = await import("node:fs");
    expect(existsSync(new URL("./appicon.test.ts", import.meta.url))).toBe(true);
  },
};

describe("정답지 — B13 줄(서버 문 · 가짜 문)", () => {
  const lines = SHEET.filter((l) => l.since === "B13" && !l.via.includes("inner"));
  it("B13에서 켠 줄마다 해 보는 일이 있고, 해 보는 일마다 정답지 줄이 있어요", () => {
    expect(Object.keys(PROBES).sort()).toEqual(lines.map((l) => l.id).sort());
  });
  for (const l of lines) it(`${l.id}: ${l.say}`, async () => PROBES[l.id]!());
});

describe("되는 쪽(B13) — 서버 문과 가짜 문이 같은 답", () => {
  it("알림 창 · 읽음 · 모두 읽음 · 쪽(사람마다)", async () => {
    for (const who of ["member1", "member2", "co", "owner"] as const) {
      const b = await as(who);
      const p = (await sameAnswer(b, "notify_list", [PAGE])).data as NotifyPage;
      const first = p.items.find((i: NotifyItem) => !i.read);
      if (first) await sameAnswer(b, "notify_read", [[first.id]]);
      await sameAnswer(b, "notify_count", []);
      await sameAnswer(b, "notify_read", ["all"]);
      await sameAnswer(b, "notify_list", [{ page: 1, per: 5 }]);
    }
  });
  it("알림 설정: 종류 · 사이트 안 · 방해 금지 — 고치고 다시 읽기 · 이 기기의 기기 알림", async () => {
    const { b, d } = await deviceFor("member1");
    fakeTo("member1", true);
    await sameAnswer(b, "notify_prefs_set", [{ kinds: { memo: false, calendar: false }, site: false, dnd: { on: true, from: "23:30", to: "06:00" }, endpoint: d.endpoint }], undefined, new Set(["push_key"]));
    const v = await sameAnswer(b, "notify_prefs_get", [d.endpoint], undefined, new Set(["push_key"]));
    expect(v.data).toMatchObject({ site: false, push_here: true, push_devices: 1, dnd: { on: true, from: "23:30", to: "06:00" } });
    await sameAnswer(b, "notify_prefs_get", ["https://fcm.googleapis.com/fcm/send/other"], undefined, new Set(["push_key"]));
    // (서버만) 같은 기기에서 새로 로그인하면 "이 기기"는 꺼진 것으로(옛 로그인에 매인 줄 — 다시 켜면 지금 로그인에 매어요) ·
    // 옛 로그인이 끝나면 켠 기기 수에서도 빠져요(보내는 길과 같은 셈)
    const again = await as("member1", "all", true);
    expect(((await again.call("notify_prefs_get", d.endpoint)).body.data as { push_here: boolean; push_devices: number })).toMatchObject({ push_here: false, push_devices: 1 });
    await sql`update app.sessions set expires_at = now() - interval '1 minute' where token_hash = (select session_hash from app.push_devices where endpoint = ${d.endpoint})`;
    expect(((await again.call("notify_prefs_get", d.endpoint)).body.data as { push_devices: number }).push_devices).toBe(0);
    expect((await again.call("push_device_add", reg(d))).body).toEqual({ ok: true, data: { devices: 1 } });
    expect(((await again.call("notify_prefs_get", d.endpoint)).body.data as { push_here: boolean }).push_here).toBe(true);
  });
  it("둘이 동시에 같은 글에 댓글 — 받는 사람에게 안 읽은 알림은 한 줄", async () => {
    await (await as("member1")).call("notify_read", "all");
    const a = await as("member2");
    const c = await as("co");
    await Promise.all([a.call("comment_create", "p-일기-all", { body: "동시 1" }), c.call("comment_create", "p-일기-all", { body: "동시 2" })]);
    const open = (await notesOf("member1")).filter((n) => n.group_key === "post:p-일기-all:comments" && !n.read);
    expect(open.map((n) => n.count)).toEqual([2]);
    expect(open[0]!.actor_id, "여러 사람이면 이름 칸을 비움").toBeNull();
  });
});

describe("예산(24 문서 5-1) — B13의 화면 · 버튼", () => {
  it("켜 둔 탭 1시간(종 숫자 다시 받기 4번) · 알림 창 열기 · 읽음 · 기기 알림 켜기", async () => {
    const m = doorMeter();
    const used: [string, typeof m.used][] = [];
    const take = (name: string) => {
      used.push([name, { ...m.used, byDoor: { ...m.used.byDoor } }]);
      m.reset();
    };
    const b = await as("owner", "all", true);
    metering = m;
    m.reset();
    for (let i = 0; i < 4; i++) await b.call("notify_count");
    take("켜 둔 탭 1시간(종 숫자 4번 — NOTI_POLL 15분)");
    await b.call("notify_list", PAGE);
    take("알림 창 열기");
    await b.call("notify_read", "all");
    take("모두 읽음");
    await b.call("notify_prefs_get", null);
    take("알림 설정 창");
    await b.call("push_device_add", reg(newDevice()));
    take("기기 알림 켜기");
    metering = null;
    console.log(`[예산 B13] ${used.map(([n, u]) => `${n}: 호출 ${u.calls}번 · DB 물음 ${u.queries}번 · DB에서 ${(u.dbBytes / KB).toFixed(2)}KB · 브라우저로 ${(u.outBytes / KB).toFixed(2)}KB`).join(" / ")}`);
    expect(overBudget(used[0]![1], BUDGET.idleHour, used[0]![0])).toEqual([]);
    expect(overBudget(used[1]![1], BUDGET.screen, used[1]![0])).toEqual([]);
    for (const [n, u] of used.slice(2)) expect(overBudget(u, BUDGET.action, n)).toEqual([]);
  });
});

/* ── PUSH1(2026-12-27 · 29 문서 4장) — 기록 · 급함 · 다시 보내기 · 시험 알림 · 옛 주소 빼기 ─────────── */

const PUSH1: Record<string, () => Promise<void>> = {
  /* ── Z38-owner: 시험 알림 = 주인만(자기 기기를 켜 둔 사람도 거절) ── */
  "Z38-owner": async () => {
    for (const who of ["guest", "pending", "rejected", "world_only", "member1", "co", "left"] as const) {
      const b = await as(who, "all", true);
      const d = newDevice();
      if (!(GUESTY as readonly string[]).includes(who)) {
        fakeTo(who, true);
        expect((await both(b, "push_device_add", reg(d))).map((r) => r.ok), `${who} 기기 등록`).toEqual([true, true]);
      }
      for (const ep of [d.endpoint, null, "javascript:alert(1)/x"]) await sameAnswer(b, "push_test", [ep], DENY);
    }
    expect(sent, "밖으로 보낸 것").toHaveLength(0);
    expect((await sql`select n from app.rate_counters where kind = 'push_test'`).length, "횟수도 안 셈").toBe(0);
  },

  /* ── Z38-test: 주인의 이 기기 하나로만 · 답에 주소 0 · 횟수 막기 ── */
  "Z38-test": async () => {
    const { d: other } = await deviceFor("member1");
    const { d: second } = await deviceFor("owner"); // 주인의 다른 기기(다른 로그인)
    const { b, d } = await deviceFor("owner");
    const call = async (ep: unknown) => (await b.call("push_test", ep)).body as R;
    for (const ep of [other.endpoint, second.endpoint, null]) expect(norm(await call(ep)), "이 기기가 아닌 주소").toEqual({ ok: true, data: { state: "off" } });
    expect(sent).toHaveLength(0);
    const got = await call(d.endpoint);
    expect(got.data).toEqual({ state: "ok", service: "google", status: 201, why: null, tries: 1 } satisfies PushTestView);
    expect(JSON.stringify(got), "답에 주소 · 열쇠 0").not.toMatch(/https:|p256dh|auth/);
    expect(sent.map((x) => x.endpoint)).toEqual([d.endpoint]);
    const [home] = await sql`select name from app.home_public`;
    expect(decrypt(d, sent[0]!.body)).toMatchObject({ t: home!.name, b: "시험 알림이 잘 왔어요", u: "/admin/trash?tab=ver" });
    expect((await notesOf("owner")).some((n) => n.group_key === "push_test"), "종 모양에는 안 생김").toBe(false);
    // 횟수 막기 — PUSH_TEST.tries번까지(지금까지 네 번)
    for (let i = 4; i < PUSH_TEST.tries; i++) expect((await call(d.endpoint)).ok).toBe(true);
    sent = [];
    expect(norm(await call(d.endpoint))).toEqual({ ok: false, error: "blocked", reason: "flood" });
    expect(sent).toHaveLength(0);
  },

  /* ── S22-old: 바뀐 주소로 다시 등록 — 내 옛 줄만 빠짐 ── */
  "S22-old": async () => {
    const { d: mine } = await deviceFor("owner");
    const { b, d: before } = await deviceFor("member1");
    const next = newDevice();
    await sameAnswer(b, "push_device_add", [{ ...reg(next), old: before.endpoint }], { ok: true, data: { devices: 1 } });
    const rows = async () => (await sql`select endpoint from app.push_devices`).map((r) => r.endpoint as string).sort();
    expect(await rows()).toEqual([mine.endpoint, next.endpoint].sort());
    expect(getDb().push_devices.map((p) => p.endpoint).sort()).toEqual([mine.endpoint, next.endpoint].sort());
    // 남의 기기 주소를 old로 보내도 그 줄은 그대로 · 이상한 값은 없는 셈
    await sameAnswer(b, "push_device_add", [{ ...reg(next), old: mine.endpoint }], { ok: true, data: { devices: 1 } });
    await sameAnswer(b, "push_device_add", [{ ...reg(next), old: { x: 1 } }], { ok: true, data: { devices: 1 } });
    expect(await rows()).toEqual([mine.endpoint, next.endpoint].sort());
  },
};

describe("정답지 — PUSH1 줄(기기 알림 고침)", () => {
  const lines = SHEET.filter((l) => l.since === "PUSH1");
  it("켠 줄마다 해 보는 일이 있어요", () => {
    expect(Object.keys(PUSH1).sort()).toEqual(lines.map((l) => l.id).sort());
  });
  for (const l of lines) it(`${l.id}: ${l.say}`, async () => PUSH1[l.id]!());
});

describe("보낸 결과의 기록 · 다시 보내기(29 문서 4장 1 · 3 · 4번)", () => {
  const M1 = PERSON_ID.member1!;
  /** 멤버 1에게 한 번 보내고 — 남은 기록과 결과 */
  async function sendOnce() {
    const lines: string[] = [];
    const [r] = await sendPushes(sql, [M1], { origin: ORIGIN, log: (l) => lines.push(l) });
    return { r: r!, lines };
  }
  /** 기록에 있으면 안 되는 것 — 기기 주소 · 사람 번호 · 별명 · 홈 이름 · 글 */
  async function clean(lines: string[], ...devices: Device[]) {
    const text = lines.join("\n");
    const [home] = await sql`select name from app.home_public`;
    const people = (await sql`select nickname from app.members`).map((r) => r.nickname as string);
    for (const no of ["https:", "googleapis", M1, home!.name as string, ...people, ...devices.flatMap((d) => [d.endpoint.split("/").pop()!, d.p256dh, d.auth]), "댓글"]) expect(text, `기록에 ${no} 0`).not.toContain(no);
  }

  it("잘 갔으면 한 줄 — 역할 · 보낸 수 · 서비스와 숫자 · 급함으로 보냄", async () => {
    const { d } = await deviceFor("member1");
    const { r, lines } = await sendOnce();
    expect(r).toMatchObject({ sent: 1, gone: 0, failed: 0 });
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^\[push\] role=member devices=1 sent=1 gone=0 failed=0 answers=google:201 tries=1 ms=\d+$/);
    expect(sent[0]!.headers.Urgency).toBe("high");
    await clean(lines, d);
  });

  it("건너뛰면 그 까닭 한 줄 — 기기 없음 · 새 알림 없음 · 볼 수 없는 글 · 방해 금지", async () => {
    expect((await sendOnce()).lines[0]).toMatch(/^\[push\] role=member skip=no_device ms=\d+$/);
    const { b } = await deviceFor("member1");
    await trash("p-일기-all", true);
    expect((await sendOnce()).lines[0]).toMatch(/skip=unseen/);
    await trash("p-일기-all", false);
    await b.call("notify_prefs_set", { dnd: { on: true, from: "00:00", to: "00:00" } });
    const dnd = await sendOnce();
    expect(dnd.r.held).toBe(true);
    expect(dnd.lines[0]).toMatch(/skip=dnd/);
    await b.call("notify_prefs_set", { dnd: { on: false } });
    await b.call("notify_read", "all");
    expect((await sendOnce()).lines[0]).toMatch(/skip=none/);
    expect(sent).toHaveLength(0);
  });

  it("연결이 끊기면 두 번까지 다시 — 셋째에 되면 보낸 것 · 같은 Topic", async () => {
    const { d } = await deviceFor("member1");
    let n = 0;
    answer = () => {
      if (++n < 3) throw Object.assign(new TypeError("fetch failed https://secret.example"), { cause: { code: "ECONNRESET" } });
      return 201;
    };
    const { r, lines } = await sendOnce();
    expect(r).toMatchObject({ sent: 1, failed: 0 });
    expect(sent).toHaveLength(1 + PUSH_RETRY.waitsMs.length);
    expect(new Set(sent.map((x) => x.headers.Topic)).size, "폰에는 하나만").toBe(1);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("answers=google:201 tries=3");
    await clean(lines, d);
  });

  it("끝까지 못 닿으면 실패 한 줄 — 까닭의 짧은 이름만 · 기기 줄은 그대로", async () => {
    const { d } = await deviceFor("member1");
    answer = () => {
      throw Object.assign(new TypeError("fetch failed https://secret.example"), { cause: { code: "ECONNRESET" } });
    };
    const { r, lines } = await sendOnce();
    expect(r).toMatchObject({ sent: 0, gone: 0, failed: 1 });
    expect(lines[0]).toContain("sent=0 gone=0 failed=1 answers=google:ECONNRESET tries=3");
    await clean(lines, d);
    expect((await sql`select 1 from app.push_devices`).length).toBe(1);
  });

  it("429 · 5xx는 다시 · 400 · 403 · 404 · 410은 한 번만(404 · 410은 줄을 지움)", async () => {
    for (const [status, tries, gone] of [[429, 3, 0], [500, 3, 0], [503, 3, 0], [400, 1, 0], [403, 1, 0], [404, 1, 1], [410, 1, 1]] as const) {
      await sql`delete from app.push_devices`;
      await deviceFor("member1");
      sent = [];
      answer = () => status;
      const { r, lines } = await sendOnce();
      expect(sent, `${status} 보낸 횟수`).toHaveLength(tries);
      expect(r, String(status)).toMatchObject({ sent: 0, gone, failed: 1 - gone });
      expect(lines[0]).toContain(`answers=google:${status} tries=${tries}`);
      expect((await sql`select 1 from app.push_devices`).length, `${status} 뒤 기기 줄`).toBe(1 - gone);
    }
  });

  it("기기 둘 가운데 하나만 실패해도 다른 하나는 가고 한 줄에 같이", async () => {
    const { b, d: a } = await deviceFor("member1");
    const c = newDevice("web.push.apple.com");
    expect((await b.call("push_device_add", reg(c))).body.ok).toBe(true);
    answer = (ep) => (ep === a.endpoint ? 403 : 201);
    const { r, lines } = await sendOnce();
    expect(r).toMatchObject({ sent: 1, failed: 1 });
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("devices=2 sent=1 gone=0 failed=1 answers=google:403,apple:201 tries=1,1");
    await clean(lines, a, c);
  });

  it("한 사람의 기기가 답이 없어도 다른 사람의 알림은 바로 가요", async () => {
    const { d: slow } = await deviceFor("member1");
    const { d: fast } = await deviceFor("owner");
    let open!: () => void;
    const gate = new Promise<void>((ok) => (open = ok));
    const got: string[] = [];
    _setPushTransportForTests(async (endpoint) => {
      if (endpoint === slow.endpoint) await gate;
      got.push(endpoint);
      if (endpoint === fast.endpoint) open(); // 주인 것이 먼저 가야 멤버 1의 것이 풀려요(차례로 기다리면 여기서 멈춰요)
      return { status: 201 };
    });
    const r = await sendPushes(sql, [M1, PERSON_ID.owner!], { origin: ORIGIN, log: () => undefined });
    expect(got).toEqual([fast.endpoint, slow.endpoint]);
    expect(r.map((x) => [x.to, x.sent])).toEqual([[M1, 1], [PERSON_ID.owner, 1]]);
  });

  it("시험 알림의 답: 없는 기기(410 — 줄도 지움) · 거절 · 못 닿음", async () => {
    const { b, d } = await deviceFor("owner");
    const test = async () => ((await b.call("push_test", d.endpoint)).body as { data: PushTestView }).data;
    answer = () => 403;
    expect(await test()).toEqual({ state: "refused", service: "google", status: 403, why: null, tries: 1 });
    answer = () => {
      throw Object.assign(new Error("x"), { name: "TimeoutError" });
    };
    expect(await test()).toEqual({ state: "unreached", service: "google", status: null, why: "TimeoutError", tries: 3 });
    answer = () => 410;
    expect(await test()).toEqual({ state: "gone", service: "google", status: 410, why: null, tries: 1 });
    expect(await test()).toEqual({ state: "off" });
  });
});
