import sharp from "sharp";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { NotifyPage } from "@/lib/data/types";
import { _setHashCostForTests } from "@/lib/server/password";
import { _setPushTransportForTests, type PushTransport } from "@/lib/server/push/send";
import { _setStorageForTests } from "@/lib/server/storage";
import { MSG_EDIT_H, MSG_MAX, MSG_PAGE, MSG_PHOTOS, PRESENCE, RT_ROOMS, UNREAD } from "@/lib/world/limits";
import type { LivePass, MsgLine, MsgPage, MsgSent, PlayPrefs, PlayView, WorldDetail } from "@/lib/world/types";
import { SHEET } from "../access/sheet";
import { peopleOf, type Person } from "../access/types";
import { PERSON_ID } from "../seed/people";
import { P, R, addMsg, seedPlay } from "../seed/playSeed";
import { SEED_HASH_LOGN, delegatesOf } from "../seed/seedDb";
import { W, clearWorlds, seedWorlds } from "../seed/worldSeed";
import { browserKit, restoreDb, snapshotDb, type Browser, type LOGIN, type Snap } from "./browser";
import { decrypt, newDevice, reg, type Device } from "./device";
import { asReader, connect } from "./helpers";
import { canSend, fakeLiveEnv, sentAll, type Sent } from "./live";
import { memoryStore, type MemStore } from "./memStore";

/**
 * 정답지 — 세계형 W2-③(고치기 · 지우기 · 귓속말 · 주사위 · 안 읽음 · 알림 · 사진과 영상)의 줄을 서버 문 · 안쪽 읽기 · 실시간 표에 해 봐요.
 * 자리와 방은 tests/seed/playSeed.ts(GM = 멤버 1 · 공동 GM = 멤버 2 · 하나 = 공동 작성자 · 두울 = 둘째 공동 작성자 · 세엣(사망) = 세계 전용 멤버).
 */
const sql = connect(12);
_setHashCostForTests(SEED_HASH_LOGN);
const { Browser } = browserKit(sql);
const env = fakeLiveEnv();
const id = (who: Person) => PERSON_ID[who]!;
const DENY = { ok: false, error: "forbidden" };
const NONE = { ok: false, error: "notfound" };
const stop = (reason: string) => ({ ok: false, error: "blocked", reason });
const bad = (...fields: string[]) => ({ ok: false, error: "invalid", fields });
const line = (n: string) => SHEET.find((l) => l.id === n)!;
let seq = 0;
const key = () => `t-line-${String(++seq).padStart(16, "0")}`;

let snap: Snap;
let live = true;
let store: MemStore;
let browsers = new Map<string, Browser>();
let pushed: { endpoint: string; body: Uint8Array }[] = [];
const transport: PushTransport = async (endpoint, init) => {
  pushed.push({ endpoint, body: init.body });
  return { status: 201 };
};
async function as(who: Person, keep = false): Promise<Browser> {
  if (who === "guest" || who === "left") return new Browser();
  const had = browsers.get(who);
  if (had) return had;
  const b = new Browser();
  await b.signIn(who as keyof typeof LOGIN, keep);
  browsers.set(who, b);
  return b;
}
const call = async (who: Person, door: string, ...args: unknown[]) => (await (await as(who)).call(door, ...args)).body;
const good = async <T,>(who: Person, door: string, ...args: unknown[]): Promise<T> => {
  const r = await call(who, door, ...args);
  expect(r.ok, `${who} ${door} ${JSON.stringify(r)}`).toBe(true);
  return r.data as T;
};
const inner = async (who: Person, q: string) => {
  const got = await asReader(sql, PERSON_ID[who], (tx) => tx.unsafe(q));
  return got.kind === "rows" ? (got.rows as Record<string, unknown>[]) : [];
};
const me = (c: string) => ({ t: "char", id: c });
const acct = { t: "acct" };
const say = (who: Person, room: string, as_: unknown, text = "안녕하세요", more: unknown = {}) => call(who, "w_msg_send", room, as_, text, more, key());
const sent = async (who: Person, room: string, as_: unknown, text: string, more: unknown = {}) => ((await good<MsgSent>(who, "w_msg_send", room, as_, text, more, key())).id);
const page = (who: Person, room: string = R.open, at: unknown = null) => good<MsgPage>(who, "w_msgs", room, at);
const lineOf = async (who: Person, msg: string, room: string = R.open): Promise<MsgLine | undefined> => (await page(who, room)).lines.find((l) => l.id === msg);
const play = (who: Person) => good<PlayView>(who, "w_play", W.guest);
const unread = async (who: Person, room: string = R.open) => (await play(who)).rooms.find((r) => r.id === room)?.unread;
const bell = async (who: Person) => good<NotifyPage>(who, "notify_list", { page: 1, per: 6 });
const notes = async (who: Person) => (await sql`select kind, ref_id, count from app.notifications where to_id = ${id(who)} and read_at is null and kind in ('w_msg', 'w_call') order by kind`).map((r) => `${r.kind} ${r.ref_id} ${r.count}`);
const num = { t: "num", n: 2, s: 6, m: 1 };
const rt = async (room: string) => (await sql`select rt_key from app.w_rooms where id = ${room}`)[0]!.rt_key as string;
const wire = async (): Promise<Sent[]> => (live ? sentAll(sql) : []);
const wipe = async () => void (live && (await sql`delete from realtime.messages`));
/** 지운 · 고친 글의 옛 내용이 DB 어디에도 없나 — 세계의 모든 표 · 번호표 · 알림 · 실시간 표를 글자로 훑어요 */
async function nowhere(word: string): Promise<string[]> {
  const tables = (await sql`select n.nspname || '.' || c.relname as t from pg_class c join pg_namespace n on n.oid = c.relnamespace where c.relkind = 'r' and n.nspname in ('app', 'realtime')`).map((r) => r.t as string);
  const out: string[] = [];
  for (const t of tables) if ((await sql.unsafe(`select 1 from ${t} x where x::text like '%${word}%' limit 1`)).length) out.push(t);
  return out;
}

const png = async (color: string) => new Uint8Array(await sharp({ create: { width: 40, height: 24, channels: 3, background: color } }).png().toBuffer());
async function upload(who: Person, bytes: Uint8Array, type = "image/png", kind = "image"): Promise<string> {
  const t = await good<{ upload_id: string; put_url: string }>(who, "upload_begin", { name: "사진", type, bytes: bytes.byteLength, kind });
  expect(store.browserPut(t.put_url, bytes, { type })).toBe(200);
  const r = await good<{ ref: { file: string } }>(who, "upload_finish", t.upload_id);
  return r.ref.file;
}
/** 영상 줄 하나를 바로 넣어요(진짜 영상을 만드는 일은 files.test.ts가 봐요) */
async function loose(file: string, who: Person, type: string): Promise<string> {
  await sql`insert into app.files (id, owner_id, state, type, bytes, name, w, h, variants) values (${file}, ${id(who)}, 'temp', ${type}, 10, 'x', 16, 9, '{orig}')`;
  return file;
}

