/**
 * 세계 설정 › 시스템 › 전투 · 회복(W8-① · 기획서 8장 · 시안 World-Set `W0.combat` · `W0.heal` · D11 2장 ① · D11-W8-1 4장). 화면 · 서버가 같은 함수를 써요.
 *
 * - ★ 열쇠(배포 뒤 못 바꿔요):
 *   세계 규칙 `rules.combat` = item(전투 중 아이템 쓰기) · atk · def(주스탯 번호 · 비우면 첫 주스탯) · turn(턴 제한시간 분) · miss(skip 공격 안 함 · hit 그대로 받음) ·
 *     wipe(rule 사망 그대로 · faint 정한 장소에서 깨어남) · wipeTo(그 장소) · wipeHp · log(full · short) · crHow(range 주사위 최고값 · pct 확률 · both) · crPct · crEff(x2 · add 주사위 하나 더)
 *   세계 규칙 `rules.heal` = 상태마다(hp · pol · men) { who(all 누구나 · pair 페어만 — 나 자신도 못 고름 · off 못 함), where(both · out 전투 밖에서만), stat(주스탯 · 특성 번호), dice[단계마다 "1D4"] }
 *     pet(펫도 전투에 나와요 — W8-①-나가 더한 칸이라 없으면 켬)
 *     flee(도주 기본 스탯 — 주스탯 · 특성 번호 · 비우면 첫 주스탯 · W9-④가 더한 칸이라 없으면 비움 · 28 문서 8-14)
 *   [전투] 블록의 `fstat` · 추적자의 `rs` = 비움(세계 설정대로) · 스탯 번호 · `_dice`(스탯 없이 주사위만 — 스탯 번호는 영어 글자로 시작해서 안 겹쳐요)
 * - 페어만(`who: pair`)은 W8-③-가부터(D11-W8-3 1-1). 페어를 끈 세계에서는 누구나로 봐요.
 */
import { BARS, type BarKey } from "./keys";
import { BATTLE as B, HEAL as H } from "./limits";
import { readDie, type Die } from "./rollRules";

export const MISS = ["skip", "hit"] as const;
export const WIPE = ["rule", "faint"] as const;
export const B_LOG = ["full", "short"] as const;
export const CR_HOW = ["range", "pct", "both"] as const;
export const CR_EFF = ["x2", "add"] as const;
export const HEAL_WHO = ["all", "pair", "off"] as const;
export const HEAL_WHERE = ["both", "out"] as const;
export type CombatSet = {
  item: boolean; atk: string; def: string; flee: string; turn: number; miss: (typeof MISS)[number]; wipe: (typeof WIPE)[number]; wipeTo: string; wipeHp: number; log: (typeof B_LOG)[number];
  crHow: (typeof CR_HOW)[number]; crPct: number; crEff: (typeof CR_EFF)[number]; pet: boolean;
};
export type HealBar = { who: (typeof HEAL_WHO)[number]; where: (typeof HEAL_WHERE)[number]; stat: string; dice: string[] };
export type HealSet = Record<BarKey, HealBar>;
export const COMBAT_SET_0: CombatSet = { item: true, atk: "", def: "", flee: "", turn: B.turn0, miss: "skip", wipe: "rule", wipeTo: "", wipeHp: B.wake0, log: "full", crHow: "range", crPct: B.pct0, crEff: "x2", pet: true };
const bar0 = (dice: string[]): HealBar => ({ who: "all", where: "both", stat: "s4", dice });
export const HEAL_SET_0: HealSet = { hp: bar0(["1D4", "1D10", "2D10"]), pol: bar0(["1D4", "1D10", "2D10"]), men: bar0(["1D4", "1D6"]) };

const ID = /^[A-Za-z0-9_-]{1,64}$/;
type Raw = Record<string, unknown>;
const obj = (x: unknown): Raw => (x && typeof x === "object" && !Array.isArray(x) ? (x as Raw) : {});
const has = (l: readonly unknown[], x: unknown) => l.includes(x);
const int = (x: unknown, r: { min: number; max: number }) => typeof x === "number" && Number.isInteger(x) && x >= r.min && x <= r.max;
const ref = (x: unknown) => x === "" || (typeof x === "string" && ID.test(x));

