import "server-only";
import type { Viewer } from "@/lib/auth/types";
import { IMG_TYPES } from "@/lib/config/limits";
import type { ImageRef } from "@/lib/media/refs";
import type { Tx } from "@/lib/server/db";
import type { DoorCtx } from "@/lib/server/door";
import { lockFile } from "@/lib/server/files/attach";
import { removeFiles } from "@/lib/server/files/refs";
import type { Raw } from "./common";

/**
 * 캐릭터 사진(파일 상태 w_char · 비공개 통 — D11 4장 4번). w_ref = 캐릭터 번호, 만드는 중이면 DRAFT_REF(올린 본인만 읽어요 — 0022).
 * 붙일 수 있는 사진 = 이미 그 자리의 것 · 만들던 캐릭터에 내가 넣어 둔 것 · 내가 올린 떠도는 사진뿐(X1-15). 남의 사진 번호를 보내면 거절(Y35).
 */
type Files = Pick<DoorCtx, "tx" | "store" | "afterCommit">;
const IMAGE: readonly string[] = IMG_TYPES;
export const DRAFT_REF = "draft";
export const fileOf = (pic: unknown): string | null => {
  const f = pic && typeof pic === "object" ? (pic as Raw).file : null;
  return typeof f === "string" ? f : null;
};

/** to = 붙일 자리(캐릭터 번호 또는 DRAFT_REF) · charId = 고치는 캐릭터(그 캐릭터의 지금 사진은 그대로 둬도 돼요) */
export async function attachCharPic(tx: Tx, me: string, worldId: string, pic: ImageRef | null, to: string, charId: string | null): Promise<boolean> {
  const id = fileOf(pic);
  if (!id) return true;
  const f = await lockFile(tx, id);
  if (!f || !IMAGE.includes(f.type)) return false;
  const [x] = (await tx`select state, world_id, w_ref from app.files where id = ${id}`) as unknown as Raw[];
  const here = x?.state === "w_char" && x.world_id === worldId;
  if (here && charId !== null && x!.w_ref === charId) return true; // 이 캐릭터의 지금 사진(만드는 중이어도 자리를 안 옮겨요)
  const mineDraft = here && x!.w_ref === DRAFT_REF && f.owner_id === me;
  if (!mineDraft && !(f.state === "temp" && f.owner_id === me)) return false;
  await tx`
    update app.files set state = 'w_char', world_id = ${worldId}, w_ref = ${to}, post_id = null, draft_id = null, board_id = null, widget_id = null
     where id = ${id}`;
  return true;
}

/** 캐릭터 한 명의 사진 가운데 지금 쓰지 않는 것을 지워요(keep = 지금 사진 — 적으면 스킬 그림도 남겨요(W7-⑤) · 안 적으면 그 캐릭터의 것 전부) */
export async function dropCharPics(ctx: Files, charIds: readonly string[], keep?: string | null): Promise<void> {
  if (!charIds.length) return;
  const gone = (await ctx.tx`delete from app.files where state = 'w_char' and w_ref = any(${charIds as string[]}) and id is distinct from ${keep ?? null}
      ${keep === undefined ? ctx.tx`` : ctx.tx`and not exists (select 1 from app.w_list_items l where l.kind = 'skill' and l.owner_char = w_ref and l.data ->> 'pic' = app.files.id)`} returning id, state, type, variants`) as unknown as Raw[];
  await removeFiles(gone, ctx.store, ctx.afterCommit);
}

/** 내가 만들던 캐릭터들에서 더는 안 쓰는 사진을 지워요(world를 안 적으면 모든 세계 — 홈에서 나갈 때) */
export async function dropDraftPics(ctx: Files, me: string, world?: string): Promise<void> {
  const gone = (await ctx.tx`
    delete from app.files f where f.state = 'w_char' and f.w_ref = ${DRAFT_REF} and f.owner_id = ${me} ${world === undefined ? ctx.tx`` : ctx.tx`and f.world_id = ${world}`}
      and not exists (select 1 from app.w_char_drafts d where d.member_id = ${me} and d.world_id = f.world_id and d.data -> 'pic' ->> 'file' = f.id)
    returning f.id, f.state, f.type, f.variants`) as unknown as Raw[];
  await removeFiles(gone, ctx.store, ctx.afterCommit);
}

/**
 * 세계 전용 멤버의 올리기(Y33 · Y45) — 홈의 올리기는 멤버부터지만(Z17), 이어진 세계가 있으면 캐릭터 사진을, **참여 중이면** 대화의 사진 · 영상을 올릴 수 있어야 해요.
 * 올린 것은 세계의 문으로만 붙일 수 있어요(홈의 글 · 꾸밈 문은 세계 전용 멤버를 안 받아요).
 */
export async function mayWorldUpload(tx: Tx, v: Viewer, kind: "image" | "video"): Promise<boolean> {
  if (v.role !== "world_only" || v.id === null) return false;
  const rows = await tx`
    select 1 from app.w_world_people p join app.w_worlds w on w.id = p.world_id join app.boards b on b.id = w.board_id
     where p.member_id = ${v.id} and p.part = any(${kind === "video" ? ["in"] : ["invited", "in"]}) and w.deleted_at is null and b.deleted_at is null and w.status in ('live', 'rest')
       and exists (select 1 from app.w_home where use_world) limit 1`;
  return rows.length > 0;
}
