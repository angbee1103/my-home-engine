/**
 * 레시피 · 키울 것(목록 "레시피" · "키울 것" — W7-① · 기획서 F장 · 10장 · 시안 11-3 `KD.rc` · `KD.fm` · D11-W7-1 3장 · 4장)과 세계 설정 › 시스템 › 제작 · 키우기.
 * 서버(엔진 · 문) · 연습실 · 설정 화면이 같은 모양을 써요.
 *
 * - ★ 열쇠는 시안의 칸 이름 그대로예요(배포 뒤 못 바꿔요).
 *   레시피(`recipe`): gm(world 세계 기본 · none 성공/실패만 · own 이 레시피만 따로) · g0 ~ g4 · gN · res · resN · own[{ n, p, i }] · fail · mats[{ i, c }] · know(start · learn) ·
 *     where(any · fac) · fac · facLv · stat · succ · time(now · min) · mins · okT · ngT
 *   키울 것(`farm`): fk(crop · ani) · pic · seed · where · fac · stages[{ n, h, t, p }] · care · careN · careH · careB(chk · amt) · careV · hchk · hs · hv · ymode(all · one) · yield[{ i, a, b, w }] ·
 *     failY(none · half) · after(gone · regrow · prod) · regN · prodH
 *   세계 규칙(`rules`): craftOn · craftN · craftHow(prob · score) · craft · craftSc · farm{ crop, ani }
 * - 틀린 줄은 버리고 범위를 넘는 수는 잘라요(저장 · 붙여넣기 · 세계관 파일 · 백업 어디서 와도 같은 함수).
 */
import { CRAFT as C, FARM as F } from "./limits";
import { lineText } from "./text-clean";
import { fitPut, type Shot } from "./fit";

export const CRAFT_GM = ["world", "none", "own"] as const;
export const CRAFT_HOW = ["prob", "score"] as const;
export const MADE_AT = ["any", "fac"] as const;
export const FARM_KINDS = ["crop", "ani"] as const;
export type FarmKind = (typeof FARM_KINDS)[number];
export type RecipeDef = {
  id: string; n: string;
  gm: (typeof CRAFT_GM)[number]; /** 세계 기본: 등급마다 결과(다섯 칸 — 비면 빈 글) */ g: string[]; gN: number; res: string; resN: number; own: { n: string; p: number; i: string }[]; fail: string;
  mats: { i: string; c: number }[]; know: "start" | "learn"; where: (typeof MADE_AT)[number]; fac: string; facLv: number;
  stat: string; succ: number; /** 걸리는 시간(분 · 0 = 바로) */ mins: number; okT: string; ngT: string; hidden: boolean;
};
export type FarmDef = {
  id: string; n: string; fk: FarmKind; pic: string | null; fit?: Shot; seed: string; where: (typeof MADE_AT)[number]; fac: string;
  stages: { n: string; h: number; t: string; p: string | null; fit?: Shot }[];
  care: boolean; careN: string; careH: number; careB: "chk" | "amt"; careV: number; hchk: boolean; hs: string; hv: number;
  ymode: "all" | "one"; yield: { i: string; a: number; b: number; w: number }[]; failY: "none" | "half"; after: "gone" | "regrow" | "prod"; regN: number; prodH: number; hidden: boolean;
};

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const FILE = /^[A-Za-z0-9_-]{1,120}$/;
type Raw = Record<string, unknown>;
const obj = (x: unknown): Raw => (x && typeof x === "object" && !Array.isArray(x) ? (x as Raw) : {});
const rows = (x: unknown, max: number): Raw[] => (Array.isArray(x) ? x.slice(0, max).map(obj) : []);
const id = (x: unknown): string => (typeof x === "string" && ID.test(x) ? x : "");
const file = (x: unknown): string | null => (typeof x === "string" && FILE.test(x) ? x : null);
const one = <T extends string>(x: unknown, list: readonly T[], d: T): T => ((list as readonly unknown[]).includes(x) ? (x as T) : d);
const num = (x: unknown, r: { min: number; max: number }, d: number, step = 1): number => {
  const n = typeof x === "string" && x.trim() !== "" ? Number(x) : x;
  return typeof n === "number" && Number.isFinite(n) ? Math.min(r.max, Math.max(r.min, Math.round(n / step) * step)) : d;
};
const text = (x: unknown, max: number): string => (typeof x === "string" ? (lineText(x, max) ?? lineText([...x].slice(0, max).join(""), max) ?? "") : "");

