/**
 * 전투 한 라운드에서 때리고 맞는 셈(W8-① · W8-①-나 · 기획서 8장 · D11-W8-1 1장 · D11-W8-1b 5장 · 6장) — battle.ts의 resolve가 차례대로 불러요.
 *
 * - 공격값 = 공격 스탯 + 전투 주사위 + 공격 보너스 → 크리티컬 → 약점. 맞는 쪽은 **회피 → 방어값 → 받는 피해 줄이기**.
 * - 총(쏘기 · 타격)은 정해진 피해값만 — 크리티컬 · 공격 보너스 · 연속 공격이 안 붙고, 적에게 다 들어가요(확정 2026-12-25).
 * - 직접 공격하는 펫은 라운드마다 저절로 한 번(주인이 무엇을 내든 · 주인이 고른 적 — 확정 2026-12-26 · 2장 ⑤). 적의 대상 후보에도 들어가요(무게는 캐릭터의 절반).
 * - 한 사람(펫도)이 한 라운드에 맞는 것은 BATTLE.hits번까지 — 도발 · 대신 맞기도 그 안에서.
 */
import type { SkillCard } from "../flowCards";
import { combatStats, type BattleAct, type BLine } from "../battleCard";
import type { EnemyDef } from "../enemies";
import { BATTLE } from "../limits";
import { dieOf, dieText } from "../rollRules";
import { FT, dmgMax, dmgText } from "../textBattle";
import { SPT } from "../textSpar";
import { amountOf } from "./apply";
import { effectsOf } from "./bag";
import { foeAtk, foeSum, hurtFoe, type FoeRow } from "./foe";
import { ammoOf, gunOf } from "./gun";
import { rollAmt } from "./happen";
import { alivePet, fightsPet, hurtPet, petAtk, petName, syncPets } from "./lively";
import { takeOpen } from "./quest";
import type { Board } from "./run";
import { condOk, fxNow, scoreOf, spendNext, sumOf } from "./sheet";
import type { Amt, FxRow, Kit, Sheet } from "./types";

export type Add = (t: string, c?: BLine["c"]) => void;
/** 한 라운드의 판 — hits = 맞은 횟수(캐릭터 번호 · 펫은 "pet:주인") · got = 적마다 준 피해(반격) · back = 이 라운드에 부활한 사람(다음 라운드부터) · casts = 이 라운드에 쓴 스킬의 카드(결과 카드 앞에 차례로) */
export type Round = { b: Board; kit: Kit; foes: FoeRow[]; full: boolean; add: Add; hits: Map<string, number>; got: Map<string, Map<string, number>>; back: Set<string>; casts: SkillCard[]; taken: Record<string, number>; put: (id: string, s: Sheet) => void; name: (id: string) => string; fighters: () => string[]; /** 안 내서 그대로 받는 사람 */ late?: ReadonlySet<string>; /** 때리는 쪽이 변이한 캐릭터일 때 상대가 보는 적 번호(반격이 돌아갈 곳) — W8-②-나 · 대련이면 때리는 사람의 번호 */ as?: string; /** 대련(W8-③-나) — 총도 상대의 방어를 지나고 · 줄에 방어 셈까지 적어요 */ duel?: true };

export const aliveFoes = (list: readonly FoeRow[]): FoeRow[] => list.filter((f) => f.hp > 0 && !f.off);
export const targetFoe = (list: readonly FoeRow[], kit: Kit, id: string | null): FoeRow => { const l = aliveFoes(list); return l.find((f) => f.id === id) ?? l[kit.roll(1, l.length) - 1]!; };
/** 수치가 없는 효과(도발 · 확정 크리티컬 …)가 지금 걸려 있나 */
export const fxRowsOf = (s: Sheet, kit: Kit, k: FxRow["k"]): FxRow[] => fxNow(s, kit).filter((f) => f.k === k && condOk(f, s, kit));

/* ── 우리 편이 때려요 ── */

