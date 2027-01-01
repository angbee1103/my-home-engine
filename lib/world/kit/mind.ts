/** 변이 · 광기 · 수치 도달 목록의 줄 → 엔진이 쓰는 묶음(W8-②-나). 서버와 시험 플레이가 같이 써요 */
import { madUse, mutUse, reachUse } from "../engine/body";
import type { MindKit } from "../engine/types";
import type { EffectWorld } from "../engine/valid";
import { REACH } from "../limits";
import { readMad, readReach, type MadSet } from "../minds";
import type { CharRules } from "../rules";
import type { Raw } from "./raw";

/** 목록의 `madness` · `threshold` 줄(목록의 차례) → 엔진이 쓰는 묶음. 숨긴 증상은 새로 안 뽑히고 이미 나온 사람은 끝까지 */
export function mindKit(rows: readonly Raw[], rules: Pick<CharRules, "bars">, set: MadSet, on: boolean, seen: EffectWorld): MindKit {
  const mads = rows.filter((r) => r.kind === "madness").map((r) => readMad(r.id as string, r.name as string, r.data, r.hidden === true)).filter((d) => d.n).map((d) => madUse(d, seen));
  const by = new Map(mads.map((d) => [d.id, d]));
  const reach = rows.filter((r) => r.kind === "threshold" && r.hidden !== true).slice(0, REACH.max).flatMap((r) => { const d = readReach(r.id as string, r.data); return d ? [reachUse(d, seen)] : []; });
  return { on, set, mads: mads.filter((d) => !d.hidden), get: (id) => by.get(id), reach, mut: mutUse(rules.bars, seen) };
}
