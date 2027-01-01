import { WorldToolPlace } from "@/features/world/places";

/** 세계의 GM 도구(세계형 W9-⑤) — GM · 공동 GM만. `?s=` 칸 · `?c=` 캐릭터. 여기서 postId는 세계 번호예요 */
export default async function WorldToolPage({ params }: { params: Promise<{ boardId: string; postId: string }> }) {
  const { boardId, postId } = await params;
  return <WorldToolPlace boardId={decodeURIComponent(boardId)} worldId={decodeURIComponent(postId)} />;
}
