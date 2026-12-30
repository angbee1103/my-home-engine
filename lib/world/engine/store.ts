/**
 * 공동 창고의 셈(W7-② · 기획서 10장 · 시안 World-Sys `sxStoreV` `sxMove` · D11 8-6 · 8-7 · D11-W7-2 4장 · 7장 9 ~ 11번) — 세계에 하나.
 *
 * - 창고도 가방과 같은 규칙으로 쌓아요: 아이템마다 정한 겹치기 수까지 한 칸 · 반쯤 쓴 장비는 따로 한 칸(남은 횟수 그대로).
 *   그래서 창고를 "가방 하나"로 보고 가방의 함수(pick · put · take · payable)를 그대로 써요 — 넣을 수 없는 물건의 검사도 주기 · 교환과 같은 함수예요.
 * - 칸 수를 줄여도 든 것은 그대로고, 새 칸이 드는 넣기만 막혀요. DB도 시계도 몰라요.
 */
import type { BagRow, ItemDef, Kit, Sheet } from "./types";
import { take } from "./bag";
import { payable, takeOpen } from "./quest";
import { pick, put } from "./trade";
import type { BagWhy } from "./types";

export type StoreRow = Pick<BagRow, "id" | "item" | "grade" | "n" | "left" | "ord">;
type No = { ok: false; why: BagWhy | "store_gone" | "store_full" };

const shelf = (rows: readonly StoreRow[]): Sheet => ({
  id: "", name: "", alive: true, stats: {}, traits: {}, bars: { hp: 0, pol: 0, men: 0 }, money: 0, bag: rows.map((r) => ({ ...r, until: null, slot: null, at: 0 })), fx: [], held: {}, claims: [],
});
const rowsOf = (s: Sheet): StoreRow[] => s.bag.map(({ id, item, grade, n, left, ord }) => ({ id, item, grade, n, left, ord }));

/** 넣기 — s의 가방 줄에서 n개를 창고에. slots = 창고의 칸 수 */
export function storePut(s: Sheet, rows: readonly StoreRow[], row: string, n: number, slots: number, kit: Kit): No | { ok: true; s: Sheet; rows: StoreRow[]; it: ItemDef } {
  const got = pick(s, row, n, kit);
  if (!got.ok) return got;
  const next = put(shelf(rows), got.p, got.it, { ...kit, rules: { ...kit.rules, bag: slots } });
  return next ? { ok: true, s: got.s, rows: rowsOf(next), it: got.it } : { ok: false, why: "store_full" };
}
/** 꺼내기 — 창고의 줄에서 n개를 s의 가방에. 다 들어가야 해요(〈받을 것〉으로 안 감 — D6b 18장 ③) */
export function storeTake(rows: readonly StoreRow[], s: Sheet, row: string, n: number, kit: Kit): No | { ok: true; s: Sheet; rows: StoreRow[]; it: ItemDef } {
  const r = rows.find((x) => x.id === row);
  const it = r && kit.item(r.item);
  if (!r || !it || r.n < n) return { ok: false, why: "store_gone" };
  const next = put(s, { item: it.id, grade: r.grade, n, left: r.left }, it, kit);
  return next ? { ok: true, s: next, rows: rowsOf(take(shelf(rows), row, n)), it } : { ok: false, why: "no_room" };
}
/** 버리기(2026-12-30) — 하나라도 못 버리면 아무것도 안 버려요. 그사이 누가 꺼내 모자라면 store_gone · 중요 아이템은 가방에서와 같이 못 버려요 */
export function storeDrop(rows: readonly StoreRow[], list: readonly { id: string; n: number }[], kit: Kit): No | { ok: true; rows: StoreRow[]; gone: { n: string; c: number }[] } {
  let s = shelf(rows);
  const gone = new Map<string, number>();
  for (const x of list) {
    const r = s.bag.find((b) => b.id === x.id);
    const it = r && kit.item(r.item);
    if (!r || !it || r.n < x.n) return { ok: false, why: "store_gone" };
    if (kit.method(it.cat) === "key") return { ok: false, why: "item_key" };
    s = take(s, x.id, x.n);
    gone.set(it.n, (gone.get(it.n) ?? 0) + x.n);
  }
  return { ok: true, rows: rowsOf(s), gone: [...gone].map(([n, c]) => ({ n, c })) };
}
/** 창고에 있는 그 물건의 수 · 거점 비용으로 빼기(모자라지 않는지는 부르는 쪽이 먼저) */
export const storeHave = (rows: readonly StoreRow[], item: string, kit: Kit): number => payable(shelf(rows), item, kit);
export const storePay = (rows: readonly StoreRow[], items: readonly { i: string; c: number }[]): StoreRow[] => rowsOf(items.reduce((s, x) => takeOpen(s, x.i, x.c), shelf(rows)));
