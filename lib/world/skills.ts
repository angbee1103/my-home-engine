/**
 * 스킬 · 협동 스킬(시스템 "유대 · 스킬" — W7-⑤ · 기획서 2장 · 시안 11-3 `KD.sk` · `KD.cp` · D11-W7-5).
 *
 * - ★ 열쇠(배포 뒤 못 바꿔요):
 *   스킬(목록 `skill` · 주인 = 그 줄의 owner_char): eff(효과) · cnt(bat 전투당 1회 · day 하루 N회 · world 세계당 1회 · inf 무제한) · cntN · cost(none · bar 상태 · item 아이템 · act 행동 횟수) · costB · costI · costA · costN · stack(최대 몇 겹 · 없으면 5) · use(쓰는 때: any 언제나 · bat 전투 중에만 · out 전투 밖에서만 — W8-①-나) · pic(주인이 넣은 그림) · say(주인이 적은 대사) · desc(주인이 적은 설명)
 *   협동 스킬(목록 `coop_skill`): d(설명) · ppl("2" 두 명 · "3" 세 명 이상) · bond(쓸 수 있는 유대) + 위의 eff ~ costN
 *   `costA`(어느 행동 횟수인지)는 시안에 고르는 칸이 없어서 더한 것이에요(D11-W7-5 3장).
 * - 효과의 검사는 붙일 때 한 번(checkSkill) · 쓸 때 또 한 번(세계의 스탯이 그사이 없어졌을 수 있어서).
 */
import { ACTS, NO_TURN, classOf, groupOf, isEffect, isFoe, pickOf, type EffectKey } from "./engine/effects";
import type { ActKind } from "./engine/acts";
import type { Effect } from "./engine/types";
import { effectLater } from "./engine/apply";
import { validEffect, type EffectFault, type EffectWorld } from "./engine/valid";
import { BARS, type BarKey } from "./keys";
import { BOND, CHAR_LIMITS, SKILL as S } from "./limits";
import { bodyText, lineText } from "./text-clean";
import { fitPut, type Shot } from "./fit";

export const SKILL_CNT = ["bat", "day", "world", "inf"] as const;
export type SkillCnt = (typeof SKILL_CNT)[number];
export const SKILL_COST = ["none", "bar", "item", "act"] as const;
export type SkillCost = (typeof SKILL_COST)[number];
/** 누를 수 있는 때(W8-①-나 · S4) — 효과의 조건 "전투 중만 · 전투 밖만"은 걸린 뒤 **켜지는 때**라서 따로예요 */
export const SKILL_USE = ["any", "bat", "out"] as const;
export type SkillWhen = (typeof SKILL_USE)[number];
/** 스킬과 협동 스킬이 같이 쓰는 칸 */
export type SkillUse = { eff: unknown[]; cnt: SkillCnt; cntN: number; cost: SkillCost; costB: BarKey; costI: string; costA: ActKind; costN: number; use: SkillWhen; /** 최대 몇 겹(쓴 번으로 셈 — D11-W7-5 12-7 ⑤) */ stack: number };
export type SkillDef = SkillUse & { id: string; owner: string; n: string; pic: string | null; fit?: Shot; /** 쓸 때 나오는 대사 · 설명(주인이 적음 · 비울 수 있음) */ say: string; desc: string };
export type CoopDef = SkillUse & { id: string; n: string; d: string; ppl: "2" | "3"; bond: number };

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const FILE = /^[A-Za-z0-9_-]{1,120}$/;
type Raw = Record<string, unknown>;
const obj = (x: unknown): Raw => (x && typeof x === "object" && !Array.isArray(x) ? (x as Raw) : {});
const one = <T extends string>(x: unknown, list: readonly T[], d: T): T => ((list as readonly unknown[]).includes(x) ? (x as T) : d);
const num = (x: unknown, r: { min: number; max: number }, d: number): number => {
  const n = typeof x === "string" && x.trim() !== "" ? Number(x) : x;
  return typeof n === "number" && Number.isFinite(n) ? Math.min(r.max, Math.max(r.min, Math.round(n))) : d;
};
const text = (x: unknown, max: number): string => (typeof x === "string" ? (lineText(x, max) ?? lineText([...x].slice(0, max).join(""), max) ?? "") : "");

