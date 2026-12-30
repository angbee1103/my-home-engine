/**
 * 효과 한 줄의 검사(W3-① · D6b 5-6 · 22장 E `valid_effect`) — 화면 저장 · 표 붙여넣기 · 세계관 파일 · 백업이 **모두 이 함수 하나**를 지나요.
 * 시안의 `efLogic` · `durIds` · `pcErr`과 같은 규칙이에요. 통과하면 정해진 칸만 남긴 효과, 아니면 틀린 까닭들.
 */
import { BARS, type BarKey, type ItemWhen } from "../keys";
import { EFFECT as L } from "../limits";
import { ACTS, ALL_GAUGES, BLOCK_PICKS, EFFECT_CONDS, FOE_ONLY, NO_MINUS, NO_TURN, PART_KINDS, PART_WHO, TARGETS, durationsOf, foeOk, isEffect, isFoe, pickOf, unitOf, type EffectCtx, type EffectKey, type EffectPick } from "./effects";
import type { Effect, Part } from "./types";

export type EffectFault =
  | "kind" /** 모르는 효과 */
  | "ctx" /** 이 자리에 못 넣는 효과 */
  | "off" /** 꺼진 상태 · 세계 방식과 안 맞는 효과 */
  | "pick" /** 무엇에 걸지 안 고름 · 없는 것을 고름 */
  | "target" /** 이 자리에 안 맞는 대상 */
  | "foe" /** 적에게는 걸 수 없는 효과(제작 · 상점 …)를 적에게 */
  | "foe_only" /** 적에게만 되는 효과를 나 · 아군에게 */
  | "tgn" /** 몇 명까지 · 몇 마리가 틀림 */
  | "minus" /** 빼기가 안 먹는 효과를 빼기로 */
  | "dice" /** (저장할 때) 늘 붙어 있는 효과에 주사위 */
  | "foe_when" /** 적에게 쓰려면 전투 중에만 쓰는 아이템 */
  | "self_revive" /** 부활을 "나"에게 */
  | "self_cover" /** 대신 맞기를 "나"에게 */
  | "self_ail" /** 자기 자신을 다시 거는 상태이상 */
  | "parts" /** 수치 조각이 비었거나 틀림 */
  | "unit" /** 숫자만 · %만 되는 효과 */
  | "range" /** 최소가 최대보다 큼 */
  | "dur" /** 이 자리에 안 맞는 지속 */
  | "bat_when" /** "이번 전투"는 전투 중에만 쓰는 아이템에만 */
  | "cond" /** 조건이 틀림 */
  | "pct" /** 확률이 틀림 */
  | "mix"; /** 고르는 대상이 줄마다 다름(고른 한 명 + 고른 여러 명 · 수가 다른 여러 명 — 한 벌에 하나만) */

/** 세계가 아는 것 — 고를 것이 진짜 있는지 볼 때. 안 적은 갈래는 글자 모양만 봐요(그 목록이 생기는 묶음이 채워요) */
export type EffectWorld = {
  stats: readonly { id: string }[];
  traits: readonly { id: string }[];
  bars: Record<BarKey, { on: boolean }>;
  has?: Partial<Record<EffectPick, (id: string) => boolean>>;
  /** 부활을 켠 세계인가 · 상태이상 시스템을 켰나(W8-①-나) · "끝에 닿으면 변이"인 상태가 있나(W8-②) — 안 적으면 안 봐요 */
  revive?: boolean;
  ails?: boolean;
  mutates?: boolean;
  /** 크리티컬 효과 방식 · 제작 등급을 정하는 법(안 적으면 안 봐요) */
  crit?: "x2" | "add";
  craft?: "prob" | "score";
};
/** 그 효과가 놓인 곳 — when = 쓰는 아이템의 "쓸 수 있는 때" · self = 이 효과가 든 상태이상의 번호 · save = 지금 저장하려는 것(전에 붙인 것은 그대로 읽어 주지만 새로는 못 저장하는 것까지 봐요) */
export type EffectSpot = { ctx: EffectCtx; when?: ItemWhen; self?: string; save?: boolean };

/** 말이 안 되는 조합을 보는 자리 */
const COMBO: readonly EffectCtx[] = ["item", "skill", "pet"];
const ID = /^[A-Za-z0-9_-]{1,64}$/;
const BAR_OF: Partial<Record<EffectKey, BarKey>> = { hp: "hp", pol: "pol", men: "men", pol_slow: "pol", men_slow: "men" };
const num = (x: unknown, lo: number, hi: number): number | null => (typeof x === "number" && Number.isFinite(x) && x >= lo && x <= hi ? Math.round(x * 100) / 100 : null);
const int = (x: unknown, lo: number, hi: number): number | null => (typeof x === "number" && Number.isInteger(x) && x >= lo && x <= hi ? x : null);
const obj = (x: unknown): Record<string, unknown> | null => (x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : null);

