"use client";
import { useEffect, useState } from "react";
/** 지금 시각 — 1분마다만 바뀌어요([수정]이 24시간이 지나면 조용히 사라지게 · 마지막 답은 서버 시계예요) */
export function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);
  return now;
}
