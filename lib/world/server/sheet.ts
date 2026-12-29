import "server-only";
import { randomInt } from "node:crypto";
import type { Tx } from "@/lib/server/db";
import { newId } from "@/lib/server/ids";
import { statsOf, traitsOf } from "../char";
import { begin } from "../engine/bag";
import { bars0, tidy } from "../engine/sheet";
import { realDay, refillActs, refillKey } from "../engine/acts";
import { ACTS } from "../engine/effects";
import type { BagRow, ClaimRow, FxRow, ItemDef, JobRow, Kit, PlotRow, QRow, Sheet } from "../engine/types";
import { methodOf, readItem, readLists, type Lists } from "../items";
import type { CharBody } from "../keys";
import { readRules, type CharRules } from "../rules";
import { readDayRules, tzFit, type DayRules } from "../day";
import { readRoll, readSys, type RollRules, type SysRules } from "../rollRules";
import { stayRows } from "../engine/placeFx";
import { facRows } from "../engine/base";
import { baseKit } from "./base";
import { liveFresh, syncPets } from "../engine/lively";
import { readPet } from "../pets";
import { combatSetOf, healSetOf } from "../battleSet";
import { pairSetOf } from "../pairs";
import { sparSetOf } from "../spars";
import { BAG } from "../limits";
import { GUN_EQ } from "../bag";
import { enemiesOf, saveBody } from "./battle";
import { ailDefs, ailKit, ailRow, saveAils, seenOf } from "./ails";
import { bodyCols, bodyMoved, mindKit } from "./body";
import { chkIn, madsIn, metIn, mutOf } from "../mindRows";
import { clockOf, gaugeUses, gaugesOf, petLines, savePet, type PetLine } from "./lively";
import { placesById } from "./places";
import { readMpc } from "../mpcs";
import { readQuest, readTrain } from "../quests";
import { craftSetOf, farmItems, farmSetOf, readFarm, readRecipe, recipeItems, type FarmDef, type RecipeDef } from "../crafts";
import { clampFavor } from "../engine/mpc";
import type { Raw } from "./common";
import { dropRefs } from "../enemies";
import { bondPair, bondSetOf, readStage, sortStages } from "../bonds";
import { readCoop, readSkill, type SkillDef } from "../skills";
import { exploreRefs, readExplore } from "../explores";
import { gachaRefs, readGacha } from "../gacha";
import { skillRows } from "../engine/skill";
import { voidWaits } from "./asks";
import { voidRuns } from "./board";
import { dropLetters } from "./letters";

/**
 * 캐릭터의 놀이 상태를 DB에서 한 벌로 읽고 · 바뀐 것만 적는 곳(W3-①). 규칙은 lib/world/engine이 알고, 여기는 표만 알아요.
 * 부르기 전에 그 캐릭터 줄을 잠가 둬요(lockInOrder의 chars) — 두 기기에서 같이 눌러도 하나씩.
 */
export type WorldKit = { world: string; rules: CharRules; lists: Lists; kit: Kit; /** 일차 · 시간대 규칙 · 켠 시스템(W5-③-가 — 행동 횟수를 셀 시스템) */ dayRules: DayRules; sys: SysRules; /** 판정 · 주사위(제작창의 "판정" 줄 — W7-①) */ roll: RollRules };

/**
 * 시험만: 서버의 주사위를 바꿔 끼워요(n개의 m면 합) — 무작위 조합 시험이 같은 씨앗의 주사위로 메모리 판과 진짜 문의 답을 견줘요(28 문서 8-3 ④ · tests/db/world-fuzz.test.ts).
 * null이면 원래대로(node:crypto의 randomInt). 요청에서는 닿을 길이 없어요(다른 `_set…ForTests`와 같은 방식)
 */
let testRoll: ((n: number, m: number) => number) | null = null;
export function _setRollForTests(roll: ((n: number, m: number) => number) | null): void {
  testRoll = roll;
}

const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));
const ms = (v: unknown): number | null => (v instanceof Date ? v.getTime() : v ? new Date(String(v)).getTime() : null);

