/**
 * 변이 · 광기 · 수치 도달의 셈(W8-②-나 · 기획서 11장 · 시안 World-Set `bars` · World-Mgr `KD.md` · `KD.rh` · D11-W8-2 1-3 · 1-4 · 3장). DB도 시계도 몰라요.
 *
 * - **선을 지났나**는 막대가 바뀌는 곳마다 보지 않고, 마지막으로 본 때의 막대(sheet.chk)와 지금 막대를 견줘요 — 블록 하나 · 전투의 행동 하나 · 물건 하나가 끝날 때마다(death.ts의 reap · fallOne, 가방의 문은 fallIn).
 *   방을 모르는 곳(1분 예약 · 세계를 열 때)에서 바뀐 것은 chk가 그대로 남아서, 그 캐릭터가 든 방에서 이어서 봐요(체력 0을 그 방에서 사망으로 적는 것과 같게).
 * - 체력은 0이면 늘(있는 그대로) · 오염도와 정신력은 **끝에 새로 닿을 때만**이에요. 그래야 GM이 끝 설정을 바꾼 순간 이미 끝에 있던 사람이 한꺼번에 쓰러지지 않고, 변이를 푼 사람이 다른 상태 때문에 곧바로 다시 변이하지 않아요.
 * - 변이: 유예는 세계의 흐르는 시계로 흐르고, 다 지나면 사망(death.ts의 dies). 변이한 채 체력 0이면 사망. 변이한 동안 효과는 저장하지 않고 셀 때만 더해요(상태이상과 같은 방식).
 * - 광기: "N 이하로"는 N을 지나 내려갈 때 한 번. 이미 있는 증상이 뽑히면 기간만 새로 세요. "풀 때까지"인 증상은 정신력이 뽑는 수치 위로 돌아오면 풀려요.
 * - 수치 도달 문구는 캐릭터마다 처음 한 번. 이어지는 효과는 닿은 뒤로 수치가 넘어 있는 동안이에요.
 */
import { BARS, type BarEnd, type BarKey } from "../keys";
import { BAR, MAD, MUT } from "../limits";
import { AT } from "../textAil";
import { BDT } from "../textBody";
import type { MadDef, ReachDef } from "../minds";
import { amountOf, applyEffects, effectLater } from "./apply";
import { mergeText } from "./placeFx";
import type { Change, Effect, FxRow, Kit, MadRow, MadUse, MindKit, ReachUse, Sheet } from "./types";
import { validEffect, type EffectWorld } from "./valid";

const H = 3_600_000;
/** 셀 때만 더하는 줄의 번호 앞머리 — 변이와 광기 증상은 화면에 저마다 한 줄로 따로 나와요 */
export const MUT_FX = "mut:";
export const MAD_FX = "mad:";
export const REACH_FX = "rch:";
export const flowOf = (kit: Pick<Kit, "live" | "now">): number => kit.live?.flow ?? kit.now;

/* ── 목록을 읽을 때 한 번 ── */

const split = (raw: readonly unknown[], ctx: "mad" | "reach" | "mut", w: EffectWorld): { now: Effect[]; stay: Effect[] } => {
  const list = raw.flatMap((e) => { const got = validEffect(e, { ctx }, w); return got.ok && !effectLater(got.value) ? [got.value] : []; });
  return { now: list.filter((e) => e.dur === "now"), stay: list.filter((e) => e.dur === "always") };
};
export const madUse = (d: MadDef, w: EffectWorld): MadUse => ({ ...d, ...split(d.eff, "mad", w) });
export const reachUse = (d: ReachDef, w: EffectWorld): ReachUse => ({ ...d, ...split(d.eff, "reach", w) });
/** 상태마다 변이한 동안 효과 */
export const mutUse = (bars: Record<BarKey, { mutE?: readonly unknown[] }>, w: EffectWorld): MindKit["mut"] => Object.fromEntries(BARS.flatMap((k) => { const { stay } = split(bars[k].mutE ?? [], "mut", w); return stay.length ? [[k, stay]] : []; }));

