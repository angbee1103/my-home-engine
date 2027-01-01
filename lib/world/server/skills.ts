import "server-only";
import type { Tx } from "@/lib/server/db";
import { ACTS } from "../engine/effects";
import { effOf, skillAims, skillRows } from "../engine/skill";
import { aimAt, revives } from "../engine/bag";
import { ailDefs, ailKit, seenOf } from "../kit/ails";
import type { AilKit } from "../engine/types";
import { bars0 } from "../engine/sheet";
import { castsOf } from "../bag";
import { statsOf, traitsOf } from "../char";
import { effectText } from "../engine/skillText";
import type { FxRow, Kit, Sheet } from "../engine/types";
import { ACT_NAME } from "../textTime";
import { UT } from "../textBond";
import { readRules, type CharRules } from "../rules";
import { readSys } from "../rollRules";
import { readSkill, skillKind, staysOn, type SkillDef, type SkillUse } from "../skills";
import type { SkillFace, SkillRaw } from "../types";
import type { Raw } from "./common";
import { type Shot } from "../fit";

/** 스킬의 안쪽 일(W7-⑤) — 그 캐릭터의 스킬 모두(목록의 `skill` 줄 · GM이 붙인 차례). 수의 끝은 없어요(SKILL.per는 잘못 눌러 끝없이 쌓이지 않게 두는 안전 끝 — 확정 2026-12-24) */
export async function skillsOf(tx: Tx, char: string, lock = false): Promise<SkillDef[]> {
  const rows = (await tx`select id, name, data from app.w_list_items where kind = 'skill' and owner_char = ${char} and not hidden order by ord, name, id ${lock ? tx`for update` : tx``}`) as unknown as Raw[];
  return rows.map((r) => readSkill(r.id as string, r.name as string, r.data, char));
}
/** 상태이상을 고르는 효과까지 알아보게 — 이 세계의 상태이상 묶음(W8-①-나). 판을 싣지 않는 곳에서 써요 */
async function ailsIn(tx: Tx, world: string, raw: unknown): Promise<AilKit> {
  const on = readSys((raw as Raw | null)?.sys).ailment;
  const defs = on ? ailDefs((await tx`select id, name, data, hidden from app.w_list_items where world_id = ${world} and kind = 'ailment' order by ord, name, id`) as unknown as Raw[]) : [];
  return ailKit(defs, on, seenOf(raw, readRules(raw), defs));
}
/** 승인하려면 먼저 효과를 붙여야 하나 — 스킬을 쓰는 세계(세계 설정 "스킬" + 시스템 "유대 · 스킬") · 주인이 스킬을 적음 · 아직 쓸 수 있는 효과가 없음 */
export async function skillNeeds(tx: Tx, world: string, char: string, req: unknown): Promise<boolean> {
  if (!req) return false;
  const [p] = (await tx`select rules from app.w_world_private where world_id = ${world}`) as unknown as Raw[];
  const rules = readRules(p?.rules);
  if (!rules.skill || !readSys((p?.rules as Raw | undefined)?.sys).bond) return false;
  const ails = await ailsIn(tx, world, p?.rules);
  return !(await skillsOf(tx, char)).some((d) => effOf(d, { rules, ails }).length);
}

/** 스킬 글을 적은 신청 가운데 아직 효과를 안 붙인 것(GM 탭의 승인 목록 — skillNeeds와 같은 답) */
export async function skillNeedsOf(tx: Tx, world: string, raw: unknown, chars: readonly string[]): Promise<Set<string>> {
  const rules = readRules(raw);
  if (!chars.length || !rules.skill || !readSys((raw as Raw | null)?.sys).bond) return new Set();
  const rows = (await tx`select id, name, data, owner_char from app.w_list_items where kind = 'skill' and owner_char = any(${[...chars]}) and not hidden order by ord, name, id`) as unknown as Raw[];
  const ails = await ailsIn(tx, world, raw);
  return new Set(chars.filter((c) => !rows.some((r) => r.owner_char === c && effOf(readSkill(r.id as string, r.name as string, r.data, c), { rules, ails }).length)));
}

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
export type SkillPre = { on: boolean; /** 스킬을 공개한 세계인가 */ open: boolean; need: boolean; faces: SkillFace[]; raws: SkillRaw[] };
/** 캐릭터 보기에 실을 스킬들 — on = 스킬을 쓰는 세계 · need = 아직 하나도 붙이기 전(승인을 기다리는 캐릭터면 승인도 막힘) · 서버 그대로 읽어요 */
export async function skillView(tx: Tx, char: string): Promise<SkillPre | null> {
  const [c] = (await tx`select c.world_id, c.skill_req, p.rules from app.w_characters c join app.w_world_private p on p.world_id = c.world_id where c.id = ${char}`) as unknown as Raw[];
  if (!c) return null;
  const rules = readRules(c.rules);
  const on = rules.skill && readSys((c.rules as Raw | null)?.sys).bond;
  const list = await skillsOf(tx, char);
  const names = list.length ? new Map(((await tx`select id, name from app.w_list_items where world_id = ${c.world_id as string} and (kind = 'gauge' or id = any(${list.map((d) => d.costI)}))`) as unknown as Raw[]).map((r) => [r.id as string, r.name as string])) : new Map<string, string>();
  const ails = await ailsIn(tx, c.world_id as string, c.rules);
  const faces = on ? list.map((d) => skillFace(d, { rules, ails }, rules, { item: (id) => names.get(id) ?? UT.draw.noItem, gauge: (id) => names.get(id) ?? "", ail: (id) => ails.get(id)?.n ?? "" })).filter((f) => f.kind !== "none") : [];
  return {
    on, open: rules.skillOpen, need: on && !!c.skill_req && !faces.length, faces,
    raws: list.map((d) => ({ id: d.id, n: d.n, eff: d.eff, cnt: d.cnt, cntN: d.cntN, cost: d.cost, costB: d.costB, costI: d.costI, costA: d.costA, costN: d.costN, stack: d.stack, use: d.use })),
  };
}

