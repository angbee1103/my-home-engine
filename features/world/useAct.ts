"use client";
/** 세계의 "바로 하는 일" 하나 — 문을 부르고 · 알림을 띄우고 · 화면의 자료를 다시 받아요. 안 된 까닭은 쉬운 말로 */
import { useCallback } from "react";
import { useToast } from "@/components/common/toast/ToastProvider";
import type { Result } from "@/lib/data/types";
import { useRefreshDoors } from "@/lib/data/useDoor";
import { WT, whyText } from "@/lib/world/text";

export const reasonOf = (r: Result<unknown>): string | undefined => (r.ok ? undefined : r.reason);

export function useAct() {
  const toast = useToast();
  const refresh = useRefreshDoors();
  return useCallback(
    async <T,>(run: () => Promise<Result<T>>, done: string, fail: string = WT.failed): Promise<boolean> => {
      let r: Result<T> | null = null;
      try {
        r = await run();
      } catch {
        r = null;
      }
      // 안 된 까닭이 "그사이 바뀜"이면 화면도 새로 받아야 맞아요
      await refresh();
      toast.show(r?.ok ? done : whyText(r ? reasonOf(r) : undefined, fail));
      return !!r?.ok;
    },
    [toast, refresh],
  );
}