/* 적 자리에 선 캐릭터(변이 전투)의 사망 줄은 우리 편과 같이 battle.ts가 적어요 */
const downLine = (r: Round, f: FoeRow) => { if (f.hp === 0 && !f.ch) r.add(FT.line.foeDead(f.n, f.d.dieT), "ok"); };
type Cut = Pick<Round, "b" | "kit" | "put" | "taken" | "got" | "late" | "as">;
/** 정해진 피해를 그대로(총 · 반격) — 적이 캐릭터면 그 진짜 한 벌에 */
function cut(r: Cut, f: FoeRow, dmg: number, by: string | null): void {
  if (!f.ch) return void (f.hp = Math.max(0, f.hp - dmg));
  const s = r.b.sheets.get(f.ch)!;
  const hp = Math.max(0, s.bars.hp - dmg);
  if (hp !== s.bars.hp) r.put(f.ch, { ...s, bars: { ...s.bars, hp } });
  f.hp = hp;
  took(r, f.ch, by, dmg);
}
/** 맞은 만큼을 적어 둬요 — "받은 피해 합"과 반격이 써요 */
function took(r: Pick<Round, "taken" | "got">, id: string, by: string | null, dmg: number): void {
  if (dmg <= 0) return;
  r.taken[id] = Math.min(BATTLE.taken, (r.taken[id] ?? 0) + dmg);
  if (by === null) return;
  const m = r.got.get(id) ?? new Map<string, number>();
  r.got.set(id, m.set(by, (m.get(by) ?? 0) + dmg));
}
/** 공격이 들어가요 — 적이면 foe.ts의 셈, 캐릭터면(변이 전투) 맞는 쪽의 셈 그대로(회피 → 방어값 → 받는 피해 줄이기) */
function hurt(r: Cut, f: FoeRow, v: number, by: string): { dmg: number; miss: boolean; def: string; cut: number } {
  if (!f.ch) return { ...hurtFoe(f, v, r.kit), def: "", cut: 0 };
  const got = takeBlow(r.b.sheets.get(f.ch)!, v, r.kit, bareOf(r, f.ch));
  if (got.miss) return { dmg: 0, miss: true, def: "", cut: 0 };
  if (got.dmg) r.put(f.ch, got.s);
  f.hp = got.s.bars.hp;
  took(r, f.ch, r.as ?? by, got.dmg);
  return { dmg: got.dmg, miss: false, def: got.def, cut: got.cut };
}
const cutTag = (p: number): string => (p ? ` · ${FT.line.cutBy(p)}` : "");
const bareOf = (r: Pick<Round, "late" | "kit">, id: string): boolean => r.late?.has(id) === true && r.kit.fight!.set.miss === "hit";
/** 때릴 적 — 상대가 캐릭터들이면(변이한 캐릭터의 차례) 도발과 대신 맞기를 먼저 봐요. 한 사람이 한 라운드에 맞는 끝을 넘은 쪽은 빠져요(아무도 없으면 null) */
function aim(r: Round, want: string | null): FoeRow | null {
  if (!r.as) return targetFoe(r.foes, r.kit, want);
  const free = aliveFoes(r.foes).filter((f) => (r.hits.get(f.ch!) ?? 0) < BATTLE.hits);
  if (!free.length) return null;
  const has = (f: FoeRow, k: FxRow["k"]) => fxRowsOf(r.b.sheets.get(f.ch!)!, r.kit, k);
  const bait = free.filter((f) => has(f, "taunt").length);
  let to = bait.length ? bait[bait.length > 1 ? r.kit.roll(1, bait.length) - 1 : 0]! : targetFoe(free, r.kit, want);
  const guard = bait.length ? undefined : has(to, "cover").map((x) => free.find((f) => f.ch === x.pick && f !== to)).find((f) => f);
  if (guard) {
    r.add(FT.line.cover(guard.n, to.n));
    to = guard;
  }
  r.hits.set(to.ch!, (r.hits.get(to.ch!) ?? 0) + 1);
  return to;
}
/** 공격 · 쏘기 · 타격 */
export function strike(r: Round, id: string, a: Extract<BattleAct, { t: "hit" | "gun" }>): void {
  const { b, kit, full, add } = r;
  if (!aliveFoes(r.foes).length) return;
  const f = aim(r, a.foe);
  if (!f) return;
  const n = r.name(id);
  const s = b.sheets.get(id)!;
  const gun = a.t === "gun" ? gunOf(s, kit) : null;
  if (gun) {
    const down = (dmg: number) => cut(r, f, dmg, r.as ?? id);
    const list = ammoOf(s, gun, kit);
    const got = a.t === "gun" && a.ammo ? list.find((x) => x.it.id === a.ammo) : undefined;
    if (!got) {
      // 탄환이 없음(그사이 없어진 것도) — 총 자체의 피해로 타격
      const dmg = rollAmt(gun.gun!.hit, kit);
      if (r.duel) {
        const x = hurt(r, f, dmg, id);
        return add(x.miss ? FT.foe.dodge(f.n, n) : `${SPT.line.gun(n, f.n, gun.n, SPT.line.strike, `피해 ${calcOf(gun.gun!.hit, dmg)}`, x.def, x.dmg, f.hp, full, "")}${cutTag(x.cut)}`);
      }
      down(dmg);
      add(FT.line.strike(n, f.n, gun.n, calcOf(gun.gun!.hit, dmg), dmg, f.hp, f.d.hp, full));
      return downLine(r, f);
    }
    r.put(id, takeOpen(s, got.it.id, 1));
    const left = got.c - 1;
    // 따로 도는 판정 — 대성공 · 대실패를 켠 세계에서만(끈 세계는 늘 탄환 피해 그대로 · D11-W8-1 1장 ①)
    const R = b.roll;
    const die = dieOf(R, "battle", null);
    const aim = R.critOn ? kit.roll(die.n, die.m) : null;
    if (aim !== null && aim <= R.fumLo) return add(FT.line.miss(n, f.n, gun.n, got.it.n, left), "wn");
    const best = aim !== null && aim >= R.critHi;
    const dmg = best ? dmgMax(got.it.ammo!.dmg) : rollAmt(got.it.ammo!.dmg, kit);
    if (r.duel) {
      const x = hurt(r, f, dmg, id);
      const more = SPT.line.left(got.it.n, left);
      return add(x.miss ? `${FT.foe.dodge(f.n, n)}${more}` : `${SPT.line.gun(n, f.n, gun.n, SPT.line.shot, best ? `${FT.line.best} ${dmg}` : `피해 ${calcOf(got.it.ammo!.dmg, dmg)}`, x.def, x.dmg, f.hp, full, more)}${cutTag(x.cut)}`, best ? "ok" : undefined);
    }
    down(dmg);
    add(FT.line.shot(n, f.n, gun.n, best ? FT.line.best : full ? calcOf(got.it.ammo!.dmg, dmg) : dmgText(got.it.ammo!.dmg), dmg, f.hp, f.d.hp, got.it.n, left), best ? "ok" : undefined);
    return downLine(r, f);
  }
  // 연속 공격 — 그만큼 더(끝 BATTLE.multi) · 때릴 때마다 따로 굴려요. 같은 적을 때리다 쓰러지면 남은 적에게(무작위)
  const more = Math.round(sumOf(s, kit, "multi").n);
  if (more) r.put(id, spendNext(s, kit, "multi"));
  const times = Math.min(BATTLE.multi, Math.max(1, 1 + more));
  let to = f;
  for (let i = 0; i < times && aliveFoes(r.foes).length; i++) {
    if (to.hp <= 0 || (r.as && i > 0)) {
      const next = aim(r, r.as ? a.foe : null);
      if (!next) break;
      to = next;
    }
    const hit = blow(r, id, to.d);
    const got = hurt(r, to, hit.v, id);
    if (got.miss) add(FT.foe.dodge(to.n, n));
    else if (r.duel) add(`${SPT.line.hit(n, to.n, hit.t, hit.v, got.def, got.dmg, to.hp, full)}${cutTag(got.cut)}${hit.tags.map((t) => ` · ${t}`).join("")}`, hit.crit ? "ok" : undefined);
    else add(`${FT.line.hit(n, to.n, hit.t, got.dmg, to.hp, to.d.hp, full)}${[...hit.tags, ...(got.dmg < hit.v ? [FT.foe.cut(hit.v - got.dmg)] : [])].map((t) => ` · ${t}`).join("")}`, hit.crit ? "ok" : undefined);
    downLine(r, to);
  }
}
const calcOf = (a: Amt, dmg: number): string => (a.m ? `${dmgText(a)} (${dmg - a.add})` : dmgText(a));