/** 플레이 화면의 겉에 얹을 겹(W7-⑦) — 스킬로 건 줄마다 몇 번째로 쓴 것인지(캐릭터 → castsOf). 겉 함수(w_char_faces)는 차례 번호를 안 줘서 서버 그대로 읽어요 · 스킬 번호는 안 내보내요 */
export async function castFaces(tx: Tx, world: string): Promise<Record<string, [string, [number, number]][]>> {
  const rows = (await tx`select id, character_id, ctx, ref_id as ref, ord from app.w_effects where world_id = ${world} and ctx = 'skill' order by character_id, ord, id`) as unknown as Raw[];
  const by = new Map<string, Parameters<typeof castsOf>[0][number][]>();
  for (const x of rows) by.set(x.character_id as string, [...(by.get(x.character_id as string) ?? []), { id: x.id as string, ctx: x.ctx as string, ref: x.ref as string | null, ord: Number(x.ord) }]);
  return Object.fromEntries([...by].map(([id, list]) => [id, [...castsOf(list)]]));
}

/**
 * 플레이 화면의 겉에 얹을 늘 붙어 있는 스킬(W7-⑤) — 캐릭터마다. 장소 효과 "머무는 동안"과 같은 방식(stay.ts): 판을 싣지 않고 가볍게 · 값은 판이 셈하는 것과 같은 함수로.
 * 서버 그대로 읽어요(목록 표 · 상태 표는 내려가서 못 읽는 표). 걸린 효과는 모두가 보는 겉이고 이름은 스킬 이름이에요
 */
export async function skillFaces(tx: Tx, world: string): Promise<Record<string, FxRow[]>> {
  const rows = (await tx`
    select c.id, c.name, c.stats, c.traits, s.hp, s.pol, s.men, l.id as sid, l.name as sname, l.data, p.rules
      from app.w_characters c join app.w_world_private p on p.world_id = c.world_id left join app.w_char_state s on s.character_id = c.id
      join app.w_list_items l on l.kind = 'skill' and l.owner_char = c.id and not l.hidden and l.data -> 'eff' @> '[{"dur":"always"}]'::jsonb
     where c.world_id = ${world} and c.state = 'ok' and c.owner_id is not null and c.body <> 'dead' order by c.id, l.ord, l.name, l.id`) as unknown as Raw[];
  if (!rows.length) return {};
  const rules = readRules(rows[0]!.rules);
  if (!rules.skill || !readSys((rows[0]!.rules as Raw | null)?.sys).bond) return {};
  const kit = { rules, item: () => undefined, method: () => "use", now: 0, roll: (n: number) => n, id: () => "face", battle: false } as unknown as Kit;
  const by = new Map<string, Raw[]>();
  for (const x of rows) by.set(x.id as string, [...(by.get(x.id as string) ?? []), x]);
  return Object.fromEntries([...by.values()].flatMap((own): [string, FxRow[]][] => {
    const x = own[0]!;
    const s: Sheet = {
      id: x.id as string, name: x.name as string, alive: true, stats: statsOf(x.stats, rules), traits: traitsOf(x.traits, rules),
      bars: x.hp === null ? bars0(rules) : { hp: Number(x.hp), pol: Number(x.pol), men: Number(x.men) }, money: 0, bag: [], fx: [], held: {}, claims: [],
    };
    const fx = skillRows(own.map((r) => readSkill(r.sid as string, r.sname as string, r.data, s.id)), s, kit);
    return fx.length ? [[s.id, fx]] : [];
  }));
}
