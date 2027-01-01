"use client";
/** 플레이 카드가 보는 시계(W9-⑤-나) — 보통은 진짜 시각. 시험 플레이에서는 멈춘 시각 하나라 남은 시간이 안 줄고, [시간 보내기]를 눌러야 흘러요 */
import { createContext, useContext, useEffect, useRef, useState } from "react";

/** null = 진짜 시계 · 수 = 멈춘 시각(밀리초) */
export const PlayClock = createContext<number | null>(null);

/** 남은 시간(밀리초 · 1초마다) — 0이 되면 한 번 onEnd */
export function useLeftMs(ends: string | null, onEnd?: () => void): number | null {
  const still = useContext(PlayClock);
  const [tick, setTick] = useState(() => Date.now());
  const fired = useRef(false);
  const stopped = still !== null;
  useEffect(() => {
    if (!ends || stopped) return;
    const t = setInterval(() => setTick(Date.now()), 1000);
    return () => clearInterval(t);
  }, [ends, stopped]);
  const left = ends ? Math.max(0, Date.parse(ends) - (still ?? tick)) : null;
  useEffect(() => {
    if (left === 0 && !fired.current && onEnd) {
      fired.current = true;
      onEnd();
    }
  }, [left, onEnd]);
  return left;
}
