import "server-only";
import { newId } from "@/lib/server/ids";
import type { Tx } from "@/lib/server/db";
import type { EditAt } from "../keys";
import { RECENT_EDITS } from "../limits";

/**
 * 최근 고친 것(W9-① · D6b 13장) — GM 화면에서 저장할 때마다 한 줄: 누가 · 언제 · 어느 화면의 무엇(이름만 · **값은 안 적어요**).
 * 세계마다 최근 RECENT_EDITS개만 남겨요. 저장과 같은 거래 안에서 불러서, 저장이 안 되면 이 줄도 없어요. 보는 화면은 GM 도구(W9-⑤).
 */
export async function noteEdit(tx: Tx, world: string, member: string, at: EditAt, what: readonly string[], now: Date): Promise<void> {
  await tx`insert into app.w_recent_edits (id, world_id, member_id, k, what, at) values (${newId()}, ${world}, ${member}, ${at}, ${tx.json([...what])}, ${now}::timestamptz)`;
  await tx`
    delete from app.w_recent_edits where world_id = ${world}
       and id not in (select id from app.w_recent_edits where world_id = ${world} order by at desc, id desc limit ${RECENT_EDITS})`;
}
