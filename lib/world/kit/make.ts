/**
 * 세계의 자료(규칙 묶음 + 목록의 줄) → 엔진이 쓰는 모양(Kit). **서버와 시험 플레이(브라우저 — W9-⑤-나 · D11-W9-5 5장)가 이 셈 하나를 같이 써요.**
 *
 * - DB도 시계도 주사위도 몰라요 — 시각 · 주사위 · 새 번호는 부르는 쪽이 줘요.
 * - 서버는 쓸 것만 골라 읽느라 세 걸음으로 불러요: defsOf(규칙과 목록) → wantOf(같이 읽을 아이템 · 분류) → addItems(아이템) → booksOf(책이 가르치는 것) → kitOf.
 *   시험 플레이는 세계의 줄을 다 가지고 있어서 같은 걸음을 한 번에 가요.
 */
import type { AilDef } from "../ailments";
import { combatSetOf, healSetOf } from "../battleSet";
import { bondSetOf, readStage, sortStages, type BondStage } from "../bonds";
import { GUN_EQ } from "../bag";
import { craftSetOf, farmItems, farmSetOf, readFarm, readRecipe, recipeItems, type FarmDef, type RecipeDef } from "../crafts";
import { readDayRules, type DayRules } from "../day";
import { dropRefs, type EnemyDef } from "../enemies";
import { realDay, refillKey } from "../engine/acts";
import { ACTS } from "../engine/effects";
import { walk, type Block } from "../engine/blocks";
import type { BaseKit, InfoDef, ItemDef, Kit } from "../engine/types";
import type { EffectWorld } from "../engine/valid";
import { exploreRefs, readExplore, type ExploreDef } from "../explores";
import { gachaRefs, readGacha, type GachaDef } from "../gacha";
import { methodOf, readItem, readLists, type Lists } from "../items";
import { pairSetOf } from "../pairs";
import { readPet, type PetDef } from "../pets";
import { readHandout, type HandoutDef } from "../handouts";
import { readMpc, type MpcDef } from "../mpcs";
import { readQuest, readTrain, type QuestDef, type TrainDef } from "../quests";
import { readRoll, readSys, type RollRules, type SysRules } from "../rollRules";
import { readRules, type CharRules } from "../rules";
import { readCoop, readSkill, type CoopDef, type SkillDef } from "../skills";
import { sparSetOf } from "../spars";
import { ailDefs, ailKit, seenOf } from "./ails";
import { clockOf, gaugeUses } from "./clock";
import { mindKit } from "./mind";
import type { Raw } from "./raw";
import { enemiesOf } from "./refs";

export type WorldKit = { world: string; rules: CharRules; lists: Lists; kit: Kit; /** 일차 · 시간대 규칙 · 켠 시스템(W5-③-가 — 행동 횟수를 셀 시스템) */ dayRules: DayRules; sys: SysRules; /** 판정 · 주사위(제작창의 "판정" 줄 — W7-①) */ roll: RollRules };

/** 아이템을 뺀 목록 — 줄(kind마다)에서 읽은 것 */
export type Defs = {
  raw: Raw; rules: CharRules; lists: Lists; sys: SysRules; rows: readonly Raw[];
  ails: AilDef[]; seen: EffectWorld; quests: Map<string, QuestDef>; trains: Map<string, TrainDef>; recipes: Map<string, RecipeDef>; farms: Map<string, FarmDef>; pets: Map<string, PetDef>;
  stages: BondStage[]; coops: CoopDef[]; skills: Map<string, SkillDef[]>; gachas: Map<string, GachaDef>; explores: Map<string, ExploreDef>; foes: Map<string, EnemyDef>; mpcs: MpcDef[];
  /** 핸드아웃(숨긴 것 빼고) · [얻기 · 정보] 블록의 번호 → 그 정보(W10-①-가 — 가리키는 것만) */ hands: Map<string, HandoutDef>; infos: Map<string, InfoDef>;
  /** 드롭 · 뽑기 · 탐색 표가 "분류 전체"로 가리키는 분류 */ cats: string[];
  items: Map<string, ItemDef>; hides: Set<string>;
};
const byKind = <T>(rows: readonly Raw[], kind: string, make: (r: Raw) => T): Map<string, T> => new Map(rows.filter((r) => r.kind === kind).map((r) => [r.id as string, make(r)]));
const args = (r: Raw): [string, string, unknown, boolean] => [r.id as string, r.name as string, r.data, r.hidden === true];

