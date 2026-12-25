/**
 * 상태이상의 셈(W8-①-나 · 기획서 11장 · 시안 World-Mgr `KD.ai` · D11-W8-1b 4장) — 걸기 · 풀기 · 턴마다 · 실제 시간. DB도 시계도 몰라요.
 *
 * - **효과 나는 때마다** 한 번 바뀌는 효과(체력 ± …)가 나고, 이어지는 효과(판정 −2 · 행동 못 함)는 걸려 있는 동안 셀 때만 더해요(게이지 · 펫 버프와 같은 방식). 겹이면 그만큼 커져요(확정 2026-12-26 · 2장 ②).
 * - "턴마다"는 턴의 시작에(진입 · 장소 옮기기 · 막힌 누름) · 전투에서는 라운드 끝에. 남은 턴은 턴이 끝날 때 줄고, 그 턴에 새로 걸린 것은 안 줄어요(걸린 효과의 N턴과 같게 — turnMarks).
 * - **실제 시간은 볼 때 계산** — 세계의 흐르는 시계로(쉬는 중이면 멈춤). 안 들어와 있어도 깎이고 사망까지 가요(확정 2026-12-26 · 2장 ① — 생존 게이지와 같게).
 *   볼 때마다 답이 달라지면 안 되어서, 실제 시간 몫의 주사위와 "저절로 풀릴 확률"은 캐릭터 · 상태이상 · 그 차례의 때로 정해진 셈이에요.
 * - 사망하면 걸려 있던 것이 모두 풀려요(death.ts · 2장 ④).
 */
import { AIL } from "../limits";
import { curedBy } from "../ailments";
import { AT } from "../textAil";
import { amountOf, applyEffects } from "./apply";
import { mergeText } from "./placeFx";
import { effectLater } from "./apply";
import { sumOf } from "./sheet";
import type { AilDef } from "../ailments";
import type { AilRow, AilUse, Change, FxRow, ItemDef, Kit, Sheet } from "./types";
import { validEffect, type EffectWorld } from "./valid";

const MIN = 60_000;
const H = 3_600_000;
/** 셀 때만 더하는 줄의 번호 앞머리 — 화면은 상태이상 한 줄로 따로 보여 주고 이 줄들은 안 보여요 */
export const AIL_FX = "ail:";
/** 턴의 앞에 적어 두는 표 — 그사이 겹이 늘거나 길이가 바뀐 것(또 걸림)은 새로 걸린 것과 같아서 그 턴 끝에 안 줄어요. 효과는 나요(had) */
export const ailMark = (r: Pick<AilRow, "ail" | "n" | "left">): string => `${AIL_FX}${r.ail}:${r.n}:${r.left ?? ""}`;
export const hadAil = (marks: readonly string[], id: string): boolean => marks.some((m) => m.startsWith(`${AIL_FX}${id}:`));

/** 상태이상의 효과를 이 세계에 맞는 것만 골라 갈라 둬요(서버가 목록을 읽을 때 한 번) */
export function ailUse(d: AilDef, w: EffectWorld): AilUse {
  const list = d.eff.flatMap((e) => { const got = validEffect(e, { ctx: "ail", self: d.id }, w); return got.ok && !effectLater(got.value) ? [got.value] : []; });
  return { ...d, now: list.filter((e) => e.dur === "now"), stay: list.filter((e) => e.dur === "always") };
}
const flow = (kit: Pick<Kit, "live" | "now">): number => kit.live?.flow ?? kit.now;
const on = (kit: Pick<Kit, "ails">): boolean => kit.ails?.on === true;
/** 지금 걸려 있는 것 — 종류를 아는 것만(시스템을 끄면 없음) */
export const ailsOf = (s: Pick<Sheet, "ails">, kit: Pick<Kit, "ails">): { r: AilRow; d: AilUse }[] =>
  !on(kit) || !s.ails?.length ? [] : s.ails.flatMap((r) => { const d = kit.ails!.get(r.ail); return d ? [{ r, d }] : []; });

/* ── 걸기 · 풀기 ── */

