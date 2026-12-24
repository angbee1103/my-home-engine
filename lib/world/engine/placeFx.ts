/**
 * 장소 효과(W5-③-가 · 기획서 7장 "켜고 끔 + 3장 효과" · 시안 11-5 · 09-3 3묶음 3단계 6번 · D11 7장 9번 · D11-W5-3 6장).
 *
 * - 한 번 바뀌는 효과 = **들어올 때 한 번**(enter) / **턴마다**(pturn) / **실제 N시간마다**(phour) · 이어지는 효과 = **머무는 동안**(always).
 * - 받는 사람 = 그 장소에 있는 살아 있는 캐릭터(같은 방 전원). 여러 방에 든 캐릭터는 **지금 있는 방**의 장소 것만.
 * - 턴마다 = 그 캐릭터의 턴마다 그 캐릭터에게(방 전원이 누가 누를 때마다 받는 것이 아님 — D11-W5-3 9장 12번).
 * - 머무는 동안 = 저장하지 않고 셀 때 더해요(kit.stay) — 떠나면 저절로 끝(9장 14번).
 * - 실제 N시간마다 = 볼 때 계산 · 밀린 만큼 한꺼번에(끝 TIME.placeFx) · 세계가 쉬는 중이면 안 흘러요(D11 2장 ③) · 한 줄로(9장 13번).
 * DB도 시계도 몰라요 — 시계는 kit.now, 쉬는 중인지는 부르는 쪽이 알려 줘요.
 */
import { TIME } from "../limits";
import type { BarKey } from "../keys";
import { applyEffects, amountOf, effectLater } from "./apply";
import { changeText } from "./happen";
import type { PlaceDef } from "./places";
import { validEffect, type EffectWorld } from "./valid";
import { TT } from "../textTime";
import type { Change, Effect, FxRow, Kit, Sheet } from "./types";

export type PlaceWhen = "enter" | "pturn" | "phour" | "always";
const H = 3_600_000;

const worldOf = (kit: Kit): EffectWorld => ({
  stats: kit.rules.stats, traits: kit.rules.traits,
  bars: Object.fromEntries(Object.entries(kit.rules.bars).map(([k, b]) => [k, { on: b.on }])) as Record<BarKey, { on: boolean }>,
});
/** 그 장소의 그 때 효과(이 세계에 맞는 것만) — later = 아직 걸 수 없어 건너뛴 효과가 있었나 */
export function placeEffects(p: PlaceDef | undefined, kit: Kit, when: PlaceWhen): { list: Effect[]; later: boolean } {
  if (!p?.eff.on || p.isArea) return { list: [], later: false };
  const w = worldOf(kit);
  const list: Effect[] = [];
  let later = false;
  for (const raw of p.eff.list) {
    const got = validEffect(raw, { ctx: "place" }, w);
    if (!got.ok || got.value.dur !== when) continue;
    // 유대는 두 사람 사이의 일인데 장소 효과는 한 사람마다 걸려서 안 걸어요(GM 한 줄 — D11-W7-5)
    if (effectLater(got.value) || got.value.k === "bond") later = true;
    else list.push(got.value);
  }
  return { list, later };
}

/** 효과를 한 캐릭터에게(times번) — 바뀐 한 벌 · 바뀐 줄 글(없으면 빈 글). 사망하면 그 자리에서 멈춰요 */
export function placeOn(p: PlaceDef, list: readonly Effect[], s: Sheet, kit: Kit, times = 1): { s: Sheet; text: string; n: number } {
  let t = s;
  const all: Change[] = [];
  let n = 0;
  for (let i = 0; i < times && t.alive; i++) {
    const got = applyEffects(list, new Map([[t.id, t]]), { me: t.id, pick: null, room: [t.id] }, { ctx: "place", from: p.name, ref: p.id }, kit, 0);
    const mine = got.changes.filter((c) => c.who === t.id);
    t = got.all.get(t.id)!;
    if (!mine.length) break;
    all.push(...mine);
    n++;
  }
  return all.length ? { s: t, text: `${s.name} ${mergeText(all, t, kit)}`, n } : { s: t, text: "", n: 0 };
}
/** 바뀐 것 여럿을 한 줄로 — 같은 상태 · 게이지가 여러 번 바뀌었으면 합으로(한 줄 — 9장 13번) */
export function mergeText(all: readonly Change[], s: Sheet, kit: Kit): string {
  const merged = new Map<string, Change>();
  for (const c of all) {
    const key = c.t === "bar" ? `bar:${c.k}` : c.t === "act" ? `act:${c.k}` : c.t === "score" ? `score:${c.k}:${c.id}` : c.t === "favor" ? `favor:${c.mpc}` : c.t === "bond" ? `bond:${c.mate}` : c.t === "recipe" ? `recipe:${c.id}` : c.t === "gauge" ? `gauge:${c.id}` : c.t === "pet" ? `pet:${c.id}` : `fx:${c.k}`;
    const was = merged.get(key);
    merged.set(key, was && ((was.t === "bar" && c.t === "bar") || (was.t === "gauge" && c.t === "gauge")) ? { ...c, by: was.by + c.by } : c);
  }
  return changeText([...merged.values()], s, kit);
}

