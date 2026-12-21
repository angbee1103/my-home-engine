/**
 * 알림(토스트) 줄 — 화면과 떨어진 순수한 규칙이에요(D4 3-9 · 11장 1 · 11번).
 *
 * - 한 번에 하나만. 새 알림이 오면 옛 알림을 밀어내요.
 * - `TOAST_SEC` 동안 떠 있다가 사라져요. 사라질 때 `onExpire`를 불러요.
 *   → "휴지통에 안 가는 작은 것"(D4 3-1 나)은 이때 진짜로 지워요(알림이 떠 있는 동안은 미룸).
 * - 밀려나도 · 화면을 옮겨도(`flush`) 사라진 것과 같아요(= onExpire를 불러요).
 * - [되돌리기]를 누르면 `onUndo`만 부르고 `onExpire`는 부르지 않아요.
 * - 마우스를 올리거나 버튼에 초점이 있는 동안은 시간이 멈춰요(되돌리기를 누를 틈 — 화면 읽기 도구를 쓰는 사람도).
 */

import { TOAST_SEC } from "@/lib/config/limits";

export type ToastInput = {
  text: string;
  /** 있으면 [되돌리기] 버튼이 생겨요(지우기 알림에만) */
  onUndo?: () => void;
  /** 알림이 사라질 때(시간 · 밀려남 · 화면 옮김). 되돌리면 안 불려요 */
  onExpire?: () => void;
  /** 누른 자리 근처에 띄우고 싶을 때(위젯 · 댓글의 작은 지우기 — PC만) */
  anchor?: { x: number; y: number } | null;
};

export type ToastState = { id: number; text: string; undoable: boolean; anchor: { x: number; y: number } | null } | null;

type Current = ToastInput & { id: number };

export class ToastQueue {
  private cur: Current | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private left = 0;
  private startedAt = 0;
  private paused = false;
  private seq = 0;
  private listeners = new Set<() => void>();
  private snapshot: ToastState = null;

  constructor(private readonly ms = TOAST_SEC * 1000) {}

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };

  getState = (): ToastState => this.snapshot;

  /** 새 알림. 떠 있던 알림은 사라진 것으로 쳐요 */
  show(input: ToastInput): number {
    // 옛 알림의 뒷일(onExpire)이 또 알림을 띄워도 하나도 빠뜨리지 않게 다 끝내요
    while (this.cur) this.finish(true);
    const id = ++this.seq;
    this.cur = { ...input, id };
    this.left = this.ms;
    this.paused = false;
    this.start();
    this.emit();
    return id;
  }

  /** [되돌리기] */
  undo(): void {
    const c = this.cur;
    if (!c) return;
    this.clearTimer();
    this.cur = null;
    this.emit();
    c.onUndo?.();
  }

  /** 지금 떠 있는 알림을 바로 끝내요(화면 옮김 · 창 닫힘) */
  flush(): void {
    this.finish(true);
    this.emit();
  }

  /** 닫기(×) — 사라진 것과 같아요 */
  dismiss(): void {
    this.flush();
  }

  pause(): void {
    if (!this.cur || this.paused) return;
    this.paused = true;
    this.clearTimer();
    this.left -= Date.now() - this.startedAt;
  }

  resume(): void {
    if (!this.cur || !this.paused) return;
    this.paused = false;
    this.start();
  }

  private start(): void {
    this.clearTimer();
    this.startedAt = Date.now();
    this.timer = setTimeout(() => {
      this.finish(true);
      this.emit();
    }, Math.max(0, this.left));
  }

  private clearTimer(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private finish(expire: boolean): void {
    const c = this.cur;
    this.clearTimer();
    this.cur = null;
    if (c && expire) {
      try {
        c.onExpire?.();
      } catch {
        /* 한 알림의 뒷일이 실패해도 다음 알림은 떠야 해요 */
      }
    }
  }

  private emit(): void {
    const c = this.cur;
    this.snapshot = c ? { id: c.id, text: c.text, undoable: !!c.onUndo, anchor: c.anchor ?? null } : null;
    for (const fn of [...this.listeners]) fn();
  }
}