/** 공격값 = 공격 스탯(무기의 분류가 정했으면 그 스탯) + 전투 주사위 + 공격 보너스 · 크리티컬 · 약점 */
function blow(r: Round, id: string, foe: EnemyDef): { v: number; t: string; crit: boolean; tags: string[] } {
  const { b, kit } = r;
  const s = b.sheets.get(id)!;
  const c = combatStats(kit);
  const arm = weaponOf(s, kit);
  const set = kit.fight!.set;
  const st = c.stat(arm?.a || set.atk);
  const die = dieOf(b.roll, "battle", null);
  const sv = scoreOf(s, kit, st.k, st.id);
  const d = kit.roll(die.n, die.m);
  const atk = sumOf(s, kit, "atk");
  let v = sv + d + atk.n;
  v = Math.max(0, Math.round((v * (100 + atk.p)) / 100));
  const { crHow, crPct, crEff } = set;
  const chance = (crHow === "range" ? 0 : crPct) + sumOf(s, kit, "crit_rate").p;
  const sure = fxRowsOf(s, kit, "sure_crit").length > 0;
  const crit = sure || (crHow !== "pct" && d === die.n * die.m) || (chance > 0 && kit.roll(1, 10_000) <= chance * 100);
  let t = `${st.n} ${sv} + ${dieText(die)} (${d})${atk.n ? ` ${atk.n > 0 ? "+" : "−"} ${arm?.n ? `${arm.n} ` : ""}${Math.abs(atk.n)}` : ""}${atk.p ? ` (${atk.p > 0 ? "+" : "−"}${Math.abs(atk.p)}%)` : ""}`;
  const tags: string[] = [];
  let used = spendNext(spendNext(s, kit, "atk"), kit, "crit_rate");
  if (crit) {
    tags.push(FT.line.crit);
    if (sure) used = spendNext(used, kit, "sure_crit");
    if (crEff === "x2") {
      const up = sumOf(s, kit, "crit_mult");
      const m = Math.max(1, Math.round((2 + up.n) * (100 + up.p)) / 100);
      v = Math.round(v * m);
      t += ` ×${m}`;
      used = spendNext(used, kit, "crit_mult");
    } else {
      const n = Math.max(1, 1 + Math.round(sumOf(s, kit, "crit_dice").n));
      const x = kit.roll(n, die.m);
      v += x;
      t += ` + ${n}D${die.m} (${x})`;
      used = spendNext(used, kit, "crit_dice");
    }
  }
  const weak = foe.weak.filter((x) => x.x === st.id || (arm?.cat && x.x === `cat:${arm.cat}`)).reduce((m, x) => Math.max(m, x.m), 1);
  if (weak > 1) { v = Math.round(v * weak); tags.push(FT.line.weak(weak)); t += ` ×${weak}`; }
  r.put(id, used);
  return { v, t, crit, tags };
}

