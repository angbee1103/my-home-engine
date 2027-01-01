/**
 * 생존 게이지 · 펫의 셈(W7-④ · 기획서 10장 · 시안 World-Mgr `KD.gg` · `KD.pt` · World-Sys `sxPetV` · D11 2장 ③ ⑤ ⑥ · 7장 8번 · 8-5 · D11-W7-4 3장 · 4장).
 *
 * - **볼 때 계산**: 어디까지 셈했는지(t · d)만 적어 두고, 캐릭터를 실을 때 밀린 만큼 한꺼번에 셈해요. 두 방이 같이 일차를 넘겨도 넘어간 수로 세서 한 번만이에요(R25).
 * - 실제 시간은 **세계의 흐르는 시계**(kit.live.flow)로 — 쉬는 중에는 멈춰요. 사망한 캐릭터의 게이지와 펫도 멈춰요.
 * - 게이지가 0이 되면 "한 번 바뀌는 효과"가 나고, **0인 동안 줄어들 차례마다 또** 나요(확정 2026-12-24 · 2장 ③). 이어지는 효과는 0인 동안만(저장하지 않고 셀 때 더해요).
 * - 펫 버프도 저장하지 않아요. 버프 줄 사람이 다른 방에 있으면 그동안은 주인에게(3장).
 * DB도 시계도 몰라요.
 */
import { GAUGE, PET } from "../limits";
import { fillOf, growMax, stageAt, type PetDef } from "../pets";
import { LV } from "../textPet";
import { BARS } from "../keys";
import { amountOf, applyEffects, effectLater, moveBar } from "./apply";
import { mergeText } from "./placeFx";
import { groupOf, slowPct } from "./effects";
import { clampBar, passTurn, round, sumOf } from "./sheet";
import type { Change, ClaimRow, Effect, FxRow, GaugeRow, GaugeUse, ItemDef, Kit, LiveKit, PetRow, Sheet } from "./types";
import { validEffect, type EffectWorld } from "./valid";
import { fxWorld } from "./fxWorld";
import { ailFresh, ailTurn } from "./ail";
import { madFresh } from "./body";

const H = 3_600_000;
type No = Pick<Kit, "live">;

/* ── 생존 게이지 ── */

/** 지금 값(아직 줄이 없으면 시작값) */
export const gaugeV = (s: Pick<Sheet, "gauges">, g: Pick<GaugeUse, "id" | "start">): number => s.gauges?.[g.id]?.v ?? g.start;
/** 모두가 보는 게이지 막대 */
export const gaugeFaces = (s: Pick<Sheet, "gauges">, kit: No): { id: string; n: string; v: number }[] => (kit.live?.gauges ?? []).map((g) => ({ id: g.id, n: g.n, v: gaugeV(s, g) }));
/** 처음 상태의 게이지(시작값 · 지금부터 세요) */
export const gauges0 = (kit: No): Record<string, GaugeRow> => Object.fromEntries((kit.live?.gauges ?? []).map((g) => [g.id, { v: g.start, t: kit.live!.flow, d: kit.live!.dayN }]));

const rowOf = (s: Sheet, kit: Kit, g: GaugeUse): GaugeRow => s.gauges?.[g.id] ?? { v: g.start, t: kit.live!.flow, d: kit.live!.dayN };
const setRow = (s: Sheet, id: string, r: GaugeRow): Sheet => ({ ...s, gauges: { ...s.gauges, [id]: r } });
const cut = (t: string): string => [...t].slice(0, 1000).join("");
const say = (s: Sheet, text: string): Sheet => (text ? { ...s, gsay: cut(s.gsay ? `${s.gsay} · ${text}` : text) } : s);

