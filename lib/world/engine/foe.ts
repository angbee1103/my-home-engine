/**
 * 전투에서 적의 쪽(W8-①-나 · D11-W8-1b 4장 · 5장) — 적에게 걸린 효과와 상태이상 · 맞을 때의 셈 · 스킬과 물건이 적에게 하는 일.
 *
 * - 적은 체력과 공격력뿐이라, 걸 수 있는 것도 그 안에서만: 체력 ± · 행동 못 함 · 공격값 · 방어값 · 회피 · 받는 피해 · 연속 공격. 상태이상의 "민첩 −2" 같은 줄은 그 줄만 건너뛰어요.
 * - 걸린 것은 흐름의 기다림(w_runs.data.wait) 안에 있고 전투가 끝나면 사라져요. 실제 시간짜리 · "풀 때까지"는 그 전투 동안 · "실제 N분마다"는 라운드마다예요.
 * - **아군에게 가는 길이 여기에는 없어요**(Y164) — 적 목록만 받아요.
 */
import { AT } from "../textAil";
import { FT } from "../textBattle";
import type { BAil } from "../battleCard";
import type { EnemyDef } from "../enemies";
import { addAil, ailMark, endRow, hadAil } from "./ail";
import { amountOf } from "./apply";
import { fxLine } from "./happenText";
import type { AilRow, Effect, FxRow, Kit, Sheet } from "./types";

export type FoeRow = { id: string; n: string; hp: number; d: EnemyDef; /** 걸린 효과 · 상태이상(W8-①-나 — 앞에서 시작한 전투에는 없어요) */ fx?: FxRow[]; ails?: AilRow[]; /** 적 자리에 선 캐릭터(변이 전투 — W8-②-나 · mutBattle.ts). 체력 · 걸린 것은 그 캐릭터의 진짜 한 벌에 있고, 여기 hp는 거울이에요 */ ch?: string; /** 그 캐릭터가 변이에서 풀려 적이 아니게 됨 */ off?: true };

/** 적에게 이어지는 것으로 걸 수 있는 효과 */
const STAY: ReadonlySet<string> = new Set(["atk", "def", "dodge", "dmg_cut", "multi", "stun", "foe_atk_down"]);
/** 수치 조각이 "대상의 값"을 물을 때의 적 — 체력만 있어요 */
const asSheet = (f: FoeRow): Sheet => ({ id: f.id, name: f.n, alive: f.hp > 0, stats: {}, traits: {}, bars: { hp: f.hp, pol: 0, men: 0 }, money: 0, bag: [], fx: [], held: {}, claims: [] });
const amt = (e: Pick<Effect, "parts" | "min" | "max">, me: Sheet, f: FoeRow, kit: Kit): number => amountOf(e, me, asSheet(f), kit);

/** 지금 걸려 있는 이어지는 줄 — 상태이상의 "걸려 있는 동안"까지 */
function rowsOf(f: FoeRow, kit: Kit): Pick<FxRow, "k" | "pick" | "amt" | "unit">[] {
  const even: Kit = { ...kit, roll: (n, m) => Math.round((n * (m + 1)) / 2) };
  return [...(f.fx ?? []), ...(f.ails ?? []).flatMap((r) => (kit.ails?.get(r.ail)?.stay ?? []).filter((e) => STAY.has(e.k)).map((e) => ({ k: e.k, pick: e.pick, unit: e.unit, amt: amt(e, asSheet(f), f, even) * r.n })))];
}
export function foeSum(f: FoeRow, kit: Kit, k: Effect["k"]): { n: number; p: number } {
  const out = { n: 0, p: 0 };
  for (const x of rowsOf(f, kit)) if (x.k === k) out[x.unit] += x.amt;
  return out;
}
export const foeStunned = (f: FoeRow, kit: Kit): boolean => rowsOf(f, kit).some((x) => x.k === "stun" && (x.pick === "all" || x.pick === "battle"));
/** 카드에 보일 것 */
export const foeAils = (f: FoeRow, kit: Kit): BAil[] => (f.ails ?? []).flatMap((r) => { const d = kit.ails?.get(r.ail); return d ? [{ m: d.mark, n: d.n, lv: r.n }] : []; });
export const foeFxText = (f: FoeRow, kit: Kit): string[] => (f.fx ?? []).map((x) => fxLine(x, kit));

