import { NotFoundGate } from "./NotFoundGate";

/**
 * 없는 주소 — "글을 찾을 수 없어요"(D4 3-7의 그 화면 하나 · D8 7-4).
 * 남의 비공개 글 · 지워진 글 · 진짜 없는 글과 똑같은 화면이에요(있다는 것도 알리지 않아요).
 * 페이지 제목도 홈 이름뿐이에요(X1-05 — NotFoundGate가 정해요).
 */

export default function NotFound() {
  return <NotFoundGate />;
}
