/** 가방 · 장비칸(W3-① · 기획서 4장 · D6b 22장 E `give_item`) — 넣기 · 쓰기 · 장착 · 해제 · 버리기. 실패하면 한 벌은 그대로예요 */
import { GUN_SLOT } from "../keys";
import { BAG } from "../limits";
import { aimed, applyEffects, effectLater, type Cast } from "./apply";
import { cureAil, curesNow } from "./ail";
import { bondHeal } from "./bond";
import { dies, turnsBy } from "./body";
import { alivePet, fillsOf, gauges0, moveGauge } from "./lively";
import { moveFree } from "./quest";
import { bars0 } from "./sheet";
import type { BagRow, BagWhy, Change, Effect, ItemDef, Kit, Sheet } from "./types";

/** 가방에서 차지한 칸(장착한 것은 안 세요) · 끝(0 = 제한 없음 → 안전 끝) */
export const usedSlots = (s: Sheet): number => s.bag.reduce((n, b) => n + (b.slot === null ? 1 : 0), 0);
export const maxSlots = (bag: number): number => bag || BAG.safe;
const nextOrd = (s: Sheet): number => s.bag.reduce((a, b) => Math.max(a, b.ord), 0) + 1;
/** 시간제 장비의 남은 횟수는 초로 적어요(해제했다 다시 껴도 안 늘어나게) */
export const fullLeft = (it: ItemDef): number => (it.unit === "hour" ? it.left * 3600 : it.left);
/** 이 아이템이 지금 내는 효과(등급마다 따로면 그 등급 것 · 등급 없이 얻은 것은 첫 등급 — 시안 11-3 · 적힌 것보다 높은 등급이면 마지막 줄) */
export const effectsOf = (it: ItemDef, grade: number | null): Effect[] => (it.effG ? (it.effG[Math.min(grade ?? 0, it.effG.length - 1)] ?? []) : it.eff);

/**
 * 아이템 넣기는 이 함수 하나로만:
 * - strict = 다 안 들어가면 하나도 안 넣어요(주기 · 교환 · 상점 · 창고 — 사람이 고르는 일)
 * - engine = 들어가는 만큼 넣고 나머지 수를 돌려줘요(블록 · 보상 — 나머지를 〈받을 것〉에 맡기는 것은 trade.ts의 grant)
 * - force = 칸을 안 봐요(시작 아이템 — 잃어버리는 일이 없게)
 */
export function giveItem(s: Sheet, it: ItemDef, n: number, kit: Kit, mode: "strict" | "engine" | "force", grade: number | null = null): { s: Sheet; rest: number } {
  let rest = n;
  const bag = s.bag.map((b) => {
    if (rest <= 0 || b.slot !== null || b.item !== it.id || b.grade !== grade || b.left !== null || b.n >= it.stack) return b;
    const put = Math.min(rest, it.stack - b.n);
    rest -= put;
    return { ...b, n: b.n + put };
  });
  const cap = mode === "force" ? BAG.safe : maxSlots(kit.rules.bag);
  let used = usedSlots(s);
  let ord = nextOrd(s);
  while (rest > 0 && used < cap) {
    const put = Math.min(rest, it.stack);
    bag.push({ id: kit.id(), item: it.id, grade, n: put, left: null, until: null, slot: null, at: 0, ord: ord++ });
    rest -= put;
    used += 1;
  }
  return mode === "strict" && rest > 0 ? { s, rest: n } : { s: { ...s, bag }, rest };
}

/** 그 줄에서 지금 움직일 수 있는 개수 — 걸어 둔 교환이 잠근 만큼 빼요(W3-②) */
export const freeOf = (s: Sheet, row: string): number => {
  const b = s.bag.find((x) => x.id === row);
  return b ? Math.max(0, b.n - (s.held[row] ?? 0)) : 0;
};

/** 한 칸에서 n개 빼기(다 빠지면 줄이 없어져요) */
export const take = (s: Sheet, id: string, n: number): Sheet => ({ ...s, bag: s.bag.flatMap((b) => (b.id !== id ? [b] : b.n > n ? [{ ...b, n: b.n - n }] : [])) });

type No = { ok: false; why: BagWhy };
const no = (why: BagWhy): No => ({ ok: false, why });

function whenOk(it: ItemDef, kit: Kit): BagWhy | null {
  return it.when === "bat" && !kit.battle ? "item_bat" : it.when === "out" && kit.battle ? "item_out" : null;
}

