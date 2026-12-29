/**
 * 탐색 표(목록 "탐색 표" — W9-②-나 · 시안 11-3 `KD.ex` · 09-3 "표는 무엇이 나오나만, 흐름은 블록"). 서버(엔진 · 문) · 목록 관리 · 연습실이 같은 모양을 써요.
 *
 * ★ 열쇠(배포 뒤 못 바꿔요 · D11-W9-2 4장): byTz(시간대마다 다른 표) · rows[줄] · rowsT[[줄…]…](시간대 차례대로 — 비운 시간대는 rows) ·
 *   줄 = { kind(item 아이템 · cat 분류 전체), ref(번호), min, max, w(비율 — 합이 100이 아니어도 돼요) }. 적의 드롭 줄과 같은 모양(확률 대신 비율).
 * 줄 · 비율은 참여자에게 안 가요 — 뽑힌 결과만(Y195).
 */
import { EXPLORE as X } from "./limits";
import { lineText } from "./text-clean";

export const EXPLORE_KINDS = ["item", "cat"] as const;
export type ExploreRow = { kind: (typeof EXPLORE_KINDS)[number]; ref: string; min: number; max: number; w: number };
export type ExploreDef = { id: string; n: string; byTz: boolean; rows: ExploreRow[]; rowsT: ExploreRow[][]; hidden: boolean };

const ID = /^[A-Za-z0-9_-]{1,64}$/;
type Raw = Record<string, unknown>;
const obj = (x: unknown): Raw => (x && typeof x === "object" && !Array.isArray(x) ? (x as Raw) : {});
const num = (x: unknown, r: { min: number; max: number }, d: number): number => {
  const n = typeof x === "string" && x.trim() !== "" ? Number(x) : x;
  return typeof n === "number" && Number.isFinite(n) ? Math.min(r.max, Math.max(r.min, Math.round(n))) : d;
};
/** 줄 — 가리키는 것이 없는 줄은 버리고, 최소 > 최대면 바꿔 읽어요(드롭 줄과 같게) */
const rowsOf = (x: unknown): ExploreRow[] =>
  (Array.isArray(x) ? x.slice(0, X.rows).map(obj) : []).flatMap((r): ExploreRow[] => {
    const kind = EXPLORE_KINDS.find((k) => k === r.kind);
    if (!kind || typeof r.ref !== "string" || !ID.test(r.ref)) return [];
    const [a, b] = [num(r.min, X.n, 1), num(r.max, X.n, num(r.min, X.n, 1))];
    return [{ kind, ref: r.ref, min: Math.min(a, b), max: Math.max(a, b), w: num(r.w, X.w, 1) }];
  });

/** 저장된 탐색 표 하나를 읽어요(목록 줄의 번호 · 이름 + data) */
export function readExplore(id: string, name: string, raw: unknown, hidden = false): ExploreDef {
  const d = obj(raw);
  const n = typeof name === "string" ? (lineText(name, X.name) ?? lineText([...name].slice(0, X.name).join(""), X.name) ?? "") : "";
  return { id, n, byTz: d.byTz === true, rows: rowsOf(d.rows), rowsT: (Array.isArray(d.rowsT) ? d.rowsT.slice(0, X.tz) : []).map(rowsOf), hidden };
}
/** 지금 쓸 줄들 — 시간대마다인 표면 그 방의 시간대 것(시간대를 끈 세계 · 비운 시간대면 기본 표) */
export function exploreRows(d: ExploreDef, tz: number | null): readonly ExploreRow[] {
  const own = d.byTz && tz !== null ? d.rowsT[tz] : undefined;
  return own?.length ? own : d.rows;
}
/** 표가 가리키는 아이템 · 분류(판에 그 물건의 정의를 같이 실으려고) */
export function exploreRefs(d: Pick<ExploreDef, "rows" | "rowsT">): { items: string[]; cats: string[] } {
  const all = [...d.rows, ...d.rowsT.flat()];
  return { items: all.filter((r) => r.kind === "item").map((r) => r.ref), cats: all.filter((r) => r.kind === "cat").map((r) => r.ref) };
}