beforeAll(async () => {
  snap = await snapshotDb(sql);
  live = await canSend(sql);
});
beforeEach(async () => {
  await restoreDb(sql, snap);
  browsers = new Map();
  pushed = [];
  store = memoryStore();
  _setStorageForTests(store);
  _setPushTransportForTests(transport);
  await sql`update app.home_private set delegates = ${sql.json(delegatesOf("all"))}`;
  await sql`delete from app.rate_counters`;
  await seedWorlds(sql);
  await seedPlay(sql);
  await sql`delete from app.notifications where kind like 'w\\_%'`;
  await sql`delete from app.w_notify`;
  await wipe();
  env.set();
});
afterEach(async () => {
  _setPushTransportForTests(null);
  await sql`delete from app.push_devices`;
  await sql`delete from app.files where state = 'w_msg' or id like 'v-%'`;
});
afterAll(async () => {
  env.clear();
  _setStorageForTests(memoryStore());
  await clearWorlds(sql);
  await restoreDb(sql, snap);
  await sql.end();
});

const PROBES: Record<string, () => Promise<void>> = {
  /* ── 귓속말 ── */
  N5: async () => {
    for (const who of ["co", "world_only", "owner"] as const) await good(who, "w_seen", R.open, null, false);
    const before = new Map<Person, number | undefined>();
    for (const who of peopleOf(line("N5"))) before.set(who, await unread(who));
    await wipe();
    const m = await sent("member1", R.open, acct, "CANARY-W1 두울아, 뒤를 봐. @하나", { to: [P.two] });
    for (const who of peopleOf(line("N5"))) {
      const all = [await call(who, "w_msgs", R.open, null), await call(who, "w_msgs", R.open, { after: "2000-01-01T00:00:00Z", touch: null }), await call(who, "w_play", W.guest), await inner(who, "select id, body, scope from app.w_messages"), await inner(who, "select * from app.w_message_targets")];
      for (const no of ["CANARY-W1", m]) expect(JSON.stringify(all), `${who} ${no}`).not.toContain(no);
      expect(await unread(who), `${who} 안 읽음 수`).toBe(before.get(who));
      expect(await call(who, "w_msg_edit", m, "x", key()), who).toEqual(who === "guest" ? expect.objectContaining({ ok: false }) : NONE);
      expect(await call(who, "w_msg_delete", m, key()), who).toEqual(who === "guest" ? expect.objectContaining({ ok: false }) : NONE);
    }
    // 같은 방의 다른 사람에게는 알림도(글에 @이름이 있어도) 0
    expect([await notes("co"), await notes("world_only")]).toEqual([[], []]);
    expect(await notes("co2")).toEqual([`w_msg ${R.open} 1`]);
  },
  "N5-ok": async () => {
    const m = await sent("member1", R.open, acct, "CANARY-W1", { to: [P.two, P.dead] });
    const own = { co2: [P.two], world_only: [P.dead], member1: [P.dead, P.two], member2: [P.dead, P.two] } as const;
    for (const who of ["co2", "world_only", "member1", "member2"] as const) expect(await lineOf(who, m), who).toMatchObject({ text: "CANARY-W1", scope: "chars", to: own[who] }); // 사망한 캐릭터의 주인도 · 다른 받는 이는 안 보여요
    expect((await page("co2")).lines.map((l) => l.id)).toContain(m);
  },
  Y22: async () => {
    const k = await rt(R.open);
    const m = await sent("member1", R.open, acct, "CANARY-W1", { to: [P.two] });
    for (const who of peopleOf(line("Y22"))) expect((await good<Extract<LivePass, { on: true }>>(who, "w_rt_token", R.open)).hear.filter((t) => t.endsWith(":g") || t.endsWith(P.two)), who).toEqual([]);
    expect((await good<Extract<LivePass, { on: true }>>("guest", "w_rt_token", R.open)).hear).toEqual([`w:${k}:a`, `w:${k}:t`]);
    if (!live) return;
    const all = (await wire()).sort((x, y) => (x.topic < y.topic ? -1 : 1)); // 한 번에 보낸 것이라 차례는 정해져 있지 않아요
    expect(all.map((s) => [s.topic, s.event])).toEqual([[`w:${k}:c:${P.two}`, "line"], [`w:${k}:g`, "line"]]);
    expect(all[0]!.payload).toMatchObject({ l: await lineOf("co2", m) });
    expect(all[1]!.payload).toMatchObject({ l: await lineOf("member1", m) });
    // 두 번째 귓속말의 "바로 앞 줄"은 그 채널의 앞 줄이에요(방 전체 줄이 사이에 있어도)
    await sent("co", R.open, me(P.one), "사이의 글");
    await wipe();
    await sent("member1", R.open, acct, "둘째", { to: [P.two] });
    const at = (await lineOf("co2", m))!.at;
    expect((await wire()).map((s) => s.payload.prev)).toEqual([at, at]);
    const mk = (await good<Extract<LivePass, { on: true }>>("member1", "w_rt_token", R.open)).marks;
    const mine = (await good<Extract<LivePass, { on: true }>>("co2", "w_rt_token", R.open)).marks;
    expect([Object.keys(mk).sort(), Object.keys(mine).sort()]).toEqual([["a", "g"], ["a", `c:${P.two}`]]);
    expect(mk.g).toBe(mine[`c:${P.two}`]);
  },
  Y46: async () => {
    const before = (await sql`select count(*)::int as n from app.w_messages`)[0]!.n;
    for (const who of peopleOf(line("Y46"))) for (const a of [acct, { t: "name", name: "누구" }]) expect((await say(who, R.open, a, "x", { to: [P.two] })).ok, who).toBe(false);
    expect(await say("co", R.open, me(P.one), "x", { to: [P.two] }), "내 캐릭터로는 못 골라요").toEqual(DENY);
    for (const to of [[P.shut], ["no-such"], [P.two, "no-such"]]) expect(await say("member1", R.open, acct, "x", { to })).toEqual(bad("to"));
    for (const more of [{ to: [] }, { to: "x" }, { to: [3] }, { media: "x" }, { media: Array(MSG_PHOTOS + 1).fill("a").map((x, i) => `${x}${i}`) }, 3]) expect(await say("member1", R.open, acct, "x", more), JSON.stringify(more)).toEqual(bad("more"));
    const [mine, theirs] = [await loose("v-mine", "co", "image/png"), await loose("v-theirs", "co2", "image/png")];
    await loose("v-clip", "co", "video/mp4");
    await loose("v-font", "co", "font/woff2");
    for (const media of [[theirs], [mine, theirs], [mine, "v-clip"], ["v-font"], ["no-such"]]) expect(await say("co", R.open, me(P.one), "x", { media }), media.join()).toEqual(bad("media"));
    expect((await sql`select count(*)::int as n from app.w_messages`)[0]!.n, "아무것도 안 남아요").toBe(before);
    expect((await sql`select state from app.files where id = ${mine}`)[0]!.state).toBe("temp");
  },
  /* ── 주사위 ── */
  N7: async () => {
    const d = await good<MsgSent>("co", "w_dice", R.open, me(P.one), { t: "pick", items: ["choice-secret", "choice-secret"] }, true, key());
    for (const who of peopleOf(line("N7"))) {
      expect(JSON.stringify([await call(who, "w_msgs", R.open, null), await inner(who, "select id, body, card from app.w_messages")]), who).not.toContain("choice-secret");
      expect(await notes(who === "co2" || who === "world_only" ? who : "co")).toEqual([]);
    }
    for (const who of ["co", "member1", "member2"] as const) expect(await lineOf(who, d.id), who).toMatchObject({ kind: "dice", scope: "chars", dice: { secret: true, opened: false } });
    if (live) expect((await wire()).map((s) => s.topic.split(":").slice(2).join(":")).sort()).toEqual([`c:${P.one}`, "g"]);
    // 공개하면 모두에게 · 줄의 자리(때)는 그대로 · 끊겨 있던 사람도 "바뀐 줄"로 받아요
    const base = await page("co2");
    await good("co", "w_dice_open", d.id, key());
    const open = await lineOf("guest", d.id);
    expect(open).toMatchObject({ scope: "room", to: [], at: d.at, dice: { secret: true, opened: true } });
    const got = await page("co2", R.open, { after: new Date(Date.parse(d.at) + 60_000).toISOString(), touch: base.touch });
    expect(got.changed.map((l) => l.id)).toEqual([d.id]);
    expect(await call("co", "w_dice_open", d.id, key()), "두 번 공개").toEqual(stop("late"));
  },
  Y43: async () => {
    // 값 · 결과를 끼워 보내도 서버가 굴려요
    for (let i = 0; i < 12; i++) {
      const d = await good<MsgSent>("co", "w_dice", R.open, me(P.one), { ...num, rolls: [6, 6], total: 99, at: 1 }, false, key());
      const l = (await lineOf("guest", d.id))!;
      const c = l.dice as { rolls: number[]; t: string };
      expect([c.rolls.length, c.rolls.every((x) => x >= 1 && x <= 6), l.text.includes("99")]).toEqual([2, true, false]);
    }
    for (const ask of [null, { t: "num", n: 0, s: 6, m: 0 }, { t: "num", n: 21, s: 6, m: 0 }, { t: "num", n: 1, s: 1, m: 0 }, { t: "num", n: 1.5, s: 6, m: 0 }, { t: "pick", items: ["하나뿐"] }, { t: "pick", items: ["", "x"] }, { t: "x" }]) expect(await call("co", "w_dice", R.open, me(P.one), ask, false, key()), JSON.stringify(ask)).toEqual(bad("dice"));
    expect(await call("co", "w_dice", R.open, { t: "name", name: "x" }, num, false, key())).toEqual(bad("as"));
    // 누가 굴리나 = 누가 쓰나와 같은 답
    expect(await call("co2", "w_dice", R.open, me(P.one), num, false, key())).toEqual(DENY);
    expect(await call("world_only", "w_dice", R.open, me(P.dead), num, false, key())).toEqual(stop("char_dead"));
    expect(await call("co", "w_dice", R.done, me(P.one), num, false, key())).toEqual(stop("room_done"));
    for (const who of ["co", "owner"] as const) expect(await call(who, "w_dice", R.open, acct, num, false, key())).toEqual(DENY);
    // 남의 비밀 주사위 공개
    const d = await good<MsgSent>("co", "w_dice", R.open, me(P.one), num, true, key());
    for (const who of peopleOf(line("Y43"))) expect(await call(who, "w_dice_open", d.id, key()), who).toEqual(who === "guest" ? expect.objectContaining({ ok: false }) : who === "member1" || who === "member2" ? DENY : NONE);
    // GM이 시스템 계정으로 굴린 비밀 = GM 쪽만 · 굴린 GM만 공개
    const g = await good<MsgSent>("member1", "w_dice", R.open, acct, num, true, key());
    expect([(await lineOf("member2", g.id))?.scope, await lineOf("co", g.id), await lineOf("owner", g.id)]).toEqual(["gm", undefined, undefined]);
    expect(await call("member2", "w_dice_open", g.id, key())).toEqual(DENY);
    await good("member1", "w_dice_open", g.id, key());
    expect((await lineOf("guest", g.id))?.scope).toBe("room");
  },
  "R15-dice": async () => {
    const k = key();
    const b = await as("co");
    const rs = await Promise.all([1, 2, 3].map(() => b.call("w_dice", R.open, me(P.one), num, false, k)));
    expect(rs[0]!.body.ok).toBe(true);
    for (const r of rs) expect(r.body).toEqual(rs[0]!.body);
    expect((await sql`select 1 from app.w_messages where room_id = ${R.open} and kind = 'dice'`).length).toBe(1);
  },
  /* ── 손댄 기록 ── */
  N8: async () => {
    const m = await sent("co", R.open, me(P.one), "CANARY-DEL 지울 글");
    await good("member1", "w_msg_delete", m, key());
    const g = await good<MsgSent>("member1", "w_dice", R.open, acct, num, true, key());
    for (const who of peopleOf(line("N8"))) {
      expect((await inner(who, "select * from app.w_gm_log")).length, who).toBe(0);
      expect((await inner(who, `select id from app.w_messages where id = '${g.id}'`)).length, who).toBe(0);
    }
    for (const who of ["member1", "member2"] as const) {
      const log = await inner(who, "select * from app.w_gm_log");
      expect(log.length, who).toBe(1);
      expect(log[0]).toMatchObject({ world_id: W.guest, actor_id: id("member1"), what: "msg_delete", data: { room: "CANARY-RO", who: "하나", kind: "chat" } });
      expect(JSON.stringify(log)).not.toContain("CANARY-DEL");
    }
    expect((await asReader(sql, id("member1"), (tx) => tx`delete from app.w_gm_log`)).kind, "고치거나 지울 수 없어요").toBe("denied");
  },
  /* ── 남지 않기 ── */
  N9: async () => {
    const a = await sent("co", R.open, me(P.one), "CANARY-OLD 처음 글");
    await good("co", "w_msg_edit", a, "고친 글", key());
    const file = await upload("co", await png("#336699"));
    const b = await sent("co", R.open, me(P.one), "CANARY-DEL 사진과 함께", { media: [file] });
    expect(store.keys("priv").some((k) => k.startsWith(`f/${file}/`))).toBe(true);
    const c = await sent("co", R.open, me(P.one), "CANARY-DEL 또 하나");
    await good("co", "w_msg_delete", b, key());
    await good("member1", "w_msg_delete", c, key());
    for (const word of ["CANARY-OLD", "CANARY-DEL"]) expect(await nowhere(word), word).toEqual([]);
    expect(store.keys("priv").filter((k) => k.startsWith(`f/${file}/`)), "저장소의 사진").toEqual([]);
    expect((await sql`select 1 from app.files where id = ${file}`).length).toBe(0);
    for (const who of ["guest", "co", "member1", "owner"] as const) {
      const p = await page(who);
      expect(p.lines.find((l) => l.id === a), who).toMatchObject({ text: "고친 글", edited: true, gone: null });
      expect(p.lines.find((l) => l.id === b), who).toMatchObject({ text: "", media: [], gone: "self" });
      expect(p.lines.find((l) => l.id === c), who).toMatchObject({ text: "", gone: "gm", edited: false });
      expect(await call(who, "file_url", { file })).toEqual(NONE);
    }
  },
  Y25: async () => {
    if (!live) return;
    const a = await sent("co", R.open, me(P.one), "CANARY-OLD");
    const w = await sent("member1", R.open, acct, "CANARY-DEL 귓속말", { to: [P.two] });
    expect(JSON.stringify(await wire())).toMatch(/CANARY-OLD.*CANARY-DEL/);
    await good("co", "w_msg_edit", a, "새 글", key());
    await good("member2", "w_msg_delete", w, key());
    const all = await wire();
    expect(JSON.stringify(all)).not.toMatch(/CANARY-(OLD|DEL)/);
    const k = await rt(R.open);
    expect(all.filter((s) => s.event === "fix").map((s) => s.topic).sort()).toEqual([`w:${k}:a`, `w:${k}:c:${P.two}`, `w:${k}:g`]);
    expect(all.find((s) => s.event === "fix")!.payload).toMatchObject({ l: await lineOf("guest", a) });
    // 실시간을 끈 홈이어도 예전에 보관된 줄은 지워요
    const b = await sent("co", R.open, me(P.one), "CANARY-OLD 둘");
    env.clear();
    await good("co", "w_msg_delete", b, key());
    expect(JSON.stringify(await wire())).not.toContain("CANARY-OLD");
  },
  N10: async () => {
    const m = await sent("member1", R.open, { t: "name", name: "낯선 이" }, "누가 썼을까");
    await sent("member2", R.open, acct, "또 하나");
    for (const who of peopleOf(line("N10"))) {
      const all = [await call(who, "w_msgs", R.open, null), await call(who, "w_play", W.guest), await inner(who, "select id, speaker_kind, speaker_name, body from app.w_messages")];
      for (const p of ["member1", "member2"] as const) expect(JSON.stringify(all), `${who} ${p}`).not.toContain(id(p));
      expect((await asReader(sql, id(who), (tx) => tx`select author_id, calls from app.w_messages`)).kind).toBe("denied");
    }
    expect(JSON.stringify(await wire())).not.toContain(id("member1"));
    expect((await lineOf("guest", m))?.name).toBe("낯선 이");
  },
  /* ── 내 설정 ── */
  N12: async () => {
    const last = (await page("co")).lines.at(-1)!.at;
    await good("co", "w_seen", R.open, last, true);
    await good("co", "w_pref_set", W.guest, { pin: { room: R.secret, on: true } });
    await good("co", "w_pref_set", W.guest, { mute: { room: R.open, on: true } });
    for (const who of peopleOf(line("N12"))) {
      expect((await inner(who, "select * from app.w_prefs")).length, who).toBe(0);
      const v = (await call(who, "w_play", W.guest)).data as PlayView;
      expect(v.prefs && [v.prefs.pins, v.prefs.mutes], who).toEqual(who === "guest" ? null : [[], []]);
    }
    expect((await inner("co", "select pins, mutes from app.w_prefs"))[0]).toEqual({ pins: [R.secret], mutes: [R.open] });
  },
  Y18: async () => {
    await good("co", "w_pref_set", W.guest, { called_only: true });
    await good("co", "w_pref_set", W.guest, { kind: { key: "w_call", on: false } });
    for (const who of peopleOf(line("Y18"))) expect([(await inner(who, "select * from app.w_notify")).length, (await inner(who, "select * from app.w_prefs")).length], who).toEqual([0, 0]);
    expect((await play("co")).prefs).toEqual({ pins: [], mutes: [], kinds: { w_msg: true, w_call: false, w_vote: true, w_story: true, w_done: true, w_ask: true, w_hand: true, w_battle: true, w_tracker: true }, called_only: true });
    for (const t of ["w_notify", "w_prefs"]) expect((await asReader(sql, id("co"), (tx) => tx.unsafe(`update app.${t} set updated_at = now()`))).kind).toBe("denied");
  },
  Y42: async () => {
    for (const who of peopleOf(line("Y42"))) for (const room of [R.duo, R.hide, R.shut, "no-such"]) {
      if (who === "co2" && room === R.shut) continue; // 닫힌 세계의 참여자예요
      expect(await call(who, "w_seen", room, null, true), `${who} ${room}`).toEqual(NONE);
      if (who !== "pending") for (const what of ["pin", "mute"]) expect(await call(who, "w_pref_set", W.guest, { [what]: { room, on: true } }), `${who} ${what} ${room}`).toEqual(NONE);
    }
    expect((await call("guest", "w_seen", R.open, null, true)).ok, "손님").toBe(false);
    expect(await call("pending", "w_seen", R.open, null, true), "승인 대기는 읽기만").toEqual(DENY);
    expect((await sql`select 1 from app.w_prefs where reads <> '{}' or cardinality(pins) + cardinality(mutes) > 0`).length).toBe(0);
    for (const a of [["x", true], [3, true], [null, "x"], ["2026-01-01T00:00:00Z", null]]) expect(await call("co", "w_seen", R.open, ...a)).toEqual(bad("at"));
  },
  "Y42-pref": async () => {
    for (const who of peopleOf(line("Y42-pref"))) expect((await call(who, "w_pref_set", W.guest, { called_only: true })).ok, who).toBe(false);
    for (const p of [null, {}, { called_only: "x" }, { kind: { key: "w_chase", on: true } }, { pin: { room: R.open } }, { called_only: true, pin: { room: R.open, on: true } }, { world: "x" }]) expect(await call("co", "w_pref_set", W.guest, p), JSON.stringify(p)).toEqual(bad("patch"));
    expect(await call("co", "w_pref_set", W.guest, { pin: { room: R.shut, on: true } })).toEqual(NONE);
    expect((await sql`select 1 from app.w_notify`).length).toBe(0);
    // 고정은 누른 차례대로 · 두 번 눌러도 하나 · 풀면 빠져요
    for (const r of [R.secret, R.open, R.secret]) await good("co", "w_pref_set", W.guest, { pin: { room: r, on: true } });
    expect((await good<PlayPrefs>("co", "w_pref_set", W.guest, { pin: { room: R.done, on: true } })).pins).toEqual([R.open, R.secret, R.done]);
    expect((await good<PlayPrefs>("co", "w_pref_set", W.guest, { pin: { room: R.open, on: false } })).pins).toEqual([R.secret, R.done]);
  },
  "Y42-notice": async () => {
    await sql`update app.w_worlds set notice_on = true, notice = '폭풍 장면이 나와요' where id = ${W.guest}`;
    const read = async (who: Person) => (await good<WorldDetail>(who, "w_get", W.guest)).notice_read;
    for (const who of peopleOf(line("Y42-notice"))) {
      expect((await call(who, "w_notice_ok", W.guest)).ok, who).toBe(false);
      expect(await read(who), who).toBeNull();
    }
    expect(await read("owner")).toBe(false);
    await good("owner", "w_notice_ok", W.guest);
    expect([await read("owner"), await read("co")]).toEqual([true, false]);
    await sql`update app.w_worlds set notice = '고친 주의사항' where id = ${W.guest}`;
    expect(await read("owner"), "글을 고치면 다시").toBe(false);
  },
  /* ── 사진 · 영상 ── */
  N14: async () => {
    const [a, b] = [await upload("co", await png("#112233")), await upload("member1", await png("#445566"))];
    await sent("co", R.secret, me(P.one), "", { media: [a] });
    await sent("member1", R.open, acct, "", { media: [b], to: [P.one] });
    for (const who of peopleOf(line("N14"))) for (const file of [a, b]) {
      expect(await call(who, "file_url", { file }), who).toEqual(NONE);
      expect((await inner(who, `select id from app.files where id = '${file}'`)).length, who).toBe(0);
    }
    for (const [who, file] of [["co", a], ["world_only", a], ["member1", a], ["co", b], ["member2", b]] as const) {
      const u = await good<{ url: string; w: number }>(who, "file_url", { file });
      expect([store.browserGet(u.url).status, u.w], `${who}`).toEqual([200, 40]);
    }
  },
  "Y16-msg": async () => {
    const file = await upload("co", await png("#112233"));
    const m = await sent("co", R.secret, me(P.one), "", { media: [file] });
    const rows = (who: Person) => inner(who, "select id from app.files where state = 'w_msg'").then((r) => r.length);
    for (const who of peopleOf(line("Y16-msg"))) expect(await rows(who), who).toBe(0);
    expect([await rows("co"), await rows("member2")]).toEqual([1, 1]);
    // 방에서 빠지면 그 순간부터 · 지운 메시지의 것은 줄이 남아 있더라도 GM에게도 0
    await good("member1", "w_room_chars", R.secret, { remove: [P.dead] }, key());
    expect(await rows("world_only")).toBe(0);
    await sql`update app.w_messages set deleted_at = now(), deleted_kind = 'gm' where id = ${m}`;
    expect([await rows("co"), await rows("member1")]).toEqual([0, 0]);
  },
  "S5-w": async () => {
    const pic = await upload("co", await png("#112233"));
    await loose("v-clip", "co", "video/mp4");
    await sent("co", R.secret, me(P.one), "", { media: [pic] });
    await sent("co", R.secret, me(P.one), "", { media: ["v-clip"] });
    for (const who of peopleOf(line("S5-w"))) {
      for (const file of [pic, "v-clip"]) for (const door of ["file_url", "file_original"]) expect(await call(who, door, { file }), `${who} ${door}`).toEqual(NONE);
      expect((await call(who, "file_urls", [{ file: pic }, { file: "v-clip" }])).data, who).toEqual([null, null]);
    }
    expect((await call("co", "file_original", { file: pic })).ok).toBe(true);
  },
  "S7-w": async () => {
    const jpg = new Uint8Array(await sharp({ create: { width: 30, height: 20, channels: 3, background: "#888" } }).jpeg().withExifMerge({ IFD0: { ImageDescription: "CANARY-GPS" }, IFD3: { GPSLatitudeRef: "N", GPSLongitudeRef: "E" } }).toBuffer());
    expect(Buffer.from(jpg).includes("CANARY-GPS")).toBe(true);
    const file = await upload("world_only", jpg, "image/jpeg");
    for (const k of store.keys("priv").filter((x) => x.startsWith(`f/${file}/`))) expect(Buffer.from(store.objects.get(`priv/${k}`)!.bytes).includes("CANARY-GPS"), k).toBe(false);
    for (const [bytes, type, kind] of [[new TextEncoder().encode("<script>alert(1)</script>"), "image/png", "image"], [await png("#000"), "video/mp4", "video"]] as const) {
      const t = await good<{ upload_id: string; put_url: string }>("world_only", "upload_begin", { name: "x", type, bytes: bytes.byteLength, kind });
      store.browserPut(t.put_url, bytes, { type });
      expect((await call("world_only", "upload_finish", t.upload_id)).ok, type).toBe(false);
    }
  },
  Y45: async () => {
    const up = async (type: string, kind: string) => (await call("world_only", "upload_begin", { name: "a", type, bytes: 100, kind })).error ?? "ok";
    expect([await up("video/mp4", "video"), await up("font/woff2", "font"), await up("audio/mpeg", "sfx")]).toEqual(["ok", "forbidden", "forbidden"]);
    await sql`update app.w_world_people set part = 'invited' where member_id = ${id("world_only")}`;
    expect([await up("video/mp4", "video"), await up("image/png", "image")]).toEqual(["forbidden", "ok"]);
  },
  /* ── 알림 ── */
  N15: async () => {
    await good("member1", "w_room_chars", R.secret, { add: [P.two] }, key());
    await sent("co", R.secret, me(P.one), "두울이 들어온 뒤의 글");
    expect((await bell("co2")).items[0]).toMatchObject({ kind: "w_msg", gone: false, where: "CANARY-RS", to: { t: "room", room: R.secret, world: W.guest } });
    // 빠지면 안 읽은 알림도 같이 사라져요 · 표에 남은 옛 줄(이미 읽은 것)도 이름 · 갈 곳 0
    const b = (await bell("co2")).items[0]!;
    await good("co2", "notify_read", [b.id]);
    await sent("co", R.secret, me(P.one), "하나 더");
    await good("member1", "w_room_chars", R.secret, { remove: [P.two] }, key());
    expect(await notes("co2")).toEqual([]);
    await sql`insert into app.notifications (id, to_id, kind, ref_kind, ref_id, group_key, created_at) values ('t-old', ${id("co2")}, 'w_call', 'room', ${R.secret}, ${`w_call:${R.secret}`}, now())`;
    const r = await bell("co2");
    expect(r.items.find((n) => n.id === "t-old")).toMatchObject({ gone: true, title: null, where: null, to: null });
    expect(JSON.stringify(r)).not.toContain("CANARY-RS");
  },
  "S10-w": async () => {
    const dev = new Map<Person, Device>();
    for (const who of ["co2", "world_only", "member1"] as const) {
      const d = newDevice();
      dev.set(who, d);
      expect((await (await as(who, true)).call("push_device_add", reg(d))).body.ok, who).toBe(true);
    }
    const got = (who: Person) => pushed.filter((p) => p.endpoint === dev.get(who)!.endpoint).map((p) => decrypt(dev.get(who)!, p.body));
    await sent("co", R.open, me(P.one), "CANARY-P1 첫 글");
    await sent("co", R.open, me(P.one), "CANARY-P1 둘째");
    // 새 메시지는 읽을 때까지 방마다 한 번 · 불림은 그때마다
    expect(got("co2").map((x) => x.b)).toEqual([expect.stringMatching(/ · 새 메시지$/)]);
    await sent("co", R.open, me(P.one), "@두울 CANARY-P1");
    await sent("co", R.open, me(P.one), "@두울 CANARY-P1");
    expect(got("co2").map((x) => x.b!.split(" · ").pop())).toEqual(["새 메시지", "내 캐릭터 호출", "내 캐릭터 호출"]);
    expect(got("co2")[0]!.u).toContain(`play?r=${R.open}`);
    expect(got("world_only").length, "사망한 캐릭터의 주인도 자기 방의 새 글은 와요").toBe(1);
    expect(got("member1").length, "캐릭터가 없는 GM에게는 안 와요").toBe(0);
    for (const who of ["co2", "world_only"] as const) for (const no of line("S10-w").leak!) expect(JSON.stringify(got(who)), `${who} ${no}`).not.toContain(no);
    // 방에서 빠진 뒤에는 0
    await good("co", "w_room_chars", R.open, { remove: [P.two] }, key());
    pushed = [];
    await sent("co", R.open, me(P.one), "@두울 CANARY-P1");
    expect([got("co2"), await notes("co2")]).toEqual([[], []]);
  },
  Y44: async () => {
    const pass = (who: Person, room: string = R.open) => good<Extract<LivePass, { on: true }>>(who, "w_rt_token", room);
    expect((await pass("guest")).rooms.map((r) => r.id)).toEqual([R.gm]);
    expect((await pass("co2")).rooms.map((r) => r.id)).toEqual([R.gm]);
    expect((await pass("co")).rooms.map((r) => r.id).sort()).toEqual([R.duo, R.gm, R.hide, R.secret].sort());
    await good("co", "w_pref_set", W.guest, { mute: { room: R.duo, on: true } });
    expect((await pass("co")).rooms.map((r) => r.id), "음소거한 방은 신호도 안 들어요").not.toContain(R.duo);
    if (!live) return;
    await wipe();
    await sent("member1", R.open, acct, "귓속말", { to: [P.two] });
    await good("member1", "w_dice", R.open, acct, num, true, key());
    expect((await wire()).filter((s) => s.topic.endsWith(":b"))).toEqual([]);
    await sent("co", R.open, me(P.one), "모두에게");
    expect((await wire()).filter((s) => s.topic.endsWith(":b")).map((s) => [s.event, Object.keys(s.payload).filter((k) => k !== "id")])).toEqual([["new", []]]);
  },
  /* ── 고치기 · 지우기 ── */
  O6: async () => {
    const msg = await sent("co", R.open, me(P.one), "하나의 글");
    const dice = (await good<MsgSent>("co", "w_dice", R.open, me(P.one), num, false, key())).id;
    const jimun = await sent("member1", R.open, acct, "지문");
    const [sys] = await sql`insert into app.w_messages (id, room_id, seq, kind, body, created_at) select 't-sys', id, seq + 100, 'sys', '시스템 줄', now() from app.w_rooms where id = ${R.open} returning id`;
    for (const who of peopleOf(line("O6"))) for (const m of [msg, dice, jimun, sys!.id as string]) {
      if (who === "co" && m === msg) continue;
      expect(await call(who, "w_msg_edit", m, "바꾼 글", key()), `${who} ${m}`).toEqual(who === "guest" ? expect.objectContaining({ ok: false }) : DENY);
    }
    const secret = await addMsg(sql, R.duo, "CANARY-MT");
    for (const who of ["co2", "owner"] as const) for (const m of [secret, "no-such"]) expect(await call(who, "w_msg_edit", m, "x", key())).toEqual(NONE);
    expect(JSON.stringify(await page("guest"))).not.toContain("바꾼 글");
    for (const t of ["", "  ", null, "가".repeat(MSG_MAX + 1)]) expect(await call("co", "w_msg_edit", msg, t, key())).toEqual(bad("text"));
    // 사진이 있는 글은 글을 비워도 돼요
    const pic = await sent("co", R.open, me(P.one), "글", { media: [await upload("co", await png("#111"))] });
    await good("co", "w_msg_edit", pic, "", key());
    expect(await lineOf("guest", pic)).toMatchObject({ text: "", edited: true, media: [{ t: "img", w: 40, h: 24 }] });
  },
  "O6-late": async () => {
    const old = async (m: string, h: number) => void (await sql`update app.w_messages set created_at = now() - ${`${h * 60} minutes`}::interval where id = ${m}`);
    const a = await sent("co", R.open, me(P.one), "하나의 글");
    await old(a, MSG_EDIT_H - 0.1);
    await good("co", "w_msg_edit", a, "아직 돼요", key());
    await old(a, MSG_EDIT_H + 0.1);
    expect(await call("co", "w_msg_edit", a, "늦었어요", key())).toEqual(stop("edit_late"));
    await good("co", "w_msg_delete", a, key());
    // GM 쪽이 자기 캐릭터로 쓴 글에는 제한이 없어요
    await sql`update app.w_characters set owner_id = ${id("member1")} where id = ${P.one}`;
    const g = await sent("member1", R.open, me(P.one), "GM의 캐릭터");
    await old(g, 400);
    await good("member1", "w_msg_edit", g, "언제든", key());
  },
  "O6-closed": async () => {
    const mine = await addMsg(sql, R.done, "하나의 옛 글");
    for (const who of peopleOf(line("O6-closed"))) {
      expect(await call(who, "w_msg_delete", mine, key()), who).toEqual(stop("room_done"));
      expect(await call(who, "w_msg_edit", mine, "x", key()), who).toEqual(who === "co" ? stop("room_done") : DENY);
    }
    const open = await sent("co", R.open, me(P.one), "글");
    await sql`update app.w_worlds set status = 'done' where id = ${W.guest}`;
    expect(await call("co", "w_msg_edit", open, "x", key())).toEqual(stop("world_done"));
    for (const who of ["co", "member1"] as const) expect(await call(who, "w_msg_delete", open, key())).toEqual(stop("world_done"));
  },
  O7: async () => {
    const m = await sent("co", R.open, me(P.one), "하나의 글");
    for (const who of peopleOf(line("O7"))) expect(await call(who, "w_msg_edit", m, "x", key()), who).toEqual(DENY);
    await good("member2", "w_msg_delete", m, key());
    expect(await call("member1", "w_msg_delete", m, key()), "이미 지운 글").toEqual(stop("msg_gone"));
    expect((await sql`select actor_id, what from app.w_gm_log`).map((r) => [r.actor_id, r.what])).toEqual([[id("member2"), "msg_delete"]]);
    // 내 글을 내가 지우면 기록에 안 남아요
    await good("co", "w_msg_delete", await sent("co", R.open, me(P.one), "x"), key());
    expect((await sql`select 1 from app.w_gm_log`).length).toBe(1);
  },
  "O7-del": async () => {
    const m = await sent("co", R.open, me(P.one), "하나의 글");
    const d = (await good<MsgSent>("co", "w_dice", R.open, me(P.one), num, false, key())).id;
    for (const who of peopleOf(line("O7-del"))) for (const x of [m, d]) {
      if (who === "co" && x === m) continue;
      expect(await call(who, "w_msg_delete", x, key()), `${who} ${x}`).toEqual(who === "guest" ? expect.objectContaining({ ok: false }) : DENY);
    }
    await good("member1", "w_msg_delete", d, key());
    expect(await lineOf("co", d)).toMatchObject({ gone: "gm", dice: null, text: "" });
  },
  "R8-gone": async () => {
    for (let i = 0; i < 8; i++) {
      const m = await sent("co", R.open, me(P.one), "처음");
      const [a, b] = [await as("co"), await as("member1")];
      const [e, d] = await Promise.all([a.call("w_msg_edit", m, "CANARY-OLD", key()), b.call("w_msg_delete", m, key())]);
      expect(d.body.ok).toBe(true);
      expect([true, "msg_gone"], JSON.stringify(e.body)).toContain(e.body.ok || (e.body as { reason?: string }).reason);
      expect(await lineOf("guest", m)).toMatchObject({ gone: "gm", text: "", edited: false });
    }
    expect(await nowhere("CANARY-OLD")).toEqual([]);
  },
};

