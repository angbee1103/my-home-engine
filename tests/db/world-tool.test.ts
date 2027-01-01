import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { _setHashCostForTests } from "@/lib/server/password";
import { _setStorageForTests } from "@/lib/server/storage";
import { _setRollForTests } from "@/lib/world/server/sheet";
import { LISTS_0 } from "@/lib/world/items";
import { BAG, TOOL } from "@/lib/world/limits";
import { TL } from "@/lib/world/textTool";
import type { MsgPage } from "@/lib/world/types";
import { keyOf, type RecentRow, type ToolBase, type ToolChar, type ToolCheck, type ToolLine, type ToolLogs, type ToolMany, type ToolPut, type ToolSaved, type ToolVal, type ToolWorld } from "@/lib/world/tool/form";
import { SHEET } from "../access/sheet";
import type { Person } from "../access/types";
import { PERSON_ID } from "../seed/people";
import { P, R, seedPlay } from "../seed/playSeed";
import { SEED_HASH_LOGN, delegatesOf } from "../seed/seedDb";
import { I, eff, seedState } from "../seed/stateSeed";
import { W, clearWorlds, seedWorlds } from "../seed/worldSeed";
import { browserKit, restoreDb, snapshotDb, type Browser, type LOGIN, type Snap } from "./browser";
import { connect } from "./helpers";
import { fakeLiveEnv, sentAll } from "./live";
import { memoryStore } from "./memStore";

/**
 * 정답지 + 진짜 문 — 세계형 W9-⑤ GM 도구(D11-W9-5). 세계는 W.guest(GM = 멤버 1 · 공동 GM = 멤버 2) · 참여자: 하나(co) · 두울(co2) · 세엣(사망 — world_only).
 * 하나 · 두울은 R.open에 같이 있어요. 표식 낱말: CANARY-GT(목록 · 플래그 이름) · CANARY-WHY(까닭) · CANARY-GF(그 캐릭터만 플래그).
 */
const sql = connect(12);
_setHashCostForTests(SEED_HASH_LOGN);
const { Browser } = browserKit(sql);
const env = fakeLiveEnv();
let seq = 0;
const key = () => `t-tool-${String(++seq).padStart(15, "0")}`;
let snap: Snap;
let browsers = new Map<string, Browser>();
async function as(who: Person): Promise<Browser> {
  if (who === "guest" || who === "left") return new Browser();
  const had = browsers.get(who);
  if (had) return had;
  const b = new Browser();
  await b.signIn(who as keyof typeof LOGIN, false);
  browsers.set(who, b);
  return b;
}
type Ans = { ok: boolean; data?: unknown; error?: string; reason?: string };
const call = async (who: Person, door: string, ...args: unknown[]) => (await (await as(who)).call(door, ...args)).body as Ans;
const good = async <T,>(who: Person, door: string, ...args: unknown[]): Promise<T> => {
  const r = await call(who, door, ...args);
  expect(r.ok, `${who} ${door} ${JSON.stringify(r)}`).toBe(true);
  return r.data as T;
};
const line = (n: string) => SHEET.find((l) => l.id === n)!;
const peopleOf = (n: string): Person[] => (Array.isArray(line(n).who) ? (line(n).who as Person[]) : [line(n).who as Person]);
const stop = (reason: string) => ({ ok: false, error: "blocked", reason });

const put = (k: ToolPut["k"], at: string, x: string, was: ToolVal, to: ToolVal, g?: number): ToolPut => ({ k, at, x, was, to, ...(g === undefined ? {} : { g }) });
const many = (what: ToolMany["what"], chars: string[], o: Partial<ToolMany> = {}): ToolMany => ({ how: "pick", room: "", chars, what, x: "", g: null, n: 1, ...o });
type Sent = { puts?: unknown[]; many?: unknown[]; why?: string; tell?: boolean };
const save = (who: Person, s: Sent, w: string = W.guest, k = key()) => call(who, "w_tool_save", w, { puts: [], many: [], why: "", tell: true, ...s }, k);
const must = async (s: Sent, who: Person = "member1") => {
  const r = await save(who, s);
  expect(r, JSON.stringify(r)).toMatchObject({ ok: true, data: { saved: true } });
  return r.data as Extract<ToolSaved, { saved: true }>;
};
const char = (id: string = P.one, who: Person = "member1") => good<ToolChar>(who, "w_tool_char", W.guest, id);
const val = async (k: ToolPut["k"], x: string, id: string = P.one) => (await char(id)).vals[keyOf({ k, at: id, x })];
const world = () => good<ToolWorld>("member1", "w_tool_world", W.guest);
const logs = (ask: object = {}, who: Person = "member1") => good<ToolLogs>(who, "w_tool_log", W.guest, ask);
const msgs = async (who: Person, room: string = R.open) => (await good<MsgPage>(who, "w_msgs", room, null)).lines.map((l) => l.text);
const st = async (id: string) => (await sql`select * from app.w_char_state where character_id = ${id}`)[0];
const body = async (id: string) => (await sql`select body from app.w_characters where id = ${id}`)[0]!.body as string;
const rulesNow = async () => (await sql`select rules from app.w_world_private where world_id = ${W.guest}`)[0]!.rules as Record<string, unknown>;
const setRules = async (o: object) => sql`update app.w_world_private set rules = ${sql.json({ ...(await rulesNow()), ...o } as never)} where world_id = ${W.guest}`;
const setSys = async (o: Record<string, boolean>) => setRules({ sys: { ...((await rulesNow()).sys as object | undefined), ...o } });
const list = (id: string, kind: string, name: string, data: object, w: string = W.guest) => sql`insert into app.w_list_items (id, world_id, kind, name, name_key, data) values (${id}, ${w}, ${kind}, ${name}, ${name}, ${sql.json(data as never)})`;
const flag = (id: string, name: string, scope: string, w: string = W.guest) => sql`insert into app.w_flag_defs (id, world_id, name, scope) values (${id}, ${w}, ${name}, ${scope})`;
/** 바뀐 것이 없나 — 놀이 상태 · 플래그 · 횟수 · 줄 · 기록 · 알림 전부 */
const shot = async () =>
  JSON.stringify(await Promise.all([
    sql`select * from app.w_char_state order by character_id`, sql`select * from app.w_inventory order by id`, sql`select id, body, stats, traits from app.w_characters order by id`, sql`select * from app.w_flag_values order by 1, 2, 3, 4`, sql`select * from app.w_counters order by world_id, k`,
    sql`select * from app.w_messages order by id`, sql`select * from app.w_gm_log order by id`, sql`select * from app.notifications order by id`, sql`select * from app.w_world_state order by 1`, sql`select id, tz from app.w_rooms order by id`, sql`select room_id, data from app.w_runs order by 1`, sql`select * from app.w_timers order by 1`,
  ]));
