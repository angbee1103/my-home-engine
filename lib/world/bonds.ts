/**
 * 유대(시스템 "유대 · 스킬" — W7-⑤ · 기획서 2장 · 시안 11-3 `KD.bd` · D11-W7-5). 서버(엔진 · 문) · 연습실이 같은 모양을 써요.
 *
 * - ★ 열쇠(배포 뒤 못 바꿔요) — 시안의 칸 이름 그대로:
 *   유대 설정(규칙 묶음 `rules.lists.bond`): name(유대 이름) · max(범위 0 ~ N) · upChk · upBat · upHeal(같이 판정 / 같이 전투 / 회복해 주면 +N)
 *   유대 단계(목록 `bond_stage`): at(기준 수치) · d(설명) — 이름은 목록 줄의 이름
 * - 값은 두 캐릭터가 함께 가진 하나(서로 같은 값)예요. 틀린 값은 처음 값으로, 범위를 넘는 수는 잘라요.
 */
import { BOND as B } from "./limits";
import { lineText } from "./text-clean";

export type BondSet = { name: string; max: number; upChk: number; upBat: number; upHeal: number };
export type BondStage = { id: string; n: string; at: number; d: string };

type Raw = Record<string, unknown>;
const obj = (x: unknown): Raw => (x && typeof x === "object" && !Array.isArray(x) ? (x as Raw) : {});
const num = (x: unknown, r: { min: number; max: number }, d: number): number => {
  const n = typeof x === "string" && x.trim() !== "" ? Number(x) : x;
  return typeof n === "number" && Number.isFinite(n) ? Math.min(r.max, Math.max(r.min, Math.round(n))) : d;
};
const text = (x: unknown, max: number): string => (typeof x === "string" ? (lineText(x, max) ?? lineText([...x].slice(0, max).join(""), max) ?? "") : "");

export const BOND_0: BondSet = { name: "유대", max: B.max0, upChk: B.chk0, upBat: B.bat0, upHeal: B.heal0 };
/** 규칙 묶음 전체에서 유대 설정만 */
export function bondSetOf(rules: unknown): BondSet {
  const b = obj(obj(obj(rules).lists).bond);
  return { name: text(b.name, B.name) || BOND_0.name, max: num(b.max, B.max, BOND_0.max), upChk: num(b.upChk, B.up, BOND_0.upChk), upBat: num(b.upBat, B.up, BOND_0.upBat), upHeal: num(b.upHeal, B.up, BOND_0.upHeal) };
}
/** 유대 단계 한 줄 */
export function readStage(id: string, name: string, raw: unknown): BondStage {
  const d = obj(raw);
  return { id, n: text(name, B.stage), at: num(d.at, B.at, 0), d: text(d.d, B.d) };
}
/** 단계는 기준이 낮은 것부터(이름이 빈 줄은 빼요) */
export const sortStages = (list: readonly BondStage[]): BondStage[] => list.filter((s) => s.n).slice(0, B.stages).sort((a, b) => a.at - b.at);
/** 지금 단계의 차례(첫 기준에 못 미치면 −1) */
export function bondStageAt(stages: readonly Pick<BondStage, "at">[], n: number): number {
  let at = -1;
  stages.forEach((s, i) => { if (n >= s.at) at = i; });
  return at;
}
/** 두 캐릭터의 자리 — 늘 번호가 작은 쪽이 앞(표 `w_bonds`의 a < b) */
export const bondPair = (x: string, y: string): [string, string] => (x < y ? [x, y] : [y, x]);
