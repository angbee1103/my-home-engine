import "server-only";

/**
 * 시스템 연습실(28 문서 8-2)을 여는 곳인가 — **시험용 홈에서만**. 아이템을 만드는 화면(W9-②)이 생기기 전까지, 사람이 눌러 볼 재료를 넣는 길이에요.
 * - 진짜 홈(Vercel의 Production)에서는 무엇을 적어도 늘 닫혀 있어요.
 * - 시험용 홈 = Vercel의 미리보기 배포(가지 test-home). 자동 시험은 WORLD_LAB=1을 넣어서 켜요.
 */
export function labOn(): boolean {
  if (process.env.VERCEL_ENV === "production") return false;
  return process.env.VERCEL_ENV === "preview" || process.env.WORLD_LAB === "1";
}
