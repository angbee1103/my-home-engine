"use client";
import { useEffect } from "react";
import { w_due } from "@/lib/world/data";
import { DUE } from "@/lib/world/limits";

/**
 * 끝난 제작 · 수확의 알림을 서버가 내게 해요(W7-① · D11-W7-1 2장 ③) — 때맞춰 깨우는 길(W7-③) 전까지는 누구든 세계를 열 때 · 보고 있는 동안 가끔.
 * 로그인하지 않은 사람 · 제작과 키우기를 끈 세계에서는 안 불러요. 답은 비어 있어서 화면은 아무것도 안 바뀌어요(내 것은 시스템 탭의 딱지로).
 */
export function useDue(on: boolean, world: string): void {
  useEffect(() => {
    if (!on || !world) return;
    let last = 0;
    const tell = () => {
      if (document.visibilityState !== "visible" || Date.now() - last < 60_000) return;
      last = Date.now();
      void w_due(world).catch(() => undefined);
    };
    tell();
    const t = setInterval(tell, DUE.everyMin * 60_000);
    document.addEventListener("visibilitychange", tell);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", tell);
    };
  }, [on, world]);
}