/** 이 물건을 쓸 때 누구에게 쓸지 골라야 하나 */
export const needsTarget = (it: ItemDef, grade: number | null): boolean => aimsOf(effectsOf(it, grade)) > 0;
/** 같은 방에서 몇 명까지 고르나 — 0 안 고름 · 1 한 명 · 2 이상 여러 명(그 수까지 · 덜 골라도 돼요). 스킬 · 아이템이 같은 답(W9-②-다) */
export const aimsOf = (eff: readonly Pick<Effect, "tg" | "tgN">[]): number => eff.reduce((a, e) => Math.max(a, e.tg === "picks" ? (e.tgN ?? 1) : e.tg === "pick" ? 1 : 0), 0);

/** 부활이 든 효과인가 — 그러면 고를 사람이 **사망한 캐릭터**예요(산 사람은 못 골라요 — D11 8-2 · Y10) */
export const revives = (eff: readonly Pick<Effect, "k">[]): boolean => eff.some((e) => e.k === "revive");
/** 변이 풀기 · 유예 늘리기를 고른 사람에게 거는 효과가 든 것인가(W8-②-나) — 그러면 고를 사람이 **변이한 캐릭터**예요(부활이 같이 들었으면 부활이 먼저). 나에게만 거는 것은 고를 사람이 없어요 */
export const curesMut = (eff: readonly Pick<Effect, "k" | "tg">[]): boolean => !revives(eff) && eff.some((e) => (e.k === "mut_cure" || e.k === "mut_delay") && (e.tg === "pick" || e.tg === "picks"));
/** 고를 사람이 누구여야 하나 — 살아 있는 사람 · 사망한 사람 · 변이한 사람(가방의 문 · 스킬 · 전투가 같은 답) */
export type AimAt = "live" | "down" | "mut";
export const aimAt = (eff: readonly Pick<Effect, "k" | "tg">[]): AimAt => (revives(eff) ? "down" : curesMut(eff) ? "mut" : "live");
export const aimFits = (s: Pick<Sheet, "alive" | "mut"> | undefined, at: AimAt): boolean => !!s && (at === "down" ? !s.alive : s.alive && (at === "live" || !!s.mut));
/** 고를 적의 수 — 0 안 고름(적이 대상이 아님 · 적 전체) · 1 적 1마리(안 고르면 무작위) · 2 이상 그 수까지 */
export const foeAims = (eff: readonly Pick<Effect, "tg" | "tgN">[]): number => eff.reduce((a, e) => Math.max(a, e.tg === "foeN" ? (e.tgN ?? 1) : e.tg === "foe1" ? 1 : 0), 0);
/** 지금 이 물건을 못 쓰는 까닭(누구에게 · 바뀔 것이 있나는 빼고) — 가방의 문과 전투의 행동이 같은 답 */
export function useWhy(me: Sheet, row: string, kit: Kit): BagWhy | null {
  const b = me.bag.find((x) => x.id === row && x.slot === null);
  const it = b && kit.item(b.item);
  if (!b || !it) return "item_gone";
  const m = kit.method(it.cat);
  if (m !== "use" && m !== "learn") return "item_kind";
  if (freeOf(me, row) < 1) return "item_held";
  return whenOk(it, kit) ?? (effectsOf(it, b.grade).some((e) => !isFlagFx(e) && effectLater(e)) ? "effect_later" : null);
}
/** 플래그를 켜는 물건인가 — 세계 범위 해금은 열린 방을 모두 잠가야 해서 전투 중에는 못 써요(전투의 행동 목록에서 빠져요) */
export const flagItem = (it: ItemDef, grade: number | null): boolean => effectsOf(it, grade).some(isFlagFx);
/** 쓰는 아이템의 플래그 효과(W5-② — 장소 열기 · 플래그 켜기): 범위대로 켜는 일은 문이 해요. who = 효과의 대상 캐릭터 */
export type FlagUse = { k: "place_open" | "flag_on"; pick: string; who: string[] };
const isFlagFx = (e: Effect) => e.k === "place_open" || e.k === "flag_on";
/** 쓰기 — 효과가 하나라도 바뀌면 한 개가 사라져요. 바뀔 것이 없으면 안 쓴 것으로(물건은 그대로). 효과가 없는 물건(사탕 …)은 그냥 먹어져요 */
export function useItem(all: ReadonlyMap<string, Sheet>, cast: Cast, row: string, kit: Kit, dayEnd: number): No | { ok: true; all: Map<string, Sheet>; changes: Change[]; item: ItemDef; flags: FlagUse[] } {
  const me = all.get(cast.me)!;
  const why = useWhy(me, row, kit);
  if (why) return no(why);
  const b = me.bag.find((x) => x.id === row && x.slot === null)!;
  const it = kit.item(b.item)!;
  const all0 = effectsOf(it, b.grade);
  const flagFx = all0.filter(isFlagFx);
  const effects = all0.filter((e) => !isFlagFx(e));
  const aims = aimsOf(all0);
  if (aims === 1 ? !cast.pick : aims > 1 && !cast.picks?.length) return no("need_target");
  const aim = (e: Effect): string[] => aimed(e.tg, cast);
  // 알(효과 "펫 얻기") — 받을 사람이 이미 펫과 함께면 막아요(물건은 그대로 — Y11)
  if (effects.some((e) => e.k === "pet_get" && aim(e).some((id) => { const s = all.get(id); return !!s && alivePet(s, kit) !== null; }))) return no("pet_have");
  const got = applyEffects(effects, all, cast, { ctx: "item", from: it.n, ref: it.id }, kit, dayEnd);
  // 생존 게이지의 "채우는 아이템"(W7-④ · 분류 전체도) — 고른 사람이 있으면 그 사람 · 없으면 쓴 사람
  const fills = fillsOf(it, kit);
  const eaters = aims > 1 ? [...new Set(cast.picks)] : [aims && cast.pick ? cast.pick : cast.me];
  for (const [eater, f] of eaters.flatMap((id) => fills.map((x) => [id, x] as const))) {
    const s = got.all.get(eater);
    const g = s?.alive ? moveGauge(s, kit, f.id, f.v) : null;
    if (!g?.by) continue;
    got.all.set(eater, g.s);
    got.changes.push({ t: "gauge", who: eater, id: f.id, n: g.n, by: g.by, to: g.to });
  }
  // "푸는 아이템"(W8-①-나) — 풀기 효과가 없어도 걸려 있던 상태이상이 풀려요
  for (const [eater, d] of eaters.flatMap((id) => ((s) => (s?.alive ? curesNow(s, kit, it) : []))(got.all.get(id)).map((x) => [id, x] as const))) {
    const c = cureAil(got.all.get(eater)!, kit, d.id);
    if (!c) continue;
    got.all.set(eater, c.s);
    got.changes.push(c.ch);
  }
  const cures = kit.ails?.on === true && kit.ails.curer?.(it) === true;
  if ((effects.length || fills.length || cures || it.lost) && !flagFx.length && !got.changes.length) return no("no_change");
  got.changes.push(...bondHeal(got.all, kit, cast.me, got.changes));
  const flags: FlagUse[] = flagFx.map((e) => ({ k: e.k as FlagUse["k"], pick: e.pick, who: aim(e) }));
  got.all.set(cast.me, take(got.all.get(cast.me)!, row, 1));
  return { ok: true, all: got.all, changes: got.changes, item: it, flags };
}

