/**
 * 스킬 쓰기 · 늘 붙어 있는 스킬(W7-⑤ · 기획서 2장 · 시안 World-Sys `sxBondV` · D11-W7-4 5장 · D11-W7-5) — 한 벌(Sheet)만 읽고 바꿔요.
 *
 * - 쓰는 차례: 갈래(효과를 붙였나 · 전투용 · 늘 붙음) → 횟수 → 비용 → 효과. **바뀔 것이 없으면 횟수도 비용도 안 써요**(가방 아이템과 같게).
 * - 겹: 이어지는 효과는 또 쓰면 겹치고(더해지고), 스킬마다 GM이 정한 겹 수를 넘으면 가장 오래된 겹이 새것으로 바뀌어요.
 * - 전투(W8-①-나)에서도 같은 함수예요 — 적에게 가는 줄은 kit.bat이, 전투당 1회는 전투의 기다림이 세요(engine/battle.ts). 협동 스킬은 여럿이 같이(useCoop — W8-③-가 · 전투에서만). 전투 밖에서는 턴으로 안 세요(D11-W7-4 9장 5번).
 */
import type { BarKey } from "../keys";
import { SKILL } from "../limits";
import { skillEffects, skillKind, type CoopDef, type SkillDef, type SkillKind, type SkillUse } from "../skills";
import { actLeft, spendAct } from "./acts";
import { amountOf, applyEffects, type Cast } from "./apply";
import { aimsOf } from "./bag";
import { bondHeal } from "./bond";
import { alivePet, fightsPet } from "./lively";
import { payable, takeOpen } from "./quest";
import { dayKey } from "./dayKey";
import { fxWorld } from "./fxWorld";
import type { EffectWorld } from "./valid";
import { UT } from "../textBond";
import type { Change, Effect, FxRow, Kit, Sheet } from "./types";

export type SkillWhy = "skill_none" | "skill_later" | "skill_always" | "skill_bat" | "skill_out" | "skill_cnt" | "skill_cost" | "pet_fight" | "need_target" | "no_change";
type FxKit = Parameters<typeof fxWorld>[0];
export const worldOf = (kit: FxKit): EffectWorld => fxWorld(kit);
export const effOf = (u: Pick<SkillUse, "eff">, kit: FxKit): Effect[] => skillEffects(u, worldOf(kit));
export const kindOf = (d: SkillUse | undefined, kit: FxKit): SkillKind => (d ? skillKind(d, effOf(d, kit)) : "none");
/** 같은 방에서 몇 명까지 고르나 — 0 안 고름 · 1 한 명 · 2 이상 여러 명(그 수까지 · 덜 골라도 돼요). 한 스킬에 하나뿐이에요(skills.ts aimsFit) */
export const skillAims = aimsOf;

/**
 * 횟수 기록의 열쇠(없으면 안 세요) — `k:<스킬>:c:<캐릭터>` + 하루면 그날(세계 설정의 채우는 기준 — kit.today: "r:날짜" / "d:일차").
 * 네 번째 칸이 캐릭터라 그 캐릭터가 세계를 나가면 같이 지워져요(board.ts ownerOf)
 */
export function skillKey(d: Pick<SkillDef, "id" | "cnt">, char: string, kit: Pick<Kit, "today" | "now" | "dayH">): string | null {
  if (d.cnt === "inf" || d.cnt === "bat") return null;
  return `k:${d.id}:c:${char}${d.cnt === "day" ? `:${kit.today ?? `r:${dayKey(kit.now, kit.dayH)}`}` : ""}`;
}
/** 남은 횟수(무제한은 null · 전투당 1회의 used는 이 전투에서 썼나) */
export const skillLeft = (d: Pick<SkillDef, "cnt" | "cntN">, used: number): number | null => (d.cnt === "inf" ? null : Math.max(0, (d.cnt === "day" ? d.cntN : 1) - used));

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
export function skillWhy(d: SkillUse | undefined, s: Sheet, used: number, kit: Kit): SkillWhy | null {
  const k = kindOf(d, kit);
  if (!d || k === "none") return "skill_none";
  if (k === "later") return "skill_later"; // 효과를 만드는 묶음이 skills.ts의 skillLater에서 빼면 열려요
  if (k === "always") return "skill_always";
  if (k === "bat" && !kit.battle) return "skill_bat";
  if (d.use === "out" && kit.battle) return "skill_out";
  // "펫 공격"뿐인 스킬은 싸우는 펫이 있어야(보이되 막힘 — D11-W8-1b 5장)
  const eff = effOf(d, kit);
  if (eff.every((e) => e.k === "pet_atk")) { const p = alivePet(s, kit); if (!p || !fightsPet(kit.live!.pet(p.pet), kit)) return "pet_fight"; }
  if (skillLeft(d, used) === 0) return "skill_cnt";
  return paySkill(s, d, kit) ? null : "skill_cost";
}
/** 쓰기 — 고른 사람은 cast.pick(한 명) · cast.picks(여러 명 — 한 명 이상이면 써져요 · 횟수와 비용은 한 번 · 효과는 사람마다 따로 셈해요). 효과의 어디서 = 스킬 이름. 돌려주는 changes에는 비용으로 깎인 것이 없어요(줄에는 효과만) */
export function useSkill(all: ReadonlyMap<string, Sheet>, cast: Cast, d: SkillDef | undefined, used: number, kit: Kit, dayEnd: number): { ok: false; why: SkillWhy } | { ok: true; all: Map<string, Sheet>; changes: Change[] } {
  const me = all.get(cast.me)!;
  const why = skillWhy(d, me, used, kit);
  if (why || !d) return { ok: false, why: why ?? "skill_none" };
  const eff = effOf(d, kit);
  const aims = skillAims(eff);
  if (aims === 1 ? !cast.pick : aims > 1 && !cast.picks?.length) return { ok: false, why: "need_target" };
  const got = applyEffects(eff, new Map(all).set(cast.me, paySkill(me, d, kit)!), cast, { ctx: "skill", from: d.n, ref: d.id }, kit, dayEnd);
  if (!got.changes.length) return { ok: false, why: "no_change" };
  for (const id of new Set(got.changes.flatMap((c) => (c.t === "fx" ? [c.who] : [])))) got.all.set(id, layer(got.all.get(id)!, all.get(id), d));
  got.changes.push(...bondHeal(got.all, kit, cast.me, got.changes));
  return { ok: true, all: got.all, changes: got.changes };
}
/**
 * 협동 스킬 쓰기(W8-③-가 · D11-W8-3 2장 ② · 3장) — **참여한 사람 저마다** 비용을 내고 1회를 써요. 하나라도 못 내면 아무도 안 내요.
 * 효과는 한 번만 셈해요 · 대상 "나" = 참여한 사람 모두 · 조각의 "나" = 먼저 낸 사람(cast.me). 이어졌나 · 다 냈나는 부르는 쪽(engine/coop.ts)이 봐요
 */
