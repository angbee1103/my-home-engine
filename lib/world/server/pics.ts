import "server-only";
import { IMG_TYPES } from "@/lib/config/limits";
import { VIDEO_MIMES } from "@/lib/media/sniff";
import type { Tx } from "@/lib/server/db";
import type { DoorCtx } from "@/lib/server/door";
import { removeFiles } from "@/lib/server/files/refs";
import { lockFile } from "@/lib/server/files/attach";
import type { Raw } from "./common";

/**
 * 세계의 겉 그림(대표 그림 · 소개 그림 · 시스템 계정 그림 — 파일 상태 w_world · D11 4장 4번). 전부 비공개 통이라 옮기지 않아요(f/ 자리 그대로).
 * 붙일 수 있는 그림 = 이미 이 세계의 겉 그림 · 내가 올린 떠도는 그림뿐(홈과 같은 규칙 — X1-15).
 */
const IMAGE: readonly string[] = IMG_TYPES;
const VIDEO: readonly string[] = VIDEO_MIMES;

export async function attachWorldPic(tx: Tx, me: string, worldId: string, fileId: string, at: "pic" | "intro" | "sys"): Promise<boolean> {
  const f = await lockFile(tx, fileId);
  if (!f || !IMAGE.includes(f.type)) return false;
  const [x] = (await tx`select state, world_id from app.files where id = ${fileId}`) as unknown as Raw[];
  if (x?.state === "w_world" && x.world_id === worldId) return true;
  if (f.state !== "temp" || f.owner_id !== me) return false;
  await tx`update app.files set state = 'w_world', world_id = ${worldId}, w_ref = ${at}, post_id = null, draft_id = null, board_id = null, widget_id = null where id = ${fileId}`;
  return true;
}

/** 더는 안 쓰는 겉 그림을 지워요(저장소의 파일은 저장이 끝난 뒤에) */
export async function dropSparePics(ctx: Pick<DoorCtx, "tx" | "store" | "afterCommit">, worldId: string): Promise<void> {
  const [w] = (await ctx.tx`select pic ->> 'file' as a, intro_pic ->> 'file' as b, sys_pic ->> 'file' as c, app_icon ->> 'file' as d from app.w_worlds where id = ${worldId}`) as unknown as Raw[];
  const keep = [w?.a, w?.b, w?.c, w?.d].filter((x): x is string => typeof x === "string");
  const gone = (await ctx.tx`delete from app.files where world_id = ${worldId} and state = 'w_world' and id <> all(${keep}) returning id, state, type, variants`) as unknown as Raw[];
  await removeFiles(gone, ctx.store, ctx.afterCommit);
}

/**
 * 세계 안에서 보이는 그림(파일 상태 w_design — 세계 안을 읽는 사람이 읽어요 · 0019) — 자리(w_ref ★)마다 한 장:
 * map = 지도 그림(W5-③-나) · bg = 플레이 화면의 배경 그림 · fx_mine = 화면 효과 "내 그림" · fx_ovl = 화면 효과 "진짜 눈"의 사진이나 영상(W9-①) · cur_n · cur_h · cur_p · cur_tr = 세계 커서의 그림(평소 · 버튼 위 · 누를 때 · 따라다니는 것 — W9-③).
 * 붙일 수 있는 그림 = 이미 이 세계의 그 자리 그림 · 내가 올린 떠도는 그림뿐(겉 그림과 같은 규칙)
 */
export type DesignPicAt = "map" | "bg" | "fx_mine" | "fx_ovl" | "cur_n" | "cur_h" | "cur_p" | "cur_tr";
export async function attachDesignPic(tx: Tx, me: string, worldId: string, fileId: string, at: DesignPicAt): Promise<boolean> {
  const f = await lockFile(tx, fileId);
  if (!f || !(IMAGE.includes(f.type) || (at === "fx_ovl" && VIDEO.includes(f.type)))) return false;
  const [x] = (await tx`select state, world_id, w_ref from app.files where id = ${fileId}`) as unknown as Raw[];
  if (x?.state === "w_design" && x.world_id === worldId && x.w_ref === at) return true;
  if (f.state !== "temp" || f.owner_id !== me) return false;
  await tx`update app.files set state = 'w_design', world_id = ${worldId}, w_ref = ${at}, post_id = null, draft_id = null, board_id = null, widget_id = null where id = ${fileId}`;
  return true;
}
/** 그 자리의 지금 그림(keep)이 아닌 옛 그림을 지워요 */
export async function dropSpareDesignPics(ctx: Pick<DoorCtx, "tx" | "store" | "afterCommit">, worldId: string, at: DesignPicAt, keep: string | null): Promise<void> {
  const gone = (await ctx.tx`delete from app.files where world_id = ${worldId} and state = 'w_design' and w_ref = ${at} and id is distinct from ${keep} returning id, state, type, variants`) as unknown as Raw[];
  await removeFiles(gone, ctx.store, ctx.afterCommit);
}

