import "server-only";
import type { Viewer } from "@/lib/auth/types";
import type { Db, Tx } from "@/lib/server/db";
import type { DoorCtx } from "@/lib/server/door";
import { addNotes } from "@/lib/server/notify/make";
import { settle } from "@/lib/server/notify/recount";
import { queuePush } from "@/lib/server/push/send";
import { kindsOf } from "../alarms";
import type { MsgScope, WorldNotify } from "../keys";
import { PRESENCE } from "../limits";
import type { Raw } from "./common";
import type { RoomLock } from "./rooms";

/**
 * 대화방의 알림 둘(W2-③ · D8 4-3 · D11 13-6) — 새 메시지(w_msg) · 내 캐릭터가 불림(w_call).
 *
 * - 받는 사람 = **그 방에 든 캐릭터의 주인**(받는 사람을 고른 줄이면 받은 캐릭터의 주인만 · "GM만" 줄은 아무도). 구경꾼 · 캐릭터 없는 GM에게는 안 가요. 내가 쓴 글은 나에게 0.
 * - 안 만드는 때: 지금 그 방을 보고 있음(PRESENCE) · 그 방을 음소거 · 이 세계에서 그 종류를 끔 · "불렸을 때만"인데 안 불림(나에게만 온 줄은 와요).
 * - 불린 사람에게는 "불림" 하나만(새 메시지까지 두 줄로 안 가요).
 * - 줄에는 방 번호뿐 — 글 · 이름 0. 같은 방의 안 읽은 알림은 한 줄로 모이고, "몇 개"는 더하지 않고 **실제 글에서 다시 세요**.
 * - 기기 알림: 새 메시지는 **읽을 때까지 방마다 한 번**(글마다 울리지 않게) · 불림은 불릴 때마다.
 */
const key = (kind: WorldNotify, room: string) => `${kind}:${room}`;
const keysOf = (rooms: readonly string[]) => rooms.flatMap((r) => [key("w_msg", r), key("w_call", r)]);

type Told = { id: string; scope: MsgScope; to: readonly string[]; calls: readonly string[] };
export async function noteLine(ctx: DoorCtx, r: RoomLock, l: Told): Promise<void> {
  const { tx, now } = ctx;
  const heard = l.scope === "room" ? r.chars : l.scope === "chars" ? r.chars.filter((c) => l.to.includes(c.id)) : [];
  const ids = [...new Set(heard.flatMap((c) => (c.owner !== null && c.owner !== ctx.viewer.id ? [c.owner] : [])))];
  if (!ids.length) return;
  const called = new Set(heard.flatMap((c) => (c.owner !== null && l.calls.includes(c.id) ? [c.owner] : [])));
  const rows = (await tx`
    select m.id, coalesce(p.mutes, '{}') as mutes, p.kinds, (select rules -> 'al' from app.w_world_private where world_id = ${r.w.id}) as al, p.here_room = ${r.id} and p.here_at > ${new Date(now.getTime() - PRESENCE.keepSec * 1000)}::timestamptz as here, n.called_only,
           exists (select 1 from app.notifications x where x.to_id = m.id and x.group_key = ${key("w_msg", r.id)} and x.read_at is null) as open
      from unnest(${ids}::text[]) as m(id)
      left join app.w_prefs p on p.world_id = ${r.w.id} and p.member_id = m.id
      left join app.w_notify n on n.member_id = m.id`) as unknown as Raw[];
  const want: Record<"w_msg" | "w_call", string[]> = { w_msg: [], w_call: [] };
  const push: string[] = [];
  for (const p of rows) {
    const id = p.id as string;
    if (p.here === true || (p.mutes as string[]).includes(r.id)) continue;
    const kinds = kindsOf(p.al, p.kinds);
    const kind: "w_msg" | "w_call" | null = called.has(id) && kinds.w_call ? "w_call" : kinds.w_msg && (p.called_only !== true || l.scope === "chars") ? "w_msg" : null;
    if (!kind) continue;
    want[kind].push(id);
    if (kind === "w_call" || p.open !== true) push.push(id);
  }
  const done = new Set<string>();
  for (const kind of ["w_msg", "w_call"] as const)
    for (const id of await addNotes(tx, want[kind], { kind, ref_kind: "room", ref_id: r.id, group_key: key(kind, r.id), actor_id: null, entry: l.id }, now)) done.add(id);
  if (!done.size) return;
  await recountRoom(tx, r.id, now, { to: [...done], fresh: true });
  const ring = push.filter((id) => done.has(id));
  if (ring.length) queuePush(ctx, ring);
}

/**
 * 그 방의 안 읽은 알림이 "몇 개"인지 실제 글에서 다시 세요(코어의 recount와 같은 규칙) — 알림이 가리키는 첫 글부터 · 내가 읽은 곳 뒤 ·
 * 지운 글과 내가 볼 수 없는 줄은 빼고. 0이면 읽음이 돼요. 글을 지운 뒤 · 방을 읽은 뒤에 불러요.
 * fresh = 방금 새 글이 온 사람들(0으로 안 내려가요). 답 = 읽음이 된 줄 수.
 */
