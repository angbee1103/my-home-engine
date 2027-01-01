/** 화면에 보이는 스킬의 글(W7-⑤) — 서버와 시험 플레이가 같이 써요 */
import { aimAt, revives } from "../engine/bag";
import { ACTS } from "../engine/effects";
import { effOf, skillAims } from "../engine/skill";
import { effectText } from "../engine/skillText";
import type { Shot } from "../fit";
import type { CharRules } from "../rules";
import { skillKind, staysOn, type SkillDef, type SkillUse } from "../skills";
import { UT } from "../textBond";
import { ACT_NAME } from "../textTime";
import type { SkillFace } from "../types";

export type NameOf = { item: (id: string) => string; gauge: (id: string) => string; ail?: (id: string) => string };
/** 비용의 글 */
export function costOf(u: SkillUse, rules: Pick<CharRules, "bars">, names: Pick<NameOf, "item">): string {
  if (u.cost === "bar") return UT.costBar(rules.bars[u.costB].n, u.costB === "pol", u.costN);
  if (u.cost === "item") return UT.costItem(names.item(u.costI), u.costN);
  if (u.cost === "act") return UT.costAct((ACTS as readonly string[]).includes(u.costA) ? ACT_NAME[u.costA] : "", u.costN);
  return UT.costNone;
}
/** 화면에 보이는 스킬 — 효과의 글 · 쓰는 때 · 횟수 · 비용(효과의 안쪽 칸은 안 보내요) */
export function skillFace(d: Omit<SkillDef, "owner" | "pic" | "say" | "desc"> & { pic?: string | null; fit?: Shot; say?: string; desc?: string }, kit: Parameters<typeof effOf>[1], rules: CharRules, names: NameOf, used: number | null = null): SkillFace {
  const eff = effOf(d, kit);
  const kind = skillKind(d, eff);
  return {
    id: d.id, n: d.n, kind, eff: eff.map((e) => effectText(e, rules, names.gauge, names.ail, "ppl" in d)).join(" · "), when: kind === "use" && d.use === "out" ? UT.when.out : UT.when[kind], cnt: staysOn(eff) ? "" : UT.cnt(d.cnt, d.cntN, used),
    cost: staysOn(eff) ? "" : costOf(d, rules, names), pic: d.pic ?? null, ...(d.fit ? { fit: d.fit } : {}), say: d.say ?? "", desc: d.desc ?? "", aims: skillAims(eff), back: revives(eff), ...(aimAt(eff) === "mut" ? { mut: true as const } : {}),
  };
}