async function no(r: () => Promise<Ans>, want: unknown, why: string): Promise<void> {
  const was = await shot();
  expect(await r(), why).toEqual(want);
  expect(await shot(), why).toBe(was);
}
const FIGHT = "e-gt-fight";
const startFight = async () => {
  await list("en-gt", "enemy", "멧돼지", { hp: 40, atk: [{ sign: 1, kind: "num", v: 5 }], atkN: 1 });
  await sql`insert into app.w_entries (id, world_id, place_id, name, kind, ord, data) values (${FIGHT}, ${W.guest}, null, '숲길', 'act', 1, ${sql.json({ blocks: [{ id: "gtb1", t: "battle", v: { foes: [{ n: "en-gt", c: "2" }], fstat: "s1", fdc: 5 }, br: [] }] } as never)})`;
  await good("co", "w_press", R.open, FIGHT, P.one, 1, key());
};
const pause = (on: boolean) => good("member1", "w_answer", R.open, "gtb1", { t: "pause", on }, null, key());
const fight = async () => (await world()).fights[0]!;

beforeAll(async () => {
  snap = await snapshotDb(sql);
  _setStorageForTests(memoryStore());
});
beforeEach(async () => {
  await restoreDb(sql, snap);
  await sql`delete from realtime.messages`;
  browsers = new Map();
  await sql`update app.home_private set delegates = ${sql.json(delegatesOf("all"))}`;
  await sql`delete from app.rate_counters`;
  await sql`delete from app.notifications`;
  await seedWorlds(sql);
  await seedPlay(sql);
  await seedState(sql);
  env.set();
  _setRollForTests((n, m) => n * m);
  await setRules({ lists: { ...LISTS_0 } });
  // 둘이 마지막으로 있던 방 = R.open(줄이 가는 방)
  for (const c of [P.one, P.two]) await sql`insert into app.w_char_state (character_id, world_id, hp, pol, men, money, at_room) values (${c}, ${W.guest}, 100, 0, 100, 0, ${R.open}) on conflict (character_id) do update set at_room = ${R.open}`;
});
afterAll(async () => {
  env.clear();
  _setRollForTests(null);
  await clearWorlds(sql);
  await restoreDb(sql, snap);
  await sql.end();
});

