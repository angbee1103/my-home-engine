/**
 * 뽑기(W7-⑤ · 기획서 10장 · 시안 World-Cards "뽑기" · D11-W7-4 6장 · D11-W7-5) — 한 벌(Sheet)과 표만 읽고 바꿔요. 주사위는 kit.roll 하나로.
 *
 * - 나올 수 있는 것을 **물건 하나하나의 몫**으로 펴서 뽑아요: 아이템 줄 = 가중치(자동이면 희귀도의 가중치) / 분류 전체 줄 = 줄의 가중치를 그 분류의 물건들이 희귀도 가중치로 나눠 가짐(자동이면 물건마다 희귀도 가중치 — 시안의 두 안내).
 * - 숨긴 아이템 · 없는 아이템은 안 나와요(상점과 같게).
 * - "좋은 결과 +%"(효과 `gacha_luck`)는 **이 표에서 가장 흔한 희귀도가 아닌 것**의 몫을 그만큼 올려요. 장식용 확률표에는 원래 확률을 보여 줘요.
 * - 천장: 고른 희귀도 이상이 안 나온 채로 N번째가 되면 그 희귀도 이상에서만 뽑아요. 나오면 0부터 다시.
 */
import { GACHA } from "../limits";
import type { GachaDef } from "../gacha";
import { UT } from "../textBond";
import { RG } from "../textRig";
import { rigPick } from "./rig";
import { payable, takeOpen } from "./quest";
import { sumOf, spendNext } from "./sheet";
import { grant } from "./trade";
import type { ItemDef, Kit, Sheet } from "./types";

export type Cand = { row: number; it: ItemDef; c: number; w: number; r: number };
const rarAt = (kit: Kit, id: string): number => (kit.rars ?? []).findIndex((r) => r.id === id);
const rarW = (kit: Kit, id: string): number => Math.max(0, kit.rars?.[rarAt(kit, id)]?.w ?? 0);

/** 나올 수 있는 것 전부와 그 몫(더해서 1이 아니어도 돼요) */
export function pool(g: Pick<GachaDef, "autoW" | "rows">, kit: Kit): Cand[] {
  return g.rows.flatMap((r, row): Cand[] => {
    if (!r.i.startsWith("cat:")) {
      const it = kit.item(r.i);
      return it && !kit.hides?.(it.id) ? [{ row, it, c: r.c, w: g.autoW ? rarW(kit, it.rar) : r.w, r: rarAt(kit, it.rar) }] : [];
    }
    const list = kit.itemsOf?.(r.i.slice(4)) ?? [];
    const sum = list.reduce((a, it) => a + rarW(kit, it.rar), 0);
    return list.map((it) => {
      const v = rarW(kit, it.rar);
      return { row, it, c: r.c, w: g.autoW ? v : sum > 0 ? (r.w * v) / sum : r.w / list.length, r: rarAt(kit, it.rar) };
    });
  }).filter((x) => x.w > 0);
}
/** 그 분류의 아이템 하나 — 희귀도 가중치대로(모두 0이면 고르게). 비어 있으면 없음(적의 드롭 · 탐색 표의 "분류 전체") */
export function oneOfCat(kit: Kit, cat: string): ItemDef | undefined {
  const list = kit.itemsOf?.(cat) ?? [];
  if (!list.length) return undefined;
  const w = list.map((it) => rarW(kit, it.rar));
  const all = w.some((x) => x > 0) ? w : w.map(() => 1);
  const sum = all.reduce((a, x) => a + x, 0);
  let at = ((kit.roll(1, GACHA.parts) - 0.5) / GACHA.parts) * sum;
  return list.find((_, i) => (at -= all[i]!) <= 0) ?? list[list.length - 1];
}
/** 확률표 — 줄마다 한 줄(분류 전체는 그 분류 이름만 · 무엇이 들었는지는 안 알려요 — Y144). p = %(소수 둘째 자리까지) */
export type Rate = { n: string; c: number; r: string; k: string; p: number };
export function rates(g: GachaDef, kit: Kit): Rate[] {
  const all = pool(g, kit);
  const sum = all.reduce((a, x) => a + x.w, 0);
  if (sum <= 0) return [];
  return g.rows.flatMap((r, row): Rate[] => {
    const of = all.filter((x) => x.row === row);
    if (!of.length) return [];
    const p = Math.round((of.reduce((a, x) => a + x.w, 0) / sum) * 10_000) / 100;
    const cat = r.i.startsWith("cat:");
    const rar = cat ? undefined : kit.rars?.[of[0]!.r];
    return [{ n: cat ? UT.draw.cat(kit.catName?.(r.i.slice(4)) ?? "") : of[0]!.it.n, c: r.c, r: rar?.n ?? "", k: rar?.c ?? "", p }];
  });
}
/** 천장이 실제로 도는 표인가 — 고른 희귀도 이상이 표에 있어야 해요 */
export function ceiling(g: GachaDef, kit: Kit, all: readonly Cand[] = pool(g, kit)): { n: number; r: number } | null {
  const r = g.ceil ? rarAt(kit, g.ceilR) : -1;
  return r >= 0 && all.some((x) => x.r >= r) ? { n: g.ceilN, r } : null;
}
/** 천장까지 몇 번 남았나(이번 것까지 — 1이면 다음 한 번이 꼭) */
export const pityLeft = (g: GachaDef, s: Pick<Sheet, "pity">, kit: Kit): number | null => {
  const c = ceiling(g, kit);
  return c ? Math.max(1, c.n - (s.pity?.[g.id] ?? 0)) : null;
};