/** 세계 설정 + 쓸 아이템들. need = 아이템 번호를 더 읽을 캐릭터들(가방에 든 것) · extra = 더 읽을 아이템 · 퀘스트 · 교육 번호(블록이 주고 빼는 것 — W4-② · 창이 보여 주는 것 — W6-②) */
export async function worldKit(tx: Tx, world: string, now: Date, need: readonly string[], extra: readonly string[] = []): Promise<WorldKit> {
  const [pRows, wsRows, mpcRows, qRows] = await Promise.all([
    tx`select rules from app.w_world_private where world_id = ${world}`,
    tx`select w.status, s.day, s.day_n, s.rest_at, s.rest_ms, s.live_from from app.w_worlds w left join app.w_world_state s on s.world_id = w.id where w.id = ${world}`,
    // MPC(W6-①) — 숨기지 않은 줄 전부(호감도 효과 · 조건 · 진입 잇기 · [상점 열기]가 번호로 찾아요)
    tx`select id, name, data from app.w_list_items where world_id = ${world} and kind = 'mpc' and not hidden order by ord, name, id`,
    // 퀘스트 · 교육(W6-②) · 레시피 · 키울 것(W7-①) — 받은 것(진행 중 · 끝낸 것 · 초대) · 심은 것과 부르는 쪽이 고른 것만. 숨긴 퀘스트 · 키울 것도 읽어요(이미 받은 · 심은 사람은 끝까지). 생존 게이지는 전부 · 펫은 함께하는 것 · 맡아 둔 것 · 버프를 주는 것(W7-④)
    tx`
      select id, name, kind, data, hidden, owner_char from app.w_list_items
       where world_id = ${world} and kind in ('quest', 'training', 'recipe', 'farm', 'pet', 'gauge', 'bond_stage', 'coop_skill', 'skill', 'gacha', 'explore', 'enemy', 'ailment', 'madness', 'threshold')
         and ((kind in ('gauge', 'bond_stage', 'coop_skill') and not hidden) or kind in ('ailment', 'madness', 'threshold') or (kind = 'skill' and owner_char = any(${[...need]})) or id = any(${[...extra]}) or id in (select quest_id from app.w_quests where character_id = any(${[...need]}))
              or id in (select farm_id from app.w_farm_slots where character_id = any(${[...need]}))
              or id in (select pet_id from app.w_pets where character_id = any(${[...need]}) or buff_to = any(${[...need]})) or id in (select item_id from app.w_claims where pet and character_id = any(${[...need]})))
       order by ord, name, id`,
  ]);
  const [p] = pRows as unknown as Raw[];
  const raw = (p?.rules ?? {}) as Raw;
  const rules = readRules(raw);
  const lists = readLists(raw.lists);
  // 행동 횟수를 채우는 열쇠(W5-③-가 · D11-W5-3 4장) — 실제 하루(채우는 시각) 또는 세계 일차 · GM만 채우면 없음
  const [ws] = wsRows as unknown as Raw[];
  const actAt = ACTS.some((k) => rules.acts[k] > 0) ? refillKey(rules, now.getTime(), Number(ws?.day ?? 1)) : null;
  const lq = qRows as unknown as Raw[];
  // 상태이상(W8-①-나 — 숨긴 것까지 전부: 이미 걸린 사람은 끝까지) · 효과를 검사할 때 세계가 아는 것
  const ails = ailDefs(lq.filter((r) => r.kind === "ailment"));
  const seen = seenOf(raw, rules, ails);
  const quests = new Map(lq.filter((r) => r.kind === "quest").map((r) => [r.id as string, readQuest(r.id as string, r.name as string, r.data, r.hidden === true)]));
  const trains = new Map(lq.filter((r) => r.kind === "training" && r.hidden !== true).map((r) => [r.id as string, readTrain(r.id as string, r.name as string, r.data)]));
  const recipes = new Map(lq.filter((r) => r.kind === "recipe").map((r) => [r.id as string, readRecipe(r.id as string, r.name as string, r.data, r.hidden === true)]));
  const farms = new Map(lq.filter((r) => r.kind === "farm").map((r) => [r.id as string, readFarm(r.id as string, r.name as string, r.data, r.hidden === true)]));
  const pets = new Map(lq.filter((r) => r.kind === "pet").map((r) => [r.id as string, readPet(r.id as string, r.name as string, r.data, r.hidden === true)]));
  // 유대 단계 · 협동 스킬 · 캐릭터의 스킬(여럿) · 뽑기 표(W7-⑤)
  const stages = sortStages(lq.filter((r) => r.kind === "bond_stage").map((r) => readStage(r.id as string, r.name as string, r.data)));
  const coops = lq.filter((r) => r.kind === "coop_skill").map((r) => readCoop(r.id as string, r.name as string, r.data)).filter((c) => c.n).sort((a, b) => a.bond - b.bond);
  const skills = new Map<string, SkillDef[]>();
  for (const r of lq.filter((x) => x.kind === "skill" && x.hidden !== true)) skills.set(r.owner_char as string, [...(skills.get(r.owner_char as string) ?? []), readSkill(r.id as string, r.name as string, r.data, r.owner_char as string)]);
  const gachas = new Map(lq.filter((r) => r.kind === "gacha").map((r) => [r.id as string, readGacha(r.id as string, r.name as string, r.data, r.hidden === true)]));
  // 탐색 표(W9-②-나 — 블록이 부르는 것만)
  const explores = new Map(lq.filter((r) => r.kind === "explore").map((r) => [r.id as string, readExplore(r.id as string, r.name as string, r.data, r.hidden === true)]));
  // 적(W8-① — 블록이 부르는 것만)
  const foes = enemiesOf(lq.filter((r) => r.kind === "enemy"));
  const drawn = [...[...gachas.values()].map(gachaRefs), ...[...explores.values()].map(exploreRefs)];
  // 적의 드롭(W8-②-가) — 나올 수 있는 아이템과 분류
  const drops = dropRefs(foes.values());
  const cats = [...new Set([...drawn.flatMap((g) => g.cats), ...drops.cats])];
  // 총 · 탄환(W8-①) — 맞는 탄환의 이름 · 총기 칸이 나타날지(총이 하나라도 있나)를 알려고 그 분류는 모두 읽어요
  const arms = lists.cats.filter((c) => c.m === "gun" || c.m === "ammo").map((c) => c.id);
  // 퀘스트가 건네받고 주는 물건 · 교육의 값 · 레시피와 키울 것이 주고받는 물건도 같이 읽어요
  const qItems = [...drops.items, ...drawn.flatMap((g) => g.items), ...[...[...skills.values()].flat(), ...coops].flatMap((k) => (k.cost === "item" && k.costI ? [k.costI] : [])), ...[...recipes.values()].flatMap(recipeItems), ...[...farms.values()].flatMap(farmItems), ...[...quests.values()].flatMap((q) => [...q.goals.filter((g) => g.k === "give").map((g) => g.x), ...q.rewI.map((r) => r.i)]), ...[...trains.values()].flatMap((t) => (t.item ? [t.item] : []))];
  const sys = readSys(raw.sys);
  // 거점(W7-② — 시설 · 레벨 · 베이스캠프)도 같이(거점을 끈 세계는 안 물어요)
  const [itemRows, base] = await Promise.all([
    tx`
    select id, name, data, hidden from app.w_list_items
     where world_id = ${world} and kind = 'item'
       and (${cats.length ? tx`(not hidden and data ->> 'cat' = any(${cats})) or ` : tx``}${arms.length ? tx`data ->> 'cat' = any(${arms}) or ` : tx``}id = any(${[...rules.items.map((x) => x.item), ...extra, ...qItems]}) or id in (select item_id from app.w_inventory where character_id = any(${[...need]}))
            or id in (select item_id from app.w_claims where character_id = any(${[...need]})) or id in (select item_id from app.w_crafting where character_id = any(${[...need]})))
     order by ord, name, id`,
    baseKit(tx, world, sys.base, sys.storage),
  ]);
  const rows = itemRows as unknown as Raw[];
  const items = new Map(rows.map((r): [string, ItemDef] => [r.id as string, readItem(r.id as string, r.name as string, r.data, lists, seen, rules.eq)]));
  const guns = [...items.values()].filter((i) => i.gun);
  if (guns.length) rules.eq = [...rules.eq, GUN_EQ];
  // 가방의 책 · 퀘스트 보상이 가르치는 레시피(효과 "레시피 배우기" — W7-①) · 알 · 보상이 주는 펫(효과 "펫 얻기" — W7-④). 가리키는 것이 있을 때만 한 번 더 물어요
  const books = [...new Set([...items.values(), ...[...quests.values()].map((q) => ({ eff: q.rewE, effG: null }))].flatMap((x) => [...x.eff, ...(x.effG ?? []).flat()].flatMap((e) => ((e.k === "learn_recipe" && e.pick && !recipes.has(e.pick)) || (e.k === "pet_get" && e.pick && !pets.has(e.pick)) ? [e.pick] : []))))];
  if (books.length)
    for (const r of (await tx`select id, name, kind, data, hidden from app.w_list_items where world_id = ${world} and kind in ('recipe', 'pet') and id = any(${books})`) as unknown as Raw[])
      if (r.kind === "pet") pets.set(r.id as string, readPet(r.id as string, r.name as string, r.data, r.hidden === true));
      else recipes.set(r.id as string, readRecipe(r.id as string, r.name as string, r.data, r.hidden === true));
  const hides = new Set(rows.filter((r) => r.hidden === true).map((r) => r.id as string));
  const ofCat = new Map(cats.map((c) => [c, [...items.values()].filter((i) => i.cat === c && !hides.has(i.id))]));
  const mpcs = (mpcRows as unknown as Raw[]).map((r) => readMpc(r.id as string, r.name as string, r.data));
  const mpcBy = new Map(mpcs.map((m) => [m.id, m]));
  return {
    world, rules, lists, dayRules: readDayRules(raw), sys, roll: readRoll(raw),
    kit: {
      rules, item: (id) => items.get(id), method: (cat) => methodOf(lists, cat), now: now.getTime(),
      roll: (n, m) => (testRoll ? testRoll(n, m) : Array.from({ length: n }, () => randomInt(1, m + 1)).reduce((a, b) => a + b, 0)), id: newId, battle: false,
      actAt, dayH: rules.refillH,
      mpc: (id) => mpcBy.get(id), mpcs, loveW: lists.loveW,
      quest: (id) => quests.get(id), train: (id) => trains.get(id), board: (id) => lists.boards.find((b) => b.id === id), questOn: sys.quest,
      // 제작을 끈 세계에서는 레시피를 못 배워요(책도 안 사라져요 — 바뀔 것이 없어요)
      recipe: (id): RecipeDef | undefined => (sys.craft ? recipes.get(id) : undefined), farm: (id): FarmDef | undefined => farms.get(id), craft: craftSetOf(raw), plots: farmSetOf(raw), base,
      live: { gauges: sys.gauge ? gaugeUses(lq.filter((r) => r.kind === "gauge"), seen) : [], petOn: sys.pet, pet: (id) => pets.get(id), ...clockOf(ws, now), mates: new Map(), far: [], petFx: new Map() },
      // 스킬은 "유대 · 스킬" 시스템과 세계 설정의 "스킬"을 둘 다 켠 세계에서만(W7-⑤)
      bond: { on: sys.bond, set: bondSetOf(raw), stages, coops }, skills: (char) => (sys.bond && rules.skill ? (skills.get(char) ?? []) : []),
      // 페어(W8-③-가) — 맺은 줄은 캐릭터를 실을 때(loadSheets) 채워요
      pair: { on: sys.pair, set: pairSetOf(raw), of: new Map() },
      spar: sparSetOf(raw), // 대련(W8-③-나)
      gacha: (id) => gachas.get(id), explore: (id) => explores.get(id), itemsOf: (cat) => ofCat.get(cat) ?? [], hides: (id) => hides.has(id), rars: lists.rars, catName: (cat) => lists.cats.find((c) => c.id === cat)?.n ?? "",
      ails: ailKit(ails, sys.ailment, seen),
      // 변이 · 광기 · 수치 도달(W8-②-나)
      mind: mindKit(lq, rules, lists.madness, sys.madness, seen),
      enemy: (id) => foes.get(id), guns, catA: (cat) => lists.cats.find((c) => c.id === cat)?.a ?? "",
      fight: { set: combatSetOf(raw), heal: healSetOf(raw), healOn: sys.heal, roll: readRoll(raw) },
      today: rules.refillBase === "day" ? `d:${Number(ws?.day ?? 1)}` : `r:${realDay(now.getTime(), rules.refillH)}`,
    },
  };
}

