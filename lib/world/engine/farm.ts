/**
 * 키우기의 셈(W7-① · 기획서 F장 · 10장 · 시안 World-Sys `sxGrowV` · D11-W7-1 2장 ① ② ④ · 4장 · 7장) — 칸 · 심기 · 자라는 단계 · 돌보기 · 거두기 · 비우기.
 *
 * - 실제 시간으로 자라요. 저장하는 것은 "이번에 다 자라는 때"뿐이고 단계는 볼 때 셈해요(깨우는 길이 없어도 맞아요). 두어도 시들지 않고, 생산은 한 번 치만 기다려요.
 * - 돌보기는 심은 직후부터 간격마다 한 번 · 자라는(생산하는) 동안만. 거두면 보너스는 처음으로.
 * - 칸이 줄어도 심은 것은 그대로 거둘 수 있고, 새로 심는 것만 막혀요.
 */
import { farmWhole, type FarmDef, type FarmKind } from "../crafts";
import { FARM } from "../limits";
import { KT } from "../textCraft";
import { actLeft, spendAct } from "./acts";
import { campSlots } from "./base";
import type { RollV } from "./blocks";
import { chance, give, pickWeight, sayAct, sayRoll, spendFx, type MakeRes } from "./craft";
import { facLv } from "./facLv";
import { markRoll, payable, takeOpen } from "./quest";
import { passed, rollOne, sys1, type Board } from "./run";
import { sumOf, spendNext } from "./sheet";
import type { Kit, PlotRow, Sheet } from "./types";

const H = 3_600_000;
/** 캐릭터가 데리고 다니는 칸(2장 ①) — 베이스캠프의 칸은 그 장소 번호로(W7-② · base.ts의 campSlots) */
export const CARRY = "";
/** 칸 수 — 작물은 "키우기 칸" 효과까지 · 가축은 세계 설정의 수 */
export function slotsOf(s: Sheet, kit: Kit, k: FarmKind, place = CARRY): number {
  if (place !== CARRY) return campSlots(s, kit, k, place);
  const base = kit.plots?.[k] ?? (k === "crop" ? FARM.crop0 : FARM.ani0);
  return k === "ani" ? base : Math.min(FARM.slots, Math.max(0, base + Math.round(sumOf(s, kit, "farm_slots").n)));
}
export const plotsOf = (s: Pick<Sheet, "farm">, k: FarmKind, place = CARRY): PlotRow[] => (s.farm ?? []).filter((p) => p.k === k && p.place === place).sort((a, b) => a.at - b.at);
const speed = (fast: number) => (100 - fast) / 100;
/** 다 자라는 데 걸리는 시간(밀리초) */
export const growSpan = (f: FarmDef, fast: number): number => Math.round(f.stages.reduce((a, x) => a + x.h, 0) * H * speed(fast));

/** 지금 모습 — ripe = 거둘 수 있나 · stage = 몇 번째 단계(다 자랐거나 생산하는 중이면 단계 수) · next = 다음 단계(또는 다음 생산)까지 · left = 다 자랄 때까지 · pct = 자란 정도 */
export type PlotNow = { ripe: boolean; stage: number; next: number; left: number; pct: number; making: boolean };
export function plotNow(p: PlotRow, f: FarmDef | undefined, now: number): PlotNow {
  const left = Math.max(0, p.ends - now);
  const making = f?.after === "prod" && p.got > 0;
  const n = f?.stages.length ?? 0;
  const pct = left <= 0 ? 100 : Math.min(99, Math.max(0, Math.floor(((now - p.from) / Math.max(1, p.ends - p.from)) * 100)));
  if (left <= 0 || making || !f) return { ripe: left <= 0, stage: n, next: left, left, pct, making };
  // 단계의 경계 — 정의가 그사이 바뀌었어도 "다 자라는 때"에 맞춰 비율로
  const sum = f.stages.reduce((a, x) => a + x.h, 0) || 1;
  const at = ((now - p.from) / Math.max(1, p.ends - p.from)) * sum;
  let edge = 0;
  for (const [i, s] of f.stages.entries()) {
    edge += s.h;
    if (at < edge) return { ripe: false, stage: i, next: Math.max(1, Math.round(p.from + ((p.ends - p.from) * edge) / sum - now)), left, pct, making };
  }
  return { ripe: false, stage: n - 1, next: left, left, pct, making };
}
/** 다음에 돌볼 수 있는 때까지(0이면 지금) */
export const careWait = (p: PlotRow, f: FarmDef, now: number): number => (p.careAt === null ? 0 : Math.max(0, p.careAt + f.careH * H - now));