/** 읽기 문 하나를 못 보는 사람 모두로 — 표식 낱말(목록 · 플래그 · 까닭)이 답에 없어요 */
const readOnly = (id: string, door: string, ...args: unknown[]) => async () => {
  await flag("fl-gt", "CANARY-GT 문", "world");
  await list("it-gt", "item", "CANARY-GT 자루", { cat: "없는 분류" });
  await must({ puts: [put("flag", "", "fl-gt", false, true)], why: "CANARY-WHY 까닭" });
  const was = await shot();
  expect((await call("member1", door, W.guest, ...args)).ok, "GM").toBe(true);
  for (const who of peopleOf(id)) {
    const r = await call(who, door, W.guest, ...args);
    expect(r.ok, `${who} ${door}`).toBe(false);
    for (const x of line(id).leak!) expect(JSON.stringify(r), who).not.toContain(x);
  }
  expect(await shot()).toBe(was);
};
const PROBES: Record<string, () => Promise<void>> = {
  "Y208-char": readOnly("Y208-char", "w_tool_char", P.one),
  "Y208-lines": readOnly("Y208-lines", "w_tool_lines"),
  "Y208-world": readOnly("Y208-world", "w_tool_world"),
  "Y208-log": readOnly("Y208-log", "w_tool_log", {}),
  "Y208-recent": readOnly("Y208-recent", "w_tool_recent"),
  "Y208-check": readOnly("Y208-check", "w_tool_check"),
  Y208: async () => {
    await flag("fl-gt", "CANARY-GT 문", "world");
    await must({ puts: [put("bar", P.one, "hp", 50, 60)], why: "CANARY-WHY 계산 오류" });
    const was = await shot();
    const doors: [string, ...unknown[]][] = [["w_tool_base"], ["w_tool_char", P.one], ["w_tool_lines"], ["w_tool_world"], ["w_tool_log", {}], ["w_tool_recent"], ["w_tool_check"]];
    for (const who of peopleOf("Y208")) {
      for (const [d, ...a] of doors) {
        const r = await call(who, d, W.guest, ...a);
        expect(r.ok, `${who} ${d}`).toBe(false);
        for (const w of line("Y208").leak!) expect(JSON.stringify(r), who).not.toContain(w);
      }
      expect((await save(who, { puts: [put("bar", P.one, "hp", 60, 1)] })).ok, who).toBe(false);
      expect((await call(who, "w_tool_fix", R.open, { t: "timer", secs: 10 }, key())).ok, who).toBe(false);
    }
    // 내가 GM인 다른 세계의 문으로 — 없는 캐릭터
    const mine = (await good<{ id: string }>("member1", "w_create", { board: W.board, name: "빈 세계 하나" }, key())).id;
    await good("member1", "w_status", mine, "prep", "live", key());
    const clean = await shot();
    expect(await call("member1", "w_tool_char", mine, P.one)).toEqual({ ok: false, error: "notfound" });
    expect((await save("member1", { puts: [put("bar", P.one, "hp", 60, 1)] }, mine)).ok).toBe(false);
    expect(await shot()).toBe(clean);
    expect(was).toBeTruthy();
    // 공동 GM은 됨
    expect((await good<ToolBase>("member2", "w_tool_base", W.guest)).flags).toEqual([{ id: "fl-gt", n: "CANARY-GT 문", scope: "world" }]);
    await must({ puts: [put("bar", P.one, "hp", 60, 61)] }, "member2");
  },
  Y209: async () => {
    await flag("fl-far", "남의 플래그", "world", W.closed);
    await flag("fl-ch", "그 사람만", "char");
    await list("it-far", "item", "남의 물건", { cat: "c1", rar: "r1", eff: [], when: "any", stack: 10 }, W.closed);
    const ok = put("bar", P.one, "hp", 50, 60);
    const bad: [string, Sent][] = [
      ["다른 세계의 캐릭터", { puts: [ok, put("bar", P.shut, "hp", 100, 1)] }], ["없는 캐릭터", { puts: [ok, put("bar", "no-such", "hp", 100, 1)] }], ["다른 세계의 플래그", { puts: [ok, put("flag", "", "fl-far", false, true)] }],
      ["범위가 다른 플래그", { puts: [ok, put("flag", "", "fl-ch", false, true)] }], ["다른 세계의 방", { puts: [ok, put("tz", R.shut, "", 0, 1)] }], ["모르는 종류", { puts: [ok, { k: "hack", at: P.one, x: "", was: 0, to: 1 }] }],
      ["같은 칸 두 번", { puts: [ok, ok] }], ["글을 수 칸에", { puts: [put("bar", P.one, "hp", 50, "60")] }], ["소수", { puts: [put("bar", P.one, "hp", 50, 60.5)] }], ["음수", { puts: [put("coin", P.one, "", 777, -1)] }],
      ["바뀐 것 없음", { puts: [put("bar", P.one, "hp", 50, 50)] }], ["모르는 상태", { puts: [put("bar", P.one, "hp2", 50, 60)] }], ["유대의 차례", { puts: [put("bond", P.two, P.one, 0, 5)] }], ["빈 것", {}], ["너무 많이", { puts: Array.from({ length: TOOL.puts + 1 }, (_, i) => put("coin", P.one, "", 777, i)) }],
      ["한꺼번에 — 다른 세계", { many: [many("coin", [P.one, P.shut])] }], ["한꺼번에 — 0", { many: [many("coin", [P.one], { n: 0 })] }], ["남의 횟수 열쇠", { puts: [put("cnt", P.one, `e:x:c:${P.two}`, 1, 0)] }], ["긴 까닭", { puts: [ok], why: "가".repeat(TOOL.why + 1) }],
    ];
    for (const [why, s] of bad) await no(async () => ({ ok: (await save("member1", s)).ok }), { ok: false }, why);
    // 못 하는 값 — 까닭과 함께 · 하나라도 있으면 전부 그대로
    const stuck: [ToolPut, string][] = [
      [put("bar", P.two, "hp", 100, 101), "range"], [put("bar", P.one, "men", 0, 50), "off"], [put("stat", P.one, "s1", 1, 11), "range"], [put("coin", P.one, "", 777, BAG.moneyMax + 1), "range"], [put("item", P.one, "it-far", 0, 1), "gone"], [put("item", P.one, I.band, 0, 1, 2), "range"],
      [put("stat", P.one, "no-such", 0, 5), "gone"], [put("quest", P.one, "no-such", "none", "got"), "gone"], [put("petk", P.one, "", "", "no-such"), "off"], [put("bond", P.one, P.two, 0, 5), "off"], [put("mut", P.one, "", 0, 5), "gone"],
    ];
    const s1 = await val("stat", "s1");
    await setSys({ bond: false });
    for (const [p0, why] of stuck) {
      const p = p0.x === "s1" ? { ...p0, was: s1! } : p0;
      await no(async () => { const r = await save("member1", { puts: [{ ...ok }, p] }); return { ok: r.ok, data: (r.data as { stuck?: unknown[] }).stuck } as Ans; }, { ok: true, data: [{ key: keyOf(p), why }] }, `${p.k} ${why}`);
    }
    // 준비 중 · 완결
    await sql`update app.w_worlds set status = 'done' where id = ${W.guest}`;
    await no(() => save("member1", { puts: [ok] }), stop("world_done"), "완결");
    await no(() => save("member1", { puts: [ok] }, W.prep), stop("not_started"), "준비 중");
    expect((await logs()).n).toBe(0); // 완결한 세계도 기록은 봐요
  },
  Y210: async () => {
    await flag("fl-gf", "CANARY-GF 비밀", "char");
    await must({ puts: [put("bar", P.one, "hp", 50, 64), put("flag", P.one, "fl-gf", false, true), put("item", P.one, I.herb, 0, 2)], why: "CANARY-WHY 계산 오류" });
    const say = "GM — 하나 체력 50 → 64 · 약초 +2";
    for (const who of ["co", "member1", "member2"] as Person[]) expect((await msgs(who)).at(-1), who).toBe(say);
    for (const who of peopleOf("Y210")) expect((await msgs(who)).join("\n"), who).not.toContain("GM — 하나");
    for (const who of ["co", ...peopleOf("Y210")] as Person[]) expect(JSON.stringify([await call(who, "w_msgs", R.open, null), await call(who, "w_bag", P.one), await call(who, "w_entries", R.open), await call(who, "w_play", W.guest)]), who).not.toMatch(/CANARY-WHY|CANARY-GF/);
    // 실시간 — 하나의 채널과 GM 채널에만
    const sent = JSON.stringify(await sentAll(sql));
    expect(sent).not.toMatch(/CANARY-WHY|CANARY-GF/);
    const topics = (await sql`select topic from realtime.messages where payload::text like ${"%GM — 하나%"}`).map((t) => String(t.topic).split(":").slice(2).join(":"));
    expect([...new Set(topics)].sort()).toEqual([`c:${P.one}`, "g"]);
    // 알림은 주인에게만 · 무엇이 · 누가는 없음
    const bells = await sql`select to_id, kind, actor_id, ref_id, entry, what from app.notifications`;
    expect(bells).toEqual([expect.objectContaining({ to_id: PERSON_ID.co, kind: "w_gm", actor_id: null, ref_id: W.guest, entry: null, what: null })]);
    // 플래그만 고치면 주인은 모름
    await sql`delete from app.notifications`;
    const n = (await msgs("co")).length;
    expect((await must({ puts: [put("flag", P.one, "fl-gf", true, false)] })).told).toBe(0);
    expect([(await msgs("co")).length, (await sql`select 1 from app.notifications`).length]).toEqual([n, 0]);
    // 알림을 끄고 적용하면 둘 다 없음
    expect((await must({ puts: [put("bar", P.one, "hp", 64, 65)], tell: false })).told).toBe(0);
    expect([(await msgs("co")).length, (await sql`select 1 from app.notifications`).length]).toEqual([n, 0]);
  },
  Y211: async () => {
    await startFight();
    await flag("fl-ch", "그 사람만", "char");
    const s1 = (await val("stat", "s1"))!;
    for (const who of peopleOf("Y211"))
      for (const p of [put("bar", P.one, "hp", 50, 60), put("stat", P.one, "s1", s1, s1 === 5 ? 6 : 5)])
        await no(async () => { const r = await save(who, { puts: [p, put("coin", P.one, "", 777, 1)] }); return { ok: r.ok, data: r.data }; }, { ok: true, data: { saved: false, moved: [], stuck: [{ key: keyOf(p), why: "battle" }] } }, `${who} ${p.k}`);
    expect((await must({ many: [many("bar", [P.one, P.two], { x: "hp", n: 5 })] })).skip.map((x) => x.why)).toEqual(["battle", "battle"]);
    // 물건 · 플래그는 전투 중에도
    await must({ puts: [put("item", P.one, I.herb, 0, 1), put("flag", P.one, "fl-ch", false, true)] });
    expect((await char()).fight).toMatchObject({ id: R.open, paused: false });
    await pause(true);
    await must({ puts: [put("bar", P.one, "hp", 50, 60)] });
    expect(await val("bar", "hp")).toBe(60);
  },
  Y14: async () => {
    await startFight();
    const foe = (await fight()).foes[0]!;
    expect(foe).toMatchObject({ hp: 40, max: 40, ch: false });
    for (const who of peopleOf("Y14")) await no(() => call(who, "w_tool_fix", R.open, { t: "battle", foes: { [foe.id]: 10 } }, key()), stop("battle_on"), who);
    // 아이템을 빼는 길 — 음수 · 0 · 모르는 종류 모두 거절
    for (const p of [put("item", P.one, I.herb, 0, -1), put("item", P.one, I.herb, 3, 0), { k: "bag", at: P.one, x: I.herb, was: 3, to: 0 }]) await no(async () => ({ ok: (await save("member1", { puts: [p] })).ok }), { ok: false }, JSON.stringify(p));
    await no(async () => ({ ok: (await save("member1", { many: [many("item", [P.one], { x: I.herb, n: -1 })] })).ok }), { ok: false }, "한꺼번에 빼기");
    await pause(true);
    await good("member1", "w_tool_fix", R.open, { t: "battle", foes: { [foe.id]: 10 }, round: 3, left: 90 }, key());
    expect(await fight()).toMatchObject({ round: 3, left: 90_000, paused: true, foes: [{ hp: 10 }, { hp: 40 }] });
    for (const bad of [{ foes: { [foe.id]: 41 } }, { foes: { nope: 1 } }]) await no(() => call("member1", "w_tool_fix", R.open, { t: "battle", ...bad }, key()), stop("bad_pick"), JSON.stringify(bad));
    await pause(false);
    expect((await logs()).rows.map((r) => r.text)).toEqual([expect.stringMatching(/^전투 재개/), expect.stringMatching(/^전투 수정 — 멧돼지 1 40 → 10/), expect.stringMatching(/^전투 일시정지/)]);
    expect((await logs({ q: "멧돼지" })).rows[0]!.text).toMatch(/멧돼지 1 40 → 10 · 라운드 1 → 3/);
  },
  R62: async () => {
    // 참여자가 붕대를 쓰는 것(+10)과 GM이 50 → 64로 고치는 것이 같은 순간 — 몇 번을 겹쳐도 참여자의 것이 안 사라져요
    for (let i = 0; i < 4; i++) {
      const was = (await val("bar", "hp"))! as number;
      const bands = Number((await sql`select n from app.w_inventory where id = 'b-band'`)[0]!.n);
      const k = key();
      const [u, s] = await Promise.all([call("co", "w_item_use", R.open, P.one, "b-band", null, 1, key()), save("member1", { puts: [put("bar", P.one, "hp", was, 20 + i)] }, W.guest, k)]);
      expect(u.ok).toBe(true);
      const got = s.data as ToolSaved;
      const end = (await val("bar", "hp"))! as number;
      if (got.saved) expect(end).toBe(20 + i + 10); // GM이 먼저 — 그 위에 붕대
      else expect([got.moved, end]).toEqual([[{ key: `bar|${P.one}|hp`, now: was + 10 }], was + 10]); // 붕대가 먼저 — GM은 다시 확인
      expect(Number((await sql`select n from app.w_inventory where id = 'b-band'`)[0]!.n)).toBe(bands - 1);
      // 같은 번호표로 다시 — 일은 한 번만
      const now = await shot();
      expect((await save("member1", { puts: [put("bar", P.one, "hp", was, 20 + i)] }, W.guest, k)).ok).toBe(true);
      expect(await shot()).toBe(now);
      await sql`update app.w_char_state set hp = 50, bars_at = null where character_id = ${P.one}`;
    }
  },
  R63: async () => {
    const [a, b] = await Promise.all([save("member1", { puts: [put("coin", P.one, "", 777, 800)] }), save("member2", { puts: [put("coin", P.one, "", 777, 900)] })]);
    const got = [a, b].map((r) => r.data as ToolSaved);
    expect(got.filter((r) => r.saved)).toHaveLength(1);
    const end = Number((await st(P.one))!.money);
    expect(got.find((r) => !r.saved)).toMatchObject({ moved: [{ key: `coin|${P.one}|`, now: end }] });
    expect((await logs()).n).toBe(1);
  },
};