function readPart(raw: unknown, w: EffectWorld, ctx: EffectCtx): Part | null {
  const r = obj(raw);
  if (!r || (r.sign !== 1 && r.sign !== -1) || !(PART_KINDS as readonly unknown[]).includes(r.kind)) return null;
  const sign = r.sign;
  const kind = r.kind as Part["kind"];
  // 적의 공격 · 적이 거는 효과는 숫자와 주사위만(시안 `valVM`)
  if (ctx === "enemy" && kind !== "num" && kind !== "dice") return null;
  switch (kind) {
    case "num": {
      const v = num(r.v, -L.num, L.num);
      return v === null ? null : { sign, kind, v };
    }
    case "dice": {
      const v = int(r.v, L.dice.min, L.dice.max);
      return v === null || !(L.sides as readonly unknown[]).includes(r.m) ? null : { sign, kind, v, m: r.m as number };
    }
    case "stat": {
      const mul = num(r.mul ?? 1, L.mul.min, L.mul.max);
      const who = (PART_WHO as readonly unknown[]).includes(r.who ?? "me") ? ((r.who ?? "me") as Part["who"]) : null;
      return mul === null || !who || ![...w.stats, ...w.traits].some((s) => s.id === r.v) ? null : { sign, kind, v: r.v as string, mul, who };
    }
    case "bar": {
      const who = r.who === undefined || r.who === "me" ? "me" : r.who === "tg" ? "tg" : null;
      return !who || !(BARS as readonly unknown[]).includes(r.v) || !w.bars[r.v as BarKey].on ? null : { sign, kind, v: r.v as string, who };
    }
    default:
      // 받은 피해 합 · 유대(나와 대상 사이 — W7-⑤) · 적 수 — 값은 쓸 때 셈해요. 피해 합과 적 수는 전투가 생기는 W8부터
      return { sign, kind, v: 0 };
  }
}

/**
 * 이 값이 0보다 커질 수 있나 — 빼기가 안 먹는 효과(NO_MINUS)의 검사. 스탯 · 상태처럼 쓸 때 정해지는 조각은 더하기면 "커질 수 있음"으로 쳐요("−10 + 힘"은 돼요)
 */
function canPlus(parts: readonly Part[], min: number | null, max: number | null): boolean {
  const top = (p: Part): number => (p.kind === "num" ? p.sign * Number(p.v) : p.sign < 0 ? (p.kind === "dice" ? -Number(p.v) : 0) : p.kind === "dice" ? Number(p.v) * (p.m ?? 6) : p.kind === "stat" && p.mul === 0 ? 0 : Infinity);
  return Math.max(min ?? -Infinity, Math.min(max ?? Infinity, parts.reduce((a, p) => a + top(p), 0))) > 0;
}
function pickOk(kind: EffectPick, id: string, w: EffectWorld): boolean {
  if (kind === "stat") return w.stats.some((s) => s.id === id);
  if (kind === "trait") return w.traits.some((s) => s.id === id);
  if (kind === "block") return (BLOCK_PICKS as readonly string[]).includes(id);
  if (kind === "act") return (ACTS as readonly string[]).includes(id);
  if (kind === "gauge" && id === ALL_GAUGES) return true;
  return ID.test(id) && (w.has?.[kind]?.(id) ?? true);
}

/** 켜지 않은 상태 · 세계 방식과 안 맞는 효과인가(고르는 목록에서 빼고 · 서버도 거절) */
export function effectOff(k: EffectKey, w: EffectWorld): boolean {
  const bar = BAR_OF[k];
  if (bar && !w.bars[bar].on) return true;
  if (k === "revive") return w.revive === false;
  if (pickOf(k) === "ail") return w.ails === false;
  if (k === "mut_cure" || k === "mut_delay") return w.mutates === false;
  if (w.crit && (k === "crit_mult" || k === "crit_dice")) return (k === "crit_mult") !== (w.crit === "x2");
  if (w.craft && (k === "grade_prob" || k === "grade_score")) return (k === "grade_prob") !== (w.craft === "prob");
  return false;
}

