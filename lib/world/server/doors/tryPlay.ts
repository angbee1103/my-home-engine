import "server-only";
import { NOT_FOUND, defineDoor, invalid } from "@/lib/server/door";
import { isIdLike } from "@/lib/server/ids";
import type { TryBase, TryChar } from "../../try/form";
import { done, isFail } from "../common";
import { tryBase, tryChar, tryMore } from "../tryPlay";
import { gmPeek } from "./lists";

/** 시험 플레이의 문(W9-⑤-나) — 셋 다 **읽기만** · 그 세계의 GM · 공동 GM만(Y212). 시험에서 한 일을 받는 쓰기 문은 없어요(P17) */
export const w_try_base = defineDoor<{ id: unknown; entries: boolean }, TryBase>({
  name: "w_try_base", mode: "read", reads: "server", open: "signed_in",
  input: (args) => ({ ok: true, value: { id: args[0], entries: args[1] !== false } }),
  run: async (ctx, { id, entries }) => {
    const w = await gmPeek(ctx, id);
    return isFail(w) ? w : done(await tryBase(ctx.tx, { id: w.id, status: w.status, sysName: (w.row.sys_name as string | null) || "" }, entries));
  },
});
/** 목록이 커서 나눠 받을 때의 나머지 */
export const w_try_more = defineDoor<{ id: unknown; from: number }, Pick<TryBase, "list" | "next">>({
  name: "w_try_more", mode: "read", reads: "server", open: "signed_in",
  input: (args) => (typeof args[1] === "number" && Number.isInteger(args[1]) && args[1] >= 0 && args[1] < 1_000_000 ? { ok: true, value: { id: args[0], from: args[1] } } : { ok: false, fail: invalid("from") }),
  run: async (ctx, { id, from }) => {
    const w = await gmPeek(ctx, id);
    return isFail(w) ? w : done(await tryMore(ctx.tx, w.id, from));
  },
});
/** 복사할 캐릭터 한 명 — 진행 중 · 쉬는 중인 세계만 */
export const w_try_char = defineDoor<{ id: unknown; char: string }, TryChar>({
  name: "w_try_char", mode: "read", reads: "server", open: "signed_in",
  input: (args) => (isIdLike(args[1]) ? { ok: true, value: { id: args[0], char: args[1] as string } } : { ok: false, fail: invalid("char") }),
  run: async (ctx, { id, char }) => {
    const w = await gmPeek(ctx, id);
    if (isFail(w)) return w;
    const c = w.status === "live" || w.status === "rest" ? await tryChar(ctx.tx, w.id, char, ctx.now) : null;
    return c ? done(c) : NOT_FOUND;
  },
});