/** 새 줄 — at = 걸린 차례 */
const fresh = (d: AilDef, now: number, at: number): AilRow => ({ ail: d.id, n: 1, left: d.dur === "turn" ? d.durN : null, until: d.dur === "hour" ? now + d.durN * H : null, t: now, a: now, at });
/** 또 걸렸을 때의 줄 — 바뀔 것이 없으면 null(안 겹침 · "풀 때까지"의 시간만 늘어남 · 겹이 끝까지 찬 "풀 때까지") */
function again(r: AilRow, d: AilDef, now: number): { r: AilRow; how: "up" | "time" } | null {
  if (d.stack === "no") return null;
  if (d.stack === "time") {
    if (d.dur === "cure") return null;
    return { how: "time", r: d.dur === "turn" ? { ...r, left: Math.min(AIL.left, (r.left ?? 0) + d.durN) } : { ...r, until: Math.min(now + AIL.left * H, Math.max(now, r.until ?? now) + d.durN * H) } };
  }
  const n = Math.min(d.stackN, r.n + 1);
  const full = fresh(d, now, r.at);
  if (n === r.n && r.left === full.left && (d.dur === "cure" || r.until === full.until)) return null;
  return { how: n > r.n ? "up" : "time", r: { ...r, n, left: full.left, until: full.until, ...(d.dur === "hour" ? { a: r.a } : {}) } };
}
/** 줄 목록에 걸기 — 캐릭터와 적이 같이 써요 */
export function addAil(list: readonly AilRow[], d: AilDef, now: number): { list: AilRow[]; how: "add" | "up" | "time"; lv: number } | null {
  const had = list.find((r) => r.ail === d.id);
  if (!had) return d.hidden || list.length >= AIL.each ? null : { list: [...list, fresh(d, now, list.reduce((a, r) => Math.max(a, r.at), 0) + 1)], how: "add", lv: 1 };
  const got = again(had, d, now);
  return got && { list: list.map((r) => (r === had ? got.r : r)), how: got.how, lv: got.r.n };
}
/** 캐릭터에게 — 저항을 먼저 굴려요. 끈 시스템 · 없는 상태이상 · 바뀔 것이 없으면 null */
export function afflict(s: Sheet, kit: Kit, id: string): { s: Sheet; ch: Change } | null {
  const d = on(kit) ? kit.ails!.get(id) : undefined;
  if (!d || !s.alive) return null;
  const got = addAil(s.ails ?? [], d, flow(kit));
  if (!got) return null;
  const guard = Math.min(100, sumOf(s, kit, "ail_resist", d.id).p);
  if (guard > 0 && kit.roll(1, 100) <= guard) return { s, ch: { t: "ail", who: s.id, id: d.id, n: d.n, how: "resist", lv: 0 } };
  return { s: { ...s, ails: got.list }, ch: { t: "ail", who: s.id, id: d.id, n: d.n, how: got.how, lv: got.lv } };
}
export function cureAil(s: Sheet, kit: Pick<Kit, "ails">, id: string): { s: Sheet; ch: Change } | null {
  const d = on(kit) ? kit.ails!.get(id) : undefined;
  if (!d || !s.ails?.some((r) => r.ail === id)) return null;
  return { s: { ...s, ails: s.ails.filter((r) => r.ail !== id) }, ch: { t: "ail", who: s.id, id, n: d.n, how: "cure", lv: 0 } };
}
/** 그 아이템이 "푸는 아이템"인 것 가운데 이 캐릭터에게 걸린 것 */
export const curesNow = (s: Pick<Sheet, "ails">, kit: Pick<Kit, "ails">, it: Pick<ItemDef, "id" | "cat">): AilUse[] => ailsOf(s, kit).flatMap(({ d }) => (curedBy(d, it) ? [d] : []));

/* ── 셀 때만 더하는 줄 ── */

const even = (kit: Kit): Kit => ({ ...kit, live: undefined, ails: undefined, roll: (n, m) => Math.round((n * (m + 1)) / 2) });
/** 걸려 있는 동안 이어지는 효과 — 겹만큼. 값은 그 캐릭터로 셈하고, 셈하는 동안에는 상태이상 · 게이지 · 펫을 안 봐요(서로 부르지 않게) */
export function ailRows(s: { id?: string; ails?: Sheet["ails"] }, kit: Pick<Kit, "ails">): FxRow[] {
  const list = ailsOf(s, kit);
  if (!list.length) return [];
  return list.flatMap(({ r, d }) =>
    d.stay.flatMap((e, i): FxRow[] => {
      const amt = e.parts.length ? amountOf(e, s as Sheet, s as Sheet, even(kit as Kit)) * r.n : 0;
      if (e.parts.length && amt === 0) return [];
      return [{ id: `${AIL_FX}${d.id}:${i}`, k: e.k, pick: e.pick, amt, unit: e.unit, cond: e.cond, condP: e.condP ?? null, condV: e.condV ?? null, ctx: "ail", from: d.n, ref: d.id, ends: "move", left: null, until: null, ord: 20_000 + r.at * AIL.eff + i }];
    }),
  );
}

