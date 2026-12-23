/**
 * 거점의 셈(W7-② · 기획서 10장 · 시안 World-Sys `sxBaseV` `sxBuild` · D11 8-6 · D11-W7-2 2장 ① · 3장 · 7장) — 짓기 · 레벨 올리기 · 비용 · 짓는 조건 · 시설 효과 · 베이스캠프의 키우기 칸.
 *
 * - 화면은 무엇을 · 어디서 낼지만 보내요. 다음 레벨 · 비용 · 효과는 여기(서버)에서만 정해요(Y116).
 * - 시설 효과는 **그 베이스캠프에 지금 있는 캐릭터에게만** 걸려요(확정 2026-12-23 · 2장 ①) — 장소 효과 "머무는 동안"과 같은 길(kit.stay · 저장하지 않고 셀 때만).
 *   지금 레벨의 효과만 들어요(레벨마다 적힌 것을 더하지 않아요 — 시안 "지금 2레벨 · 등급 확률 +5% / 다음 3레벨 · +10%").
 * - "키우기 칸" 효과는 그 베이스캠프의 칸으로 가고, 데리고 다니는 칸에는 안 붙어요(7장 2 · 3번). DB도 시계도 몰라요.
 */
import { facAt, paysOf, type FacilityDef, type PayFrom } from "../bases";
import type { FarmKind } from "../crafts";
import type { BarKey } from "../keys";
import { FARM } from "../limits";
import { ET } from "../textBase";
import { effectLater, amountOf } from "./apply";
import type { Entry } from "./blocks";
import { check, check1, type Cond } from "./cond";
import { facLv, lvKey } from "./facLv";
import { payable, takeOpen } from "./quest";
import { condCtx, sys1, type Board } from "./run";
import { condOk } from "./sheet";
import { storeHave, storePay, type StoreRow } from "./store";
import type { Effect, FxRow, Kit, Sheet } from "./types";
import { validEffect, type EffectWorld } from "./valid";

/* ── 효과 ── */

const worldOf = (kit: Kit): EffectWorld => ({
  stats: kit.rules.stats, traits: kit.rules.traits,
  bars: Object.fromEntries(Object.entries(kit.rules.bars).map(([k, b]) => [k, { on: b.on }])) as Record<BarKey, { on: boolean }>,
});
/** 그 시설의 그 레벨 효과(이 세계에 맞고 지금 엔진이 할 수 있는 것만) */
export function facEffects(f: FacilityDef, lv: number, kit: Kit): Effect[] {
  const w = worldOf(kit);
  return (f.levels[lv - 1]?.eff ?? []).flatMap((raw) => {
    const got = validEffect(raw, { ctx: "fac" }, w);
    return got.ok && !effectLater(got.value) ? [got.value] : [];
  });
}
/** 주사위 조각은 평균값으로(볼 때마다 값이 바뀌지 않게 — 장소 효과와 같게) */
const even = (kit: Kit): Kit => ({ ...kit, roll: (n, m) => Math.round((n * (m + 1)) / 2) });
/** 그 베이스캠프에 지은 시설들(지금 레벨과 같이) */
export const builtAt = (kit: Pick<Kit, "base">, place: string | null | undefined): { f: FacilityDef; lv: number }[] =>
  (kit.base?.facs ?? []).flatMap((f) => { const lv = facLv(kit, f.id, place); return lv > 0 ? [{ f, lv }] : []; });
/**
 * 그 베이스캠프에 있는 캐릭터에게 지금 걸리는 시설 효과의 줄(kit.stay에 같이 달아요) — 키우기 칸은 빼요(아래 campSlots).
 * 이름은 "시설 효과"로만: 걸린 효과는 구경꾼도 보는 겉이라, 무엇을 지었는지가 새지 않게(Y113)
 */