/** 0이 되면(0인 동안 또) — 그 캐릭터에게. 이 효과가 다른 게이지를 0으로 만들어도 거기서 멈춰요(끝없이 돌지 않게) */
function zeroHit(s: Sheet, kit: Kit, g: GaugeUse): { s: Sheet; ch: Change[] } {
  if (kit.live!.deep || !g.now.length || !s.alive) return { s, ch: [] };
  const got = applyEffects(g.now, new Map([[s.id, s]]), { me: s.id, pick: s.id, room: [s.id] }, { ctx: "gauge", from: g.n, ref: g.id }, { ...kit, live: { ...kit.live!, deep: true } }, 0);
  return { s: got.all.get(s.id)!, ch: got.changes };
}
/** 줄어드는 차례가 times번 왔어요 — 0이 된 순간과 0인 동안의 효과는 한 줄로 모아 둬요(대화방에는 그 캐릭터의 주인 · GM 쪽에게만) */
function drain(s0: Sheet, kit: Kit, g: GaugeUse, times: number): Sheet {
  if (times <= 0 || !s0.alive) return s0;
  const slow = slowPct(sumOf(s0, kit, "gauge_slow", g.id).p); // 빼기로 걸려 있으면 그만큼 더 빨리
  const amt = round((g.amt * (100 - slow)) / 100);
  let s = s0;
  let hit = false;
  const all: Change[] = [];
  for (let i = 0; i < Math.min(times, GAUGE.catchUp); i++) {
    const r = rowOf(s, kit, g);
    if (r.v > 0) {
      const v = Math.max(0, r.v - amt);
      if (v === r.v) break; // 하나도 안 줄어요(덜 줄기 100%)
      s = setRow(s, g.id, { ...r, v });
      if (v > 0) continue;
      hit = true;
    }
    const got = zeroHit(s, kit, g);
    s = got.s;
    all.push(...got.ch);
    if (!got.ch.length) break; // 0인데 더 바뀔 것이 없으면 그만
  }
  return hit || all.length ? say(s, LV.zero(g.n, hit, mergeText(all, kit))) : s;
}
/** 게이지 하나를 by만큼(효과 · 채우는 아이템 · 이동 비용) — 0이 되면 "0이 되면 효과"도. 바뀐 양을 돌려줘요 */
export function moveGauge(s: Sheet, kit: Kit, id: string, by: number): { s: Sheet; by: number; to: number; n: string } | null {
  const g = kit.live?.gauges.find((x) => x.id === id);
  if (!g) return null;
  const r = rowOf(s, kit, g);
  const v = clampBar(r.v + round(by));
  if (v === r.v) return { s, by: 0, to: v, n: g.n };
  let t = setRow(s, g.id, { ...r, v });
  if (v === 0) {
    const got = zeroHit(t, kit, g);
    t = say(got.s, LV.zero(g.n, true, mergeText(got.ch, kit)));
  }
  return { s: t, by: v - r.v, to: v, n: g.n };
}
/** 채우는 아이템(분류 전체도) — 그 아이템이 채우는 게이지와 양 */
export const fillsOf = (it: ItemDef, kit: No): { id: string; v: number }[] => (kit.live?.gauges ?? []).flatMap((g) => { const v = fillOf(g, it); return v ? [{ id: g.id, v }] : []; });

/** 0인 동안 이어지는 효과 — 저장하지 않고 셀 때 더해요. 값은 그 캐릭터로 셈하고, 셈하는 동안에는 게이지 · 펫 효과를 안 봐요(서로 부르지 않게) */
export function gaugeRows(s: { id?: string; gauges?: Sheet["gauges"]; alive?: boolean }, kit: No): FxRow[] {
  const L = kit.live;
  if (!L || !s.gauges) return [];
  return L.gauges.flatMap((g) => {
    if (!g.stay.length || gaugeV(s, g) > 0) return [];
    return g.stay.flatMap((e, i) => rowsFor(e, s as Sheet, kit as Kit, { id: `gz:${g.id}:${i}`, ctx: "gauge", from: g.n, ref: g.id, ord: 30_000 + i }));
  });
}
const even = (kit: Kit): Kit => ({ ...kit, live: undefined, roll: (n, m) => Math.round((n * (m + 1)) / 2) });
function rowsFor(e: Effect, s: Sheet, kit: Kit, x: Pick<FxRow, "id" | "ctx" | "from" | "ref" | "ord">): FxRow[] {
  const amt = e.parts.length ? amountOf(e, s, s, even(kit)) : 0;
  if (e.parts.length && amt === 0) return [];
  return [{ ...x, k: e.k, pick: e.pick, amt, unit: e.unit, cond: e.cond, condP: e.condP ?? null, condV: e.condV ?? null, ends: "move", left: null, until: null }];
}

/** 게이지의 효과를 이 세계에 맞는 것만 골라 갈라 둬요(서버가 목록을 읽을 때 한 번) */
export function splitZero(raw: readonly unknown[], w: EffectWorld): { now: Effect[]; stay: Effect[] } {
  const list = raw.flatMap((e) => { const got = validEffect(e, { ctx: "gauge" }, w); return got.ok && !effectLater(got.value) ? [got.value] : []; });
  return { now: list.filter((e) => e.dur === "now"), stay: list.filter((e) => e.dur === "always") };
}

/* ── 시간이 지난 몫 ── */

