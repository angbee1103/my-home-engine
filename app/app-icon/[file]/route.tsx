import { ImageResponse } from "next/og";
import { ALL_ICONS, ENGINE_ICON } from "@/lib/shell/engineIcon";

/**
 * 홈 화면 앱 아이콘(PNG) — 웹 앱 설명서(app/manifest.ts)가 가리켜요.
 * 빌드할 때 한 번 그려 두는 그림이라 요청마다 서버가 돌지 않아요(force-static).
 * 누구나 받는 꾸밈 그림이에요(홈의 내용 · 사람과 상관없는 엔진 그림 하나).
 */
export const dynamic = "force-static";
export const dynamicParams = false;

export function generateStaticParams() {
  return ALL_ICONS.map((i) => ({ file: i.file }));
}

export async function GET(_req: Request, ctx: { params: Promise<{ file: string }> }): Promise<Response> {
  const { file } = await ctx.params;
  const icon = ALL_ICONS.find((i) => i.file === file);
  if (!icon) return new Response("not found", { status: 404 });
  const mark = Math.round(icon.size * (1 - icon.pad * 2));
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: ENGINE_ICON.paper }}>
        {/* app/icon.svg와 같은 창 그림 */}
        <svg width={mark} height={mark} viewBox="0 0 32 32">
          <rect x="3" y="6" width="26" height="21" fill={ENGINE_ICON.paper} stroke={ENGINE_ICON.ink} strokeWidth="2" />
          <path d="M3 11h26" stroke={ENGINE_ICON.ink} strokeWidth="2" />
          <rect x="6" y="14" width="8" height="10" fill={ENGINE_ICON.accent} />
        </svg>
      </div>
    ),
    { width: icon.size, height: icon.size },
  );
}
