import "server-only";
import { noteLocked } from "./locked";
import type { Tx } from "@/lib/server/db";
import { NOT_FOUND, type DoorCtx } from "@/lib/server/door";
import type { Fail } from "@/lib/data/types";
import { isIdLike } from "@/lib/server/ids";
import { josa } from "@/lib/text/josa";
import { gmSide, readRoom } from "../can";
import { memberish } from "@/lib/auth/can";
import type { CharBody, RoomMode } from "../keys";
import { PT } from "../textPlay";
import { isFail, peekWorld, type Raw, type WorldLine } from "./common";
import { sysLine } from "./lines";
import { cut } from "./live";
import { roomSeen } from "./places";
import { lockInOrder } from "./once";
import { dropRoomNotes } from "./roomNotes";
import { regroupLater, type RegroupCtx } from "./regroup";

/**
 * 대화방의 안쪽 일(W2-① · D6a 6장 · 12장 · D11-W0-3 5-1) — 세계 문과 "사람이 빠질 때"(chars.ts)가 같이 써요.
 *
 * 잠금의 차례는 늘 **세계 → 방 → 캐릭터**예요. 방의 문은 세계 줄을 **나눠 쥐기만**(for share) 해요:
 * 글 보내기끼리는 서로 안 기다리고, 세계 줄을 고치는 문(완결 · 나가기 · GM 바꾸기)과만 차례대로 서요 — "완결과 동시에 보낸 글"도 닿은 순서대로(R8).
 */
export type RoomLock = {
  w: WorldLine;
  id: string;
  name: string;
  mode: RoomMode;
  by_gm: boolean;
  made: boolean;
  done: boolean;
  /** 숨긴 방인가 · 방을 만든 계정 · 방이 있는 장소(W5-① — 없으면 장소 없는 방) */
  hidden: boolean;
  made_by: string | null;
  place: string | null;
  /** 방의 지금 시간대 번호(W5-③-가 · 서버만 — 겉에는 이름으로) */
  tz: number;
  /** 방에 든 캐릭터 */
  chars: { id: string; owner: string | null; name: string; body: CharBody }[];
};

/** 방을 잠그고 읽어요. 못 읽는 방(자리 한 줄만 보이는 방 포함) = 지운 방 = 없는 방 → 모두 같은 "없음" */
export async function lockRoom(ctx: DoorCtx, id: unknown): Promise<RoomLock | Fail> {
  const { tx } = ctx;
  if (!isIdLike(id)) return NOT_FOUND;
  const [at] = (await tx`select world_id from app.w_rooms where id = ${id}`) as unknown as Raw[];
  if (!at) return NOT_FOUND;
  await tx`select 1 from app.w_worlds where id = ${at.world_id as string} for share`;
  const got = await lockInOrder(tx, { rooms: [id] });
  noteLocked(ctx, got.rooms);
  return got.rooms.length ? peekRoom(ctx, id) : NOT_FOUND;
}

