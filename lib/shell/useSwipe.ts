"use client";

/**
 * 옆으로 밀어 넘기기(F17 — 배너 · D-day · 포스팅 사진 묶음) — 마우스 · 손가락 · 펜 공용(포인터 이벤트 · 00 문서 규칙 18).
 * 40px 넘게 옆으로 밀면 한 칸 넘겨요. 민 다음에 따라오는 "누르기"는 한 번 건너뛰어요(사진 절반 누르기가 겹쳐 두 번 넘어가지 않게).
 * 칸에는 touch-action: pan-y를 걸어서 위아래 굴리기는 그대로 돼요(CSS).
 */

import { useRef, type PointerEvent as RPointerEvent } from "react";

const MIN = 40;

export function useSwipe(onSwipe: (dir: -1 | 1) => void) {
  const start = useRef<{ x: number; y: number; id: number } | null>(null);
  const swiped = useRef(false);
  const handlers = {
    onPointerDown: (e: RPointerEvent) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      start.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
      swiped.current = false;
    },
    onPointerUp: (e: RPointerEvent) => {
      const s = start.current;
      start.current = null;
      if (!s || s.id !== e.pointerId) return;
      const dx = e.clientX - s.x;
      const dy = e.clientY - s.y;
      if (Math.abs(dx) > MIN && Math.abs(dx) > Math.abs(dy)) {
        swiped.current = true;
        onSwipe(dx < 0 ? 1 : -1);
      }
    },
    onPointerCancel: () => {
      start.current = null;
    },
  };
  /** 민 바로 뒤의 누르기는 건너뛰기 */
  const guard =
    (fn: () => void) =>
    (e?: { stopPropagation?: () => void }) => {
      if (swiped.current) {
        swiped.current = false;
        e?.stopPropagation?.();
        return;
      }
      fn();
    };
  /** 링크 누르기용: 방금 밀었으면 true(그리고 잊어요) */
  const consume = () => {
    const was = swiped.current;
    swiped.current = false;
    return was;
  };
  return { handlers, guard, consume };
}
