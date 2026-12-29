import { WorldListsPlace } from "@/features/world/places";

/** 세계의 목록 관리(세계형 W9-②) — GM · 공동 GM만. `?kind=` 목록 종류 · `?it=` 고치는 항목. 여기서 postId는 세계 번호예요 */
export default async function WorldListsPage({ params }: { params: Promise<{ boardId: string; postId: string }> }) {
  const { boardId, postId } = await params;
  return <WorldListsPlace boardId={decodeURIComponent(boardId)} worldId={decodeURIComponent(postId)} />;
}