/** 잠그지 않고 방을 읽어요(읽은 곳 적기처럼 방을 안 바꾸는 일) — 읽을 수 없으면 같은 "없음" */
/** known = 문이 이미 본 세계(같은 세계의 방이면 세계를 다시 안 읽어요 — W5-③-나 지도 문) */
/** sys = 사람이 연 것이 아니라 서버가 방을 정리하는 일(regroup.ts) — 볼 수 있나를 안 봐요. **답으로 내보내는 문은 쓰지 않아요** */
export async function peekRoom(ctx: DoorCtx, id: unknown, known?: RoomLock["w"], sys = false): Promise<RoomLock | Fail> {
  const { tx, viewer: v } = ctx;
  const [r] = isIdLike(id)
    ? ((await tx`select r.id, r.world_id, r.name, r.mode, r.hidden, r.by_gm, r.made_by, r.done_at, r.place_id, r.tz, r.deleted_at, app.w_place_open2(p.data, p.area_id, a.data, a.is_area) as open
                  from app.w_rooms r left join app.w_places p on p.id = r.place_id left join app.w_places a on a.id = p.area_id where r.id = ${id}`) as unknown as Raw[])
    : [];
  const w = known && r?.world_id === known.id ? known : await peekWorld(ctx, r?.world_id ?? null, sys);
  if (isFail(w)) return w;
  if (!r || r.deleted_at) return NOT_FOUND; // 지운 방은 누구에게도 없는 방(되살리기는 휴지통 문이 따로 — D11-W5-1 11장)
  const chars = ((await tx`
    select c.id, c.owner_id, c.name, c.body from app.w_room_chars rc join app.w_characters c on c.id = rc.character_id
     where rc.room_id = ${r.id as string} order by rc.added_at, c.id`) as unknown as Raw[]).map((c) => ({ id: c.id as string, owner: (c.owner_id as string | null) ?? null, name: c.name as string, body: c.body as CharBody }));
  const mode = r.mode as RoomMode;
  const mine = v.id !== null && chars.some((c) => c.owner === v.id);
  if (!sys && !readRoom(v, { ...w.t, mode, in: mine })) return NOT_FOUND;
  const place = (r.place_id as string | null) ?? null;
  // 볼 수 없는 장소의 "모두" 방은 없는 것처럼(D11 9-2 · Y4 — DB의 읽기 규칙과 같은 차례: GM 쪽 · 내 캐릭터가 든 방 · 장소 없음 · 늘 보이고 열린 곳은 바로)
  if (!sys && place && !mine && r.open !== true && !(gmSide(w.t.seat) && memberish(v)) && !(await roomSeen(tx, w.id, v.id, r.id as string, place, chars.length, ctx.now))) return NOT_FOUND;
  return {
    w, id: r.id as string, name: r.name as string, mode, by_gm: r.by_gm === true, made: v.id !== null && r.made_by === v.id, done: r.done_at !== null,
    hidden: r.hidden === true, made_by: (r.made_by as string | null) ?? null, place, tz: Number(r.tz ?? 0), chars,
  };
}

/** "박웅 · 천현월이" — 여러 이름 뒤의 조사는 마지막 이름의 받침으로 */
export const namesJosa = (names: readonly string[], pair: Parameters<typeof josa>[1]): string => names.join(" · ") + josa(names[names.length - 1] ?? "", pair);

/**
 * 주인이 빠진 캐릭터를 방에서 빼고(진행 중인 방에는 한 줄) · 그 사람이 만든 방은 GM 쪽이 맡게 해요(D6a 10-7).
 * 부르는 쪽이 세계 줄을 잠근 채라(for update) 방의 문들은 기다리고 있어요.
 */
export async function leaveRooms(ctx: RegroupCtx & { tx: Tx }, memberId: string, charIds: readonly string[], now: Date, world?: string): Promise<void> {
  const { tx } = ctx;
  if (charIds.length) {
    const rows = (await tx`
      select r.id, r.done_at, array_agg(c.name order by rc.added_at, c.id) as names
        from app.w_room_chars rc join app.w_rooms r on r.id = rc.room_id join app.w_characters c on c.id = rc.character_id
       where rc.character_id = any(${charIds as string[]}) group by r.id, r.done_at order by r.id`) as unknown as Raw[];
    await tx`delete from app.w_room_chars where character_id = any(${charIds as string[]})`;
    // 나간 사람의 옛 출입증으로는 그 뒤의 글이 안 오게 — 그 세계의 열린 방 모두("모두" 방도 이제 못 읽을 수 있어요)
    const worlds = (await tx`select distinct world_id from app.w_characters where id = any(${charIds as string[]}) order by world_id`) as unknown as Raw[];
    for (const w of worlds) await cut(tx, { world: w.world_id as string });
    await dropRoomNotes(tx, rows.map((r) => r.id as string), [memberId]);
    for (const r of rows) if (r.done_at === null) await sysLine(tx, r.id as string, now, PT.line.left(namesJosa(r.names as string[], "이/가")));
    regroupLater(ctx, rows.filter((r) => r.done_at === null).map((r) => r.id as string)); // 기다리던 판정 · 투표를 남은 사람으로 바로 다시 세요
  }
  await tx`update app.w_rooms set made_by = null where made_by = ${memberId} ${world === undefined ? tx`` : tx`and world_id = ${world}`}`;
}
