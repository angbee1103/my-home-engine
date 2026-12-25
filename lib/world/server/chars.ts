import "server-only";
import type { Tx } from "@/lib/server/db";
import type { DoorCtx } from "@/lib/server/door";
import { freshStart, type Raw } from "./common";
import { dropCharPics, dropDraftPics } from "./charPics";
import { recountWaiting } from "./note";
import { leaveRooms } from "./rooms";
import { dropStates } from "./sheet";

/** 캐릭터 쪽의 안쪽 일(W1-③ · D6a 5장 · 10-7) — 세계 문과 "사람이 빠질 때"(leave.ts)가 같이 써요. 부르기 전에 세계 줄을 잠가 둬요 */

/** 참여 중으로 — 승인된 첫 캐릭터가 생긴 순간(자리를 세는 것은 부르는 쪽이 먼저) */
export async function seatIn(tx: Tx, worldId: string, memberId: string, at: Date): Promise<void> {
  await tx`
    insert into app.w_world_people (world_id, member_id, part, joined_at, created_at) values (${worldId}, ${memberId}, 'in', ${at}::timestamptz, ${at}::timestamptz)
    on conflict (world_id, member_id) do update set part = 'in', joined_at = coalesce(app.w_world_people.joined_at, excluded.joined_at)`;
}

/** 이 세계에 주인이 있는 캐릭터가 한 명이라도 있나(규칙이 잠기는 기준 — Y34) · 한 사람이 가장 많이 가진 수(사망한 캐릭터는 세계 설정에 따라 — W8-①-나) */
export async function charStats(tx: Tx, worldId: string): Promise<{ any: boolean; most: number }> {
  const [r] = (await tx`
    select coalesce(max(n), 0)::int as most, coalesce(max(a), 0)::int as every from (select count(*) filter (where ${!(await freshStart(tx, worldId))} or body <> 'dead') as n, count(*) as a from app.w_characters where world_id = ${worldId} and owner_id is not null group by owner_id) x`) as unknown as Raw[];
  return { any: Number(r?.every ?? 0) > 0, most: Number(r?.most ?? 0) };
}

/**
 * 그 사람의 캐릭터를 정리해요(세계에서 나가기 = 그 세계만 · 홈에서 나가기 = 모든 세계 — D6a 10-7).
 * - 승인된 캐릭터: 주인 칸이 비고 **이름만** 남아요("나간 캐릭터" — 쓴 대화의 이름). 프로필 · 스탯 · 특성 · 스킬 · 사진은 지워요(Y36)
 * - 상태 · 가방 · 장비 · 화폐 · 걸린 효과도 지워요(W3-①)
 * - 들어 있던 대화방에서는 빠지고, 만든 방은 GM 쪽이 맡아요(leaveRooms)
 * - 기다리던 · 거절된 캐릭터와 만들던 캐릭터: 줄째 지워요
 */
export async function dropCharsOf(ctx: DoorCtx, memberId: string, at: Date, world?: string): Promise<void> {
  const { tx } = ctx;
  const here = world === undefined ? tx`` : tx`and world_id = ${world}`;
  const rows = (await tx`select id, state, world_id from app.w_characters where owner_id = ${memberId} ${here} order by id for update`) as unknown as Raw[];
  const ids = rows.map((r) => r.id as string);
  const ok = rows.filter((r) => r.state === "ok").map((r) => r.id as string);
  await dropCharPics(ctx, ids);
  await leaveRooms(ctx, memberId, ok, at, world);
  await dropStates(tx, ids, at);
  if (ok.length)
    await tx`
      update app.w_characters set owner_id = null, pic = null, profile = '{}'::jsonb, stats = '{}'::jsonb, traits = '{}'::jsonb, skill_req = null, updated_at = ${at}::timestamptz
       where id = any(${ok})`;
  // 스킬(W7-⑤ — 목록의 내 스킬 줄)도 같이
  if (ok.length) await tx`delete from app.w_list_items where kind = 'skill' and owner_char = any(${ok})`;
  await tx`delete from app.w_characters where owner_id = ${memberId} and state <> 'ok' ${here}`;
  // 지운 신청은 그 세계 GM 쪽 알림의 수에서 빠져요
  for (const w of [...new Set(rows.filter((r) => r.state === "wait").map((r) => r.world_id as string))].sort()) await recountWaiting(tx, w, at);
  await tx`delete from app.w_char_drafts where member_id = ${memberId} ${here}`;
  await dropDraftPics(ctx, memberId, world);
}
