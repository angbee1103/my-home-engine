import { BoardPlace } from "@/components/shell/places/BoardPlace";

/** 올린 글 고치기 — 주소 `/b/<게시판>/<글 번호>/edit`(쓴 사람만 · 포스팅 2-5 · 2-6의 고치기 상태) */
export default async function EditPage({ params }: { params: Promise<{ boardId: string; postId: string }> }) {
  const { boardId, postId } = await params;
  return <BoardPlace boardId={decodeURIComponent(boardId)} where={{ at: "write", postId: decodeURIComponent(postId) }} />;
}