export function useCoop(all: ReadonlyMap<string, Sheet>, cast: Cast & { team: readonly string[] }, d: CoopDef, used: (id: string) => number, kit: Kit, dayEnd: number): { ok: false; who: string | null; why: SkillWhy } | { ok: true; all: Map<string, Sheet>; changes: Change[] } {
  const now = new Map(all);
  for (const id of cast.team) {
    const why = skillWhy(d, all.get(id)!, used(id), kit);
    if (why) return { ok: false, who: id, why };
    now.set(id, paySkill(all.get(id)!, d, kit)!);
  }
  const eff = effOf(d, kit);
  const aims = skillAims(eff);
  if (aims === 1 ? !cast.pick : aims > 1 && !cast.picks?.length) return { ok: false, who: null, why: "need_target" };
  const got = applyEffects(eff, now, cast, { ctx: "skill", from: d.n, ref: d.id }, kit, dayEnd);
  if (!got.changes.length) return { ok: false, who: null, why: "no_change" };
  for (const id of new Set(got.changes.flatMap((c) => (c.t === "fx" ? [c.who] : [])))) got.all.set(id, layer(got.all.get(id)!, all.get(id), d));
  // 참여한 사람끼리는 "회복해 줬다"로 안 봐요
  got.changes.push(...bondHeal(got.all, kit, cast.me, got.changes.filter((c) => !cast.team.includes(c.who))));
  return { ok: true, all: got.all, changes: got.changes };
}
/** 같은 스킬 · 같은 효과(종류 · 무엇에 · 끝나는 법)인가 */
const sameFx = (a: FxRow, b: FxRow): boolean => a.k === b.k && a.pick === b.pick && a.ends === b.ends;
/**
 * 겹(D11-W7-5 12-7 ⑤) — 한 번 써서 이 사람에게 걸린 줄들에 같은 차례 번호를 줘서 "쓴 번"을 세요(숫자 + 주사위 두 줄짜리 스킬도 한 번 쓰면 한 겹).
 * 같은 효과가 stack겹을 넘으면 가장 오래된 겹부터 새것으로 바뀌어요. 아이템 · 블록으로 건 것은 안 세요
 */
function layer(s: Sheet, was: Sheet | undefined, d: Pick<SkillDef, "id" | "stack">): Sheet {
  const old = new Set((was?.fx ?? []).map((f) => f.id));
  const fresh = s.fx.filter((f) => !old.has(f.id));
  const ord = Math.min(...fresh.map((f) => f.ord));
  let fx = s.fx.map((f) => (old.has(f.id) ? f : { ...f, ord }));
  const mine = (f: FxRow) => f.ctx === "skill" && f.ref === d.id;
  for (const x of fresh) {
    const casts = [...new Set(fx.filter((f) => mine(f) && sameFx(f, x)).map((f) => f.ord))].sort((a, b) => b - a);
    const gone = new Set(casts.slice(d.stack));
    if (gone.size) fx = fx.filter((f) => !(mine(f) && sameFx(f, x) && gone.has(f.ord)));
  }
  // DB에서 다시 읽는 차례(ord · 번호)와 같게
  return { ...s, fx: fx.sort((a, b) => a.ord - b.ord || (a.id < b.id ? -1 : 1)) };
}

/**
 * 늘 붙어 있는 스킬의 줄 — 스킬을 공개하지 않는 세계면 출처를 〈스킬 효과〉로 적고 번호도 몇 번째 스킬인지 모르게 이어 매겨요(28 문서 8-9 · Y198 — 펫의 〈펫 효과〉와 같은 방식).
 * 화면을 열 때(server/skills.ts skillFaces)와 실시간(kit.skillFx)이 이 함수 하나를 써서 답이 같아요. 저장하지 않고 셀 때만 더해요(펫 버프 · 장소 효과와 같은 방식). 값은 그 캐릭터의 원래 점수와 지금 상태로(걸린 효과는 안 봐요 — 서로 부르지 않게 · 보는 화면과 같은 값이 되게)
 */
export const skillRows = (list: readonly SkillDef[], s: Sheet, kit: Kit): FxRow[] => {
  const rows = list.flatMap((d, i) => rowsOf(d, i, s, kit));
  return kit.rules.skillOpen ? rows : rows.map((r, i) => ({ ...r, id: `sk:${i}`, from: UT.fxHead }));
};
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