/* ── 지금 ── */

export const endOfBar = (r: Pick<Kit, "rules">["rules"], k: BarKey): BarEnd => (!r.bars[k].on ? "none" : (r.bars[k].end ?? (k === "hp" ? "death" : "none")));
export const mutName = (kit: Pick<Kit, "rules">, k: BarKey): string => kit.rules.bars[k].mut || BDT.noName;
/** 지금 있는 광기 증상 — 종류를 아는 것만(시스템을 끄면 없음) */
export const madsOf = (s: Pick<Sheet, "mads">, kit: Pick<Kit, "mind">): { r: MadRow; d: MadUse }[] => (!kit.mind?.on || !s.mads?.length ? [] : s.mads.flatMap((r) => { const d = kit.mind!.get(r.mad); return d ? [{ r, d }] : []; }));

/* ── 셀 때만 더하는 줄 ── */

const even = (kit: Kit): Kit => ({ ...kit, live: undefined, ails: undefined, mind: undefined, roll: (n, m) => Math.round((n * (m + 1)) / 2) });
function rowsFor(list: readonly Effect[], s: Sheet, kit: Kit, x: { id: string; ctx: FxRow["ctx"]; from: string; ref: string; ord: number }): FxRow[] {
  return list.flatMap((e, i): FxRow[] => {
    const amt = e.parts.length ? amountOf(e, s, s, even(kit)) : 0;
    if (e.parts.length && amt === 0) return [];
    return [{ id: `${x.id}:${i}`, k: e.k, pick: e.pick, amt, unit: e.unit, cond: e.cond, condP: e.condP ?? null, condV: e.condV ?? null, ctx: x.ctx, from: x.from, ref: x.ref, ends: "move", left: null, until: null, ord: x.ord + i }];
  });
}
type Look = { id?: string; bars?: Sheet["bars"]; mut?: Sheet["mut"]; mads?: Sheet["mads"]; met?: Sheet["met"] };
/** 변이한 동안 · 증상이 있는 동안 · 수치가 넘어 있는 동안 이어지는 효과 */
export function bodyRows(s: Look, kit: Pick<Kit, "mind">): FxRow[] {
  const m = kit.mind;
  if (!m || (!s.mut && !s.mads?.length && !s.met?.length)) return [];
  const [me, k] = [s as Sheet, kit as Kit];
  return [
    ...(s.mut ? rowsFor(m.mut[s.mut.bar] ?? [], me, k, { id: `${MUT_FX}${s.mut.bar}`, ctx: "mut", from: BDT.noName, ref: s.mut.bar, ord: 60_000 }) : []),
    ...madsOf(s, kit).flatMap(({ r, d }) => rowsFor(d.stay, me, k, { id: `${MAD_FX}${d.id}`, ctx: "mad", from: d.n, ref: d.id, ord: 61_000 + r.at * MAD.eff })),
    ...(s.met?.length && s.bars ? m.reach.flatMap((d, i) => (d.stay.length && s.met!.includes(d.id) && beyond(d, s.bars!) ? rowsFor(d.stay, me, k, { id: `${REACH_FX}${d.id}`, ctx: "reach", from: "", ref: d.id, ord: 70_000 + i * 10 }) : [])) : []),
  ];
}
const beyond = (d: Pick<ReachDef, "bar" | "at" | "dir">, b: Readonly<Record<BarKey, number>>): boolean => (d.dir === "down" ? b[d.bar] <= d.at : b[d.bar] >= d.at);

/* ── 끝에 닿으면 ── */

