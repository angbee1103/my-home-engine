import "server-only";
import type { Fail } from "@/lib/data/types";
import type { Viewer } from "@/lib/auth/types";
import { FORBIDDEN, type DoorCtx } from "@/lib/server/door";
import { isIdLike } from "@/lib/server/ids";
import { worldCan } from "../can";
import type { CharBody } from "../keys";
import { GM_MSG_MAX } from "../limits";
import { lineText } from "../text-clean";
import type { SpeakAs } from "../types";
import { refuse, type Raw } from "./common";
import type { NewLine } from "./lines";
import type { RoomLock } from "./rooms";

/** "누구로 말하나" — 글 보내기(w_msg_send)와 주사위(w_dice)가 같은 검사 · 같은 답을 써요 */
export function readAs(raw: unknown): SpeakAs | null {
  if (!raw || typeof raw !== "object") return null;
  const a = raw as Raw;
  if (a.t === "char") return isIdLike(a.id) ? { t: "char", id: a.id } : null;
  if (a.t === "acct") return { t: "acct" };
  const name = a.t === "name" ? lineText(a.name, GM_MSG_MAX.name) : null;
  return name ? { t: "name", name } : null;
}

/** 그 방에서 그 이름으로 말해도 되나 — 되면 null, 아니면 그대로 돌려줄 거절 */
export async function maySpeak(ctx: DoorCtx, r: RoomLock, as: SpeakAs): Promise<Fail | null> {
  const v = ctx.viewer;
  const base = { ...r.w.t, done: r.done };
  if (as.t !== "char") {
    const can = worldCan(v, "msg.send", { ...base, as: "gm" });
    return can.result === "ok" ? null : refuse(can);
  }
  const c = r.chars.find((x) => x.id === as.id);
  const can = worldCan(v, "msg.send", { ...base, as: "char", own: c?.owner === v.id, in_room: c !== undefined, body: c?.body ?? "ok" });
  if (can.result !== "hidden") return can.result === "ok" ? null : refuse(can);
  // 이 방에 없는 내 캐릭터 → "이 방에 없어요" / 남의 · 없는 캐릭터 → 거절(둘이 같은 답)
  const [mine] = (await ctx.tx`
    select body from app.w_characters where id = ${as.id} and world_id = ${r.w.id} and owner_id = ${v.id} and state = 'ok'`) as unknown as Raw[];
  if (!mine) return FORBIDDEN;
  return refuse(worldCan(v, "msg.send", { ...base, as: "char", own: true, in_room: false, body: mine.body as CharBody }));
}

/** 남길 줄의 "말한 이" 칸 */
export const speak = (v: Viewer, r: RoomLock, as: SpeakAs): Pick<NewLine, "by" | "char" | "name" | "author"> =>
  as.t === "char"
    ? { by: "char", char: as.id, name: r.chars.find((x) => x.id === as.id)?.name ?? "", author: v.id }
    : { by: as.t, char: null, name: as.t === "acct" ? (r.w.row.sys_name as string) : as.name, author: v.id };
