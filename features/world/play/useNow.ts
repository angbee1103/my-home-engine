"use client";
import { useEffect, useState } from "react";
/** 지금 시각 — 1분마다만(남은 시간을 보여 주는 창은 더 자주 — every) 바뀌어요([수정]이 24시간이 지나면 조용히 사라지게 · 마지막 답은 서버 시계예요) */
export function useNow(every = 60_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), every);
    return () => clearInterval(t);
  }, [every]);
  return now;
}
