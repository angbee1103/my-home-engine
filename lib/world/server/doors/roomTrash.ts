import "server-only";
import { NOT_FOUND, defineDoor, type DoorCtx } from "@/lib/server/door";
import type { Tx } from "@/lib/server/db";
import { isIdLike, newId } from "@/lib/server/ids";
import { memberish } from "@/lib/auth/can";
import { TRASH_DAYS } from "@/lib/config/limits";
import { removeFiles, type AfterCommit } from "@/lib/server/files/refs";
import type { Store } from "@/lib/server/storage";
import { gmSide, worldCan } from "../../can";
import { PT } from "../../textPlay";
import type { RoomTrashItem } from "../../types";
import { done, isFail, onceDoor, peekWorld, refuse, stop, type Raw } from "../common";
import { arriveBy, ringDue } from "../letters";
import { cut } from "../live";
import { sysLine } from "../lines";
import { dropAllRoomNotes } from "../roomNotes";
import { lockRoom } from "../rooms";
import { voidWaits } from "../asks";
import { lockInOrder } from "../once";

/**
 * 대화방 지우기 · 지운 방 목록 · 되살리기(W5-① 확인 뒤 · D11-W5-1 11장 · 확정 2026-12-19).
 * - 누가: GM 쪽 + 그 방을 만든 참여자(GM이 만든 방은 GM 쪽만 — 방 관리와 같은 권한 room.manage).
 * - 진행 중인 흐름 · 도는 제한시간이 있으면 막고 까닭(room_running) — 다른 방의 흐름 · 묶임이 꼬이지 않게.
 * - 지운 방 = 완료 + 지운 때(누구에게도 안 보임 · 0032의 읽는 규칙). 방에서 얻은 플래그 · 아이템 · 상태는 그대로예요(방의 대화만 사라져요).
 * - TRASH_DAYS 동안 휴지통(세계 안) — 되살리면 완료한 방으로 돌아와요(다시 열기는 방 관리에서). 그 뒤 하루 한 번 도는 일이 영구 삭제(purgeRoomTrash).
 */

/** 지운 방의 남은 날 */
const daysLeft = (at: Date, now: Date) => Math.max(0, TRASH_DAYS - Math.floor((now.getTime() - at.getTime()) / 86_400_000));

export const w_room_delete = defineDoor<{ room: unknown; key: unknown }, { done: true }>({
  name: "w_room_delete",
  mode: "write",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { room: args[0], key: args[1] } }),
  run: (ctx, input) =>
    onceDoor<{ done: true }>(ctx, "w_room_delete", input.key, async () => {
      const { tx, viewer: v, now } = ctx;
      const r = await lockRoom(ctx, input.room);
      if (isFail(r)) return r;
      const can = worldCan(v, "room.manage", { ...r.w.t, made: r.made, by_gm: r.by_gm });
      if (can.result !== "ok") return refuse(can);
      const [run] = (await tx`select 1 from app.w_runs where room_id = ${r.id}`) as unknown as Raw[];
      const [timer] = (await tx`select 1 from app.w_timers where room_id = ${r.id}`) as unknown as Raw[];
      if (run || timer) return stop("room_running");
      await voidWaits(tx, { room: r.id }, now); // 기다리던 교환 카드는 저절로 취소(완료와 같음)
      await tx`update app.w_char_state set at_room = null where at_room = ${r.id}`;
      await tx`update app.w_rooms set done_at = coalesce(done_at, ${now}::timestamptz), deleted_at = ${now}::timestamptz, deleted_by = ${v.id} where id = ${r.id}`;
      await dropAllRoomNotes(tx, r.id);
      if (await arriveBy(tx, { rooms: [r.id] }, now)) await ringDue(ctx, r.w.id); // 이 방의 다음 시간대를 기다리던 편지(W7-③)
      if (gmSide(r.w.t.seat) && memberish(v) && !r.made)
        await tx`insert into app.w_gm_log (id, world_id, at, actor_id, what, data) values (${newId()}, ${r.w.id}, ${now}::timestamptz, ${v.id}, 'room_delete', ${tx.json({ room: r.id, name: r.name } as never)})`;
      await cut(tx, { room: r.id }); // 열어 둔 화면의 출입증이 죽고 대화목록이 새로 받아요
      return done({ done: true as const });
    }),
});