/** 캐릭터들의 한 벌(시간이 지난 것은 이미 치운 모습) — before = DB에 적힌 그대로(바뀐 것만 적으려고) */
export type Loaded = { w: WorldKit; before: Map<string, Sheet>; now: Map<string, Sheet>; owner: Map<string, string | null>; /** 실을 때 밀린 게이지 · 배고픔을 셈한 캐릭터(W7-④) — 판이 적을 때 DB에 적힌 그대로와 견줘야 그 몫도 적혀요 */ live: Set<string>; /** 줄을 적을 수 있는 잠근 방과 거기 든 캐릭터(가방 문 — W7-④) */ room?: { id: string; chars: readonly string[] } };
export async function loadSheets(tx: Tx, world: string, ids: readonly string[], now: Date, extra: readonly string[] = [], opt: { room?: string } = {}): Promise<Loaded> {
  const list = [...ids];
  // 서로 기다릴 것 없는 물음은 한 번에 보내요(W5-③-나 — 같은 연결에서 줄지어 보내 오가는 횟수를 줄임 · 결과는 그대로)
  const [w, ...rows] = await Promise.all([
    worldKit(tx, world, now, list, extra),
    tx`select id, name, owner_id, body, stats, traits from app.w_characters where world_id = ${world} and state = 'ok' and id = any(${list}) order by id`,
    tx`select character_id, hp, pol, men, money, acts, acts_at, place_at, at_room, gauges, gauge_say, ail_say, mut, mads, met, bars_at from app.w_char_state where character_id = any(${list})`,
    tx`select id, character_id, item_id, grade, n, left_n, until_at, slot, slot_at, ord from app.w_inventory where character_id = any(${list}) order by ord, id`,
    tx`select id, character_id, k, pick, amt, unit, cond, cond_p, cond_v, ctx, from_name, ref_id, ends, left_n, until_at, uses_n, day_n, ord from app.w_effects where character_id = any(${list}) order by ord, id`,
    tx`select id, character_id, item_id, grade, n, src, ord, pet from app.w_claims where character_id = any(${list}) order by ord, id`,
    // 걸어 둔 교환이 잠근 개수(가방 줄마다 — 기다리는 교환만 줄이 있어요)
    tx`select from_char, row_id, sum(n)::int as n from app.w_trades where from_char = any(${list}) group by from_char, row_id`,
    // 대련에 건 것(W8-③-나 — 물건은 교환과 같이 잠긴 개수로 · 돈은 가진 돈에서 빼고 따로)
    tx`select character_id, k, row_id, sum(n)::int as n from app.w_spar_offers where character_id = any(${list}) group by character_id, k, row_id`,
    // 호감도(W6-① — 캐릭터 × MPC)
    tx`select character_id, mpc_id, n from app.w_favor where character_id = any(${list})`,
    // 퀘스트(W6-② — 캐릭터 × 퀘스트 · 받은 초대까지)
    tx`select character_id, quest_id, st, prog, n, day_key, via, inv, got_at, team from app.w_quests where character_id = any(${list})`,
    // 배운 레시피 · 만드는 중 · 심은 칸(W7-①)
    tx`select character_id, recipe_id from app.w_recipes where character_id = any(${list}) order by at, recipe_id`,
    tx`select id, character_id, recipe_id, recipe_name, item_id, grade, grade_name, n, at, ends_at from app.w_crafting where character_id = any(${list}) order by at, id`,
    tx`select id, character_id, place_id, kind, slot, farm_id, from_at, ends_at, fast, care, care_at, got from app.w_farm_slots where character_id = any(${list}) order by kind, slot, id`,
    // 펫(W7-④ — 그 캐릭터들의 것 + 그 캐릭터들에게 버프를 주는 남의 펫)
    petLines(tx, { chars: list }),
    // 유대 · 뽑기 천장(W7-⑤)
    tx`select a, b, n from app.w_bonds where a = any(${list}) or b = any(${list})`,
    // 맺은 페어(W8-③-가 — 회복 "페어만" · 협동 스킬 "페어끼리만")
    tx`select a, b from app.w_pairs where at is not null and (a = any(${list}) or b = any(${list}))`,
    tx`select character_id, table_id, n from app.w_gacha_pity where character_id = any(${list})`,
    // 걸린 상태이상(W8-①-나)
    tx`select character_id, ail_id, n, left_n, until_at, tick_at, auto_at, ord from app.w_char_ails where character_id = any(${list}) order by ord, ail_id`,
  ]);
  const [chars, states, bags, fxs, claims, trades, dares, favors, qs, known, jobs, plots, pets, bonds, pairs, pity, ails] = rows as unknown as [Raw[], Raw[], Raw[], Raw[], Raw[], Raw[], Raw[], Raw[], Raw[], Raw[], Raw[], Raw[], PetLine[], Raw[], Raw[], Raw[], Raw[]];
  for (const p of pairs)
    for (const [x, y] of [[p.a, p.b], [p.b, p.a]] as [string, string][]) w.kit.pair!.of.set(x, new Set([...(w.kit.pair!.of.get(x) ?? []), y]));
  const held = [...trades.map((t) => ({ id: t.from_char as string, row: t.row_id as string, n: Number(t.n) })), ...dares.filter((d) => d.k === "item").map((d) => ({ id: d.character_id as string, row: d.row_id as string, n: Number(d.n) }))];
  const before = new Map<string, Sheet>();
  for (const c of chars) {
    const id = c.id as string;
    const s = states.find((x) => x.character_id === id);
    const money = Number(s?.money ?? 0);
    const dareC = Math.min(money, dares.filter((d) => d.k === "coin" && d.character_id === id).reduce((a, d) => a + Number(d.n), 0));
    const bars = s ? { hp: Number(s.hp), pol: Number(s.pol), men: Number(s.men) } : bars0(w.rules);
    before.set(id, {
      id, name: c.name as string, alive: c.owner_id !== null && (c.body as CharBody) !== "dead", stats: statsOf(c.stats, w.rules), traits: traitsOf(c.traits, w.rules),
      bars, mut: mutOf(s?.mut), mads: madsIn(s?.mads), met: metIn(s?.met), chk: chkIn(s?.bars_at, bars), money: money - dareC, ...(dareC ? { dareC } : {}),
      bag: bags.filter((b) => b.character_id === id).map((b): BagRow => ({
        id: b.id as string, item: b.item_id as string, grade: num(b.grade), n: Number(b.n), left: num(b.left_n), until: ms(b.until_at), slot: (b.slot as string | null) ?? null, at: Number(b.slot_at), ord: Number(b.ord),
      })),
      fx: fxs.filter((f) => f.character_id === id).map((f): FxRow => ({
        id: f.id as string, k: f.k as FxRow["k"], pick: f.pick as string, amt: Number(f.amt), unit: f.unit as "n" | "p", cond: f.cond as FxRow["cond"], condP: (f.cond_p as FxRow["condP"]) ?? null,
        condV: (f.cond_v as number | string | null) ?? null, ctx: f.ctx as FxRow["ctx"], from: f.from_name as string, ref: (f.ref_id as string | null) ?? null, ends: f.ends as FxRow["ends"],
        left: num(f.left_n), until: ms(f.until_at), uses: num(f.uses_n), day: num(f.day_n), ord: Number(f.ord),
      })),
      claims: claims.filter((c) => c.character_id === id).map((c): ClaimRow => ({ id: c.id as string, item: c.item_id as string, grade: num(c.grade), n: Number(c.n), src: c.src as string, ord: Number(c.ord), ...(c.pet === true ? { pet: true as const } : {}) })),
      held: held.filter((h) => h.id === id).reduce<Record<string, number>>((a, h) => ({ ...a, [h.row]: (a[h.row] ?? 0) + h.n }), {}),
      acts: { used: usedOf(s?.acts), at: typeof s?.acts_at === "string" ? s.acts_at : "" },
      pat: patOf(s?.place_at),
      favor: Object.fromEntries(favors.filter((f) => f.character_id === id).map((f) => [f.mpc_id as string, clampFavor(Number(f.n))])),
      quests: Object.fromEntries(qs.filter((q) => q.character_id === id).map((q) => [q.quest_id as string, qrowOf(q)])),
      know: known.filter((k) => k.character_id === id).map((k) => k.recipe_id as string),
      jobs: jobs.filter((j) => j.character_id === id).map((j): JobRow => ({
        id: j.id as string, recipe: (j.recipe_id as string | null) ?? null, rn: j.recipe_name as string, item: j.item_id as string, grade: num(j.grade), gn: j.grade_name as string, n: Number(j.n), at: ms(j.at)!, ends: ms(j.ends_at)!,
      })),
      farm: plots.filter((p) => p.character_id === id).map((p): PlotRow => ({
        id: p.id as string, farm: p.farm_id as string, place: (p.place_id as string | null) ?? "", k: p.kind as PlotRow["k"], at: Number(p.slot), from: ms(p.from_at)!, ends: ms(p.ends_at)!, fast: Number(p.fast), care: Number(p.care),
        careAt: ms(p.care_at), got: Number(p.got),
      })),
      gauges: gaugesOf(s?.gauges), gsay: (s?.gauge_say as string | undefined) ?? "", pet: pets.find((p) => p.char === id)?.row ?? null,
      bonds: Object.fromEntries(bonds.flatMap((x): [string, number][] => (x.a === id ? [[x.b as string, Number(x.n)]] : x.b === id ? [[x.a as string, Number(x.n)]] : []))),
      ails: ails.filter((a) => a.character_id === id).map(ailRow), asay: (s?.ail_say as string | undefined) ?? "",
      pity: Object.fromEntries(pity.filter((x) => x.character_id === id).map((x) => [x.table_id as string, Number(x.n)])),
    });
  }
  const at = now.getTime();
  // 볼 때 채우기(W5-③-가 · R25) — 열쇠가 바뀌었을 때만 한 번. 그사이 몇 번이 지났어도 한 번(가득으로)
  const key = w.kit.actAt ?? null;
  const dayN = w.kit.live?.dayN ?? 0;
  const fresh = (s: Sheet): Sheet => (key ? refillActs(tidy(s, at, dayN), key) : tidy(s, at, dayN));
  const after = new Map([...before].map(([id, s]) => [id, fresh(s)]));
  await placeTime(tx, w, after, opt.room ?? null, new Map(states.map((x) => [x.character_id as string, (x.at_room as string | null) ?? null])));
  // 생존 게이지 · 펫(W7-④) — 버프를 달고, 밀린 만큼(실제 시간 · 넘어간 일차) 셈한 뒤 버프를 다시(성장 · 떠남이 바뀌었을 수 있어서)
  const L = w.kit.live!;
  for (const p of pets) L.mates.set(p.char, p.together);
  Object.assign(L, { far: pets.filter((p) => !before.has(p.char) && p.ok && p.together && p.row.hp > 0).map((p) => ({ owner: p.char, pet: p.row })) });
  // 늘 붙어 있는 스킬(W7-⑤) — 셀 때만 더하는 줄. 값은 원래 점수와 지금 상태로만 셈해서 한 번이면 돼요
  Object.assign(w.kit, { skillFx: new Map([...after].flatMap(([id, s]): [string, FxRow[]][] => { const k = skillRows(w.kit.skills?.(id) ?? [], s, w.kit); return k.length ? [[id, k]] : []; })) });
  syncPets(w.kit, after);
  const live = new Set<string>();
  for (const [id, s] of after) {
    const t = liveFresh(s, w.kit);
    if (t === s) continue;
    after.set(id, t);
    live.add(id);
  }
  if (live.size) syncPets(w.kit, after);
  return { w, before, now: after, live, owner: new Map(chars.map((c) => [c.id as string, (c.owner_id as string | null) ?? null])) };
}

