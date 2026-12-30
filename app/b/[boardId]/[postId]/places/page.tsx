import { WorldPlacesPlace } from "@/features/world/places";

/** 세계의 장소 · 지도 편집(세계형 W9-③) — GM · 공동 GM만. `?it=` 고치는 장소(cfg = 지도 · 공통). 여기서 postId는 세계 번호예요 */
export default async function WorldPlacesPage({ params }: { params: Promise<{ boardId: string; postId: string }> }) {
  const { boardId, postId } = await params;
  return <WorldPlacesPlace boardId={decodeURIComponent(boardId)} worldId={decodeURIComponent(postId)} />;
}
