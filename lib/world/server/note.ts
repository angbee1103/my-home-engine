import "server-only";
import type { WorldPairWhat } from "@/lib/config/keys";
import type { Viewer } from "@/lib/auth/types";
import type { Db, Tx } from "@/lib/server/db";
import type { DoorCtx } from "@/lib/server/door";
import { addNotes } from "@/lib/server/notify/make";
import { settle } from "@/lib/server/notify/recount";
import { queuePush } from "@/lib/server/push/send";
import type { Raw, WorldLine } from "./common";

/** 세계 알림 — 초대받음 · 참여 신청의 결과 · (GM 쪽) 승인을 기다리는 캐릭터(D11 13-7 `w_invite` `w_join` `w_char_wait` · 모두 끌 수 없는 종류). 나머지 여덟 가지는 W2-③이 더해요 */
export async function noteInvite(ctx: DoorCtx, to: readonly string[], worldId: string): Promise<void> {
  const done = await addNotes(ctx.tx, to, { kind: "w_invite", ref_kind: "world", ref_id: worldId, group_key: `w_invite:${worldId}`, actor_id: ctx.viewer.id }, ctx.now);
  if (done.length) queuePush(ctx, done);
}

/** 캐릭터가 승인을 기다려요 → 그 세계의 GM · 공동 GM(여럿이면 한 줄로 모음 · 누구인지는 안 적어요 — 열어 보면 GM 탭에) */
export async function noteApplied(ctx: DoorCtx, w: WorldLine): Promise<void> {
  const to = [w.gm_id, ...w.cogms].filter((x): x is string => x !== null && x !== ctx.viewer.id);
  const done = await addNotes(ctx.tx, to, { kind: "w_char_wait", ref_kind: "world", ref_id: w.id, group_key: waitKey(w.id), actor_id: null }, ctx.now);
  if (!done.length) return;
  await recountWaiting(ctx.tx, w.id, ctx.now, done);
  queuePush(ctx, done);
}

const waitKey = (worldId: string) => `w_char_wait:${worldId}`;

/**
 * "승인을 기다리는 캐릭터 N명"을 실제 자료에서 다시 세기(코어의 lib/server/notify/recount.ts와 같은 규칙 · 고침 2026-12-17) —
 * 지금 기다리는 캐릭터 가운데 내가 이 알림을 마지막으로 읽은 뒤에 신청한 것(온 만큼 더하되 이 수를 넘지 않게). 0이면 읽음.
 * 승인 · 거절 · 신청 취소 · 나가기 뒤에 불러요. fresh = 방금 새 신청이 온 사람들(그 줄만 · 0으로 안 내려가요).
 */
export async function recountWaiting(tx: Tx, worldId: string, now: Date, fresh?: readonly string[]): Promise<void> {
  const open = (await tx`
    select id, count from app.notifications
     where group_key = ${waitKey(worldId)} and read_at is null ${fresh ? tx`and to_id = any(${[...fresh]})` : tx``} order by id for update`) as unknown as Raw[];
  if (!open.length) return;
  const rows = (await tx`
    select n.id, (select count(*)::int from app.w_characters c
                   where c.world_id = ${worldId} and c.state = 'wait' and c.asked_at > coalesce(
                     (select max(r.read_at) from app.notifications r where r.to_id = n.to_id and r.group_key = n.group_key and r.read_at is not null), '-infinity'::timestamptz)) as c
      from app.notifications n where n.id = any(${open.map((n) => n.id as string)})`) as unknown as Raw[];
  const was = new Map(open.map((n) => [n.id as string, Number(n.count)]));
  const read: string[] = [];
  for (const r of rows) {
    const id = r.id as string;
    const c = Math.max(fresh ? 1 : 0, Math.min(was.get(id)!, Number(r.c)));
    if (c === 0) read.push(id);
    else if (c !== was.get(id)) await tx`update app.notifications set count = ${c} where id = ${id}`;
  }
  if (read.length) await settle(tx, read, now);
}

/** 참여 신청의 결과 → 신청한 사람(거절 이유는 안 실어요 — 열어 보면 캐릭터에) */
export async function noteAnswered(ctx: DoorCtx, w: WorldLine, to: string, charId: string, ok: boolean): Promise<void> {
  if (to === ctx.viewer.id) return;
  const what = ok ? "approved" : "rejected";
  const done = await addNotes(ctx.tx, [to], { kind: "w_join", ref_kind: "world", ref_id: w.id, group_key: `w_join:${charId}:${what}`, actor_id: null, what }, ctx.now);
  if (done.length) queuePush(ctx, done);
}

