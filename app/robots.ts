import type { MetadataRoute } from "next";
import { homeSearchOpen, robotsTxt } from "@/lib/shell/robots";

/**
 * robots.txt(24 문서 8장 ② · 백엔드 B14) — 처음 값 = 모든 검색 로봇 막음. 홈 정보의 "검색 엔진에 보이기"를 켜면 열어요
 * (제어판 · 로그인 · 서버 길은 늘 막음). 한 시간마다 새로 만들어요(요청마다 DB에 묻지 않게).
 */
export const revalidate = 3600;

export default async function robots(): Promise<MetadataRoute.Robots> {
  return robotsTxt(await homeSearchOpen());
}
