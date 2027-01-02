/**
 * 큰 효과 창의 "고치는 중" 모양(W9-② · 시안 11-4 · D11-W9-2 3-3) — 적는 중인 글자를 그대로 들고 있다가, 넣을 때 효과 한 줄로 바꿔요.
 * 고르는 목록에는 **그 자리에서 지금 실제로 도는 것만** 나와요. 마지막 답은 늘 validEffect예요(화면 · 서버가 같은 함수).
 */
import { ACT_NAME, BLOCK_NAME } from "../textEffect";
import { BARS, type BarKey, type ItemWhen } from "../keys";
import { EFFECT as L } from "../limits";
import { skillFits } from "../skills";
import { effectLater } from "./apply";
import { ACTS, ALL_GAUGES, BLOCK_PICKS, EFFECT_KEYS, NO_MINUS, NO_TURN, classOf, durationsOf, isEffect, pickOf, skillTargets, unitOf, type DurKey, type EffectCond, type EffectCtx, type EffectKey, type EffectPick, type PartKind, type PartWho, type TargetKey } from "./effects";
import type { CharRules } from "../rules";
import type { Effect, Part } from "./types";
import { effectOff, type EffectWorld } from "./valid";

export type PartDraft = { sign: 1 | -1; kind: PartKind; v: string; m: number; mul: string; who: PartWho };
export type EffDraft = {
  k: EffectKey | ""; pick: string; tg: TargetKey; tgN: string; parts: PartDraft[]; min: string; max: string; unit: "n" | "p"; dur: DurKey; durN: string; cond: EffectCond; condP: BarKey; condV: string; pct: string;
};
export type Named = { id: string; n: string };
/** 창이 고르는 목록들 */
export type FxPick = {
  rules: CharRules; w: EffectWorld; of: Partial<Record<EffectPick, readonly Named[]>>; tz: readonly string[];
  /** 그 자리에서 이름만 만들기(목록 관리에서만) — 만들 수 있는 종류와 만드는 함수(새 번호를 돌려줘요) */
  make?: Partial<Record<EffectPick, (name: string) => string | Promise<string>>>;
};

export const PART_0: PartDraft = { sign: 1, kind: "num", v: "", m: 6, mul: "1", who: "me" };
export const EFF_0: EffDraft = { k: "", pick: "", tg: "me", tgN: "3", parts: [PART_0], min: "", max: "", unit: "n", dur: "now", durN: "2", cond: "none", condP: "hp", condV: "30", pct: "100" };

const txt = (n: number | null | undefined) => (n === null || n === undefined ? "" : String(n));
/** 저장된 효과 → 창 */
export function draftOf(raw: unknown): EffDraft {
  const e = raw as Effect | null;
  if (!e || !isEffect(e.k)) return EFF_0;
  // 전에 "N턴"으로 붙인 제작 · 상점 효과는 서버가 읽는 대로 "다음 N번"으로 보여요
  const turn = e.dur === "turn" && NO_TURN.has(e.k);
  const parts = (Array.isArray(e.parts) ? e.parts : []).map((p): PartDraft => ({ sign: p.sign === -1 ? -1 : 1, kind: p.kind, v: String(p.v), m: p.m ?? 6, mul: String(p.mul ?? 1), who: p.who ?? "me" }));
  return {
    k: e.k, pick: e.pick ?? "", tg: e.tg, tgN: String(e.tgN ?? 3), parts: parts.length ? parts : [PART_0], min: txt(e.min), max: txt(e.max), unit: e.unit === "p" ? "p" : "n", dur: turn ? "next" : e.dur,
    durN: String(turn ? Math.min(L.uses.max, e.durN ?? 1) : (e.durN ?? (e.dur === "next" ? 1 : 2))), cond: e.cond ?? "none", condP: e.condP ?? "hp", condV: e.condV === undefined ? "30" : String(e.condV), pct: String(e.pct ?? 100),
  };
}
const n0 = (s: string): number => (s.trim() === "" ? NaN : Number(s));
function partOf(p: PartDraft): Part | { kind: "?" } {
  switch (p.kind) {
    case "num": return { sign: p.sign, kind: "num", v: n0(p.v) };
    case "dice": return { sign: p.sign, kind: "dice", v: n0(p.v), m: p.m };
    case "stat": return { sign: p.sign, kind: "stat", v: p.v, mul: n0(p.mul), who: p.who };
    case "bar": return { sign: p.sign, kind: "bar", v: p.v, who: p.who === "tg" ? "tg" : "me" };
    default: return { sign: p.sign, kind: p.kind, v: 0 };
  }
}
/** 창 → 효과 한 줄(아직 검사 전) · 효과를 안 골랐으면 null */
export function effectOf(d: EffDraft, ctx: EffectCtx): unknown {
  if (!d.k) return null;
  const u = unitOf(d.k);
  const always = d.dur === "always";
  const tg = always && ctx === "skill" ? "me" : d.tg;
  return {
    k: d.k, pick: pickOf(d.k) ? d.pick : "", tg, ...(tg === "picks" || tg === "foeN" ? { tgN: n0(d.tgN) } : {}), parts: u === "x" ? [] : d.parts.map(partOf), min: u === "x" || !d.min ? null : n0(d.min), max: u === "x" || !d.max ? null : n0(d.max),
    unit: u === "p" ? "p" : u === "n" ? d.unit : "n", dur: d.dur, ...(["turn", "hour", "next", "phour"].includes(d.dur) ? { durN: n0(d.durN) } : {}), cond: d.cond,
    ...(d.cond === "le" || d.cond === "ge" ? { condP: d.condP, condV: n0(d.condV) } : d.cond === "tz" || d.cond === "place" ? { condV: d.condV } : {}), ...(ctx === "enemy" ? { pct: n0(d.pct) } : {}),
  };
}

