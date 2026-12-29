/**
 * [얻기 · 탐색 표](W9-②-나 · 시안 World-Blocks `gain` · 09-3 2026-11-28 "탐색 표 A안") — 한 벌(Sheet)과 표만 읽고, 무엇이 몇 개 나왔는지만 돌려줘요.
 *
 * - "뽑는 횟수"만큼 뽑고, 한 번에 한 줄이 비율대로 · 개수는 그 줄의 최소 ~ 최대에서 무작위. 분류 전체 줄은 그 분류의 하나(희귀도 가중치대로 — 뽑기 표와 같은 셈).
 * - "희귀한 것이 더 잘 나오게"(대성공 갈래용) = 그 표에서 가장 흔한 희귀도가 **아닌** 것의 비율을 두 배로.
 * - 숨긴 아이템 · 없는 아이템은 안 나와요. 같은 물건이 여러 번 나오면 하나로 합쳐요(처음 나온 차례대로).
 */
import type { ExploreRow } from "../explores";
import { choose, pool } from "./gacha";
import type { ItemDef, Kit } from "./types";

const TWICE = 2;
/** null = 나올 것이 하나도 없는 표 */
export function explore(rows: readonly ExploreRow[], n: number, rare: boolean, kit: Kit): { it: ItemDef; n: number }[] | null {
  const all = pool({ autoW: false, rows: rows.map((r) => ({ i: r.kind === "cat" ? `cat:${r.ref}` : r.ref, c: 1, w: r.w })) }, kit);
  if (!all.length) return null;
  const low = Math.min(...all.map((x) => x.r));
  const list = rare ? all.map((x) => (x.r > low ? { ...x, w: x.w * TWICE } : x)) : all;
  const got = new Map<string, { it: ItemDef; n: number }>();
  for (let i = 0; i < n; i++) {
    const x = choose(list, kit);
    const r = rows[x.row]!;
    const c = r.max > r.min ? r.min - 1 + kit.roll(1, r.max - r.min + 1) : r.min;
    const had = got.get(x.it.id);
    if (had) had.n += c;
    else got.set(x.it.id, { it: x.it, n: c });
  }
  return [...got.values()];
}