/** 끼고 있는 무기 — 공격 보너스를 주거나 분류가 공격 스탯을 정한 장비(장비칸의 차례대로 첫 것) */
export function weaponOf(s: Sheet, kit: Kit): { n: string; a: string; cat: string } | null {
  const worn = kit.rules.eq.flatMap((e) => s.bag.filter((x) => x.slot === e.id).sort((x, y) => x.at - y.at));
  for (const r of worn) {
    const it = kit.item(r.item);
    if (!it || it.gun) continue;
    const a = kit.catA?.(it.cat) ?? "";
    if (a || effectsOf(it, r.grade).some((e) => e.k === "atk")) return { n: it.n, a, cat: it.cat };
  }
  return null;
}

/* ── 펫 ── */

/** 그 사람과 같이 싸우는 펫(직접 공격하는 펫만) — 이름 · 체력 · 끝 */
export function petIn(s: Sheet | undefined, kit: Kit): { n: string; hp: number; max: number } | null {
  const p = s?.alive ? alivePet(s, kit) : null;
  const d = p && kit.live!.pet(p.pet);
  return p && d && fightsPet(d, kit) ? { n: petName(p, d), hp: p.hp, max: d.hp } : null;
}
/** 펫이 한 번 때려요 — plus = "펫 공격 +N"으로 더 때릴 때의 덧셈. 돌려주는 것 = 줄의 글(못 때리면 빈 글) */
export function petHit(r: Pick<Round, "b" | "kit" | "name"> & Partial<Pick<Round, "put" | "taken" | "got" | "late" | "as">>, id: string, f: FoeRow, plus = 0): string {
  const s = r.b.sheets.get(id);
  const me = petIn(s, r.kit);
  if (!s || !me || f.hp <= 0) return "";
  const p = alivePet(s, r.kit)!;
  const v = Math.max(0, Math.round(amountOf({ parts: petAtk(r.kit.live!.pet(p.pet)!, p.grow), min: null, max: null }, s, s, r.kit)) + plus);
  if (!v) return "";
  const got = f.ch ? hurt({ ...r, put: r.put!, taken: r.taken!, got: r.got! }, f, v, id) : hurtFoe(f, v, r.kit);
  return got.miss ? FT.foe.dodge(f.n, me.n) : FT.line.petHit(me.n, r.name(id), f.n, got.dmg, f.hp, f.d.hp);
}
/** 라운드마다 저절로 — 주인이 고른 적(없거나 쓰러졌으면 무작위) */
export function petTurn(r: Round, id: string, foe: string | null): void {
  if (!petIn(r.b.sheets.get(id), r.kit) || !aliveFoes(r.foes).length) return;
  const f = aim(r, foe);
  if (!f) return;
  const t = petHit(r, id, f);
  if (t) r.add(t);
  downLine(r, f);
}

