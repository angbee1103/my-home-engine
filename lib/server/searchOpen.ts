import "server-only";
import { unstable_cache } from "next/cache";
import { db } from "./db";

/**
 * 검색 로봇 스위치(24 문서 8장 ② · 백엔드 B14) — 홈 정보의 "검색 엔진에 보이기"(home_public.search_open · 처음 값 = 막음).
 * robots.txt(app/robots.ts)와 모든 페이지의 robots 표시(app/layout.tsx)가 이 값 하나를 봐요.
 * 한 시간 동안 기억해 둬요(요청마다 DB에 묻지 않게 — 사람마다 다른 값이 아니라 기억해 둬도 돼요 · X1-05와 안 부딪힘).
 * 그래서 진짜 서버 빌드의 정적 화면(첫 화면 · 로그인 …)은 한 시간마다 새로 그려요(ISR — 그때 이 값만 다시 읽어요 · B16 한 달 계산표에 ISR 쓰기 수).
 * 홈이 준비 전이거나 DB에 못 닿으면 늘 막음.
 */
const read = unstable_cache(
  async (): Promise<boolean> => {
    try {
      const [h] = (await db()`select h.search_open, app.home_ok() as ready from app.home_public h limit 1`) as unknown as Record<string, unknown>[];
      return h?.ready === true && h.search_open === true;
    } catch {
      return false;
    }
  },
  ["home-search-open"],
  { revalidate: 3600 },
);

export async function searchOpen(): Promise<boolean> {
  try {
    return await read();
  } catch {
    return false;
  }
}
