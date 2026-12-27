import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { voidWaiting } from "@/lib/world/server/backup";
import { _setHashCostForTests } from "@/lib/server/password";
import { _setStorageForTests } from "@/lib/server/storage";
import type { TransactionSql } from "postgres";
import type { BattleAct, BattleCard } from "@/lib/world/battleCard";
import type { MutAskCard } from "@/lib/world/mutCard";
import { tickWorld } from "@/lib/world/server/lively";
import { _setRollForTests } from "@/lib/world/server/sheet";
import type { CharBag, EntryView, MsgPage, PlayView, WorldDetail } from "@/lib/world/types";
import type { Tx } from "@/lib/server/db";
import { takeSnapshot } from "../../db/snapshot.mjs";
import { applyBackup } from "@/lib/server/backup/apply";
import { pickBackup, tableCols } from "@/lib/server/backup/read";
import { GUEST } from "@/lib/server/door";
import { SHEET } from "../access/sheet";
import { peopleOf, type Person } from "../access/types";
import { PERSON_ID } from "../seed/people";
import { P, R, seedPlay } from "../seed/playSeed";
import { SEED_HASH_LOGN, delegatesOf } from "../seed/seedDb";
import { B, I, addBag, seedState } from "../seed/stateSeed";
import { W, clearWorlds, seedWorlds } from "../seed/worldSeed";
import { browserKit, restoreDb, snapshotDb, type Browser, type LOGIN, type Snap } from "./browser";
import { MIGRATIONS, asReader, connect, rolledBack } from "./helpers";
import { fakeLiveEnv, sentAll } from "./live";
import { memoryStore } from "./memStore";

/**
 * 정답지 + 진짜 문 — 세계형 W8-②-나 "변이 · 광기 · 수치 도달 문구"(D11-W8-2 1-3 · 1-4 · 2장 · 3장).
 * 세계는 W.guest(GM = 멤버 1 · 공동 GM = 멤버 2) · 참여자: 하나(co) · 두울(co2) · 세엣(사망 — world_only). 주사위는 cue에 적은 차례대로(다 쓰면 가장 큰 수).
 * 오염도의 끝 = 변이(그림자 환자 · 유예 24시간 · 공격 +4 · 첫 주스탯 −2) · 정신력의 끝 = 아무 일 없음 · 체력의 끝 = 사망. 광기 셋 · 문구 둘. 셈의 숫자는 tests/unit/world-body.test.ts.
 */
const sql = connect(12);
_setHashCostForTests(SEED_HASH_LOGN);
const { Browser } = browserKit(sql);
const env = fakeLiveEnv();
const stop = (reason: string) => ({ ok: false, error: "blocked", reason });
const NO = expect.objectContaining({ ok: false });
const H = 3_600_000;
let seq = 0;
const key = () => `t-bdy${String(++seq).padStart(16, "0")}`;
const ENTRY = "e-body";
const M = { echo: "md-echo", wake: "md-wake", fear: "md-fear" } as const;
const T = { pol: "th-pol", hp: "th-hp" } as const;
const NAME = "그림자 환자";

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
const call = async (who: Person, door: string, ...args: unknown[]) => (await (await as(who)).call(door, ...args)).body as { ok: boolean; data?: unknown; error?: string; reason?: string };
const good = async <X,>(who: Person, door: string, ...args: unknown[]): Promise<X> => {
  const r = await call(who, door, ...args);
  expect(r.ok, `${who} ${door} ${JSON.stringify(r)}`).toBe(true);
  return r.data as X;
};
const line = (id: string) => SHEET.find((l) => l.id === id)!;
const msgs = async (who: Person = "co") => (await good<MsgPage>(who, "w_msgs", R.open, null)).lines;
const texts = async (who: Person = "co") => (await msgs(who)).map((l) => l.text);
const asks = async (who: Person = "co") => (await msgs(who)).flatMap((l) => (l.flow?.t === "mutask" ? [l.flow as MutAskCard] : []));
const fights = async (who: Person = "co") => (await msgs(who)).flatMap((l) => (l.flow?.t === "battle" ? [l.flow as BattleCard] : []));
const rules = async () => (await sql`select rules from app.w_world_private where world_id = ${W.guest}`)[0]!.rules as Record<string, unknown>;
const setRules = async (o: object) => { const r = await rules(); await sql`update app.w_world_private set rules = ${sql.json({ ...r, ...o } as never)} where world_id = ${W.guest}`; };
const setSys = async (o: Record<string, boolean>) => setRules({ sys: { ...((await rules()).sys as object), ...o } });
const FX = (k: string, v: number | null, o: object = {}) => ({ k, pick: "", tg: "me", parts: v === null ? [] : [{ sign: v < 0 ? -1 : 1, kind: "num", v: Math.abs(v) }], min: null, max: null, unit: "n", dur: "now", cond: "none", ...o });
const BARS = {
  hp: { on: true, n: "체력", start: 100, end: "death" },
  pol: { on: true, n: "오염도", start: 5, end: "mut", mut: NAME, grace: 24, mutE: [FX("atk", 4, { dur: "always" }), FX("stat", -2, { pick: "s1", dur: "always" })] },
  men: { on: true, n: "정신력", start: 100, end: "none" },
};
type State = { hp: number; pol: number; men: number; mut: { bar: string; from: number; until: number } | null; mads: { mad: string; left: number | null; until: number | null }[]; met: string[]; bars_at: unknown };
const state = async (char: string) => (await sql`select hp, pol, men, mut, mads, met, bars_at from app.w_char_state where character_id = ${char}`)[0] as unknown as State;
const body = async (char: string) => (await sql`select body from app.w_characters where id = ${char}`)[0]!.body as string;
const setBars = (char: string, hp: number, pol: number, men: number) =>
  sql`insert into app.w_char_state (character_id, world_id, hp, pol, men, money) values (${char}, ${W.guest}, ${hp}, ${pol}, ${men}, 0) on conflict (character_id) do update set hp = ${hp}, pol = ${pol}, men = ${men}, money = 0, bars_at = null`;
const count = async (char: string, item: string) => Number((await sql`select coalesce(sum(n), 0)::int as n from app.w_inventory where character_id = ${char} and item_id = ${item}`)[0]!.n);
const list = (id: string, kind: string, name: string, data: object, ord = 0) =>
  sql`insert into app.w_list_items (id, world_id, kind, name, name_key, data, ord) values (${id}, ${W.guest}, ${kind}, ${name}, ${name}, ${sql.json(data as never)}, ${ord}) on conflict (id) do update set data = excluded.data`;
