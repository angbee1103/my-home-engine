/**
 * GM 도구의 셈(W9-⑤ · D11-W9-5 4장) — 지금 값 읽기 · 바꿀 것 하나를 캐릭터 한 벌에 걸기. DB도 시계도 몰라요.
 *
 * 값만 바꾸고, 그 값에 걸리는 규칙(체력 0 = 사망이나 변이 · 오염도 100 …)은 부르는 쪽이 놀 때와 같은 셈(engine/body.ts)으로 이어서 해요.
 */
import { bondPair } from "../bonds";
import { BAG, BAR, MUT } from "../limits";
import { actMax, fillAct, isAct, type ActKind } from "../engine/acts";
import { addAil, cureAil } from "../engine/ail";
import { giveItem, maxSlots, usedSlots } from "../engine/bag";
import { cureMut, flowOf } from "../engine/body";
import { bondOf, bondOn, moveBond } from "../engine/bond";
import { rise } from "../engine/death";
import { alivePet, gaugeV, givePet, moveGauge, putPet } from "../engine/lively";
import { clampFavor, favorOf, favorOn } from "../engine/mpc";
import { closeRow, QROW_0, rowOf, setRow, startQuest } from "../engine/quest";
import type { Kit, Sheet } from "../engine/types";
import type { BarKey } from "../keys";
import { BARS } from "../keys";
import { keyOf, onDead, type ToolMany, type ToolPut, type ToolVal, type ToolWhy } from "./form";

const H = 3_600_000;
/** 변이의 남은 유예(시간 · 올림) */
export const graceOf = (s: Pick<Sheet, "mut">, kit: Kit): number => (s.mut ? Math.max(1, Math.ceil((s.mut.until - flowOf(kit)) / H)) : 0);

/** 그 캐릭터의 지금 값 전부(플래그 · 진입 횟수는 부르는 쪽이 더해요) */
export function valsOf(s: Sheet, kit: Kit): Record<string, ToolVal> {
  const out: Record<string, ToolVal> = {};
  const put = (k: ToolPut["k"], x: string, v: ToolVal, at = s.id) => void (out[keyOf({ k, at, x })] = v);
  put("life", "", s.alive);
  for (const k of BARS) if (kit.rules.bars[k].on) put("bar", k, s.bars[k]);
  for (const g of kit.live?.gauges ?? []) put("gauge", g.id, gaugeV(s, g));
  for (const a of s.ails ?? []) put("ail", a.ail, true);
  for (const m of s.mads ?? []) put("mad", m.mad, true);
  if (s.mut) put("mut", "", graceOf(s, kit));
  for (const d of kit.rules.stats) put("stat", d.id, s.stats[d.id] ?? 1);
  for (const d of kit.rules.traits) put("trait", d.id, s.traits[d.id] ?? 0);
  put("coin", "", s.money);
  for (const [k, n] of Object.entries(s.acts?.used ?? {})) if (n) put("act", k, n);
  for (const [m, n] of Object.entries(s.favor ?? {})) put("favor", m, n);
  for (const [o, n] of Object.entries(s.bonds ?? {})) {
    const [a, b] = bondPair(s.id, o);
    put("bond", b, n, a);
  }
  for (const [q, r] of Object.entries(s.quests ?? {})) put("quest", q, r.st);
  const p = alivePet(s, kit);
  if (p) {
    put("pet", "", p.hp);
    put("petk", "", p.pet);
  }
  return out;
}

/** 먼저 할 것부터 — 살리고 · 변이를 풀고 · 막대는 그 뒤에(적은 값이 남게) · 펫을 주고 체력을 */
const ORDER: readonly ToolPut["k"][] = ["life", "mut", "ail", "mad", "stat", "trait", "gauge", "bar", "coin", "act", "favor", "bond", "quest", "petk", "pet", "item"];
export const inOrder = (l: readonly ToolPut[]): ToolPut[] => [...l].sort((a, b) => ORDER.indexOf(a.k) - ORDER.indexOf(b.k));

