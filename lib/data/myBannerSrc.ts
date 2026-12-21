import { DATA_SOURCE } from "@/lib/env";

/**
 * 손님이 자기 홈에 거는 배너 코드(`bannerCode`)에 넣을 내 배너 그림 주소(D10-B12 · 25 문서 6장 B12).
 * - 진짜 자료: 이 홈의 고정 길(`/api/my-banner` — 지금의 내 배너 그림으로 넘겨 줘요 · lib/server/myBanner.ts).
 *   화면이 받은 그림 주소는 잠깐 쓰는 주소일 수 있어서(공개 통의 고정 주소가 없는 홈) 코드에 넣으면 곧 깨져요.
 * - 가짜 자료: 화면이 받은 이 기기 안의 그림 주소 그대로(미리보기에서 줄여 보여 줘요 — 전과 같음).
 * 그림이 없으면(또는 아직 못 받았으면) null — 코드는 글자 링크가 돼요.
 */
export const MY_BANNER_PATH = "/api/my-banner";

export function myBannerSrc(origin: string, shownUrl: string | null): string | null {
  if (!shownUrl) return null;
  return DATA_SOURCE === "server" ? `${origin}${MY_BANNER_PATH}` : shownUrl;
}