/** 적의 공격값 — 걸린 공격값 ± · 공격력 낮추기까지 */
export function foeAtk(f: FoeRow, base: number, kit: Kit): number {
  const [up, down] = [foeSum(f, kit, "atk"), foeSum(f, kit, "foe_atk_down")];
  return Math.max(0, Math.round(((base + up.n - down.n) * (100 + up.p - down.p)) / 100));
}
/** 공격이 적에게 들어가요 — 회피 → 방어값 → 받는 피해 줄이기(걸린 것이 있을 때만 · 적은 원래 방어하지 않아요). 총은 이 함수를 안 지나요(정해진 피해 그대로) */
export function hurtFoe(f: FoeRow, v: number, kit: Kit): { dmg: number; miss: boolean } {
  const dodge = Math.min(100, foeSum(f, kit, "dodge").p);
  if (dodge > 0 && kit.roll(1, 100) <= dodge) return { dmg: 0, miss: true };
  const def = foeSum(f, kit, "def");
  const cut = Math.min(100, foeSum(f, kit, "dmg_cut").p);
  const dmg = Math.max(0, Math.round((Math.max(0, v - def.n) * (100 - Math.min(100, def.p)) * (100 - cut)) / 10_000));
  f.hp = Math.max(0, f.hp - dmg);
  return { dmg, miss: false };
}
/** 적의 체력을 by만큼(스킬 · 물건 · 상태이상 — 방어 없이). 바뀐 만큼을 돌려줘요 */
export function moveFoe(f: FoeRow, by: number): number {
  const was = f.hp;
  f.hp = Math.min(f.d.hp, Math.max(0, Math.round(f.hp + by)));
  return f.hp - was;
}
const pctOf = (e: Effect, v: number, f: FoeRow): number => (e.unit === "p" ? (v * f.d.hp) / 100 : v);
const hpText = (f: FoeRow, by: number) => FT.foe.hp(f.n, by, f.hp, f.d.hp);

/** 이어지는 효과를 적에게 — 적의 특수 행동(자신을 세게)도 이 길로. "다음 N번"은 N턴으로 · 그 밖의 긴 지속은 이번 전투까지 */
export function foeRow(f: FoeRow, e: Effect, me: Sheet, from: string, kit: Kit): string {
  const v = e.parts.length ? amt(e, me, f, kit) : 0;
  if (!STAY.has(e.k) || (e.parts.length && v === 0)) return "";
  const left = e.dur === "turn" || e.dur === "next" ? (e.durN ?? 1) : null;
  const row: FxRow = { id: kit.id(), k: e.k, pick: e.pick, amt: v, unit: e.unit, cond: "none", condP: null, condV: null, ctx: "skill", from, ref: null, ends: left === null ? "bat" : "turn", left, until: null, ord: (f.fx ?? []).length };
  f.fx = [...(f.fx ?? []), row];
  return `${f.n} ${fxLine(row, kit)}`;
}
/**
 * 적이 대상인 효과 하나(kit.bat.foe) — list = 맞을 적들(이미 골라 둔 것). pet = 내 펫이 그 적을 한 번 때림(펫 공격 +N).
 * 돌려주는 것: 바뀐 것마다 한 조각 · 반격을 적 하나에게 몰 때는 쓴 사람의 새 한 벌(D11-W8-1b 5장)
 */
