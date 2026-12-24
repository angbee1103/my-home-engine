/**
 * 스킬 쓰기 · 늘 붙어 있는 스킬(W7-⑤ · 기획서 2장 · 시안 World-Sys `sxBondV` · D11-W7-4 5장 · D11-W7-5) — 한 벌(Sheet)만 읽고 바꿔요.
 *
 * - 쓰는 차례: 갈래(효과를 붙였나 · 전투용 · 늘 붙음) → 횟수 → 비용 → 효과. **바뀔 것이 없으면 횟수도 비용도 안 써요**(가방 아이템과 같게).
 * - 전투용 스킬 · 협동 스킬은 W8에서 이 파일이 넓혀요. 턴으로 안 세요(D11-W7-4 9장 5번).
 */
import type { BarKey } from "../keys";
import { SKILL } from "../limits";
import { skillEffects, skillKind, type SkillDef, type SkillKind, type SkillUse } from "../skills";
import { actLeft, spendAct } from "./acts";
import { amountOf, applyEffects, type Cast } from "./apply";
import { payable, takeOpen } from "./quest";
import { dayKey } from "./dayKey";
import type { EffectWorld } from "./valid";
import type { Change, Effect, FxRow, Kit, Sheet } from "./types";

export type SkillWhy = "skill_none" | "skill_always" | "skill_bat" | "skill_cnt" | "skill_cost" | "need_target" | "no_change";
export const worldOf = (kit: Pick<Kit, "rules">): EffectWorld => ({ stats: kit.rules.stats, traits: kit.rules.traits, bars: kit.rules.bars });
export const effOf = (u: Pick<SkillUse, "eff">, kit: Pick<Kit, "rules">): Effect[] => skillEffects(u, worldOf(kit));
export const kindOf = (d: SkillDef | undefined, kit: Pick<Kit, "rules">): SkillKind => (d ? skillKind(d, effOf(d, kit)) : "none");
/** 누구에게 쓸지 골라야 하나 */
export const skillAims = (eff: readonly Effect[]): boolean => eff.some((e) => e.tg === "pick");

/**
 * 횟수 기록의 열쇠(없으면 안 세요) — `k:<스킬>:c:<캐릭터>` + 하루면 그날(세계 설정의 채우는 기준 — kit.today: "r:날짜" / "d:일차").
 * 네 번째 칸이 캐릭터라 그 캐릭터가 세계를 나가면 같이 지워져요(board.ts ownerOf)
 */
export function skillKey(d: Pick<SkillDef, "id" | "cnt">, char: string, kit: Pick<Kit, "today" | "now" | "dayH">): string | null {
  if (d.cnt === "inf" || d.cnt === "bat") return null;
  return `k:${d.id}:c:${char}${d.cnt === "day" ? `:${kit.today ?? `r:${dayKey(kit.now, kit.dayH)}`}` : ""}`;
}
/** 남은 횟수(무제한 · 전투용은 null) */
export const skillLeft = (d: Pick<SkillDef, "cnt" | "cntN">, used: number): number | null => (d.cnt === "inf" || d.cnt === "bat" ? null : Math.max(0, (d.cnt === "day" ? d.cntN : 1) - used));

/** 비용을 낼 수 있으면 낸 뒤의 한 벌 · 모자라면 null. 상태는 체력 · 정신력이면 깎고 오염도면 올려요(체력은 1은 남겨야 — 스킬로 죽지 않게) */
export function paySkill(s: Sheet, u: Pick<SkillUse, "cost" | "costB" | "costI" | "costA" | "costN">, kit: Kit): Sheet | null {
  if (u.cost === "none") return s;
  if (u.cost === "bar") {
    if (!kit.rules.bars[u.costB].on) return s;
    const v = s.bars[u.costB] + (u.costB === "pol" ? u.costN : -u.costN);
    const bad = u.costB === "pol" ? v > 100 : v < (u.costB === "hp" ? SKILL.hpKeep : 0);
    return bad ? null : { ...s, bars: { ...s.bars, [u.costB as BarKey]: v } };
  }
  if (u.cost === "item") return u.costI && payable(s, u.costI, kit) >= u.costN ? takeOpen(s, u.costI, u.costN) : null;
  const left = actLeft(s, kit, u.costA);
  return left !== null && left < u.costN ? null : spendAct(s, kit, u.costA, u.costN);
}

/** 지금 이 스킬을 못 쓰는 까닭(누구에게 · 바뀔 것이 있나는 빼고 — 창의 버튼과 문이 같은 답) */
export function skillWhy(d: SkillDef | undefined, s: Sheet, used: number, kit: Kit): SkillWhy | null {
  const k = kindOf(d, kit);
  if (!d || k === "none") return "skill_none";
  if (k === "always") return "skill_always";
  if (k === "bat") return "skill_bat"; // 전투가 생기는 W8-①에서 kit.battle을 봐요
  if (skillLeft(d, used) === 0) return "skill_cnt";
  return paySkill(s, d, kit) ? null : "skill_cost";
}
/** 쓰기 — 효과의 어디서 = 스킬 이름. 돌려주는 changes에는 비용으로 깎인 것이 없어요(줄에는 효과만) */
export function useSkill(all: ReadonlyMap<string, Sheet>, cast: Cast, d: SkillDef | undefined, used: number, kit: Kit, dayEnd: number): { ok: false; why: SkillWhy } | { ok: true; all: Map<string, Sheet>; changes: Change[] } {
  const me = all.get(cast.me)!;
  const why = skillWhy(d, me, used, kit);
  if (why || !d) return { ok: false, why: why ?? "skill_none" };
  const eff = effOf(d, kit);
  if (skillAims(eff) && !cast.pick) return { ok: false, why: "need_target" };
  const got = applyEffects(eff, new Map(all).set(cast.me, paySkill(me, d, kit)!), cast, { ctx: "skill", from: d.n, ref: d.id }, kit, dayEnd);
  return got.changes.length ? { ok: true, all: got.all, changes: got.changes } : { ok: false, why: "no_change" };
}

/**
 * 늘 붙어 있는 스킬의 줄 — 저장하지 않고 셀 때만 더해요(펫 버프 · 장소 효과와 같은 방식). 값은 그 캐릭터의 원래 점수와 지금 상태로(걸린 효과는 안 봐요 — 서로 부르지 않게 · 보는 화면과 같은 값이 되게)
 */
export const skillRows = (list: readonly SkillDef[], s: Sheet, kit: Kit): FxRow[] => list.flatMap((d, i) => rowsOf(d, i, s, kit));
function rowsOf(d: SkillDef, nth: number, s: Sheet, kit: Kit): FxRow[] {
  const eff = effOf(d, kit);
  if (!s.alive || !eff.length || eff.some((e) => e.dur !== "always")) return [];
  const bare: Sheet = { ...s, fx: [] };
  const even: Kit = { ...kit, live: undefined, stay: undefined, skillFx: undefined, roll: (n, m) => Math.round((n * (m + 1)) / 2) };
  return eff.flatMap((e, i): FxRow[] => {
    const amt = e.parts.length ? amountOf(e, bare, bare, even) : 0;
    if (e.parts.length && amt === 0) return [];
    return [{ id: `sk:${nth}:${i}`, k: e.k, pick: e.pick, amt, unit: e.unit, cond: e.cond, condP: e.condP ?? null, condV: e.condV ?? null, ctx: "skill", from: d.n, ref: null, ends: "perm", left: null, until: null, ord: 50_000 + nth * SKILL.eff + i }];
  });
}
