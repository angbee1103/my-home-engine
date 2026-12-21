import { db } from "@/lib/server/db";
import { myBannerResponse } from "@/lib/server/myBanner";
import { storage } from "@/lib/server/storage";

/**
 * 내 배너 그림의 고정 길(`GET /api/my-banner`) — 손님이 자기 홈에 거는 배너 코드의 그림 주소예요(D10-B12 · 정답지 Z34).
 * 누구나 · 쿠키 없음 · 인자 없음 · 지금의 내 배너 그림으로 넘겨 주기(307)만. 하는 일은 lib/server/myBanner.ts.
 * 가짜 자료 빌드(main 주소 · 보통의 미리보기)에서는 늘 404예요(DB가 없어요).
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  if (process.env.NEXT_PUBLIC_DATA_SOURCE !== "server") return new Response(null, { status: 404, headers: { "Cache-Control": "public, max-age=60, s-maxage=60" } });
  return myBannerResponse({ db, store: storage, now: new Date(), log: (e) => console.error("[my-banner]", e instanceof Error ? e.name : "error") });
}
