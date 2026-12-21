import { WorldCharPlace } from "@/features/world/places";

/** 세계의 캐릭터(세계형 W1-③) — 만들기 · `?redo=` 고쳐서 다시 신청 · `?c=` 보기. 여기서 postId는 세계 번호예요 */
export default async function WorldCharPage({ params }: { params: Promise<{ boardId: string; postId: string }> }) {
  const { boardId, postId } = await params;
  return <WorldCharPlace boardId={decodeURIComponent(boardId)} worldId={decodeURIComponent(postId)} />;
}
