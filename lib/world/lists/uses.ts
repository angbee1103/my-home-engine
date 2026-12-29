/**
 * 무엇이 무엇을 쓰나(W9-②-나 확인 뒤 고침) — 지우기 · 빼기를 누른 자리에서 바로 알려 주려고, 화면이 "아직 저장 안 한 고침"까지 같은 셈으로 봐요.
 * 목록 설정(분류 · 희귀도 · 게시판)의 한 줄은 `cats:c1` `rars:r1` `boards:b1`로 가리켜요. 서버의 셈(server/lists.ts `cfgRefs`)과 짝이에요.
 */
import type { ListKind } from "../keys";
import type { Raw } from "./spec";
import type { ListUse, ListUses } from "./types";

export const ROW_KEYS = ["cats", "rars", "boards"] as const;
export type RowKey = (typeof ROW_KEYS)[number];
export type RowRef = { k: RowKey; id: string };
const ROW = /^(cats|rars|boards):([A-Za-z0-9_-]{1,40})$/;
export const rowAt = (r: RowRef): string => `${r.k}:${r.id}`;
export function rowRef(raw: unknown): RowRef | null {
  const m = typeof raw === "string" ? ROW.exec(raw) : null;
  return m ? { k: m[1] as RowKey, id: m[2]! } : null;
}

/** 내용 묶음 어딘가에 { kind: "cat", ref: 분류 }인 줄(드롭 · 탐색 표) */
const catLine = (x: unknown, id: string): boolean =>
  Array.isArray(x) ? x.some((v) => catLine(v, id)) : !!x && typeof x === "object" && (((x as Raw).kind === "cat" && (x as Raw).ref === id) || Object.values(x).some((v) => catLine(v, id)));

/** 이 항목(kind · d)이 그것(항목 번호나 `boards:b1`)을 쓰나 */
export function usesIt(at: string, kind: ListKind, d: Raw): boolean {
  const r = rowRef(at);
  if (!r) return JSON.stringify(d).includes(`"${at}"`);
  if (r.k === "boards") return kind === "quest" && d.from === "board" && d.board === r.id;
  if (r.k === "rars") return (kind === "item" && d.rar === r.id) || (kind === "gacha" && d.ceilR === r.id);
  return (kind === "item" && d.cat === r.id) || JSON.stringify(d).includes(`"cat:${r.id}"`) || ((kind === "enemy" || kind === "explore") && catLine(d, r.id));
}

type Edited = { now: { id: string; kind: ListKind; n: string; d: Raw }; del?: true };
/** 저장된 쓰는 곳(got)에 화면의 고침을 얹어요 — 떼어 냈거나 지우기로 한 항목은 빼고, 새로 쓰게 된 항목은 더해요 */
export function usesNow(at: string, got: ListUses | null, edits: readonly Edited[]): ListUses {
  const mine = new Map(edits.filter((e) => e.now.id !== at).map((e) => [e.now.id, e]));
  const uses = (e: Edited) => !e.del && usesIt(at, e.now.kind, e.now.d);
  const saved = got?.refs ?? [];
  const left = saved.filter((u) => u.at !== "list" || !mine.has(u.id) || uses(mine.get(u.id)!));
  const more: ListUse[] = [...mine.values()].filter((e) => uses(e) && !saved.some((u) => u.at === "list" && u.id === e.now.id)).map((e) => ({ at: "list", kind: e.now.kind, id: e.now.id, n: e.now.n }));
  return { refs: [...left, ...more], n: (got?.n ?? 0) - (saved.length - left.length) + more.length, held: got?.held ?? 0, run: got?.run ?? 0 };
}
