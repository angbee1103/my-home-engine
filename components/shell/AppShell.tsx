"use client";

/**
 * 맨 바깥 틀(F5) — 메뉴줄(PC) · 머리줄과 아래 탭(모바일) 안에 모든 화면이 들어가요.
 * 다른 테마를 구경하는 동안에도 띠를 띄우지 않아요(2026-12-01 19:40 — 테마 ▾ · 테마 위젯으로 바로 돌아갈 수 있어서).
 *
 * - 틀은 app/layout.tsx에 하나라서 화면을 옮겨도 다시 만들지 않아요(브금 · 메뉴 상태가 안 끊김 — D4 11장 15번).
 * - 로그인 쪽 화면(F6)과 확인용 화면(/dev)은 틀 없이 그려요(시안 13-1 · 13-2는 메뉴줄이 없어요).
 * - 홈이 열리지 않을 때(설치 전 · 주인 줄 없음 · 서버에 못 닿음)는 어느 주소든 그 한 화면만 그려요(components/doors — F6).
 * - 모바일에서 아래 탭이 있는 동안 html[data-tabs="1"] — 알림 · 본문이 탭에 가리지 않게(app/globals.css).
 * - 폰에서 화면 자판이 올라와 있는 동안 아래 탭은 숨어요(html[data-kb-open="1"] — lib/shell/useKeyboardOpen).
 * - 위젯 서랍(F16 · features/widgets/drawer)도 틀 안에 하나예요.
 * - 커서 이펙트(F19 ② · components/effects)도 틀 안에 하나 — 테마의 "홈만 / 어디서나"를 따라요.
 * - 알림 창 · 알림 설정 창(F22 · features/notify)도 틀 안에 하나씩 — 메뉴줄 · 모바일 머리줄 · 내 정보가 같은 창을 열어요.
 */

import { usePathname } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { useHomeGate } from "@/components/doors/useHomeGate";
import { isWritePath } from "@/lib/routes";
import { GlobalCursor } from "@/components/effects/ThemeEffects";
import { DrawerPanel } from "@/features/widgets/drawer/DrawerPanel";
import { DrawerProvider } from "@/features/widgets/drawer/DrawerProvider";
import { NotifyHost } from "@/features/notify/NotifyHost";
import { useKeyboardOpen } from "@/lib/shell/useKeyboardOpen";
import { BottomTabs, MobileTop } from "./MobileChrome";
import { Menubar } from "./Menubar";
import { useNavToast } from "./navToast";
import styles from "./shell.module.css";

/** 틀 없이 그리는 주소(앞부분) */
const CHROMELESS = ["/dev", "/login", "/join", "/reset", "/invite"];

export function hasChrome(pathname: string | null): boolean {
  const p = pathname ?? "/";
  return !CHROMELESS.some((x) => p === x || p.startsWith(`${x}/`));
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const gate = useHomeGate(pathname);
  const chrome = hasChrome(pathname) && !gate;
  // 글쓰기 · 고치기: 폰에서는 머리줄 · 아래 탭을 숨겨요(시안 2-6 — 화면 맨 위에 × · 임시저장 · [다음]) · PC는 메뉴줄 그대로
  const focus = chrome && isWritePath(pathname);
  useNavToast();
  useKeyboardOpen();

  useEffect(() => {
    const root = document.documentElement;
    if (chrome && !focus) root.dataset.tabs = "1";
    else delete root.dataset.tabs;
    if (focus) root.dataset.focus = "1";
    else delete root.dataset.focus;
  }, [chrome, focus]);

  // 설치 전 · 주인 줄 없음 · 서버에 못 닿음 — 어느 주소든 그 한 화면(F6 · D8 7-1 · 7-4)
  if (gate) return <>{gate}</>;
  if (!chrome) return <>{children}</>;
  // 위젯 서랍(F16)은 틀 안에 하나 — 화면을 옮겨도 편집 중인 배치가 남아요(서랍은 홈에서만 열려요)
  return (
    <DrawerProvider>
      <div className={styles.shell}>
        <Menubar />
        <MobileTop />
        <div className={styles.main}>{children}</div>
        <BottomTabs />
      </div>
      <DrawerPanel />
      <NotifyHost />
      <GlobalCursor />
    </DrawerProvider>
  );
}