/* ── 효과 나는 때 ── */

/** 한 번 바뀌는 효과를 겹만큼 */
function hit(s: Sheet, kit: Kit, d: AilUse, n: number): { s: Sheet; ch: Change[] } {
  let t = s;
  const ch: Change[] = [];
  for (let i = 0; i < n && t.alive; i++) {
    const got = applyEffects(d.now, new Map([[t.id, t]]), { me: t.id, pick: t.id, room: [t.id] }, { ctx: "ail", from: d.n, ref: d.id }, kit, 0);
    t = got.all.get(t.id)!;
    ch.push(...got.changes);
  }
  return { s: t, ch };
}
const cut = (t: string): string => [...t].slice(0, 1000).join("");
const say = (s: Sheet, text: string): Sheet => (text ? { ...s, asay: cut(s.asay ? `${s.asay} · ${text}` : text) } : s);
/** 모아 둔 줄을 꺼내요(대화방 · 라운드 결과에 적는 쪽이 불러요) */
export const takeAil = (s: Sheet): { s: Sheet; text: string } => (s.asay ? { s: { ...s, asay: "" }, text: s.asay } : { s, text: "" });

/** 턴의 시작(전투에서는 라운드 끝) — "매 턴" 효과. marks = 이 턴에 셀 것(없으면 모두 — 그 턴에 새로 걸린 것은 빼려고) */
export function ailTurn(s0: Sheet, kit: Kit, marks?: readonly string[]): Sheet {
  let s = s0;
  for (const { r, d } of ailsOf(s0, kit)) {
    if (d.tick !== "turn" || !d.now.length || !s.alive || (marks && !hadAil(marks, d.id)) || !s.ails?.some((x) => x.ail === d.id)) continue;
    const got = hit(s, kit, d, r.n);
    s = got.ch.length ? say(got.s, AT.tick(d.n, mergeText(got.ch, kit))) : got.s;
  }
  return s;
}
/** 턴의 끝 — 남은 턴이 하나 줄고(0이면 풀림) · 저절로 풀릴지 굴려요(실제 시간짜리는 1시간마다라 여기서 안 굴려요) */
export function ailEnd(s0: Sheet, kit: Kit, marks?: readonly string[]): Sheet {
  if (!on(kit) || !s0.ails?.length || !s0.alive) return s0;
  const over: string[] = [];
  const ails = s0.ails.flatMap((r) => {
    const got = endRow(r, kit, marks);
    if (!got) over.push(kit.ails!.get(r.ail)!.n);
    return got ? [got] : [];
  });
  if (!over.length && ails.every((r, i) => r === s0.ails![i])) return s0;
  return over.length ? say({ ...s0, ails }, AT.over(over)) : { ...s0, ails };
}
/** 줄 하나의 턴 끝 — 풀렸으면 null(적의 것도 같이 써요) */
export function endRow(r: AilRow, kit: Kit, marks?: readonly string[]): AilRow | null {
  const d = kit.ails?.get(r.ail);
  if (!d || (marks && !marks.includes(ailMark(r)))) return r;
  if (d.auto > 0 && d.dur !== "hour" && kit.roll(1, 100) <= d.auto) return null;
  return r.left === null ? r : r.left > 1 ? { ...r, left: r.left - 1 } : null;
}

/* ── 시간이 지난 몫 ── */