/**
 * 캐릭터마다 지금 있는 방의 시간대 · 장소와 장소 효과 "머무는 동안"을 kit에 달아요(W5-③-가 · D11-W5-3 3장 · 6장).
 * 지금 있는 방을 모르면 room(판을 싣는 방)으로 봐요 — 둘 다 없으면 그 캐릭터는 "모름"(조건 안 맞음 · 머무는 동안 없음)
 */
async function placeTime(tx: Tx, w: WorldKit, sheets: ReadonlyMap<string, Sheet>, room: string | null, at: ReadonlyMap<string, string | null>): Promise<void> {
  const ids = [...sheets.keys()];
  if (!ids.length) return;
  const roomOf = new Map(ids.flatMap((id): [string, string][] => { const r = at.get(id) ?? room; return r ? [[id, r]] : []; }));
  const roomIds = [...new Set(roomOf.values())];
  if (!roomIds.length) return;
  const rooms = new Map(((await tx`select id, place_id, tz from app.w_rooms where id = any(${roomIds}) and world_id = ${w.world}`) as unknown as Raw[]).map((r) => [r.id as string, { place: (r.place_id as string | null) ?? null, tz: Number(r.tz ?? 0) }]));
  const places = await placesById(tx, w.world, [...new Set([...rooms.values()].flatMap((r) => (r.place ? [r.place] : [])))]);
  const where = new Map<string, { tz: number | null; place: string | null }>();
  const stay = new Map<string, FxRow[]>();
  for (const [id, rid] of roomOf) {
    const r = rooms.get(rid);
    if (!r) continue;
    where.set(id, { tz: w.dayRules.tzOn ? tzFit(w.dayRules, r.tz) : null, place: r.place });
  }
  Object.assign(w.kit, { where });
  // 머무는 동안 — 값은 그 캐릭터로 셈해요(조건 · 비율에 그 캐릭터의 지금 있는 방이 들어가서 where를 단 뒤에)
  for (const [id, rid] of roomOf) {
    const p = rooms.get(rid)?.place;
    const s = sheets.get(id);
    if (!p || !s) continue;
    // 시설 효과(W7-② — 그 베이스캠프에 지금 있는 캐릭터에게만 · D11-W7-2 2장 ①)도 같은 길로
    const rows = [...stayRows(places.get(p), s, w.kit), ...facRows(w.kit, p, s)];
    if (rows.length) stay.set(id, rows);
  }
  Object.assign(w.kit, { stay });
}

