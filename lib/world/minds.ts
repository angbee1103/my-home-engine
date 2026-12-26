/**
 * 광기 표(목록 "광기 표")와 수치 도달 문구(목록 "수치 도달 문구") — W8-②-나 · 기획서 11장 · 시안 11-3 `KD.md` · `KD.rh` · D11-W8-2 1-4. 서버(엔진 · 문) · 연습실이 같은 모양을 써요.
 *
 * - ★ 열쇠(배포 뒤 못 바꿔요) — 시안의 칸 이름 그대로:
 *   광기 표(`madness`): t(글) · eff(효과) · dur(turn N턴 · hour 실제 N시간 · cure 풀 때까지) · durN / 뽑는 때는 세계의 목록 설정 `rules.lists.madness{ when(below N 이하로 떨어질 때마다 · zero 0이 될 때 · both 둘 다), n }`
 *   수치 도달 문구(`threshold`): bar(hp · pol · men) · at(수치) · dir(down 내려가서 · up 올라가서) · t(문구) · eff(효과). 목록 줄의 이름은 화면에 안 나와요
 * - 틀린 줄은 버리고 범위를 넘는 수는 잘라요. 효과의 검사(세계의 스탯이 있나)는 서버가 목록을 읽을 때 한 번 해요(게이지 · 상태이상과 같게).
 */
import { BARS, type BarKey } from "./keys";
import { MAD, REACH } from "./limits";
import { lineText } from "./text-clean";

export const MAD_DUR = ["turn", "hour", "cure"] as const;
export const MAD_WHEN = ["below", "zero", "both"] as const;
export const REACH_DIR = ["down", "up"] as const;
export type MadDef = { id: string; n: string; t: string; dur: (typeof MAD_DUR)[number]; durN: number; eff: unknown[]; hidden: boolean };
export type ReachDef = { id: string; bar: BarKey; at: number; dir: (typeof REACH_DIR)[number]; t: string; eff: unknown[] };
/** 뽑는 때 — n은 below · both에서만 써요 */
export type MadSet = { when: (typeof MAD_WHEN)[number]; n: number };
export const MAD_SET_0: MadSet = { when: "below", n: MAD.n0 };

type Raw = Record<string, unknown>;
const obj = (x: unknown): Raw => (x && typeof x === "object" && !Array.isArray(x) ? (x as Raw) : {});
const one = <T extends string>(x: unknown, list: readonly T[], d: T): T => ((list as readonly unknown[]).includes(x) ? (x as T) : d);
const num = (x: unknown, r: { min: number; max: number }, d: number): number => {
  const n = typeof x === "string" && x.trim() !== "" ? Number(x) : x;
  return typeof n === "number" && Number.isFinite(n) ? Math.min(r.max, Math.max(r.min, Math.round(n))) : d;
};
const cut = (x: unknown, max: number): string => (typeof x === "string" ? (lineText(x, max) ?? lineText([...x].slice(0, max).join(""), max) ?? "") : "");

export function readMad(id: string, name: string, raw: unknown, hidden = false): MadDef {
  const d = obj(raw);
  return { id, n: cut(name, MAD.name), t: cut(d.t, MAD.t), dur: one(d.dur, MAD_DUR, "turn"), durN: num(d.durN, MAD.durN, MAD.durN0), eff: Array.isArray(d.eff) ? d.eff.slice(0, MAD.eff) : [], hidden };
}
/** 상태를 안 골랐거나 문구가 빈 줄은 없는 줄 */
export function readReach(id: string, raw: unknown): ReachDef | null {
  const d = obj(raw);
  const t = cut(d.t, REACH.t);
  if (!(BARS as readonly unknown[]).includes(d.bar) || !t || typeof d.at !== "number") return null;
  const bar = d.bar as BarKey;
  return { id, bar, at: num(d.at, REACH.at, 0), dir: one(d.dir, REACH_DIR, bar === "pol" ? "up" : "down"), t, eff: Array.isArray(d.eff) ? d.eff.slice(0, REACH.eff) : [] };
}
export function readMadSet(raw: unknown): MadSet {
  const d = obj(raw);
  return { when: one(d.when, MAD_WHEN, MAD_SET_0.when), n: num(d.n, MAD.n, MAD_SET_0.n) };
}
