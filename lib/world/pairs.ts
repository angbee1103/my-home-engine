/**
 * 페어(시스템 "페어" — W8-③-가 · 기획서 2장 · 시안 World-Battle "페어" · World-Set · D11-W8-3). 서버(엔진 · 문)와 화면이 같은 함수를 써요.
 *
 * - ★ 열쇠(배포 뒤 못 바꿔요): 세계 규칙 `rules.pair` = n(한 사람의 페어 수) · coop(협동 스킬: pair 페어끼리만 · all 누구나) / 회복은 `rules.heal[상태].who`의 `pair`(battleSet.ts)
 * - 보낸 신청도 칸을 하나 써요. 받은 신청은 안 써요.
 */
import { PAIR as P } from "./limits";

export const PAIR_COOP = ["pair", "all"] as const;
export type PairSet = { n: number; coop: (typeof PAIR_COOP)[number] };
export const PAIR_SET_0: PairSet = { n: P.n0, coop: "pair" };
type Raw = Record<string, unknown>;
const obj = (x: unknown): Raw => (x && typeof x === "object" && !Array.isArray(x) ? (x as Raw) : {});
/** 저장 검사 — 모르는 칸이 있거나 하나라도 틀리면 null */
export function checkPairSet(raw: unknown): PairSet | null {
  const r = obj(raw);
  if (Object.keys(r).sort().join() !== "coop,n" || !(PAIR_COOP as readonly unknown[]).includes(r.coop)) return null;
  return typeof r.n === "number" && Number.isInteger(r.n) && r.n >= P.n.min && r.n <= P.n.max ? { n: r.n, coop: r.coop as PairSet["coop"] } : null;
}
/** 저장된 규칙 묶음에서 — 없거나 틀리면 처음 값 */
export const pairSetOf = (rules: unknown): PairSet => checkPairSet(obj(rules).pair) ?? PAIR_SET_0;

/** 페어의 일: ask 신청 · yes 수락 · no 거절 · cancel 신청 취소 · end 풀기 */
export const PAIR_ACTS = ["ask", "yes", "no", "cancel", "end"] as const;
export type PairAct = (typeof PAIR_ACTS)[number];

/**
 * 이 사람들이 **한 줄로 이어져 있나**(확정 2026-12-27 · D11-W8-3 2장 ③ — A–B · B–C면 셋이 이어짐). edge = 두 사람 사이의 값(이어질 수 없으면 null).
 * 돌려주는 것 = 모두를 잇는 데 꼭 필요한 이음 가운데 가장 낮은 값(가장 높은 이음부터 골라서 — 둘이면 그 둘의 값). 못 이으면 null
 */
export function linkOf(ids: readonly string[], edge: (a: string, b: string) => number | null): number | null {
  const list = ids.flatMap((a, i) => ids.slice(i + 1).flatMap((b) => { const v = edge(a, b); return v === null ? [] : [{ a, b, v }]; })).sort((x, y) => y.v - x.v);
  const root = new Map(ids.map((id) => [id, id]));
  const top = (id: string): string => (root.get(id) === id ? id : top(root.get(id)!));
  let left = ids.length - 1;
  let low = Infinity;
  for (const e of list) {
    const [a, b] = [top(e.a), top(e.b)];
    if (a === b) continue;
    root.set(a, b);
    low = e.v;
    if (--left === 0) return low;
  }
  return null;
}
/** 이음 목록만으로 — 화면의 "같이 쓸 사람" 고르기 */
export const linked = (ids: readonly string[], links: readonly (readonly [string, string])[]): boolean =>
  linkOf(ids, (a, b) => (links.some(([x, y]) => (x === a && y === b) || (x === b && y === a)) ? 1 : null)) !== null;
/** 그 사람과 이어진 사람들(나는 빼고 · 목록의 차례 그대로) */
export function reachOf(me: string, ids: readonly string[], links: readonly (readonly [string, string])[]): string[] {
  const got = new Set([me]);
  for (let more = true; more; ) {
    more = false;
    for (const [a, b] of links) if (got.has(a) !== got.has(b)) { got.add(a); got.add(b); more = true; }
  }
  return ids.filter((id) => id !== me && got.has(id));
}
/** 참여 인원이 맞나 — "2"는 딱 둘 · "3"은 셋 이상 */
export const pplFits = (ppl: "2" | "3", n: number): boolean => (ppl === "2" ? n === 2 : n >= 3);
