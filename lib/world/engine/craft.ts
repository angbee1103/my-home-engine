/**
 * 제작의 셈(W7-① · 기획서 F장 · 10장 · 시안 World-Sys `sxCraft` · D11 7장 · D11-W7-1 3장 · 7장) — 아는 레시피 · 만들 수 있나 · 판정 · 등급 · 만드는 중 · [받기].
 *
 * - 주사위 · 등급 · 끝나는 때는 여기(서버)에서만 정해요(Y106). 시간이 걸리는 것도 판정 · 등급은 **시작할 때**.
 * - 실패하면 재료가 전부 사라져요. 재료 보존 효과가 걸리면 한 번 굴려 전부 지켜요(그때는 "실패하면 나오는 것"도 없음).
 * - 재료로 쓸 수 있는 수 = 장착 중 · 걸어 둔 교환 · 퀘스트가 잠근 것을 뺀 수(payable — Y111).
 */
import { CRAFT } from "../limits";
import { recipeWhole, type CraftSet, type RecipeDef } from "../crafts";
import { dieOf, dieText } from "../rollRules";
import { KT, type RollSay } from "../textCraft";
import { TT as TRADE } from "../textTrade";
import { TT } from "../textTime";
import { actLeft, actMax, spendAct } from "./acts";
import { giveItem } from "./bag";
import type { RollV } from "./blocks";
import type { EffectKey } from "./effects";
import { facLv } from "./facLv";
import { knows } from "./know";
import { markRoll, payable, takeOpen } from "./quest";
import { passed, rollOne, sys1, type Board, type JRoll } from "./run";
import { endOf, sumOf } from "./sheet";
import { grant } from "./trade";
import type { ItemDef, JobRow, Kit, Sheet } from "./types";

/* ── 등급 ── */

/** 이 레시피의 등급 줄(낮은 것부터) — 등급이 없으면 null. item = 그 등급의 결과(비어 있으면 가까운 아래 등급의 것) */
export type GradeRow = { n: string; p: number; item: string };
export function gradeRows(r: RecipeDef, set: CraftSet | undefined): { how: CraftSet["craftHow"]; rows: GradeRow[] } | null {
  const how = set?.craftHow ?? "prob";
  const fill = (rows: GradeRow[]) => rows.map((x, i) => ({ ...x, item: x.item || rows.slice(0, i).reverse().find((y) => y.item)?.item || rows.find((y) => y.item)?.item || "" }));
  if (r.gm === "own") return r.own.length ? { how, rows: fill(r.own.map((o) => ({ n: o.n, p: o.p, item: o.i }))) } : null;
  if (r.gm === "none" || !set?.craftOn) return null;
  const at = how === "prob" ? set.craft : set.craftSc;
  return { how, rows: fill(set.craftN.map((n, i) => ({ n, p: at[i] ?? 0, item: r.g[i] || r.res }))) };
}
/** 등급이 없을 때의 결과(성공/실패만 · 세계에 등급이 없음) */
export const plainOut = (r: RecipeDef): { item: string; n: number } => (r.gm === "none" || r.res ? { item: r.res, n: r.resN } : { item: r.g.find((x) => x) ?? "", n: r.gN });
export const outCount = (r: RecipeDef, graded: boolean): number => (graded ? r.gN : plainOut(r).n);

/** 확률(%) 하나 — 0.01%까지 */
export const chance = (kit: Pick<Kit, "roll">, p: number): boolean => p > 0 && kit.roll(1, 10_000) <= p * 100;
/**
 * 등급 확률 효과(D11 7장 "가장 좋은 등급의 확률") — 가장 좋은 등급에 더하고, 가장 낮은 등급부터 그만큼 빼요(합은 그대로).
 */
export function shiftBest(p: readonly number[], by: number): number[] {
  const out = [...p];
  let left = Math.max(0, Math.min(by, out.slice(0, -1).reduce((a, x) => a + x, 0)));
  if (out.length < 2 || left <= 0) return out;
  out[out.length - 1]! += left;
  for (let i = 0; i < out.length - 1 && left > 0; i++) {
    const cut = Math.min(out[i]!, left);
    out[i]! -= cut;
    left -= cut;
  }
  return out;
}
/** 확률표로 등급 뽑기(합이 100이 아니어도 비율대로 · 모두 0이면 첫 등급) */
export function pickWeight(kit: Pick<Kit, "roll">, p: readonly number[]): number {
  const w = p.map((x) => Math.max(0, Math.round(x * 100)));
  const sum = w.reduce((a, x) => a + x, 0);
  if (sum <= 0) return 0;
  let x = kit.roll(1, sum);
  for (const [i, v] of w.entries()) if ((x -= v) <= 0) return i;
  return w.length - 1;
}
/** 점수 구간 — 넘은 만큼(margin)이 닿는 가장 높은 등급 */
export const pickScore = (p: readonly number[], margin: number): number => p.reduce((a, x, i) => (margin >= x ? i : a), 0);

