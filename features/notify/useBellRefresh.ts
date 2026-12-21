"use client";

/**
 * 종 모양 숫자가 **저절로 늘기**(백엔드 B13 · 25 문서 3장 · 24 문서 R7 — 몇 초마다 묻지 않아요).
 *
 * 종 숫자(notify_count)와 열려 있는 알림 창(notify_list)을 다시 받는 때는 셋뿐이에요:
 * ① 이 기기에 기기 알림이 오면 — 서비스 워커(public/sw.js)가 열려 있는 홈 화면에 신호만 보내요(내용은 안 실음)
 * ② 화면으로 돌아오면(다른 탭 · 앱에 있다가 이 탭이 다시 보이면)
 * ③ 켜 둔 탭이 보이는 동안 NOTI_POLL마다 한 번(켜 둔 탭 1시간 = 4번 — 24 문서 5-1 "켜 둔 탭" 예산)
 * 숨겨진 탭(다른 탭 · 화면 꺼짐)에서는 묻지 않아요. 로그인한 사람(종 모양이 있는 사람)에게만 — NotifyHost가 불러요.
 */

import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { NOTI_POLL } from "@/lib/config/limits";

const DOORS = new Set(["notify_count", "notify_list"]);

export function useBellRefresh(on: boolean): void {
  const qc = useQueryClient();
  useEffect(() => {
    if (!on || typeof window === "undefined") return;
    const again = () => void qc.invalidateQueries({ predicate: (q) => q.queryKey[0] === "door" && DOORS.has(String(q.queryKey[2])) }).catch(() => undefined);
    let last = Date.now();
    const visible = () => document.visibilityState === "visible";
    const onShow = () => {
      if (!visible()) return;
      last = Date.now();
      again();
    };
    const tick = window.setInterval(() => {
      if (visible() && Date.now() - last >= NOTI_POLL.minutes * 60_000 - 1000) {
        last = Date.now();
        again();
      }
    }, 60_000);
    const onMessage = (e: MessageEvent) => {
      if ((e.data as { type?: unknown } | null)?.type === "v2-notify") {
        last = Date.now();
        again();
      }
    };
    document.addEventListener("visibilitychange", onShow);
    const sw = "serviceWorker" in navigator ? navigator.serviceWorker : null;
    sw?.addEventListener("message", onMessage);
    return () => {
      window.clearInterval(tick);
      document.removeEventListener("visibilitychange", onShow);
      sw?.removeEventListener("message", onMessage);
    };
  }, [on, qc]);
}
