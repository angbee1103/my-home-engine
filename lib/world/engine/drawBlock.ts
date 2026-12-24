/**
 * [뽑기] 블록과 카드의 [뽑기](W7-⑤ · 시안 World-Cards "뽑기" · D11-W7-4 2장 ④ · 6장) — 판(Board)만 읽고 고쳐요.
 *
 * - 비용이 없는 표(보상으로만) = 받는 사람마다 따로 뽑아 결과 카드를 하나씩 바로 남겨요.
 * - 비용이 있는 표 = 열린 카드 하나(비용 · 확률표 · 뽑을 수 있는 사람). 그 사람이 직접 눌러야 돈이 나가요 — 남이 누른 버튼에 내 돈이 안 나가게.
 * - 카드에는 겉만. 천장까지 남은 수는 그 사람과 GM 쪽에게만(문 w_draw_look) · 가방에 못 들어간 것은 〈받을 것〉으로 가고 그 사람에게만 한 줄.
 */
import type { GachaCard } from "../flowCards";
import type { GachaDef } from "../gacha";
import { TT } from "../textTrade";
import { UT } from "../textBond";
import type { DrawV } from "./blocks";
import { ceiling, costText, draw, drawRows, pool, rates, type Drawn } from "./gacha";
import type { GiveCard } from "./happen";
import { emit, hand, sys1, type Board, type Run } from "./run";
import type { Kit, Sheet } from "./types";

/** 이 표로 뽑을 수 없는 까닭(GM에게만 한 줄) — 뽑을 수 있으면 null */
export function drawOff(b: Board, kit: Kit, table: string): string | null {
  if (!b.sys.gacha) return UT.gm.drawOff;
  const g = kit.gacha?.(table);
  if (!g || g.hidden) return UT.gm.drawGone;
  if (!pool(g, kit).length) return UT.gm.drawEmpty(g.n);
  return g.cost === "item" && !kit.item(g.costI) ? UT.gm.drawCost(g.n) : null;
}
const sureOf = (g: GachaDef, kit: Kit): GachaCard["sure"] => {
  const c = ceiling(g, kit);
  return c ? { n: c.n, r: kit.rars?.[c.r]?.n ?? "" } : null;
};
/** 비용이 있는 표의 열린 카드 */
export const openCard = (g: GachaDef, n: number, who: GachaCard["who"], place: string, coin: string, kit: Kit): GachaCard => ({
  v: 1, t: "gacha", st: "open", table: g.id, name: g.n, n, place, who, cost: costText(g, n, coin, kit), sure: sureOf(g, kit), rates: rates(g, kit), rows: [], fx: g.fx,
});
/** 결과 카드 · 글 — full = 확률표까지(보상으로 바로 나온 것 — 비용이 있는 것은 열린 카드에 이미 있어요) */
export function doneCard(g: GachaDef, s: Pick<Sheet, "id" | "name">, got: readonly Drawn[], kit: Kit, full: boolean): { card: GachaCard; text: string } {
  const card: GachaCard = { v: 1, t: "gacha", st: "done", table: g.id, name: g.n, n: got.length, place: "", who: [{ id: s.id, n: s.name }], cost: "", sure: full ? sureOf(g, kit) : null, rates: full ? rates(g, kit) : [], rows: drawRows(got, kit), fx: g.fx };
  return { card, text: got.length === 1 ? UT.line.draw(g.n, s.name, UT.draw.item(got[0]!.it.n, got[0]!.c)) : UT.line.drawMany(g.n, s.name, got.length) };
}
/** 한 사람이 n번 뽑아요(비용은 이미 낸 한 벌로) — 결과 카드와 〈받을 것〉 줄까지 */
export function drawOne(b: Board, kit: Kit, g: GachaDef, s: Sheet, n: number, full: boolean): boolean {
  const got = draw(s, g, n, kit);
  if (!got) return false;
  b.sheets.set(s.id, got.s);
  const { card, text } = doneCard(g, s, got.got, kit, full);
  emit(b, kit, { room: b.room, kind: "gacha", scope: "room", to: [], by: null, name: "", text, card });
  for (const [item, k] of got.kept) sys1(b, kit, "chars", TT.line.kept(s.name, kit.item(item)?.n ?? got.got.find((x) => x.it.id === item)!.it.n, k), [s.id]);
  return true;
}
/** [뽑기] 블록 — 정해진 사람들에게 */
export function drawFor(b: Board, kit: Kit, run: Run, block: string, v: DrawV, who: readonly string[], pick: GiveCard | null): void {
  const h = hand(b, kit, run, block);
  const people = who.flatMap((id) => { const s = b.sheets.get(id); return s?.alive ? [s] : []; });
  if (pick) h.card({ ...pick, st: "done", cands: [], rows: people.map((s) => ({ id: s.id, n: s.name, t: "" })) }, pick.head);
  const no = drawOff(b, kit, v.table);
  if (no) return h.note(no);
  const g = kit.gacha!(v.table)!;
  if (g.cost !== "reward") {
    const card = openCard(g, v.n, people.map((s) => ({ id: s.id, n: s.name })), b.place ?? "", b.coin, kit);
    if (people.length) emit(b, kit, { room: b.room, kind: "gacha", scope: "room", to: [], by: null, name: "", text: UT.line.open(g.n), card });
    return;
  }
  for (const s of people) drawOne(b, kit, g, s, v.n, true);
}
