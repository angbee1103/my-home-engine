import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { _setHashCostForTests } from "@/lib/server/password";
import { _setStorageForTests } from "@/lib/server/storage";
import type { TimerCard } from "@/lib/world/flowCards";
import type { EntryView, MsgLine, MsgPage, RunDone } from "@/lib/world/types";
import type { Person } from "../access/types";
import { P, R, addMsg, addRoom, seedPlay } from "../seed/playSeed";
import { SEED_HASH_LOGN, delegatesOf } from "../seed/seedDb";
import { seedState } from "../seed/stateSeed";
import { W, clearWorlds, seedWorlds } from "../seed/worldSeed";
import { browserKit, restoreDb, snapshotDb, type Browser, type LOGIN, type Snap } from "./browser";
import { connect } from "./helpers";
import { fakeLiveEnv } from "./live";
import { memoryStore } from "./memStore";

/**
 * 4단계 뒤 짧은 검토(D11-review-4)에서 찾아 고친 것 — 진짜 문으로(잠금 · 방 완료 · 세계 완결 · 열린 방이 많은 세계).
 * 자리와 방은 playSeed(GM = 멤버 1 · 하나 = 공동 작성자 · 두울 = 둘째 공동 작성자). open = 하나 · 두울 · 세엣(사망) / duo = 하나 / gm = 두울.
 * 엔진의 셈은 tests/unit/world-review4.test.ts · 무작위 조합은 tests/unit/world-fuzz.test.ts · tests/db/world-fuzz.test.ts.
 */
const sql = connect(12);
_setHashCostForTests(SEED_HASH_LOGN);
const { Browser } = browserKit(sql);
const env = fakeLiveEnv();
const stop = (reason: string) => ({ ok: false, error: "blocked", reason });
let seq = 0;
const key = () => `t-rev4-${String(++seq).padStart(15, "0")}`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let snap: Snap;
let browsers = new Map<string, Browser>();
async function as(who: Person): Promise<Browser> {
  const had = browsers.get(who);
  if (had) return had;
  const b = new Browser();
  await b.signIn(who as keyof typeof LOGIN, false);
  browsers.set(who, b);
  return b;
}
const raw = async (who: Person, door: string, ...args: unknown[]) => (await as(who)).call(door, ...args);
const call = async (who: Person, door: string, ...args: unknown[]) => (await raw(who, door, ...args)).body;
const good = async <T,>(who: Person, door: string, ...args: unknown[]): Promise<T> => {
  const r = await call(who, door, ...args);
  expect(r.ok, `${who} ${door} ${JSON.stringify(r)}`).toBe(true);
  return r.data as T;
};
const lines = async (who: Person, room: string): Promise<MsgLine[]> => (await good<MsgPage>(who, "w_msgs", room, null)).lines;
const count = async (room: string, text: string) => Number((await sql`select count(*)::int as n from app.w_messages where room_id = ${room} and body = ${text}`)[0]!.n);
const dayNow = async () => Number((await sql`select day from app.w_world_state where world_id = ${W.guest}`)[0]?.day ?? 1);
let ord = 0;
async function addEntry(id: string, name: string, blocks: unknown[]): Promise<string> {
  await sql`insert into app.w_entries (id, world_id, place_id, name, kind, ord, data) values (${id}, ${W.guest}, null, ${name}, 'act', ${++ord}, ${sql.json({ blocks } as never)})`;
  return id;
}
const T = (id: string, body: string, v: Record<string, unknown> = {}) => ({ id, t: "text", v: { body: [{ t: body }], ...v } });
const TIMER = (id: string, v: Record<string, unknown>, after: unknown[] = []) => ({ id, t: "timer", v: { label: "시계", min: 10, ...v }, br: [{ k: "after", ch: after }] });

beforeAll(async () => {
  snap = await snapshotDb(sql);
  _setStorageForTests(memoryStore());
});
beforeEach(async () => {
  await restoreDb(sql, snap);
  browsers = new Map();
  ord = 0;
  await sql`update app.home_private set delegates = ${sql.json(delegatesOf("all"))}`;
  await sql`delete from app.rate_counters`;
  await seedWorlds(sql);
  await seedPlay(sql);
  await seedState(sql);
  await sql`update app.w_world_private set rules = coalesce(rules, '{}'::jsonb) || ${sql.json({ sys: { vote: true, timer: true, puzzle: true } } as never)} where world_id = ${W.guest}`;
  env.set();
});
afterAll(async () => {
  env.clear();
  await clearWorlds(sql);
  await restoreDb(sql, snap);
  await sql.end();
});