/** rulesRaw = w_world_private.rules · rows = 목록의 줄(아이템 빼고 — 목록의 차례대로) · mpcRows = 숨기지 않은 MPC */
export function defsOf(rulesRaw: unknown, rows: readonly Raw[], mpcRows: readonly Raw[]): Defs {
  const raw = (rulesRaw ?? {}) as Raw;
  const rules = readRules(raw);
  const lists = readLists(raw.lists);
  // 상태이상(W8-①-나 — 숨긴 것까지 전부: 이미 걸린 사람은 끝까지) · 효과를 검사할 때 세계가 아는 것
  const ails = ailDefs(rows.filter((r) => r.kind === "ailment"));
  // 유대 단계 · 협동 스킬 · 캐릭터의 스킬(여럿) · 뽑기 표(W7-⑤)
  const skills = new Map<string, SkillDef[]>();
  for (const r of rows.filter((x) => x.kind === "skill" && x.hidden !== true)) skills.set(r.owner_char as string, [...(skills.get(r.owner_char as string) ?? []), readSkill(r.id as string, r.name as string, r.data, r.owner_char as string)]);
  const gachas = byKind(rows, "gacha", (r) => readGacha(...args(r)));
  // 탐색 표(W9-②-나 — 블록이 부르는 것만)
  const explores = byKind(rows, "explore", (r) => readExplore(...args(r)));
  // 적(W8-① — 블록이 부르는 것만) · 적의 드롭(W8-②-가) — 나올 수 있는 아이템과 분류
  const foes = enemiesOf(rows.filter((r) => r.kind === "enemy"));
  return {
    raw, rules, lists, sys: readSys(raw.sys), rows, ails, seen: seenOf(raw, rules, ails),
    quests: byKind(rows, "quest", (r) => readQuest(...args(r))), trains: byKind(rows.filter((r) => r.hidden !== true), "training", (r) => readTrain(r.id as string, r.name as string, r.data)),
    recipes: byKind(rows, "recipe", (r) => readRecipe(...args(r))), farms: byKind(rows, "farm", (r) => readFarm(...args(r))), pets: byKind(rows, "pet", (r) => readPet(...args(r))),
    stages: sortStages(rows.filter((r) => r.kind === "bond_stage").map((r) => readStage(r.id as string, r.name as string, r.data))),
    coops: rows.filter((r) => r.kind === "coop_skill").map((r) => readCoop(r.id as string, r.name as string, r.data)).filter((c) => c.n).sort((a, b) => a.bond - b.bond),
    skills, gachas, explores, foes, mpcs: mpcRows.map((r) => readMpc(r.id as string, r.name as string, r.data)),
    cats: [...new Set([...[...gachas.values()].map(gachaRefs), ...[...explores.values()].map(exploreRefs)].flatMap((g) => g.cats).concat(dropRefs(foes.values()).cats))],
    items: new Map(), hides: new Set(),
    hands: byKind(rows.filter((r) => r.hidden !== true), "handout", (r) => readHandout(r.id as string, r.name as string, r.data)), infos: new Map(),
  };
}
/** 같이 읽을 아이템 번호와 분류 — 퀘스트가 건네받고 주는 물건 · 교육의 값 · 레시피와 키울 것이 주고받는 물건 · 드롭 · 시작 아이템 */
export function wantOf(d: Defs): { items: string[]; cats: string[]; arms: string[] } {
  const drawn = [...[...d.gachas.values()].map(gachaRefs), ...[...d.explores.values()].map(exploreRefs)];
  return {
    items: [...d.rules.items.map((x) => x.item), ...dropRefs(d.foes.values()).items, ...drawn.flatMap((g) => g.items), ...[...[...d.skills.values()].flat(), ...d.coops].flatMap((k) => (k.cost === "item" && k.costI ? [k.costI] : [])), ...[...d.recipes.values()].flatMap(recipeItems), ...[...d.farms.values()].flatMap(farmItems), ...[...d.quests.values()].flatMap((q) => [...q.goals.filter((g) => g.k === "give").map((g) => g.x), ...q.rewI.map((r) => r.i)]), ...[...d.trains.values()].flatMap((t) => (t.item ? [t.item] : []))],
    cats: d.cats,
    // 총 · 탄환(W8-①) — 맞는 탄환의 이름 · 총기 칸이 나타날지(총이 하나라도 있나)를 알려고 그 분류는 모두 읽어요
    arms: d.lists.cats.filter((c) => c.m === "gun" || c.m === "ammo").map((c) => c.id),
  };
}
/** 아이템의 줄을 채워요 — 총이 하나라도 있으면 총기 칸이 생겨요 */
export function addItems(d: Defs, rows: readonly Raw[]): void {
  d.items = new Map(rows.map((r): [string, ItemDef] => [r.id as string, readItem(r.id as string, r.name as string, r.data, d.lists, d.seen, d.rules.eq)]));
  d.hides = new Set(rows.filter((r) => r.hidden === true).map((r) => r.id as string));
  if ([...d.items.values()].some((i) => i.gun)) d.rules.eq = [...d.rules.eq, GUN_EQ];
}
/** 아이템(등급마다의 것까지) · 퀘스트 보상의 효과 전부 */
const fxOf = (d: Defs) => [...[...d.items.values()].flatMap((x) => [...x.eff, ...(x.effG ?? []).flat()]), ...[...d.quests.values()].flatMap((q) => q.rewE)].filter((e) => e.pick);
/** 가방의 책 · 퀘스트 보상이 가르치는 레시피(W7-①) · 알 · 보상이 주는 펫(W7-④) · 효과가 주는 핸드아웃(W10-①-가) 가운데 아직 안 읽은 것 */
export const booksOf = (d: Defs): string[] => [...new Set(fxOf(d).flatMap((e) => ((e.k === "learn_recipe" && !d.recipes.has(e.pick)) || (e.k === "pet_get" && !d.pets.has(e.pick)) || (e.k === "handout_get" && !d.hands.has(e.pick)) ? [e.pick] : [])))];
/** 효과 "정보 얻기" · 적의 보상 정보가 가리키는 [얻기 · 정보] 블록의 번호(W10-①-가) — 없으면 진입을 안 뒤져요 */
export const infosOf = (d: Defs): string[] => [...new Set([...fxOf(d).flatMap((e) => (e.k === "info_get" ? [e.pick] : [])), ...[...d.foes.values()].flatMap((f) => (f.rewInfo ? [f.rewInfo] : []))])];
/** 블록 묶음 속의 정보들(번호 → 제목 · 내용) */
export function readInfos(list: readonly Block[]): [string, InfoDef][] {
  const out: [string, InfoDef][] = [];
  walk(list, (b) => void (b.t === "gain" && b.v.kind === "info" && b.v.title.trim() && out.push([b.id, { t: b.v.title.trim(), b: b.v.body }])));
  return out;
}
export function addBooks(d: Defs, rows: readonly Raw[]): void {
  for (const r of rows)
    if (r.kind === "handout") { if (r.hidden !== true) d.hands.set(r.id as string, readHandout(r.id as string, r.name as string, r.data)); }
    else if (r.kind === "pet") d.pets.set(r.id as string, readPet(...args(r)));
    else d.recipes.set(r.id as string, readRecipe(...args(r)));
}