const run = async () => (await sql`select * from app.w_runs where room_id = ${R.open}`)[0] as { bound: string[]; data: { wait: { t: string; block: string; round?: number } } } | undefined;
/** 진입 하나로 막대를 바꿔요 */
const change = async (eff: object[], who: Person = "co", char: string = P.one) => {
  await sql`update app.w_entries set data = ${sql.json({ blocks: [{ id: "ef", t: "effect", v: { list: eff, who: "presser" } }] } as never)} where id = ${ENTRY}`;
  return good(who, "w_press", R.open, ENTRY, char, 1, key());
};
const mutate = (who: Person = "co", char: string = P.one) => change([FX("pol", 100)], who, char);
const ask = (who: Person, char: string | null, to: string[], o: { gm?: string; k?: string; room?: string } = {}) => call(who, "w_mut_fight", o.room ?? R.open, char, o.gm ?? null, to, o.k ?? key());
const answer = async (who: Person, char: string | null, a: object, k = key()) => call(who, "w_answer", R.open, (await run())?.data.wait.block ?? "b-none", a, char, k);
const yes = (who: Person, char: string, on = true) => answer(who, char, { t: "yes", on });
const act = async (who: Person, char: string, a: BattleAct) => answer(who, char, { t: "battle", round: (await run())!.data.wait.round, a });
const takeItem = (who: Person, char: string, row: string, to: string | null, k = key()) => call(who, "w_item_use", R.open, char, row, to, k);
const play = async (who: Person = "guest", char: string = P.one) => (await good<PlayView>(who, "w_play", W.guest)).chars.find((c) => c.id === char)!;
/** 유예 · 증상의 시간을 앞으로(= 그만큼 흐름) */
const pass = async (ms: number) => {
  for (const c of await sql`select character_id, mut, mads from app.w_char_state`) {
    const mut = c.mut as { from: number; until: number } | null;
    const mads = (c.mads as { from: number; until: number | null }[]).map((m) => ({ ...m, from: m.from - ms, until: m.until === null ? null : m.until - ms }));
    await sql`update app.w_char_state set mut = ${mut ? sql.json({ ...mut, from: mut.from - ms, until: mut.until - ms } as never) : null}, mads = ${sql.json(mads as never)} where character_id = ${c.character_id as string}`;
  }
};
const tick = (who: Person = "co2") => good<{ settled: boolean }>(who, "w_tick", R.open, key());
const HIT = (foe: string | null = null): BattleAct => ({ t: "hit", foe });
let cue: number[] = [];
let rolled: string[] = [];
const dice = (...l: number[]) => { cue = l; rolled = []; };
/** 바뀐 것이 없나 */
async function no(r: () => Promise<unknown>, want: unknown, why: string): Promise<void> {
  const shot = async () => JSON.stringify([
    await sql`select * from app.w_char_state order by character_id`, await sql`select id, body from app.w_characters order by 1`, await sql`select room_id, data from app.w_runs order by 1`,
    await sql`select id, body, card from app.w_messages order by 1`, await sql`select id, n from app.w_inventory order by 1`, await sql`select rules from app.w_world_private order by world_id`,
  ]);
  const before = await shot();
  expect(await r(), why).toEqual(want);
  expect(await shot(), why).toBe(before);
}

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
  dice();
  _setRollForTests((n, m) => { rolled.push(`${n}d${m}`); return cue.length ? Math.min(n * m, cue.shift()!) : n * m; });
  await sql`delete from app.w_inventory where id <> ${B.band}`;
  await sql`delete from app.w_effects`;
  await setRules({ bars: BARS, lists: { ...((await rules()).lists as object | undefined), madness: { when: "both", n: 30 } } });
  await setSys({ battle: true, madness: true });
  for (const c of [P.one, P.two]) await setBars(c, 100, 0, 100);
  await sql`update app.w_characters set stats = '{"s1": 3}' where id = any(${[P.one, P.two]})`;
  await sql`insert into app.w_entries (id, world_id, place_id, name, kind, ord, data) values (${ENTRY}, ${W.guest}, null, '살펴본다', 'act', 1, '{}')`;
  await list(M.echo, "madness", "환청 CMD-1", { t: "이름을 부르는 소리가 나요", dur: "hour", durN: 2, eff: [FX("stat", -1, { pick: "s1", dur: "always" })] }, 1);
  await list(M.wake, "madness", "불면 CMD-2", { t: "눈이 안 감겨요", dur: "cure", eff: [] }, 2);
  await list(M.fear, "madness", "공포 CMD-3", { t: "손이 떨려요", dur: "turn", durN: 2, eff: [FX("hp", -5)] }, 3);
  await list(T.pol, "threshold", "CANARY-TH1", { bar: "pol", at: 50, dir: "up", t: "핏줄이 검게 비쳐요", eff: [FX("stat", -1, { pick: "s1", dur: "always" })] }, 1);
  await list(T.hp, "threshold", "CANARY-TH2", { bar: "hp", at: 30, dir: "down", t: "옆구리가 결려요", eff: [] }, 2);
  await list("it-cure", "item", "치료제", { cat: "c1", rar: "r1", when: "any", stack: 10, eff: [FX("mut_cure", null, { tg: "pick" })], say: "약이 번졌다" });
  await list("it-slow", "item", "억제제", { cat: "c1", rar: "r1", when: "any", stack: 10, eff: [FX("mut_delay", 30, { tg: "pick" })] });
  await addBag(sql, "g-cure", P.two, "it-cure", { n: 5, ord: 20 });
  await addBag(sql, "g-slow", P.two, "it-slow", { n: 5, ord: 21 });
});
afterAll(async () => {
  env.clear();
  _setRollForTests(null);
  await clearWorlds(sql);
  await restoreDb(sql, snap);
  await sql.end();
});