/** 여러 번 쓴 것의 바뀐 것을 한 번처럼 — 막대 · 게이지 · 호감도 · 유대는 더하고, 상태이상 · 유예는 마지막 것만(대화창에 한 줄로 — D11-W9-2 3-5 4번) */
export function foldChanges(list: readonly Change[]): Change[] {
  const out = new Map<string, Change>();
  let i = 0;
  for (const c of list) {
    const key = c.t === "bar" ? `bar ${c.who} ${c.k}` : c.t === "gauge" || c.t === "score" ? `${c.t} ${c.who} ${c.id}` : c.t === "act" ? `act ${c.who} ${c.k}` : c.t === "ail" ? `ail ${c.who} ${c.id}` : c.t === "mut" ? `mut ${c.who}` : c.t === "favor" ? `favor ${c.who} ${c.mpc}` : c.t === "bond" ? `bond ${c.who} ${c.mate} ${c.quiet ?? ""}` : `one ${i++}`;
    const was = out.get(key);
    if (!was) out.set(key, c);
    else if (c.t === "bond" && was.t === "bond") out.set(key, { ...c, by: was.by + c.by, stage: c.stage ?? was.stage, open: [...was.open, ...c.open] });
    else if (c.t === "favor" && was.t === "favor") out.set(key, { ...c, by: was.by + c.by, stage: c.stage && was.stage ? { ...c.stage, from: was.stage.from } : (c.stage ?? was.stage) });
    // 걸린 뒤 "저항"이 온 것은 걸린 것으로 남겨요(줄에는 마지막으로 바뀐 것)
    else if (c.t === "ail" && was.t === "ail") out.set(key, c.how === "resist" && was.how !== "resist" ? was : { ...c, how: was.how === "add" && (c.how === "up" || c.how === "time") ? "add" : c.how });
    else if ("by" in c && "by" in was) out.set(key, { ...c, by: Math.round((was.by + c.by) * 100) / 100 } as Change);
    else out.set(key, c);
  }
  return [...out.values()];
}
/** 하나 쓰기의 다른 이름(되풀이 안에서 부르면 검사기가 화면의 훅으로 봐서) */
const one = useItem;
/**
 * 한 번에 여러 개 쓰기(W9-②-다 · D11-W9-2 3-5 4번) — 하나씩 차례로 써 본 것과 같아요(주사위 · 확률은 개수만큼 따로).
 * 더 바뀔 것이 없어지거나 · 누가 쓰러지거나 변이할 만큼 끝에 닿거나 · 고른 사람이 더는 안 맞으면(살아남 · 변이가 풀림) 거기서 멈추고, **실제로 쓴 수만** 줄어요. 첫 개부터 안 되면 안 쓴 것.
 * 플래그를 켜는 물건은 하나만(여러 번 켜도 같은 일이라)
 */
