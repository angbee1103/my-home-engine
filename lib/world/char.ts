/**
 * 캐릭터 하나의 값(시안 10-7/8 · D6a 5장) — 화면과 서버가 같은 함수를 써요.
 *
 * - `checkChar` = 신청할 때의 엄격한 검사(총점을 꼭 다 나눔 · 범위 · 규칙에 있는 칸만 · Y35)
 * - `readDraft` = 만들던 것을 읽을 때(아직 규칙에 안 맞아도 됨 — 없어진 칸은 빼고 · 넘친 점수는 처음으로)
 * - `whyStep` = 단계마다 "왜 아직 다음으로 못 가나"
 */
import { DEFAULT_CROP, toCrop, toImageRef, type Crop } from "@/lib/media/refs";
import { CHAR_STEPS, type CharStep } from "./keys";
import { CHAR_LIMITS as L, RULE_LIMITS as R } from "./limits";
import { hasTraits, type CharRules, type PfDef } from "./rules";
import { bodyText, len, lineText } from "./text-clean";
import type { CharDraft, Scores, SkillReq } from "./types";

const obj = (x: unknown): Record<string, unknown> => (x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : {});
const score = (x: unknown, lim: { min: number; max: number }): number | null => (typeof x === "number" && Number.isInteger(x) && x >= lim.min && x <= lim.max ? x : null);
export const pfMax = (f: Pick<PfDef, "ml">): number => (f.ml ? L.text : L.line);
export const charName = (raw: unknown): string | null => lineText(raw, L.name) || null;

/** 캐릭터 사진 — 올린 파일 + 얼굴 칸(1:1)에 맞춘 모양(처음 모양 그대로면 안 적어요) */
export type CharPic = { file: string; crop?: Crop };
/** 올린 그림 한 장 · 없음은 null · 모양이 틀리면 undefined(앨범 글 가리키기 · 모르는 칸은 안 받아요). 맞춘 값은 범위 안으로 */
export function charPic(raw: unknown): CharPic | null | undefined {
  if (raw === null || raw === undefined) return null;
  const o = obj(raw);
  const r = toImageRef({ file: o.file });
  if (!r || !("file" in r) || Object.keys(o).some((k) => k !== "file" && k !== "crop")) return undefined;
  const crop = toCrop(o.crop);
  const same = crop.zoom === DEFAULT_CROP.zoom && crop.x === DEFAULT_CROP.x && crop.y === DEFAULT_CROP.y;
  return same ? { file: r.file } : { file: r.file, crop };
}
/** 저장된 것을 읽을 때 — 모양이 틀리면 없는 것으로 */
export const readCharPic = (raw: unknown): CharPic | null => charPic(raw) ?? null;

export const statsOf = (raw: unknown, rules: CharRules): Scores => Object.fromEntries(rules.stats.map((s) => [s.id, score(obj(raw)[s.id], R.stat) ?? R.stat.min]));
export const traitsOf = (raw: unknown, rules: CharRules): Scores => Object.fromEntries(rules.traits.map((t) => [t.id, score(obj(raw)[t.id], R.trait) ?? R.trait.min]));
const sum = (s: Scores) => Object.values(s).reduce((a, b) => a + b, 0);
/** 남은 주스탯 점수(음수 = 넘침) · 남은 특성 포인트 */
export const statLeft = (stats: Scores, rules: CharRules): number => rules.total - sum(stats);
export const traitLeft = (traits: Scores, rules: CharRules): number => rules.trN - (sum(traits) - rules.traits.length * R.trait.min);

/** 이 세계의 만들기 단계(특성 · 스킬은 켠 세계만) */
export const stepsOf = (rules: CharRules): CharStep[] => CHAR_STEPS.filter((s) => (s === "trait" ? hasTraits(rules) : s === "skill" ? rules.skill : true));

/** 프로필 칸의 값 — 규칙에 있는 칸만 · 빈 칸은 안 적어요. 글자 수가 넘치면 그 칸의 번호 */
export function checkProfile(raw: unknown, rules: CharRules): { ok: true; value: Record<string, string> } | { ok: false; field: string } {
  const o = obj(raw);
  const known = new Map(rules.pf.map((f) => [f.id, f]));
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(o)) {
    const f = known.get(k);
    const t = f && (f.ml ? bodyText(v, pfMax(f)) : lineText(v, pfMax(f)));
    if (!f || t === null || t === undefined) return { ok: false, field: k };
    if (t) out[k] = t;
  }
  return { ok: true, value: out };
}

export type CharValue = { name: string; pic: CharPic | null; profile: Record<string, string>; stats: Scores; traits: Scores; skill: SkillReq | null };

