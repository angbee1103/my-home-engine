import { BoardPlace } from "@/components/shell/places/BoardPlace";

/** 글 하나 — 주소 `/b/<게시판>/<글 번호>`(lib/routes.ts). 게시판 종류마다 알맞게 열어요(포스팅 = 글 보기 2-3 · 2-4) */
export default async function PostPage({ params }: { params: Promise<{ boardId: string; postId: string }> }) {
  const { boardId, postId } = await params;
  return <BoardPlace boardId={decodeURIComponent(boardId)} where={{ at: "post", postId: decodeURIComponent(postId) }} />;
}
