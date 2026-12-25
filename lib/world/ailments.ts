/**
 * 상태이상(목록 "상태이상" — W8-①-나 · 기획서 11장 · 시안 11-3 `KD.ai` · D11-W8-1b 4장). 서버(엔진 · 문) · 연습실이 같은 모양을 써요.
 *
 * - ★ 열쇠(배포 뒤 못 바꿔요) — 시안의 칸 이름 그대로: mark(표시 글자) · d(설명) · dur(turn N턴 · hour 실제 N시간 · cure 풀 때까지) · durN · auto(저절로 풀릴 확률 %) ·
 *   stack(또 걸리면: up 세짐 · time 시간만 늘어남 · no 안 겹침) · tick(효과 나는 때: turn 매 턴 · min 실제 N분마다) · tickN · eff(효과) · cureI[{ i }](푸는 아이템 — 번호 · `cat:분류`) · cureA(푸는 행동 — 보여 주는 글)
 *   `stackN`(세짐이면 최대 몇 겹)만 시안에 없어서 더했어요(확정 2026-12-26 · D11-W8-1b 2장 ②).
 * - 틀린 줄은 버리고 범위를 넘는 수는 잘라요. 효과의 검사(세계의 스탯이 있나)는 쓸 때 엔진이 해요(게이지 · 펫과 같게).
 */
import { AIL as A } from "./limits";
import { lineText } from "./text-clean";

export const AIL_DUR = ["turn", "hour", "cure"] as const;
export const AIL_STACK = ["up", "time", "no"] as const;
export const AIL_TICK = ["turn", "min"] as const;
export type AilDef = {
  id: string; n: string; mark: string; d: string; dur: (typeof AIL_DUR)[number]; durN: number; auto: number; stack: (typeof AIL_STACK)[number]; stackN: number;
  tick: (typeof AIL_TICK)[number]; tickN: number; eff: unknown[]; cureI: { i: string }[]; cureA: string; hidden: boolean;
};
const REF = /^(cat:)?[A-Za-z0-9_-]{1,64}$/;
type Raw = Record<string, unknown>;
const obj = (x: unknown): Raw => (x && typeof x === "object" && !Array.isArray(x) ? (x as Raw) : {});
const one = <T extends string>(x: unknown, list: readonly T[], d: T): T => ((list as readonly unknown[]).includes(x) ? (x as T) : d);
const num = (x: unknown, r: { min: number; max: number }, d: number): number => {
  const n = typeof x === "string" && x.trim() !== "" ? Number(x) : x;
  return typeof n === "number" && Number.isFinite(n) ? Math.min(r.max, Math.max(r.min, Math.round(n))) : d;
};
const text = (x: unknown, max: number): string => (typeof x === "string" ? (lineText(x, max) ?? lineText([...x].slice(0, max).join(""), max) ?? "") : "");

/** 저장된 상태이상 하나를 읽어요(목록 줄의 번호 · 이름 + data) */
export function readAil(id: string, name: string, raw: unknown, hidden = false): AilDef {
  const d = obj(raw);
  const cureI: AilDef["cureI"] = [];
  for (const c of (Array.isArray(d.cureI) ? d.cureI.slice(0, A.cure) : []).map(obj)) if (typeof c.i === "string" && REF.test(c.i) && !cureI.some((x) => x.i === c.i)) cureI.push({ i: c.i });
  const n = text(name, A.name);
  return {
    id, n, mark: text(d.mark, A.mark) || [...n].slice(0, 1).join(""), d: text(d.d, A.d), dur: one(d.dur, AIL_DUR, "turn"), durN: num(d.durN, A.durN, A.durN0), auto: num(d.auto, A.auto, 0),
    stack: one(d.stack, AIL_STACK, "time"), stackN: num(d.stackN, A.stackN, A.stackN0), tick: one(d.tick, AIL_TICK, "turn"), tickN: num(d.tickN, A.tickN, A.tickN0),
    eff: Array.isArray(d.eff) ? d.eff.slice(0, A.eff) : [], cureI, cureA: text(d.cureA, A.act), hidden,
  };
}
/** 그 아이템이 이 상태이상을 푸나(아이템 번호 · 분류 전체) */
export const curedBy = (a: Pick<AilDef, "cureI">, it: { id: string; cat: string }): boolean => a.cureI.some((c) => c.i === it.id || c.i === `cat:${it.cat}`);