const PROBES: Record<string, () => Promise<void>> = {
  Y10: async () => {
    await no(() => takeItem("co2", P.two, "g-cure", P.one), stop("target_gone"), "변이하지 않은 캐릭터");
    await no(() => takeItem("co2", P.two, "g-slow", P.two), stop("target_gone"), "변이하지 않은 나");
    await no(() => takeItem("co2", P.two, "g-cure", P.dead), stop("target_gone"), "사망한 캐릭터");
    await mutate();
    // 가방의 겉 — "변이한 사람을 골라요"
    expect((await good<CharBag>("co2", "w_bag", P.two)).bag.filter((x) => x.mut).map((x) => [x.id, x.aim])).toEqual([["g-cure", true], ["g-slow", true]]);
    // 다른 방의 변이한 캐릭터
    await sql`delete from app.w_room_chars where room_id = ${R.open} and character_id = ${P.one}`;
    await no(() => takeItem("co2", P.two, "g-cure", P.one), stop("target_gone"), "다른 방");
    await sql`insert into app.w_room_chars (room_id, character_id) values (${R.open}, ${P.one})`;
    // 변이가 없는 세계 — 그 효과는 없는 것과 같아요
    await setRules({ bars: { ...BARS, pol: { ...BARS.pol, end: "none" } } });
    await no(() => takeItem("co2", P.two, "g-cure", P.one), NO, "변이가 없는 세계");
    await setRules({ bars: BARS });
    expect((await takeItem("co2", P.two, "g-cure", P.one)).ok).toBe(true);
    expect([await body(P.one), (await state(P.one)).pol, await count(P.two, "it-cure")]).toEqual(["ok", 5, 4]);
  },
  Y171: async () => {
    await mutate();
    for (const [who, char, to, why] of [
      ["co2", P.one, [P.two], "남의 캐릭터로"], ["co2", P.two, [P.one], "변이하지 않은 캐릭터"], ["world_only", P.dead, [P.one], "사망한 캐릭터로"], ["guest", P.one, [P.two], "손님"], ["member1", P.one, [P.two], "GM이 남의 캐릭터로"],
      ["co", P.one, [P.dead], "사망한 상대"], ["co", P.one, [P.one], "자기 자신"], ["co", P.one, [P.shut], "다른 세계의 캐릭터"], ["co", P.one, [P.two, P.one], "자기를 섞음"], ["co", P.one, [], "상대 없음"], ["co", P.one, [P.two, P.two], "같은 사람 두 번"],
    ] as const)
      await no(() => ask(who, char, [...to]), NO, why);
    // GM이 아닌 사람의 GM 길 · GM도 변이하지 않은 캐릭터로는
    for (const who of ["co", "co2", "guest", "world_only", "owner"] as const) await no(() => ask(who, null, [P.two], { gm: P.one }), NO, `${who} — GM의 길`);
    await no(() => ask("member1", null, [P.one], { gm: P.two }), stop("mut_none"), "GM — 변이하지 않은 캐릭터");
    // 다른 방 · 다른 방에 있는 상대
    await no(() => ask("co", P.one, [P.two], { room: R.duo }), NO, "상대가 없는 방");
    await sql`delete from app.w_room_chars where room_id = ${R.open} and character_id = ${P.two}`;
    await no(() => ask("co", P.one, [P.two]), stop("bad_pick"), "상대가 방을 떠남");
    await sql`insert into app.w_room_chars (room_id, character_id) values (${R.open}, ${P.two})`;
    await setSys({ battle: false });
    await no(() => ask("co", P.one, [P.two]), stop("battle_off"), "전투를 끈 세계");
    await setSys({ battle: true });
    await sql`update app.w_entries set data = ${sql.json({ blocks: [{ id: "ch", t: "choice", v: { q: "어디로?", opts: [{ t: "왼쪽" }, { t: "오른쪽" }] }, br: [] }] } as never)} where id = ${ENTRY}`;
    await good("co2", "w_press", R.open, ENTRY, P.two, 1, key());
    await no(() => ask("co", P.one, [P.two]), stop("room_busy"), "진행 중인 방");
    await good("member1", "w_run_end", R.open, key());
    expect((await ask("co", P.one, [P.two])).ok).toBe(true);
  },
  Y172: async () => {
    await mutate();
    await sql`update app.w_characters set body = 'ok' where id = ${P.dead}`;
    await setBars(P.dead, 100, 0, 100);
    await good("co", "w_mut_fight", R.open, P.one, null, [P.two, P.dead], key());
    expect((await run())!.bound).toEqual([P.one]);
    for (const [who, char, a, why] of [
      ["co", P.one, { t: "yes", on: true }, "신청한 캐릭터가 수락"], ["co", P.two, { t: "yes", on: true }, "남의 캐릭터로"], ["guest", P.two, { t: "yes", on: true }, "손님"], ["member1", null, { t: "yes", on: true }, "GM 모드"], ["member1", P.two, { t: "yes", on: false }, "GM이 남의 캐릭터로"],
      ["co2", P.two, { t: "drop" }, "신청받은 사람이 취소"], ["co2", P.one, { t: "drop" }, "남이 취소"], ["member1", null, { t: "drop" }, "GM 모드로 취소"], ["co2", P.two, { t: "yes" }, "틀린 답"], ["co2", P.two, { t: "roll" }, "다른 종류의 답"], ["co2", P.two, { t: "battle", round: 1, a: HIT() }, "전투 행동"],
    ] as const)
      await no(() => answer(who, char, a), NO, why);
    expect((await yes("co2", P.two)).ok).toBe(true);
    await no(() => yes("co2", P.two, false), stop("not_yours"), "이미 대답함");
    expect((await run())!.bound.sort()).toEqual([P.one, P.two].sort());
    expect((await asks("guest")).at(-1)).toMatchObject({ st: "wait", mut: NAME, party: [{ id: P.two, st: "yes" }, { id: P.dead, st: "think" }] });
  },
  Y173: async () => {
    await change([FX("men", -80), FX("pol", 60)]);
    expect([(await state(P.one)).mads.length, (await state(P.one)).met], "증상과 문구가 있는 채로").toEqual([1, [T.pol]]);
    for (const who of peopleOf(line("Y173"))) {
      const d = await call(who, "w_get", W.guest);
      const all = JSON.stringify([await call(who, "w_msgs", R.open, null), await call(who, "w_entries", R.open), await call(who, "w_play", W.guest), d]);
      // 나온 증상의 이름과 글은 보여요 — 안 나온 증상 · 목록 줄의 이름 · 이미 닿은 수치 · 뽑는 때는 0
      const shown = (await state(P.one)).mads[0]!.mad;
      const hidden = [["CMD-1", M.echo], ["CMD-2", M.wake], ["CMD-3", M.fear]].filter(([, id]) => id !== shown).map(([n]) => n!);
      for (const w of [...hidden, "CANARY-TH", '"met"', '"madness":{', T.pol, T.hp, "옆구리가 결려요"]) expect(all.includes(w), `${who} · ${w}`).toBe(false);
      if (who === "guest") continue;
      for (const q of ["select * from app.w_char_state", "select * from app.w_list_items where kind in ('madness', 'threshold')"]) {
        const got = await asReader(sql, PERSON_ID[who], (tx) => tx.unsafe(q));
        expect(got.kind === "rows" ? got.rows.length : 0, `${who} ${q}`).toBe(0);
      }
    }
    // 실시간에도
    expect(JSON.stringify(await sentAll(sql))).not.toMatch(/CANARY-TH|"met"/);
  },
  Y174: async () => {
    // 처음 값(빈 이름 · 24시간 · 효과 없음)은 비밀이 아니라 칸의 모양이에요 — GM이 정한 값이 새면 안 돼요
    await setRules({ bars: { ...BARS, pol: { ...BARS.pol, grace: 17 } } });
    const words = [NAME, '"end":"mut"', '"mutE":[{', '"grace":17'];
    for (const who of peopleOf(line("Y174"))) {
      const all = JSON.stringify([await call(who, "w_get", W.guest), await call(who, "w_play", W.guest), await call(who, "w_entries", R.open), await call(who, "w_worlds", W.board), ...(who === "co" ? [await call(who, "w_char_get", P.one), await call(who, "w_bag", P.one)] : [])]);
      for (const w of words) expect(all.includes(w), `${who} · ${w} · ${all.slice(Math.max(0, all.indexOf(w) - 300), all.indexOf(w) + 60)}`).toBe(false);
      if (who === "guest") continue;
      const got = await asReader(sql, PERSON_ID[who], (tx) => tx`select app.w_char_rules(${W.guest}) as r`);
      expect(JSON.stringify(got.kind === "rows" ? got.rows : []), who).not.toMatch(/mutE|grace|"end"|그림자/);
    }
    // GM 쪽은 봐요 · 변이한 뒤에는 이름과 유예를 모두가
    const g = (await good<WorldDetail>("member2", "w_get", W.guest)).gm_side!.rules.bars;
    expect([g.pol.end, g.pol.mut, g.pol.grace, g.pol.mutE.length, g.hp.end]).toEqual(["mut", NAME, 17, 2, "death"]);
    await mutate();
    const c = await play("guest");
    expect([c.body, c.face.mut?.n]).toEqual(["mutated", NAME]);
  },
  R50: async () => {
    for (let i = 0; i < 6; i++) {
      await sql`update app.w_characters set body = 'ok' where id = ${P.one}`;
      await sql`update app.w_char_state set mut = null, met = '[]' where character_id = ${P.one}`;
      await setBars(P.one, 100, 0, 100);
      await mutate();
      // 하나는 유예가 딱 끝나는 무렵
      await pass(24 * H - (i % 3) * 25);
      const had = await count(P.two, "it-cure");
      const [a] = await Promise.all([takeItem("co2", P.two, "g-cure", P.one), call("co", "w_tick", R.open, key())]);
      const [b, n, s] = [await body(P.one), await count(P.two, "it-cure"), await state(P.one)];
      expect(["ok", "dead"], `${i}`).toContain(b);
      expect([a.ok, had - n, s.mut], `${i} ${b}`).toEqual(b === "ok" ? [true, 1, null] : [false, 0, null]);
      await sql`update app.w_inventory set n = 5 where id = 'g-cure'`;
    }
  },
  R51: async () => {
    await mutate();
    const k = key();
    // 같은 번호표로 두 번 · 두 기기에서
    const got = await Promise.all([ask("co", P.one, [P.two], { k }), ask("co", P.one, [P.two], { k }), ask("co", P.one, [P.two])]);
    expect(got.some((r) => r.ok)).toBe(true);
    expect([(await asks()).length, (await sql`select 1 from app.w_runs`).length]).toEqual([1, 1]);
    const block = (await run())!.data.wait.block;
    const go = (key2: string, on: boolean) => call("co2", "w_answer", R.open, block, { t: "yes", on }, P.two, key2);
    const k2 = key();
    await Promise.all([go(k2, true), go(k2, true), go(key(), true), go(key(), true)]);
    expect([(await asks()).map((c) => c.st), (await fights()).map((c) => c.round), (await run())!.data.wait.t]).toEqual([["done"], [1], "battle"]);
  },
  R52: async () => {
    for (let i = 0; i < 5; i++) {
      await sql`update app.w_characters set body = 'ok' where id = ${P.one}`;
      await sql`delete from app.w_messages where room_id = ${R.open} and kind = 'sys'`;
      // 방을 모르는 곳에서 바뀐 것처럼 — 지금 막대는 끝, 마지막으로 본 막대는 처음
      await sql`update app.w_char_state set mut = null, mads = '[]', met = '[]', hp = 100, pol = 100, men = 20, bars_at = '{"hp":100,"pol":0,"men":100}' where character_id = ${P.one}`;
      expect((await good<EntryView>("co2", "w_entries", R.open)).late).toBe(true);
      await sql`update app.w_entries set data = '{"blocks":[]}' where id = ${ENTRY}`;
      await Promise.all([tick("co2"), tick("co"), call("co", "w_press", R.open, ENTRY, P.one, 1, key()), sql.begin((tx) => tickWorld(tx as unknown as Tx, W.guest, new Date())), call("co", "w_play", W.guest)]);
      const t = await texts("guest");
      expect([t.filter((x) => x.startsWith("[변이]")).length, t.filter((x) => x.startsWith("[광기]")).length, t.filter((x) => x.startsWith("[오염도 50]")).length], `${i} ${t.join(" / ")}`).toEqual([1, 1, 1]);
      expect([await body(P.one), (await state(P.one)).mads.length, (await state(P.one)).bars_at]).toEqual(["mutated", 1, null]);
    }
  },
};

