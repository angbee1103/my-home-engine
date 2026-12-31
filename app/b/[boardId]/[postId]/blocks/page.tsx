import { WorldBlocksPlace } from "@/features/world/places";

/** 세계의 블록 편집기(세계형 W9-④) — GM · 공동 GM만. `?it=` 고치는 진입. 여기서 postId는 세계 번호예요 */
export default async function WorldBlocksPage({ params }: { params: Promise<{ boardId: string; postId: string }> }) {
  const { boardId, postId } = await params;
  return <WorldBlocksPlace boardId={decodeURIComponent(boardId)} worldId={decodeURIComponent(postId)} />;
}