describe("정답지 — W9-⑤의 줄이 모두 해 보는 일을 갖고 있어요", () => {
  for (const l of SHEET.filter((x) => x.since === "W9-5")) it(`${l.id}: ${l.say}`, async () => {
    expect(PROBES[l.id], l.id).toBeTruthy();
    await PROBES[l.id]!();
  });
});

describe("캐릭터 고치기", () => {
  it("상태 · 스탯 · 화폐 · 아이템이 한 번에 들어가고, 값마다 기록 한 줄", async () => {
    const was = await char();
    const s1 = was.vals[`stat|${P.one}|s1`]!;
    const s2 = Number(s1) >= 9 ? 3 : Number(s1) + 1;
    const r = await must({ puts: [put("bar", P.one, "hp", 50, 70), put("bar", P.one, "pol", 30, 10), put("stat", P.one, "s1", s1, s2), put("coin", P.one, "", 777, 1000), put("item", P.one, I.band, 0, 3)], why: "보정" });
    expect(r).toEqual({ saved: true, n: 5, skip: [], told: 1 });
    const now = await char();
    expect([now.vals[`bar|${P.one}|hp`], now.vals[`bar|${P.one}|pol`], now.vals[`stat|${P.one}|s1`], now.vals[`coin|${P.one}|`]]).toEqual([70, 10, s2, 1000]);
    expect(now.bag.filter((b) => b.n === "붕대").reduce((a, b) => a + b.c, 0)).toBe(13);
    const l = await logs();
    expect(l.n).toBe(5);
    expect(l.rows.map((x) => [x.flt, x.why, x.told])).toEqual(Array.from({ length: 5 }, () => ["char", "보정", true]));
    expect(l.rows.map((x) => x.text).sort()).toEqual([`하나 · 주스탯 힘 ${s1} → ${s2}`, "하나 · 붕대 +3", "하나 · 오염도 30 → 10", "하나 · 체력 50 → 70", "하나 · 코인 777 → 1,000"].sort());
    // 되돌릴 값 — 수는 앞 값으로 · 준 아이템은 없음
    expect(l.rows.find((x) => x.text.includes("체력"))!.back).toEqual({ k: "bar", at: P.one, x: "hp", to: 50 });
    expect(l.rows.find((x) => x.text.includes("붕대"))!.back).toBeNull();
  });
  it("체력 0 = 놀 때처럼 사망 — 방에 줄 · 몸 상태 · 방에 없는 캐릭터도 · 부활은 세계 설정이 끔이어도", async () => {
    await must({ puts: [put("bar", P.one, "hp", 50, 0)] });
    expect([await body(P.one), (await msgs("guest")).some((t) => t.includes("하나") && t.includes("사망"))]).toEqual(["dead", true]);
    expect((await rulesNow()).revive ?? "off").toBe("off");
    // 사망한 사람의 다른 값은 부활과 같이만
    await no(async () => { const r = await save("member1", { puts: [put("bar", P.one, "pol", 30, 5)] }); return { ok: r.ok, data: (r.data as { stuck: unknown }).stuck }; }, { ok: true, data: [{ key: `bar|${P.one}|pol`, why: "dead" }] }, "사망");
    await must({ puts: [put("life", P.one, "", false, true), put("bar", P.one, "hp", 0, 80)] });
    expect([await body(P.one), await val("bar", "hp"), (await msgs("guest")).some((t) => t.includes("하나 — 부활"))]).toEqual(["ok", 80, true]);
    // 방에 없는 캐릭터
    await sql`delete from app.w_room_chars where character_id = ${P.two}`;
    await must({ puts: [put("bar", P.two, "hp", 100, 0)] });
    expect(await body(P.two)).toBe("dead");
  });
  it("상태이상 걸기 · 풀기 — 저항을 안 굴림 · 끈 세계에서는 막힘", async () => {
    await list("al-gt", "ailment", "출혈", { mark: "혈", dur: "cure", durN: 1, stack: "no", stackN: 1, tick: "turn", tickN: 1, eff: [eff("hp", -5)], cureI: [], cureA: "" });
    await setSys({ ailment: true });
    await must({ puts: [put("ail", P.one, "al-gt", false, true)] });
    expect(await val("ail", "al-gt")).toBe(true);
    await must({ puts: [put("ail", P.one, "al-gt", true, false)] });
    expect(await val("ail", "al-gt")).toBeUndefined();
    await setSys({ ailment: false });
    expect((await save("member1", { puts: [put("ail", P.one, "al-gt", false, true)] })).data).toMatchObject({ saved: false, stuck: [{ why: "off" }] });
  });
  it("변이 — 유예를 바꾸거나 풀어요(몸 상태도 같이)", async () => {
    const r = await rulesNow();
    const bars = r.bars as Record<string, object>;
    await setRules({ bars: { ...bars, pol: { ...bars.pol, end: "mut", mut: "감염체", grace: 24 } } });
    await must({ puts: [put("bar", P.one, "pol", 30, 100)] });
    expect([await body(P.one), await val("mut", "")]).toEqual(["mutated", 24]);
    await must({ puts: [put("mut", P.one, "", 24, 3)] });
    expect(await val("mut", "")).toBe(3);
    await must({ puts: [put("mut", P.one, "", 3, 0)] });
    expect([await body(P.one), await val("mut", ""), await val("bar", "pol")]).toEqual(["ok", undefined, 0]);
  });
  it("호감도 · 유대 · 퀘스트 · 펫", async () => {
    await setSys({ bond: true, quest: true, pet: true });
    await list("mp-gt", "mpc", "할머니", { stages: [{ id: "a", n: "낯섦", a: 0 }, { id: "b", n: "단골", a: 20 }], loveOn: true });
    await list("qu-gt", "quest", "약 배달", { goals: [{ k: "place", x: "", n: 1 }], rewC: 500 });
    await list("pt-gt", "pet", "강아지", { hp: 30, role: "none", hunger: { when: "none", every: 1, amt: 0 } });
    const [a, b] = [P.one, P.two].sort() as [string, string];
    await must({ puts: [put("favor", P.one, "mp-gt", 0, 25), put("bond", a, b, 0, 40), put("quest", P.one, "qu-gt", "none", "got"), put("petk", P.one, "", "", "pt-gt"), put("pet", P.one, "", 0, 12)] });
    const [x, y] = [await char(P.one), await char(P.two)];
    expect([x.vals[`favor|${P.one}|mp-gt`], x.vals[`bond|${a}|${b}`], y.vals[`bond|${a}|${b}`], x.vals[`quest|${P.one}|qu-gt`], x.vals[`petk|${P.one}|`], x.vals[`pet|${P.one}|`]]).toEqual([25, 40, 40, "got", "pt-gt", 12]);
    // 유대는 상대의 주인에게도
    expect([(await msgs("co2")).at(-1), (await msgs("co2")).filter((t) => t.startsWith("GM — ")).length]).toEqual(["GM — 두울 유대 하나 0 → 40", 1]);
    // 완료로 바꿔도 보상 없음
    await must({ puts: [put("quest", P.one, "qu-gt", "got", "done"), put("petk", P.one, "", "pt-gt", "")] });
    expect([Number((await st(P.one))!.money), await val("quest", "qu-gt"), await val("petk", "")]).toEqual([777, "done", undefined]);
    await must({ puts: [put("quest", P.one, "qu-gt", "done", "none")] });
    expect(await val("quest", "qu-gt") ?? "none").toBe("none");
  });
  it("행동 횟수 채우기 · 진입 횟수 돌려주기 · 기록에서 되돌리기의 값", async () => {
    await setRules({ acts: { search: 3, explore: 0, craft: 0, farm: 0, train: 0 } });
    await sql`update app.w_char_state set acts = '{"search": 2}', acts_at = ${`r:${new Date(Date.now() + 4 * 3_600_000).toISOString().slice(0, 10)}`} where character_id = ${P.one}`;
    await sql`insert into app.w_entries (id, world_id, place_id, name, kind, ord, data) values ('e-cnt', ${W.guest}, null, '서랍', 'act', 9, '{}')`;
    await sql`insert into app.w_counters (world_id, k, n, character_id) values (${W.guest}, ${`e:e-cnt:c:${P.one}`}, 2, ${P.one})`;
    await must({ puts: [put("act", P.one, "search", 2, 0), put("cnt", P.one, `e:e-cnt:c:${P.one}`, 2, 0)] });
    expect([await val("act", "search"), await val("cnt", `e:e-cnt:c:${P.one}`)]).toEqual([undefined, undefined]);
    const back = (await logs()).rows.map((r) => r.back);
    expect(back).toContainEqual({ k: "act", at: P.one, x: "search", to: 2 });
    expect(back).toContainEqual({ k: "cnt", at: P.one, x: `e:e-cnt:c:${P.one}`, to: 2 });
    expect((await logs({ q: "서랍" })).n).toBe(1);
  });
  it("가방이 가득이면 못 주고, 아무것도 안 들어가요", async () => {
    await setRules({ bag: 5 });
    await no(async () => { const r = await save("member1", { puts: [put("bar", P.one, "hp", 50, 60), put("item", P.one, I.tea, 0, 1)] }); return { ok: r.ok, data: (r.data as { stuck: unknown }).stuck }; }, { ok: true, data: [{ key: `item|${P.one}|${I.tea}`, why: "full" }] }, "가득");
  });
});

