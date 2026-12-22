import "server-only";
import type { Tx } from "@/lib/server/db";
import type { Raw } from "./common";

/**
 * 같이 하는 퀘스트(D11-W6-2 11장 · 0037) — 이 캐릭터들과 퀘스트를 같이 하는, **이 목록에 없는** 살아 있는 캐릭터와 지금 있는 방.
 * 흩어져 있어도 완수 조건 · 물건을 합쳐 세고 같이 끝나서, 판을 실을 때 · 잠글 때 이 사람들도 같이 봐요.
 * 지금 있는 방 = 마지막으로 행동한 방(그 방에 아직 들어 있고 열려 있을 때) · 아니면 가장 나중에 들어간 열린 방(where.ts와 같은 규칙) · 없으면 null
 */
export type Mate = { id: string; room: string | null };
export async function matesOf(tx: Tx, world: string, chars: readonly string[]): Promise<Mate[]> {
  if (!chars.length) return [];
  const rows = (await tx`
    select distinct on (o.character_id) o.character_id as id, r.id as room
      from app.w_quests m
      join app.w_quests o on o.world_id = m.world_id and o.team = m.team and o.quest_id = m.quest_id and o.st = 'got'
      join app.w_characters c on c.id = o.character_id and c.state = 'ok' and c.owner_id is not null and c.body <> 'dead'
      left join app.w_char_state s on s.character_id = o.character_id
      left join app.w_room_chars rc on rc.character_id = o.character_id
      left join app.w_rooms r on r.id = rc.room_id and r.done_at is null and r.deleted_at is null
     where m.world_id = ${world} and m.character_id = any(${[...chars]}::text[]) and m.st = 'got' and m.team <> '' and o.character_id <> all(${[...chars]}::text[])
     order by o.character_id, (r.id is not null) desc, (s.at_room = r.id) desc nulls last, rc.added_at desc, r.id`) as unknown as Raw[];
  return rows.map((r) => ({ id: r.id as string, room: (r.room as string | null) ?? null }));
}
