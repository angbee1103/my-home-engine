"use client";

/**
 * 홈 전체의 문 — 앱 틀(AppShell)이 모든 화면보다 먼저 물어요(D8 7-1 · 7-4 · X1-08).
 *
 * - 설치를 안 마쳤으면 〈설치를 마무리해 주세요〉, 주인 줄이 없으면 〈주인 계정에 문제가 있어요〉,
 *   서버에 못 닿으면 〈지금은 홈을 불러올 수 없어요〉를 **어느 주소에서나** 그려요(메뉴줄 · 아래 탭도 없이).
 * - 확인용 화면(/dev)은 늘 그대로 열려요(가짜 자료를 처음으로 되돌릴 수 있게).
 * - 진짜 서버에서는 같은 일을 서버(주소마다 먼저 도는 길)가 해요. 화면은 같은 답을 그릴 뿐이에요.
 * - 아직 답이 없을 때는 화면을 그대로 그려요(문이 "없음"으로 답해서 내용은 비어 있어요).
 */

import type { ReactNode } from "react";
import { install_state } from "@/lib/data";
import type { InstallState } from "@/lib/data/types";
import { useDoor } from "@/lib/data/useDoor";
import { SetupScreen } from "./SetupScreen";
import { isDoorNotReady } from "@/lib/data/server/remote";
import { BrokenScreen, NotReadyScreen, OfflineScreen } from "./StatusScreens";

export function useHomeGate(pathname: string | null): ReactNode | null {
  const q = useDoor<InstallState>("install_state", [], install_state);
  const dev = (pathname ?? "/").startsWith("/dev");
  if (dev) return null;
  // 시험용 홈: 아직 만들지 않은 서버 문이면 "못 닿음"이 아니라 "만드는 중"(백엔드를 만드는 동안만)
  if (q.isError && isDoorNotReady(q.error)) return <NotReadyScreen />;
  if (q.isError) return <OfflineScreen onRetry={() => void q.refetch()} busy={q.isFetching} />;
  const state = q.data?.ok ? q.data.data.state : "ready";
  if (state === "setup") return <SetupScreen />;
  if (state === "broken") return <BrokenScreen />;
  return null;
}