/** 그 자리에서 고를 수 있는 대상 — 말이 안 되는 것은 처음부터 안 나와요 */
export function targetsOf(ctx: EffectCtx, k: EffectKey, when: ItemWhen = "any"): TargetKey[] {
  if (ctx === "place") return ["room"];
  if (ctx === "skill") return skillTargets(k);
  const can = skillTargets(k).filter((t) => t !== "me" || k !== "revive");
  // 적은 "전투 중에만" 쓰는 아이템에만
  if (ctx === "item") return can.filter((t) => when === "bat" || !["foe1", "foeN", "foes"].includes(t));
  if (ctx === "pet") return can.filter((t) => t !== "picks" && t !== "pick");
  return can.filter((t) => t === "me");
}
/** 고를 것의 목록 */
export function picksOf(kind: EffectPick | null, p: FxPick): readonly Named[] {
  switch (kind) {
    case null: return [];
    case "stat": return p.rules.stats;
    case "trait": return p.rules.traits;
    case "block": return BLOCK_PICKS.map((b) => ({ id: b, n: BLOCK_NAME[b] }));
    case "act": return ACTS.map((a) => ({ id: a, n: ACT_NAME[a] }));
    default: return p.of[kind] ?? [];
  }
}
/** 그 자리에서 고를 수 있는 효과들 */
export function effectsFor(ctx: EffectCtx, when: ItemWhen | undefined, p: FxPick): EffectKey[] {
  return EFFECT_KEYS.filter((k) => {
    if (!durationsOf(ctx, k).length || effectOff(k, p.w) || (ctx === "skill" && !skillFits(k))) return false;
    const tg = targetsOf(ctx, k, when)[0];
    if (!tg) return false;
    const unlock = ctx === "item" && (k === "flag_on" || k === "place_open"); // 쓰는 아이템의 해금 둘은 문이 따로 켜요(W5-②)
    if (!unlock && effectLater({ k, tg } as Effect)) return false;
    const kind = pickOf(k);
    return kind === null || picksOf(kind, p).length > 0 || p.make?.[kind] !== undefined;
  });
}
/** 비워 두면 "모두"가 되는 것 */
export const anyPick = (k: EffectKey): boolean => k === "ail_resist" || pickOf(k) === "gauge";
/** 효과를 막 골랐을 때의 처음 값 */
export function freshEff(k: EffectKey, ctx: EffectCtx, when: ItemWhen | undefined, p: FxPick, was?: EffDraft): EffDraft {
  const kind = pickOf(k);
  const durs = durationsOf(ctx, k);
  const tgs = targetsOf(ctx, k, when);
  return {
    ...EFF_0, k, pick: kind === "act" ? "explore" : (picksOf(kind, p)[0]?.id ?? ""), unit: unitOf(k) === "p" ? "p" : "n", dur: durs[0]!, durN: durs[0] === "next" ? "1" : "2", tg: k === "hp" && tgs.includes("pick") ? "pick" : tgs[0]!,
    parts: [{ ...PART_0, v: was?.parts[0]?.kind === "num" ? was.parts[0].v : "", sign: NO_MINUS.has(k) ? 1 : (was?.parts[0]?.sign ?? 1) }], cond: was?.cond ?? "none", condP: was?.condP ?? "hp", condV: was?.condV ?? "30",
  };
}
/** 고를 수 있는 수치 조각 — 늘 붙어 있는 효과에는 주사위가 없어요(굴릴 때가 없어서) · 적은 숫자와 주사위만 */
export function partKinds(ctx: EffectCtx, d: EffDraft): PartKind[] {
  if (ctx === "enemy") return ["num", "dice"];
  const fight = ctx === "skill" || ctx === "item";
  return (["num", "dice", "stat", "bar", "dmg", "bond", "foes"] as const).filter((x) => (x !== "dice" || d.dur !== "always") && (fight || !["dmg", "bond", "foes"].includes(x)));
}
export const condsFor = (p: FxPick): EffectCond[] => ["none", "le", "ge", ...(p.tz.length ? (["tz"] as const) : []), ...(p.of.place?.length ? (["place"] as const) : []), "inBat", "outBat"];
export const barsOn = (p: FxPick): Named[] => BARS.filter((b) => p.rules.bars[b].on).map((b) => ({ id: b, n: p.rules.bars[b].n }));
export const isOnce = (k: EffectKey | ""): boolean => k !== "" && classOf(k) === "one";
export { ALL_GAUGES };
