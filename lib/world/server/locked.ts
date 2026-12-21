import "server-only";
import type { DoorCtx } from "@/lib/server/door";

/**
 * 이 요청에서 잠근 방(W5-②) — lockRun · lockRoom이 적어요. 내보내기 · 해금 알림 줄은 **잠근 방에만** 줄을 적어요
 * (잠그지 않은 방에 쓰면 다른 요청과 차례가 엇갈려 서로 기다리다 멈출 수 있어서 — D11 6장 "잠금의 차례")
 */
const LOCKED = new WeakMap<DoorCtx, Set<string>>();
export function noteLocked(ctx: DoorCtx, rooms: readonly string[]): void {
  const s = LOCKED.get(ctx) ?? new Set<string>();
  for (const r of rooms) s.add(r);
  LOCKED.set(ctx, s);
}
export const lockedRooms = (ctx: DoorCtx): ReadonlySet<string> => LOCKED.get(ctx) ?? new Set();