export type FarmWhy = "farm_gone" | "farm_slot" | "farm_full" | "farm_seed" | "farm_fac" | "farm_empty" | "farm_wait" | "farm_grown" | "farm_young" | "act_none";
const noAct = (s: Sheet, kit: Kit): boolean => { const n = actLeft(s, kit, "farm"); return n !== null && n < 1; };
/** place = 어느 칸에(데리고 다니는 칸 · 지금 있는 베이스캠프) — 시설에서만 키우는 것은 그 시설을 지은 베이스캠프의 칸에만(Y117) */
export function plantWhy(s: Sheet, f: FarmDef | undefined, at: number, kit: Kit, place = CARRY): FarmWhy | null {
  if (!f || f.hidden || !farmWhole(f) || !kit.item(f.seed)) return "farm_gone";
  // 씨앗이 없으면 없는 것과 같은 까닭이 아니라 "씨앗이 없어요" — 이름은 씨앗을 가진 사람에게만 보여요
  if (payable(s, f.seed, kit) < 1) return "farm_seed";
  if (!Number.isInteger(at) || at < 0 || at >= slotsOf(s, kit, f.fk, place)) return "farm_slot";
  if (plotsOf(s, f.fk, place).some((p) => p.at === at)) return "farm_full";
  if (f.where === "fac" && (place === CARRY || facLv(kit, f.fac, place) < 1)) return "farm_fac";
  return noAct(s, kit) ? "act_none" : null;
}
export function careWhy(s: Sheet, p: PlotRow | undefined, f: FarmDef | undefined, kit: Kit): FarmWhy | null {
  if (!p || !f) return "farm_empty";
  if (!f.care) return "farm_gone";
  if (p.ends <= kit.now) return "farm_grown";
  if (careWait(p, f, kit.now) > 0) return "farm_wait";
  return noAct(s, kit) ? "act_none" : null;
}
export const reapWhy = (p: PlotRow | undefined, f: FarmDef | undefined, now: number): FarmWhy | null => (!p || !f ? "farm_empty" : p.ends > now ? "farm_young" : null);

const put = (b: Board, char: string, plot: PlotRow): void => {
  const s = b.sheets.get(char)!;
  b.sheets.set(char, { ...s, farm: [...(s.farm ?? []).filter((p) => p.id !== plot.id), plot] });
};
const drop = (b: Board, char: string, id: string): void => {
  const s = b.sheets.get(char)!;
  b.sheets.set(char, { ...s, farm: (s.farm ?? []).filter((p) => p.id !== id) });
};
const spend = (b: Board, kit: Kit, char: string): void => void b.sheets.set(char, spendAct(b.sheets.get(char)!, kit, "farm", 1) ?? b.sheets.get(char)!);