export function choose(list: readonly Cand[], kit: Kit): Cand {
  // 시험 플레이면 무엇이 나올지 고를 수 있어요(engine/rig.ts — 서버에는 없어요)
  if (kit.rig) {
    const rows = list.map((x) => ({ t: UT.draw.item(x.it.n, x.c), w: x.w }));
    let r = rigPick(kit, "draw", RG.draw, rows, ((kit.roll(1, GACHA.parts) - 0.5) / GACHA.parts) * rows.reduce((a, x) => a + x.w, 0));
    return list.find((x) => (r -= x.w) <= 1e-9) ?? list[list.length - 1]!;
  }
  const sum = list.reduce((a, x) => a + x.w, 0);
  let at = ((kit.roll(1, GACHA.parts) - 0.5) / GACHA.parts) * sum;
  return list.find((x) => (at -= x.w) <= 0) ?? list[list.length - 1]!;
}
export type Drawn = { it: ItemDef; c: number; r: number };
/** n번 뽑아요 — 물건을 넣고 천장을 세고 "다음 한 번" 효과를 써요. 비용은 payDraw가 먼저. kept = 가방이 가득 차 〈받을 것〉에 맡긴 것 */
export function draw(s0: Sheet, g: GachaDef, n: number, kit: Kit): { s: Sheet; got: Drawn[]; kept: Map<string, number> } | null {
  const all = pool(g, kit);
  if (!all.length) return null;
  const low = Math.min(...all.map((x) => x.r));
  const luck = Math.max(0, sumOf(s0, kit, "gacha_luck").p);
  const list = luck ? all.map((x) => (x.r > low ? { ...x, w: x.w * (1 + luck / 100) } : x)) : all;
  const top = ceiling(g, kit, all);
  const sure = top ? list.filter((x) => x.r >= top.r) : [];
  let pity = s0.pity?.[g.id] ?? 0;
  let s = s0;
  const got: Drawn[] = [];
  const kept = new Map<string, number>();
  for (let i = 0; i < n; i++) {
    const x = choose(top && pity + 1 >= top.n ? sure : list, kit);
    if (top) pity = x.r >= top.r ? 0 : pity + 1;
    got.push({ it: x.it, c: x.c, r: x.r });
    const put = grant(s, x.it, x.c, kit, "gacha");
    s = put.s;
    if (put.kept) kept.set(x.it.id, (kept.get(x.it.id) ?? 0) + put.kept);
  }
  // 몇 장을 뽑든 한 번 뽑기 = 한 번 쓴 것
  s = spendNext(s, kit, "gacha_luck");
  if (top && pity !== (s.pity?.[g.id] ?? 0)) s = { ...s, pity: { ...(s.pity ?? {}), [g.id]: pity } };
  return { s, got, kept };
}

/** n번 뽑는 비용을 낸 한 벌 · 모자라면 null(공짜인 표는 그대로) */
export function payDraw(s: Sheet, g: GachaDef, n: number, kit: Kit): Sheet | null {
  if (g.cost === "coin") return s.money >= g.costN * n ? { ...s, money: s.money - g.costN * n } : null;
  if (g.cost === "item") return g.costI && payable(s, g.costI, kit) >= g.costIN * n ? takeOpen(s, g.costI, g.costIN * n) : null;
  return s;
}
/** 비용의 글(공짜면 빈 글) */
export const costText = (g: GachaDef, n: number, coin: string, kit: Kit): string =>
  g.cost === "coin" ? UT.draw.coin(g.costN * n, coin) : g.cost === "item" ? UT.draw.item(kit.item(g.costI)?.n ?? UT.draw.noItem, g.costIN * n) : "";
/** 카드에 보일 결과 줄 — 많이 뽑으면(GACHA.merge) 같은 것끼리 묶어요(희귀한 것부터) */
export type DrawRow = { n: string; c: number; r: string; k: string; t: number };
export function drawRows(got: readonly Drawn[], kit: Kit): DrawRow[] {
  const one = (x: Drawn): DrawRow => ({ n: x.it.n, c: x.c, r: kit.rars?.[x.r]?.n ?? "", k: kit.rars?.[x.r]?.c ?? "", t: 1 });
  if (got.length <= GACHA.merge) return got.map(one);
  const by = new Map<string, { x: Drawn; t: number }>();
  for (const x of got) { const k = `${x.it.id}:${x.c}`; const o = by.get(k); if (o) o.t++; else by.set(k, { x, t: 1 }); }
  return [...by.values()].sort((a, b) => b.x.r - a.x.r || b.t - a.t).map(({ x, t }) => ({ ...one(x), t }));
}