/** 저장된 레시피 하나를 읽어요(목록 줄의 번호 · 이름 + data) */
export function readRecipe(rid: string, name: string, raw: unknown, hidden = false): RecipeDef {
  const d = obj(raw);
  const mats: RecipeDef["mats"] = [];
  for (const m of rows(d.mats, C.mats)) {
    const i = id(m.i);
    // 같은 재료를 두 번 적은 줄은 처음 것만(시안 "같은 재료를 두 줄로 못 써요")
    if (i && !mats.some((x) => x.i === i)) mats.push({ i, c: num(m.c, C.matN, 1) });
  }
  const own = rows(d.own, C.own.max).map((o) => ({ n: text(o.n, C.ownN), p: num(o.p, C.p, 0), i: id(o.i) }));
  const where = d.where === "fac" && id(d.fac) ? "fac" : "any";
  return {
    id: rid, n: text(name, C.name),
    gm: one(d.gm, CRAFT_GM, "world"), g: [d.g0, d.g1, d.g2, d.g3, d.g4].map(id), gN: num(d.gN, C.out, 1), res: id(d.res), resN: num(d.resN, C.out, 1), own, fail: id(d.fail),
    mats, know: d.know === "learn" ? "learn" : "start", where, fac: where === "fac" ? id(d.fac) : "", facLv: num(d.facLv, C.lv, 1),
    stat: id(d.stat), succ: num(d.succ, C.dc, 10), mins: d.time === "min" ? num(d.mins, C.mins, 30) : 0, okT: text(d.okT, C.say), ngT: text(d.ngT, C.say), hidden,
  };
}
/** 저장된 키울 것 하나를 읽어요 */
export function readFarm(fid: string, name: string, raw: unknown, hidden = false): FarmDef {
  const d = obj(raw);
  const where = d.where === "fac" && id(d.fac) ? "fac" : "any";
  return {
    id: fid, n: text(name, F.name), fk: d.fk === "ani" ? "ani" : "crop", pic: file(d.pic), ...fitPut(d.pic_fit), seed: id(d.seed), where, fac: where === "fac" ? id(d.fac) : "",
    stages: rows(d.stages, F.stages).map((s) => ({ n: text(s.n, F.stageN), h: num(s.h, F.stageH, 1, 0.5), t: text(s.t, F.stageT), p: file(s.p), ...fitPut(s.p_fit) })),
    care: d.care === true, careN: text(d.careN, F.careN), careH: num(d.careH, F.careH, 4), careB: d.careB === "chk" ? "chk" : "amt", careV: num(d.careV, F.careV, 1),
    hchk: d.hchk === true, hs: id(d.hs), hv: num(d.hv, F.hv, 10), ymode: d.ymode === "one" ? "one" : "all",
    yield: rows(d.yield, F.yield).flatMap((y) => {
      const i = id(y.i);
      const a = num(y.a, F.amt, 1);
      return i ? [{ i, a, b: Math.max(a, num(y.b, F.amt, a)), w: num(y.w, F.w, 1) }] : [];
    }),
    failY: d.failY === "half" ? "half" : "none", after: one(d.after, ["gone", "regrow", "prod"] as const, "gone"), regN: num(d.regN, F.regN, 1), prodH: num(d.prodH, F.prodH, 12), hidden,
  };
}
/** 만들 수 있는 레시피인가(이름 · 재료 하나 · 결과 하나는 꼭 — 아직 다 안 만든 레시피는 창에 안 떠요) */
export const recipeWhole = (r: RecipeDef): boolean => !!r.n && r.mats.length > 0 && (r.gm === "none" ? !!r.res : r.gm === "own" ? r.own.some((o) => o.i) : !!r.res || r.g.some((x) => x));
/** 키울 수 있는 것인가(시작 아이템 · 단계 하나 · 수확물 하나는 꼭) */
export const farmWhole = (f: FarmDef): boolean => !!f.n && !!f.seed && f.stages.length > 0 && f.yield.length > 0;
/** 그 레시피가 주고받는 물건들(실을 것) */
export const recipeItems = (r: RecipeDef): string[] => [...r.mats.map((m) => m.i), ...r.g, r.res, ...r.own.map((o) => o.i), r.fail].filter((x) => x);
export const farmItems = (f: FarmDef): string[] => [f.seed, ...f.yield.map((y) => y.i)].filter((x) => x);

/* ── 세계 설정 › 시스템 › 제작 · 키우기 ── */