describe("정답지 — W8-②-나", () => {
  const mine = SHEET.filter((l) => l.since === "W8-2b");
  it("줄마다 해 보는 일이 있어요", () => expect(mine.map((l) => l.id).sort()).toEqual(Object.keys(PROBES).sort()));
  for (const l of mine) it(`${l.id}: ${l.say}`, () => PROBES[l.id]!(), 60_000);
});

describe("변이", () => {
  it("오염도 100 → 변이: 줄 · 이름표 · 그동안의 효과 · 유예. 풀면 오염도만 시작값으로 · 늦추면 72시간까지", async () => {
    const was = (await play()).face.stats.s1!;
    await mutate();
    const s = await state(P.one);
    expect([await body(P.one), s.mut!.bar, s.mut!.until - s.mut!.from, s.pol, s.hp, s.bars_at]).toEqual(["mutated", "pol", 24 * H, 100, 100, null]);
    // 도달 문구가 먼저 · 변이가 뒤에
    expect((await texts("guest")).slice(-2)).toEqual(["[오염도 50] 하나 — 핏줄이 검게 비쳐요", `[변이] 하나 — ${NAME}. 남은 유예 24시간.`]);
    const c = await play();
    expect([c.body, c.face.mut!.n, c.face.mut!.eff.includes("−2"), c.face.stats.s1! - was]).toEqual(["mutated", NAME, true, -3]);
    expect(Math.abs(Date.parse(c.face.mut!.until) - Date.now() - 24 * H)).toBeLessThan(10_000);
    // 변이한 채로도 말하기 · 진입 · 물건은 돼요
    await change([FX("hp", -10)]);
    await good("co", "w_msg_send", R.open, { t: "char", id: P.one }, "아직 나야", key());
    // 늦추기: 24 + 30 = 54 → 또 30이면 72에서 멈춤 → 더 늘 것이 없으면 물건이 안 줄어요
    const left = async () => Math.round(((await state(P.one)).mut!.until - Date.now()) / H);
    await good("co2", "w_item_use", R.open, P.two, "g-slow", P.one, key());
    expect(await left()).toBe(54);
    await good("co2", "w_item_use", R.open, P.two, "g-slow", P.one, key());
    expect([await left(), await count(P.two, "it-slow")]).toEqual([72, 3]);
    // 풀기
    await setBars(P.one, 60, 100, 40);
    await good("co2", "w_item_use", R.open, P.two, "g-cure", P.one, key());
    const after = await state(P.one);
    expect([await body(P.one), after.mut, after.hp, after.pol, after.men, (await play()).face.mut]).toEqual(["ok", null, 60, 5, 40, undefined]);
    expect((await texts("guest")).at(-1)).toContain(`${NAME} 해제`);
    // 다시 오염되면 다시 변이해요 · 도달 문구는 또 안 나와요
    await mutate();
    expect([await body(P.one), (await texts("guest")).filter((t) => t.startsWith("[오염도 50]")).length]).toEqual(["mutated", 1]);
  });
  it("유예가 다 지나면 그 방을 볼 때 사망 · 쉬는 세계에서는 유예도 멈춤", async () => {
    await mutate();
    await pass(23 * H);
    await tick();
    expect(await body(P.one)).toBe("mutated");
    await good("member1", "w_status", W.guest, "live", "rest", key());
    await sql`update app.w_world_state set rest_at = now() - interval '10 hours' where world_id = ${W.guest}`;
    await pass(10 * H);
    await sql.begin((tx) => tickWorld(tx as unknown as Tx, W.guest, new Date()));
    expect(await body(P.one)).toBe("mutated");
    await good("member1", "w_status", W.guest, "rest", "live", key());
    await tick();
    expect(await body(P.one), "쉰 열 시간은 안 흘러요").toBe("mutated");
    expect(Math.round((Date.parse((await play()).face.mut!.until) - Date.now()) / H)).toBe(1);
    await pass(H + 1000);
    expect((await good<EntryView>("co2", "w_entries", R.open)).late).toBe(true);
    await tick();
    expect([await body(P.one), (await state(P.one)).mut]).toEqual(["dead", null]);
    expect((await texts("guest")).slice(-2)).toEqual(["[변이] 하나 — 유예 종료.", "[사망] 하나 — 이 방의 글은 계속 열람 가능."]);
  });
  it("체력의 끝이 변이면: 0이 되어도 체력 1로 변이 · 그 뒤 다시 0이면 사망 · 부활하면 끝에 닿은 오염도는 시작값", async () => {
    await setRules({ bars: { ...BARS, hp: { ...BARS.hp, end: "mut", mut: "반쪽", grace: 5 } }, revive: "gm", reviveV: 40 });
    await change([FX("hp", -200)]);
    expect([await body(P.one), (await state(P.one)).hp, (await state(P.one)).mut!.bar]).toEqual(["mutated", 1, "hp"]);
    await change([FX("pol", 100)]);
    expect((await state(P.one)).mut!.bar, "이미 변이한 사람은 또 변이하지 않아요").toBe("hp");
    await change([FX("hp", -5)]);
    expect([await body(P.one), (await state(P.one)).mut]).toEqual(["dead", null]);
    await good("member1", "w_revive", R.open, P.one, "gm", key());
    const s = await state(P.one);
    expect([await body(P.one), s.hp, s.pol, s.mut]).toEqual(["ok", 40, 5, null]);
    await tick();
    expect(await body(P.one)).toBe("ok");
  });
  it("끝이 사망이면 그 자리에서 · GM이 설정을 바꾼 순간 이미 끝에 있던 사람은 그대로 · 이 칸이 없던 세계는 체력만 사망", async () => {
    await setRules({ bars: { ...BARS, pol: { ...BARS.pol, end: "none" } } });
    await change([FX("pol", 100)]);
    expect(await body(P.one)).toBe("ok");
    await setRules({ bars: { ...BARS, pol: { ...BARS.pol, end: "death" } } });
    await tick();
    await change([FX("hp", -1)]);
    expect(await body(P.one), "바꾼 순간에는 안 쓰러져요").toBe("ok");
    await change([FX("pol", -30)]);
    await change([FX("pol", 30)]);
    expect(await body(P.one), "새로 닿으면 사망").toBe("dead");
    // 끝 칸이 없던 세계
    const plain = Object.fromEntries(Object.entries(BARS).map(([k, b]) => [k, { on: b.on, n: b.n, start: b.start }]));
    await setRules({ bars: plain });
    await change([FX("pol", 100)], "co2", P.two);
    expect(await body(P.two)).toBe("ok");
    await change([FX("hp", -100)], "co2", P.two);
    expect(await body(P.two)).toBe("dead");
  });
  it("세계 설정: 변이 이름 없음 · 체력 '아무 일 없음' · 없는 스탯 · 고르는 효과 · 일곱 줄 = 거절 · GM이 저장하면 그대로 돌아와요", async () => {
    const now = (await good<WorldDetail>("member1", "w_get", W.guest)).gm_side!.rules.bars;
    const save = (pol: object, hp: object = {}) => call("member1", "w_save", W.guest, { bars: { from: now, to: { ...now, hp: { ...now.hp, ...hp }, pol: { ...now.pol, ...pol } } } }, key());
    const stat = FX("stat", -1, { pick: "s1", dur: "always" });
    for (const [pol, hp, why] of [
      [{ mut: "" }, {}, "변이 이름 없음"], [{}, { end: "none" }, "체력 — 아무 일 없음"], [{ grace: 0 }, {}, "유예 0"], [{ grace: 100 }, {}, "유예 100"], [{ end: "boom" }, {}, "모르는 끝"], [{ mutE: [{ ...stat, pick: "no" }] }, {}, "없는 스탯"],
      [{ mutE: [FX("hp", -1)] }, {}, "한 번 바뀌는 효과"], [{ mutE: [{ ...stat, tg: "room" }] }, {}, "남에게"], [{ mutE: Array.from({ length: 7 }, () => stat) }, {}, "일곱 줄"], [{ mutE: [FX("mut_cure", null, { dur: "always" })] }, {}, "변이 풀기"],
    ] as const)
      await no(() => save(pol, hp), NO, why);
    expect((await save({ mut: "새 이름", grace: 3, mutE: [stat] })).ok).toBe(true);
    const g = (await good<WorldDetail>("member1", "w_get", W.guest)).gm_side!.rules.bars.pol;
    expect([g.mut, g.grace, g.mutE.length]).toEqual(["새 이름", 3, 1]);
  });
});

