/**
 * 화면 사이에 아이디를 넘기는 곳 — 로그인 → [비밀번호를 잊었어요] · 다시 정하기 → [로그인하러 가기] 때
 * 아이디 칸을 채워 주려고요(시안 13-1). 주소(?id=)에 넣지 않아요 — 방문 기록 · 서버 기록에 아이디가 남지 않게.
 * 메모리에만 있어요(새로 고치면 사라져요). 받는 화면은 처음 그릴 때 `peekLoginId`로 읽고, 다 그린 뒤 `clearLoginId`로 비워요.
 */

let carried = "";

export function carryLoginId(id: string): void {
  carried = id.trim().toLowerCase();
}

export function peekLoginId(): string {
  return carried;
}

export function clearLoginId(): void {
  carried = "";
}