export async function recountRoom(tx: Tx, room: string, now: Date, o: { to?: readonly string[]; fresh?: boolean } = {}): Promise<number> {
  const open = (await tx`
    select id, count from app.notifications
     where group_key = any(${keysOf([room])}) and read_at is null ${o.to ? tx`and to_id = any(${[...o.to]})` : tx``} order by id for update`) as unknown as Raw[];
  if (!open.length) return 0;
  const rows = (await tx`
    with who as (
      select n.id, n.kind, n.to_id,
             coalesce((select e.created_at from app.w_messages e where e.id = n.entry), '-infinity'::timestamptz) as first,
             coalesce((p.reads ->> ${room})::timestamptz, '-infinity'::timestamptz) as seen,
             coalesce((select array_agg(c.id) from app.w_characters c where c.owner_id = n.to_id and c.world_id = r.world_id), '{}') as chars
        from app.notifications n join app.w_rooms r on r.id = ${room}
        left join app.w_prefs p on p.world_id = r.world_id and p.member_id = n.to_id
       where n.id = any(${open.map((n) => n.id as string)}))
    select w.id, (select count(*)::int from app.w_messages m
                   where m.room_id = ${room} and m.kind <> 'sys' and m.deleted_at is null and m.created_at >= w.first and m.created_at > w.seen
                     and m.author_id is distinct from w.to_id
                     and (m.scope = 'room' or (m.scope = 'chars' and exists (select 1 from app.w_message_targets t where t.message_id = m.id and t.character_id = any(w.chars))))
                     and (w.kind = 'w_msg' or m.calls && w.chars)) as c
      from who w`) as unknown as Raw[];
  const was = new Map(open.map((n) => [n.id as string, Number(n.count)]));
  const read: string[] = [];
  for (const r of rows) {
    const id = r.id as string;
    const c = Math.max(o.fresh ? 1 : 0, Number(r.c));
    if (c === 0) read.push(id);
    else if (c !== was.get(id)) await tx`update app.notifications set count = ${c} where id = ${id}`;
  }
  if (read.length) await settle(tx, read, now);
  return read.length;
}

/** 방에서 빠진 사람의 그 방 알림을 지워요(아직 다른 캐릭터가 그 방에 들어 있으면 그대로) — 캐릭터를 뺀 **뒤에** 불러요 */
export async function dropRoomNotes(tx: Tx, rooms: readonly string[], members: readonly string[]): Promise<void> {
  if (!rooms.length || !members.length) return;
  await tx`
    delete from app.notifications n
     where n.group_key = any(${keysOf(rooms)}) and n.to_id = any(${[...members]})
       and not exists (select 1 from app.w_room_chars rc join app.w_characters c on c.id = rc.character_id where rc.room_id = n.ref_id and c.owner_id = n.to_id)`;
}

/** 지운 방의 알림을 모두 지워요(대화방 지우기 — D11-W5-1 11장) */
export async function dropAllRoomNotes(tx: Tx, room: string): Promise<void> {
  await tx`delete from app.notifications where group_key = any(${keysOf([room])})`;
}

export type RoomOfNote = { world: string; board: string; world_name: string; room_name: string };
/**
 * 방 알림이 가리키는 방(알림 줄 번호 → 방) — **지금도** 내 캐릭터가 그 방에 들어 있을 때만(N15). 지운 세계 · 세계형을 끔도 없음.
 * 알림 창은 그 사람으로 내려가서, 기기 알림은 서버 그대로 읽어서 조건을 다 적어요.
 */
export async function roomsOfNotes(tx: Tx | Db, v: Viewer, notes: readonly { id: string; ref_id: string | null }[]): Promise<Map<string, RoomOfNote>> {
  const ids = [...new Set(notes.flatMap((n) => (n.ref_id ? [n.ref_id] : [])))];
  if (!ids.length || v.id === null) return new Map();
  const rows = (await (tx as Tx)`
    select r.id, r.name as room_name, w.id as world, w.name as world_name, w.board_id as board
      from app.w_rooms r join app.w_worlds w on w.id = r.world_id join app.boards b on b.id = w.board_id
     where r.id = any(${ids}) and w.deleted_at is null and w.status <> 'prep' and b.deleted_at is null and exists (select 1 from app.w_home where use_world)
       and exists (select 1 from app.w_room_chars rc join app.w_characters c on c.id = rc.character_id where rc.room_id = r.id and c.owner_id = ${v.id} and c.state = 'ok')`) as unknown as Raw[];
  const at = new Map(rows.map((r) => [r.id as string, r]));
  return new Map(
    notes.flatMap((n): [string, RoomOfNote][] => {
      const r = n.ref_id ? at.get(n.ref_id) : undefined;
      return r ? [[n.id, { world: r.world as string, board: r.board as string, world_name: r.world_name as string, room_name: r.room_name as string }]] : [];
    }),
  );
}