/** DB의 퀘스트 한 줄 */
function qrowOf(r: Raw): QRow {
  const inv = r.inv && typeof r.inv === "object" ? (r.inv as Record<string, unknown>) : null;
  return {
    st: r.st as QRow["st"], prog: (r.prog as string[] | null) ?? [], n: Number(r.n), day: r.day_key as string, via: r.via === "invite" ? "invite" : "give",
    inv: inv && typeof inv.from === "string" ? { from: inv.from, n: typeof inv.n === "string" ? inv.n : "", ...(typeof inv.team === "string" ? { team: inv.team } : {}) } : null, at: ms(r.got_at) ?? 0, team: (r.team as string | null) ?? "",
  };
}
/** DB의 쓴 수(종류 → 0 이상의 정수 · 모르는 값은 버려요) */
function usedOf(v: unknown): Partial<Record<string, number>> {
  if (!v || typeof v !== "object" || Array.isArray(v)) return {};
  const out: Partial<Record<string, number>> = {};
  for (const [k, n] of Object.entries(v as Record<string, unknown>)) if (/^[a-z]{1,12}$/.test(k) && Number.isInteger(n) && (n as number) > 0) out[k] = Math.min(n as number, 1000);
  return out;
}
/** DB의 "실제 N시간마다" 자리 */
function patOf(v: unknown): Sheet["pat"] {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  if (typeof o.p !== "string" || typeof o.t !== "number" || typeof o.l !== "number" || !Array.isArray(o.c)) return null;
  return { p: o.p, t: o.t, l: o.l, c: o.c.slice(0, 50).map((x) => (Number.isInteger(x) && (x as number) >= 0 ? (x as number) : 0)) };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const at = (v: number | null) => (v === null ? null : new Date(v));

/** 적을 돈 — 대련에 건 만큼도 지갑에 그대로 있어요(W8-③-나) */
const cash = (s: Sheet): number => Math.min(BAG.moneyMax, s.money + (s.dareC ?? 0));
/** 바뀐 것만 적어요. 장비칸은 "한 칸에 하나"가 DB에 잠겨 있어서 지우기 → 벗기기 → 넣기의 차례로 */
export async function saveSheets(tx: Tx, world: string, before: ReadonlyMap<string, Sheet>, after: ReadonlyMap<string, Sheet>, now: Date): Promise<string[]> {
  const moved: string[] = [];
  const pairs = new Map<string, { a: string; b: string; n: number }>();
  for (const [id, s] of [...after].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const was = before.get(id);
    if (was === s) continue;
    moved.push(id);
    if (!was || !same(was.bars, s.bars) || cash(was) !== cash(s) || !same(was.acts ?? null, s.acts ?? null) || !same(was.pat ?? null, s.pat ?? null) || !same(was.gauges ?? {}, s.gauges ?? {}) || (was.gsay ?? "") !== (s.gsay ?? "") || (was.asay ?? "") !== (s.asay ?? "") || bodyMoved(was, s)) {
      const acts = s.acts?.used ?? {};
      const actsAt = s.acts?.at || null;
      const pat = s.pat ?? null;
      const bd = bodyCols(s);
      await tx`
        insert into app.w_char_state (character_id, world_id, hp, pol, men, money, acts, acts_at, place_at, gauges, gauge_say, ail_say, mut, mads, met, bars_at, updated_at)
        values (${id}, ${world}, ${s.bars.hp}, ${s.bars.pol}, ${s.bars.men}, ${cash(s)}, ${tx.json(acts)}, ${actsAt}, ${pat === null ? null : tx.json(pat)}, ${tx.json((s.gauges ?? {}) as never)}, ${s.gsay ?? ""}, ${s.asay ?? ""}, ${bd.mut ? tx.json(bd.mut as never) : null}, ${tx.json(bd.mads as never)}, ${tx.json(bd.met as never)}, ${bd.at ? tx.json(bd.at as never) : null}, ${now}::timestamptz)
        on conflict (character_id) do update set hp = excluded.hp, pol = excluded.pol, men = excluded.men, money = excluded.money,
          acts = excluded.acts, acts_at = excluded.acts_at, place_at = excluded.place_at, gauges = excluded.gauges, gauge_say = excluded.gauge_say, ail_say = excluded.ail_say,
          mut = excluded.mut, mads = excluded.mads, met = excluded.met, bars_at = excluded.bars_at, updated_at = excluded.updated_at`;
    }
    await saveBody(tx, was, s, now);
    if (was && (!same(was.stats, s.stats) || !same(was.traits, s.traits)))
      await tx`update app.w_characters set stats = ${tx.json(s.stats)}, traits = ${tx.json(s.traits)}, updated_at = ${now}::timestamptz where id = ${id}`;

    const oldBag = new Map((was?.bag ?? []).map((b) => [b.id, b]));
    const keep = new Set(s.bag.map((b) => b.id));
    const goneBag = [...oldBag.keys()].filter((x) => !keep.has(x));
    if (goneBag.length) await tx`delete from app.w_inventory where id = any(${goneBag})`;
    const turned = s.bag.filter((b) => oldBag.has(b.id) && !same(oldBag.get(b.id), b));
    for (const b of [...turned].sort((x, y) => Number(x.slot !== null) - Number(y.slot !== null)))
      await tx`update app.w_inventory set n = ${b.n}, left_n = ${b.left}, until_at = ${at(b.until)}, slot = ${b.slot}, slot_at = ${b.at}, ord = ${b.ord} where id = ${b.id}`;
    for (const b of s.bag.filter((x) => !oldBag.has(x.id)))
      await tx`
        insert into app.w_inventory (id, world_id, character_id, item_id, grade, n, left_n, until_at, slot, slot_at, ord)
        values (${b.id}, ${world}, ${id}, ${b.item}, ${b.grade}, ${b.n}, ${b.left}, ${at(b.until)}, ${b.slot}, ${b.at}, ${b.ord})`;

    const oldFx = new Map((was?.fx ?? []).map((f) => [f.id, f]));
    const keepFx = new Set(s.fx.map((f) => f.id));
    const goneFx = [...oldFx.keys()].filter((x) => !keepFx.has(x));
    if (goneFx.length) await tx`delete from app.w_effects where id = any(${goneFx})`;
    for (const f of s.fx) {
      const o = oldFx.get(f.id);
      if (o && o.left === f.left && o.until === f.until && (o.uses ?? null) === (f.uses ?? null)) continue;
      if (o) await tx`update app.w_effects set left_n = ${f.left}, until_at = ${at(f.until)}, uses_n = ${f.uses ?? null} where id = ${f.id}`;
      else
        await tx`
          insert into app.w_effects (id, world_id, character_id, k, pick, amt, unit, cond, cond_p, cond_v, ctx, from_name, ref_id, ends, left_n, until_at, uses_n, day_n, ord, created_at)
          values (${f.id}, ${world}, ${id}, ${f.k}, ${f.pick}, ${f.amt}, ${f.unit}, ${f.cond}, ${f.condP}, ${f.condV === null ? null : tx.json(f.condV)}, ${f.ctx}, ${f.from}, ${f.ref}, ${f.ends},
                  ${f.left}, ${at(f.until)}, ${f.uses ?? null}, ${f.day ?? null}, ${f.ord}, ${now}::timestamptz)`;
    }

    // 호감도(W6-①) — 바뀐 MPC만(0이 돼도 줄은 남겨요 — 처음 값과 같아서 셈은 그대로)
    for (const [mpc, n] of Object.entries(s.favor ?? {})) {
      if ((was?.favor ?? {})[mpc] === n) continue;
      await tx`
        insert into app.w_favor (world_id, character_id, mpc_id, n, updated_at) values (${world}, ${id}, ${mpc}, ${n}, ${now}::timestamptz)
        on conflict (character_id, mpc_id) do update set n = excluded.n, updated_at = excluded.updated_at`;
    }

    // 퀘스트(W6-②) — 바뀐 줄만(줄은 안 지워요 — 끝낸 수 · 마지막으로 끝낸 날을 다시 받을 때 봐요)
    for (const [q, r] of Object.entries(s.quests ?? {})) {
      const o = was?.quests?.[q];
      if (o === r || (o && same(o, r))) continue;
      await tx`
        insert into app.w_quests (world_id, character_id, quest_id, st, prog, n, day_key, via, inv, got_at, team, updated_at)
        values (${world}, ${id}, ${q}, ${r.st}, ${[...r.prog]}, ${r.n}, ${r.day}, ${r.via}, ${r.inv ? tx.json(r.inv as never) : null}, ${r.at ? new Date(r.at) : null}, ${r.team}, ${now}::timestamptz)
        on conflict (character_id, quest_id) do update set st = excluded.st, prog = excluded.prog, n = excluded.n, day_key = excluded.day_key, via = excluded.via, inv = excluded.inv, got_at = excluded.got_at, team = excluded.team, updated_at = excluded.updated_at`;
    }

    // 배운 레시피 · 만드는 중 · 심은 칸(W7-①) — 바뀐 줄만. 만드는 중은 생기거나 빠지기만 해요 · 칸은 다시 자라면 끝난 알림을 새로(noted = false)
    const knew = new Set(was?.know ?? []);
    for (const r of (s.know ?? []).filter((x) => !knew.has(x)))
      await tx`insert into app.w_recipes (world_id, character_id, recipe_id, at) values (${world}, ${id}, ${r}, ${now}::timestamptz) on conflict do nothing`;
    const goneOf = (a: readonly { id: string }[] | undefined, b: readonly { id: string }[] | undefined) => (a ?? []).filter((x) => !(b ?? []).some((y) => y.id === x.id)).map((x) => x.id);
    const goneJobs = goneOf(was?.jobs, s.jobs);
    if (goneJobs.length) await tx`delete from app.w_crafting where id = any(${goneJobs})`;
    for (const j of (s.jobs ?? []).filter((x) => !(was?.jobs ?? []).some((y) => y.id === x.id)))
      await tx`
        insert into app.w_crafting (id, world_id, character_id, recipe_id, recipe_name, item_id, grade, grade_name, n, at, ends_at)
        values (${j.id}, ${world}, ${id}, ${j.recipe}, ${j.rn}, ${j.item}, ${j.grade}, ${j.gn}, ${j.n}, ${new Date(j.at)}, ${new Date(j.ends)})`;
    const gonePlots = goneOf(was?.farm, s.farm);
    if (gonePlots.length) await tx`delete from app.w_farm_slots where id = any(${gonePlots})`;
    for (const p of s.farm ?? []) {
      const o = (was?.farm ?? []).find((x) => x.id === p.id);
      if (o === p || (o && same(o, p))) continue;
      if (o)
        await tx`
          update app.w_farm_slots set from_at = ${new Date(p.from)}, ends_at = ${new Date(p.ends)}, care = ${p.care}, care_at = ${at(p.careAt)}, got = ${p.got}, noted = noted and ${o.ends === p.ends} where id = ${p.id}`;
      else
        await tx`
          insert into app.w_farm_slots (id, world_id, character_id, place_id, kind, slot, farm_id, from_at, ends_at, fast, care, care_at, got)
          values (${p.id}, ${world}, ${id}, ${p.place || null}, ${p.k}, ${p.at}, ${p.farm}, ${new Date(p.from)}, ${new Date(p.ends)}, ${p.fast}, ${p.care}, ${at(p.careAt)}, ${p.got})`;
    }

    // 펫(W7-④)
    if (!same(was?.pet ?? null, s.pet ?? null)) await savePet(tx, world, id, was?.pet ?? null, s.pet ?? null);

    // 걸린 상태이상(W8-①-나)
    if (!same(was?.ails ?? [], s.ails ?? [])) await saveAils(tx, world, id, was?.ails ?? [], s.ails ?? []);

    // 유대(W7-⑤) — 바뀐 쌍만 모아 뒀다가 맨 뒤에 쌍마다 한 번 · 뽑기 천장
    for (const [mate, n] of Object.entries(s.bonds ?? {})) {
      if ((was?.bonds ?? {})[mate] === n) continue;
      const [a, b] = bondPair(id, mate);
      pairs.set(`${a} ${b}`, { a, b, n });
    }
    for (const [t, n] of Object.entries(s.pity ?? {})) {
      if ((was?.pity ?? {})[t] === n) continue;
      await tx`
        insert into app.w_gacha_pity (world_id, character_id, table_id, n, updated_at) values (${world}, ${id}, ${t}, ${n}, ${now}::timestamptz)
        on conflict (character_id, table_id) do update set n = excluded.n, updated_at = excluded.updated_at`;
    }

    // 받을 것(W3-②) — 줄마다 새로 생기거나 · 빠지거나(받기 · 버리기)
    const oldCl = new Map((was?.claims ?? []).map((c) => [c.id, c]));
    const keepCl = new Set(s.claims.map((c) => c.id));
    const goneCl = [...oldCl.keys()].filter((x) => !keepCl.has(x));
    if (goneCl.length) await tx`delete from app.w_claims where id = any(${goneCl})`;
    for (const c of s.claims) {
      const o = oldCl.get(c.id);
      if (o && o.n === c.n) continue;
      if (o) await tx`update app.w_claims set n = ${c.n} where id = ${c.id}`;
      else
        await tx`
          insert into app.w_claims (id, world_id, character_id, item_id, grade, n, src, ord, pet, created_at)
          values (${c.id}, ${world}, ${id}, ${c.item}, ${c.grade}, ${c.n}, ${c.src}, ${c.ord}, ${c.pet === true}, ${now}::timestamptz)`;
    }
  }
  for (const p of [...pairs.values()].sort((x, y) => (x.a + x.b < y.a + y.b ? -1 : 1)))
    await tx`
      insert into app.w_bonds (world_id, a, b, n, updated_at) values (${world}, ${p.a}, ${p.b}, ${p.n}, ${now}::timestamptz)
      on conflict (a, b) do update set n = excluded.n, updated_at = excluded.updated_at`;
  return moved;
}

/** 승인되는 순간(바로 참여 · GM 승인) — 시작값 · 시작 화폐 · 시작 아이템을 **한 번만**. 이미 상태 줄이 있으면 아무것도 안 해요 */
export async function beginState(tx: Tx, world: string, id: string, now: Date): Promise<void> {
  if ((await tx`select 1 from app.w_char_state where character_id = ${id}`).length) return;
  const got = await loadSheets(tx, world, [id], now);
  const s = got.before.get(id);
  if (!s) return;
  await saveSheets(tx, world, new Map(), new Map([[id, begin(s, got.w.kit)]]), now);
}

/**
 * 놀이 상태를 지워요(세계에서 나감 · 연습실의 [처음 상태로]) — 이름만 남는 캐릭터에게 가방 · 화폐 · 받을 것이 남지 않게.
 * 걸어 둔 · 받은 교환은 먼저 저절로 취소해요(카드에 "취소됨" — 잠긴 물건이 영영 안 풀리는 일이 없게 · W3-②)
 */
export async function dropStates(tx: Tx, ids: readonly string[], now: Date): Promise<void> {
  if (!ids.length) return;
  await voidWaits(tx, { chars: ids }, now);
  await voidRuns(tx, { chars: ids }, now);
  // 그 캐릭터의 플래그 · 횟수 기록(W4-①) — 이름만 남는 캐릭터에게 남지 않게
  await tx`delete from app.w_flag_values where character_id = any(${[...ids]})`;
  await tx`delete from app.w_counters where character_id = any(${[...ids]})`;
  await tx`delete from app.w_claims where character_id = any(${[...ids]})`;
  await tx`delete from app.w_effects where character_id = any(${[...ids]})`;
  await tx`delete from app.w_char_ails where character_id = any(${[...ids]})`; // 상태이상(W8-①-나)
  await tx`delete from app.w_inventory where character_id = any(${[...ids]})`;
  await tx`delete from app.w_char_state where character_id = any(${[...ids]})`;
  // 변이(W8-②-나) — 몸 상태도 같이(사망은 그대로 남아요)
  await tx`update app.w_characters set body = 'ok' where id = any(${[...ids]}) and body = 'mutated'`;
  // 호감도(W6-①)도 같은 길 — 이름만 남는 캐릭터에게 남지 않게
  await tx`delete from app.w_favor where character_id = any(${[...ids]})`;
  // 퀘스트(W6-②) — 그 캐릭터 것 · 그 캐릭터가 보낸 초대(받은 사람의 줄에서 초대만 비워요)
  await tx`delete from app.w_quests where character_id = any(${[...ids]})`;
  await tx`update app.w_quests set inv = null, updated_at = ${now}::timestamptz where inv ->> 'from' = any(${[...ids]})`;
  // 배운 레시피 · 만드는 중 · 심은 칸(W7-①)도 같은 길
  await tx`delete from app.w_recipes where character_id = any(${[...ids]})`;
  await tx`delete from app.w_crafting where character_id = any(${[...ids]})`;
  await tx`delete from app.w_farm_slots where character_id = any(${[...ids]})`;
  // 펫(W7-④) — 이 캐릭터에게 버프를 주던 남의 펫은 주인에게로
  await tx`delete from app.w_pets where character_id = any(${[...ids]})`;
  await tx`update app.w_pets set buff_to = null where buff_to = any(${[...ids]})`;
  // 유대 · 뽑기 천장(W7-⑤) — 상대의 값도 같은 줄이라 같이 사라져요 · 고정해 둔 목록에서도 빼요
  await tx`delete from app.w_bonds where a = any(${[...ids]}) or b = any(${[...ids]})`;
  await tx`delete from app.w_pairs where a = any(${[...ids]}) or b = any(${[...ids]})`; // 페어 · 기다리는 신청(W8-③-가)
  await tx`delete from app.w_spar_offers where character_id = any(${[...ids]})`; // 대련에 건 것(W8-③-나)
  await tx`delete from app.w_gacha_pity where character_id = any(${[...ids]})`;
  await tx`update app.w_prefs set bond_pins = bond_pins - ${[...ids]}::text[] where bond_pins ?| ${[...ids]}::text[]`;
  // 편지 · 훈련 기록(W7-③) — 오는 중이던 편지의 물건은 보낸 사람에게
  await dropLetters(tx, ids, now);
  // 본 엔딩(W4-③)도 같은 길
  await tx`delete from app.w_endings where character_id = any(${[...ids]})`;
}