export function facRows(kit: Kit, place: string | null | undefined, s: Sheet): FxRow[] {
  const k = even(kit);
  return builtAt(kit, place).flatMap(({ f, lv }) =>
    facEffects(f, lv, kit).flatMap((e, i): FxRow[] => {
      if (e.k === "farm_slots") return [];
      const amt = amountOf(e, s, s, k);
      if (amt === 0 && e.unit !== "n") return [];
      return [{ id: `fac:${f.id}:${i}`, k: e.k, pick: e.pick, amt, unit: e.unit, cond: e.cond, condP: e.condP ?? null, condV: e.condV ?? null, ctx: "fac", from: ET.fxHead, ref: f.id, ends: "move", left: null, until: null, ord: 20_000 + i }];
    }),
  );
}

/* ── 베이스캠프의 키우기 칸 ── */

/**
 * 그 베이스캠프의 칸 수 = 세계 설정의 기본 칸 + 그곳 시설의 "키우기 칸" 효과(작물만). **그 종류를 키우는 시설을 지은 곳에만** 생겨요(7장 2번):
 * 그 시설에서만 키우는 것이 목록에 있거나(kit.base.farmFacs), 지금 레벨에 "키우기 칸" 효과가 있는 시설(작물 칸)
 */
export function campSlots(s: Sheet, kit: Kit, k: FarmKind, place: string): number {
  let open = false;
  let plus = 0;
  for (const { f, lv } of builtAt(kit, place)) {
    if (kit.base!.farmFacs.get(f.id)?.has(k)) open = true;
    if (k !== "crop") continue;
    for (const e of facEffects(f, lv, kit)) {
      if (e.k !== "farm_slots") continue;
      open = true;
      if (condOk({ cond: e.cond, condP: e.condP ?? null, condV: e.condV ?? null }, s, kit)) plus += amountOf(e, s, s, even(kit));
    }
  }
  const base = kit.plots?.[k] ?? (k === "crop" ? FARM.crop0 : FARM.ani0);
  return open ? Math.min(FARM.slots, Math.max(0, base + Math.round(plus))) : 0;
}

/* ── 짓기 · 올리기 ── */

/** 여기 지을 수 있는(또는 이미 지은) 시설들 — 숨긴 것 · 여기 못 짓는 것 · 이름 없는 것은 안 보여요(Y114) */
export const facsHere = (kit: Pick<Kit, "base">, place: string): FacilityDef[] => (kit.base?.facs ?? []).filter((f) => !f.hidden && !!f.n && facAt(f, place));

export type Lack = { n: string; have: number; need: number };
export type BuildNo = { why: "base_gone" | "base_place" | "base_max" | "base_pay" } | { why: "base_cond"; need: Cond | null } | { why: "base_cost"; lack: Lack[]; coin: { have: number; need: number } | null };
/** 짓는 조건 가운데 안 맞는 줄(없으면 null) — 다른 시설의 레벨 줄을 먼저(까닭을 알려 줄 수 있는 것 · 7장 5번) */
export function condMiss(b: Board, kit: Kit, f: FacilityDef, char: string): Cond | null {
  const x = condCtx(b, kit, char);
  const miss = f.conds.filter((c) => !check1(c, x));
  return miss.find((c) => c.what === "fac") ?? miss[0] ?? null;
}
/** 비용이 모자란 것 — 화폐는 늘 그 캐릭터의 돈 · 물건은 고른 한 곳에서 전부(7장 4번) */
export function costMiss(f: FacilityDef, lv: number, s: Sheet, pay: PayFrom, store: readonly StoreRow[], kit: Kit): Extract<BuildNo, { why: "base_cost" }> | null {
  const next = f.levels[lv]!;
  const lack = next.items.flatMap((x): Lack[] => {
    const have = pay === "box" ? storeHave(store, x.i, kit) : payable(s, x.i, kit);
    return have < x.c ? [{ n: kit.item(x.i)?.n ?? "", have, need: x.c }] : [];
  });
  const coin = s.money < next.coin ? { have: s.money, need: next.coin } : null;
  return lack.length || coin ? { why: "base_cost", lack, coin } : null;
}
export function buildNo(b: Board, kit: Kit, f: FacilityDef | undefined, char: string, pay: PayFrom, store: readonly StoreRow[]): BuildNo | null {
  const place = b.place;
  if (!place || !kit.base?.camps.has(place)) return { why: "base_place" };
  // 숨긴 시설 · 여기 못 짓는 시설 = 없는 시설과 같은 답(Y114 · Y115)
  if (!f || !facsHere(kit, place).some((x) => x.id === f.id)) return { why: "base_gone" };
  const lv = facLv(kit, f.id, place);
  if (lv >= f.maxLv) return { why: "base_max" };
  // 비용으로 드는 물건이 목록에서 지워졌으면 지을 수 없어요
  if (f.levels[lv]!.items.some((x) => !kit.item(x.i))) return { why: "base_gone" };
  if (f.conds.length && !check(f.conds, condCtx(b, kit, char))) return { why: "base_cond", need: condMiss(b, kit, f, char) };
  if (!paysOf(f, b.sys.storage).includes(pay)) return { why: "base_pay" };
  return costMiss(f, lv, b.sheets.get(char)!, pay, store, kit);
}