describe("광기 · 수치 도달 문구", () => {
  it("30을 지나 내려갈 때 한 번 · 같은 것이 뽑히면 기간만 새로 · 0에서 또 한 번 · 회복하면 '풀 때까지'가 풀림", async () => {
    dice(2);
    await change([FX("men", -70)]);
    expect([rolled, (await state(P.one)).mads.map((m) => m.mad)]).toEqual([["1d3"], [M.wake]]);
    expect((await texts("guest")).at(-1)).toBe("[광기] 하나 — 불면 CMD-2: 눈이 안 감겨요");
    dice(1);
    await change([FX("men", -10)]);
    expect([rolled, (await state(P.one)).mads.length], "이미 아래에 있으면 안 뽑아요").toEqual([[], 1]);
    dice(3);
    await change([FX("men", -20)]);
    expect([(await state(P.one)).mads.map((m) => [m.mad, m.left]), (await state(P.one)).hp]).toEqual([[[M.wake, null], [M.fear, 2]], 95]);
    expect((await play()).face.mads!.map((m) => m.n)).toEqual(["불면 CMD-2", "공포 CMD-3"]);
    await change([FX("men", 60)]);
    expect((await state(P.one)).mads.map((m) => m.mad)).toEqual([M.fear]);
    expect((await texts("guest")).some((t) => t.includes("불면 CMD-2 해제"))).toBe(true);
    // 턴이 지나 끝나요
    for (let i = 0; i < 3 && (await state(P.one)).mads.length; i++) await change([FX("money", 0)]).catch(() => undefined);
    expect((await state(P.one)).mads).toEqual([]);
    // 두 번을 한꺼번에 지나면 두 번
    dice(1, 1);
    await change([FX("men", -100)]);
    expect([rolled, (await state(P.one)).mads.map((m) => m.mad)]).toEqual([["1d3", "1d3"], [M.echo]]);
  });
  it("실제 2시간이 지나면 저절로 풀림(아무도 안 봐도 다음에 열 때) · 시스템을 끄면 안 뽑고 안 보임 · 다시 켜면 그때부터", async () => {
    dice(1);
    await change([FX("men", -70)]);
    const was = (await play()).face;
    expect([was.mads!.length, was.stats.s1]).toEqual([1, 2]);
    const sys = (await good<WorldDetail>("member1", "w_get", W.guest)).gm_side!.sys;
    await good("member1", "w_save", W.guest, { sys: { from: sys, to: { ...sys, madness: false } } }, key());
    expect([(await play()).face.mads, (await play()).face.stats.s1]).toEqual([undefined, 3]);
    dice(1);
    await change([FX("men", -100)]);
    expect(rolled).toEqual([]);
    await pass(5 * H);
    await good("member1", "w_save", W.guest, { sys: { from: { ...sys, madness: false }, to: sys } }, key());
    await sql.begin((tx) => tickWorld(tx as unknown as Tx, W.guest, new Date()));
    expect((await play()).face.mads!.length, "꺼 둔 시간은 안 흘러요").toBe(1);
    await pass(2 * H + 1000);
    await sql.begin((tx) => tickWorld(tx as unknown as Tx, W.guest, new Date()));
    expect([(await state(P.one)).mads, (await play()).face.mads]).toEqual([[], undefined]);
  });
  it("도달 문구: 캐릭터마다 처음 한 번 · 이어지는 효과는 넘어 있는 동안 · 광기 시스템과 상관없음", async () => {
    await setSys({ madness: false });
    await change([FX("pol", 60)]);
    expect([(await texts("guest")).at(-1), (await play()).face.stats.s1]).toEqual(["[오염도 50] 하나 — 핏줄이 검게 비쳐요", 2]);
    await change([FX("pol", -40)]);
    expect((await play()).face.stats.s1).toBe(3);
    await change([FX("pol", 40)]);
    expect([(await texts("guest")).filter((t) => t.startsWith("[오염도 50]")).length, (await play()).face.stats.s1]).toEqual([1, 2]);
    await change([FX("pol", 60), FX("hp", -75)], "co2", P.two);
    const t = await texts("guest");
    expect([t.filter((x) => x.startsWith("[오염도 50]")).length, t.filter((x) => x === "[체력 30] 두울 — 옆구리가 결려요").length]).toEqual([2, 1]);
  });
});

