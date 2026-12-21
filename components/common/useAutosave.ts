"use client";

/**
 * 쓰는 동안 저절로 임시저장(D4 3-4 "쓰는 동안 저절로 · 방금 임시저장됨" · DRAFT_AUTOSAVE).
 *
 * - 바뀐 것이 있으면 마지막으로 친 뒤 idleSec 뒤에 저장해요. 계속 치고 있어도 maxSec마다 한 번은 저장해요.
 * - 화면을 떠날 때(다른 화면으로 · 창 닫기 · 앱 내리기) 바뀐 것이 남아 있으면 한 번 더 저장해요.
 * - paused인 동안(〈쓰던 글이 있어요〉 줄에서 아직 고르지 않음 · 올리는 중)은 저장하지 않아요 —
 *   고르기 전에 저절로 저장하면 예전에 쓰던 글을 덮어써 버려서요.
 * - 저장은 문(draft_save)이 해요. 서버에 못 닿으면 다음 차례에 다시 해요(알림은 [임시저장]을 눌렀을 때만).
 */

import { useEffect, useRef } from "react";
import { DRAFT_AUTOSAVE } from "@/lib/config/limits";

export function useAutosave(snapshot: string, save: () => Promise<boolean>, paused: boolean): { markSaved: () => void; stop: () => void } {
  const savedSnap = useRef(snapshot);
  const stopped = useRef(false);
  const firstDirtyAt = useRef<number | null>(null);
  const saveRef = useRef(save);
  const snapRef = useRef(snapshot);
  const pausedRef = useRef(paused);

  useEffect(() => {
    saveRef.current = save;
    snapRef.current = snapshot;
    pausedRef.current = paused;
  });

  useEffect(() => {
    if (paused || snapshot === savedSnap.current) {
      if (snapshot === savedSnap.current) firstDirtyAt.current = null;
      return;
    }
    const now = Date.now();
    firstDirtyAt.current ??= now;
    const idle = DRAFT_AUTOSAVE.idleSec * 1000;
    const untilMax = Math.max(0, firstDirtyAt.current + DRAFT_AUTOSAVE.maxSec * 1000 - now);
    const id = window.setTimeout(() => {
      if (stopped.current) return;
      const snap = snapRef.current;
      void saveRef.current().then((ok) => {
        if (!ok) return;
        savedSnap.current = snap;
        firstDirtyAt.current = null;
      });
    }, Math.min(idle, untilMax));
    return () => window.clearTimeout(id);
  }, [snapshot, paused]);

  // 떠날 때 한 번 더(바뀐 것이 남아 있으면)
  useEffect(() => {
    const flush = () => {
      if (stopped.current || pausedRef.current || snapRef.current === savedSnap.current) return;
      savedSnap.current = snapRef.current;
      void saveRef.current();
    };
    const onHide = () => {
      if (document.visibilityState === "hidden") flush();
    };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onHide);
      flush(); // 다른 화면으로 옮김(같은 앱 안)
    };
  }, []);

  return {
    /** [임시저장] · [올리기] 뒤 — 지금 모습을 "저장됨"으로 */
    markSaved: () => {
      savedSnap.current = snapRef.current;
      firstDirtyAt.current = null;
    },
    /** 올린 뒤 · 고친 내용을 저장한 뒤 — 더는 저장하지 않아요(떠날 때 쓰던 글이 되살아나지 않게) */
    stop: () => {
      stopped.current = true;
    },
  };
}