describe("한꺼번에 주기", () => {
  it("사망 · 가방 가득은 빠지고 나머지는 받아요 — 기록은 한 줄 · 미리보기의 값이 맞음", async () => {
    await setRules({ bag: 5 });
    const look = await good<ToolLine[]>("member1", "w_tool_lines", W.guest);
    expect(look.map((x) => [x.id, x.dead, x.free])).toEqual(expect.arrayContaining([[P.one, false, 0], [P.two, false, 5], [P.dead, true, 5]]));
    const r = await must({ many: [many("item", [P.one, P.two, P.dead], { how: "all", x: I.tea, n: 2 }), many("coin", [P.one, P.two], { n: -1000 }), many("bar", [P.one, P.two], { x: "hp", n: 80 })] });
    expect(r.skip).toEqual([{ n: "하나", why: "full" }, { n: "세엣", why: "dead" }]);
    expect([Number((await sql`select coalesce(sum(n), 0)::int as n from app.w_inventory where character_id = ${P.two} and item_id = ${I.tea}`)[0]!.n), Number((await st(P.one))!.money), Number((await st(P.one))!.hp)]).toEqual([2, 0, 100]);
    expect((await logs()).rows.map((x) => x.text).sort()).toEqual(["한꺼번에 · 골라서 2명 — 코인 −1,000", "한꺼번에 · 골라서 2명 — 체력 +80", "한꺼번에 · 모두 1명 — 따뜻한 차 +2"].sort());
    expect((await msgs("co2")).at(-1)).toMatch(/^GM — 두울 따뜻한 차 \+2 · .*−1,000 · 체력 \+80$/);
  });
  it("행동 횟수를 모두에게", async () => {
    await setRules({ acts: { search: 3, explore: 0, craft: 0, farm: 0, train: 0 } });
    await sql`update app.w_char_state set acts = '{"search": 3}', acts_at = ${`r:${new Date(Date.now() + 4 * 3_600_000).toISOString().slice(0, 10)}`} where character_id = ${P.one}`;
    await must({ many: [many("act", [P.one, P.two], { how: "room", room: R.open, n: 0 })] });
    expect(await val("act", "search")).toBeUndefined();
    expect((await logs()).rows[0]!.text).toMatch(/^한꺼번에 · ".+" 2명 — 행동 횟수 충전$/);
  });
});

