"use client";

/**
 * 화면을 그리다 오류가 났을 때(D8 7-4) — 앱 틀(메뉴줄 · 브금)은 그대로 두고 그 화면 자리만 〈문제가 생겼어요〉로 바꿔요.
 * [다시 시도]는 그 화면만 다시 그려요(reset). 오류 글은 보이지 않아요.
 */

import { CrashScreen } from "@/components/doors/CrashScreen";
import { useDocTitle } from "@/lib/shell/title";
import { CRASH } from "@/lib/text/login";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useDocTitle(CRASH.title);
  return <CrashScreen error={error} digest={error.digest} onRetry={reset} />;
}