/** 바꿀 것 하나를 걸어요 — all을 그 자리에서 고쳐요. 못 하면 까닭 */
export function applyPut(all: Map<string, Sheet>, p: ToolPut, kit: Kit): ToolWhy | null {
  const s = all.get(p.at);
  if (!s) return "gone";
  if (!s.alive && !onDead(p.k)) return "dead";
  const set = (t: Sheet): null => (all.set(s.id, t), null);
  const n = typeof p.to === "number" ? p.to : 0;
  switch (p.k) {
    case "life":
      return s.alive ? "alive" : set(rise(s, kit, Math.max(1, kit.rules.reviveV ?? 1)));
    case "mut": {
      if (!s.mut) return "gone";
      if (n === 0) return set(cureMut(s, kit)?.s ?? { ...s, mut: null });
      return n > MUT.grace.max ? "range" : set({ ...s, mut: { ...s.mut, until: flowOf(kit) + n * H } });
    }
    case "ail": {
      const d = kit.ails?.on ? kit.ails.get(p.x) : undefined;
      if (!d) return kit.ails?.on ? "gone" : "off";
      if (!p.to) return set(cureAil(s, kit, p.x)?.s ?? s);
      // 저항은 안 굴려요 — GM이 정한 것이라
      const got = addAil(s.ails ?? [], d, flowOf(kit));
      return got ? set({ ...s, ails: got.list }) : "off";
    }
    case "mad":
      return set({ ...s, mads: (s.mads ?? []).filter((m) => m.mad !== p.x) });
    case "stat":
      return !kit.rules.stats.some((d) => d.id === p.x) ? "gone" : n < 1 || n > 10 ? "range" : set({ ...s, stats: { ...s.stats, [p.x]: n } });
    case "trait":
      return !kit.rules.traits.some((d) => d.id === p.x) ? "gone" : n > 10 ? "range" : set({ ...s, traits: { ...s.traits, [p.x]: n } });
    case "gauge": {
      const g = kit.live?.gauges.find((x) => x.id === p.x);
      if (!g) return "gone";
      return n > BAR.max ? "range" : set(moveGauge(s, kit, p.x, n - gaugeV(s, g))?.s ?? s);
    }
    case "bar":
      return setBar(all, s, p.x as BarKey, n, kit);
    case "coin":
      return n > BAG.moneyMax ? "range" : set({ ...s, money: n });
    case "act": {
      const max = isAct(p.x) ? actMax(s, kit, p.x) : null;
      if (!isAct(p.x) || max === null) return "off";
      if (n === 0) return set(fillAct(s, p.x));
      return n > max ? "range" : set({ ...s, acts: { used: { ...(s.acts?.used ?? {}), [p.x]: n }, at: s.acts?.at || (kit.actAt ?? "") } });
    }
    case "favor": {
      const m = kit.mpc?.(p.x);
      if (!m) return "gone";
      if (!favorOn(m, kit.loveW)) return "off";
      return n !== clampFavor(n) ? "range" : favorOf(s, p.x) === n ? null : set({ ...s, favor: { ...(s.favor ?? {}), [p.x]: n } });
    }
    case "bond": {
      if (!bondOn(kit)) return "off";
      const o = all.get(p.x);
      if (!o) return "gone";
      if (!o.alive) return "dead";
      if (n > kit.bond!.set.max) return "range";
      moveBond(all, kit, s.id, o.id, n - bondOf(s, o.id, kit));
      return null;
    }
    case "quest": {
      if (!kit.questOn) return "off";
      const q = kit.quest?.(p.x);
      if (!q) return "gone";
      if (p.to === "got") return set(startQuest(s, q, "give", kit.now));
      // 완료로만 바꿔요 — 보상은 저절로 안 줘요(D11-W9-5 4장 4번)
      if (p.to === "done") return set(closeRow(s, q.id, kit.today ?? ""));
      return set(setRow(s, q.id, p.to === "quit" ? { ...rowOf(s, q.id), st: "quit", prog: [], inv: null, team: "" } : QROW_0));
    }
    case "petk": {
      if (!kit.live?.petOn) return "off";
      if (p.to === "") return set({ ...s, pet: null });
      const d = kit.live.pet(p.to as string);
      if (!d) return "gone";
      return alivePet(s, kit) ? "pet" : set(givePet(s, kit, d, "gm").s);
    }
    case "pet": {
      const pet = alivePet(s, kit);
      const d = pet && kit.live!.pet(pet.pet);
      if (!pet || !d) return "gone";
      return n < 1 || n > d.hp ? "range" : set(putPet(s, { ...pet, hp: n }, d));
    }
    case "item":
      return giveTo(all, s, p.x, n, p.g ?? null, kit);
    default:
      return "off"; // 플래그 · 횟수 · 일차 · 시간대는 캐릭터 한 벌의 것이 아니에요(문이 해요)
  }
}
function setBar(all: Map<string, Sheet>, s: Sheet, k: BarKey, n: number, kit: Kit): ToolWhy | null {
  if (!kit.rules.bars[k].on) return "off";
  if (n > BAR.max) return "range";
  // chk가 없으면(바뀐 적 없는 캐릭터) 지금 막대를 적어 둬요 — 이번에 끝을 지났는지 알게
  all.set(s.id, { ...s, bars: { ...s.bars, [k]: n }, chk: s.chk ?? s.bars });
  return null;
}
/** 다 들어갈 때만 줘요(가방 가득이면 까닭) */
function giveTo(all: Map<string, Sheet>, s: Sheet, item: string, n: number, g: number | null, kit: Kit): ToolWhy | null {
  const it = kit.item(item);
  if (!it) return "gone";
  if (g !== null && (!it.effG || g >= it.effG.length)) return "range";
  const got = giveItem(s, it, n, kit, "strict", g);
  if (got.rest > 0) return "full";
  all.set(s.id, got.s);
  return null;
}
/** 한꺼번에 주기 — 못 받는 사람은 빠지고 까닭만(나머지는 그대로 받아요) · fight = 도는 전투에 든 사람 */
export function applyMany(all: Map<string, Sheet>, m: ToolMany, kit: Kit, fight: ReadonlySet<string>): { id: string; why: ToolWhy }[] {
  return m.chars.flatMap((id) => {
    const s = all.get(id);
    const why: ToolWhy | null = !s ? "gone" : !s.alive ? "dead" : one(s);
    return why ? [{ id, why }] : [];
  });
  function one(s: Sheet): ToolWhy | null {
    if (m.what === "item") return giveTo(all, s, m.x, m.n, m.g, kit);
    if (m.what === "coin") return all.set(s.id, { ...s, money: Math.max(0, Math.min(BAG.moneyMax, s.money + m.n)) }), null;
    if (m.what === "act") return all.set(s.id, fillAct(s, m.x ? (m.x as ActKind) : "all")), null;
    return fight.has(s.id) ? "battle" : setBar(all, s, m.x as BarKey, Math.max(BAR.min, Math.min(BAR.max, s.bars[m.x as BarKey] + m.n)), kit);
  }
}
/** 더 넣을 수 있는 가방 칸 */
export const freeSlots = (s: Sheet, kit: Kit): number => Math.max(0, maxSlots(kit.rules.bag) - usedSlots(s));