describe("정답지 — 세계형 W2-③", () => {
  const mine = SHEET.filter((l) => l.since === "W2-3");
  it("정답지의 줄과 해 보는 일이 하나도 빠짐없이 맞아요", () => {
    expect(Object.keys(PROBES).sort()).toEqual(mine.map((l) => l.id).sort());
  });
  it.each(mine.map((l) => [l.id, l.say] as const))("%s: %s", async (n) => {
    await PROBES[n]!();
  });
});

describe("W2-③ — 안 읽음 · 읽은 곳 · 알림의 수", () => {
  it("안 읽음: 처음 연 때부터 세고 · 내 글과 시스템 줄과 지운 글은 빼고 · 읽은 곳은 뒤로 안 가고 · 음소거와 완료한 방은 0", async () => {
    expect(await unread("co2"), "한 번도 안 연 사람").toBe(0);
    await good("co2", "w_seen", R.gm, null, true); // 다른 방을 보는 중
    const a = await sent("co", R.open, me(P.one), "하나");
    await sent("co", R.open, me(P.one), "둘");
    await sent("co2", R.open, me(P.two), "내 글");
    await good("co", "w_room_chars", R.open, { remove: [P.dead] }, key());
    expect(await unread("co2")).toBe(2);
    await good("member1", "w_msg_delete", a, key());
    expect(await unread("co2")).toBe(1);
    const at = (await page("co2")).lines.at(-1)!.at;
    await good("co2", "w_seen", R.open, at, true);
    await good("co2", "w_seen", R.open, "2000-01-01T00:00:00Z", true);
    expect(await unread("co2")).toBe(0);
    // 기기 시계가 앞서도 그 방의 마지막 글 뒤로는 못 적어요
    await good("co2", "w_seen", R.open, "2999-01-01T00:00:00Z", true);
    await sent("co", R.open, me(P.one), "셋");
    expect(await unread("co2")).toBe(1);
    await good("co2", "w_pref_set", W.guest, { mute: { room: R.open, on: true } });
    expect(await unread("co2")).toBe(0);
    await good("co2", "w_pref_set", W.guest, { mute: { room: R.open, on: false } });
    expect(await unread("co2")).toBe(1);
    await good("co", "w_room_done", R.open, true, key());
    expect(await unread("co2")).toBe(0);
  });

  it(`안 읽은 수는 ${UNREAD.max}까지만 세요`, async () => {
    await good("co2", "w_seen", R.gm, null, true);
    await sql`insert into app.w_messages (id, room_id, seq, kind, speaker_kind, speaker_name, body, created_at) select 'u-' || i, ${R.open}, 1000 + i, 'acct', 'acct', 'x', 'x', now() + i * interval '1 ms' from generate_series(1, 300) i`;
    expect(await unread("co2")).toBe(UNREAD.max);
  });

  it("알림: 방마다 한 줄 · 몇 개인지는 실제 글에서 다시 세고 · 그 방을 읽으면 읽음 · 보고 있으면 안 와요", async () => {
    const a = await sent("co", R.open, me(P.one), "하나");
    await sent("co", R.open, me(P.one), "둘");
    await sent("member1", R.open, acct, "셋");
    expect([await notes("co2"), await notes("world_only"), await notes("co"), await notes("member1")]).toEqual([[`w_msg ${R.open} 3`], [`w_msg ${R.open} 3`], [`w_msg ${R.open} 1`], []]);
    await good("member1", "w_msg_delete", a, key());
    expect(await notes("co2"), "지운 글은 빼요").toEqual([`w_msg ${R.open} 2`]);
    const at = (await page("co2")).lines.at(-1)!.at;
    expect(await good("co2", "w_seen", R.open, at, true)).toEqual({ n: 1 });
    expect(await notes("co2")).toEqual([]);
    // 보고 있는 동안 0 · 방을 떠나면 다시 · 떠났다고 못 알린 채 닫아도 조금 지나면 다시
    await sent("co", R.open, me(P.one), "@두울 보고 있지?");
    expect(await notes("co2")).toEqual([]);
    await good("co2", "w_seen", R.open, null, false);
    await sent("co", R.open, me(P.one), "@두울 떠났네");
    expect(await notes("co2"), "부른 글 하나 — 새 메시지까지 두 줄로 안 가요").toEqual([`w_call ${R.open} 1`]);
    await good("co2", "w_seen", R.open, (await page("co2")).lines.at(-1)!.at, true);
    await sql`update app.w_prefs set here_at = now() - ${`${PRESENCE.keepSec + 5} seconds`}::interval`;
    await sent("co", R.open, me(P.one), "닫고 갔나 봐");
    expect(await notes("co2")).toEqual([`w_msg ${R.open} 1`]);
  });

  it("알림 설정: 종류를 끄면 · '불렸을 때만'이면 · 음소거하면 안 와요 — 나에게만 보낸 글은 '불렸을 때만'이어도 와요", async () => {
    const set = (p: object) => good("co2", "w_pref_set", W.guest, p);
    await set({ called_only: true });
    await sent("co", R.open, me(P.one), "안 부름");
    expect(await notes("co2")).toEqual([]);
    await sent("member1", R.open, acct, "두울에게만", { to: [P.two] });
    expect(await notes("co2")).toEqual([`w_msg ${R.open} 1`]);
    await sql`delete from app.notifications`;
    await sent("co", R.open, me(P.one), "@두울아");
    expect(await notes("co2")).toEqual([`w_call ${R.open} 1`]);
    await sql`delete from app.notifications`;
    await set({ kind: { key: "w_call", on: false } });
    await sent("co", R.open, me(P.one), "@두울아");
    expect(await notes("co2")).toEqual([]);
    await set({ called_only: false });
    await sent("co", R.open, me(P.one), "@두울아");
    expect(await notes("co2"), "불림을 끄면 새 메시지로").toEqual([`w_msg ${R.open} 1`]);
    await set({ mute: { room: R.open, on: true } });
    expect(await notes("co2"), "음소거하면 있던 알림도 치워요").toEqual([]);
    await sent("member1", R.open, acct, "@두울", { to: [P.two] });
    expect(await notes("co2")).toEqual([]);
  });

  it("바뀐 줄: 끊겨 있던 동안의 고침 · 지움을 '바뀐 때'로 받고 · 너무 많으면 처음부터 다시 받으라고 해요", async () => {
    const a = await sent("co", R.open, me(P.one), "하나");
    const b = await sent("co", R.open, me(P.one), "둘");
    const p0 = await page("guest");
    const last = p0.lines.at(-1)!.at;
    expect(p0.touch).toBeNull();
    await good("co", "w_msg_edit", a, "하나 고침", key());
    await good("co", "w_msg_delete", b, key());
    const c = await sent("co", R.open, me(P.one), "셋");
    const p1 = await page("guest", R.open, { after: last, touch: p0.touch });
    expect([p1.lines.map((l) => l.id), p1.changed.map((l) => [l.id, l.text, l.gone]), p1.stale]).toEqual([[c], [[a, "하나 고침", null], [b, "", "self"]], false]);
    expect(p1.touch).toBe(p1.changed.at(-1)!.rev);
    expect((await page("guest", R.open, { after: last, touch: p1.touch })).changed).toEqual([]);
    await sql`update app.w_messages m set changed_at = now() + x.i * interval '1 ms' from (select id, row_number() over () as i from app.w_messages where room_id = ${R.open}) x where x.id = m.id`;
    await sql`insert into app.w_messages (id, room_id, seq, kind, body, created_at, changed_at) select 'g-' || i, ${R.open}, 5000 + i, 'sys', 'x', '2026-01-01'::timestamptz + i * interval '1 ms', now() + i * interval '1 ms' from generate_series(1, ${MSG_PAGE.after + 1}::int) i`;
    expect(await page("guest", R.open, { after: last, touch: null })).toMatchObject({ stale: true, changed: [] });
    for (const at of [{ after: last, touch: "x" }, { before: last, after: last }]) expect(await call("guest", "w_msgs", R.open, at)).toEqual(bad("at"));
  });

  it("세계에서 나가면 내 설정과 그 세계의 방 알림이 지워지고 · 홈에서 나가면 줄째 사라져요", async () => {
    await good("co2", "w_pref_set", W.guest, { pin: { room: R.open, on: true } });
    await sent("co", R.open, me(P.one), "글");
    expect((await notes("co2")).length).toBe(1);
    await good("co2", "w_leave", W.guest, key());
    expect([await notes("co2"), (await sql`select 1 from app.w_prefs where member_id = ${id("co2")}`).length]).toEqual([[], 0]);
    await good("co", "w_pref_set", W.guest, { called_only: true });
    await good("co", "w_seen", R.open, null, true);
    await good("owner", "member_kick", id("co"));
    expect([(await sql`select 1 from app.w_prefs where member_id = ${id("co")}`).length, (await sql`select 1 from app.w_notify where member_id = ${id("co")}`).length]).toEqual([0, 0]);
  });

  it(`다른 방의 신호 채널은 ${RT_ROOMS}개까지 — 내 캐릭터가 든 방부터`, async () => {
    await sql`insert into app.w_rooms (id, world_id, name, last_at) select 'many-' || i, ${W.guest}, '방 ' || i, now() from generate_series(1, 40) i`;
    const rooms = (await good<Extract<LivePass, { on: true }>>("co", "w_rt_token", R.open)).rooms.map((r) => r.id);
    expect(rooms.length).toBe(RT_ROOMS);
    expect(rooms.slice(0, 3).sort()).toEqual([R.duo, R.hide, R.secret].sort());
  });
});
