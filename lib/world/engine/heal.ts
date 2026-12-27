/**
 * 회복(W8-① · 기획서 8장 "회복 행동" · 시안 World-Play · World-Battle) — 전투 밖(+ 메뉴의 회복 창)과 전투(행동 줄)가 **같은 셈**을 써요.
 * 값 = 회복 스탯 + 단계 주사위 + 회복 단계 보너스(효과 · 특성) → 회복량 %. 오염도는 내려가고 체력 · 정신력은 올라가요. 횟수 · 비용은 없어요(판단은 롤플로 — 기획서).
 */
import { healDie, healOpts, type HealOpt } from "../battleSet";
import type { BarKey } from "../keys";
import { dieText } from "../rollRules";
import { FT } from "../textBattle";
import { isPair } from "./bond";
import { clampBar, round, scoreOf, spendNext, sumOf } from "./sheet";
import type { Change, Kit, Sheet } from "./types";

export type HealWhy = "heal_off" | "heal_pair" | "bad_pick" | "target_gone" | "no_change";
/** 지금 회복할 수 있는 것(전투 중이면 "전투 밖에서만"은 빠져요) */
export const healsNow = (kit: Kit): HealOpt[] => (kit.fight ? healOpts(kit.fight.heal, kit.rules, kit.fight.healOn, kit.battle, kit.pair?.on === true) : []);
/** 이 회복을 이 사람에게 쓸 수 있나 — "페어만"이면 페어에게만(나 자신도 안 됨 — 시안 · D11-W8-3 1-1) */
export const healFits = (o: Pick<HealOpt, "pair">, me: string, to: string, kit: Pick<Kit, "pair">): boolean => !o.pair || isPair(kit, me, to);
/** 더 회복할 것이 있나 */
export const healRoom = (s: Sheet, k: BarKey): boolean => (k === "pol" ? s.bars.pol > 0 : s.bars[k] < 100);

export function heal(all: ReadonlyMap<string, Sheet>, me: string, to: string, k: BarKey, lv: number, kit: Kit): { ok: false; why: HealWhy } | { ok: true; me: Sheet; to: Sheet; text: string; /** 바뀐 상태(회복해 주면 유대 — bond.ts bondHeal) */ changes: Change[] } {
  const o = healsNow(kit).find((x) => x.k === k);
  if (!o) return { ok: false, why: "heal_off" };
  const die = healDie(o, lv);
  const a = all.get(me);
  const t = all.get(to);
  if (!die) return { ok: false, why: "bad_pick" };
  if (!healFits(o, me, to, kit)) return { ok: false, why: "heal_pair" };
  if (!a?.alive || !t?.alive) return { ok: false, why: "target_gone" };
  if (!healRoom(t, k)) return { ok: false, why: "no_change" };
  const sv = scoreOf(a, kit, o.statK, o.stat);
  const d = kit.roll(die.n, die.m);
  const more = sumOf(a, kit, "heal_dice");
  const plus = round(more.n + sumOf(a, kit, "roll_heal").n + ((sv + d) * more.p) / 100);
  const pct = sumOf(a, kit, "heal_amt").p;
  const sum = Math.max(0, round(((sv + d + plus) * (100 + pct)) / 100));
  const was = t.bars[k];
  const now = clampBar(k === "pol" ? was - sum : was + sum);
  const text = FT.heal.line(a.name, t.name, o.n, lv + 1, o.statN, sv, dieText(die), d, `${plus ? ` ${plus > 0 ? "+" : "−"} ${Math.abs(plus)}` : ""}${pct ? ` (${pct > 0 ? "+" : "−"}${Math.abs(pct)}%)` : ""}`, sum, was, now);
  const healed: Sheet = { ...t, bars: { ...t.bars, [k]: now } };
  let used = me === to ? healed : a;
  for (const x of ["heal_dice", "roll_heal", "heal_amt"] as const) used = spendNext(used, kit, x);
  return { ok: true, me: used, to: me === to ? used : healed, text, changes: [{ t: "bar", who: to, k, by: now - was, to: now }] };
}