describe("세계 진행", () => {
  const day = () => put("day", "", "", 1, 3);
  it("일차를 올리면 넘어간 만큼 일어나고(줄은 방마다 하나), 내리면 숫자만", async () => {
    await must({ puts: [day()] });
    const [w] = await sql`select day, day_n from app.w_world_state where world_id = ${W.guest}`;
    expect([Number(w!.day), Number(w!.day_n)]).toEqual([3, 2]);
    expect((await msgs("co")).filter((t) => t === "3일차 시작")).toHaveLength(1);
    const open = Number((await sql`select count(*)::int as n from app.w_rooms where world_id = ${W.guest} and done_at is null`)[0]!.n);
    expect((await sql`select 1 from app.w_messages where kind = 'day'`).length).toBe(open);
    expect((await sql`select to_id from app.notifications where kind = 'w_story'`).map((x) => x.to_id).sort()).toEqual([PERSON_ID.co, PERSON_ID.co2].sort());
    const n = (await msgs("co")).length;
    await must({ puts: [put("day", "", "", 3, 2)] });
    const [v] = await sql`select day, day_n from app.w_world_state where world_id = ${W.guest}`;
    expect([Number(v!.day), Number(v!.day_n), (await msgs("co")).length]).toEqual([2, 2, n]);
  });
  it("일차와 캐릭터 값을 같이 — 적은 값이 남아요 · 못 하는 것이 섞이면 일차도 그대로", async () => {
    await setSys({ gauge: true });
    await list("ga-gt", "gauge", "배고픔", { start: 100, when: "day", hours: 1, amt: 10, zeroE: [], fill: [] });
    for (const c of [P.one, P.two]) await sql`update app.w_char_state set gauges = ${sql.json({ "ga-gt": { v: 100, t: Date.now(), d: 0 } })} where character_id = ${c}`;
    await must({ puts: [day(), put("gauge", P.one, "ga-gt", 100, 50)] });
    expect([await val("gauge", "ga-gt"), await val("gauge", "ga-gt", P.two)]).toEqual([50, 80]);
    await no(async () => ({ ok: ((await save("member1", { puts: [put("day", "", "", 3, 9), put("bar", P.one, "hp", 50, 300)] })).data as ToolSaved).saved }), { ok: false }, "통째로");
  });
  it("시간대 — 그 방에만 줄 · 플래그는 범위대로 · 열린 방 밖은 거절", async () => {
    await setRules({ tzOn: true, tzN: ["낮", "밤"] });
    await flag("fl-w", "병원 해금", "world");
    await flag("fl-r", "문 열림", "room");
    await must({ puts: [put("tz", R.open, "", 0, 1), put("flag", "", "fl-w", false, true), put("flag", R.open, "fl-r", false, true)] });
    const w = await world();
    expect([w.rooms.find((r) => r.id === R.open)!.tz, w.vals["flag||fl-w"], w.vals[`flag|${R.open}|fl-r`]]).toEqual([1, true, true]);
    expect((await msgs("co")).some((t) => t.includes("밤"))).toBe(true);
    expect((await logs({ flt: "world" })).rows.map((r) => r.text).sort()).toEqual([expect.stringMatching(/ · 시간대 낮 → 밤$/), expect.stringMatching(/ · 플래그 "문 열림" 꺼짐 → 켜짐$/), "플래그 \"병원 해금\" 꺼짐 → 켜짐"].sort());
    expect((await logs({ flt: "char" })).n).toBe(0);
    await must({ puts: [put("flag", "", "fl-w", true, false)] });
    expect((await world()).vals["flag||fl-w"]).toBeUndefined();
    expect((await save("member1", { puts: [put("tz", R.done, "", 0, 1)] })).ok).toBe(false);
  });
  it("멈춘 전투에서 쓰러뜨리면 다시 시작한 뒤 그 사람 없이 이어져요", async () => {
    await startFight();
    await pause(true);
    await must({ puts: [put("bar", P.one, "hp", 50, 0)] });
    expect(await body(P.one)).toBe("dead");
    await pause(false);
    await good("co2", "w_answer", R.open, "gtb1", { t: "battle", round: 1, a: { t: "hit", foe: null } }, P.two, key());
    expect((await fight()).round).toBe(2);
  });
  it("제한시간 — 남은 시간을 고치고 기록에", async () => {
    await setSys({ timer: true });
    await sql`insert into app.w_entries (id, world_id, place_id, name, kind, ord, data) values ('e-tm', ${W.guest}, null, '탈출', 'act', 3, ${sql.json({ blocks: [{ id: "gtt1", t: "timer", v: { min: 30, minU: "m", label: "붕괴", show: true }, br: [] }] } as never)})`;
    expect((await call("member1", "w_tool_fix", R.open, { t: "timer", secs: 60 }, key())).ok).toBe(false);
    await good("co", "w_press", R.open, "e-tm", P.one, 1, key());
    await good("member1", "w_tool_fix", R.open, { t: "timer", secs: 60 }, key());
    const [t] = (await world()).timers;
    expect([t!.label, Math.round((Date.parse(t!.ends) - Date.now()) / 1000) <= 60]).toEqual(["붕괴", true]);
    await good("member1", "w_timer_stop", R.open, key());
    expect((await logs()).rows.map((r) => r.text)).toEqual([expect.stringMatching(/^제한시간 "붕괴" 끝냄/), expect.stringMatching(/^제한시간 "붕괴" 남은 시간 60초로 변경/)]);
  });
});

