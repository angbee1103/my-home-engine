import { BoardPlace } from "@/components/shell/places/BoardPlace";

/** TRPG 세션의 리플레이북 만들기 — 주소 `/b/<게시판>/<세션>/log/book`(lib/routes.ts · 화면은 F15 · F14는 자리) */
export default async function SessionLogBookPage({ params }: { params: Promise<{ boardId: string; postId: string }> }) {
  const { boardId, postId } = await params;
  return <BoardPlace boardId={decodeURIComponent(boardId)} where={{ at: "log", postId: decodeURIComponent(postId), step: "book" }} />;
}
