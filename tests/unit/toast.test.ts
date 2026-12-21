import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastQueue } from "@/components/common/toast/queue";
import { TOAST_SEC } from "@/lib/config/limits";

/** D4 3-9 · 11장 1 · 11번 — 알림은 한 번에 하나 · TOAST_SEC · 되돌리기 · 지우기 미루기 */
describe("알림 줄", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it(`${TOAST_SEC}초 뒤에 사라지고, 그때 뒷일(진짜로 지우기)을 해요`, () => {
    const q = new ToastQueue();
    const expire = vi.fn();
    q.show({ text: "A를 뺐어요", onUndo: () => undefined, onExpire: expire });
    expect(q.getState()?.text).toBe("A를 뺐어요");
    expect(q.getState()?.undoable).toBe(true);
    vi.advanceTimersByTime(TOAST_SEC * 1000 - 1);
    expect(expire).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(expire).toHaveBeenCalledTimes(1);
    expect(q.getState()).toBeNull();
  });

  it("[되돌리기]를 누르면 뒷일은 안 하고 되돌리기만 해요", () => {
    const q = new ToastQueue();
    const expire = vi.fn();
    const undo = vi.fn();
    q.show({ text: "A", onUndo: undo, onExpire: expire });
    q.undo();
    vi.advanceTimersByTime(TOAST_SEC * 2000);
    expect(undo).toHaveBeenCalledTimes(1);
    expect(expire).not.toHaveBeenCalled();
    expect(q.getState()).toBeNull();
  });

  it("한 번에 하나 — 새 알림이 옛것을 밀어내고, 밀려난 것은 그때 진짜로 지워요", () => {
    const q = new ToastQueue();
    const a = vi.fn();
    const b = vi.fn();
    q.show({ text: "A", onExpire: a });
    q.show({ text: "B", onExpire: b });
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).not.toHaveBeenCalled();
    expect(q.getState()?.text).toBe("B");
    // 밀려난 A의 되돌리기는 더는 안 돼요(B만 떠 있음)
    vi.advanceTimersByTime(TOAST_SEC * 1000);
    expect(b).toHaveBeenCalledTimes(1);
  });

  it("화면을 옮기면(flush) 바로 끝내요", () => {
    const q = new ToastQueue();
    const a = vi.fn();
    q.show({ text: "A", onExpire: a });
    q.flush();
    expect(a).toHaveBeenCalledTimes(1);
    expect(q.getState()).toBeNull();
    q.flush(); // 두 번 불러도 한 번만
    expect(a).toHaveBeenCalledTimes(1);
  });

  it("마우스를 올린 동안은 시간이 멈춰요", () => {
    const q = new ToastQueue();
    const a = vi.fn();
    q.show({ text: "A", onExpire: a });
    vi.advanceTimersByTime(1000);
    q.pause();
    vi.advanceTimersByTime(TOAST_SEC * 3000);
    expect(a).not.toHaveBeenCalled();
    q.resume();
    vi.advanceTimersByTime(TOAST_SEC * 1000 - 1000 - 1);
    expect(a).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(a).toHaveBeenCalledTimes(1);
  });

  it("뒷일 안에서 또 알림을 띄워도 빠뜨리지 않아요", () => {
    const q = new ToastQueue();
    const inner = vi.fn();
    q.show({ text: "A", onExpire: () => q.show({ text: "실패 알림", onExpire: inner }) });
    q.show({ text: "B" });
    expect(inner).toHaveBeenCalledTimes(1); // 끼어든 알림도 끝까지 처리
    expect(q.getState()?.text).toBe("B");
  });

  it("뒷일이 실패해도 다음 알림은 떠요", () => {
    const q = new ToastQueue();
    q.show({
      text: "A",
      onExpire: () => {
        throw new Error("x");
      },
    });
    expect(() => q.show({ text: "B" })).not.toThrow();
    expect(q.getState()?.text).toBe("B");
  });
});
