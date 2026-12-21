import "server-only";
import { can, isOk } from "@/lib/auth/can";
import { writeAudit } from "@/lib/server/audit";
import { FORBIDDEN, defineDoor, invalid } from "@/lib/server/door";
import { checkWorldHome } from "../../input";
import type { WorldHome } from "../../types";
import { done, readWorldHome } from "../common";

/** 홈의 세계형 설정(D11 4장 1번 · 시안 12-5 › 세계형) — 읽기 = 누구나 · 쓰기 = 주인 + "세계형 홈 설정"을 맡은 공동 작성자 */
export const w_home_get = defineDoor<null, WorldHome>({
  name: "w_home_get",
  mode: "read",
  open: "anyone",
  input: () => ({ ok: true, value: null }),
  run: async (ctx) => done(await readWorldHome(ctx.tx)),
});

export const w_home_set = defineDoor<{ raw: unknown }, WorldHome>({
  name: "w_home_set",
  mode: "write",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { raw: args[0] } }),
  run: async (ctx, input) => {
    if (!isOk(can(ctx.viewer, "home.world_config"))) return FORBIDDEN;
    const c = checkWorldHome(input.raw);
    if (!c.ok) return invalid(c.field);
    await ctx.tx`select 1 from app.w_home for update`;
    const now = await readWorldHome(ctx.tx);
    const next = { ...now, ...c.value };
    await ctx.tx`update app.w_home set use_world = ${next.on}, makers = ${next.makers}, font = ${next.font}, updated_at = ${ctx.now}::timestamptz`;
    // 관리 기록: 세계형 쓰기를 켜고 끔(D6a 7장) — 실제로 바뀌었을 때만
    if (next.on !== now.on) await writeAudit(ctx.tx, ctx.now, ctx.viewer.id, "world.use", null, { on: next.on });
    return done(next);
  },
});