/** 목록 항목의 그림(파일 상태 w_mat · w_ref = 그 항목의 번호 — W3-① · W9-②). 붙일 수 있는 그림 = 이미 그 항목의 그림 · 내가 올린 떠도는 그림뿐 */
export async function attachMatPic(tx: Tx, me: string, worldId: string, fileId: string, item: string): Promise<boolean> {
  const f = await lockFile(tx, fileId);
  if (!f || !IMAGE.includes(f.type)) return false;
  const [x] = (await tx`select state, world_id, w_ref from app.files where id = ${fileId}`) as unknown as Raw[];
  if (x?.state === "w_mat" && x.world_id === worldId && x.w_ref === item) return true;
  if (f.state !== "temp" || f.owner_id !== me) return false;
  await tx`update app.files set state = 'w_mat', world_id = ${worldId}, w_ref = ${item}, post_id = null, draft_id = null, board_id = null, widget_id = null where id = ${fileId}`;
  return true;
}
/** 그 항목들의 안 쓰는 그림(바꾼 것 · 뺀 것 · 지운 항목의 것)을 지워요 — keep = 지금 쓰는 그림 */
export async function dropSpareMatPics(ctx: Pick<DoorCtx, "tx" | "store" | "afterCommit">, worldId: string, items: readonly string[], keep: readonly string[]): Promise<void> {
  if (!items.length) return;
  const gone = (await ctx.tx`delete from app.files where world_id = ${worldId} and state = 'w_mat' and w_ref = any(${items as string[]}) and id <> all(${keep as string[]}) returning id, state, type, variants`) as unknown as Raw[];
  await removeFiles(gone, ctx.store, ctx.afterCommit);
}

/**
 * 블록의 그림 · 영상(W9-④ — 파일 상태 w_mat · w_ref = 'blocks'). 그 세계의 진입들이 같이 써요 — 블록을 복사하거나 다른 진입으로 옮겨도 따라가게.
 * 붙일 수 있는 것 = 이미 이 세계 블록의 것 · 내가 올린 떠도는 것뿐. 참여자는 대화에 실제로 나온 뒤에만 읽어요(0056)
 */
const BLOCKS_REF = "blocks";
export async function attachBlockFile(tx: Tx, me: string, worldId: string, fileId: string, kind: "pic" | "clip"): Promise<boolean> {
  const f = await lockFile(tx, fileId);
  if (!f || !(kind === "pic" ? IMAGE : VIDEO).includes(f.type)) return false;
  const [x] = (await tx`select state, world_id, w_ref from app.files where id = ${fileId}`) as unknown as Raw[];
  if (x?.state === "w_mat" && x.world_id === worldId && x.w_ref === BLOCKS_REF) return true;
  if (f.state !== "temp" || f.owner_id !== me) return false;
  await tx`update app.files set state = 'w_mat', world_id = ${worldId}, w_ref = ${BLOCKS_REF}, post_id = null, draft_id = null, board_id = null, widget_id = null where id = ${fileId}`;
  return true;
}
/** 어느 진입에도 없고 · 도는 흐름도 안 쓰고 · 대화에 나온 적도 없는 블록 그림을 지워요(나온 그림은 지난 대화에 남아야 해서 그대로) */
export async function dropSpareBlockFiles(ctx: Pick<DoorCtx, "tx" | "store" | "afterCommit">, worldId: string): Promise<void> {
  const gone = (await ctx.tx`
    delete from app.files f where f.world_id = ${worldId} and f.state = 'w_mat' and f.w_ref = ${BLOCKS_REF}
       and not exists (select 1 from app.w_entries e where e.world_id = ${worldId} and position('"' || f.id || '"' in e.data::text) > 0)
       and not exists (select 1 from app.w_runs r where r.world_id = ${worldId} and position('"' || f.id || '"' in r.data::text) > 0)
       and not exists (select 1 from app.w_timers t where t.world_id = ${worldId} and position('"' || f.id || '"' in t.data::text) > 0)
       and not exists (select 1 from app.w_messages m where m.kind in ('battle', 'hunt', 'ending', 'acct') and m.card is not null and m.deleted_at is null and app.w_card_pics(m.card) @> array[f.id::text])
    returning id, state, type, variants`) as unknown as Raw[];
  await removeFiles(gone, ctx.store, ctx.afterCommit);
}

/** 세계를 진짜 지울 때: 그 세계의 파일 줄 전부(상태와 상관없이 — 뒤 묶음의 사진도 여기서 같이) */
export async function dropWorldFiles(ctx: Pick<DoorCtx, "tx" | "store" | "afterCommit">, worldIds: readonly string[]): Promise<void> {
  if (!worldIds.length) return;
  const gone = (await ctx.tx`delete from app.files where world_id = any(${worldIds as string[]}) returning id, state, type, variants`) as unknown as Raw[];
  await removeFiles(gone, ctx.store, ctx.afterCommit);
}