/** 저장 검사 — 모르는 칸이 있거나 하나라도 틀리면 null(장소 · 스탯이 이 세계의 것인지는 저장하는 문이 봐요) */
export function checkCombatSet(raw: unknown): CombatSet | null {
  // 펫 · 도주 스탯 칸이 없던 때의 저장값 · 열어 둔 옛 화면은 처음 값으로 채워 읽어요
  const r: Raw = { pet: COMBAT_SET_0.pet, flee: COMBAT_SET_0.flee, ...obj(raw) };
  if (Object.keys(r).sort().join() !== Object.keys(COMBAT_SET_0).sort().join()) return null;
  if (typeof r.item !== "boolean" || typeof r.pet !== "boolean" || !ref(r.atk) || !ref(r.def) || !ref(r.flee) || !ref(r.wipeTo) || !int(r.turn, B.turn) || !int(r.wipeHp, B.wake) || !int(r.crPct, B.pct)) return null;
  if (!has(MISS, r.miss) || !has(WIPE, r.wipe) || !has(B_LOG, r.log) || !has(CR_HOW, r.crHow) || !has(CR_EFF, r.crEff)) return null;
  return r.wipe === "faint" && !r.wipeTo ? null : (Object.fromEntries(Object.keys(COMBAT_SET_0).map((k) => [k, r[k]])) as CombatSet);
}
function checkBar(raw: unknown): HealBar | null {
  const r = obj(raw);
  if (Object.keys(r).length !== 4 || !has(HEAL_WHO, r.who) || !has(HEAL_WHERE, r.where) || !ref(r.stat) || !Array.isArray(r.dice)) return null;
  if (r.dice.length < H.dice.min || r.dice.length > H.dice.max || !r.dice.every((d) => has(H.list, d))) return null;
  return { who: r.who as HealBar["who"], where: r.where as HealBar["where"], stat: r.stat as string, dice: [...(r.dice as string[])] };
}
export function checkHealSet(raw: unknown): HealSet | null {
  const r = obj(raw);
  if (Object.keys(r).length !== BARS.length) return null;
  const out = {} as HealSet;
  for (const k of BARS) {
    const b = checkBar(r[k]);
    if (!b) return null;
    out[k] = b;
  }
  return out;
}
/** 저장된 규칙 묶음에서 — 없거나 틀리면 처음 값 */
export const combatSetOf = (rules: unknown): CombatSet => checkCombatSet(obj(rules).combat) ?? COMBAT_SET_0;
export const healSetOf = (rules: unknown): HealSet => checkHealSet(obj(rules).heal) ?? HEAL_SET_0;

type Stats = { stats: readonly { id: string; n: string }[]; traits: readonly { id: string; n: string }[] };
/** 그 스탯(없어졌거나 비었으면 첫 주스탯) */
export const statPick = (r: Stats, id: string): { id: string; n: string; k: "stat" | "trait" } => {
  const s = r.stats.find((x) => x.id === id);
  if (s) return { ...s, k: "stat" };
  const t = r.traits.find((x) => x.id === id);
  return t ? { ...t, k: "trait" } : { ...r.stats[0]!, k: "stat" };
};
/** 도주 스탯을 "스탯 없이 주사위만"으로 고른 값 */
export const FLEE_DICE = "_dice";
/** 도주 판정에 쓰는 스탯 — 고른 것 → (비었거나 없어졌으면) 세계의 도주 기본 스탯 → 첫 주스탯. 주사위만이면 null */
export const fleePick = (r: Stats, base: string, id: string): ReturnType<typeof statPick> | null =>
  id === FLEE_DICE ? null : statPick(r, [...r.stats, ...r.traits].some((x) => x.id === id) ? id : base);
/** 지금 회복할 수 있는 상태 — 시스템 · 상태를 켰고 "못 함"이 아닌 것. battle = 전투 중인가 */
export type HealOpt = { k: BarKey; n: string; stat: string; statN: string; statK: "stat" | "trait"; dice: string[]; /** 페어에게만(나 자신도 안 됨) */ pair?: true };
export function healOpts(set: HealSet, rules: Stats & { bars: Record<BarKey, { on: boolean; n: string }> }, on: boolean, battle: boolean, /** 페어를 켠 세계인가 */ pairs: boolean): HealOpt[] {
  if (!on) return [];
  return BARS.flatMap((k): HealOpt[] => {
    const h = set[k];
    if (!rules.bars[k].on || h.who === "off" || (battle && h.where === "out")) return [];
    const s = statPick(rules, h.stat);
    return [{ k, n: rules.bars[k].n, stat: s.id, statN: s.n, statK: s.k, dice: h.dice, ...(h.who === "pair" && pairs ? { pair: true as const } : {}) }];
  });
}
export const healDie = (o: Pick<HealOpt, "dice">, lv: number): Die | null => (o.dice[lv] ? readDie(o.dice[lv]) : null);