/**
 * 이번에 열리는 진입의 이름 — 그 시설의 레벨을 조건으로 걸었거나 그 시설의 진입인 것 가운데, 앞에는 안 맞고 이제 맞는 것.
 * **안 맞을 때 "잠김"으로 둔 진입만**(버튼은 이미 보이던 것). "숨김"으로 둔 것은 GM이 감춘 것이라 안 알려 줘요(Y114 · 7장 6번)
 */
export function newEntries(b: Board, kit: Kit, entries: readonly Entry[], fac: string, from: number, to: number): string[] {
  const ok = (e: Entry, lv: number): boolean => {
    const k: Kit = { ...kit, base: { ...kit.base!, lv: new Map(kit.base!.lv).set(lvKey(fac, b.place!), lv) } };
    const rows = e.conds.filter((c) => c.what === "fac" && c.name === fac);
    return rows.every((c) => check1(c, condCtx(b, k, null))) && !(e.kind === "facility" && e.open === fac && lv < 1);
  };
  return entries.filter((e) => e.hide === "lock" && ((e.kind === "facility" && e.open === fac) || e.conds.some((c) => c.what === "fac" && c.name === fac)) && !ok(e, from) && ok(e, to)).map((e) => e.name);
}

/** 지어요(막힘은 부르는 쪽이 buildNo로 먼저) — 비용을 빼고 · 레벨을 하나 올리고 · 방 모두에게 한 줄. 돌려주는 것 = 새 레벨과 비용을 낸 뒤의 창고 */
export function doBuild(b: Board, kit: Kit, f: FacilityDef, char: string, pay: PayFrom, store: readonly StoreRow[], entries: readonly Entry[], say: (list: readonly Effect[]) => string): { lv: number; store: StoreRow[] } {
  const place = b.place!;
  const from = facLv(kit, f.id, place);
  const cost = f.levels[from]!;
  let s = b.sheets.get(char)!;
  if (cost.coin) s = { ...s, money: s.money - cost.coin };
  if (pay === "inv") s = cost.items.reduce((a, x) => takeOpen(a, x.i, x.c), s);
  if (s !== b.sheets.get(char)) b.sheets.set(char, s);
  const news = newEntries(b, kit, entries, f.id, from, from + 1);
  // 이 거래의 뒤 셈(조건 · 진입)도 새 레벨로
  kit.base = { ...kit.base!, lv: new Map(kit.base!.lv).set(lvKey(f.id, place), from + 1) };
  sys1(b, kit, "room", ET.line.built(s.name, f.n, from + 1, say(facEffects(f, from + 1, kit)), news));
  return { lv: from + 1, store: pay === "box" ? storePay(store, cost.items) : [...store] };
}
