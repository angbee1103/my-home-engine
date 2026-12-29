"use client";
import { useEffect, useState } from "react";
import { LIST_VIEW } from "@/lib/world/limits";

/** 적기를 멈춘 뒤의 값 — 찾기 칸이 글자마다 서버에 묻지 않게 */
export function useLater<T>(v: T): T {
  const [late, setLate] = useState(v);
  useEffect(() => {
    const t = setTimeout(() => setLate(v), LIST_VIEW.wait);
    return () => clearTimeout(t);
  }, [v]);
  return late;
}
