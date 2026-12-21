import { BoardPlace } from "@/components/shell/places/BoardPlace";

/**
 * 게시판 목록 — 주소 `/b/<게시판 번호>`(lib/routes.ts · F5).
 * 게시판 종류마다의 화면은 features/boards/registry.ts에서 골라요(F7 포스팅형부터).
 */
export default async function BoardPage({ params }: { params: Promise<{ boardId: string }> }) {
  const { boardId } = await params;
  return <BoardPlace boardId={decodeURIComponent(boardId)} />;
}