/* ── 만들 수 있나 ── */

export type CraftWhy = "craft_gone" | "craft_mats" | "craft_fac" | "craft_full" | "act_none";
/** 시설이 있는 곳인가 — place = 지금 이 방의 장소. 그 베이스캠프의 그 시설이 정한 레벨 이상이어야 해요(W7-② · Y117) */
export const facReady = (r: Pick<RecipeDef, "where" | "fac" | "facLv">, kit: Pick<Kit, "base">, place: string | null): boolean => r.where !== "fac" || facLv(kit, r.fac, place) >= r.facLv;
export const matsNow = (s: Sheet, r: RecipeDef, kit: Kit): { i: string; have: number; need: number }[] => r.mats.map((m) => ({ i: m.i, have: payable(s, m.i, kit), need: m.c }));
export function craftWhy(s: Sheet, r: RecipeDef | undefined, kit: Kit, place: string | null = null): CraftWhy | null {
  // 안 배운 레시피 · 숨긴 레시피 · 다 안 만든 레시피 = 없는 레시피와 같은 답(Y104 · Y105)
  if (!r || r.hidden || !knows(s, r) || !recipeWhole(r)) return "craft_gone";
  if (matsNow(s, r, kit).some((m) => m.have < m.need)) return "craft_mats";
  if (!facReady(r, kit, place)) return "craft_fac";
  if (r.mins && (s.jobs ?? []).length >= CRAFT.jobs) return "craft_full";
  const left = actLeft(s, kit, "craft");
  return left !== null && left < 1 ? "act_none" : null;
}

/* ── 만들기 ── */

/** 판정 하나를 글로 — "계산까지"인 세계만(결과만이면 null). die = 굴린 주사위 */
export function sayRoll(b: Board, kit: Kit, v: RollV, r: JRoll, dc = v.dc, bonus = r.bonus): RollSay | null {
  if (b.roll.show !== "calc") return null;
  const stat = (kit.rules.stats.find((x) => x.id === v.stat) ?? kit.rules.traits.find((x) => x.id === v.stat))?.n ?? "";
  return { stat, v: r.stat, die: dieText(dieOf(b.roll, v.kind, v.dice)), dice: r.dice.reduce((a, x) => a + x, 0), bonus, total: r.dice.reduce((a, x) => a + x, 0) + r.stat + bonus, dc };
}
/** 이번 일에 걸린 효과의 값을 읽고 "다음 한 번"짜리는 써서 없애요 */
export function spendFx(b: Board, kit: Kit, char: string, keys: readonly EffectKey[]): Partial<Record<EffectKey, { n: number; p: number }>> {
  let s = b.sheets.get(char)!;
  const out = Object.fromEntries(keys.map((k) => [k, sumOf(s, kit, k)]));
  for (const k of keys) s = endOf(s, "next", k);
  if (s !== b.sheets.get(char)) b.sheets.set(char, s);
  return out;
}
/** 엔진이 주는 물건 — 가방에 다 안 들어가면 나머지는 〈받을 것〉에(그 사람에게만 한 줄) */
export function give(b: Board, kit: Kit, char: string, it: ItemDef, n: number, src: string, grade: number | null = null): void {
  const got = grant(b.sheets.get(char)!, it, n, kit, src, grade);
  b.sheets.set(char, got.s);
  if (got.kept) sys1(b, kit, "chars", TRADE.line.kept(got.s.name, it.n, got.kept), [char]);
}
/** 쓴 행동 횟수 한 줄(그 사람 · GM 쪽에게만 — P5) */
export function sayAct(b: Board, kit: Kit, char: string, k: "craft" | "farm"): void {
  const s = b.sheets.get(char)!;
  const max = actMax(s, kit, k);
  if (max) sys1(b, kit, "chars", TT.actUsed(k, 1, actLeft(s, kit, k) ?? 0, max), [char]);
}
/** 만든 · 거둔 결과. win = 판정 성공(★ ok로 부르지 않아요 — 문이 "거절"로 읽어서 되돌려 버려요) */
export type MakeRes = { win: boolean; text: string };

