"use client";

/**
 * 저장 · 올리기가 서버에 못 닿았을 때(D8 7-4 셋째 줄) — 쓰던 내용은 그대로 두고 알림 〈저장하지 못했어요 · 다시 해 주세요〉.
 *
 * 쓰는 법: `const guard = useSaveGuard(); const res = await guard(() => post_create(...)); if (!res) return;`
 * - 문이 답을 주면(되거나 · 고칠 곳 · 막힘) 그 답을 그대로 돌려줘요 — 화면이 평소처럼 그려요.
 * - 문이 오류를 던지면(못 닿음) null + 알림. 화면은 칸을 비우지 말고 그대로 둬요.
 * F7부터 글쓰기 · 댓글 · 설정 저장은 모두 이것을 거쳐요.
 */

import { useCallback } from "react";
import { SAVE_FAILED } from "@/lib/text/login";
import { useToast } from "./ToastProvider";

export function useSaveGuard() {
  const toast = useToast();
  return useCallback(
    async <T,>(fn: () => Promise<T>): Promise<T | null> => {
      try {
        return await fn();
      } catch {
        toast.show(SAVE_FAILED);
        return null;
      }
    },
    [toast],
  );
}
