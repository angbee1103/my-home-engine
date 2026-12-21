import type { MetadataRoute } from "next";
import { PHASE_PRODUCTION_BUILD } from "next/constants";
import { ENGINE_NAME } from "@/lib/config/keys";
import { APP_ICONS, ENGINE_ICON } from "@/lib/shell/engineIcon";

/**
 * 웹 앱 설명서(manifest) — "홈 화면에 추가"한 아이콘을 **앱으로**(브라우저 툴바 없이) 열게 해요.
 *
 * - 아이폰 · 아이패드(iPadOS 16.4 ~ 18): display: standalone만 있으면 앱으로 열려요(F23 2.5번). 아이콘 아래 이름 · 아이콘은
 *   화면의 HomeHead가 홈 정보로 정해요(apple-mobile-web-app-title · apple-touch-icon).
 * - 안드로이드의 크롬 · 삼성 인터넷: 이름 · 192px과 512px PNG 아이콘 · 시작 주소 · display가 다 있어야 앱으로 설치돼요.
 *   삼성 인터넷은 서비스 워커도 봐요 → public/sw.js · components/shell/ServiceWorker.tsx.
 * - **진짜 서버(B13)**: 이름 = 홈 정보의 "앱 이름"(없으면 홈 이름) · 아이콘 = 홈 정보의 홈 화면 아이콘(/api/app-icon/… — lib/server/appIcon.tsx).
 *   홈이 준비 전이면 엔진 이름 · 엔진 아이콘. 만들어 둔 것을 내주고(요청마다 DB에 묻지 않게) **홈 이름 · 아이콘 · 대표 테마 색을 바꾸거나
 *   설치를 마치면 그 문이 바로 새로 만들게 해요**(lib/server/appManifest.ts — 안 그러면 설치 전에 만든 엔진 이름이 한 번 더 나가요).
 *   10분(revalidate)은 그 부르기가 실패했을 때의 예비예요. 새로 만들다 DB에 못 닿으면 오류로 끝내서 **앞에 만든 것을 그대로** 써요
 *   (엔진 이름으로 덮어쓰지 않게 · 빌드할 때만 엔진 이름으로 넘어가요).
 *   가짜 자료(main 주소)는 지금처럼 엔진 이름 · 엔진 아이콘이에요(홈 설정이 이 브라우저 안에만 있어서 서버가 몰라요).
 * - id는 넣지 않아요(나중에 바꾸면 다른 앱으로 보여 알림을 다시 켜야 해요 — 주소 "/"가 그 자리).
 */
export const revalidate = 600;

async function homeApp(): Promise<{ name: string; iconV: string } | null> {
  if (process.env.NEXT_PUBLIC_DATA_SOURCE !== "server") return null;
  try {
    const [{ db }, { manifestApp }] = await Promise.all([import("@/lib/server/db"), import("@/lib/server/appIcon")]);
    return await manifestApp(db());
  } catch (err) {
    if (process.env.NEXT_PHASE === PHASE_PRODUCTION_BUILD) return null;
    throw new Error("manifest: 홈 정보를 읽지 못했어요", { cause: err instanceof Error ? err.name : "error" });
  }
}

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const app = await homeApp();
  const src = (file: string) => (app ? `/api/app-icon/${file}?v=${app.iconV}` : `/app-icon/${file}`);
  return {
    name: app?.name ?? ENGINE_NAME,
    short_name: app?.name ?? ENGINE_NAME,
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: ENGINE_ICON.paper,
    icons: APP_ICONS.map((i) => ({ src: src(i.file), sizes: `${i.size}x${i.size}`, type: "image/png", purpose: i.purpose })),
  };
}
