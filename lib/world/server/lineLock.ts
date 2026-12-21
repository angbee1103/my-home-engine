import "server-only";
import type { Fail } from "@/lib/data/types";
import { NOT_FOUND, type DoorCtx } from "@/lib/server/door";
import { isIdLike } from "@/lib/server/ids";
import { gmSide, type MsgTarget } from "../can";
import { MSG_EDIT_H } from "../limits";
import type { MsgLine } from "../types";
import { isFail, type Raw } from "./common";
import { lineCols, lineOf } from "./lines";
import { lockRoom, type RoomLock } from "./rooms";

/** 잠근 줄 하나 + 그 방 · 권한 함수에 물을 칸 */
export type LineLock = { r: RoomLock; l: MsgLine; t: MsgTarget };
/**
 * 줄을 바꾸려고 방째 잠그고 읽어요. 못 읽는 방 · 못 보는 줄(남의 귓속말 · "GM만") = 없는 줄 → 모두 같은 "없음".
 * own = 그 줄을 말한 캐릭터의 **지금 주인**이 나인가(캐릭터 없이 쓴 줄은 쓴 계정이 나인가).
 */
export async function lockLine(ctx: DoorCtx, id: unknown): Promise<LineLock | Fail> {
  const { tx, viewer: v } = ctx;
  const [at] = isIdLike(id) ? ((await tx`select room_id from app.w_messages where id = ${id}`) as unknown as Raw[]) : [];
  const r = await lockRoom(ctx, at?.room_id ?? null);
  if (isFail(r)) return r;
  const [row] = (await tx`select ${lineCols(tx)}, author_id from app.w_messages where id = ${id as string}`) as unknown as Raw[];
  if (!row) return NOT_FOUND;
  const l = lineOf(row);
  const mine = new Set(((await tx`select id from app.w_characters where world_id = ${r.w.id} and owner_id = ${v.id} and state = 'ok'`) as unknown as Raw[]).map((c) => c.id as string));
  if (l.scope !== "room" && !gmSide(r.w.t.seat) && !(l.scope === "chars" && l.to.some((c) => mine.has(c)))) return NOT_FOUND;
  const c = l.by === "char" ? r.chars.find((x) => x.id === l.char) : undefined;
  return {
    r, l,
    t: {
      ...r.w.t, done: r.done, kind: l.kind, gone: l.gone !== null,
      own: l.by === "char" ? l.char !== null && mine.has(l.char) : row.author_id === v.id,
      in_room: l.by !== "char" || c !== undefined, body: c?.body ?? "ok",
      late: ctx.now.getTime() - Date.parse(l.at) > MSG_EDIT_H * 3600_000,
    },
  };
}
