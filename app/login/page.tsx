import { Suspense } from "react";
import { LoginScreen } from "@/components/login/LoginScreen";

/**
 * 로그인(시안 13-1 · 13-2) — 앱 틀 없이 그려요(components/shell/AppShell.tsx의 CHROMELESS).
 * 페이지 제목은 화면이 정해요(useDocTitle — 여기 metadata에 적으면 Next가 늦게 덮어써요).
 * `?next=`(오려던 곳)를 읽어서 Suspense로 감싸요.
 */
export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginScreen />
    </Suspense>
  );
}