export function onFoes(e: Effect, me: Sheet, list: readonly FoeRow[], from: string, kit: Kit, pet: (f: FoeRow, plus: number) => string): { texts: string[]; s?: Sheet } {
  const texts: string[] = [];
  let s = me;
  for (const f of list) {
    if (f.hp <= 0) continue;
    switch (e.k) {
      case "hp": {
        const by = moveFoe(f, pctOf(e, amt(e, me, f, kit), f));
        if (by) texts.push(hpText(f, by));
        break;
      }
      case "aoe": {
        const by = moveFoe(f, -Math.abs(pctOf(e, amt(e, me, f, kit), f)));
        if (by) texts.push(hpText(f, by));
        break;
      }
      case "foe_ail": {
        const d = kit.ails?.on ? kit.ails.get(e.pick) : undefined;
        const got = d && addAil(f.ails ?? [], d, 0);
        if (!d || !got) break;
        f.ails = got.list;
        texts.push(`${f.n} ${AT.change(d.n, got.how, got.lv)}`);
        break;
      }
      case "pet_atk": {
        const t = pet(f, Math.round(amt(e, me, f, kit)));
        if (t) texts.push(t);
        break;
      }
      case "counter": {
        // 받은 피해를 이 적 하나에게 — 쓴 사람에게 적의 번호를 적어 둬요(전투가 끝나면 사라져요)
        const v = amt(e, me, f, kit);
        if (v === 0) break;
        const left = e.dur === "turn" ? (e.durN ?? 1) : null;
        const next = e.dur === "next";
        const row: FxRow = { id: kit.id(), k: "counter", pick: f.id, amt: v, unit: "p", cond: e.cond, condP: e.condP ?? null, condV: e.condV ?? null, ctx: "skill", from, ref: null, ends: left !== null ? "turn" : next ? "next" : "bat", left, until: null, ...(next && (e.durN ?? 1) > 1 ? { uses: e.durN! } : {}), ord: s.fx.reduce((a, x) => Math.max(a, x.ord), 0) + 1 };
        s = { ...s, fx: [...s.fx, row] };
        texts.push(FT.foe.back(f.n, v));
        break;
      }
      default: {
        const t = foeRow(f, e, me, from, kit);
        if (t) texts.push(t);
      }
    }
  }
  return s === me ? { texts } : { texts, s };
}

/** 적이 맞을 때 쓰이는 것(방어값 · 회피 · 받는 피해) — 우리 편의 차례부터 세요. 나머지(행동 못 함 · 공격값 …)는 적의 차례부터 */
const GUARD: ReadonlySet<string> = new Set(["def", "dodge", "dmg_cut"]);
/**
 * 이 라운드 끝에 줄어들 것(전투의 "N턴" = 그 효과가 쓰이는 차례 N번 — D11-W8-1b 12장) — 우리 편의 차례 앞(at "start")과 적의 차례 앞("turn")에 한 번씩 봐요.
 * 그래서 "한 턴 멈춤"을 이 라운드에 걸면 적은 이번 차례 한 번만 쉬어요. 체력이 깎이는 상태이상은 걸린 다음 라운드부터(우리 편과 같게)
 */
export const foeMarks = (f: FoeRow, kit: Kit, at: "start" | "turn"): string[] => [
  ...(f.fx ?? []).filter((x) => GUARD.has(x.k) === (at === "start")).map((x) => x.id),
  ...(f.ails ?? []).filter((r) => (kit.ails?.get(r.ail)?.now.length ? at === "start" : at === "turn")).map((r) => ailMark(r)),
];
/** 라운드의 끝 — 상태이상의 효과(체력만) → 남은 턴. 돌려주는 것 = 줄의 글들 */
export function foeEnd(f: FoeRow, kit: Kit, marks: readonly string[]): string[] {
  const out: string[] = [];
  const me = asSheet(f);
  for (const r of f.ails ?? []) {
    const d = kit.ails?.get(r.ail);
    if (!d || !hadAil(marks, r.ail) || f.hp <= 0) continue;
    let by = 0;
    for (const e of d.now) if (e.k === "hp") for (let i = 0; i < r.n && f.hp > 0; i++) by += moveFoe(f, pctOf(e, amt(e, me, f, kit), f));
    if (by) out.push(AT.tick(d.n, hpText(f, by)));
  }
  const over: string[] = [];
  if (f.ails) f.ails = f.ails.flatMap((r) => { const x = endRow(r, kit, marks); if (!x) over.push(kit.ails!.get(r.ail)!.n); return x ? [x] : []; });
  if (over.length && f.hp > 0) out.push(`${f.n} ${AT.over(over)}`);
  if (f.fx) f.fx = f.fx.flatMap((x) => (x.left === null || !marks.includes(x.id) ? [x] : x.left > 1 ? [{ ...x, left: x.left - 1 }] : []));
  return out;
}
