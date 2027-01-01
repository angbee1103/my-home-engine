/** 거점(W7-②) — 시설 · 레벨 · 베이스캠프의 줄 → 엔진이 쓰는 묶음. 서버와 시험 플레이가 같이 써요 */
import { readFacility } from "../bases";
import type { FarmKind } from "../crafts";
import { lvKey } from "../engine/facLv";
import type { BaseKit } from "../engine/types";

/** facs = 시설(번호 · 이름 · 내용 · 숨김) · lvs = 레벨(시설 · 장소 · 레벨) · camps = 베이스캠프 · uses = 시설에서만 되는 키울 것 · 레시피(종류 · 시설 · 작물이나 동물) */
export type BaseRows = { facs: [string, string, unknown, boolean][]; lvs: [string, string, number][]; camps: string[]; uses: [string, string, string | null][] };
export const noBase = (on: boolean): BaseKit => ({ on, facs: [], lv: new Map(), camps: new Set(), farmFacs: new Map(), craftFacs: new Set() });
export function baseOf(on: boolean, r: BaseRows): BaseKit {
  const farmFacs = new Map<string, Set<FarmKind>>();
  const craftFacs = new Set<string>();
  for (const [kind, fac, fk] of r.uses) {
    if (kind === "recipe") craftFacs.add(fac);
    else farmFacs.set(fac, (farmFacs.get(fac) ?? new Set<FarmKind>()).add(fk === "ani" ? "ani" : "crop"));
  }
  return { on, facs: r.facs.map(([id, name, data, hidden]) => readFacility(id, name, data, hidden)), lv: new Map(r.lvs.map(([f, p, lv]) => [lvKey(f, p), Number(lv)])), camps: new Set(r.camps), farmFacs, craftFacs };
}