/** 쓰는 때 칸이 없던 때의 스킬 — 그때는 효과의 조건이 쓰는 때였어요(모든 줄이 같은 조건일 때만) */
function oldUse(eff: readonly unknown[]): SkillWhen {
  const all = (c: string) => eff.length > 0 && eff.every((e) => obj(e).cond === c && obj(e).dur !== "always");
  return all("inBat") ? "bat" : all("outBat") ? "out" : "any";
}
function readUse(d: Raw): SkillUse {
  const eff = Array.isArray(d.eff) ? d.eff.slice(0, S.eff) : [];
  return {
    eff, use: one(d.use, SKILL_USE, oldUse(eff)), cnt: one(d.cnt, SKILL_CNT, "bat"), cntN: num(d.cntN, S.cntN, 1), cost: one(d.cost, SKILL_COST, "none"),
    costB: one(d.costB, BARS, "hp"), costI: typeof d.costI === "string" && ID.test(d.costI) ? d.costI : "", costA: one(d.costA, ACTS, "search"), costN: num(d.costN, S.costN, 1), stack: num(d.stack, S.stack, S.stack0),
  };
}
export function readSkill(id: string, name: string, raw: unknown, owner: string): SkillDef {
  const d = obj(raw);
  return { id, owner, n: text(name, CHAR_LIMITS.skill.n), pic: typeof d.pic === "string" && FILE.test(d.pic) ? d.pic : null, ...fitPut(d.pic_fit), say: bodyText(d.say, S.say) ?? "", desc: bodyText(d.desc, S.desc) ?? "", ...readUse(d) };
}
export function readCoop(id: string, name: string, raw: unknown): CoopDef {
  const d = obj(raw);
  return { id, n: text(name, S.coop), d: text(d.d, S.d), ppl: d.ppl === "3" || d.ppl === 3 ? "3" : "2", bond: num(d.bond, BOND.at, 0), ...readUse(d) };
}

/**
 * 스킬에 붙일 수 있는 효과인가 — 스탯 · 특성 · 게이지 · 행동 횟수처럼 이 창에서 고를 수 있는 것만(D11-W7-5 3장).
 * 상태이상을 고르는 넷은 W8-①-나부터. 플래그 · 장소 열기 · 레시피 · 펫 · 정보 · 핸드아웃 · 호감도를 고르는 효과는 목록 관리의 큰 효과 창(W9-②)부터
 */
export const skillFits = (k: unknown): boolean => isEffect(k) && [null, "stat", "trait", "gauge", "act", "block", "ail"].includes(pickOf(k));

export type SkillFault = "n" | "eff" | "cost" | "mix" | "aim";
/**
 * 고르는 대상은 한 스킬에 아군 쪽 하나 · 적 쪽 하나까지(G4 · D11-W7-5 12-7 ⑦) — "고른 한 명"과 "고른 여러 명"을 못 섞고, 여러 명 줄이 둘이면 수가 같아야 해요(적도 같게).
 * 나 · 같은 방 전원 · 적 전체는 고르지 않아서 얼마든지 같이 써요
 */