/** ws = 세계의 진행(상태 · 일차 · 시계) · roll = n개의 m면 합 */
export function kitOf(world: string, d: Defs, base: BaseKit, ws: Raw | undefined, now: Date, by: Pick<Kit, "roll" | "id">): WorldKit {
  const { raw, rules, lists, sys, rows, seen, quests, trains, recipes, farms, pets, stages, coops, skills, gachas, explores, foes, items, hides, mpcs, hands, infos } = d;
  const day = Number(ws?.day ?? 1);
  // 행동 횟수를 채우는 열쇠(W5-③-가 · D11-W5-3 4장) — 실제 하루(채우는 시각) 또는 세계 일차 · GM만 채우면 없음
  const actAt = ACTS.some((k) => rules.acts[k] > 0) ? refillKey(rules, now.getTime(), day) : null;
  const ofCat = new Map(d.cats.map((c) => [c, [...items.values()].filter((i) => i.cat === c && !hides.has(i.id))]));
  const mpcBy = new Map(mpcs.map((m) => [m.id, m]));
  return {
    world, rules, lists, dayRules: readDayRules(raw), sys, roll: readRoll(raw),
    kit: {
      rules, item: (id) => items.get(id), method: (cat) => methodOf(lists, cat), now: now.getTime(), roll: by.roll, id: by.id, battle: false,
      actAt, dayH: rules.refillH,
      mpc: (id) => mpcBy.get(id), mpcs, loveW: lists.loveW,
      quest: (id) => quests.get(id), train: (id) => trains.get(id), board: (id) => lists.boards.find((b) => b.id === id), questOn: sys.quest,
      // 제작을 끈 세계에서는 레시피를 못 배워요(책도 안 사라져요 — 바뀔 것이 없어요)
      recipe: (id): RecipeDef | undefined => (sys.craft ? recipes.get(id) : undefined), farm: (id): FarmDef | undefined => farms.get(id), craft: craftSetOf(raw), plots: farmSetOf(raw), base,
      live: { gauges: sys.gauge ? gaugeUses(rows.filter((r) => r.kind === "gauge"), seen) : [], petOn: sys.pet, pet: (id) => pets.get(id), ...clockOf(ws, now), mates: new Map(), far: [], petFx: new Map() },
      // 스킬은 "유대 · 스킬" 시스템과 세계 설정의 "스킬"을 둘 다 켠 세계에서만(W7-⑤)
      bond: { on: sys.bond, set: bondSetOf(raw), stages, coops }, skills: (char) => (sys.bond && rules.skill ? (skills.get(char) ?? []) : []),
      // 페어(W8-③-가) — 맺은 줄은 캐릭터를 실을 때(loadSheets) 채워요
      pair: { on: sys.pair, set: pairSetOf(raw), of: new Map() },
      spar: sparSetOf(raw), // 대련(W8-③-나)
      dex: { on: sys.dex, handOn: sys.handout, hand: (id) => hands.get(id), info: (id) => infos.get(id) }, // 도감 · 핸드아웃(W10-①-가)
      gacha: (id) => gachas.get(id), explore: (id) => explores.get(id), itemsOf: (cat) => ofCat.get(cat) ?? [], hides: (id) => hides.has(id), rars: lists.rars, catName: (cat) => lists.cats.find((c) => c.id === cat)?.n ?? "",
      ails: ailKit(d.ails, sys.ailment, seen),
      // 변이 · 광기 · 수치 도달(W8-②-나)
      mind: mindKit(rows, rules, lists.madness, sys.madness, seen),
      enemy: (id) => foes.get(id), guns: [...items.values()].filter((i) => i.gun), catA: (cat) => lists.cats.find((c) => c.id === cat)?.a ?? "",
      fight: { set: combatSetOf(raw), heal: healSetOf(raw), healOn: sys.heal, roll: readRoll(raw) },
      today: rules.refillBase === "day" ? `d:${day}` : `r:${realDay(now.getTime(), rules.refillH)}`,
    },
  };
}