describe("제한시간의 잠금이 꼭 풀려요", () => {
  it("방을 완료하면 그 방의 제한시간도 결과 없이 끝나요 — 그 캐릭터가 다른 방에서 계속 묶이지 않아요", async () => {
    await addEntry("e-t", "시계", [TIMER("w1", { label: "탈출" }, [T("w1-a", "CANARY-AFTER")])]);
    await addEntry("e-x", "글", [T("x1", "글이에요")]);
    await good("co", "w_press", R.open, "e-t", P.one, 1, key());
    expect(await call("co", "w_press", R.duo, "e-x", P.one, 1, key())).toEqual(stop("char_busy"));
    await good("co", "w_room_done", R.open, true, key());
    expect((await sql`select 1 from app.w_timers`).length, "제한시간 줄").toBe(0);
    const card = (await lines("member1", R.open)).filter((l) => l.kind === "timer").at(-1)!;
    expect((card.flow as TimerCard).st).toBe("void");
    await good("co", "w_press", R.duo, "e-x", P.one, 1, key());
    expect((await good<EntryView>("co", "w_entries", R.duo)).chars.find((c) => c.id === P.one)!.busy).toBe(false);
  });
  it("완료한 방 · 완결한 세계에서는 시간 끝 신호가 아무것도 안 해요 · 완결하면 도는 진행과 제한시간이 끝나요", async () => {
    await addEntry("e-t", "시계", [TIMER("w1", { min: 1, minU: "s" }, [T("w1-a", "CANARY-AFTER")])]);
    await addEntry("e-c", "선택", [{ id: "c1", t: "choice", v: { q: "어디로", who: "presser", opts: [{ t: "왼쪽" }, { t: "오른쪽" }] } }]);
    await good("co", "w_press", R.duo, "e-t", P.one, 1, key());
    await good("co2", "w_press", R.gm, "e-c", P.two, 1, key());
    // 완료한 방(제한시간 줄을 일부러 남겨 둔 옛 자료의 모습)
    await sql`update app.w_rooms set done_at = now() where id = ${R.duo}`;
    await sleep(1100);
    expect(await call("co", "w_tick", R.duo, key())).toEqual(stop("room_done"));
    expect(await count(R.duo, "CANARY-AFTER")).toBe(0);
    await sql`update app.w_rooms set done_at = null where id = ${R.duo}`;
    // 완결 — 진행 · 제한시간이 모두 끝나고 카드는 "끝난 진행"
    await good("member1", "w_status", W.guest, "live", "done", key());
    expect([(await sql`select 1 from app.w_timers`).length, (await sql`select 1 from app.w_runs`).length]).toEqual([0, 0]);
    expect(await call("co", "w_tick", R.duo, key())).toEqual(stop("world_done"));
    await good("member1", "w_status", W.guest, "done", "live", key());
    await good("co", "w_tick", R.duo, key());
    expect(await count(R.duo, "CANARY-AFTER"), "다시 열어도 묵은 끝나면 갈래가 안 돌아요").toBe(0);
    const cards = [...(await lines("member1", R.duo)), ...(await lines("member1", R.gm))].filter((l) => l.kind === "timer" || l.kind === "choice");
    expect(cards.map((l) => (l.flow as TimerCard | null)?.st ?? l.choice?.st)).toEqual(["void", "void"]);
  });
  it("두 방의 제한시간이 같이 끝나도 일차는 한 번만 올라가요(R7 — 끝나면 갈래의 일차 +1)", async () => {
    await addEntry("e-n", "밤", [TIMER("w1", { label: "밤", min: 1, minU: "s" }, [{ id: "d1", t: "time", v: { mode: "day" } }])]);
    await good("co", "w_press", R.duo, "e-n", P.one, 1, key());
    await good("co2", "w_press", R.gm, "e-n", P.two, 1, key());
    await sleep(1100);
    const got = await Promise.all([call("co", "w_tick", R.duo, key()), call("co2", "w_tick", R.gm, key())]);
    for (const r of got) expect(r.ok, JSON.stringify(r)).toBe(true);
    expect(await dayNow()).toBe(2);
    for (const room of [R.duo, R.gm]) expect(await count(room, "2일차가 시작됐어요"), room).toBe(1);
  });
});

