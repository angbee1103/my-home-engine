import "server-only";
import type { DoorCtx } from "../door";
import { originOf } from "../push/send";
import { maybeRunDaily } from "./run";

/**
 * 날마다 도는 일의 예비 길을 문에 끼워요(B14 · D8 6-2 "누가 홈을 열었는데 밀려 있으면 그때 뒤에서 한 번").
 * 답을 보낸 뒤에(ctx.later) 살펴서, 홈을 여는 사람은 기다리지 않아요. 밀리지 않았으면 물음 하나(또는 0)로 끝나요.
 *
 * 시험(vitest)에서는 처음에 꺼져 있어요 — 다른 시험이 홈을 열 때마다 정리가 끼어들지 않게. 날마다 도는 일의 시험만 켜요.
 */
let enabled = !process.env.VITEST;
export function _setDailyFallbackForTests(on: boolean): void {
  enabled = on;
}

export function queueDailyFallback(ctx: Pick<DoorCtx, "later" | "headers" | "store">): void {
  if (!enabled) return;
  const origin = originOf(ctx.headers);
  ctx.later(async (db) => {
    await maybeRunDaily({ db, store: ctx.store, origin });
  });
}
