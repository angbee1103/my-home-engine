"use client";

/** 상자의 폭(px)을 재요 — 그리드 줄 맞춤 · 띠의 넓이 셈. 처음에는 0(그리기 전) */

import { useCallback, useEffect, useRef, useState } from "react";

export function useSize<T extends HTMLElement>(): [(el: T | null) => void, { w: number; h: number }] {
  const [size, setSize] = useState({ w: 0, h: 0 });
  const obs = useRef<ResizeObserver | null>(null);
  const ref = useCallback((el: T | null) => {
    obs.current?.disconnect();
    obs.current = null;
    if (!el) return;
    const read = () => {
      const r = el.getBoundingClientRect();
      setSize((s) => (Math.round(r.width) === s.w && Math.round(r.height) === s.h ? s : { w: Math.round(r.width), h: Math.round(r.height) }));
    };
    read();
    if (typeof ResizeObserver !== "undefined") {
      obs.current = new ResizeObserver(read);
      obs.current.observe(el);
    }
  }, []);
  useEffect(() => () => obs.current?.disconnect(), []);
  return [ref, size];
}