/* ── 적이 때려요 ── */

type Victim = { id: string; pet: boolean };
const keyOf = (v: Victim) => (v.pet ? `pet:${v.id}` : v.id);
/**
 * 누구를 때리나 — 도발한 사람이 있으면 그 사람 · 없으면 무작위(캐릭터 2 : 펫 1). 고른 사람을 대신 맞아 주는 사람이 있으면 그 사람이.
 * 이미 BATTLE.hits번 맞은 쪽은 후보에서 빠져요. 아무도 없으면 null
 */
function pickVictim(r: Round): { v: Victim; by: string | null } | null {
  const { b, kit } = r;
  const free = (v: Victim) => (r.hits.get(keyOf(v)) ?? 0) < BATTLE.hits;
  const who = r.fighters().filter((c) => !r.back.has(c));
  const chars = who.map((id): Victim => ({ id, pet: false })).filter(free);
  const bait = chars.filter((v) => fxRowsOf(b.sheets.get(v.id)!, kit, "taunt").length);
  if (bait.length) return { v: bait.length > 1 ? bait[kit.roll(1, bait.length) - 1]! : bait[0]!, by: null };
  const pets = who.map((id): Victim => ({ id, pet: true })).filter((v) => petIn(b.sheets.get(v.id), kit) && free(v));
  if (!chars.length && !pets.length) return null;
  // 펫이 없으면 사람 수대로 한 번만 굴려요
  const bag = pets.length ? [...chars.flatMap((v) => [v, v]), ...pets] : chars;
  const v = bag[kit.roll(1, bag.length) - 1]!;
  if (v.pet) return { v, by: null };
  const guard = fxRowsOf(b.sheets.get(v.id)!, kit, "cover").map((f) => f.pick).find((g) => g !== v.id && chars.some((x) => x.id === g));
  return guard ? { v: { id: guard, pet: false }, by: v.id } : { v, by: null };
}

