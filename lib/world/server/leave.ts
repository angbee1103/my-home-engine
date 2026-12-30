import "server-only";
import type { DoorCtx } from "@/lib/server/door";
import { dropCharsOf } from "./chars";
import type { Raw } from "./common";
import { dropLinksOf, setCoGm } from "./common";
import { cut } from "./live";
import { turnClock } from "./lively";
import { writeAudit } from "@/lib/server/audit";

/**
 * 홈에서 사람이 빠질 때 세계 쪽에서 하는 일(D6a 10-7 · X1-21) — 탈퇴 · 내보내기 문이 멤버 줄을 지우기 **전에** 같은 거래에서 불러요.
 * 세계 전용 멤버로 내려갈 때는 demoteInWorlds — 같은 일 + 공동 GM 자리 · 받은 요청에서 빠짐(참여하던 세계는 그대로 — D6a 10-7).
 *
 * - 그 사람이 GM인 세계: **스스로 탈퇴**면 가장 먼저 공동 GM이 된 사람이 이어받아요. **남이 내보냈으면** 저절로 넘기지 않고 비워 둬요(주인이 정함).
 *   이어받을 사람이 없으면 진행 중이던 세계는 "쉬는 중"으로. **준비 중은 준비 중 그대로**예요(쉬는 중으로 바꾸면 만들던 세계가 모두에게 보이니까요).
 * - 공동 GM 자리 · 참여 줄 · 그 사람에게 간 GM 넘기기 요청은 멤버 줄이 지워질 때 DB가 같이 정리해요(0019의 잠금 줄).
 * - 그 사람이 만든 세계 초대 링크는 같이 없어져요(Y31). GM이 없어진 세계는 홈의 관리 기록에 한 줄(주인이 새 GM을 정하게 — X1-21).
 * - 캐릭터: 승인된 것은 이름만 남은 "나간 캐릭터"로 · 기다리던 것과 만들던 것은 지워요(dropCharsOf — D6a 10-7 · O14-char).
 * - 잠그는 차례 = 세계(내가 GM이거나 내 캐릭터 · 내가 만든 방이 있는 곳 · 번호 순) → 내 멤버 줄 → 캐릭터. 캐릭터를 만드는 문도 세계 → 멤버 줄(나눠 쥐기)이라,
 *   나가는 순간에 만들던 캐릭터가 주인 없이 남지 않아요.
 * 휴지통에 있는 세계도 같이 봐요(되살렸을 때 없는 사람이 GM이면 안 되니까).
 */
export type LeaveCtx = DoorCtx;

export async function leaveWorlds(ctx: LeaveCtx, memberId: string, how: "self" | "removed"): Promise<void> {
  await lockMyWorlds(ctx, memberId);
  await ctx.tx`select 1 from app.members where id = ${memberId} for update`;
  await gmSeatsOff(ctx, memberId, how);
  // 공동 GM이던 세계 — 자리는 멤버 줄과 같이 없어지고, 채널은 여기서 바꿔요
  for (const r of (await ctx.tx`select world_id from app.w_world_people where member_id = ${memberId} and co_gm order by world_id`) as unknown as Raw[]) await cut(ctx.tx, { world: r.world_id as string });
  await dropCharsOf(ctx, memberId, ctx.now);
}

async function lockMyWorlds({ tx }: LeaveCtx, memberId: string): Promise<void> {
  await tx`
    select id from app.w_worlds where gm_id = ${memberId} or id in (select world_id from app.w_characters where owner_id = ${memberId}) or id in (select world_id from app.w_rooms where made_by = ${memberId}) order by id for update`;
}

async function gmSeatsOff({ tx, now: at }: LeaveCtx, memberId: string, how: "self" | "removed"): Promise<void> {
  const mine = (await tx`select id, name, deleted_at from app.w_worlds where gm_id = ${memberId} order by id for update`) as unknown as Raw[];
  for (const r of mine) {
    const id = r.id as string;
    const [next] =
      how === "self"
        ? ((await tx`
            select p.member_id from app.w_world_people p join app.members m on m.id = p.member_id
            where p.world_id = ${id} and p.co_gm and p.member_id <> ${memberId} and m.role in ('owner', 'co', 'member')
            order by p.co_at, p.member_id limit 1`) as unknown as Raw[])
        : [];
    if (next) {
      await tx`update app.w_worlds set gm_id = ${next.member_id as string}, updated_at = ${at}::timestamptz where id = ${id}`;
      await setCoGm(tx, id, next.member_id as string, false, at);
    } else {
      if ((await tx`select 1 from app.w_worlds where id = ${id} and status = 'live'`).length) await turnClock(tx, id, "rest", at);
      await tx`update app.w_worlds set gm_id = null, status = case status when 'live' then 'rest' else status end, updated_at = ${at}::timestamptz where id = ${id}`;
      if (!r.deleted_at) await writeAudit(tx, at, null, "world.nogm", { kind: "world", label: r.name as string });
    }
    await tx`delete from app.w_import_undo where world_id = ${id} and member_id = ${memberId}`; // 옛 값이 든 되돌리기 묶음(W9-②-다)
    await tx`update app.w_world_private set gm_offer_to = null, gm_offer_at = null where world_id = ${id}`;
    await cut(tx, { world: id });
  }
  await dropLinksOf(tx, memberId);
}

/**
 * 멤버 · 공동 작성자가 세계 전용 멤버로 내려감 — GM 쪽의 자리에서 모두 빠져요(GM 자리는 저절로 안 넘어감 — X1-21). 참여 · 초대 · 캐릭터는 그대로.
 * 승인을 기다리거나 거절된 캐릭터만 있던 세계는 "초대받음"으로 이어 줘요 — 세계 전용 멤버는 이어진 세계만 볼 수 있어서, 안 그러면 자기 신청을 볼 수도 취소할 수도 없어요.
 */
export async function demoteInWorlds(ctx: LeaveCtx, memberId: string): Promise<void> {
  const { tx, now: at } = ctx;
  await lockMyWorlds(ctx, memberId);
  await gmSeatsOff(ctx, memberId, "removed");
  await tx`
    insert into app.w_world_people (world_id, member_id, part, created_at)
    select distinct world_id, owner_id, 'invited', ${at}::timestamptz from app.w_characters where owner_id = ${memberId} and state <> 'ok'
    on conflict (world_id, member_id) do update set part = case app.w_world_people.part when 'none' then 'invited' else app.w_world_people.part end`;
  const seats = (await tx`select world_id from app.w_world_people where member_id = ${memberId} and co_gm order by world_id`) as unknown as Raw[];
  for (const r of seats) await setCoGm(tx, r.world_id as string, memberId, false, at);
  await tx`update app.w_world_private set gm_offer_to = null, gm_offer_at = null where gm_offer_to = ${memberId}`;
}
