/**
 * 가짜 문 — 게시판 꾸밈(요청 2026-12-04 · lib/data/boardLook.ts).
 *
 * - board_look(boardId, look) = **주인 · "게시판 설정"을 맡은 공동 작성자만**(board.manage — 프로필 목록 글꼴과 같은 사람 · D4 11장 8번).
 *   못 보는 게시판은 "없는 것처럼" · 볼 수 있지만 못 바꾸면 거절(까닭과 함께).
 * - 뒷배경 사진: **내가 올린 떠도는 그림**(temp)이면 이 게시판의 꾸밈 그림(decor)으로 붙이고 · 이미 이 게시판의 꾸밈 그림이면 그대로.
 *   남이 올린 그림 · 글에 붙은 사진 · 다른 게시판의 꾸밈 그림은 거절(X1-15). 그림 파일만(영상 거절).
 * - 꾸밈을 바꾸면 더는 안 쓰는 이 게시판의 꾸밈 그림을 지워요. 게시판을 영구 삭제할 때도(write.ts).
 * - 꾸밈 그림은 공개 통이라 누구나 읽어요(files.ts canReadFile · 홈 테마 바탕 사진과 같은 규칙).
 */

import { can, isOk } from "@/lib/auth/can";
import { IMG_TYPES } from "@/lib/config/limits";
import { checkBoardLook } from "../boardLook";
import type { Fail, Result } from "../types";
import { dropBoardDecor } from "./files";
import { FORBIDDEN, NOT_FOUND } from "./read";
import { getDb, mutate } from "./store";
import { boardTarget, currentViewer } from "./targets";

const IMAGE_TYPES = IMG_TYPES as readonly string[];
const invalid = (...fields: string[]): Fail => ({ ok: false, error: "invalid", fields });

export async function board_look(boardId: unknown, raw: unknown): Promise<Result<{ done: true }>> {
  const d = getDb();
  const v = currentViewer(d);
  const b = d.boards.find((x) => x.id === boardId && x.t === "board" && x.deleted_at === null);
  if (!b || !isOk(can(v, "board.view", boardTarget(b)))) return NOT_FOUND;
  const a = can(v, "board.manage");
  if (!isOk(a)) return a.result === "blocked" ? { ok: false, error: "blocked", reason: a.reason } : FORBIDDEN;
  const c = checkBoardLook(raw);
  if (!c.ok) return invalid(c.field);
  const look = c.value;
  // 사진은 고른 때만 남겨요(단색 · 테마로 바꾸면 그림은 지움)
  const img = look.back.mode === "photo" ? look.back.img : null;
  let keep: string | null = null;
  let adopt: string | null = null;
  if (img && "file" in img) {
    const f = d.files.find((x) => x.id === img.file);
    if (!f || !IMAGE_TYPES.includes(f.type)) return invalid("img");
    if (f.state === "decor" && f.board_id === b.id) keep = f.id;
    else if (f.state === "temp" && v.id !== null && f.owner_id === v.id) adopt = f.id;
    else return invalid("img");
  }
  mutate((db) => {
    const row = db.boards.find((x) => x.id === b.id);
    if (!row) return;
    if (adopt) {
      const f = db.files.find((x) => x.id === adopt);
      if (f) Object.assign(f, { state: "decor", board_id: b.id, post_id: null, draft_id: null });
    }
    dropBoardDecor(db, b.id, adopt ?? keep);
    row.look = { ...look, back: { ...look.back, img } };
  });
  return { ok: true, data: { done: true } };
}