/** 제작 등급 — craftOn = 등급이 있나 · craftN = 이름(낮은 것부터) · craftHow = 확률표 / 점수 구간 · craft = 확률 %(합 100) · craftSc = 성공수치 +N 이상(첫 등급은 늘 0) */
export type CraftSet = { craftOn: boolean; craftN: string[]; craftHow: (typeof CRAFT_HOW)[number]; craft: number[]; craftSc: number[] };
export type FarmSet = { crop: number; ani: number };
/** 새 세계의 처음 값 — 기획서대로 등급 없음. 켰을 때 채워지는 값은 시안의 예시(정하는 법은 확률표 — 처음부터 있는 특성 "요리사"가 등급 확률이라 · D11-W7-1 7장 1번) */
export const CRAFT_SET_0: CraftSet = { craftOn: false, craftN: ["보통", "좋음", "아주 좋음"], craftHow: "prob", craft: [60, 30, 10], craftSc: [0, 5, 10] };
export const FARM_SET_0: FarmSet = { crop: F.crop0, ani: F.ani0 };

export type CraftFault = "names" | "sum" | "steps";
/** 제작 설정의 검사(화면 · 서버가 같은 함수) — 틀리면 까닭(시안의 "고칠 것" 셋). 등급을 껐어도 값의 모양은 봐요 */
export function checkCraftSet(raw: unknown): { ok: true; value: CraftSet } | { ok: false; why: CraftFault | null } {
  const r = obj(raw);
  const no = (why: CraftFault | null) => ({ ok: false as const, why });
  if (Object.keys(r).some((k) => !["craftOn", "craftN", "craftHow", "craft", "craftSc"].includes(k))) return no(null);
  const n = Array.isArray(r.craftN) ? r.craftN.length : 0;
  if (typeof r.craftOn !== "boolean" || !(CRAFT_HOW as readonly unknown[]).includes(r.craftHow) || n < C.grades.min || n > C.grades.max) return no(null);
  const ints = (x: unknown, min: number, max: number): x is number[] => Array.isArray(x) && x.length === n && x.every((v) => typeof v === "number" && Number.isInteger(v) && v >= min && v <= max);
  if (!ints(r.craft, 0, 100) || !ints(r.craftSc, 0, C.sc.max) || r.craftSc[0] !== 0) return no(null);
  const names = (r.craftN as unknown[]).map((x) => (typeof x === "string" ? lineText(x, C.gradeN) : null));
  if (names.some((x) => x === null)) return no(null);
  const value: CraftSet = { craftOn: r.craftOn, craftN: names as string[], craftHow: r.craftHow as CraftSet["craftHow"], craft: r.craft, craftSc: r.craftSc };
  if (r.craftOn) {
    if (names.some((x) => !x)) return no("names");
    if (value.craftHow === "prob" && value.craft.reduce((a, x) => a + x, 0) !== 100) return no("sum");
    if (value.craftHow === "score" && value.craftSc.some((x, i) => i > 0 && x <= value.craftSc[i - 1]!)) return no("steps");
  }
  return { ok: true, value };
}
/** 저장된 규칙 묶음 → 제작 설정(없거나 틀리면 처음 값) */
export function craftSetOf(rules: unknown): CraftSet {
  const r = obj(rules);
  if (r.craftOn === undefined) return CRAFT_SET_0;
  const got = checkCraftSet({ craftOn: r.craftOn, craftN: r.craftN, craftHow: r.craftHow, craft: r.craft, craftSc: r.craftSc });
  return got.ok ? got.value : CRAFT_SET_0;
}
export function checkFarmSet(raw: unknown): FarmSet | null {
  const r = obj(raw);
  const ok = (x: unknown, l: { min: number; max: number }): x is number => typeof x === "number" && Number.isInteger(x) && x >= l.min && x <= l.max;
  return Object.keys(r).length === 2 && ok(r.crop, F.crop) && ok(r.ani, F.ani) ? { crop: r.crop, ani: r.ani } : null;
}
export const farmSetOf = (rules: unknown): FarmSet => checkFarmSet(obj(rules).farm) ?? FARM_SET_0;
/** 등급 수를 바꿀 때(시안: 늘리면 빈 이름 · 0% · 마지막 점수 +5) */
export function resizeGrades(c: CraftSet, n: number): CraftSet {
  const out = { ...c, craftN: c.craftN.slice(0, n), craft: c.craft.slice(0, n), craftSc: c.craftSc.slice(0, n) };
  while (out.craftN.length < n) {
    out.craftN.push("");
    out.craft.push(0);
    out.craftSc.push(Math.min(C.sc.max, (out.craftSc.at(-1) ?? 0) + 5));
  }
  return out;
}