/**
 * 머무는 동안(always) — 그 캐릭터에게 지금 걸린 줄(저장하지 않아요 · 셀 때만). 값은 그 캐릭터로 셈해요.
 * 주사위 조각은 평균값으로 셈해요(볼 때마다 값이 바뀌지 않게 — D11-W5-3 결과 장의 Claude 결정)
 */
export function stayRows(p: PlaceDef | undefined, s: Sheet, kit: Kit): FxRow[] {
  const { list } = placeEffects(p, kit, "always");
  const even: Kit = { ...kit, roll: (n, m) => Math.round((n * (m + 1)) / 2) };
  return list.flatMap((e, i): FxRow[] => {
    const amt = amountOf(e, s, s, even);
    if (amt === 0 && e.unit !== "n") return [];
    return [{
      id: `stay:${p!.id}:${i}`, k: e.k, pick: e.pick, amt, unit: e.unit, cond: e.cond, condP: e.condP ?? null, condV: e.condV ?? null,
      // 이름은 "장소 효과"로만 — 걸린 효과는 모두가 보는 겉이라, 볼 수 없는 장소의 이름이 새지 않게(Y65)
      ctx: "place", from: TT.fxHead, ref: p!.id, ends: "move", left: null, until: null, ord: 10_000 + i,
    }];
  });
}

/**
 * 실제 N시간마다(phour) — 그 장소에 머문 동안 밀린 횟수만큼(볼 때 계산). 효과마다 "세기 시작한 때부터 N시간의 몇 배가 지났나 − 이미 건 횟수"만큼 걸어요.
 * 때는 세계의 흐르는 시계로 세요 — 쉬는 동안에는 시계가 멈춰요(D11 2장 ③ · W7-④). paused = 세계가 쉬는 중이라 걸지는 않아요. 다른 장소였으면 지금부터 다시
 */
export function hourOn(p: PlaceDef | undefined, s: Sheet, kit: Kit, paused: boolean): { s: Sheet; text: string } {
  // 사망한 캐릭터는 안 받고 자리도 안 적어요(Y81)
  if (!p || p.isArea || !s.alive) return { s, text: "" };
  const { list } = placeEffects(p, kit, "phour");
  const now = kit.live?.flow ?? kit.now;
  if (!list.length) return { s: s.pat ? { ...s, pat: null } : s, text: "" };
  const pat = s.pat && s.pat.p === p.id ? s.pat : null;
  if (!pat) return { s: { ...s, pat: { p: p.id, t: now, l: now, c: list.map(() => 0) } }, text: "" };
  // 멈춘 때를 모르던 세계(시계가 생기기 전에 멈춤 · 백업을 들여놓음)는 마지막으로 본 때부터 다시 시작한 때까지를 빼요(이미 건 횟수는 그대로)
  const t0 = Math.min(now, pat.t + (kit.live ? Math.max(0, kit.live.from - pat.l) : paused ? Math.max(0, now - pat.l) : 0));
  let t = s;
  const texts: string[] = [];
  const c = list.map((_, i) => pat.c[i] ?? 0);
  if (!paused)
    list.forEach((e, i) => {
      const total = Math.floor((now - t0) / (Math.max(1, e.durN ?? 1) * H));
      const due = Math.min(TIME.placeFx, total - c[i]!);
      c[i] = Math.max(c[i]!, total); // 끝을 넘은 몫은 버려요(며칠 만에 와도 한 번에 끝 이상은 안 걸려요)
      if (due <= 0 || !t.alive) return;
      const got = placeOn(p, [e], t, kit, due);
      t = got.s;
      if (got.text) texts.push(got.n > 1 ? `${got.text} (${got.n}번)` : got.text);
    });
  return { s: { ...t, pat: { p: p.id, t: t0, l: now, c } }, text: texts.join(" · ") };
}
