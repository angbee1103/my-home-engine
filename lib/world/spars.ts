/**
 * 대련(시스템 "대련" — W8-③-나 · 기획서 8장 · 시안 World-Battle "대련" · World-Set · D11-W8-3 1-3 · 2장 ④ ⑤ · 3장). 서버(엔진 · 문)와 화면이 같은 함수를 써요.
 *
 * - ★ 열쇠(배포 뒤 못 바꿔요): 세계 규칙 `rules.spar` = real(실제 상태로 하기) · dare(걸기) · down(실제 상태로 쓰러지면: faint 기절 · 체력 1 / rule 사망 · 변이 규칙대로) ·
 *   day(하루 횟수 · 0 = 무제한) · act(쓰는 행동 횟수의 종류 · 빈 글 = 안 씀) · actN · bond(오르는 유대 · 0 = 안 오름)
 * - 걸린 것은 가방과 지갑에서 빼지 않고 잠가만 둬요(표 `w_spar_offers` — 교환과 같은 길).
 */
import { ACTS } from "./engine/effects";
import type { ActKind } from "./engine/acts";
import { BAG, SPAR as S } from "./limits";
import { lineText } from "./text-clean";

export const SPAR_DOWN = ["faint", "rule"] as const;
export type SparSet = { real: boolean; dare: boolean; down: (typeof SPAR_DOWN)[number]; day: number; act: ActKind | ""; actN: number; bond: number };
export const SPAR_SET_0: SparSet = { real: true, dare: true, down: "faint", day: 0, act: "", actN: 1, bond: 0 };
type Raw = Record<string, unknown>;
const obj = (x: unknown): Raw => (x && typeof x === "object" && !Array.isArray(x) ? (x as Raw) : {});
const int = (x: unknown, r: { min: number; max: number }): x is number => typeof x === "number" && Number.isInteger(x) && x >= r.min && x <= r.max;
/** 저장 검사 — 모르는 칸이 있거나 하나라도 틀리면 null */
export function checkSparSet(raw: unknown): SparSet | null {
  const r = obj(raw);
  if (Object.keys(r).sort().join() !== Object.keys(SPAR_SET_0).sort().join()) return null;
  if (typeof r.real !== "boolean" || typeof r.dare !== "boolean" || !(SPAR_DOWN as readonly unknown[]).includes(r.down)) return null;
  if (!int(r.day, S.day) || !int(r.actN, S.actN) || !int(r.bond, S.bond) || !(r.act === "" || (ACTS as readonly unknown[]).includes(r.act))) return null;
  return { real: r.real, dare: r.dare, down: r.down as SparSet["down"], day: r.day, act: r.act as SparSet["act"], actN: r.actN, bond: r.bond };
}
/** 저장된 규칙 묶음에서 — 없거나 틀리면 처음 값 */
export const sparSetOf = (rules: unknown): SparSet => checkSparSet(obj(rules).spar) ?? SPAR_SET_0;

/** 걸겠다고 보낸 것 — 가방 줄 하나와 개수 · 돈 */
export type SparWant = { i: { row: string; c: number } | null; coin: number };
/** 걸린 것 — n = 물건 이름(카드에 적어요) */
export type SparBet = { i: { row: string; n: string; c: number } | null; coin: number };
export const NO_BET: SparBet = { i: null, coin: 0 };
const ID = /^[A-Za-z0-9_-]{1,120}$/;
/** 모양만 — 가졌나 · 걸 수 있나는 서버가(engine/sparAsk.ts). 틀리면 null */
export function readWant(raw: unknown): SparWant | null {
  if (raw === undefined || raw === null) return { i: null, coin: 0 };
  const r = obj(raw);
  const i = r.i ?? null;
  const o = obj(i);
  if (i !== null && !(typeof o.row === "string" && ID.test(o.row) && int(o.c, { min: 1, max: 999 }))) return null;
  const coin = r.coin ?? 0;
  return int(coin, { min: 0, max: BAG.moneyMax }) && coin % S.coin === 0 ? { i: i === null ? null : { row: o.row as string, c: o.c as number }, coin } : null;
}
/** 신청 — real 실제 상태로 · max 턴 수(0 = 없음) · memo 설명 글 · bet 내가 거는 것 */
export type SparAskIn = { real: boolean; max: number; memo: string; bet: SparWant };
export function readSparAsk(raw: unknown): SparAskIn | null {
  const r = obj(raw);
  const bet = readWant(r.bet);
  const memo = typeof r.memo === "string" ? lineText(r.memo, S.memo) : r.memo === undefined ? "" : null;
  return typeof r.real === "boolean" && int(r.max, S.max) && bet && memo !== null ? { real: r.real, max: r.max, memo, bet } : null;
}
/** 걸 수 있는 돈의 끝(눈금에 맞게) */
export const coinMax = (money: number): number => Math.max(0, Math.floor(money / S.coin) * S.coin);