const atEnd = (k: BarKey, v: number): boolean => (k === "pol" ? v >= BAR.max : v <= BAR.min);
/** 이번에 새로 끝에 닿았나 */
const reached = (s: Sheet, k: BarKey): boolean => !!s.chk && !atEnd(k, s.chk[k]) && atEnd(k, s.bars[k]);
const hpOut = (s: Sheet, kit: Pick<Kit, "rules">): boolean => kit.rules.bars.hp.on && s.bars.hp <= 0;
/** 지금 사망할 까닭이 있나 — 체력 0(변이로 끝나는 세계면 이미 변이한 사람만) · 끝이 "사망"인 상태에 새로 닿음 · 변이 유예가 다 지남 */
export function dies(s: Sheet, kit: Pick<Kit, "rules" | "live" | "now">): boolean {
  if (!s.alive) return false;
  if (hpOut(s, kit) && (endOfBar(kit.rules, "hp") !== "mut" || !!s.mut)) return true;
  if ((["pol", "men"] as const).some((k) => endOfBar(kit.rules, k) === "death" && reached(s, k))) return true;
  return !!s.mut && s.mut.until <= flowOf(kit);
}
/** 지금 변이할 상태(없으면 null) — 이미 변이한 사람은 또 변이하지 않아요 */
export function turnsBy(s: Sheet, kit: Pick<Kit, "rules">): BarKey | null {
  if (!s.alive || s.mut) return null;
  if (hpOut(s, kit) && endOfBar(kit.rules, "hp") === "mut") return "hp";
  return (["pol", "men"] as const).find((k) => endOfBar(kit.rules, k) === "mut" && reached(s, k)) ?? null;
}

/* ── 선을 지났나 ── */

const down = (was: number, now: number, at: number): boolean => was > at && now <= at;
/** 이번에 닿은 수치 도달 문구 — 처음인 것만. 한 번에 여럿을 지나면 지나간 차례대로 */
function hits(s: Sheet, kit: Pick<Kit, "rules" | "mind">): ReachUse[] {
  const was = s.chk;
  if (!was || !kit.mind?.reach.length) return [];
  const got = kit.mind.reach.filter((d) => kit.rules.bars[d.bar].on && !s.met?.includes(d.id) && (d.dir === "down" ? down(was[d.bar], s.bars[d.bar], d.at) : was[d.bar] < d.at && s.bars[d.bar] >= d.at));
  return got.sort((a, b) => (a.bar === b.bar ? Math.abs(was[a.bar] - a.at) - Math.abs(was[b.bar] - b.at) : 0));
}
/** 이번에 뽑을 광기의 수(0 ~ 2 — "둘 다"면 N과 0을 한꺼번에 지나면 둘) */
function draws(s: Sheet, kit: Pick<Kit, "rules" | "mind">): number {
  const m = kit.mind;
  if (!s.chk || !m?.on || !m.mads.length || !kit.rules.bars.men.on) return 0;
  const { when, n } = m.set;
  return (when !== "zero" && down(s.chk.men, s.bars.men, n) ? 1 : 0) + (when !== "below" && down(s.chk.men, s.bars.men, 0) ? 1 : 0);
}
/** 정신력이 뽑는 수치 위로 돌아왔나 — "풀 때까지"인 증상이 풀려요 */
const calm = (s: Sheet, kit: Pick<Kit, "rules" | "mind">): boolean => kit.rules.bars.men.on && s.bars.men > (kit.mind!.set.when === "zero" ? 0 : kit.mind!.set.n);
/** 이 캐릭터에게 볼 것이 남아 있나(사망 · 변이 · 문구 · 증상) — 화면이 "볼 때 계산"을 부를지 정해요 */
export const bodyDue = (s: Sheet, kit: Kit): boolean => s.alive && (dies(s, kit) || turnsBy(s, kit) !== null || hits(s, kit).length > 0 || draws(s, kit) > 0);

