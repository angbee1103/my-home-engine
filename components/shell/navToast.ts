"use client";

/**
 * 화면을 옮긴 뒤에 띄울 알림 — 알림은 화면을 옮기면 끝나서(F2 · 지우기 미루기를 보내려고),
 * 옮기기 전에 띄우면 바로 사라져요. 맡겨 두는 곳은 components/common/toast/afterNav.ts예요(예: 로그아웃 → 홈).
 */

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { takeAfterNav } from "@/components/common/toast/afterNav";
import { useToast } from "@/components/common/toast/ToastProvider";

export { toastAfterNav } from "@/components/common/toast/afterNav";

/** 앱 틀이 한 번 불러요 — 주소가 바뀌면 맡겨 둔 알림을 띄워요(알림 틀이 옛 알림을 끝낸 다음에) */
export function useNavToast(): void {
  const pathname = usePathname();
  const toast = useToast();
  useEffect(() => {
    const input = takeAfterNav();
    if (!input) return;
    const id = window.setTimeout(() => toast.show(input), 0);
    return () => window.clearTimeout(id);
  }, [pathname, toast]);
}
