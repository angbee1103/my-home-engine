/** 효과를 검사할 때 세계가 아는 것(valid.ts의 EffectWorld)을 규칙과 놀이 쪽 kit에서 — 만드는 곳을 여기 하나로(W8-①-나) */
import type { EffectWorld } from "./valid";
import type { Kit } from "./types";
import type { BarEnd, BarKey } from "../keys";
import { mutates } from "../rules";

type Rules = Pick<EffectWorld, "stats" | "traits"> & { bars: Record<BarKey, { on: boolean; end?: BarEnd }>; revive?: string };
/** ails = 이 세계의 상태이상(시스템을 껐으면 null · 모르면 안 적어요) · crit = 세계의 크리티컬 효과 */
export const fxWorldOf = (r: Rules, o: { ails?: ((id: string) => boolean) | null; crit?: EffectWorld["crit"] } = {}): EffectWorld => ({
  stats: r.stats, traits: r.traits, bars: r.bars, ...(r.revive !== undefined && { revive: r.revive !== "off" }), mutates: mutates(r.bars), ...(o.crit && { crit: o.crit }),
  ...(o.ails === null ? { ails: false } : o.ails ? { has: { ail: o.ails } } : {}),
});
/** 캐릭터를 실은 kit에서 */
export const fxWorld = (kit: Pick<Kit, "rules" | "ails" | "fight">): EffectWorld =>
  fxWorldOf(kit.rules, { ails: kit.ails ? (kit.ails.on ? (id) => kit.ails!.get(id) !== undefined : null) : undefined, crit: kit.fight?.set.crEff });
