import "server-only";
import { NOT_FOUND, defineDoor, invalid, FORBIDDEN } from "@/lib/server/door";
import { writeAudit } from "@/lib/server/audit";
import { isIdLike } from "@/lib/server/ids";
import { worldCan } from "../../can";
import { WORLD_LIMITS } from "../../limits";
import type { OwnerWorld, PickMember } from "../../types";
import type { WorldStatus } from "../../keys";
import { WORLD_OFF, done, dropLinksOf, homeMemberNick, iso, isFail, lockWorld, onceDoor, readWorldHome, refuse, setCoGm, stop, type Raw } from "../common";
import { trashWorld } from "./edit";

/**
 * GM 넘기기 · 공동 GM · 주인만 하는 일(D6a 10-1 · 10-2 · 12장 · 14장 12 ~ 15번 · 15장 ①).
 *
 * - GM 넘기기는 받는 사람이 수락해야 넘어가요. 넘긴 사람은 공동 GM으로 남아요(자리가 없으면 보이되 막힘 — 받는 사람이 공동 GM이면 맞바꾸기라 늘 됨).
 * - 공동 GM은 WORLD_LIMITS.coGm명까지 · 홈 멤버부터. 세계 줄을 잠근 뒤 세어서 동시에 넣어도 넘지 않아요(R5).
 * - 주인만 보는 목록에는 이름 · GM · 상태 · 만든 날뿐이에요(M2).
 */

/** 요청 보내기(to = 사람 번호) · 취소(to = null) — GM만. 새로 보내면 앞 요청을 대신해요 */
export const w_gm_offer = defineDoor<{ id: unknown; to: unknown; key: unknown }, { done: true }>({
  name: "w_gm_offer",
  mode: "write",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { id: args[0], to: args[1], key: args[2] } }),
  run: (ctx, input) =>
    onceDoor<{ done: true }>(ctx, "w_gm_offer", input.key, async () => {
      const w = await lockWorld(ctx, input.id);
      if (isFail(w)) return w;
      const a = worldCan(ctx.viewer, "gm.transfer", w.t);
      if (a.result !== "ok") return refuse(a);
      if (input.to === null) {
        await ctx.tx`update app.w_world_private set gm_offer_to = null, gm_offer_at = null where world_id = ${w.id}`;
        return done({ done: true as const });
      }
      if (input.to === w.gm_id || !(await homeMemberNick(ctx.tx, input.to))) return invalid("member");
      const to = input.to as string;
      if (!w.cogms.includes(to) && w.cogms.length >= WORLD_LIMITS.coGm) return stop("cogm_full");
      await ctx.tx`update app.w_world_private set gm_offer_to = ${to}, gm_offer_at = ${ctx.now}::timestamptz where world_id = ${w.id}`;
      return done({ done: true as const });
    }),
});

/**
 * 받기 · 거절 — 요청을 받은 본인만. 세계를 못 보는 사이(준비 중)여도 받을 수 있어요.
 * 취소가 먼저 닿았으면 나에게 온 요청이 없으니 거절(R6). 한 번에: GM 자리 바꾸기 + 옛 GM을 공동 GM으로 + 내 공동 GM 자리 비우기.
 */
export const w_gm_answer = defineDoor<{ id: unknown; accept: unknown; key: unknown }, { done: true }>({
  name: "w_gm_answer",
  mode: "write",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { id: args[0], accept: args[1], key: args[2] } }),
  run: (ctx, input) =>
    onceDoor<{ done: true }>(ctx, "w_gm_answer", input.key, async () => {
      const { tx, viewer: v } = ctx;
      const me = v.id!;
      if (typeof input.accept !== "boolean") return invalid("accept");
      const w = await lockWorld(ctx, input.id, true);
      const mine = isFail(w) ? [] : await tx`select 1 from app.w_world_private where world_id = ${w.id} and gm_offer_to = ${me} for update`;
      // 나에게 온 요청이 아니면 세계가 있는지도 말하지 않아요(없는 세계 · 남의 요청 · 취소된 요청 = 같은 답)
      if (isFail(w) || !mine.length || !(await homeMemberNick(tx, me))) return FORBIDDEN;
      if (input.accept) {
        const others = w.cogms.filter((x) => x !== me);
        if (w.gm_id && others.length >= WORLD_LIMITS.coGm) return stop("cogm_full");
        await tx`update app.w_worlds set gm_id = ${me}, updated_at = ${ctx.now}::timestamptz where id = ${w.id}`;
        await setCoGm(tx, w.id, me, false, ctx.now);
        if (w.gm_id) await setCoGm(tx, w.id, w.gm_id, true, ctx.now);
      }
      await tx`update app.w_world_private set gm_offer_to = null, gm_offer_at = null where world_id = ${w.id}`;
      return done({ done: true as const });
    }),
});

/** 공동 GM 넣기 · 빼기 — GM만 */
export const w_cogm_set = defineDoor<{ id: unknown; member: unknown; on: unknown; key: unknown }, { done: true }>({
  name: "w_cogm_set",
  mode: "write",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { id: args[0], member: args[1], on: args[2], key: args[3] } }),
  run: (ctx, input) =>
    onceDoor<{ done: true }>(ctx, "w_cogm_set", input.key, async () => {
      const w = await lockWorld(ctx, input.id);
      if (isFail(w)) return w;
      const a = worldCan(ctx.viewer, "cogm.manage", w.t);
      if (a.result !== "ok") return refuse(a);
      if (typeof input.on !== "boolean" || !isIdLike(input.member)) return invalid("member");
      const m = input.member;
      if (input.on) {
        if (m === w.gm_id || !(await homeMemberNick(ctx.tx, m))) return invalid("member");
        if (!w.cogms.includes(m) && w.cogms.length >= WORLD_LIMITS.coGm) return stop("cogm_full");
      }
      if (input.on !== w.cogms.includes(m)) await setCoGm(ctx.tx, w.id, m, input.on, ctx.now);
      if (!input.on) await dropLinksOf(ctx.tx, m, w.id);
      return done({ done: true as const });
    }),
});