describe("변이 전투", () => {
  it("신청 → 거절한 사람만 빼고 시작 → 서로 때리고 → 쓰러지면 실제 사망 · 처치와 드롭 없음", async () => {
    await mutate();
    await sql`update app.w_characters set body = 'ok' where id = ${P.dead}`;
    await setBars(P.dead, 100, 0, 100);
    await good("co", "w_mut_fight", R.open, P.one, null, [P.two, P.dead], key());
    expect((await good<EntryView>("co2", "w_entries", R.open)).battle ?? null).toBeNull();
    await yes("world_only", P.dead, false);
    await yes("co2", P.two);
    expect((await asks("guest")).at(-1)).toMatchObject({ st: "done", party: [{ st: "yes" }, { st: "no" }] });
    const c = (await fights("guest")).at(-1)!;
    expect([c.foes.map((f) => [f.n, f.ch, f.mut, f.hp]), c.party.map((p) => p.id), c.prev[0]!.t]).toEqual([[["하나", P.one, NAME, 100]], [P.two], `[변이 전투] 하나 (${NAME}) — 두울`]);
    // 행동 줄 — 변이한 쪽에는 상대편 캐릭터가 적으로 · 서로의 고른 행동은 안 보여요
    const mine = (await good<EntryView>("co", "w_entries", R.open)).battle!.mine[0]!;
    expect([mine.id, mine.side!.foes.map((f) => f.id)]).toEqual([P.one, [P.two]]);
    await act("co", P.one, HIT(P.two));
    expect(JSON.stringify(await good<EntryView>("co2", "w_entries", R.open))).not.toContain(`"foe":"${P.two}"`);
    await act("co2", P.two, HIT("f1"));
    const [a, b] = [(await state(P.one)).hp, (await state(P.two)).hp];
    expect(a < 100 && b < 100, `${a} · ${b}`).toBe(true);
    expect((await fights()).at(-1)!.foes[0]!.hp).toBe(a);
    await sql`update app.w_char_state set hp = 1 where character_id = ${P.one}`;
    await tick(); // 밖에서 바뀐 체력을 카드에 먼저
    await act("co", P.one, HIT(P.two));
    await act("co2", P.two, HIT("f1"));
    expect([(await fights()).at(-1)!.end, await body(P.one), await run(), (await state(P.two)).hp > 0]).toEqual(["win", "dead", undefined, true]);
    expect((await texts("guest")).filter((t) => t.startsWith("[사망] 하나")).length).toBe(1);
  });
  it("전투 중에 변이를 풀면 적이 아니게 되어 끝 · 다른 상태는 그대로 · 약은 한 개만", async () => {
    await mutate();
    await good("member1", "w_mut_fight", R.open, null, P.one, [P.two], key()); // GM은 수락 없이 바로
    expect([(await asks()).length, (await run())!.data.wait.t]).toEqual([0, "battle"]);
    await no(async () => takeItem("co2", P.two, "g-cure", P.one), NO, "전투 중에는 가방에서 못 써요");
    await act("co", P.one, HIT(P.two));
    expect((await good<EntryView>("co2", "w_entries", R.open)).battle!.muts).toEqual([{ id: P.one, n: "하나" }]);
    await act("co2", P.two, { t: "item", row: "g-cure", to: P.one });
    const c = (await fights()).at(-1)!;
    expect([c.end, c.foes[0]!.off, await body(P.one), (await state(P.one)).pol, await count(P.two, "it-cure"), await run()]).toEqual(["win", true, "ok", 5, 4, undefined]);
    expect(JSON.stringify([c.prev, c.res])).toContain("변이 해제, 전투에서 빠짐");
  });
  it("모두 거절 · 신청 취소 · 시간이 지나 대답 없음 = 전투 없이 끝 · 알림은 신청받은 사람에게만", async () => {
    await mutate();
    await sql`delete from app.notifications`;
    await good("co", "w_mut_fight", R.open, P.one, null, [P.two], key());
    expect((await sql`select to_id from app.notifications where kind = 'w_battle'`).map((n) => n.to_id)).toEqual([PERSON_ID.co2]);
    await yes("co2", P.two, false);
    await good("co", "w_mut_fight", R.open, P.one, null, [P.two], key());
    await good("co", "w_answer", R.open, (await run())!.data.wait.block, { t: "drop" }, P.one, key());
    await good("co", "w_mut_fight", R.open, P.one, null, [P.two], key());
    await sql`update app.w_runs set deadline = now() - interval '1 second', data = jsonb_set(data, '{wait,ends}', to_jsonb((extract(epoch from now()) * 1000 - 1000)::bigint))`;
    await tick();
    expect([(await asks()).map((c) => c.st), await run(), await fights()]).toEqual([["none", "cancel", "none"], undefined, []]);
    expect([await body(P.one), await body(P.two)]).toEqual(["mutated", "ok"]);
  });
});

