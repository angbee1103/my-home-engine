"use client";

/**
 * 창 — 모든 창이 이 하나를 써요(D4 3-13).
 *
 * - Esc · 바깥 누르기 · [취소]로 닫혀요. 쓰던 내용이 있는 창(keepOnOutside)은 바깥을 눌러도 안 닫혀요.
 * - 열려 있는 동안 초점이 창 밖으로 나가지 않아요(브라우저의 모달 창 — 창 밖은 눌리지도 읽히지도 않음).
 *   닫히면 초점이 창을 연 버튼으로 돌아가요.
 * - PC: 가운데 창. 누른 버튼(anchor)을 주면 그 바로 아래 작은 창(화면 끝에 걸리면 안쪽으로 · 아래가 모자라면 위로).
 * - 모바일(폭 640px 이하): 늘 아래에서 올라오는 창이에요.
 */

import { useEffect, useId, useLayoutEffect, useRef, type ReactNode } from "react";
import styles from "./dialog.module.css";

export type DialogProps = {
  open: boolean;
  /** Esc · 바깥 누르기 · [취소] */
  onClose: () => void;
  title: ReactNode;
  children?: ReactNode;
  /** 아래 버튼 줄 */
  footer?: ReactNode;
  /** 누른 버튼 — 주면 PC에서 그 아래 작은 창 */
  anchor?: HTMLElement | null;
  /** 묻는 창이면 alertdialog(화면 읽기 도구가 바로 읽어요) */
  alert?: boolean;
  /** 쓰던 내용이 있으면 바깥을 눌러도 안 닫혀요 */
  keepOnOutside?: boolean;
  /** 창이 열릴 때 초점을 줄 곳(없으면 창 안의 첫 칸 · 버튼) */
  initialFocus?: () => HTMLElement | null;
  /** 넓은 창 */
  wide?: boolean;
  /** 창 모양을 덧씌울 때(원본 보기의 어두운 창처럼) */
  className?: string;
  testId?: string;
};

const MOBILE = "(max-width: 640px)";
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
const GAP = 6;
const EDGE = 8;

/** 뒤 화면 멈춤을 풀어요 — 창 위에 연 창이 닫힌 것이면 아래 창이 아직 열려 있어서 그대로 둬요 */
function release(d: HTMLDialogElement | null) {
  if (![...document.querySelectorAll("dialog[open]")].some((x) => x !== d)) delete document.documentElement.dataset.dialogOpen;
}

export function Dialog({ open, onClose, title, children, footer, anchor, alert, keepOnOutside, initialFocus, wide, className, testId }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const returnTo = useRef<HTMLElement | null>(null);
  const downOnBackdrop = useRef(false);
  const titleId = useId();
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // 열고 닫기 — 열 때 그때 초점이 있던 곳을 기억했다가 닫힐 때 돌려줘요
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      returnTo.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      try {
        d.showModal();
      } catch {
        d.setAttribute("open", "");
      }
      document.documentElement.dataset.dialogOpen = "1";
      const first = initialFocus?.() ?? d.querySelector<HTMLElement>("[data-autofocus], input, select, textarea, button");
      first?.focus();
    } else if (!open && d.open) {
      d.close();
    }
  }, [open, initialFocus]);

  // 닫힌 뒤(어느 길로든) 초점 돌려주기
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    const onClosed = () => {
      release(d);
      const back = returnTo.current;
      returnTo.current = null;
      if (back && document.contains(back)) back.focus();
    };
    d.addEventListener("close", onClosed);
    return () => d.removeEventListener("close", onClosed);
  }, []);

  // 화면에서 사라질 때 열려 있었으면 닫아요
  useEffect(() => {
    const d = ref.current;
    return () => release(d);
  }, []);

  // 누른 버튼 아래 자리 잡기(PC만)
  useLayoutEffect(() => {
    const d = ref.current;
    if (!d || !open) return;
    const place = () => {
      if (!anchor || window.matchMedia(MOBILE).matches) {
        d.style.removeProperty("top");
        d.style.removeProperty("left");
        d.dataset.anchored = "0";
        return;
      }
      d.dataset.anchored = "1";
      const a = anchor.getBoundingClientRect();
      const w = d.offsetWidth;
      const h = d.offsetHeight;
      const vw = document.documentElement.clientWidth;
      const vh = window.innerHeight;
      const left = Math.min(Math.max(EDGE, a.left), vw - w - EDGE);
      const below = a.bottom + GAP;
      const top = below + h + EDGE <= vh ? below : Math.max(EDGE, a.top - GAP - h);
      d.style.left = `${Math.round(left)}px`;
      d.style.top = `${Math.round(top)}px`;
    };
    place();
    // 창이 실제로 열려 크기가 생긴 뒤(showModal은 이 자리 다음에 불려요)와 안쪽 크기가 바뀔 때 다시 자리 잡기 —
    // 처음 잰 높이가 0이면 화면 아래쪽 버튼에서 창이 화면 밖으로 밀려났어요(F8에서 찾음)
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(place) : null;
    ro?.observe(d);
    window.addEventListener("resize", place);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", place);
    };
  }, [open, anchor]);

  return (
    <dialog
      ref={ref}
      className={[styles.dialog, wide ? styles.wide : "", anchor ? styles.small : "", className ?? ""].join(" ")}
      role={alert ? "alertdialog" : undefined}
      aria-labelledby={titleId}
      data-testid={testId}
      onKeyDown={(e) => {
        // 초점이 창 밖(주소창 쪽 포함)으로 나가지 않게 처음 ↔ 끝을 이어요
        if (e.key !== "Tab") return;
        const items = Array.from(e.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.offsetParent !== null || el === document.activeElement);
        if (items.length === 0) return;
        const first = items[0]!;
        const last = items[items.length - 1]!;
        const active = document.activeElement;
        if (e.shiftKey && (active === first || !e.currentTarget.contains(active))) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && (active === last || !e.currentTarget.contains(active))) {
          e.preventDefault();
          first.focus();
        }
      }}
      onCancel={(e) => {
        // 창 안의 파일 고르기를 취소한 신호도 여기까지 올라와요 — 그건 이 창을 닫으라는 뜻이 아니에요
        if (e.target !== e.currentTarget) return;
        // Esc — 닫는 일은 부모가 정해요(open 값으로)
        e.preventDefault();
        onCloseRef.current();
      }}
      onPointerDown={(e) => {
        downOnBackdrop.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        // 바깥(어두운 바탕)을 누르고 뗀 것만 — 창 안에서 끌다가 밖에서 뗀 것은 안 닫아요
        const outside = e.target === e.currentTarget && downOnBackdrop.current;
        downOnBackdrop.current = false;
        if (outside && !keepOnOutside) onCloseRef.current();
      }}
    >
      {open && (
        <div className={styles.inner}>
          <h2 id={titleId} className={styles.title}>
            {title}
          </h2>
          {children !== undefined && <div className={styles.body}>{children}</div>}
          {footer && <div className={styles.footer}>{footer}</div>}
        </div>
      )}
    </dialog>
  );
}