describe("열린 방을 모두 잠그는 흐름", () => {
  it("열린 방이 스무 개를 넘는 세계에서도 공지 · 일차 +1이 돼요(잠글 수 있는 방 수의 끝)", async () => {
    for (let i = 0; i < 20; i++) await addRoom(sql, `r-many-${String(i).padStart(2, "0")}`, `많은 방 ${i}`, { by_gm: true, min: 30 + i });
    await addEntry("e-n", "공지", [T("n1", "CANARY-NOTICE", { dest: "all" }), { id: "d1", t: "time", v: { mode: "day" } }]);
    const r = await raw("co", "w_press", R.open, "e-n", P.one, 1, key());
    expect([r.status, r.body.ok], JSON.stringify(r.body)).toEqual([200, true]);
    expect(await dayNow()).toBe(2);
    expect(Number((await sql`select count(*)::int as n from app.w_messages where body = 'CANARY-NOTICE'`)[0]!.n)).toBeGreaterThanOrEqual(22);
  });
  it("방을 기다리는 사이에 공지가 든 제한시간이 생겼으면 늦은 쪽으로 답해요(다른 방을 안 잠근 채 쓰지 않아요)", async () => {
    // 먼저 온 요청 흉내: 방 줄을 쥔 채, 이미 끝난 제한시간("끝나면"에 모든 대화방 공지)을 놓고 조금 뒤에 저장해요
    const after = [{ id: "a1", t: "text", v: { body: [{ t: "CANARY-LATE" }], dest: "all", memo: "", once: "no", who: "acct", mpc: "", face: "", wname: "", to: "all", tw: "flag", twn: "", pic: null }, br: [] }];
    const face = { v: 1, t: "timer", label: "숨은 시계", secs: 1, ends: new Date(Date.now() - 5000).toISOString(), show: false, lock: false, warn: 10, st: "run" };
    const cardId = await addMsg(sql, R.open, "숨은 시계", { kind: "timer", by: null, char: null, name: "", author: null });
    await sql`update app.w_messages set card = ${sql.json(face as never)} where id = ${cardId}`;
    const timer = { id: "tm-1", label: "숨은 시계", secs: 1, ends: Date.now() - 5000, show: false, lock: false, stop: "", card: cardId, face, presser: null, entry: "e-none", name: "숨은 시계", after, rev: 1, day: 1 };
    let tick: Promise<Record<string, unknown>> | null = null;
    await sql.begin(async (tx) => {
      await tx`select id from app.w_rooms where id = ${R.open} for update`;
      await tx`insert into app.w_timers (room_id, world_id, data, ends) values (${R.open}, ${W.guest}, ${tx.json(timer as never)}, ${new Date(timer.ends)})`;
      tick = call("co", "w_tick", R.open, key());
      await sleep(400); // 그 요청이 "잠글 방"을 정하고 방 줄을 기다리는 동안
    });
    expect(await tick!).toEqual(stop("late"));
    expect(Number((await sql`select count(*)::int as n from app.w_messages where body = 'CANARY-LATE'`)[0]!.n), "늦은 요청은 아무것도 안 써요").toBe(0);
    // 다시 보내면 열린 방을 모두 잠그고 제대로 돌아요
    await good("co", "w_tick", R.open, key());
    expect(await count(R.gm, "CANARY-LATE")).toBe(1);
    expect((await sql`select 1 from app.w_timers`).length).toBe(0);
  });
});

describe("협동 판정 — 진짜 문으로", () => {
  it("모인 사람이 방에서 빠져도 다음 [같이 하기]가 오류 없이 돼요", async () => {
    await addEntry("e-j", "협동", [{ id: "j1", t: "roll", v: { kind: "search", stat: "", dc: 0, who: "coop", coop: 2 }, br: [{ k: "ok", ch: [T("j1-o", "CANARY-COOP")] }] }]);
    await good("co", "w_press", R.open, "e-j", P.one, 1, key());
    await good("co2", "w_answer", R.open, "j1", { t: "join" }, P.two, key());
    await good("co", "w_room_chars", R.open, { remove: [P.two] }, key());
    // 하나만 남았어요(세엣은 사망) — 하나가 모이면 지금 행동할 수 있는 사람이 다 모인 것이라 굴려요
    const r = await raw("co", "w_answer", R.open, "j1", { t: "join" }, P.one, key());
    expect([r.status, r.body.ok], JSON.stringify(r.body)).toEqual([200, true]);
    expect(await count(R.open, "CANARY-COOP")).toBe(1);
    expect((await good<RunDone>("co", "w_tick", R.open, key())).run).toBeNull();
  });
});

