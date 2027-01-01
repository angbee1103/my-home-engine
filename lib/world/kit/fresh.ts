/**
 * 캐릭터를 실은 뒤의 셈(서버의 loadSheets · 시험 플레이가 같은 차례로 — W9-⑤-나): 끝난 것 치우기 · 횟수 채우기 → 지금 있는 방의 시간대와 머무는 동안 효과 →
 * 펫의 버프 · 늘 붙어 있는 스킬 → 밀린 게이지와 배고픔. DB도 시계도 몰라요
 */
import { tzFit } from "../day";
import { refillActs } from "../engine/acts";
import { facRows } from "../engine/base";
import { liveFresh, syncPets } from "../engine/lively";
import { hourOn, stayRows } from "../engine/placeFx";
import type { PlaceDef } from "../engine/places";
import { tidy } from "../engine/sheet";
import { skillRows } from "../engine/skill";
import type { FxRow, PetRow, Sheet } from "../engine/types";
import { TT } from "../textTime";
import type { WorldKit } from "./make";

/** 펫 한 줄 — together = 버프 줄 사람이 살아서 주인과 같은 방에 있나 · ok = 주인이 살아 있나 */
export type PetLine = { char: string; row: PetRow; together: boolean; ok: boolean };
/** 캐릭터 → 지금 있는 방(장소 · 시간대). 모르면 없음 */
export type Spot = { place: string | null; tz: number };

/** at = null이면 아무도 방을 몰라요(시간대 · 머무는 동안을 안 달아요) · live = 밀린 게이지 · 배고픔을 셈한 캐릭터 */
export function freshen(w: WorldKit, before: ReadonlyMap<string, Sheet>, at: ReadonlyMap<string, Spot> | null, places: ReadonlyMap<string, PlaceDef>, pets: readonly PetLine[]): { now: Map<string, Sheet>; live: Set<string> } {
  const { kit } = w;
  // 볼 때 채우기(W5-③-가 · R25) — 열쇠가 바뀌었을 때만 한 번. 그사이 몇 번이 지났어도 한 번(가득으로)
  const key = kit.actAt ?? null;
  const dayN = kit.live?.dayN ?? 0;
  const after = new Map([...before].map(([id, s]): [string, Sheet] => { const t = tidy(s, kit.now, dayN); return [id, key ? refillActs(t, key) : t]; }));
  if (at) placeTime(w, after, at, places);
  // 생존 게이지 · 펫(W7-④) — 버프를 달고, 밀린 만큼(실제 시간 · 넘어간 일차) 셈한 뒤 버프를 다시(성장 · 떠남이 바뀌었을 수 있어서)
  const L = kit.live!;
  for (const p of pets) L.mates.set(p.char, p.together);
  Object.assign(L, { far: pets.filter((p) => !before.has(p.char) && p.ok && p.together && p.row.hp > 0).map((p) => ({ owner: p.char, pet: p.row })) });
  // 늘 붙어 있는 스킬(W7-⑤) — 셀 때만 더하는 줄. 값은 원래 점수와 지금 상태로만 셈해서 한 번이면 돼요
  Object.assign(kit, { skillFx: new Map([...after].flatMap(([id, s]): [string, FxRow[]][] => { const k = skillRows(kit.skills?.(id) ?? [], s, kit); return k.length ? [[id, k]] : []; })) });
  syncPets(kit, after);
  const live = new Set<string>();
  for (const [id, s] of after) {
    const t = liveFresh(s, kit);
    if (t === s) continue;
    after.set(id, t);
    live.add(id);
  }
  if (live.size) syncPets(kit, after);
  return { now: after, live };
}

/** 캐릭터마다 지금 있는 방의 시간대 · 장소와 장소 효과 "머무는 동안"을 kit에 달아요(W5-③-가 · D11-W5-3 3장 · 6장) */
function placeTime(w: WorldKit, sheets: ReadonlyMap<string, Sheet>, at: ReadonlyMap<string, Spot>, places: ReadonlyMap<string, PlaceDef>): void {
  Object.assign(w.kit, { where: new Map([...at].map(([id, r]) => [id, { tz: w.dayRules.tzOn ? tzFit(w.dayRules, r.tz) : null, place: r.place }])) });
  const stay = new Map<string, FxRow[]>();
  // 머무는 동안 — 값은 그 캐릭터로 셈해요(조건 · 비율에 그 캐릭터의 지금 있는 방이 들어가서 where를 단 뒤에)
  for (const [id, { place }] of at) {
    const s = sheets.get(id);
    if (!place || !s) continue;
    // 시설 효과(W7-② — 그 베이스캠프에 지금 있는 캐릭터에게만 · D11-W7-2 2장 ①)도 같은 길로
    const rows = [...stayRows(places.get(place), s, w.kit), ...facRows(w.kit, place, s)];
    if (rows.length) stay.set(id, rows);
  }
  Object.assign(w.kit, { stay });
}

/**
 * 판을 실을 때의 시간 몫(W5-③-가) — 그 방이 "지금 있는 방"인 캐릭터의 장소 효과 "실제 N시간마다"를 셈해요(바뀐 한 벌은 sheets에).
 * 시간대 · 머무는 동안 효과는 캐릭터를 실을 때 이미 달려 있어요(freshen). 밀린 효과의 줄(한 줄)을 돌려줘요 —
 * 부르는 쪽이 판의 out에 넣어요(적지 않는 문이면 다음에 다시 셈해요 · 셈한 때도 안 적혀서 두 번 걸리지 않아요)
 */
export function timeOn(w: Pick<WorldKit, "kit">, sheets: Map<string, Sheet>, x: { place: PlaceDef | null; here: Iterable<string>; paused: boolean }): string {
  if (!x.place) return "";
  const lines: string[] = [];
  for (const id of x.here) {
    const s = sheets.get(id);
    if (!s) continue;
    const got = hourOn(x.place, s, w.kit, x.paused);
    if (got.s !== s) sheets.set(id, got.s);
    if (got.text) lines.push(got.text);
  }
  return lines.length ? TT.fxLine(x.place.name, lines.join(" · ")) : "";
}