export function useMany(all: ReadonlyMap<string, Sheet>, cast: Cast, row: string, want: number, kit: Kit, dayEnd: number): No | { ok: true; all: Map<string, Sheet>; changes: Change[]; item: ItemDef; flags: FlagUse[]; used: number } {
  const first = one(all, cast, row, kit, dayEnd);
  if (!first.ok) return first;
  const b = all.get(cast.me)!.bag.find((x) => x.id === row)!;
  const at = aimAt(effectsOf(first.item, b.grade));
  const aims = aimsOf(effectsOf(first.item, b.grade));
  const picked = aims > 1 ? (cast.picks ?? []) : aims ? [cast.pick!] : [];
  let [now, used] = [first.all, 1];
  const changes = [...first.changes];
  while (used < want && !first.flags.length && ![...now.values()].some((s) => dies(s, kit) || turnsBy(s, kit) !== null) && (!picked.length || picked.some((id) => aimFits(now.get(id), at)))) {
    const got = one(now, cast, row, kit, dayEnd);
    if (!got.ok) break;
    now = got.all;
    used += 1;
    changes.push(...got.changes);
  }
  return { ok: true, all: now, changes: used > 1 ? foldChanges(changes) : changes, item: first.item, flags: first.flags, used };
}

/** 장비칸에서 벗겨 가방 줄로 — 남은 횟수는 그대로(시간제는 지금까지 쓴 만큼 빼고). 하나도 안 쓴 것은 새것으로 돌아가 다시 겹쳐져요 */
function loosen(b: BagRow, it: ItemDef | undefined, now: number, ord: number): BagRow {
  const left = b.until !== null ? Math.max(1, Math.floor((b.until - now) / 1000)) : b.left;
  return { ...b, slot: null, at: 0, until: null, left: it && left === fullLeft(it) ? null : left, ord };
}

/** 장착 — 빈칸이 있으면 거기에, 다 찼으면 at번째 것과 바꿔요(벗긴 것은 가방으로). 효과는 장착한 동안 걸려요 */
export function equipItem(s: Sheet, row: string, at: number | null, kit: Kit): No | { ok: true; s: Sheet; item: ItemDef; slot: string; off: ItemDef | null } {
  const b = s.bag.find((x) => x.id === row && x.slot === null);
  const it = b && kit.item(b.item);
  if (!b || !it) return no("item_gone");
  // 총은 총기 칸에(W8-①) — 규칙의 장비칸과 따로라 칸을 안 골라요 · 닳지 않아요
  const gun = kit.method(it.cat) === "gun";
  if (!gun && kit.method(it.cat) !== "equip") return no("item_kind");
  if (freeOf(s, row) < 1) return no("item_held");
  const late = whenOk(it, kit);
  if (late) return no(late);
  const def = kit.rules.eq.find((e) => e.id === (gun ? GUN_SLOT : it.slot));
  if (!def) return no("no_slot");
  if (effectsOf(it, b.grade).some(effectLater)) return no("effect_later");
  const worn = s.bag.filter((x) => x.slot === def.id);
  const free = Array.from({ length: def.c }, (_, i) => i).find((i) => !worn.some((x) => x.at === i));
  const to = free ?? (at !== null && at >= 0 && at < def.c ? at : 0);
  const old = free === undefined ? worn.find((x) => x.at === to) : undefined;
  let next = take(s, row, 1);
  if (old) {
    next = { ...next, bag: next.bag.map((x) => (x.id === old.id ? loosen(x, kit.item(x.item), kit.now, nextOrd(next)) : x)), fx: next.fx.filter((f) => !(f.ends === "worn" && f.ref === old.id)) };
    if (usedSlots(next) > maxSlots(kit.rules.bag) && usedSlots(next) > usedSlots(s)) return no("bag_full");
    next = merge(next, kit);
  }
  const left = b.left ?? fullLeft(it);
  const on: BagRow = { id: kit.id(), item: it.id, grade: b.grade, n: 1, left: gun ? null : left, until: !gun && it.unit === "hour" ? kit.now + left * 1000 : null, slot: def.id, at: to, ord: nextOrd(next) };
  next = { ...next, bag: [...next.bag, on] };
  const got = applyEffects(effectsOf(it, b.grade), new Map([[s.id, next]]), { me: s.id, pick: null, room: [s.id] }, { ctx: "equip", from: it.n, ref: on.id }, kit, 0);
  return { ok: true, s: got.all.get(s.id)!, item: it, slot: def.n, off: old ? (kit.item(old.item) ?? null) : null };
}

