import { BoardPlace } from "@/components/shell/places/BoardPlace";

/** 새 글 쓰기 — 주소 `/b/<게시판>/write`(그 게시판에 쓸 수 있는 사람 · 포스팅 2-5 · 2-6) */
export default async function WritePage({ params }: { params: Promise<{ boardId: string }> }) {
  const { boardId } = await params;
  return <BoardPlace boardId={decodeURIComponent(boardId)} where={{ at: "write", postId: null }} />;
}
