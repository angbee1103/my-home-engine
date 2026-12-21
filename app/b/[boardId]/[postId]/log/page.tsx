import { BoardPlace } from "@/components/shell/places/BoardPlace";

/** TRPG 세션의 백업 로그 보기 — 주소 `/b/<게시판>/<세션>/log`(lib/routes.ts · 화면은 F14) */
export default async function SessionLogPage({ params }: { params: Promise<{ boardId: string; postId: string }> }) {
  const { boardId, postId } = await params;
  return <BoardPlace boardId={decodeURIComponent(boardId)} where={{ at: "log", postId: decodeURIComponent(postId), step: "view" }} />;
}
