"use client";

import { useEffect } from "react";

/**
 * 서비스 워커 등록(public/sw.js) — 안드로이드 삼성 인터넷이 "홈 화면에 추가"를 앱으로 설치하려면 필요해요.
 * - 배포한 판에서만(개발 서버는 고칠 때마다 다시 그려서 헷갈리지 않게) · https 또는 이 컴퓨터 주소에서만 돼요.
 * - 등록이 안 돼도 홈은 그대로 돌아요(조용히 넘어가요).
 */
export function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {});
  }, []);
  return null;
}