export function doPlant(b: Board, kit: Kit, f: FarmDef, char: string, at: number, place = CARRY): void {
  spend(b, kit, char);
  b.sheets.set(char, takeOpen(b.sheets.get(char)!, f.seed, 1));
  const fast = Math.min(FARM.fast, Math.max(0, sumOf(b.sheets.get(char)!, kit, "grow_fast").p));
  b.sheets.set(char, spendNext(b.sheets.get(char)!, kit, "grow_fast"));
  put(b, char, { id: kit.id(), farm: f.id, place, k: f.fk, at, from: kit.now, ends: kit.now + growSpan(f, fast), fast, care: 0, careAt: null, got: 0 });
  sys1(b, kit, "room", KT.line.plant(b.sheets.get(char)!.name, f.n, f.fk === "ani"));
  sayAct(b, kit, char, "farm");
}
export function doCare(b: Board, kit: Kit, f: FarmDef, p: PlotRow, char: string): void {
  spend(b, kit, char);
  put(b, char, { ...p, care: Math.min(FARM.most, p.care + 1), careAt: kit.now });
  sys1(b, kit, "chars", KT.line.care(b.sheets.get(char)!.name, f.n, f.careN || KT.farm.careNo), [char]);
  sayAct(b, kit, char, "farm");
}
/** 거둬요 — 판정(있으면) → 수확물 → 그 뒤(사라짐 · 다시 자람 · 다음 생산). 가방에 다 안 들어가면 〈받을 것〉에 */
export function doReap(b: Board, kit: Kit, f: FarmDef, p: PlotRow, char: string): MakeRes {
  const name = b.sheets.get(char)!.name;
  let ok = true;
  let luck = false;
  let text = "";
  const care = f.care ? p.care * f.careV : 0;
  if (f.hchk) {
    const bonus = f.careB === "chk" ? care : 0;
    // 판정 종류가 없는 굴림이라 세계의 기본 주사위로(교육과 같게) · 돌봄 보너스는 성공수치에서 빼서 봐요
    const v: RollV = { memo: "", once: "no", kind: "battle", stat: f.hs, dc: f.hv - bonus, dice: { n: b.roll.dieN, m: b.roll.dieM }, who: "presser", coop: 0, rule: "any", hide: false, hmsg: "", crit: false };
    const r = rollOne(b, kit, v, char, name);
    ok = passed(r.res);
    if (ok) b.sheets.set(char, markRoll(b.sheets.get(char)!, kit, f.hs));
    if (!ok && chance(kit, spendFx(b, kit, char, "harvest_rate").p)) ok = luck = true;
    text = KT.res.reap(sayRoll(b, kit, v, r, f.hv, r.bonus + bonus), ok, luck);
  }
  // 수확량 보너스는 거둘 것이 실제로 나올 때만 써요(실패해서 하나도 안 나오면 남아요)
  const out = ok || f.failY === "half";
  const plus = (out && f.yield.length ? Math.round(spendFx(b, kit, char, "harvest_amt").n) : 0) + (f.careB === "amt" ? care : 0);
  const list = f.ymode === "one" && f.yield.length ? [f.yield[pickWeight(kit, f.yield.map((y) => y.w))]!] : f.yield;
  const got = list.flatMap((y) => {
    const it = kit.item(y.i);
    if (!it) return [];
    const full = Math.min(FARM.most, Math.max(0, y.a + (y.b > y.a ? kit.roll(1, y.b - y.a + 1) - 1 : 0) + plus));
    const n = ok ? full : f.failY === "half" && full > 0 ? Math.max(1, Math.floor(full / 2)) : 0; // 수확량을 빼는 효과로 0개면 실패해도 0개
    return n > 0 ? [{ it, n }] : [];
  });
  // 그 뒤의 칸 — 다시 자람은 처음 거둔 뒤 regN번 더(D11-W7-1 7장 9번) · 생산은 거둔 때부터 다시 한 번 치
  const again = f.after === "prod" ? Math.round(f.prodH * H * speed(p.fast)) : f.after === "regrow" && p.got < f.regN ? growSpan(f, p.fast) : 0;
  if (again > 0) put(b, char, { ...p, from: kit.now, ends: kit.now + again, care: 0, careAt: null, got: p.got + 1 });
  else drop(b, char, p.id);
  sys1(b, kit, "room", KT.line.reap(name, f.n, got.map((g) => ({ n: g.it.n, c: g.n })), !ok));
  for (const g of got) give(b, kit, char, g.it, g.n, "harvest");
  return { win: ok, text };
}
export function doClear(b: Board, kit: Kit, f: FarmDef | undefined, p: PlotRow, char: string): void {
  drop(b, char, p.id);
  sys1(b, kit, "chars", KT.line.clear(b.sheets.get(char)!.name, f?.n ?? ""), [char]);
}

/** 지금 받을 수 있는 완성품 · 거둘 수 있는 칸의 수와, 다음에 끝나는 때(없으면 null) — 시스템 탭의 딱지 */
export function dueOf(s: Pick<Sheet, "jobs" | "farm"> | undefined, now: number, on: { craft: boolean; farm: boolean }): { craft: number; farm: number; next: number | null } {
  const jobs = on.craft ? (s?.jobs ?? []).map((j) => j.ends) : [];
  const plots = on.farm ? (s?.farm ?? []).map((p) => p.ends) : [];
  const later = [...jobs, ...plots].filter((t) => t > now);
  return { craft: jobs.filter((t) => t <= now).length, farm: plots.filter((t) => t <= now).length, next: later.length ? Math.min(...later) : null };
}
