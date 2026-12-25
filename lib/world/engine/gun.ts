/** 총 · 탄환(W8-① · 28 문서 8-4 · D11-W8-1) — 끼고 있는 총과, 거기 맞아 지금 쏠 수 있는 탄환 */
import { GUN_SLOT } from "../keys";
import { payable } from "./quest";
import type { ItemDef, Kit, Sheet } from "./types";

export const gunOf = (s: Sheet, kit: Kit): ItemDef | null => {
  const row = s.bag.find((x) => x.slot === GUN_SLOT);
  const it = row && kit.item(row.item);
  return it?.gun ? it : null;
};
/** 그 총에 맞는, 지금 쏠 수 있는 탄환(걸어 둔 교환 · 퀘스트가 잠근 만큼은 빼요) — 가방의 차례대로 */
export function ammoOf(s: Sheet, gun: ItemDef, kit: Kit): { it: ItemDef; c: number }[] {
  const ids = [...new Set(s.bag.filter((x) => x.slot === null).map((x) => x.item))];
  return ids.flatMap((id) => {
    const it = kit.item(id);
    const c = it?.ammo && gun.gun!.am.includes(id) ? payable(s, id, kit) : 0;
    return c > 0 ? [{ it: it!, c }] : [];
  });
}
