import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Viewer } from "@/lib/auth/types";
import type { Role } from "@/lib/config/keys";
import { GUEST } from "@/lib/server/door";
import { _setHashCostForTests } from "@/lib/server/password";
import { insideWorld, readRoom } from "@/lib/world/can";
import type { RoomMode, Seat, WorldSpec, WorldStatus } from "@/lib/world/keys";
import { GM_MSG_MAX, MSG_MAX, MSG_PAGE, ROOM_LIMITS } from "@/lib/world/limits";
import type { MsgPage, MsgSent, PlayRoom, PlayView } from "@/lib/world/types";
import { SHEET } from "../access/sheet";
import { PEOPLE, peopleOf, type Person } from "../access/types";
import { addChar } from "../seed/charSeed";
import { PERSON_ID } from "../seed/people";
import { P, R, addMsg, addRoom, seedPlay } from "../seed/playSeed";
import { SEED_HASH_LOGN, delegatesOf } from "../seed/seedDb";
import { W, clearWorlds, seedWorlds } from "../seed/worldSeed";
import { browserKit, restoreDb, snapshotDb, type Browser, type LOGIN, type Snap } from "./browser";
import { asReader, connect } from "./helpers";

/**
 * 정답지 — 세계형 W2-①(대화방 · 글)의 줄을 서버 문과 "그 사람으로 내려가 읽기"에 해 봐요.
 * 줄마다 해 보는 일은 PROBES에 줄 번호로 있어요. can 줄은 tests/unit/world-play.test.ts · 자리와 표식 낱말은 tests/seed/playSeed.ts.
 */
const sql = connect(12);
_setHashCostForTests(SEED_HASH_LOGN);
const { Browser } = browserKit(sql);
const id = (who: Person) => PERSON_ID[who]!;
const DENY = { ok: false, error: "forbidden" };
const NONE = { ok: false, error: "notfound" };
const stop = (reason: string) => ({ ok: false, error: "blocked", reason });
const bad = (...fields: string[]) => ({ ok: false, error: "invalid", fields });
const line = (n: string) => SHEET.find((l) => l.id === n)!;
let seq = 0;
const key = () => `t-play-${String(++seq).padStart(16, "0")}`;

let snap: Snap;
let browsers = new Map<string, Browser>();
async function as(who: Person): Promise<Browser> {
  if (who === "guest" || who === "left") return new Browser();
  const had = browsers.get(who);
  if (had) return had;
  const b = new Browser();
  await b.signIn(who as keyof typeof LOGIN);
  browsers.set(who, b);
  return b;
}
const ROLE_OF: Partial<Record<Person, Role>> = { world_only: "world_only", member1: "member", member2: "member", co: "co", co2: "co", owner: "owner" };
const viewerOf = (who: Person): Viewer => ({ ...GUEST, id: PERSON_ID[who], role: ROLE_OF[who] ?? (who === "guest" ? "guest" : "pending") });
const call = async (who: Person, door: string, ...args: unknown[]) => (await (await as(who)).call(door, ...args)).body;
const noLeak = (n: string, body: unknown, who: string) => {
  for (const c of line(n).leak ?? []) expect(JSON.stringify(body), `${n} ${who}에게 ${c}`).not.toContain(c);
};
const inner = async (who: Person, q: string) => {
  const got = await asReader(sql, PERSON_ID[who], (tx) => tx.unsafe(q));
  return got.kind === "rows" ? (got.rows as Record<string, unknown>[]) : [];
};
/** 안쪽 읽기 역할이 읽을 수 있는 칸 모두 */
const allMsgs = (who: Person, where = "true") => inner(who, `select id, room_id, kind, speaker_name, body, scope, created_at from app.w_messages where ${where}`);
const allRooms = (who: Person) => inner(who, "select id, name from app.w_rooms");
const play = async (who: Person, w: string = W.guest) => (await call(who, "w_play", w)).data as PlayView;
const msgs = async (who: Person, room: string, at: unknown = null) => (await call(who, "w_msgs", room, at)).data as MsgPage;
const say = (who: Person, room: string, as_: unknown, text = "안녕하세요", k = key()) => call(who, "w_msg_send", room, as_, text, k);
const me = (c: string) => ({ t: "char", id: c });
const make = (who: Person, o: Record<string, unknown> = {}, k = key(), w: string = W.guest) => call(who, "w_room_make", w, { name: "새 방", mode: "all", hidden: false, chars: [], ...o }, k);
const texts = async (room: string) => (await sql`select body from app.w_messages where room_id = ${room} order by seq`).map((r) => r.body as string);
const room = async (rid: string) => (await sql`select * from app.w_rooms where id = ${rid}`)[0];
const inRoom = async (rid: string) => (await sql`select character_id from app.w_room_chars where room_id = ${rid} order by added_at, character_id`).map((r) => r.character_id as string);

beforeAll(async () => {
  snap = await snapshotDb(sql);
});
beforeEach(async () => {
  await restoreDb(sql, snap);
  browsers = new Map();
  await sql`update app.home_private set delegates = ${sql.json(delegatesOf("all"))}`;
  await sql`delete from app.rate_counters`;
  await seedWorlds(sql);
  await seedPlay(sql);
});
afterAll(async () => {
  await clearWorlds(sql);
  await restoreDb(sql, snap);
  await sql.end();
});

