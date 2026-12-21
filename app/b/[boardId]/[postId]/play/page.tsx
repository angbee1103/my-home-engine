import { WorldPlayPlace } from "@/features/world/places";

/** 세계의 플레이 화면(세계형 W2-①) — 대화방 · 글. `?r=` 그 방을 연 채로. 여기서 postId는 세계 번호예요 */
export default async function WorldPlayPage({ params }: { params: Promise<{ boardId: string; postId: string }> }) {
  const { boardId, postId } = await params;
  return <WorldPlayPlace boardId={decodeURIComponent(boardId)} worldId={decodeURIComponent(postId)} />;
}
