/** 상태이상 목록의 줄 → 엔진이 쓰는 묶음(W8-①-나). 서버와 시험 플레이(브라우저 — W9-⑤-나)가 같이 써요: DB도 시계도 몰라요 */
import { readAil, type AilDef } from "../ailments";
import { combatSetOf } from "../battleSet";
import { ailUse } from "../engine/ail";
import { fxWorldOf } from "../engine/fxWorld";
import type { AilKit } from "../engine/types";
import type { EffectWorld } from "../engine/valid";
import { readSys } from "../rollRules";
import type { CharRules } from "../rules";
import type { Raw } from "./raw";

/** 효과를 검사할 때 세계가 아는 것 — 규칙 묶음(raw)과 이 세계의 상태이상 번호로 */
export function seenOf(raw: unknown, rules: CharRules, ails: readonly { id: string }[]): EffectWorld {
  const ids = new Set(ails.map((a) => a.id));
  return fxWorldOf(rules, { ails: readSys((raw as Raw | null)?.sys).ailment ? (id) => ids.has(id) : null, crit: combatSetOf(raw).crEff });
}
/** 목록의 `ailment` 줄 → 엔진이 쓰는 묶음(숨긴 것도 — 이미 걸린 사람은 끝까지) */
export const ailDefs = (rows: readonly Raw[]): AilDef[] => rows.map((r) => readAil(r.id as string, r.name as string, r.data, r.hidden === true)).filter((d) => d.n);
export function ailKit(defs: readonly AilDef[], on: boolean, seen: EffectWorld): AilKit {
  const by = new Map(on ? defs.map((d) => [d.id, ailUse(d, seen)]) : []);
  const [items, cats] = [new Set<string>(), new Set<string>()];
  for (const d of by.values()) for (const c of d.cureI) (c.i.startsWith("cat:") ? cats : items).add(c.i.replace(/^cat:/, ""));
  return { on, get: (id) => by.get(id), curer: (it) => items.has(it.id) || cats.has(it.cat) };
}