/** 정해진 셈(FNV-1a) — 같은 캐릭터 · 상태이상 · 때면 늘 같은 답 */
function seeded(key: string): Kit["roll"] {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 0x01000193) >>> 0;
  const next = () => {
    h = (h + 0x6d2b79f5) >>> 0;
    let x = Math.imul(h ^ (h >>> 15), 1 | h);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
  return (n, m) => Array.from({ length: n }, () => 1 + Math.floor(next() * m)).reduce((a, b) => a + b, 0);
}
/** 그 줄에서 다음에 생길 일의 때 — 효과(실제 N분마다) · 저절로 풀릴지(1시간마다) · 끝 */
function nextOf(r: AilRow, d: AilUse): { at: number; what: "tick" | "auto" | "end" } | null {
  const list: { at: number; what: "tick" | "auto" | "end" }[] = [
    ...(d.tick === "min" && d.now.length ? [{ at: r.t + d.tickN * MIN, what: "tick" as const }] : []),
    ...(d.dur === "hour" && d.auto > 0 ? [{ at: r.a + H, what: "auto" as const }] : []),
    ...(r.until !== null ? [{ at: r.until, what: "end" as const }] : []),
  ];
  // 같은 때면 효과가 먼저(2시간짜리 · 30분마다 = 네 번)
  return list.length ? list.reduce((a, b) => (b.at < a.at ? b : a)) : null;
}
/** 밀린 것이 있나(싣기 전에 가볍게) */
export const ailDue = (list: readonly AilRow[], get: (id: string) => AilUse | undefined, now: number): boolean => list.some((r) => { const d = get(r.ail); return !d || (nextOf(r, d)?.at ?? Infinity) <= now; });
/** 캐릭터를 실을 때 — 실제 시간으로 밀린 만큼 차례대로. 없어진 상태이상의 줄은 치워요. 사망한 캐릭터에게는 걸린 것이 없어요 */
export function ailFresh(s0: Sheet, kit: Kit): Sheet {
  if (!on(kit) || !s0.ails?.length) return s0;
  const now = flow(kit);
  let s: Sheet = s0.ails.some((r) => !kit.ails!.get(r.ail)) ? { ...s0, ails: s0.ails.filter((r) => kit.ails!.get(r.ail)) } : s0;
  const said = new Map<string, Change[]>();
  const over: string[] = [];
  const put = (r: AilRow | null, id: string) => { s = { ...s, ails: s.ails!.flatMap((x) => (x.ail === id ? (r ? [r] : []) : [x])) }; };
  // 시계보다 앞선 자리(백업을 들여놓음)는 지금으로
  for (const { r } of ailsOf(s, kit)) if (r.t > now || r.a > now) put({ ...r, t: Math.min(r.t, now), a: Math.min(r.a, now) }, r.ail);
  for (let i = 0; s.alive && i < AIL.catchUp; i++) {
    const due = ailsOf(s, kit).flatMap(({ r, d }) => { const x = nextOf(r, d); return x && x.at <= now ? [{ r, d, ...x }] : []; });
    if (!due.length) break;
    const x = due.reduce((a, b) => (b.at < a.at ? b : a));
    const roll = seeded(`${s.id}:${x.d.id}:${x.what}:${x.at}`);
    if (x.what === "end") { put(null, x.d.id); over.push(x.d.n); }
    else if (x.what === "auto") {
      if (roll(1, 100) <= x.d.auto) { put(null, x.d.id); over.push(x.d.n); }
      else put({ ...x.r, a: x.at }, x.d.id);
    } else {
      put({ ...x.r, t: x.at }, x.d.id);
      const got = hit(s, { ...kit, roll }, x.d, x.r.n);
      s = got.s;
      if (got.ch.length) said.set(x.d.id, [...(said.get(x.d.id) ?? []), ...got.ch]);
    }
    // 체력이 0이면 그만 — 그 자리에서 사망이에요(싣는 문이 정리해요)
    if (kit.rules.bars.hp.on && s.bars.hp <= 0) break;
  }
  // 끝(catchUp)에 닿았으면 남은 몫은 버리고 지금으로
  for (const { r, d } of ailsOf(s, kit)) if ((nextOf(r, d)?.at ?? Infinity) <= now && !(kit.rules.bars.hp.on && s.bars.hp <= 0)) put(r.until !== null && r.until <= now ? null : { ...r, t: now, a: now }, r.ail);
  for (const [id, ch] of said) s = say(s, AT.tick(kit.ails!.get(id)!.n, mergeText(ch, kit)));
  return over.length ? say(s, AT.over(over)) : s;
}
