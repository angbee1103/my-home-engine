/**
 * 시설의 지금 레벨(W7-② · D11 8-6 · D11-W7-2 3장) — 레벨은 (시설, 베이스캠프)마다 따로예요. 조건 "시설 레벨" · 시설 진입 · 레시피 · 키우기 · 거점창이 모두 이 함수 하나를 봐요.
 *
 * 0이 되는 때: 거점을 끈 세계 · 베이스캠프가 아닌 곳(장소 종류가 바뀐 곳도) · GM이 숨기거나 없앤 시설 · 거기 지을 수 없게 바꾼 시설 — 적어 둔 레벨은 안 지워요(되돌리면 그대로 · 7장 8번).
 */
import { facAt } from "../bases";
import type { Kit } from "./types";

export const lvKey = (fac: string, place: string): string => `${fac}@${place}`;
export function facLv(kit: Pick<Kit, "base">, fac: string, place: string | null | undefined): number {
  const b = kit.base;
  if (!b?.on || !place || !b.camps.has(place)) return 0;
  const f = b.facs.find((x) => x.id === fac);
  return !f || f.hidden || !facAt(f, place) ? 0 : Math.min(f.maxLv, b.lv.get(lvKey(fac, place)) ?? 0);
}
/** 겉에 적는 시설 이름 — 숨긴 · 없는 시설의 이름은 안 나가요(Y114) */
export const facName = (kit: Pick<Kit, "base">, fac: string, none: string): string => {
  const f = kit.base?.facs.find((x) => x.id === fac);
  return f && !f.hidden && f.n ? f.n : none;
};
