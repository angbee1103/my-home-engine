import "server-only";
import { IMG_TYPES } from "@/lib/config/limits";
import { VIDEO_MIMES } from "@/lib/media/sniff";
import type { Tx } from "@/lib/server/db";
import type { DoorCtx } from "@/lib/server/door";
import { lockFile } from "@/lib/server/files/attach";
import { removeFiles } from "@/lib/server/files/refs";
import { MSG_PHOTOS } from "../limits";
import type { LineMedia } from "../types";
import type { Raw } from "./common";

/**
 * 대화의 사진 · 영상(파일 상태 w_msg · 비공개 통 — D11 4장 4번). w_ref = 메시지 번호. 볼 수 있는 사람 = 그 메시지를 읽는 사람(0025 ⑧).
 * 붙일 수 있는 것 = **내가 방금 올린 떠도는 파일**뿐(X1-15 — 남의 사진 번호 · 다른 글의 사진 · 이미 보낸 사진을 다시 붙이는 길 없음).
 */

/** 사진 여러 장(MSG_PHOTOS까지) 또는 영상 하나 — 섞였거나 남의 것이면 null(아무것도 안 붙어요) */
export async function attachMsgMedia(tx: Tx, me: string, worldId: string, msgId: string, files: readonly string[]): Promise<LineMedia[] | null> {
  if (new Set(files).size !== files.length) return null;
  const out: LineMedia[] = [];
  for (const id of [...files].sort()) {
    const f = await lockFile(tx, id);
    const t = f && ((IMG_TYPES as readonly string[]).includes(f.type) ? "img" : (VIDEO_MIMES as readonly string[]).includes(f.type) ? "video" : null);
    if (!f || !t || f.state !== "temp" || f.owner_id !== me) return null;
    const [r] = (await tx`select w, h from app.files where id = ${id}`) as unknown as Raw[];
    out.push({ t, file: id, w: Number(r!.w ?? 0), h: Number(r!.h ?? 0) });
  }
  const videos = out.filter((m) => m.t === "video").length;
  if (videos ? out.length > 1 : out.length > MSG_PHOTOS) return null;
  await tx`
    update app.files set state = 'w_msg', world_id = ${worldId}, w_ref = ${msgId}, post_id = null, draft_id = null, board_id = null, widget_id = null
     where id = any(${[...files]})`;
  return files.map((id) => out.find((m) => m.file === id)!);
}

/** 지운 메시지의 사진 · 영상을 지워요(줄은 바로 · 저장소의 파일은 저장이 끝난 뒤) */
export async function dropMsgMedia(ctx: Pick<DoorCtx, "tx" | "store" | "afterCommit">, msgId: string): Promise<void> {
  const gone = (await ctx.tx`delete from app.files where state = 'w_msg' and w_ref = ${msgId} returning id, state, type, variants`) as unknown as Raw[];
  await removeFiles(gone, ctx.store, ctx.afterCommit);
}