/** 캐릭터를 실을 때 — 실제 시간 · 넘어간 일차만큼 밀린 상태이상 · 게이지 · 배고픔을 셈해요. 사망한 캐릭터는 셈한 때만 옮겨요(부활하면 그때부터) */
export function liveFresh(s0: Sheet, kit: Kit): Sheet {
  const L = kit.live;
  if (!L) return s0;
  let s = madFresh(ailFresh(s0, kit), kit); // 상태이상(W8-①-나) · 광기 증상(W8-②-나)
  for (const g of L.gauges) {
    const had = s.gauges?.[g.id];
    if (!had) {
      if (!s.alive) continue; // 사망한 캐릭터에게는 새 줄을 안 만들어요(부활하면 그때 시작값부터)
      s = setRow(s, g.id, { v: g.start, t: L.flow, d: L.dayN });
      continue;
    }
    if (g.when !== "hour" && g.when !== "day") continue;
    const due = owed(had, g.when, g.hours, L);
    if (due.n) {
      s = setRow(s, g.id, { v: had.v, t: due.t, d: due.d });
      s = drain(s, kit, g, due.n);
    } else if (due.fix) s = setRow(s, g.id, { v: had.v, t: due.t, d: due.d });
  }
  const p = alivePet(s, kit);
  const def = p && L.pet(p.pet);
  if (p && def && (def.hunger.when === "hour" || def.hunger.when === "day")) {
    const due = owed(p, def.hunger.when, def.hunger.every, L);
    if (due.n || due.fix) s = putPet(s, hungry({ ...p, t: due.t, d: due.d }, def, s.alive ? due.n : 0), def);
  }
  return s;
}
/** 밀린 차례의 수 — 시계보다 앞선 자리(백업을 들여놓음)는 지금으로 고쳐요(fix) */
function owed(r: { t: number; d: number }, when: "hour" | "day", every: number, L: Pick<LiveKit, "flow" | "dayN" | "from">): { n: number; t: number; d: number; fix: boolean } {
  if (when === "day") {
    const d = Math.min(L.dayN, r.d);
    return { n: L.dayN - d, t: r.t, d: L.dayN, fix: d !== r.d };
  }
  const t = Math.min(L.flow, Math.max(r.t, L.from));
  const span = Math.max(1, every) * H;
  const n = Math.floor((L.flow - t) / span);
  return { n, t: t + n * span, d: r.d, fix: t !== r.t };
}
/** 밀린 것이 있나(싣기 전에 가볍게 봐요 — 줄이 없는 게이지는 실을 때 시작값으로) */
export function liveDue(rows: Readonly<Record<string, GaugeRow>>, gauges: readonly Pick<GaugeUse, "id" | "when" | "hours">[], pet: { def: PetDef | undefined; t: number; d: number } | null, clock: Pick<LiveKit, "flow" | "dayN" | "from">): boolean {
  const on = (when: string): when is "hour" | "day" => when === "hour" || when === "day";
  if (gauges.some((g) => { const r = rows[g.id]; return !r || (on(g.when) && owed(r, g.when, g.hours, clock).n > 0); })) return true;
  const h = pet?.def?.hunger;
  return !!h && on(h.when) && owed(pet!, h.when, h.every, clock).n > 0;
}
/**
 * 턴의 시작과 끝을 한꺼번에(막힌 누름 · 장소 옮기기 · 연습실) — 진입은 누를 때 turnStart, 흐름이 끝날 때 passTurn(run.ts의 finish · D11-W7-5 12-7 ②)
 */
export const turnOver = (s: Sheet, kit: Kit): Sheet => passTurn(turnStart(s, kit), kit);
/** 턴의 시작 — "매 턴" 상태이상 · "턴마다" 게이지 · 펫의 배고픔(펫은 주인의 턴 — D11 8-5). 걸린 효과의 남은 턴은 여기서 안 줄어요. 전투에서는 라운드 끝에 불러요(marks = 라운드가 시작할 때 걸려 있던 것) */
export function turnStart(s0: Sheet, kit: Kit, marks?: readonly string[]): Sheet {
  let s = ailTurn(s0, kit, marks);
  if (!kit.live || !s.alive) return s;
  for (const g of kit.live.gauges) if (g.when === "turn") s = drain(s, kit, g, 1);
  const p = alivePet(s, kit);
  const def = p && kit.live.pet(p.pet);
  return p && def?.hunger.when === "turn" ? putPet(s, hungry(p, def, 1), def) : s;
}
/** 잠을 잤어요([시간 넘기기]의 "잠자기로 치기") — "잠자기마다" 게이지 · 상태마다 저절로 회복(세계 설정 › 상태 — W8-①-나). 바뀐 상태는 ch에 */
export function sleepOver(s0: Sheet, kit: Kit, ch?: Change[]): Sheet {
  let s = s0;
  if (s.alive)
    for (const k of BARS) {
      const by = kit.rules.bars[k].regen ?? 0;
      const got = by ? moveBar(s, kit, k, by) : null;
      if (!got?.by) continue;
      s = got.s;
      ch?.push({ t: "bar", who: s.id, k, by: got.by, to: s.bars[k] });
    }
  for (const g of kit.live?.gauges ?? []) if (g.when === "sleep") s = drain(s, kit, g, 1);
  return s;
}
/** 모아 둔 줄을 꺼내요(대화방에 적는 쪽이 불러요) */
export const takeSay = (s: Sheet): { s: Sheet; text: string } => (s.gsay ? { s: { ...s, gsay: "" }, text: s.gsay } : { s, text: "" });