/** 이 사람이 볼 수 있는 지운 방 — GM 쪽 = 그 세계 전부 · 참여자 = 내가 만들고 내가 지운 방(GM이 만든 방 빼고) */
async function trashOf(ctx: DoorCtx, world: string, gm: boolean): Promise<Raw[]> {
  const { tx, viewer: v } = ctx;
  return (await tx`
    select id, name, deleted_at, deleted_by, made_by, by_gm from app.w_rooms
     where world_id = ${world} and deleted_at is not null
       ${gm ? tx`` : tx`and made_by = ${v.id ?? ""} and deleted_by = ${v.id ?? ""} and not by_gm`}
     order by deleted_at desc, id`) as unknown as Raw[];
}

export const w_room_trash = defineDoor<{ world: unknown }, RoomTrashItem[]>({
  name: "w_room_trash",
  mode: "read",
  open: "signed_in",
  reads: "server",
  input: (args) => ({ ok: true, value: { world: args[0] } }),
  run: async (ctx, input) => {
    const { viewer: v, now } = ctx;
    const w = await peekWorld(ctx, input.world);
    if (isFail(w)) return w;
    const gm = gmSide(w.t.seat) && memberish(v);
    const rows = await trashOf(ctx, w.id, gm);
    return done(rows.map((r) => ({ id: r.id as string, name: r.name as string, at: new Date(r.deleted_at as string).toISOString(), left: daysLeft(new Date(r.deleted_at as string), now), mine: r.deleted_by === v.id })));
  },
});

export const w_room_restore = defineDoor<{ room: unknown; key: unknown }, { done: true }>({
  name: "w_room_restore",
  mode: "write",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { room: args[0], key: args[1] } }),
  run: (ctx, input) =>
    onceDoor<{ done: true }>(ctx, "w_room_restore", input.key, async () => {
      const { tx, viewer: v, now } = ctx;
      if (!isIdLike(input.room)) return NOT_FOUND;
      const [at] = (await tx`select world_id from app.w_rooms where id = ${input.room} and deleted_at is not null`) as unknown as Raw[];
      if (!at) return NOT_FOUND;
      const w = await peekWorld(ctx, at.world_id as string);
      if (isFail(w)) return w;
      await tx`select 1 from app.w_worlds where id = ${w.id} for share`;
      await lockInOrder(tx, { rooms: [input.room as string] });
      const gm = gmSide(w.t.seat) && memberish(v);
      const [r] = (await trashOf(ctx, w.id, gm)).filter((x) => x.id === input.room);
      if (!r) return NOT_FOUND; // 볼 수 없는 지운 방 = 없는 것처럼
      const can = worldCan(v, "room.manage", { ...w.t, made: v.id !== null && r.made_by === v.id, by_gm: r.by_gm === true });
      if (can.result !== "ok") return refuse(can);
      // 완료한 방으로 돌아와요(열린 방 수를 넘지 않게 — 다시 열기는 방 관리에서)
      await tx`update app.w_rooms set deleted_at = null, deleted_by = null where id = ${r.id as string}`;
      await sysLine(tx, r.id as string, now, PT.line.restored);
      if (gm && r.made_by !== v.id)
        await tx`insert into app.w_gm_log (id, world_id, at, actor_id, what, data) values (${newId()}, ${w.id}, ${now}::timestamptz, ${v.id}, 'room_restore', ${tx.json({ room: r.id, name: r.name } as never)})`;
      await cut(tx, { room: r.id as string });
      return done({ done: true as const });
    }),
});

/** 하루 한 번 도는 일(휴지통 정리)에서 — TRASH_DAYS가 지난 지운 방을 영구 삭제(메시지의 사진 · 영상은 저장소에서도) */
export async function purgeRoomTrash(ctx: { tx: Tx; store: () => Store; afterCommit: AfterCommit }, cutAt: Date, max: number): Promise<number> {
  const { tx } = ctx;
  const rooms = ((await tx`select id from app.w_rooms where deleted_at is not null and deleted_at < ${cutAt}::timestamptz order by deleted_at, id limit ${max}`) as unknown as Raw[]).map((r) => r.id as string);
  if (!rooms.length) return 0;
  const files = (await tx`
    delete from app.files where state = 'w_msg' and w_ref in (select id from app.w_messages where room_id = any(${rooms}))
    returning id, state, type, variants`) as unknown as Raw[];
  await removeFiles(files, ctx.store, ctx.afterCommit);
  await tx`delete from app.w_rooms where id = any(${rooms})`; // 메시지 · 받는 이 · 방에 든 캐릭터 · 흐름 · 표시는 DB가 같이 지워요
  return rooms.length;
}