describe("손댄 기록 · 점검 · 최근 고친 것", () => {
  it("전에 빠져 있던 일도 남아요 — 강제 종료 · 전투 멈추기 · GM의 부활 · 막힌 요청은 안 남음", async () => {
    await startFight();
    await pause(true);
    await good("member1", "w_run_end", R.open, key());
    expect((await call("member1", "w_run_end", R.open, key())).ok).toBe(false);
    await setRules({ revive: "gm", reviveV: 30 });
    await sql`insert into app.w_room_chars (room_id, character_id) values (${R.open}, ${P.dead}) on conflict do nothing`;
    await good("member2", "w_revive", R.open, P.dead, "gm", key());
    const l = await logs();
    expect(l.rows.map((r) => r.text)).toEqual([expect.stringMatching(/^세엣 부활/), expect.stringMatching(/^진입 "숲길" 강제 종료/), expect.stringMatching(/^전투 일시정지/)]);
    expect(new Set(l.rows.map((r) => r.by)).size).toBe(2);
    expect((await logs({ flt: "etc" })).n).toBe(2);
  });
  it("옛 줄 · 모르는 종류도 읽혀요 · 쪽", async () => {
    await sql`insert into app.w_gm_log (id, world_id, actor_id, what, data) values ('g1', ${W.guest}, null, 'room_add', ${sql.json({ room: R.open, chars: [P.one, "gone"] })}), ('g2', ${W.guest}, null, 'future_thing', '{}'), ('g3', ${W.guest}, null, 'room_move', '{}')`;
    for (let i = 0; i < 3; i++) await must({ puts: [put("coin", P.one, "", 777 + i, 778 + i)] });
    const l = await logs({ per: 4, page: 2 });
    expect([l.n, l.pages, l.rows.length]).toEqual([6, 2, 2]);
    expect((await logs({ per: 50 })).rows.map((r) => r.text)).toEqual(expect.arrayContaining([expect.stringMatching(/^다른 장소의 하나 · 없어진 캐릭터/), TL.log.other]));
    expect((await logs({ q: "없는 말" })).rows).toEqual([]);
  });
  it("점검 — 목록 · 장소 · 진입의 고칠 것과 덜 채운 것 · 최근 고친 것", async () => {
    await sql`insert into app.w_list_items (id, world_id, kind, name, name_key, data, draft) values ('it-dr', ${W.guest}, 'item', '낡은 무전기', '낡은 무전기', '{}', true)`;
    await list("qu-bad", "quest", "빈 퀘스트", { goals: [{ k: "give", x: "no-such", n: 1 }] });
    await sql`insert into app.w_entries (id, world_id, place_id, name, kind, ord, data) values ('e-bad', ${W.guest}, null, '빈 선택지', 'act', 8, ${sql.json({ blocks: [{ id: "x1", t: "choice", v: { q: "", opts: [] }, br: [] }] } as never)})`;
    const c = await good<ToolCheck>("member1", "w_tool_check", W.guest);
    expect(c.rows).toEqual(expect.arrayContaining([expect.objectContaining({ at: "list", id: "it-dr", st: "draft" }), expect.objectContaining({ at: "list", id: "qu-bad", st: "bad" }), expect.objectContaining({ at: "entry", id: "e-bad", st: "bad" })]));
    expect(c.n.entry.bad).toBe(1);
    await good("member1", "w_block_save", W.guest, { items: [], order: {}, flags: { add: [{ id: "tmp-aaaa", n: "새 플래그", scope: "world" }], name: [], del: [] } }, key());
    expect(await good<RecentRow[]>("member2", "w_tool_recent", W.guest)).toEqual([expect.objectContaining({ k: "entry", what: ["flag:새 플래그"] })]);
  });
});
