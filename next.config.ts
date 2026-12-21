import type { NextConfig } from "next";
import { liveOrigins, securityHeaders, storageOrigins } from "./lib/security/headers";

const isDev = process.env.NODE_ENV !== "production";

const nextConfig: NextConfig = {
  /** 진짜 자료 빌드 점검(scripts/check-prod-strip.mjs)은 다른 폴더에 빌드해요 */
  distDir: process.env.NEXT_DIST_DIR || ".next",
  reactStrictMode: true,
  poweredByHeader: false,
  /** 홈 화면 아이콘의 첫 글자(B13 · lib/server/appIcon.tsx)가 읽는 한글 글꼴 파일 — 서버 함수에 같이 실어요 */
  outputFileTracingIncludes: {
    "/api/app-icon/[file]": ["./node_modules/@fontsource/noto-sans-kr/files/noto-sans-kr-korean-700-normal.woff"],
  },
  /** 브라우저가 옛 이름 /favicon.ico로도 아이콘을 찾아요(뒤로 가기 뒤 등) — 같은 그림(app/icon.svg)을 줘서 "없음" 오류가 안 나게 */
  async rewrites() {
    return [{ source: "/favicon.ico", destination: "/icon.svg" }];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        // 사진 저장소의 주소(B5)는 빌드할 때의 환경 값으로(값이 없으면 넣지 않아요)
        headers: securityHeaders(isDev, storageOrigins({ R2_ACCOUNT_ID: process.env.R2_ACCOUNT_ID, R2_ENDPOINT: process.env.R2_ENDPOINT, R2_PUBLIC_URL: process.env.R2_PUBLIC_URL }),
          // 세계형 실시간(W2-②) — 값을 넣은 홈에서만 그 Supabase 주소 하나
          liveOrigins({ SUPABASE_URL: process.env.SUPABASE_URL, POSTGRES_URL: process.env.POSTGRES_URL, SUPABASE_PUBLISHABLE_KEY: process.env.SUPABASE_PUBLISHABLE_KEY })),
      },
      // 탭 아이콘(app/icon.svg) — 주소에 그림의 지문이 붙어서(?icon.…) 바뀌면 주소도 바뀌어요. 옮길 때마다 다시 묻지 않게 하루 기억(B16 · Vercel 요청 수)
      {
        source: "/icon.svg",
        headers: [{ key: "Cache-Control", value: "public, max-age=86400" }],
      },
      // 서비스 워커는 늘 새로 받게(고친 판이 바로 퍼지게) — public/sw.js
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
        ],
      },
    ];
  },
};

export default nextConfig;