describe("DB 변경 0047 · 백업", () => {
  it("여러 번 돌려도 같음 · 틀린 모양은 DB가 막음 · 백업의 기다리던 신청 카드는 중단으로", async () => {
    const file = readFileSync(join(MIGRATIONS, "0047_w_body.sql"), "utf8");
    await mutate();
    const was = await state(P.one);
    await sql.unsafe(file);
    await sql.unsafe(file);
    expect(await state(P.one)).toEqual(was);
    for (const q of ["mut = '[]'", "mads = '{}'", "met = '{}'", "bars_at = '3'"]) await expect(sql.unsafe(`update app.w_char_state set ${q}`), q).rejects.toThrow();
    const card = (st: string) => voidWaiting({ kind: "mutask", card: { v: 1, t: "mutask", run: "r", block: "b", st, me: { id: "a", n: "하나" }, mut: NAME, ends: st === "wait" ? "2026-01-01" : null, party: [] }, deleted_at: null }).card as { st: string; ends: unknown };
    expect([card("wait"), card("done")]).toMatchObject([{ st: "void", ends: null }, { st: "done" }]);
  });
  it("변이 · 증상 · 닿은 수치가 들어가고 되돌아와요 — 유예는 처음 길이부터 · 틀린 줄과 모르는 번호는 버려요", async () => {
    dice(1);
    await change([FX("men", -70), FX("pol", 100)]);
    const cut = await sql.begin("isolation level repeatable read read only", (tx) => takeSnapshot(tx)) as unknown as { data: Record<string, Record<string, unknown>[]> };
    const cols = await tableCols(sql);
    const back = async (edit: (row: State & { character_id: string }) => void, look: (tx: TransactionSql) => Promise<void>) => {
      const data = JSON.parse(JSON.stringify(cut.data)) as typeof cut.data;
      edit(data.w_char_state!.find((x) => x.character_id === P.one) as never);
      const picked = pickBackup(data, cols, true)!;
      await rolledBack(sql, async (tx) => {
        await tx`delete from app.w_worlds where id = ${W.guest}`;
        await applyBackup({ tx, store: () => memoryStore(), afterCommit: () => {} }, picked, { mode: "merge", same: true, viewer: { ...GUEST, id: PERSON_ID.owner, role: "owner" as const }, uploads: new Map(), now: new Date(), cols });
        await look(tx);
      });
    };
    const one = async (tx: TransactionSql) => (await tx`select s.*, c.body from app.w_characters c left join app.w_char_state s on s.character_id = c.id where c.id = ${P.one}`)[0] as unknown as State & { body: string; character_id: string | null };
    await back((r) => { r.mut!.until -= 1000 * H; r.mut!.from -= 1000 * H; r.mads[0]!.until! -= 1000 * H; (r.mads[0] as unknown as { from: number }).from -= 1000 * H; }, async (tx) => {
      const r = await one(tx);
      expect([r.body, r.mut!.bar, Math.round((r.mut!.until - Date.now()) / H), r.mads.map((m) => [m.mad, Math.round((m.until! - Date.now()) / H)]), r.met]).toEqual(["mutated", "pol", 24, [[M.echo, 2]], [T.pol]]);
    });
    // 모르는 번호 · 남의 종류의 번호만 빠져요
    await back((r) => { r.mads.push({ mad: "no-such", left: null, until: null, from: 1, at: 9 } as never, { mad: I.band, left: null, until: null, from: 1, at: 10 } as never); r.met.push("no-such", M.echo); }, async (tx) => {
      const r = await one(tx);
      expect([r.mads.map((m) => m.mad), r.met]).toEqual([[M.echo], [T.pol]]);
    });
    // 모양이 틀린 줄은 통째로 버려요(캐릭터는 남고 상태만 처음으로)
    for (const bad of [{ mut: { bar: "x", from: 1, until: 2 } }, { mut: "a" }, { mads: [{ mad: 3 }] }, { mads: "x" }, { met: [{}] }, { bars_at: { hp: "x" } }])
      await back((r) => void Object.assign(r, bad), async (tx) => expect((await one(tx)).character_id, JSON.stringify(bad)).toBeNull());
  });
});