/** GM이 스킬 효과를 붙이거나 고침 → 그 캐릭터의 주인(W7-⑤ · 끌 수 없는 종류 `w_skill`). 글에 캐릭터 · 스킬 이름은 안 적어요 */
export async function noteSkill(ctx: DoorCtx, w: Pick<WorldLine, "id">, to: string, charId: string): Promise<void> {
  if (to === ctx.viewer.id) return;
  const done = await addNotes(ctx.tx, [to], { kind: "w_skill", ref_kind: "world", ref_id: w.id, group_key: `w_skill:${charId}`, actor_id: null }, ctx.now);
  if (done.length) queuePush(ctx, done);
}

/** 페어(W8-③-가 · 끌 수 없는 종류 `w_pair`) — 신청 옴 · 맺어짐 · 풀림. 누구의 신청인지는 안 적어요(열어 보면 상태 칸에) */
export async function notePair(ctx: DoorCtx, world: string, to: string, what: WorldPairWhat, a: string, b: string): Promise<void> {
  if (to === ctx.viewer.id) return;
  const done = await addNotes(ctx.tx, [to], { kind: "w_pair", ref_kind: "world", ref_id: world, group_key: `w_pair:${what}:${a}:${b}`, actor_id: null, what }, ctx.now);
  if (done.length) queuePush(ctx, done);
}
/** 답했거나 취소한 신청의 알림은 읽음으로 */
export async function clearPairNotes(tx: Tx, a: string, b: string, now: Date): Promise<void> {
  const open = (await tx`select id from app.notifications where group_key = ${`w_pair:asked:${a}:${b}`} and read_at is null order by id for update`) as unknown as Raw[];
  if (open.length) await settle(tx, open.map((n) => n.id as string), now);
}

/**
 * 세계 알림이 가리키는 세계의 이름 · 갈 곳(알림 줄 번호 → 세계) — **지금도** 그 알림을 받을 자리일 때만:
 * 초대 = 초대받았거나 참여 중 / 신청 결과 = 이어져 있거나 내 캐릭터가 있음 / 승인 기다림 = 그 세계의 GM 쪽.
 * 준비 중 · 지운 세계 · 세계형을 끔도 없음. 알림 창은 그 사람으로 내려가서, 기기 알림은 서버 그대로 읽어서 두 쪽 다 맞게 조건을 다 적어요.
 */
export async function worldsOfNotes(tx: Tx | Db, v: Viewer, notes: readonly { id: string; kind: string; ref_id: string | null }[]): Promise<Map<string, { name: string; board: string }>> {
  const ids = [...new Set(notes.flatMap((n) => (n.ref_id ? [n.ref_id] : [])))];
  if (!ids.length || v.id === null) return new Map();
  const rows = (await (tx as Tx)`
    select w.id, w.name, w.board_id, w.gm_id = ${v.id} as gm, p.co_gm, p.part,
           exists (select 1 from app.w_characters c where c.world_id = w.id and c.owner_id = ${v.id}) as mine
      from app.w_worlds w
      left join app.w_world_people p on p.world_id = w.id and p.member_id = ${v.id}
      left join app.boards b on b.id = w.board_id
     where w.id = any(${ids}) and w.deleted_at is null and w.status <> 'prep' and b.deleted_at is null
       and exists (select 1 from app.w_home where use_world)`) as unknown as Raw[];
  const at = new Map(rows.map((r) => [r.id as string, r]));
  const out = new Map<string, { name: string; board: string }>();
  for (const n of notes) {
    const r = n.ref_id ? at.get(n.ref_id) : undefined;
    if (!r) continue;
    const tied = r.part === "invited" || r.part === "in";
    const gm = r.gm === true || r.co_gm === true;
    // 투표(GM이 정할 동점) · 스토리 진행(세계 전체)은 참여 중이거나 GM 쪽(W4-③)
    if (n.kind === "w_char_wait" ? gm : n.kind === "w_join" || n.kind === "w_skill" || n.kind === "w_pair" ? tied || gm || r.mine === true : n.kind === "w_vote" || n.kind === "w_story" ? tied || gm : tied) out.set(n.id, { name: r.name as string, board: r.board_id as string });
  }
  return out;
}