/** 적 하나의 한 번 — 맞은 사람(펫이면 null)과 준 피해. late = 안 내서 그대로 받는 사람. more = 맞을 때 추가 효과(battle.ts가 넘겨요) · false면 때릴 사람이 없음 */
export function foeHits(r: Round, f: FoeRow, late: ReadonlySet<string>, more: (id: string) => string, first: string): boolean {
  const { b, kit, full, add } = r;
  const got = pickVictim(r);
  if (!got) return false;
  const { v } = got;
  r.hits.set(keyOf(v), (r.hits.get(keyOf(v)) ?? 0) + 1);
  if (first) add(`${f.n} — ${first}`);
  const s = b.sheets.get(v.id)!;
  const atk = foeAtk(f, Math.max(0, Math.round(amountOf({ parts: f.d.atk, min: null, max: null }, s, s, kit))), kit);
  if (v.pet) {
    const me = petIn(s, kit)!;
    const t = hurtPet(s, kit, atk);
    r.put(v.id, t);
    const hp = t.pet?.hp ?? 0;
    add(FT.line.foePet(f.n, me.n, r.name(v.id), atk, hp, me.max), atk ? "wn" : undefined);
    if (hp <= 0) for (const x of syncPets(kit, b.sheets)) b.out.faced.add(x);
    return true;
  }
  if (got.by) add(FT.line.cover(r.name(v.id), r.name(got.by)));
  const hit = takeBlow(s, atk, kit, late.has(v.id) && kit.fight!.set.miss === "hit");
  if (hit.miss) {
    add(FT.line.dodge(f.n, r.name(v.id)), "ok");
    return true;
  }
  const { dmg } = hit;
  let what = "";
  if (dmg) {
    r.put(v.id, hit.s);
    took(r, v.id, f.id, dmg);
    if (b.sheets.get(v.id)!.bars.hp > 0) what = more(v.id);
  }
  add(`${FT.line.foeHit(f.n, r.name(v.id), atk, hit.def, dmg, b.sheets.get(v.id)!.bars.hp, what, full)}${hit.cut ? ` · ${FT.line.cutBy(hit.cut)}` : ""}`, dmg ? "wn" : undefined);
  return true;
}
/** 캐릭터가 공격 v를 맞아요 — 회피 → 방어값 → 받는 피해 줄이기. bare = 안 내서 그대로 받음 */
export function takeBlow(s: Sheet, v: number, kit: Kit, bare: boolean): { s: Sheet; dmg: number; miss: boolean; def: string; cut: number } {
  const dodge = bare ? 0 : Math.min(100, sumOf(s, kit, "dodge").p);
  if (dodge > 0 && kit.roll(1, 100) <= dodge) return { s, dmg: 0, miss: true, def: "", cut: 0 };
  const def = bare ? { v: 0, t: FT.line.noDef } : guard(s, kit);
  const cut = bare ? 0 : Math.min(100, sumOf(s, kit, "dmg_cut").p);
  const dmg = Math.max(0, Math.round((Math.max(0, v - def.v) * (100 - cut)) / 100));
  return { s: dmg ? { ...s, bars: { ...s.bars, hp: Math.max(0, s.bars.hp - dmg) } } : s, dmg, miss: false, def: def.t, cut };
}
/** 방어값 = 방어 스탯 + 전투 주사위 + 방어 보너스 */
function guard(s: Sheet, kit: Kit): { v: number; t: string } {
  const st = combatStats(kit).stat(kit.fight!.set.def);
  const die = dieOf(kit.fight!.roll, "battle", null);
  const sv = scoreOf(s, kit, st.k, st.id);
  const d = kit.roll(die.n, die.m);
  const def = sumOf(s, kit, "def");
  const v = Math.max(0, Math.round(((sv + d + def.n) * (100 + def.p)) / 100));
  return { v, t: `${st.n} ${sv} + ${dieText(die)} (${d})${def.n ? ` ${def.n > 0 ? "+" : "−"} ${Math.abs(def.n)}` : ""}${def.p ? ` (${def.p > 0 ? "+" : "−"}${Math.abs(def.p)}%)` : ""} = ${v}` };
}
/** 적이 라운드마다 때리는 수(연속 공격 ±) */
export const foeTimes = (f: FoeRow, kit: Kit): number => Math.min(BATTLE.multi, Math.max(0, f.d.atkN + Math.round(foeSum(f, kit, "multi").n)));

/** 받은 피해 반격 — 라운드의 끝에, 나를 때린 적마다 그 적에게 받은 피해의 %. 적 하나에게 몰기로 한 것은 받은 피해를 모두 그 적에게(D11-W8-1b 5장) */
export function counters(r: Round): void {
  for (const id of r.fighters()) {
    const got = r.got.get(id);
    const s = r.b.sheets.get(id);
    if (!got || !s?.alive) continue;
    const rows = fxRowsOf(s, r.kit, "counter");
    const all = sumOf(s, r.kit, "counter").p;
    const sum = [...got.values()].reduce((a, x) => a + x, 0);
    const back = (f: FoeRow | undefined, dmg: number) => {
      if (!f || f.hp <= 0 || f.off || dmg <= 0) return;
      cut(r, f, dmg, null);
      r.add(FT.line.counter(r.name(id), f.n, dmg, f.hp, f.d.hp), "ok");
      downLine(r, f);
    };
    if (all > 0) for (const [fid, dmg] of got) back(r.foes.find((f) => f.id === fid), Math.round((dmg * all) / 100));
    for (const x of rows) if (x.pick) back(r.foes.find((f) => f.id === x.pick), Math.round((sum * x.amt) / 100));
    let t = spendNext(s, r.kit, "counter");
    for (const x of rows) if (x.pick && x.ends === "next") t = { ...t, fx: t.fx.flatMap((f) => (f.id !== x.id ? [f] : (f.uses ?? 1) > 1 ? [{ ...f, uses: f.uses! > 2 ? f.uses! - 1 : null }] : [])) };
    if (t !== s) r.put(id, t);
  }
}