export function validEffect(raw: unknown, at: EffectSpot, w: EffectWorld): { ok: true; value: Effect } | { ok: false; why: EffectFault[] } {
  const r = obj(raw);
  if (!r || !isEffect(r.k)) return { ok: false, why: ["kind"] };
  const k = r.k;
  const why = new Set<EffectFault>();
  const { ctx } = at;
  const durs = durationsOf(ctx, k);
  if (!durs.length) why.add("ctx");
  if (effectOff(k, w)) why.add("off");

  const need = pickOf(k);
  const pick = need ? (typeof r.pick === "string" ? r.pick : "") : "";
  // 게이지 · 상태이상 저항은 비워 두면 "모두"예요
  const any = need === "gauge" || k === "ail_resist" || (need === "act" && ctx === "trait");
  if (need && !(pick === "" && any) && !pickOk(need, pick, w)) why.add("pick");
  if (k === "ail_add" && at.self !== undefined && pick === at.self) why.add("self_ail");

  const tg = (TARGETS as readonly unknown[]).includes(r.tg) ? (r.tg as Effect["tg"]) : null;
  if (!tg || (ctx === "place" && tg !== "room") || ((ctx === "equip" || ctx === "mut") && tg !== "me") || (isFoe(tg) && !["item", "skill", "pet", "enemy"].includes(ctx))) why.add("target");
  else {
    if (isFoe(tg) && ctx === "item" && at.when !== "bat") why.add("foe_when");
    if (k === "revive" && tg === "me") why.add("self_revive");
    // 대신 맞아 줄 사람을 골라야 해요 — 장착 · 특성처럼 나에게만 걸리는 자리에는 못 넣어요(D11-W8-1b 5장)
    if (k === "cover" && tg === "me" && ctx !== "enemy") why.add("self_cover");
    // 고른 여러 명은 스킬과 쓰는 아이템에만(아이템은 W9-②-다부터)
    if (tg === "picks" && ctx !== "skill" && ctx !== "item") why.add("target");
    if (COMBO.includes(ctx)) {
      if (isFoe(tg) && !foeOk(k)) why.add("foe");
      if (!isFoe(tg) && FOE_ONLY.has(k)) why.add("foe_only");
    }
  }
  const tgN = tg === "foeN" ? int(r.tgN, L.foes.min, L.foes.max) : tg === "picks" ? int(r.tgN, L.picks.min, L.picks.max) : undefined;
  if (tgN === null) why.add("tgn");

  const u = unitOf(k);
  const unit = u === "p" ? "p" : u === "n" && r.unit === "p" ? "p" : "n";
  if ((u === "N" && r.unit === "p") || (u === "p" && r.unit === "n")) why.add("unit");
  let parts: Part[] = [];
  if (u !== "x") {
    const list = Array.isArray(r.parts) ? r.parts : [];
    const got = list.slice(0, L.parts).map((p) => readPart(p, w, ctx));
    if (!list.length || list.length > L.parts || got.some((p) => p === null)) why.add("parts");
    parts = got.filter((p): p is Part => p !== null);
  }
  const edge = (x: unknown): number | null | undefined => (x === null || x === undefined ? null : (num(x, -L.num, L.num) ?? undefined));
  const [min, max] = u === "x" ? [null, null] : [edge(r.min), edge(r.max)];
  if (min === undefined || max === undefined) why.add("parts");
  else if (min !== null && max !== null && min > max) why.add("range");

  if (COMBO.includes(ctx) && NO_MINUS.has(k) && parts.length && min !== undefined && max !== undefined && parts.some((p) => p.sign < 0 || (p.kind === "num" && Number(p.v) < 0)) && !canPlus(parts, min, max)) why.add("minus");

  // 전에 저장된 "제작 성공률 · 3턴" 같은 것은 "다음 3번"으로 바꿔 읽어요(D11-W7-5 12-7 ④)
  const was = r.dur === "turn" && NO_TURN.has(k) && durs.includes("next");
  const dur = was ? "next" : (durs.find((d) => d === r.dur) ?? null);
  if (durs.length && !dur) why.add("dur");
  const uses = dur === "next" ? int(was && typeof r.durN === "number" ? Math.min(r.durN, L.uses.max) : (r.durN ?? 1), L.uses.min, L.uses.max) : undefined;
  // "다음 한 번"은 durN을 안 적어요(옛 코드도 그대로 읽게)
  const durN = dur === "turn" || dur === "hour" || dur === "phour" ? int(r.durN, L.dur.min, L.dur.max) : uses === 1 ? undefined : uses;
  if (durN === null) why.add("dur");
  // 늘 붙어 있는 효과는 굴릴 때가 없어요 — 전에 붙인 것은 평균으로 읽고, 새로는 못 저장해요(M6)
  if (at.save && dur === "always" && COMBO.includes(ctx) && parts.some((p) => p.kind === "dice")) why.add("dice");
  if (dur === "bat" && ctx === "item" && at.when !== "bat") why.add("bat_when");

  const cond = (EFFECT_CONDS as readonly unknown[]).includes(r.cond ?? "none") ? ((r.cond ?? "none") as Effect["cond"]) : null;
  let condP: BarKey | undefined;
  let condV: number | string | undefined;
  if (!cond) why.add("cond");
  else if (cond === "le" || cond === "ge") {
    const v = num(r.condV, 0, L.num);
    if (v === null || !(BARS as readonly unknown[]).includes(r.condP) || !w.bars[r.condP as BarKey].on) why.add("cond");
    else [condP, condV] = [r.condP as BarKey, v];
  } else if (cond === "tz" || cond === "place") {
    if (typeof r.condV !== "string" || !ID.test(r.condV)) why.add("cond");
    else condV = r.condV;
  }
  const pct = ctx === "enemy" ? int(r.pct, L.pct.min, L.pct.max) : undefined;
  if (pct === null) why.add("pct");

  if (why.size) return { ok: false, why: [...why] };
  return {
    ok: true,
    value: {
      k, pick, tg: tg!, ...(tgN !== undefined && { tgN: tgN! }), parts, min: min ?? null, max: max ?? null, unit, dur: dur!, ...(durN !== undefined && { durN: durN! }),
      cond: cond!, ...(condP && { condP }), ...(condV !== undefined && { condV }), ...(pct !== undefined && { pct: pct! }),
    },
  };
}
