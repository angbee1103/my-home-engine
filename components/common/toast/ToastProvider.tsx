"use client";

/**
 * 알림(토스트) — 맨 바깥 틀에 하나만 있어요. 어디서든 `useToast()`로 띄워요.
 *
 * - 자리: PC는 화면 아래 가운데(누른 자리를 주면 그 근처) · 모바일은 아래 탭 · 고르기 줄 위(가리지 않게 — D4 3-9).
 *   아래 탭이 생기면(F5) 그 높이를 CSS 변수 `--bottom-bar`에 넣어요.
 * - 화면 읽기 도구가 읽어요(role=status). 색만으로 뜻을 전하지 않아요.
 * - 화면을 옮기거나 창을 닫으면 떠 있던 알림을 끝내요 → 미뤄 둔 지우기가 그때 진짜로 돼요(D4 15장 B).
 */

import { usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ToastQueue, type ToastInput } from "./queue";
import { useTopModal } from "./useTopModal";
import styles from "./toast.module.css";

/** 화면 가장자리에서 띄울 거리(px — 알림 CSS의 16px과 같아요) */
const EDGE = 16;

export type ToastApi = {
  /** 알림 하나 */
  show: (input: ToastInput | string) => number;
  /** 떠 있는 알림을 바로 끝내요 */
  flush: () => void;
};

const ToastContext = createContext<ToastApi | null>(null);

/** 마우스처럼 올려 둘 수 있는 기기인가(폰 · 태블릿은 아님) */
function canHover(): boolean {
  try {
    return window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  } catch {
    return false;
  }
}

export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (!api) throw new Error("useToast는 ToastProvider 안에서만 써요");
  return api;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [queue] = useState(() => new ToastQueue());
  const [api] = useState<ToastApi>(() => ({
    show: (input) => queue.show(typeof input === "string" ? { text: input } : input),
    flush: () => queue.flush(),
  }));
  const state = useSyncExternalStore(queue.subscribe, queue.getState, () => null);
  const pathname = usePathname();

  // 화면을 옮기면 떠 있던 알림을 끝내요(미뤄 둔 지우기를 보냄)
  useEffect(() => {
    queue.flush();
  }, [pathname, queue]);

  // 창을 닫거나 다른 앱으로 넘어갈 때도(모바일은 pagehide가 마지막 기회예요)
  useEffect(() => {
    const onHide = () => queue.flush();
    window.addEventListener("pagehide", onHide);
    return () => window.removeEventListener("pagehide", onHide);
  }, [queue]);

  // 누른 자리에 뜬 알림이 화면 옆으로 넘치면 안쪽으로 당겨요(서랍 오른쪽 끝의 [×]처럼 — F18 ①에서 찾음 · [되돌리기]를 못 누르던 것)
  const boxRef = useRef<HTMLDivElement | null>(null);
  // 가운데 창이 열려 있으면 알림을 그 창 안에 그려요(창 뒤에 가리지 않고 [되돌리기]도 누를 수 있게 — useTopModal)
  const top = useTopModal();
  useLayoutEffect(() => {
    const el = boxRef.current;
    if (!el || !state?.anchor) return;
    el.style.marginLeft = "0px";
    const r = el.getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    let dx = 0;
    if (r.right > vw - EDGE) dx = vw - EDGE - r.right;
    if (r.left + dx < EDGE) dx = EDGE - r.left;
    el.style.marginLeft = `${Math.round(dx)}px`;
    // 창이 닫히며 알림이 창 밖으로 옮겨 그려지면(새 요소) 다시 재요
  }, [state, top]);

  const anchorStyle = state?.anchor
    ? ({ "--toast-x": `${Math.round(state.anchor.x)}px`, "--toast-y": `${Math.round(state.anchor.y)}px` } as CSSProperties)
    : undefined;

  const region = (
    <div className={styles.region} role="status" aria-live="polite" aria-atomic="true" data-toast-region>
        {state && (
          <div
            key={state.id}
            className={state.anchor ? `${styles.toast} ${styles.anchored}` : styles.toast}
            style={anchorStyle}
            ref={boxRef}
            data-testid="toast"
            onPointerEnter={(e) => {
              // 마우스를 올려 둔 동안만 멈춰요(손가락으로 누른 자리에 알림이 떠도 멈추지 않게)
              if (e.pointerType === "mouse" && canHover()) queue.pause();
            }}
            onPointerLeave={() => queue.resume()}
            onFocus={() => queue.pause()}
            onBlur={() => queue.resume()}
          >
            <span className={styles.text}>{state.text}</span>
            {state.undoable && (
              <button type="button" className={styles.undo} onClick={() => queue.undo()}>
                되돌리기
              </button>
            )}
          </div>
        )}
    </div>
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      {top ? createPortal(region, top) : region}
    </ToastContext.Provider>
  );
}