/** 남이 만든 · GM이 만든 방의 관리 — 보이는 방은 거절 · 못 보는 방은 없는 것처럼 */
async function roomDeny(n: string, door: string, tries: unknown[][]): Promise<void> {
  for (const who of peopleOf(line(n))) for (const rid of [R.open, R.gm, R.duo, R.hide]) for (const a of tries)
    expect(await call(who, door, rid, ...a, key()), `${who} ${door} ${rid}`).toEqual(who === "guest" ? expect.objectContaining({ ok: false }) : rid === R.open || rid === R.gm ? DENY : NONE);
  expect((await room(R.open))!.done_at).toBeNull();
}

const PROBES: Record<string, () => Promise<void>> = {
  N1: async () => {
    for (const who of peopleOf(line("N1"))) {
      const r = await call(who, "w_play", W.guest);
      expect(r.ok, who).toBe(true);
      noLeak("N1", r, who);
      const d = r.data as PlayView;
      expect(d.slots, `${who} 자리는 번호뿐 · 번호 순`).toEqual([R.duo, R.secret]);
      expect(d.rooms.map((x) => x.id).sort(), who).toEqual([R.gm, R.open].sort());
      noLeak("N1", [...(await allRooms(who)), ...(await allMsgs(who)), ...(await inner(who, "select * from app.w_room_chars"))], who);
      expect((await inner(who, `select room_id from app.w_room_chars where room_id in ('${R.secret}', '${R.duo}')`)).length, `${who} 누가 들었는지`).toBe(0);
    }
  },
  "N1-msgs": async () => {
    for (const who of peopleOf(line("N1-msgs"))) {
      for (const rid of [R.secret, R.duo, R.hide, R.done, "no-such"]) for (const at of [null, { after: "2000-01-01T00:00:00Z" }]) expect(await call(who, "w_msgs", rid, at), `${who} ${rid}`).toEqual(NONE);
      const rows = await allMsgs(who, `room_id <> '${R.open}'`);
      expect(rows.length, who).toBe(who === "co2" ? 1 : 0); // 둘째 공동 작성자는 닫힌 세계의 참여자라 그 방의 글 하나
      noLeak("N1-msgs", rows, who);
    }
  },
  "N1-shut": async () => {
    for (const who of peopleOf(line("N1-shut"))) {
      expect(await call(who, "w_play", W.closed), who).toEqual(NONE);
      expect(await call(who, "w_msgs", R.shut, null), who).toEqual(NONE);
      noLeak("N1-shut", [await call(who, "w_get", W.closed), await allRooms(who), await allMsgs(who)], who);
      expect((await inner(who, `select * from app.w_room_slots('${W.closed}')`)).length, who).toBe(0);
    }
  },
  "N1-ok": async () => {
    for (const who of peopleOf(line("N1-ok"))) {
      for (const rid of [R.secret, R.duo, R.hide, R.done]) expect((await msgs(who, rid)).lines.length, `${who} ${rid}`).toBe(1);
      const d = await play(who);
      expect([d.slots, d.rooms.length], who).toEqual([[], 6]);
      expect((await allMsgs(who, `room_id = '${R.secret}'`)).length, who).toBe(1);
    }
    expect((await play("member1")).gm && (await play("member2")).gm).toBe(true);
    expect((await play("co")).gm).toBe(false);
  },
  N2: async () => {
    for (const who of peopleOf(line("N2"))) {
      noLeak("N2", await call(who, "w_play", W.guest), who);
      noLeak("N2", [await allRooms(who), await allMsgs(who), await inner(who, `select * from app.w_room_slots('${W.guest}')`)], who);
    }
  },
  N3: async () => {
    expect((await call("co", "w_room_chars", R.secret, { add: [P.two], remove: [] }, key())).ok).toBe(true);
    expect((await msgs("co2", R.secret)).lines.map((l) => l.text)).toContain("CANARY-MS 글");
    expect((await call("co", "w_room_chars", R.secret, { add: [], remove: [P.two] }, key())).ok).toBe(true);
    expect(await call("co2", "w_msgs", R.secret, null)).toEqual(NONE);
    noLeak("N3", [await allMsgs("co2"), await call("co2", "w_play", W.guest)], "co2");
  },
  N4: async () => {
    const r = await call("world_only", "w_msgs", R.secret, null);
    expect((r.data as MsgPage).lines.map((l) => l.text)).toEqual(["CANARY-MS 글"]);
    const d = await call("world_only", "w_play", W.guest);
    expect((d.data as PlayView).slots).toEqual([R.duo]);
    noLeak("N4", [d, await allRooms("world_only"), await allMsgs("world_only")], "world_only");
    expect(await call("world_only", "w_msgs", R.duo, null)).toEqual(NONE);
  },
  N6: async () => {
    for (const who of peopleOf(line("N6"))) for (const at of [null, { after: "2000-01-01T00:00:00Z" }, { before: "2999-01-01T00:00:00Z" }]) {
      const r = await call(who, "w_msgs", R.open, at);
      expect((r.data as MsgPage).lines.length, who).toBe(who === "member1" ? 4 : who === "co2" ? 3 : 2);
      for (const l of (r.data as MsgPage).lines) expect(Object.keys(l).sort(), who).toEqual(["at", "by", "char", "dice", "edited", "gone", "id", "kind", "media", "name", "rev", "scope", "text", "to", "trade"]);
      for (const p of ["co", "co2", "member1"] as const) expect(JSON.stringify(r), `${who}에게 쓴 계정 ${p}`).not.toContain(id(p));
      noLeak("N6", Object.keys((r.data as MsgPage).lines[0]!), who);
    }
    // 보낸 사람에게 가는 답도 번호 · 때뿐
    expect(Object.keys((await say("co", R.open, me(P.one))).data as MsgSent).sort()).toEqual(["at", "id"]);
    expect(JSON.stringify(await call("co", "w_play", W.guest))).not.toMatch(/"seq"|"made_by"|"author/);
  },
  "N6-scope": async () => {
    for (const who of peopleOf(line("N6-scope"))) noLeak("N6-scope", [await call(who, "w_msgs", R.open, null), await allMsgs(who), await inner(who, "select * from app.w_message_targets")], who);
    expect((await msgs("co2", R.open)).lines.map((l) => l.text).join()).toMatch(/CANARY-WH/);
    expect((await msgs("co2", R.open)).lines.map((l) => l.text).join()).not.toMatch(/CANARY-GO/);
    expect((await inner("co2", "select * from app.w_message_targets")).length).toBe(1);
    expect((await msgs("member2", R.open)).lines.map((l) => l.text).join()).toMatch(/CANARY-WH.*CANARY-GO/);
  },
  N11: async () => {
    // 홈 주인 = 승인 대기(구경꾼)와 글자까지 같은 답
    for (const [door, args] of [["w_play", [W.guest]], ["w_msgs", [R.open, null]], ["w_msgs", [R.secret, null]], ["w_msgs", [R.hide, null]]] as const) {
      const o = await call("owner", door, ...args);
      // 다른 것은 "내 설정" 칸 하나뿐(멤버부터는 자기 설정이 있어요 — 처음 값)
      const p = await call("pending", door, ...args);
      if (door === "w_play") Object.assign(p.data as object, { prefs: { pins: [], mutes: [], kinds: { w_msg: true, w_call: true, w_vote: true, w_story: true, w_done: true, w_ask: true, w_hand: true, w_battle: true }, called_only: false } });
      expect(o, door).toEqual(p);
      noLeak("N11", o, "owner");
    }
    expect(await allMsgs("owner")).toEqual(await allMsgs("pending"));
    expect(await allRooms("owner")).toEqual(await allRooms("pending"));
  },
  N16: async () => {
    const T = ["w_rooms", "w_room_chars", "w_messages", "w_message_targets"];
    const { asOutside } = await import("./helpers");
    for (const role of ["anon", "authenticated", "service_role"] as const) for (const t of T) {
      const got = await asOutside(sql, role, { sub: id("member1"), role }, (tx) => tx.unsafe(`select 1 from app.${t}`));
      expect(got.kind === "rows" ? got.rows.length : 0, `${role} ${t}`).toBe(0);
    }
    for (const who of ["member1", "co", "owner"] as const) for (const q of ["select author_id from app.w_messages", "select seq from app.w_messages", "select * from app.w_messages", "select made_by from app.w_rooms", "select seq from app.w_rooms", "update app.w_messages set body = ''", "delete from app.w_rooms"])
      expect((await asReader(sql, id(who), (tx) => tx.unsafe(q))).kind, `${who} ${q}`).toBe("denied");
  },
  O3: async () => {
    for (const who of peopleOf(line("O3"))) {
      const r = await say(who, R.open, me(who === "world_only" ? P.dead : P.one));
      expect(r, who).toEqual(who === "world_only" ? stop("char_dead") : who === "guest" ? expect.objectContaining({ ok: false }) : DENY);
    }
    await sql`insert into app.w_world_people (world_id, member_id, part) values (${W.guest}, ${id("owner")}, 'invited')`;
    expect(await say("owner", R.open, me(P.one))).toEqual(DENY);
    expect((await texts(R.open)).length).toBe(4);
  },
  "O3-make": async () => {
    for (const who of peopleOf(line("O3-make"))) expect(await make(who, { chars: [who === "world_only" ? P.dead : P.one] }), who).toEqual(who === "guest" ? expect.objectContaining({ ok: false }) : DENY);
    await sql`insert into app.w_world_people (world_id, member_id, part) values (${W.guest}, ${id("owner")}, 'invited')`;
    expect(await make("owner", { chars: [P.one] })).toEqual(DENY);
    expect(await make("member1", {}, key(), W.prep), "준비 중인 세계에는 GM도").toEqual(DENY);
    expect((await sql`select 1 from app.w_rooms`).length).toBe(7);
  },
  O4: async () => {
    expect(await say("co", R.gm, me(P.one)), "안 든 '모두' 방").toEqual(stop("not_in_room"));
    expect(await say("co2", R.secret, me(P.two)), "못 보는 방").toEqual(NONE);
    expect(await say("co", R.open, me(P.two)), "남의 캐릭터").toEqual(DENY);
    expect(await say("co", R.open, me("no-such")), "없는 캐릭터 = 남의 캐릭터와 같은 답").toEqual(DENY);
    expect(await say("world_only", R.open, me(P.dead))).toEqual(stop("char_dead"));
    expect(await say("member1", R.open, me(P.one)), "GM도 남의 캐릭터로는").toEqual(DENY);
    // GM의 캐릭터도 그 방에 들어 있어야
    await addChar(sql, { id: "p-gm", owner: id("member1"), name: "지엠캐", world: W.guest });
    expect(await say("member1", R.open, me("p-gm"))).toEqual(stop("not_in_room"));
    expect((await call("member1", "w_room_chars", R.open, { add: ["p-gm"] }, key())).ok).toBe(true);
    expect((await say("member1", R.open, me("p-gm"))).ok).toBe(true);
    expect((await texts(R.gm)).length + (await texts(R.secret)).length).toBe(1);
  },
  "O4-gm": async () => {
    for (const who of peopleOf(line("O4-gm"))) for (const a of [{ t: "acct" }, { t: "name", name: "낯선 목소리" }]) expect((await say(who, R.open, a)).ok, who).toBe(false);
    expect(await say("co", R.open, { t: "acct" })).toEqual(DENY);
    expect((await texts(R.open)).length).toBe(4);
    // GM 쪽은 어느 방이든 · 이름은 그때의 시스템 계정 이름
    expect((await say("member2", R.hide, { t: "acct" }, "문이 열린다")).ok).toBe(true);
    expect((await say("member1", R.open, { t: "name", name: " 낯선  목소리 " }, "누구냐")).ok).toBe(true);
    expect((await msgs("co", R.hide)).lines.at(-1)).toMatchObject({ kind: "acct", by: "acct", char: null, name: "시스템", text: "문이 열린다" });
    expect((await msgs("guest", R.open)).lines.at(-1)).toMatchObject({ kind: "acct", by: "name", name: "낯선 목소리", text: "누구냐" });
  },
  O5: () => roomDeny("O5", "w_room_done", [[true], [false]]),
  "O5-chars": async () => {
    await roomDeny("O5-chars", "w_room_chars", [[{ add: [P.two] }], [{ remove: [P.one] }], [{ remove: [P.dead] }]]);
    expect(await inRoom(R.open)).toEqual([P.dead, P.one, P.two]);
  },
  "O5-name": async () => {
    await roomDeny("O5-name", "w_room_name", [["바꿈"]]);
    // 방을 만든 참여자도 GM이 만든 방은 못 바꿔요
    expect(await call("co", "w_room_name", R.hide, "바꿈", key())).toEqual(DENY);
    for (const rid of Object.values(R)) expect((await room(rid))!.name, rid).not.toBe("바꿈");
    expect((await room(R.open))!.done_at).toBeNull();
    // 되는 것: 만든 사람 · GM 쪽
    for (const who of ["co", "member1", "member2"] as const) expect((await call(who, "w_room_name", R.open, `방 ${who}`, key())).ok, who).toBe(true);
    expect((await room(R.open))!.name).toBe("방 member2");
    const d = await play("co");
    expect(Object.fromEntries(d.rooms.map((x) => [x.id, x.manage]))).toEqual({ [R.open]: true, [R.secret]: true, [R.duo]: true, [R.done]: true, [R.hide]: false, [R.gm]: false });
  },
  O8: async () => {
    await sql`update app.w_worlds set status = 'rest' where id = ${W.guest}`;
    expect((await say("co", R.open, me(P.one))).ok).toBe(true);
    expect((await say("member1", R.open, { t: "acct" })).ok).toBe(true);
    for (const who of ["co", "member1", "guest"] as const) expect((await call(who, "w_play", W.guest)).ok, who).toBe(true);
    expect((await make("co", { chars: [P.one] })).ok).toBe(true);
  },
  O9: async () => {
    await sql`update app.w_worlds set status = 'done' where id = ${W.guest}`;
    expect(await say("co", R.open, me(P.one))).toEqual(stop("world_done"));
    expect(await say("member1", R.open, { t: "acct" })).toEqual(stop("world_done"));
    expect(await make("co", { chars: [P.one] })).toEqual(stop("world_done"));
    expect(await make("member1")).toEqual(stop("world_done"));
    for (const who of ["co", "member1"] as const) for (const [d, a] of [["w_room_done", [true]], ["w_room_name", ["바꿈"]], ["w_room_chars", [{ add: [P.two] }]]] as const) expect(await call(who, d, R.duo, ...a, key()), `${who} ${d}`).toEqual(stop("world_done"));
    const d = await play("co");
    expect([d.create, d.rooms.some((x) => x.manage), d.rooms.length]).toEqual([false, false, 6]);
    expect((await msgs("guest", R.open)).lines.length).toBe(2);
  },
  R8: async () => {
    for (let i = 0; i < 6; i++) {
      const rid = `r-race-${i}`;
      await addRoom(sql, rid, `겨루기 ${i}`, { made_by: id("co"), chars: [P.one, P.two] });
      const sends = () => [say("co", rid, me(P.one), "하나"), say("co2", rid, me(P.two), "둘"), say("member1", rid, { t: "acct" }, "셋")];
      const all = await Promise.all([...sends(), call("co", "w_room_done", rid, true, key()), ...sends()]);
      const got = [...all.slice(0, 3), ...all.slice(4)];
      for (const r of got) if (!r.ok) expect(r).toEqual(stop("room_done"));
      const t = await texts(rid);
      expect(t.at(-1), "완료 줄 뒤에 붙은 글 0").toContain("완료");
      expect(t.length).toBe(got.filter((r) => r.ok).length + 1);
    }
    // 방에서 빠지는 순간 · 세계를 완결하는 순간 · 세계에서 나가는 순간
    const [a, b] = await Promise.all([say("co2", R.open, me(P.two), "빠지기 전"), call("member1", "w_room_chars", R.open, { remove: [P.two] }, key())]);
    expect(b!.ok).toBe(true);
    const t = await texts(R.open);
    expect(a!.ok ? t.indexOf("빠지기 전") < t.findIndex((x) => x.includes("나갔어요")) : JSON.stringify(a) === JSON.stringify(stop("not_in_room"))).toBe(true);
    const many = await Promise.all([...Array.from({ length: 5 }, (_, i) => say("co", R.open, me(P.one), `끝 ${i}`)), call("member1", "w_status", W.guest, "live", "done", key()), call("co", "w_leave", W.guest, key())]);
    for (const r of many) expect(["blocked", "forbidden", undefined], JSON.stringify(r)).toContain(r.ok ? undefined : (r as { error: string }).error);
  },
  R15: async () => {
    const k = key();
    const [a, b] = await Promise.all([say("co", R.open, me(P.one), "한 번만", k), say("co", R.open, me(P.one), "한 번만", k)]);
    expect(a!.ok).toBe(true);
    expect(b).toEqual(a);
    expect(await say("co", R.open, me(P.one), "한 번만", k)).toEqual(a);
    expect((await texts(R.open)).filter((x) => x === "한 번만").length).toBe(1);
    const k2 = key();
    const [c, d] = await Promise.all([make("co", { name: "두 번", chars: [P.one] }, k2), make("co", { name: "두 번", chars: [P.one] }, k2)]);
    expect(d).toEqual(c);
    expect((await sql`select 1 from app.w_rooms where name = '두 번'`).length).toBe(1);
    expect(await say("co", R.open, me(P.one), "x", "짧음")).toEqual(bad("key"));
  },
  "R15-order": async () => {
    let after = (await msgs("co", R.open)).lines.at(-1)!.at;
    const seen: string[] = [];
    for (let round = 0; round < 4; round++) {
      const sends = Array.from({ length: 9 }, (_, i) => say((["co", "co2", "member1"] as const)[i % 3]!, R.open, i % 3 === 0 ? me(P.one) : i % 3 === 1 ? me(P.two) : { t: "acct" }, `여럿 ${round}-${i}`));
      const peek = (async () => {
        // 보내는 사이에 "이 뒤의 글"을 여러 번 물어도 빠지는 줄이 없어야 해요
        for (let i = 0; i < 4; i++) {
          const p = await msgs("co", R.open, { after });
          seen.push(...p.lines.map((l) => l.text));
          if (p.lines.length) after = p.lines.at(-1)!.at;
        }
      })();
      for (const r of await Promise.all(sends)) expect(r.ok).toBe(true);
      await peek;
    }
    seen.push(...(await msgs("co", R.open, { after })).lines.map((l) => l.text));
    expect(seen.length).toBe(36);
    expect(new Set(seen).size).toBe(36);
    const [n] = await sql`select count(*)::int as n, count(distinct created_at)::int as d, count(distinct seq)::int as s, max(seq)::int as m from app.w_messages where room_id = ${R.open}`;
    expect(n).toEqual({ n: 40, d: 40, s: 40, m: 40 });
    const bySeq = await sql`select id from app.w_messages where room_id = ${R.open} order by seq`;
    const byAt = await sql`select id from app.w_messages where room_id = ${R.open} order by created_at`;
    expect(byAt).toEqual(bySeq);
  },
};

describe("정답지 — 세계형 W2-①", () => {
  const mine = SHEET.filter((l) => l.since === "W2-1" && l.via.some((x) => x === "api" || x === "inner"));
  it("정답지의 줄과 해 보는 일이 하나도 빠짐없이 맞아요", () => {
    expect(Object.keys(PROBES).sort()).toEqual(mine.map((l) => l.id).sort());
  });
  it.each(mine.map((l) => [l.id, l.say] as const))("%s: %s", async (n) => {
    await PROBES[n]!();
  });

  it("방을 읽는 차례가 세 군데에서 같은 답: DB의 읽기 규칙 = 화면 함수(readRoom) = 문 — 사람 · 구경 · 상태를 모두 바꿔 가며", async () => {
    for (const status of ["prep", "live", "rest", "done"] as WorldStatus[]) for (const spec of ["guest", "member", "no"] as WorldSpec[]) {
      await sql`update app.w_worlds set status = ${status}, spec = ${spec} where id = ${W.guest}`;
      for (const who of PEOPLE) {
        if (who === "left") continue;
        const v = viewerOf(who);
        const seat: Seat = who === "member1" ? "gm" : who === "member2" ? "cogm" : who === "co" || who === "co2" || who === "world_only" ? "in" : null;
        const t = { status, seat, spec, join: "all" as const, board_view: "all" as const, max: 10, n: 3, per_char: 0, mine: 0 };
        const can = (await allRooms(who)).map((r) => r.id as string).filter((x) => x !== R.shut).sort();
        const want = (await sql`select id, mode from app.w_rooms where world_id = ${W.guest}`).filter((r) => readRoom(v, { ...t, mode: r.mode as RoomMode, in: (who === "co" && r.id !== R.gm) || (who === "co2" && (r.id === R.open || r.id === R.gm)) || (who === "world_only" && (r.id === R.open || r.id === R.secret)) })).map((r) => r.id as string).sort();
        expect(can, `${status} ${spec} ${who}`).toEqual(want);
        expect((await call(who, "w_play", W.guest)).ok, `${status} ${spec} ${who} 들어가기`).toBe(insideWorld(v, t) && status !== "prep");
      }
    }
  });
});

describe("W2-① — 대화방과 글", () => {
  it("방 만들기: 참여자는 내 캐릭터가 한 명은 · GM은 0명도 · 첫 줄이 남고 · 만든 사람과 관리가 맞아요", async () => {
    expect(await make("co", { chars: [] })).toEqual(bad("mine"));
    expect(await make("co", { chars: [P.two] })).toEqual(bad("mine"));
    expect(await make("co", { chars: [P.one, P.dead] }), "사망한 캐릭터").toEqual(bad("chars"));
    expect(await make("co", { chars: [P.one, P.shut] }), "다른 세계의 캐릭터").toEqual(bad("chars"));
    expect(await make("co", { name: "  ", chars: [P.one] })).toEqual(bad("name"));
    expect(await make("co", { name: "가".repeat(ROOM_LIMITS.name + 1), chars: [P.one] })).toEqual(bad("name"));
    expect(await make("co", { mode: "secret", chars: [P.one] })).toEqual(bad("mode"));
    expect(await make("world_only", { chars: [P.dead] }), "살아 있는 캐릭터가 없는 참여자").toEqual(DENY);
    const a = (await make("co", { name: "비밀 회의", mode: "members", hidden: true, chars: [P.two, P.one] })).data as { id: string };
    expect(await inRoom(a.id)).toEqual([P.two, P.one]);
    expect((await msgs("co2", a.id)).lines).toMatchObject([{ kind: "sys", by: null, char: null, name: "", text: "하나가 대화방을 만들었어요. (참여자만 · 목록에서 숨김 · 2명)" }]);
    expect((await play("co2")).rooms.find((r) => r.id === a.id)).toMatchObject({ name: "비밀 회의", mode: "members", hidden: true, by: expect.any(String), by_gm: false, mine: false, manage: false, done_at: null } satisfies Partial<PlayRoom>);
    const b = (await make("member2", { name: "GM 방", hidden: true })).data as { id: string };
    expect(await room(b.id), "'모두' 방은 숨김이 없어요").toMatchObject({ by_gm: true, hidden: false, mode: "all" });
    expect(await texts(b.id)).toEqual(["GM이 대화방을 만들었어요. (모두 · 0명)"]);
  });

  it("진행 중인 방의 끝: 동시에 만들어도 넘지 않고 · 완료하면 자리가 나고 · 다시 열기도 세요", async () => {
    const n = (await sql`select 1 from app.w_rooms where world_id = ${W.guest} and done_at is null`).length;
    for (let i = n; i < ROOM_LIMITS.open - 1; i++) await addRoom(sql, `r-fill-${i}`, `방 ${i}`);
    const r = await Promise.all([make("member1"), make("member2"), make("co", { chars: [P.one] })]);
    expect(r.filter((x) => x.ok).length).toBe(1);
    expect(r.filter((x) => !x.ok)).toEqual([stop("rooms_full"), stop("rooms_full")]);
    expect(await call("co", "w_room_done", R.done, false, key())).toEqual(stop("rooms_full"));
    expect((await call("co", "w_room_done", R.duo, true, key())).ok).toBe(true);
    expect((await call("co", "w_room_done", R.done, false, key())).ok).toBe(true);
  });

  it("참여자 넣고 빼기: 줄이 남고 · 이미 든 사람 · 없는 사람은 그냥 지나가고 · 만든 참여자는 자기를 다 뺄 수 없어요", async () => {
    expect(await call("co", "w_room_chars", R.duo, { add: [P.two] }, key())).toEqual({ ok: true, data: { n: 2 } });
    expect((await call("co", "w_room_chars", R.duo, { add: [P.two], remove: [] }, key())).ok).toBe(true);
    expect((await call("co", "w_room_chars", R.duo, { remove: [P.dead] }, key())).ok).toBe(true);
    expect(await texts(R.duo)).toEqual(["CANARY-MT 글", "두울이 대화방에 들어왔어요."]);
    expect(await call("co", "w_room_chars", R.duo, { remove: [P.one] }, key())).toEqual(bad("mine"));
    expect(await call("co", "w_room_chars", R.duo, { add: [P.dead] }, key())).toEqual(bad("chars"));
    expect(await call("co", "w_room_chars", R.duo, {}, key())).toEqual(bad("chars"));
    expect(await call("co", "w_room_chars", R.duo, { add: [P.one], remove: [P.one] }, key())).toEqual(bad("chars"));
    expect((await call("member1", "w_room_chars", R.duo, { remove: [P.one, P.two] }, key())).ok, "GM 쪽은 비울 수 있어요").toBe(true);
    expect((await texts(R.duo)).at(-1)).toBe("하나 · 두울이 대화방에서 나갔어요.");
    // 비공개 방에서 빠진 만든 사람은 그 방을 못 읽어요(계정이 아니라 지금 든 캐릭터로)
    expect(await call("co", "w_msgs", R.duo, null)).toEqual(NONE);
    expect(await call("co", "w_room_name", R.duo, "x", key())).toEqual(NONE);
  });

  it("완료: 쓰기 · 넣고 빼기가 닫히고 읽기는 그대로 · 두 번 눌러도 줄 하나 · 다시 열면 이어서", async () => {
    expect((await Promise.all([call("co", "w_room_done", R.open, true, key()), call("member1", "w_room_done", R.open, true, key())])).every((r) => r.ok)).toBe(true);
    expect((await texts(R.open)).filter((t) => t.includes("완료")).length).toBe(1);
    expect(await say("co", R.open, me(P.one))).toEqual(stop("room_done"));
    expect(await say("member1", R.open, { t: "acct" })).toEqual(stop("room_done"));
    expect(await call("co", "w_room_chars", R.open, { remove: [P.two] }, key())).toEqual(stop("room_done"));
    expect((await msgs("guest", R.open)).lines.length).toBe(3);
    expect((await call("co", "w_room_done", R.open, false, key())).ok).toBe(true);
    expect((await say("co", R.open, me(P.one))).ok).toBe(true);
  });

  it("글: 빈 글 · 너무 긴 글 · 모르는 말하는 이 = 값이 틀림 / 줄바꿈 · 이모지는 그대로 · 조작 글자는 떼요", async () => {
    for (const t of ["", "  \n ", null, 3]) expect(await call("co", "w_msg_send", R.open, me(P.one), t, key())).toEqual(bad("text"));
    expect(await say("co", R.open, me(P.one), "가".repeat(MSG_MAX + 1))).toEqual(bad("text"));
    expect((await say("co", R.open, me(P.one), "😀".repeat(MSG_MAX))).ok).toBe(true);
    for (const a of [null, {}, { t: "mpc", id: "x" }, { t: "char" }]) expect(await say("co", R.open, a)).toEqual(bad("as"));
    expect(await say("member1", R.open, { t: "name", name: "가".repeat(GM_MSG_MAX.name + 1) })).toEqual(bad("as"));
    expect((await say("co", R.open, me(P.one), "첫 줄\r\n\n둘째 \u202e줄 <b>굵게</b>\n\n")).ok).toBe(true);
    expect((await msgs("guest", R.open)).lines.at(-1)!.text).toBe("첫 줄\n\n둘째 줄 <b>굵게</b>");
  });

  it("지난 글 더 보기 · 놓친 글: 쪽이 겹치지도 빠지지도 않아요 · 못 보는 줄이 사이에 있어도 쪽 크기는 그대로", async () => {
    await addRoom(sql, "r-long", "긴 방", { made_by: id("co"), chars: [P.one] });
    const total = MSG_PAGE.page * 2 + 7;
    for (let i = 0; i < total; i++) {
      await addMsg(sql, "r-long", `글 ${i}`, { min: 100 + i });
      if (i % 3 === 0) await addMsg(sql, "r-long", "CANARY-GO", { scope: "gm", min: 100 + i });
    }
    await sql`update app.w_messages set created_at = timestamptz '2026-11-06 00:00:00+00' + seq * interval '1 second' where room_id = 'r-long'`;
    const got: string[] = [];
    let before: string | null = null;
    const sizes: number[] = [];
    for (;;) {
      const p: MsgPage = await msgs("guest", "r-long", before ? { before } : null);
      got.unshift(...p.lines.map((l) => l.text));
      sizes.push(p.lines.length);
      if (!p.more) break;
      before = p.lines[0]!.at;
    }
    expect(sizes).toEqual([MSG_PAGE.page, MSG_PAGE.page, 7]);
    expect(got).toEqual(Array.from({ length: total }, (_, i) => `글 ${i}`));
    const first = (await msgs("guest", "r-long", { after: "2026-11-06T00:00:00Z" }));
    expect([first.lines.length, first.more]).toEqual([MSG_PAGE.after, true]);
    const rest = await msgs("guest", "r-long", { after: first.lines.at(-1)!.at });
    expect([rest.lines.length, rest.more]).toEqual([total - MSG_PAGE.after, false]);
    for (const at of [{ before: "x" }, { after: 3 }, {}, "x", { before: "2026-01-01", after: "2026-01-01" }]) expect(await call("co", "w_msgs", R.open, at), JSON.stringify(at)).toEqual(bad("at"));
  });

  it("지운 글: 자리만 남고 내용은 응답에 없어요", async () => {
    const mid = await addMsg(sql, R.open, "CANARY-DEL", {});
    await sql`update app.w_messages set deleted_at = now(), deleted_kind = 'gm' where id = ${mid}`;
    const r = await msgs("member1", R.open);
    expect(JSON.stringify(r)).not.toContain("CANARY-DEL");
    expect(r.lines.find((l) => l.id === mid)).toMatchObject({ gone: "gm", text: "", edited: false });
  });

  it("세계 · 홈에서 나가면: 방에서 빠지고 한 줄 · 만든 방은 GM 쪽이 맡고 · 옛 글의 이름은 남아요", async () => {
    expect((await call("co", "w_leave", W.guest, key())).ok).toBe(true);
    expect(await inRoom(R.open)).toEqual([P.dead, P.two]);
    expect((await texts(R.open)).at(-1)).toBe("하나가 세계에서 나갔어요.");
    expect((await texts(R.done)).length, "완료한 방에는 줄이 안 붙어요").toBe(1);
    expect((await room(R.open))!.made_by).toBeNull();
    expect((await room(R.gm))!.made_by).toBe(id("member1"));
    const d = await play("member1");
    expect(d.rooms.find((r) => r.id === R.open)).toMatchObject({ by: null, manage: true });
    expect(d.chars.find((c) => c.id === P.one)).toMatchObject({ gone: true, pic: null });
    expect((await msgs("guest", R.open)).lines[0]).toMatchObject({ name: "하나", text: "CANARY-MO 첫째" });
    // 나간 사람은 구경꾼의 답
    expect((await play("co")).rooms.map((r) => r.id).sort()).toEqual([R.gm, R.open].sort());
    expect((await call("owner", "member_kick", id("co2"))).ok).toBe(true);
    expect((await texts(R.open)).at(-1)).toBe("두울이 세계에서 나갔어요.");
    expect(await inRoom(R.gm)).toEqual([]);
  });

  it("세계형을 끄면 방 · 글 문도 모두 닫히고 표도 0줄 · 못 보는 세계와 없는 세계는 같은 답", async () => {
    const doors: [string, unknown[]][] = [["w_play", [W.guest]], ["w_msgs", [R.open, null]], ["w_msg_send", [R.open, me(P.one), "x"]], ["w_room_make", [W.guest, { name: "x", mode: "all", hidden: false, chars: [P.one] }]], ["w_room_name", [R.open, "x"]], ["w_room_chars", [R.open, { add: [P.two] }]], ["w_room_done", [R.open, true]]];
    for (const [d, a] of doors) for (const x of [a[0] === W.guest ? W.prep : R.shut, a[0] === W.guest ? W.trashed : "no-such", null]) expect(await call("co", d, x, ...a.slice(1), key()), `${d} ${x}`).toEqual(NONE);
    await sql`update app.w_home set use_world = false`;
    for (const who of ["member1", "co", "owner"] as const) for (const [d, a] of doors) expect(await call(who, d, ...a, key()), `${who} ${d}`).toEqual(stop("world_off"));
    for (const who of PEOPLE) if (who !== "left") expect([(await allRooms(who)).length, (await allMsgs(who)).length], who).toEqual([0, 0]);
  });

  it("세계를 진짜 지우면 방 · 든 사람 · 글 · 받는 이가 모두 없어져요", async () => {
    await sql`update app.w_worlds set deleted_at = now(), deleted_by = ${id("member1")} where id = ${W.guest}`;
    expect(await allMsgs("member1", `room_id = '${R.open}'`)).toEqual([]);
    expect((await call("owner", "trash_purge", [W.guest])).ok).toBe(true);
    for (const t of ["w_rooms", "w_room_chars", "w_messages"]) expect((await sql`select 1 from ${sql(`app.${t}`)}`).length, t).toBe(1); // 닫힌 세계의 것만
    expect((await sql`select 1 from app.w_message_targets`).length).toBe(0);
  });

  it("V2-4 — 5,000줄이 쌓인 방도 '그 사람으로 내려가서' 빠르게 읽혀요(계획이 차례표를 타고 · 줄마다 다시 셈하지 않아요)", async () => {
    await addRoom(sql, "r-big", "큰 방", { made_by: id("co"), mode: "members", chars: [P.one, P.two] });
    const fill = async (rid: string, n: number) => {
      await sql`
        insert into app.w_messages (id, room_id, seq, kind, speaker_kind, character_id, speaker_name, author_id, body, scope, created_at)
        select ${rid} || '-' || i, ${rid}, i, 'chat', 'char', ${P.one}, '하나', ${id("co")}, repeat('가나다라마 ', 30), case when i % 10 = 0 then 'chars' else 'room' end, timestamptz '2026-11-06 00:00:00+00' + i * interval '1 second'
        from generate_series(1, ${n}) i`;
      await sql`insert into app.w_message_targets (message_id, character_id, room_id) select id, ${P.two}, ${rid} from app.w_messages where room_id = ${rid} and scope = 'chars'`;
    };
    await fill("r-big", 5000);
    for (let i = 0; i < 12; i++) {
      await addRoom(sql, `r-side-${i}`, `옆방 ${i}`, { chars: [P.one] });
      await fill(`r-side-${i}`, 1500);
    }
    await sql`analyze app.w_messages`;
    await sql`analyze app.w_message_targets`;
    const Q = { last: "order by created_at desc, id desc limit 51", mid: "and created_at < '2026-11-06T00:40:00Z' order by created_at desc, id desc limit 51", after: "and created_at > '2026-11-06T01:23:00Z' order by created_at, id limit 101" };
    const out: string[] = [];
    for (const who of ["co", "co2", "member1", "world_only"] as const) for (const [k, q] of Object.entries(Q)) {
      const times: number[] = [];
      let buffers = "";
      for (let i = 0; i < 5; i++) {
        const plan = await inner(who, `explain (analyze, buffers, format json) select id, kind, speaker_kind, character_id, speaker_name, body, scope, created_at, edited_at, deleted_kind from app.w_messages where room_id = 'r-big' ${q}`);
        const top = (plan[0]!["QUERY PLAN"] as { "Execution Time": number; Plan: Record<string, unknown> }[])[0]!;
        times.push(top["Execution Time"]);
        buffers = String(top.Plan["Shared Hit Blocks"]);
        expect(JSON.stringify(top), `${who} ${k} 차례표`).toContain("w_messages_at");
      }
      const t = times.sort((a, b) => a - b)[2]!;
      out.push(`${who}/${k} ${t.toFixed(1)}ms(${buffers}쪽)`);
      expect(t, `${who} ${k}`).toBeLessThan(80); // 자동 시험의 느린 기계까지 넉넉히 — 잰 값은 아래 한 줄
    }
    console.log(`[V2-4] 메시지 23,000줄 가운데 5,000줄짜리 방: ${out.join(" · ")}`);
  });
});
