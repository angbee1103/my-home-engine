/**
 * 뽑기 표(목록 "뽑기 표" · 시스템 "뽑기" — W7-⑤ · 기획서 10장 · 시안 11-3 `KD.ga` · D11-W7-5). 서버(엔진 · 문) · 연습실이 같은 모양을 써요.
 *
 * ★ 열쇠(배포 뒤 못 바꿔요) — 시안의 칸 이름 그대로:
 *   autoW(희귀도로 가중치 자동) · rows[{ i, c, w }](i = 아이템 번호 · `cat:분류`) · cost(coin 화폐 · item 아이템 · reward 블록 보상으로만) · costN · costI · costIN · ceil(천장 켬) · ceilN(N번 안에) · ceilR(이 희귀도 이상) · fx(상자가 열리는 연출)
 */
import { GACHA as G } from "./limits";
import { lineText } from "./text-clean";

export const GACHA_COST = ["coin", "item", "reward"] as const;
export type GachaCost = (typeof GACHA_COST)[number];
export type GachaRow = { i: string; c: number; w: number };
export type GachaDef = { id: string; n: string; autoW: boolean; rows: GachaRow[]; cost: GachaCost; costN: number; costI: string; costIN: number; ceil: boolean; ceilN: number; ceilR: string; fx: boolean; hidden: boolean };

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const REF = /^(cat:)?[A-Za-z0-9_-]{1,64}$/;
type Raw = Record<string, unknown>;
const obj = (x: unknown): Raw => (x && typeof x === "object" && !Array.isArray(x) ? (x as Raw) : {});
const num = (x: unknown, r: { min: number; max: number }, d: number): number => {
  const n = typeof x === "string" && x.trim() !== "" ? Number(x) : x;
  return typeof n === "number" && Number.isFinite(n) ? Math.min(r.max, Math.max(r.min, Math.round(n))) : d;
};
const id = (x: unknown): string => (typeof x === "string" && ID.test(x) ? x : "");

/** 저장된 뽑기 표 하나(목록 줄의 번호 · 이름 + data) — 아이템을 안 고른 "아이템 비용"은 보상으로만 쓰는 표로(공짜로 뽑히지 않게 GM이 고칠 때까지 못 뽑아요: cost item + costI 빈 글) */
export function readGacha(gid: string, name: string, raw: unknown, hidden = false): GachaDef {
  const d = obj(raw);
  const rows = (Array.isArray(d.rows) ? d.rows.slice(0, G.rows).map(obj) : []).flatMap((r) => (typeof r.i === "string" && REF.test(r.i) ? [{ i: r.i, c: num(r.c, G.c, 1), w: num(r.w, G.w, 1) }] : []));
  const n = typeof name === "string" ? (lineText(name, G.name) ?? lineText([...name].slice(0, G.name).join(""), G.name) ?? "") : "";
  return {
    id: gid, n, autoW: d.autoW === true, rows, cost: (GACHA_COST as readonly unknown[]).includes(d.cost) ? (d.cost as GachaCost) : "reward", costN: num(d.costN, G.costN, 100), costI: id(d.costI), costIN: num(d.costIN, G.costIN, 1),
    ceil: d.ceil === true, ceilN: num(d.ceilN, G.ceilN, 50), ceilR: id(d.ceilR), fx: d.fx !== false, hidden,
  };
}
/** 뽑기 표가 가리키는 아이템 · 분류(판에 그 물건의 정의를 같이 실으려고) */
export const gachaRefs = (g: Pick<GachaDef, "rows" | "costI">): { items: string[]; cats: string[] } => ({
  items: [...g.rows.filter((r) => !r.i.startsWith("cat:")).map((r) => r.i), ...(g.costI ? [g.costI] : [])],
  cats: g.rows.filter((r) => r.i.startsWith("cat:")).map((r) => r.i.slice(4)),
});
