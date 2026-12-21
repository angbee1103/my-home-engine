import "server-only";
import { randomBytes } from "node:crypto";
import type { Tx } from "@/lib/server/db";
import { invalid } from "@/lib/server/door";
import { WORLD_INVITE } from "../limits";
import type { Raw } from "./common";
import { lockInOrder } from "./once";

/**
 * 세계 초대 링크의 안쪽(D6a 4-4 · 12장) — 세계 문(doors/invite.ts)과 코어의 가입 문(join_apply · join_decide · join_cancel · join_pending_list)이 같이 써요.
 * 코어는 이 파일의 함수만 불러요("세계 쪽에 물어보는 자리" — 세계형을 떼어 낼 때 그 줄들만 빼면 돼요).
 *
 * - 쓸 수 있는 링크 = 세계형을 쓰는 홈 · 진행 중이거나 쉬는 중인 세계 · 안 끝남 · 횟수가 남음. 아니면 **늘 같은 답**(BAD_LINK — 까닭을 말하지 않아요 · D7 M14).
 * - 횟수는 "남아 있을 때만" 한 번에 줄여요(남은 1에 둘이 와도 한 사람만 — R2). 세계 줄을 먼저 잠가서 같은 사람이 두 기기에서 와도 한 번(R23).
 */
export const BAD_LINK = invalid("link");

const TOKEN = /^[A-Za-z0-9_-]{32}$/;
export const newToken = (): string => randomBytes(WORLD_INVITE.tokenBytes).toString("base64url");

export type Link = { id: string; world_id: string; board_id: string; made_by: string | null; name: string };
const toLink = (r: Raw): Link => ({ id: r.id as string, world_id: r.world_id as string, board_id: r.board_id as string, made_by: (r.made_by as string | null) ?? null, name: r.name as string });

/** 그 값의 링크 — alive면 쓸 수 있는 것만, 아니면 끝났거나 다 쓴 것도(이미 이어진 사람을 그 세계로 보내 줄 때만 써요) */
export async function findLink(tx: Tx, token: unknown, now: Date, alive = true): Promise<Link | null> {
  if (typeof token !== "string" || !TOKEN.test(token)) return null;
  const [r] = (await tx`
    select i.id, i.world_id, i.made_by, w.name, w.board_id
      from app.w_invites i join app.w_worlds w on w.id = i.world_id join app.boards b on b.id = w.board_id
     where i.token = ${token} and w.deleted_at is null and b.deleted_at is null and w.status <> 'prep'
       and exists (select 1 from app.w_home where use_world)
       ${alive ? tx`and w.status <> 'done' and (i.expires_at is null or i.expires_at > ${now}::timestamptz) and (i.uses_left is null or i.uses_left > 0)` : tx``}`) as unknown as Raw[];
  return r ? toLink(r) : null;
}

/** 링크를 한 번 써요 — 세계 줄을 잠근 뒤 다시 보고 횟수를 줄여요. 못 쓰면 null(아무것도 안 바뀜) */
export async function takeLink(tx: Tx, token: unknown, now: Date): Promise<Link | null> {
  const seen = await findLink(tx, token, now);
  if (!seen) return null;
  await lockInOrder(tx, { world: seen.world_id });
  const link = await findLink(tx, token, now);
  if (!link) return null;
  const used = await tx`
    update app.w_invites set uses_left = case when uses_left is null then null else uses_left - 1 end
     where id = ${link.id} and (uses_left is null or uses_left > 0) returning id`;
  return used.length ? link : null;
}

/** 링크로 온 신청을 적어 둬요(승인 대기인 사람 — 사람 × 세계에 하나) */
export async function addClaim(tx: Tx, memberId: string, link: Link, now: Date): Promise<void> {
  await tx`
    insert into app.w_invite_claims (member_id, world_id, invite_id, made_by, at)
    values (${memberId}, ${link.world_id}, ${link.id}, ${link.made_by}, ${now}::timestamptz) on conflict (member_id, world_id) do nothing`;
}

/** 그 사람의 신청이 걸린 세계들을 먼저 잠가요(세계 → 사람의 차례 — 승인 · 거절 · 취소 문이 멤버 줄을 바꾸기 **전에** 불러요) */
export async function lockClaims(tx: Tx, memberId: unknown): Promise<void> {
  if (typeof memberId !== "string") return;
  const rows = (await tx`select world_id from app.w_invite_claims where member_id = ${memberId} order by world_id`) as unknown as Raw[];
  for (const r of rows) await lockInOrder(tx, { world: r.world_id as string });
}

/** 승인됨 — "링크로 온 신청"이 "초대받음"이 돼요(어느 역할로 받았든 — D6a 4-4) */
export async function acceptClaims(tx: Tx, memberId: string, now: Date): Promise<void> {
  await tx`
    insert into app.w_world_people (world_id, member_id, part, invited_by, invited_via, created_at)
    select world_id, member_id, 'invited', made_by, 'link', ${now}::timestamptz from app.w_invite_claims where member_id = ${memberId}
    on conflict (world_id, member_id) do nothing`;
  await tx`delete from app.w_invite_claims where member_id = ${memberId}`;
}

/** 거절 · 신청 취소 — 쓴 횟수를 그 링크에 돌려줘요(링크가 남아 있고 횟수를 세는 것이면) */
export async function releaseClaims(tx: Tx, memberId: string): Promise<void> {
  await tx`
    update app.w_invites set uses_left = uses_left + 1
     where uses_left is not null and id in (select invite_id from app.w_invite_claims where member_id = ${memberId})`;
  await tx`delete from app.w_invite_claims where member_id = ${memberId}`;
}

/** 가입 승인 카드의 한 줄(승인하는 사람으로 내려가서 — 함수가 한 번 더 봐요). 세계형을 끈 동안에는 이름 없이 "링크로 왔다"만 */
export type ClaimNote = { world: string | null; by: string | null };
export async function claimNotes(tx: Tx): Promise<Map<string, ClaimNote[]>> {
  const out = new Map<string, ClaimNote[]>();
  for (const r of (await tx`select member_id, world, maker from app.w_claim_notes()`) as unknown as Raw[]) {
    const id = r.member_id as string;
    out.set(id, [...(out.get(id) ?? []), { world: (r.world as string | null) ?? null, by: (r.maker as string | null) ?? null }]);
  }
  return out;
}

/** 세계형을 쓰는 홈인가 — 코어가 세계 전용 멤버를 줄 수 있는지 볼 때(D2 8장 11번) */
export async function worldIsOn(tx: Tx): Promise<boolean> {
  return (await tx`select 1 from app.w_home where use_world`).length > 0;
}
