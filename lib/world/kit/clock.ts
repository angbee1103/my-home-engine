/** 세계의 흐르는 시계 · 생존 게이지 목록(W7-④). 서버와 시험 플레이가 같이 써요 */
import { splitZero } from "../engine/lively";
import type { GaugeUse } from "../engine/types";
import type { EffectWorld } from "../engine/valid";
import { GAUGE } from "../limits";
import { readGauge } from "../pets";
import type { Raw } from "./raw";

const msOr = (v: unknown): number | null => (v === null || v === undefined ? null : v instanceof Date ? v.getTime() : new Date(String(v)).getTime());

/** 세계의 흐르는 시계 — 쉬는 중 · 준비 중 · 완결이면 멈춰 있어요. 멈춘 때를 모르면(그 앞에 멈춘 세계) 지금부터만 세요 */
export type Clock = { flow: number; dayN: number; from: number };
export function clockOf(r: Raw | undefined, now: Date): Clock {
  const rest = Number(r?.rest_ms ?? 0);
  const live = r?.status === "live";
  const at = msOr(r?.rest_at);
  const flow = (live || at === null ? now.getTime() : at) - rest;
  const from = live || at !== null ? (msOr(r?.live_from) ?? 0) : flow;
  return { flow, dayN: Number(r?.day_n ?? 0), from };
}
/** 게이지 목록(숨기지 않은 것 · 목록의 차례) — 0이 되면 나는 효과를 갈라서 */
export const gaugeUses = (rows: readonly Raw[], seen: EffectWorld): GaugeUse[] =>
  rows.slice(0, GAUGE.max).map((r) => { const g = readGauge(r.id as string, r.name as string, r.data); return { ...g, ...splitZero(g.zeroE, seen) }; });