/** 신청할 때의 검사 — 틀린 칸의 이름(name · pic · profile · stats · traits · skill)을 돌려줘요 */
export function checkChar(raw: unknown, rules: CharRules): { ok: true; value: CharValue } | { ok: false; field: string } {
  const o = obj(raw);
  const bad = (field: string) => ({ ok: false as const, field });
  const name = charName(o.name);
  if (!name) return bad("name");
  const pic = charPic(o.pic);
  if (pic === undefined) return bad("pic");
  const pf = checkProfile(o.profile ?? {}, rules);
  if (!pf.ok) return bad("profile");
  const stats = exact(o.stats, rules.stats, R.stat);
  if (!stats || statLeft(stats, rules) !== 0) return bad("stats");
  let traits: Scores;
  if (hasTraits(rules)) {
    const t = exact(o.traits, rules.traits, R.trait);
    if (!t || traitLeft(t, rules) !== 0) return bad("traits");
    traits = t;
  } else traits = traitsOf({}, rules);
  let skill: SkillReq | null = null;
  if (rules.skill) {
    const s = obj(o.skill);
    const n = lineText(s.n, L.skill.n);
    const d = bodyText(s.d, L.skill.d)?.trim();
    if (!n || !d) return bad("skill");
    skill = { n, d };
  }
  return { ok: true, value: { name, pic, profile: pf.value, stats, traits, skill } };
}
/** 규칙의 칸과 똑같은 칸이 모두 있고 범위 안인가(모르는 칸이 섞여 있어도 거절) */
function exact(raw: unknown, defs: readonly { id: string }[], lim: { min: number; max: number }): Scores | null {
  const o = obj(raw);
  if (Object.keys(o).length !== defs.length) return null;
  const out: Scores = {};
  for (const d of defs) {
    const v = score(o[d.id], lim);
    if (v === null) return null;
    out[d.id] = v;
  }
  return out;
}

export const emptyDraft = (rules: CharRules): CharDraft => ({ name: "", pic: null, profile: {}, stats: statsOf({}, rules), traits: traitsOf({}, rules), skill: { n: "", d: "" }, step: 0 });

/** 만들던 글 칸 — 칸 길이를 넘친 것은 그만큼만(화면의 칸이 막고 있어서 보통은 안 넘쳐요) */
const cut = (raw: unknown, max: number) => (typeof raw === "string" ? [...raw.slice(0, max * 4)].slice(0, max).join("") : "");

/** 저장된 · 보내 온 "만들던 캐릭터"를 지금 규칙에 맞춰 읽어요 */
export function readDraft(raw: unknown, rules: CharRules): CharDraft {
  const o = obj(raw);
  const p = obj(o.profile);
  const profile: Record<string, string> = {};
  for (const f of rules.pf) if (typeof p[f.id] === "string" && p[f.id]) profile[f.id] = cut(p[f.id], pfMax(f));
  let stats = statsOf(o.stats, rules);
  if (statLeft(stats, rules) < 0) stats = statsOf({}, rules);
  let traits = hasTraits(rules) ? traitsOf(o.traits, rules) : traitsOf({}, rules);
  if (traitLeft(traits, rules) < 0) traits = traitsOf({}, rules);
  const s = obj(o.skill);
  const last = stepsOf(rules).length - 1;
  return {
    name: cut(o.name, L.name),
    pic: charPic(o.pic) ?? null,
    profile,
    stats,
    traits,
    skill: { n: cut(s.n, L.skill.n), d: cut(s.d, L.skill.d) },
    step: typeof o.step === "number" && Number.isInteger(o.step) && o.step > 0 ? Math.min(o.step, last) : 0,
  };
}

export type StepWhy = { k: "name" | "taken" | "skill_n" | "skill_d" } | { k: "left" | "over" | "trait_left"; n: number } | null;

/** 그 단계가 아직 안 끝난 까닭(끝났으면 null). taken = 서버가 알려 준 "같은 이름이 있어요" */
export function whyStep(step: CharStep, d: CharDraft, rules: CharRules, taken: boolean): StepWhy {
  switch (step) {
    case "pf":
      return !charName(d.name) ? { k: "name" } : taken ? { k: "taken" } : null;
    case "stat": {
      const left = statLeft(d.stats, rules);
      return left > 0 ? { k: "left", n: left } : left < 0 ? { k: "over", n: -left } : null;
    }
    case "trait": {
      const left = traitLeft(d.traits, rules);
      return left !== 0 ? { k: "trait_left", n: left } : null;
    }
    case "skill":
      return !d.skill.n.trim() ? { k: "skill_n" } : !d.skill.d.trim() ? { k: "skill_d" } : null;
    default:
      return null;
  }
}
/** 처음으로 안 끝난 단계의 자리(-1 = 모두 끝남) */
export const firstBad = (d: CharDraft, rules: CharRules, taken: boolean): number => stepsOf(rules).findIndex((s) => whyStep(s, d, rules, taken) !== null);
export const textLen = len;