export function aimsFit(eff: readonly Pick<Effect, "tg" | "tgN">[]): boolean {
  const kinds = (list: readonly Effect["tg"][]) => new Set(eff.filter((e) => list.includes(e.tg)).map((e) => `${e.tg}:${e.tgN ?? 1}`)).size;
  return kinds(["pick", "picks"]) <= 1 && kinds(["foe1", "foeN"]) <= 1;
}
/** GM이 붙이는 창에서 온 것의 검사(Y140 · Y146) — 하나라도 틀리면 통째로 거절 · 모르는 칸은 떨어져 나가요. fault = 효과 줄에서 처음 걸린 까닭(창의 안내 글) */
export function checkSkill(raw: unknown, w: EffectWorld, has: { item: (id: string) => boolean }): { ok: true; value: { n: string } & Omit<SkillUse, "eff"> & { eff: Effect[] } } | { ok: false; why: SkillFault; fault?: EffectFault } {
  const d = obj(raw);
  const n = lineText(d.n, CHAR_LIMITS.skill.n);
  if (!n) return { ok: false, why: "n" };
  if (!Array.isArray(d.eff) || !d.eff.length || d.eff.length > S.eff) return { ok: false, why: "eff" };
  const eff: Effect[] = [];
  for (const e of d.eff) {
    const got = skillFits(obj(e).k) ? validEffect(e, { ctx: "skill", save: true }, w) : null;
    if (!got?.ok) return { ok: false, why: "eff", ...(got && { fault: got.why[0] }) };
    // 늘 붙어 있는 효과는 본인에게만(남에게 늘 붙는 것은 펫 · 장소 · 시설의 일)
    if (got.value.dur === "always" && got.value.tg !== "me") return { ok: false, why: "eff" };
    eff.push(got.value);
  }
  // 늘 붙어 있는 것과 써야 하는 것을 한 스킬에 섞지 않아요(버튼이 있는지 없는지 헷갈리지 않게)
  const always = eff.filter((e) => e.dur === "always").length;
  if (always && always < eff.length) return { ok: false, why: "mix" };
  if (!aimsFit(eff)) return { ok: false, why: "aim" };
  const use = readUse(d);
  const within = (x: unknown, r: { min: number; max: number }) => typeof x === "number" && Number.isInteger(x) && x >= r.min && x <= r.max;
  if (!(SKILL_CNT as readonly unknown[]).includes(d.cnt) || (use.cnt === "day" && !within(d.cntN, S.cntN)) || !(SKILL_COST as readonly unknown[]).includes(d.cost)) return { ok: false, why: "cost" };
  if (d.stack !== undefined && !within(d.stack, S.stack)) return { ok: false, why: "cost" };
  if (d.use !== undefined && !(SKILL_USE as readonly unknown[]).includes(d.use)) return { ok: false, why: "cost" };
  // 전투에서만 되는 것(적이 대상 · 전투당 1회)을 "전투 밖에서만"으로 두면 영영 못 써요
  if (use.use === "out" && (use.cnt === "bat" || eff.some((e) => isFoe(e.tg)))) return { ok: false, why: "cost" };
  if (use.cost !== "none") {
    if (!within(d.costN, S.costN)) return { ok: false, why: "cost" };
    if (use.cost === "bar" && (use.costB !== d.costB || !w.bars[use.costB].on)) return { ok: false, why: "cost" };
    if (use.cost === "item" && !(use.costI && has.item(use.costI))) return { ok: false, why: "cost" };
    if (use.cost === "act" && use.costA !== d.costA) return { ok: false, why: "cost" };
  }
  return { ok: true, value: { n, ...use, eff } };
}

/** 지금 세계에서 쓸 수 있는 효과만(그사이 없어진 스탯 · 꺼진 상태는 빠져요) */
export const skillEffects = (u: Pick<SkillUse, "eff">, w: EffectWorld): Effect[] => u.eff.flatMap((e) => { const got = validEffect(e, { ctx: "skill" }, w); return got.ok ? [got.value] : []; });
/** 읽는 곳이 아직 없는 효과(M4 · M5 — 변이 둘이 W8-②-나에 되면서 지금은 펫을 고르는 줄뿐) — 눌러도 아무 일이 없고 횟수와 비용만 나가서, 하나라도 있으면 그 스킬은 "아직 안 됨"이에요 */
export const skillLater = (e: Effect): boolean => effectLater(e);
/** 전투 중에는 할 수 없는 일(제작 · 수확 · 사기 · 뽑기 · 조사 · 탐색 · 행동 횟수)에만 쓰이는 효과 — 이런 것뿐인 스킬을 "전투 중에만"으로 두면 창이 알려 줘요(S3 · 막지는 않아요) */
export const outOfBattle = (k: EffectKey): boolean => NO_TURN.has(k) || groupOf(k) === "make" || ["roll_search", "roll_explore", "act_max", "act_refill"].includes(k);
/**
 * 스킬의 갈래(화면의 [쓰기]와 서버의 거절이 같은 답): none 효과를 아직 안 붙임 · later 아직 안 되는 효과가 있음 · always 늘 붙어 있음 · bat 전투 중에만 · use 누르면 씀.
 * 전투용 = 전투당 1회 · 쓰는 때가 "전투 중에만" · 적이 대상인 줄이 하나라도 있는 것. "이번 전투 동안"은 전투 밖에서 미리 걸 수 있어요(다음 전투가 끝날 때까지 — D11-W7-5 12-7 ⑥)
 */
export type SkillKind = "none" | "later" | "always" | "bat" | "use";
/** 늘 붙어 있는 스킬인가(횟수와 비용이 없음) */
export const staysOn = (eff: readonly Effect[]): boolean => eff.length > 0 && eff.every((e) => e.dur === "always");
export function skillKind(u: Pick<SkillUse, "cnt" | "use">, eff: readonly Effect[]): SkillKind {
  if (!eff.length) return "none";
  if (eff.some(skillLater)) return "later";
  if (staysOn(eff)) return "always";
  return u.cnt === "bat" || u.use === "bat" || eff.some((e) => isFoe(e.tg) || (e.cond === "inBat" && classOf(e.k) === "one")) ? "bat" : "use";
}
