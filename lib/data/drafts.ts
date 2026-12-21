/**
 * 쓰던 글 · 고치던 내용이 있는 곳(D4 3-4) — 문과 화면이 같이 보는 표예요.
 *
 * - 새 글(쓰던 글): 포스팅 글쓰기 · 새 메모 · 프로필 쓰기
 * - 이미 올린 글을 고칠 때(고치던 내용): 포스팅 글쓰기 · 프로필 쓰기의 고치기 상태
 * - 앨범 올리기 · 페어 · 투두 · 세션 등록에는 없어요. 메모 낱장 · 댓글처럼 그 자리에서 고치는 것에도 없어요.
 */

import type { BoardKind } from "@/lib/config/keys";
import { MEMO_PHOTOS } from "@/lib/config/limits";
import { toImageRef } from "@/lib/media/refs";
import { checkAlign, checkMemoBg } from "./memo";
import type { DraftData } from "./types";

export const DRAFT_KINDS = {
  new: ["posting", "memo", "card"],
  edit: ["posting", "card"],
} as const satisfies Record<"new" | "edit", readonly BoardKind[]>;

export function draftAllowed(kind: BoardKind | null | undefined, mode: "new" | "edit"): boolean {
  return !!kind && (DRAFT_KINDS[mode] as readonly string[]).includes(kind);
}

/** 새 메모의 쓰던 칸 다듬기 — 사진은 MEMO_PHOTOS까지 · 바탕은 견본만 · 모르는 값은 처음 값(가짜 문 · 서버 문이 같이 써요 — 백엔드 B6) */
export function memoDraft(raw: unknown): NonNullable<DraftData["memo"]> {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const photos = (Array.isArray(o.photos) ? o.photos : []).map(toImageRef).filter((x): x is NonNullable<typeof x> => x !== null).slice(0, MEMO_PHOTOS);
  const bg = checkMemoBg(o.bg);
  const align = checkAlign(o.align);
  return { status: o.status === "done" ? "done" : "open", ...(align.ok && align.value !== "left" ? { align: align.value } : {}), pinned: o.pinned === true, photos, bg: bg.ok ? bg.value : null };
}