/** 홈 멤버 고르기(공동 GM · 넘길 사람 · 새 GM) — 그 세계의 GM, GM이 없는 세계면 주인. 닉네임만(아이디 · 가입한 날 · 승인 대기 0 — D6a 14장 15번) */
export const w_member_pick = defineDoor<{ id: unknown }, PickMember[]>({
  name: "w_member_pick",
  mode: "read",
  open: "signed_in",
  reads: "server",
  input: (args) => ({ ok: true, value: { id: args[0] } }),
  run: async (ctx, input) => {
    const { tx, viewer: v } = ctx;
    if (!(await readWorldHome(tx)).on) return WORLD_OFF;
    if (!isIdLike(input.id)) return FORBIDDEN;
    const [w] = (await tx`
      select w.id, w.gm_id from app.w_worlds w join app.boards b on b.id = w.board_id
      where w.id = ${input.id} and w.deleted_at is null and b.deleted_at is null`) as unknown as Raw[];
    const gm = !!w && w.gm_id === v.id && worldCan(v, "gm.transfer", { status: "live", seat: "gm", spec: "no", join: "all", board_view: "all" }).result === "ok";
    const owner = !!w && w.gm_id === null && worldCan(v, "world.owner", null).result === "ok";
    if (!gm && !owner) return FORBIDDEN;
    const rows = (await tx`
      select m.id, m.nickname, coalesce(p.co_gm, false) as cogm from app.members m
      left join app.w_world_people p on p.member_id = m.id and p.world_id = ${w!.id as string}
      where m.role in ('owner', 'co', 'member') and m.id is distinct from ${(w!.gm_id as string | null) ?? null}
      order by m.nickname collate "C", m.id`) as unknown as Raw[];
    return done(rows.map((r) => ({ id: r.id as string, nickname: r.nickname as string, cogm: r.cogm === true })));
  },
});

/* ── 주인만(제어판 › 멤버 › 세계형 › 〈이 홈의 세계〉) ─────────── */

export const w_owner_list = defineDoor<null, OwnerWorld[]>({
  name: "w_owner_list",
  mode: "read",
  open: "signed_in",
  reads: "server",
  input: () => ({ ok: true, value: null }),
  run: async (ctx) => {
    const a = worldCan(ctx.viewer, "world.owner", null);
    if (a.result !== "ok") return refuse(a);
    if (!(await readWorldHome(ctx.tx)).on) return WORLD_OFF;
    const rows = (await ctx.tx`
      select w.id, w.name, w.status, w.created_at, m.nickname as gm
      from app.w_worlds w join app.boards b on b.id = w.board_id left join app.members m on m.id = w.gm_id
      where w.deleted_at is null and b.deleted_at is null order by w.created_at desc, w.id`) as unknown as Raw[];
    return done(rows.map((r) => ({ id: r.id as string, name: r.name as string, gm: (r.gm as string | null) ?? null, status: r.status as WorldStatus, created_at: iso(r.created_at) })));
  },
});

/** 세계 닫기 — 휴지통으로(TRASH_DAYS 동안 주인이 되살릴 수 있어요) */
export const w_owner_close = defineDoor<{ id: unknown; key: unknown }, { done: true }>({
  name: "w_owner_close",
  mode: "write",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { id: args[0], key: args[1] } }),
  run: (ctx, input) => {
    const a = worldCan(ctx.viewer, "world.owner", null);
    if (a.result !== "ok") return Promise.resolve(refuse(a));
    return onceDoor<{ done: true }>(ctx, "w_owner_close", input.key, async () => {
      const w = await lockWorld(ctx, input.id, true);
      if (isFail(w)) return w;
      await trashWorld(ctx, w);
      return done({ done: true as const });
    });
  },
});

/** GM이 없어진 세계의 새 GM — GM이 있는 세계는 주인도 못 바꿔요 */
export const w_owner_set_gm = defineDoor<{ id: unknown; member: unknown; key: unknown }, { done: true }>({
  name: "w_owner_set_gm",
  mode: "write",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { id: args[0], member: args[1], key: args[2] } }),
  run: (ctx, input) => {
    const a = worldCan(ctx.viewer, "world.owner", null);
    if (a.result !== "ok") return Promise.resolve(refuse(a));
    return onceDoor<{ done: true }>(ctx, "w_owner_set_gm", input.key, async () => {
      const w = await lockWorld(ctx, input.id, true);
      if (isFail(w)) return w;
      if (w.gm_id !== null) return stop("has_gm");
      const nick = await homeMemberNick(ctx.tx, input.member);
      if (!nick) return isIdLike(input.member) ? invalid("member") : NOT_FOUND;
      await ctx.tx`update app.w_worlds set gm_id = ${input.member as string}, updated_at = ${ctx.now}::timestamptz where id = ${w.id} and gm_id is null`;
      await setCoGm(ctx.tx, w.id, input.member as string, false, ctx.now);
      await writeAudit(ctx.tx, ctx.now, ctx.viewer.id, "world.gm", { kind: "world", label: w.name }, { to: nick });
      return done({ done: true as const });
    });
  },
});