const same = (a: Readonly<Record<BarKey, number>>, b: Readonly<Record<BarKey, number>>): boolean => BARS.every((k) => a[k] === b[k]);
/** 한 번 바뀌는 효과를 그 캐릭터에게 */
function hit(s: Sheet, kit: Kit, list: readonly Effect[], src: { ctx: "mad" | "reach"; from: string; ref: string }): { s: Sheet; fx: string } {
  if (!list.length) return { s, fx: "" };
  const got = applyEffects(list, new Map([[s.id, s]]), { me: s.id, pick: s.id, room: [s.id] }, src, kit, 0);
  return { s: got.all.get(s.id)!, fx: mergeText(got.changes, kit) };
}
/** 증상 하나가 나와요 — 이미 있으면 기간만 새로(한 번 바뀌는 효과는 처음 나타날 때만) */
function show(s: Sheet, kit: Kit, d: MadUse): { s: Sheet; fx: string } {
  const list = s.mads ?? [];
  const now = flowOf(kit);
  const had = list.find((r) => r.mad === d.id);
  const row: MadRow = { mad: d.id, left: d.dur === "turn" ? d.durN : null, from: now, until: d.dur === "hour" ? now + d.durN * H : null, at: had?.at ?? list.reduce((a, r) => Math.max(a, r.at), 0) + 1 };
  if (had) return { s: { ...s, mads: list.map((r) => (r === had ? row : r)) }, fx: "" };
  return hit({ ...s, mads: [...list, row].slice(-MAD.each) }, kit, d.now, { ctx: "mad", from: d.n, ref: d.id });
}
/**
 * 막대가 바뀐 뒤 한 번 — 문구 · 증상 · 변이를 차례대로 하고 방에 낼 줄을 돌려줘요. 사망할 사람이면 died(정리는 death.ts의 die가). 바뀐 것이 없으면 s가 그대로예요.
 * 증상이나 문구의 효과가 막대를 또 바꾸면 이어서 봐요(끝 MAD.steps번)
 */
export function bodyStep(s0: Sheet, kit: Kit): { s: Sheet; lines: string[]; died: boolean } {
  let s = s0.chk || !s0.alive ? s0 : { ...s0, chk: s0.bars };
  const lines: string[] = [];
  for (let i = 0; s.alive && i < MAD.steps; i++) {
    if (dies(s, kit)) {
      if (s.mut && s.mut.until <= flowOf(kit) && !hpOut(s, kit)) lines.push(BDT.late(s.name));
      return { s, lines, died: true };
    }
    const to = turnsBy(s, kit);
    if (to === null && same(s.chk!, s.bars)) break;
    const [texts, n] = [hits(s, kit), draws(s, kit)];
    s = { ...s, chk: s.bars };
    if (to) {
      const grace = kit.rules.bars[to].grace ?? MUT.grace0;
      const now = flowOf(kit);
      s = { ...s, mut: { bar: to, from: now, until: now + grace * H } };
      // 체력이 0이 되어 변이하면 1로 남아요 — 그 뒤 다시 0이면 사망(D11-W8-2 3장 4번)
      if (to === "hp") s = { ...s, bars: { ...s.bars, hp: 1 }, chk: { ...s.bars, hp: 1 } };
    }
    for (const d of texts) {
      const got = hit({ ...s, met: [...(s.met ?? []), d.id] }, kit, d.now, { ctx: "reach", from: "", ref: d.id });
      s = got.s;
      lines.push(BDT.reach(s.name, kit.rules.bars[d.bar].n, d.at, d.t, got.fx));
    }
    for (let j = 0; j < n; j++) {
      const pool = kit.mind!.mads;
      const d = pool[kit.roll(1, pool.length) - 1]!;
      const got = show(s, kit, d);
      s = got.s;
      lines.push(BDT.mad(s.name, d.n, d.t, got.fx));
    }
    if (to) lines.push(BDT.mut(s.name, mutName(kit, to), kit.rules.bars[to].grace ?? MUT.grace0));
    const off = kit.mind?.on && s.mads?.length && calm(s, kit) ? madsOf(s, kit).filter(({ d, r }) => d.dur === "cure" && r.left === null && r.until === null) : [];
    if (off.length) {
      s = { ...s, mads: s.mads!.filter((r) => !off.some((x) => x.r === r)) };
      lines.push(AT.line(s.name, AT.over(off.map((x) => x.d.n))));
    }
  }
  return { s, lines, died: false };
}