/** 해제 — 가방에 자리가 있어야 해요 */
export function unequipItem(s: Sheet, row: string, kit: Kit): No | { ok: true; s: Sheet; item: ItemDef | null } {
  const b = s.bag.find((x) => x.id === row && x.slot !== null);
  if (!b) return no("item_gone");
  const off: Sheet = { ...s, bag: s.bag.map((x) => (x.id === row ? loosen(x, kit.item(x.item), kit.now, nextOrd(s)) : x)), fx: s.fx.filter((f) => !(f.ends === "worn" && f.ref === row)) };
  const next = merge(off, kit);
  if (usedSlots(next) > maxSlots(kit.rules.bag) && usedSlots(next) > usedSlots(s)) return no("bag_full");
  return { ok: true, s: next, item: kit.item(b.item) ?? null };
}

/** 새것으로 돌아온 줄을 같은 물건의 덜 찬 줄에 합쳐요 */
function merge(s: Sheet, kit: Kit): Sheet {
  const last = s.bag.reduce<BagRow | null>((a, b) => (b.slot === null && (!a || b.ord > a.ord) ? b : a), null);
  if (!last || last.left !== null) return s;
  const it = kit.item(last.item);
  const to = it && s.bag.find((b) => b.id !== last.id && b.slot === null && b.item === last.item && b.grade === last.grade && b.left === null && b.n + last.n <= it.stack);
  return to ? { ...s, bag: s.bag.flatMap((b) => (b.id === last.id ? [] : b.id === to.id ? [{ ...b, n: b.n + last.n }] : [b])) } : s;
}

/** 버리기 — 중요 아이템은 못 버려요. 장착한 것은 먼저 벗어야 해요. 버린 물건은 사라져요 */
export function dropItem(s: Sheet, row: string, n: number, kit: Kit): No | { ok: true; s: Sheet } {
  const b = s.bag.find((x) => x.id === row && x.slot === null);
  const it = b && kit.item(b.item);
  if (!b || b.n < n) return no("item_gone");
  if (it && kit.method(it.cat) === "key") return no("item_key");
  if (freeOf(s, row) < n) return no("item_held");
  if (moveFree(s, row, kit) < n) return no("item_quest"); // 진행 중인 퀘스트에 건네야 하는 물건(W6-② · Y96)
  return { ok: true, s: take(s, row, n) };
}

/** 여러 줄을 한 번에 버리기(W9-②-다 · D11-W9-2 3-5 5번) — 하나라도 못 버리면 아무것도 안 버려요(그사이 바뀐 것) */
export function dropMany(s: Sheet, rows: readonly { id: string; n: number }[], kit: Kit): No | { ok: true; s: Sheet } {
  let now = s;
  for (const r of rows) {
    const got = dropItem(now, r.id, r.n, kit);
    if (!got.ok) return got;
    now = got.s;
  }
  return { ok: true, s: now };
}

/** 승인되는 순간의 처음 상태 — 시작값 · 시작 화폐 · 시작 아이템(지워진 아이템은 건너뛰어요) */
export function begin(s: Pick<Sheet, "id" | "name" | "stats" | "traits">, kit: Kit): Sheet {
  // 네 칸만 이어받아요 — 호감도 · 퀘스트 · 배운 레시피 · 심은 것은 처음 상태에 없어요([처음 상태로]가 되살리지 않게 · W7-①)
  let out: Sheet = { id: s.id, name: s.name, stats: s.stats, traits: s.traits, alive: true, bars: bars0(kit.rules), chk: bars0(kit.rules), money: kit.rules.money, bag: [], fx: [], held: {}, claims: [], ...(kit.live ? { gauges: gauges0(kit), pet: null } : {}) };
  for (const x of kit.rules.items) {
    const it = kit.item(x.item);
    if (it) out = giveItem(out, it, x.n, kit, "force").s;
  }
  return out;
}
