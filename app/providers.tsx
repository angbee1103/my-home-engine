"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import dynamic from "next/dynamic";
import { useEffect, useState, type ReactNode } from "react";
import { subscribeSession } from "@/lib/data/session";
import { DeleteProvider } from "@/components/common/delete/DeleteProvider";
import { ToastProvider } from "@/components/common/toast/ToastProvider";
import { AppShell } from "@/components/shell/AppShell";
import { ServiceWorker } from "@/components/shell/ServiceWorker";
import { ThemeProvider } from "@/components/shell/ThemeProvider";

/**
 * 보는 사람 바꾸기 도구 — 가짜 자료일 때만 불러요(23 문서 6장 ①).
 * 조건을 이 자리에 바로 써야 진짜 자료 빌드에서 도구 코드가 통째로 빠져요(scripts/check-prod-strip.mjs가 확인).
 */
const ViewerSwitch =
  process.env.NEXT_PUBLIC_DATA_SOURCE !== "server"
    ? dynamic(() => import("@/dev/viewer-switch/ViewerSwitch").then((m) => m.ViewerSwitch), { ssr: false })
    : () => null;

/**
 * 자료 캐시(TanStack Query) — 홈 전체가 하나를 같이 써요.
 * - 같은 자료를 짧은 사이에 다시 부르지 않게 잠깐 기억해요(기억은 메모리에만 — 저장소에 남기지 않음).
 * - 로그아웃 · 보는 사람 바꾸기 때 이 캐시를 통째로 비워요(X1-80).
 * 알림(토스트) · 지우기 묻는 창도 여기 하나씩만 있어요(F2 공통 부품 — 화면을 옮겨도 그대로).
 * 테마 입히기 · 브금 플레이어(하나) · 클릭 효과음 · 앱 틀(메뉴줄 · 아래 탭)도 여기 하나씩이에요(F5).
 */
export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            refetchOnWindowFocus: false,
            retry: 1,
          },
        },
      }),
  );

  useEffect(() => subscribeSession(() => client.clear()), [client]);

  return (
    <QueryClientProvider client={client}>
      <ToastProvider>
        <DeleteProvider>
          <ThemeProvider>
            <AppShell>{children}</AppShell>
            <ViewerSwitch />
            <ServiceWorker />
          </ThemeProvider>
        </DeleteProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
}
