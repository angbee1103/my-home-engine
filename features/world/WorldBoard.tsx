"use client";

/**
 * 세계형 게시판의 세 주소(W1-①) — features/boards/registry.ts의 한 줄이 이 셋을 불러요.
 * - `/b/<게시판>` = 세계 목록(10-5 · 10-6) · 연 세계 · 탭 · 찾기 · 쪽은 주소 칸(?w ?tab ?q ?page)에 남아요
 * - `/b/<게시판>/<세계>` = 그 세계의 소개를 연 목록(세계 안 화면은 W2가 이 주소를 이어받아요)
 * - `/b/<게시판>/<세계>/edit` = 세계 설정(11-1) · `/b/<게시판>/write` = 새 세계 창을 연 목록
 */
import "./fonts";
import type { BoardItem } from "@/lib/data/types";
import { ROUTES } from "@/lib/routes";
import { introHref, ToList } from "./ToList";
import { WorldList } from "./WorldList";
import { WorldSettings } from "./set/WorldSettings";

export function WorldHomeList({ board }: { board: BoardItem }) {
  return <WorldList boardId={board.id} />;
}

export function WorldAddress({ board, postId }: { board: BoardItem; postId: string }) {
  return <ToList href={introHref(board.id, postId)} />;
}
export function WorldWrite({ board, postId }: { board: BoardItem; postId: string | null }) {
  if (postId === null) return <ToList href={`${ROUTES.board(board.id)}?new=1`} />;
  return <WorldSettings boardId={board.id} worldId={postId} />;
}
