/** 목록 항목에 붙은 그림들(W9-②-나) — 대표 그림(pic) · 단계마다(펫 · 키울 것의 stages[].p) · 표정마다(MPC의 faces[].p). 붙이기 · 뒷정리 · 복제가 이 하나를 같이 써요 */
import type { Frame } from "../fit";
import type { ListKind } from "../keys";
import type { Raw } from "./spec";

/** 보이는 자리의 모양이 정해진 그림 — 장비칸 4:3 · 전투와 추격 카드 16:9 · 말하는 얼굴 1:1. 나머지는 GM이 모양까지 골라요 */
export const FRAME: Partial<Record<ListKind, Frame>> = { item: "std", enemy: "wide", tracker: "wide", mpc: "sq" };

const IN = ["stages", "faces"] as const;
const rows = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
const p = (x: unknown): unknown => (x && typeof x === "object" ? (x as Raw).p : null);
/** 어느 칸의 그림인지와 함께 */
export function picsOf(d: Raw): { k: string; file: string }[] {
  const out: { k: string; file: string }[] = typeof d.pic === "string" && d.pic ? [{ k: "pic", file: d.pic }] : [];
  for (const k of IN) for (const r of rows(d[k])) if (typeof p(r) === "string" && p(r)) out.push({ k, file: p(r) as string });
  return out;
}
/** 그림만 뺀 사본 — 그림은 그 항목에만 붙어서 복제할 때 같이 안 가요 */
export function noPics(d: Raw): Raw {
  const { pic_fit: _f, ...rest } = d;
  void _f;
  const out: Raw = "pic" in d ? { ...rest, pic: null } : rest;
  for (const k of IN) if (Array.isArray(d[k])) out[k] = rows(d[k]).map((r) => (r && typeof r === "object" && "p" in r ? Object.fromEntries(Object.entries({ ...r, p: null }).filter(([x]) => x !== "p_fit")) : r));
  return out;
}
