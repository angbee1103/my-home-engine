import "server-only";
import type { Tx } from "@/lib/server/db";
import { mapFieldsOf } from "../engine/places";
import type { ListKind } from "../keys";
import { LIST_VIEW } from "../limits";
import { placeOpenOf, type MapSet, type PlaceBase, type PlaceUse, type PlaceUses } from "../placeEdit/form";
import type { Raw } from "./common";
import { loadListBase } from "./lists";
import { entryMoves, placeSet } from "./places";

/** 장소 · 지도 편집의 DB 쪽(W9-③) — 화면의 바탕 · 쓰는 곳. 읽을 수 있는 사람은 문이 봐요(GM · 공동 GM만) */

/** 효과 "장소 열기"가 가리키는 장소 — 목록 · 진입 · 장소의 내용 어디에 있든 */
async function openedPlaces(tx: Tx, world: string): Promise<string[]> {
  const rows = (await tx`
    with d as (select data from app.w_list_items where world_id = ${world} union all select data from app.w_entries where world_id = ${world} union all select data from app.w_places where world_id = ${world})
    select distinct x.v #>> '{}' as id from d, jsonb_path_query(d.data, '$.** ? (@.k == "place_open").pick') x (v)`) as unknown as Raw[];
  return rows.map((r) => r.id as string).filter(Boolean);
}
export async function loadPlaceBase(tx: Tx, world: string, rules: unknown): Promise<PlaceBase> {
  const [set, base, ways, opened] = await Promise.all([placeSet(tx, world, true), loadListBase(tx, world, rules), entryMoves(tx, world), openedPlaces(tx, world)]);
  return { base, places: set.list.map((p) => placeOpenOf(p, set.links)), ways, opened, map: mapFieldsOf(rules) as MapSet };
}

/** 이 장소를 쓰는 곳 가운데 장소 표 밖의 것 — 목록 · 진입 · 세계 설정(처음 장소는 빼고) · 대화방 · 지어 둔 시설 · 도는 흐름. 장소끼리의 것은 placeEdit/form.ts `placeUsesIn` */
export async function placeUsesOut(tx: Tx, world: string, id: string): Promise<PlaceUses> {
  const q = `"${id}"`;
  const [refs, cnt] = (await Promise.all([
    tx`
      select 'list' as at, l.kind, l.id, l.name from app.w_list_items l where l.world_id = ${world} and position(${q} in l.data::text) > 0
      union all select 'entry', null, e.id, e.name from app.w_entries e where e.world_id = ${world} and e.place_id = ${id}
      union all select 'move', null, e.id, e.name from app.w_entries e where e.world_id = ${world} and e.place_id is distinct from ${id} and position(${q} in e.data::text) > 0
      union all select 'set', null, '', '' from app.w_world_private w where w.world_id = ${world} and position(${q} in (w.rules - 'map')::text) > 0
      order by 1, 4, 3`,
    tx`
      select (select count(*)::int from app.w_rooms where world_id = ${world} and place_id = ${id}) as rooms,
             (select count(*)::int from app.w_facility_levels where place_id = ${id}) + (select count(*)::int from app.w_asks where place_id = ${id}) as built,
             (select count(*)::int from app.w_runs where world_id = ${world} and position(${q} in data::text) > 0) + (select count(*)::int from app.w_timers where world_id = ${world} and position(${q} in data::text) > 0) as run`,
  ])) as unknown as [Raw[], Raw[]];
  return {
    refs: refs.slice(0, LIST_VIEW.uses).map((r): PlaceUse => ({ at: r.at as PlaceUse["at"], ...(r.kind ? { kind: r.kind as ListKind } : {}), id: r.id as string, n: r.name as string })),
    rooms: Number(cnt[0]!.rooms), built: Number(cnt[0]!.built), run: Number(cnt[0]!.run),
  };
}
export const usedOut = (u: PlaceUses): boolean => u.refs.length + u.rooms + u.built + u.run > 0;
