import "server-only";
import { defineDoor, invalid } from "@/lib/server/door";
import { worldCan } from "../../can";
import type { PasteAsk, PasteLook } from "../../lists/pasteRun";
import { done, isFail, lockWorld, onceDoor, refuse, type Raw } from "../common";
import { planPaste, readAsk, undoPaste, writePaste, type PasteUndone } from "../paste";
import { gmPeek } from "./lists";

/**
 * 표 붙여넣기 · 되돌리기의 문(W9-②-다 · D6b 13장) — **그 세계의 GM · 공동 GM만**(Y196). 되돌리기는 자기가 넣은 것만(P18).
 *
 * 적힌 글자 그대로 받아서 서버가 다시 읽어요 — 화면이 읽은 값은 안 믿어요. 못 읽은 칸이 하나라도 있으면 아무것도 안 들어가요(화면은 고칠 줄을 빼고 보내요).
 * 세계 줄을 잠그고 해서, 두 GM이 같이 넣어도 이름이 겹치거나 한도를 넘지 않아요.
 */
type In = { id: unknown; ask: PasteAsk; key?: unknown };
export type PasteDone = { saved: true; n: number; until: string } | { saved: false; look: PasteLook };

/** [확인] — 줄마다 무엇이 되는지만. 아무것도 안 바꿔요 */
export const w_paste_look = defineDoor<In, PasteLook>({
  name: "w_paste_look",
  mode: "read",
  reads: "server",
  open: "signed_in",
  input: (args) => { const ask = readAsk(args[1]); return ask ? { ok: true, value: { id: args[0], ask } } : { ok: false, fail: invalid("rows") }; },
  run: async (ctx, { id, ask }) => {
    const w = await gmPeek(ctx, id);
    if (isFail(w)) return w;
    const p = await planPaste(ctx.tx, w.id, ask);
    return p ? done(p.look) : invalid("table");
  },
});

export const w_paste_put = defineDoor<In, PasteDone>({
  name: "w_paste_put",
  mode: "write",
  open: "signed_in",
  input: (args) => { const ask = readAsk(args[1]); return ask ? { ok: true, value: { id: args[0], ask, key: args[2] } } : { ok: false, fail: invalid("rows") }; },
  run: (ctx, input) =>
    onceDoor<PasteDone>(ctx, "w_paste_put", input.key, async () => {
      const w = await lockWorld(ctx, input.id);
      if (isFail(w)) return w;
      const a = worldCan(ctx.viewer, "world.config", w.t);
      if (a.result !== "ok") return refuse(a);
      const [r] = (await ctx.tx`select rules from app.w_world_private where world_id = ${w.id} for update`) as unknown as Raw[];
      const p = await planPaste(ctx.tx, w.id, input.ask, r?.rules ?? {});
      if (!p) return invalid("table");
      if (!p.puts.length || p.look.st.some((s) => s === "bad" || s === "full")) return done({ saved: false as const, look: p.look });
      const { until } = await writePaste(ctx, w, input.ask, p);
      return done({ saved: true as const, n: p.look.ok, until });
    }),
});

/** [방금 넣은 N줄 되돌리기] — 되돌릴 것이 없으면(때가 지남 · 이미 되돌림 · 남이 넣은 것) null */
export const w_paste_undo = defineDoor<{ id: unknown; key: unknown }, PasteUndone | null>({
  name: "w_paste_undo",
  mode: "write",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { id: args[0], key: args[1] } }),
  run: (ctx, input) =>
    onceDoor<PasteUndone | null>(ctx, "w_paste_undo", input.key, async () => {
      const w = await lockWorld(ctx, input.id);
      if (isFail(w)) return w;
      const a = worldCan(ctx.viewer, "world.config", w.t);
      return a.result === "ok" ? done(await undoPaste(ctx, w)) : refuse(a);
    }),
});
