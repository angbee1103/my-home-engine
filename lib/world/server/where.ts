import "server-only";
import type { Tx } from "@/lib/server/db";
import type { Raw } from "./common";
import type { PlaceSet } from "./places";

/**
 * 캐릭터가 지금 있는 곳(W5-① · D11 6장 · D11-W5-1 6장 5번).
 * 지금 있는 방 = 마지막으로 행동한 방(w_char_state.at_room — 진입 누름 · 이동 · 방 들어가기). 비었거나 그 방에서 빠졌거나 완료한 방이면
 * 그 캐릭터가 **가장 나중에 들어간 열린 방**. 열린 방이 하나도 없으면 방 없이 **처음 장소**(세계 설정 › 지도 · 비었으면 첫 장소).
 * place = 그 방의 장소 — 장소 없는 방(W5 전에 만든 방)에 있으면 처음 장소에 있는 셈(새 방 · 방 들어가기에서 · D11-W5-1 6장 4번)
 */
export type Where = { room: string | null; place: string | null };
export async function whereIs(tx: Tx, world: string, chars: readonly string[], set: PlaceSet): Promise<Map<string, Where>> {
  const out = new Map<string, Where>();
  if (!chars.length) return out;
  const rows = (await tx`
    select rc.character_id, r.id as room_id, r.place_id, rc.added_at, (s.at_room = r.id) as at
      from app.w_room_chars rc join app.w_rooms r on r.id = rc.room_id
      left join app.w_char_state s on s.character_id = rc.character_id
     where rc.character_id = any(${[...chars]}) and r.world_id = ${world} and r.done_at is null
     order by rc.character_id, (s.at_room = r.id) desc nulls last, rc.added_at desc, r.id`) as unknown as Raw[];
  const start = set.by.has(set.map.start) ? set.map.start : (set.list[0]?.id ?? null);
  for (const r of rows) {
    const c = r.character_id as string;
    if (!out.has(c)) out.set(c, { room: r.room_id as string, place: (r.place_id as string | null) ?? start });
  }
  for (const c of chars) if (!out.has(c)) out.set(c, { room: null, place: start });
  return out;
}