/* ── 펫 ── */

/** 지금 함께하는 펫(없음 · 떠남 · 꺼진 시스템이면 null) */
export const alivePet = (s: Pick<Sheet, "pet">, kit: No): PetRow | null => (kit.live?.petOn && s.pet && s.pet.hp > 0 ? s.pet : null);
export const petName = (p: Pick<PetRow, "name">, def: Pick<PetDef, "n"> | undefined): string => p.name || def?.n || "";
export const isLow = (hp: number, max: number): boolean => hp * 100 < PET.low * max;

function hungry(p: PetRow, def: PetDef, times: number): PetRow {
  return times > 0 ? { ...p, hp: Math.max(0, p.hp - def.hunger.amt * times) } : p;
}
/** 펫을 적어요 — 배고픔 알림(30% 아래로 내려가는 순간 한 번) · 죽음 · 다음에 알릴 때를 여기 한 곳에서 정해요 */
export function putPet(s: Sheet, p0: PetRow, def: PetDef): Sheet {
  const p = { ...p0, hp: Math.min(def.hp, p0.hp) };
  if (p.hp <= 0) return { ...s, pet: { ...p, hp: 0, low: true, note: "dead", alertT: null, alertD: null } };
  if (!isLow(p.hp, def.hp)) [p.low, p.note] = [false, null];
  else if (!p.low) [p.low, p.note] = [true, "low"];
  return { ...s, pet: { ...p, ...nextNews(p, def) } };
}
/** 다음에 알릴 일이 생기는 때 — 아직이면 30% 아래로 내려가는 번 · 이미 배고프면 0이 되는 번 */
export function nextNews(p: Pick<PetRow, "hp" | "low" | "t" | "d">, def: Pick<PetDef, "hp" | "hunger">): Pick<PetRow, "alertT" | "alertD"> {
  const { when, amt, every } = def.hunger;
  if (amt <= 0 || (when !== "hour" && when !== "day")) return { alertT: null, alertD: null };
  const k = p.low ? Math.ceil(p.hp / amt) : Math.max(1, Math.floor((p.hp * 100 - PET.low * def.hp) / (100 * amt)) + 1);
  return when === "hour" ? { alertT: p.t + k * every * H, alertD: null } : { alertT: null, alertD: p.d + k };
}
/** 펫을 얻어요 — 이미 함께하는 펫이 있으면 〈받을 것〉에 맡아 둬요(D11 2장 ⑤) */
export function givePet(s: Sheet, kit: Kit, def: PetDef, src: string): { s: Sheet; kept: boolean } {
  if (alivePet(s, kit)) {
    const claim: ClaimRow = { id: kit.id(), item: def.id, grade: null, n: 1, src, ord: s.claims.reduce((a, c) => Math.max(a, c.ord), 0) + 1, pet: true };
    return { s: { ...s, claims: [...s.claims, claim] }, kept: true };
  }
  const p: PetRow = { id: kit.id(), pet: def.id, name: "", hp: def.hp, grow: 0, buff: null, at: kit.now, t: kit.live!.flow, d: kit.live!.dayN, low: false, note: null, alertT: null, alertD: null };
  return { s: putPet(s, p, def), kept: false };
}
/** 성장 +by · 체력 +hp(먹이 · 함께하기) — up = 새 단계(자랐으면) */
export function raisePet(s: Sheet, kit: Kit, def: PetDef, by: number, hp = 0): { s: Sheet; up: string; grow: number; hp: number } {
  const p = alivePet(s, kit)!;
  const next = { ...p, grow: Math.max(p.grow, Math.min(growMax(def), p.grow + by)), hp: Math.min(def.hp, p.hp + hp) };
  const [a, b] = [stageAt(def, p.grow), stageAt(def, next.grow)];
  return { s: putPet(s, next, def), up: b > a ? (def.stages[b]?.n ?? "") : "", grow: next.grow - p.grow, hp: next.hp - p.hp };
}
/** 함께 조사 · 탐색했어요(진입을 누를 때 한 번) · 전투의 끝을 같이 봤어요(W8-①-나) */
export function withPet(s: Sheet, kit: Kit): { s: Sheet; up: string; n: string } | null {
  const p = alivePet(s, kit);
  const def = p && kit.live!.pet(p.pet);
  if (!p || !def?.withN) return null;
  const got = raisePet(s, kit, def, def.withN);
  return got.grow ? { s: got.s, up: got.up, n: petName(p, def) } : null;
}

