"use client";
/** 칸의 크기(px) — 지도의 보는 칸처럼 크기에 따라 셈이 달라지는 곳(창 크기 · 폰 돌리기에 따라 다시 셈) */
import { useEffect, useState } from "react";
import type { Box } from "@/lib/world/mapView";

export function useBox(el: HTMLElement | null): Box {
  const [box, setBox] = useState<Box>({ w: 0, h: 0 });
  useEffect(() => {
    if (!el) return;
    const read = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      setBox((b) => (b.w === w && b.h === h ? b : { w, h }));
    };
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return box;
}