describe("방에서 나간 사람을 기다리지 않아요 — 진짜 문으로(고침 2026-12-24)", () => {
  const EACH = (id: string, more: unknown[] = []) => [{ id, t: "roll", v: { kind: "search", stat: "", dc: 0, who: "each", rule: "any" }, br: [{ k: "ok", ch: [T(`${id}-o`, "CANARY-EACH"), ...more] }] }];
  const judge = async (room: string) => (await lines("co", room)).filter((l) => l.kind === "judge").at(-1)!.judge!;
  const waits = async (room: string) => (await sql`select 1 from app.w_runs where room_id = ${room}`).length;
  it("다 굴리고 한 명만 남았을 때 그 사람을 빼면, 아무도 더 안 눌러도 바로 결과가 나와요 · 빠졌다는 줄 다음에", async () => {
    await addEntry("e-e", "수레", EACH("j2"));
    await good("co", "w_press", R.open, "e-e", P.one, 1, key());
    await good("co", "w_answer", R.open, "j2", { t: "roll" }, P.one, key());
    expect((await judge(R.open)).need.map((x) => x.id)).toEqual([P.two]);
    await good("co", "w_room_chars", R.open, { remove: [P.two] }, key());
    expect([await waits(R.open), (await judge(R.open)).st, await count(R.open, "CANARY-EACH")]).toEqual([0, "done", 1]);
    const all = await lines("co", R.open);
    expect(all.at(-1)!.text).toBe("CANARY-EACH");
    expect(all.at(-2)!.text).toContain("두울");
  });
  it("아직 안 굴린 사람이 있으면 카드에서 나간 사람만 빠지고, 남은 사람의 굴림이 한 번에 먹혀요", async () => {
    await addEntry("e-e", "수레", EACH("j2"));
    await good("co", "w_press", R.open, "e-e", P.one, 1, key());
    await good("co", "w_room_chars", R.open, { remove: [P.two] }, key());
    expect([await waits(R.open), (await judge(R.open)).need.map((x) => x.id)]).toEqual([1, [P.one]]);
    expect(await good<RunDone>("co", "w_answer", R.open, "j2", { t: "roll" }, P.one, key())).toEqual({ settled: false, run: null });
    expect(await count(R.open, "CANARY-EACH")).toBe(1);
  });
  it("세계에서 나간 사람도 — 나간 사람은 그 방을 더 못 보지만 방은 이어져요 · 다른 방에 닿는 공지도 제대로", async () => {
    await addEntry("e-e", "수레", EACH("j2", [T("j2-n", "CANARY-NEWS", { dest: "all" })]));
    // 공동 GM은 먼저 자리에서 내려와야 나갈 수 있어요
    await sql`update app.w_world_people set co_gm = false where world_id = ${W.guest} and member_id = (select owner_id from app.w_characters where id = ${P.two})`;
    await good("co", "w_press", R.open, "e-e", P.one, 1, key());
    await good("co", "w_answer", R.open, "j2", { t: "roll" }, P.one, key());
    await good("co2", "w_leave", W.guest, key());
    expect([await waits(R.open), await count(R.open, "CANARY-EACH"), await count(R.open, "CANARY-NEWS"), await count(R.duo, "CANARY-NEWS")]).toEqual([0, 1, 1, 1]);
  });
  it("빼기와 굴리기가 같은 순간에 와도 결과는 한 번", async () => {
    await addEntry("e-e", "수레", EACH("j2"));
    for (let i = 0; i < 5; i++) {
      await good("co", "w_press", R.open, "e-e", P.one, 1, key());
      await Promise.all([call("co", "w_answer", R.open, "j2", { t: "roll" }, P.one, key()), call("co", "w_room_chars", R.open, { remove: [P.two] }, key())]);
      if (await waits(R.open)) await good("co", "w_answer", R.open, "j2", { t: "roll" }, P.one, key());
      expect([await waits(R.open), await count(R.open, "CANARY-EACH")]).toEqual([0, i + 1]);
      await good("co", "w_room_chars", R.open, { add: [P.two] }, key());
    }
  });
});