/** 전투에서 싸우는 펫인가 — 세계가 펫을 전투에 내보내고 · 역할이 "직접 공격" */
export const fightsPet = (def: Pick<PetDef, "role"> | undefined, kit: Pick<Kit, "fight">): boolean => def?.role === "atk" && kit.fight?.set.pet === true;
/** 전투에서 펫이 다쳤어요 — 체력 0이면 떠나요(주인에게 알림 — D11 8-5) */
export function hurtPet(s: Sheet, kit: Kit, by: number): Sheet {
  const p = alivePet(s, kit);
  const def = p && kit.live!.pet(p.pet);
  return p && def ? putPet(s, { ...p, hp: Math.max(0, p.hp - by) }, def) : s;
}
/** 그 단계의 공격 조각(단계마다 따로면 그 단계 것) */
export const petAtk = (def: PetDef, grow: number): PetDef["atk"] => { const at = def.byS ? stageAt(def, grow) : -1; return at >= 0 ? def.stages[at]!.atk : def.atk; };
/** 그 펫이 지금 주는 버프(함께 있는 동안 이어지는 것만) · 전투 역할이 "전투 제외"면 없음 · 펫이 전투에 안 나오는 세계면 전투 효과는 빼요 */
export function buffsOf(def: PetDef, grow: number, kit: Kit): Effect[] {
  if (def.role === "none") return [];
  const at = def.byS ? stageAt(def, grow) : -1;
  return (at >= 0 ? def.stages[at]!.buff : def.buff).flatMap((e) => { const got = validEffect(e, { ctx: "pet" }, fxWorld(kit)); return got.ok && got.value.dur === "always" && (kit.fight?.set.pet !== false || !["atk", "def", "bat"].includes(groupOf(got.value.k))) && !effectLater({ ...got.value, tg: "me" }) ? [got.value] : []; });
}
/** 캐릭터마다 받는 펫 버프를 다시 셈해요(실을 때 · 펫이 바뀐 뒤) — 바뀐 캐릭터의 번호를 돌려줘요 */
export function syncPets(kit: Kit, sheets: ReadonlyMap<string, Sheet>): string[] {
  const L = kit.live;
  if (!L) return [];
  const next = new Map<string, FxRow[]>();
  const add = (p: PetRow, to: string) => {
    const s = sheets.get(to);
    const def = L.pet(p.pet);
    if (!s?.alive || !def) return;
    // 번호에 주인을 안 적어요 — 걸린 효과는 모두가 봐요
    const had = next.get(to) ?? [];
    const rows = buffsOf(def, p.grow, kit).flatMap((e, i) => rowsFor(e, s, kit, { id: `pet:${had.length + i}`, ctx: "pet", from: LV.fxHead, ref: null, ord: 40_000 + had.length + i }));
    if (rows.length) next.set(to, [...had, ...rows]);
  };
  for (const [id, s] of [...sheets].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const p = s.alive ? alivePet(s, kit) : null;
    if (p) add(p, p.buff && L.mates.get(id) ? p.buff : id);
  }
  if (L.petOn) for (const f of L.far) add(f.pet, f.pet.buff!);
  const ids = [...new Set([...next.keys(), ...L.petFx.keys()])].filter((id) => JSON.stringify(next.get(id)) !== JSON.stringify(L.petFx.get(id)));
  L.petFx.clear();
  for (const [k, v] of next) L.petFx.set(k, v);
  return ids;
}
/** 셀 때만 더하는 줄 — 게이지 0인 동안 · 펫 버프 */
export const liveRows = (s: { id?: string; gauges?: Sheet["gauges"] }, kit: No): readonly FxRow[] => {
  if (!kit.live) return [];
  const pet = s.id ? kit.live.petFx.get(s.id) : undefined;
  const g = gaugeRows(s, kit);
  return pet?.length ? [...g, ...pet] : g;
};