describe("연습실", () => {
  it("광기 넷 · 문구 셋 · 약 둘 · 진입 다섯이 놓이고 다시 열어도 하나씩 · 한 시간 보내기는 유예도 · 처음 상태로는 변이도 풀림", async () => {
    process.env.WORLD_LAB = "1";
    await sql`delete from app.w_list_items where world_id = ${W.guest} and kind in ('madness', 'threshold')`;
    await setRules({ bars: { hp: { on: true, n: "체력", start: 100 }, pol: { on: false, n: "오염도", start: 0 }, men: { on: false, n: "정신력", start: 100 } }, lists: undefined });
    await setSys({ madness: false });
    for (let i = 0; i < 2; i++) await good("member1", "w_lab", R.open, "blocks", null, key());
    const n = async (kind: string) => (await sql`select count(*)::int as n from app.w_list_items where world_id = ${W.guest} and kind = ${kind}`)[0]!.n as number;
    expect([await n("madness"), await n("threshold"), (await sql`select count(*)::int as n from app.w_list_items where data ->> 'lab_key' in ('serum', 'calm')`)[0]!.n]).toEqual([4, 3, 2]);
    const r = await rules();
    const bars = r.bars as typeof BARS;
    expect([bars.pol.on, bars.pol.end, bars.men.on, (r.sys as Record<string, boolean>).madness, (r.lists as { madness: unknown }).madness]).toEqual([true, "mut", true, true, { when: "both", n: 30 }]);
    const press = async (name: string) => good("co", "w_press", R.open, (await sql`select id from app.w_entries where name like ${`${name}%`}`)[0]!.id, P.one, 1, key());
    await press("변이 · 오염도 100");
    await press("광기 · 정신력 40");
    await press("광기 · 정신력 40");
    expect([await body(P.one), (await state(P.one)).mads.length]).toEqual(["mutated", 1]);
    await good("member1", "w_lab", R.open, "hour", P.one, key());
    expect(Math.round(((await state(P.one)).mut!.until - Date.now()) / H)).toBe(23);
    await good("member1", "w_lab", R.open, "reset", P.one, key());
    const s = await state(P.one);
    expect([await body(P.one), s.mut, s.mads, s.met, s.pol, s.men]).toEqual(["ok", null, [], [], 0, 100]);
    // 광기 고르기 — 고른 것만 · 한 번 눌러 하나씩 · 한 시간 보내기로 줄고 사라짐 · any면 다시 넷
    const ids = Object.fromEntries((await sql`select id, data ->> 'lab_key' as k from app.w_list_items where world_id = ${W.guest} and kind = 'madness'`).map((x) => [x.k as string, x.id as string]));
    for (const k of ["fear", "wake", "haze", "echo"]) {
      expect((await good<{ n: number }>("member1", "w_lab", R.open, "mad", k, key())).n).toBeGreaterThan(0);
      expect([(await state(P.one)).mads, (await state(P.one)).men], k).toEqual([[], 60]);
      const lines = (await texts("guest")).filter((t) => t.startsWith("[광기]")).length;
      await press("광기 · 정신력 40");
      expect([(await state(P.one)).mads.map((m) => m.mad), (await texts("guest")).filter((t) => t.startsWith("[광기]")).length - lines], k).toEqual([[ids[k]], 1]);
    }
    const hours = async () => (await state(P.one)).mads.map((m) => Math.round((m.until! - Date.now()) / H));
    expect(await hours()).toEqual([2]);
    await good("member1", "w_lab", R.open, "hour", P.one, key());
    expect(await hours()).toEqual([1]);
    await good("member1", "w_lab", R.open, "hour", P.one, key());
    expect((await play()).face.mads ?? []).toEqual([]);
    await good("member1", "w_lab", R.open, "mad", "any", key());
    expect((await sql`select count(*)::int as n from app.w_list_items where world_id = ${W.guest} and kind = 'madness' and hidden`)[0]!.n).toBe(0);
    for (const bad of ["no-such", null, P.one]) expect((await call("member1", "w_lab", R.open, "mad", bad, key())).ok, String(bad)).toBe(false);
    for (const who of ["co", "guest"]) expect((await call(who as never, "w_lab", R.open, "mad", "echo", key())).ok, who).toBe(false);
    await sql`delete from app.w_list_items where world_id = ${W.guest} and kind = 'madness'`;
    expect((await good<{ n: number }>("member1", "w_lab", R.open, "mad", "echo", key())).n, "연습실을 열기 전").toBe(0);
    delete process.env.WORLD_LAB;
  });
});
