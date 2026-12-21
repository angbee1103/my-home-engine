import { BoardPlace } from "@/components/shell/places/BoardPlace";

/** TRPG 세션의 로그 가져오기 — 주소 `/b/<게시판>/<세션>/log/import`(lib/routes.ts · 그 세션을 고칠 수 있는 사람 · 화면은 F14) */
export default async function SessionLogImportPage({ params }: { params: Promise<{ boardId: string; postId: string }> }) {
  const { boardId, postId } = await params;
  return <BoardPlace boardId={decodeURIComponent(boardId)} where={{ at: "log", postId: decodeURIComponent(postId), step: "import" }} />;
}