/** 만들어요(막힘은 부르는 쪽이 craftWhy로 먼저) — 판의 한 벌 · 줄을 바꾸고 누른 사람에게 보일 결과 글을 돌려줘요 */
export function doCraft(b: Board, kit: Kit, r: RecipeDef, char: string): MakeRes {
  const name = b.sheets.get(char)!.name;
  b.sheets.set(char, spendAct(b.sheets.get(char)!, kit, "craft", 1) ?? b.sheets.get(char)!);
  const v: RollV = { memo: "", once: "no", kind: "craft", stat: r.stat, dc: r.succ, dice: null, who: "presser", coop: 0, rule: "any", hide: false, hmsg: "", crit: false };
  const roll = rollOne(b, kit, v, char, name);
  const fx = spendFx(b, kit, char, ["craft_rate", "grade_prob", "grade_score", "mat_keep"]);
  const own = passed(roll.res);
  const luck = !own && chance(kit, fx.craft_rate!.p);
  const said = sayRoll(b, kit, v, roll);
  if (own) b.sheets.set(char, markRoll(b.sheets.get(char)!, kit, r.stat));
  const pay = () => b.sheets.set(char, r.mats.reduce((s, m) => takeOpen(s, m.i, m.c), b.sheets.get(char)!));
  if (!own && !luck) {
    const kept = chance(kit, fx.mat_keep!.p);
    if (!kept) pay();
    const it = !kept && r.fail ? kit.item(r.fail) : undefined;
    sys1(b, kit, "room", KT.line.fail(name, r.n, kept, it?.n ?? ""));
    if (it) give(b, kit, char, it, 1, "craft");
    sayAct(b, kit, char, "craft");
    return { win: false, text: KT.res.ng(said, kept, r.ngT) };
  }
  pay();
  const g = gradeRows(r, kit.craft);
  const idx = !g ? 0 : g.how === "prob" ? pickWeight(kit, shiftBest(g.rows.map((x) => x.p), fx.grade_prob!.p)) : pickScore(g.rows.map((x) => x.p), roll.total + fx.grade_score!.n - r.succ);
  const gn = g?.rows[idx]?.n ?? "";
  const n = outCount(r, !!g);
  const it = kit.item(g ? g.rows[idx]!.item : plainOut(r).item)!;
  // 물건에 붙는 등급은 "등급마다 효과 따로"인 아이템만(D11-W7-1 7장 3번)
  const grade = g && it.effG ? idx : null;
  const res = KT.res.ok(said, gn, g?.how ?? null, luck, r.okT);
  if (r.mins) {
    const ms = r.mins * 60_000;
    const s = b.sheets.get(char)!;
    const job: JobRow = { id: kit.id(), recipe: r.id, rn: r.n, item: it.id, grade, gn, n, at: kit.now, ends: kit.now + ms };
    b.sheets.set(char, { ...s, jobs: [...(s.jobs ?? []), job] });
    sys1(b, kit, "room", KT.line.start(name, r.n, ms));
    sayAct(b, kit, char, "craft");
    return { win: true, text: res + KT.res.wait(ms) };
  }
  sys1(b, kit, "room", KT.line.made(name, it.n, n, gn));
  give(b, kit, char, it, n, "craft", grade);
  sayAct(b, kit, char, "craft");
  return { win: true, text: res };
}
/** 결과로 나올 수 있는 물건이 모두 있나(목록에서 지워진 아이템이면 못 만드는 레시피) */
export const outsKnown = (r: RecipeDef, set: CraftSet | undefined, item: Kit["item"]): boolean => {
  const g = gradeRows(r, set);
  return r.mats.every((m) => !!item(m.i)) && (g ? g.rows.every((x) => !!item(x.item)) : !!item(plainOut(r).item));
};

/** [받기] — 다 된 것만 · 가방에 다 들어가야(반만 받기 없음 — Y107) */
export function takeJob(s: Sheet, id: string, kit: Kit): { ok: false; why: "job_gone" | "job_wait" | "no_room" } | { ok: true; s: Sheet; it: ItemDef; job: JobRow } {
  const job = (s.jobs ?? []).find((j) => j.id === id);
  const it = job && kit.item(job.item);
  if (!job || !it) return { ok: false, why: "job_gone" };
  if (job.ends > kit.now) return { ok: false, why: "job_wait" };
  const got = giveItem(s, it, job.n, kit, "strict", job.grade);
  return got.rest > 0 ? { ok: false, why: "no_room" } : { ok: true, s: { ...got.s, jobs: (s.jobs ?? []).filter((j) => j.id !== id) }, it, job };
}