/* ── 변이를 풀거나 늦추기(물건 · 스킬) ── */

/** 변이 풀기 — 변이를 부른 상태만 시작값으로 · 유예와 변이한 동안 효과가 사라져요 · 다른 값은 그대로(D11-W8-2 1-3). 유예가 이미 끝난 사람은 안 돼요 */
export function cureMut(s: Sheet, kit: Kit): { s: Sheet; ch: Change[] } | null {
  if (!s.alive || !s.mut || s.mut.until <= flowOf(kit)) return null;
  const k = s.mut.bar;
  const to = kit.rules.bars[k].start;
  const ch: Change[] = [{ t: "mut", who: s.id, how: "cure", n: mutName(kit, k), left: 0 }];
  if (to !== s.bars[k]) ch.push({ t: "bar", who: s.id, k, by: to - s.bars[k], to });
  return { s: { ...s, mut: null, bars: { ...s.bars, [k]: to } }, ch };
}
/** 유예 늘리기 — 지금 남은 유예가 끝(72시간)을 못 넘어요. 더 늘 것이 없으면 null */
export function delayMut(s: Sheet, kit: Kit, hours: number): { s: Sheet; ch: Change[] } | null {
  const now = flowOf(kit);
  if (!s.alive || !s.mut || s.mut.until <= now || hours <= 0) return null;
  const until = Math.min(now + MUT.grace.max * H, s.mut.until + Math.round(hours * H));
  if (until <= s.mut.until) return null;
  return { s: { ...s, mut: { ...s.mut, until } }, ch: [{ t: "mut", who: s.id, how: "delay", n: mutName(kit, s.mut.bar), left: until - now }] };
}

/* ── 증상이 끝나요 ── */

export const madMark = (r: Pick<MadRow, "mad" | "left">): string => `${MAD_FX}${r.mad}:${r.left ?? ""}`;
const gone = (s: Sheet, list: readonly MadRow[], over: readonly string[]): Sheet => ({ ...s, mads: list, ...(over.length ? { asay: [...(s.asay ? `${s.asay} · ${AT.over(over)}` : AT.over(over))].slice(0, 1000).join("") } : {}) });
/** 턴의 끝 — N턴짜리가 하나 줄고, 0이면 사라져요(그 턴에 새로 나온 것은 안 줄어요) */
export function madEnd(s: Sheet, kit: Pick<Kit, "mind">, marks?: readonly string[]): Sheet {
  if (!s.alive || !kit.mind?.on || !s.mads?.some((r) => r.left !== null)) return s;
  const over: string[] = [];
  const list = s.mads.flatMap((r) => {
    const d = kit.mind!.get(r.mad);
    if (!d || r.left === null || (marks && !marks.includes(madMark(r)))) return [r];
    if (r.left > 1) return [{ ...r, left: r.left - 1 }];
    over.push(d.n);
    return [];
  });
  return list.length === s.mads.length && list.every((r, i) => r === s.mads![i]) ? s : gone(s, list, over);
}
/** 끝난 것이 있나(싣기 전에 가볍게) */
export const madDue = (list: readonly MadRow[], now: number): boolean => list.some((r) => r.until !== null && r.until <= now);
/** 캐릭터를 실을 때 — 실제 시간이 지난 증상 · 목록에서 없어진 증상을 치워요 */
export function madFresh(s: Sheet, kit: Pick<Kit, "mind" | "live" | "now">): Sheet {
  if (!kit.mind?.on || !s.mads?.length || !s.alive) return s;
  const now = flowOf(kit);
  if (!madDue(s.mads, now) && s.mads.every((r) => kit.mind!.get(r.mad))) return s;
  const over = s.mads.flatMap((r) => { const d = kit.mind!.get(r.mad); return d && r.until !== null && r.until <= now ? [d.n] : []; });
  return gone(s, s.mads.filter((r) => kit.mind!.get(r.mad) && (r.until === null || r.until > now)), over);
}
