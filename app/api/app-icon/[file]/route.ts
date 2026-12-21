import { appIconResponse } from "@/lib/server/appIcon";
import { db } from "@/lib/server/db";
import { storage } from "@/lib/server/storage";
import { ALL_ICONS } from "@/lib/shell/engineIcon";

/**
 * 홈 화면 아이콘(`GET /api/app-icon/<192.png · 512.png · maskable-512.png>`) — 웹 앱 설명서(app/manifest.ts)가 가리켜요(B13 · 정답지 Z40).
 * 누구나 · 쿠키 없음 · 홈 정보의 홈 화면 아이콘만 그려요(하는 일은 lib/server/appIcon.tsx). 가짜 자료 빌드에서는 엔진 아이콘 그림으로 넘겨 줘요.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ file: string }> }): Promise<Response> {
  const { file } = await ctx.params;
  if (process.env.NEXT_PUBLIC_DATA_SOURCE !== "server") {
    const ok = ALL_ICONS.some((i) => i.file === file);
    return new Response(null, ok ? { status: 307, headers: { Location: `/app-icon/${file}`, "Cache-Control": "public, max-age=300, s-maxage=600" } } : { status: 404 });
  }
  return appIconResponse(file, { db, store: storage, log: (e) => console.error("[app-icon]", e instanceof Error ? e.name : "error") });
}
