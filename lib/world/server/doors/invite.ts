import "server-only";
import { FORBIDDEN, defineDoor, invalid } from "@/lib/server/door";
import type { Tx } from "@/lib/server/db";
import type { Viewer } from "@/lib/auth/types";
import type { Fail } from "@/lib/data/types";
import { isIdLike, newId } from "@/lib/server/ids";
import { memberish } from "@/lib/auth/can";
import { worldCan } from "../../can";
import type { Seat, WorldStatus } from "../../keys";
import { WORLD_INVITE, WORLD_LIMITS } from "../../limits";
import type { InvitePerson, LinkLook, LinkUsed, MyWorld, WorldLink } from "../../types";
import { WORLD_OFF, done, isFail, iso, lockWorld, onceDoor, peekWorld, readWorldHome, refuse, stop, type Raw, type WorldLine } from "../common";
import { BAD_LINK, addClaim, findLink, newToken, takeLink, type Link } from "../link";
import { noteInvite } from "../note";

/**
 * 초대 · 세계 초대 링크(D6a 4-4 · 10-3 · 12장 · 15장 ③ · 시안 10-5 [초대하기] · X1-20).
 *
 * - 초대 보내기 · 취소 · 링크 만들기 · 지우기 · 목록 = 그 세계의 GM · 공동 GM(world.invite). 준비 중이면 보이되 막힘 · 완결이면 안 보임.
 * - 거절 = 초대받은 본인. 수락은 캐릭터를 만드는 일이에요(doors/char.ts).
 * - 링크를 여는 쪽(look · use)은 세계 자리가 없는 사람이라, 링크 값이 맞는지만 봐요. 못 쓰는 링크는 까닭과 상관없이 같은 답(BAD_LINK).
 */
type Id = { id: unknown; key: unknown };
const gate = (v: Viewer, w: WorldLine): Fail | null => {
  const a = worldCan(v, "world.invite", w.t);
  return a.result === "ok" ? null : refuse(a);
};

/* ── 사람을 골라 초대 ─────────────────────────────────── */

/** 초대할 사람 목록 — 승인된 사람 전부의 닉네임 · 세계 전용인가 · 이 세계와의 사이(아이디 · 가입한 날 · 승인 대기 0 — O12) */
export const w_invite_people = defineDoor<{ id: unknown }, InvitePerson[]>({
  name: "w_invite_people",
  mode: "read",
  open: "signed_in",
  reads: "server",
  input: (args) => ({ ok: true, value: { id: args[0] } }),
  run: async (ctx, input) => {
    const w = await peekWorld(ctx, input.id);
    if (isFail(w)) return w;
    const no = gate(ctx.viewer, w);
    if (no) return no;
    const rows = (await ctx.tx`
      select m.id, m.nickname, m.role = 'world_only' as wo, p.co_gm, p.part,
             exists (select 1 from app.w_characters c where c.world_id = ${w.id} and c.owner_id = m.id and c.state <> 'ok') as applied from app.members m
      left join app.w_world_people p on p.member_id = m.id and p.world_id = ${w.id}
      where m.role in ('owner', 'co', 'member', 'world_only') order by m.nickname collate "C", m.id`) as unknown as Raw[];
    const seat = (r: Raw): Seat => (r.id === w.gm_id ? "gm" : r.co_gm === true ? "cogm" : r.part === "in" ? "in" : r.part === "invited" ? "invited" : null);
    return done(rows.map((r) => ({ id: r.id as string, nickname: r.nickname as string, world_only: r.wo === true, seat: seat(r), applied: r.applied === true })));
  },
});

/** 여러 명 한 번에 초대 — 이미 이어진 사람(GM · 공동 GM · 참여 · 초대받음)은 그대로 두고 건너뛰어요. n = 새로 초대한 사람 수 */
export const w_invite_send = defineDoor<Id & { members: unknown }, { n: number }>({
  name: "w_invite_send",
  mode: "write",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { id: args[0], members: args[1], key: args[2] } }),
  run: (ctx, input) =>
    onceDoor<{ n: number }>(ctx, "w_invite_send", input.key, async () => {
      const w = await lockWorld(ctx, input.id);
      if (isFail(w)) return w;
      const no = gate(ctx.viewer, w);
      if (no) return no;
      const raw = input.members;
      if (!Array.isArray(raw) || !raw.length || raw.length > WORLD_LIMITS.people.max || !raw.every(isIdLike)) return invalid("members");
      const ids = [...new Set(raw as string[])];
      const ok = (await ctx.tx`select id from app.members where id = any(${ids}) and role in ('owner', 'co', 'member', 'world_only')`) as unknown as Raw[];
      if (ok.length !== ids.length) return invalid("members"); // 승인 대기 · 거절됨 · 나간 사람 · 없는 번호
      const made = (await ctx.tx`
        insert into app.w_world_people (world_id, member_id, part, invited_by, invited_via, created_at)
        select ${w.id}, m.id, 'invited', ${ctx.viewer.id}, 'pick', ${ctx.now}::timestamptz from app.members m
         where m.id = any(${ids}) and m.id is distinct from ${w.gm_id}
        on conflict (world_id, member_id) do nothing returning member_id`) as unknown as Raw[];
      await noteInvite(ctx, made.map((r) => r.member_id as string), w.id);
      return done({ n: made.length });
    }),
});

/** 초대받음 줄 하나를 없애요(공동 GM 자리가 있으면 그 자리는 그대로) — 초대받은 상태가 아니면 false */
async function dropInvite(tx: Tx, worldId: string, memberId: string): Promise<boolean> {
  const gone = await tx`delete from app.w_world_people where world_id = ${worldId} and member_id = ${memberId} and part = 'invited' and not co_gm returning 1`;
  if (gone.length) return true;
  const kept = await tx`update app.w_world_people set part = 'none', invited_by = null, invited_via = null where world_id = ${worldId} and member_id = ${memberId} and part = 'invited' returning 1`;
  return kept.length > 0;
}

/** 참여를 신청해 둔 사람인가 — 초대만 없애면 세계 전용 멤버는 자기 신청을 볼 수도 취소할 수도 없게 돼서, 신청부터 정리해요(승인 · 거절 · 신청 취소) */
const hasApplied = async (tx: Tx, worldId: string, memberId: string) => (await tx`select 1 from app.w_characters where world_id = ${worldId} and owner_id = ${memberId} limit 1`).length > 0;

/** 초대 취소(GM 쪽) — 아직 "초대받음"인 사람만. 이미 들어왔거나 거절했으면 〈방금 다른 사람이 먼저 했어요〉 */
export const w_invite_cancel = defineDoor<Id & { member: unknown }, { done: true }>({
  name: "w_invite_cancel",
  mode: "write",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { id: args[0], member: args[1], key: args[2] } }),
  run: (ctx, input) =>
    onceDoor<{ done: true }>(ctx, "w_invite_cancel", input.key, async () => {
      const w = await lockWorld(ctx, input.id);
      if (isFail(w)) return w;
      const no = gate(ctx.viewer, w);
      if (no) return no;
      if (!isIdLike(input.member)) return invalid("member");
      if (await hasApplied(ctx.tx, w.id, input.member)) return stop("applied");
      return (await dropInvite(ctx.tx, w.id, input.member)) ? done({ done: true as const }) : stop("late");
    }),
});

/** 초대 거절(본인) — 남의 초대 · 참여 중 · 초대 없음 · 없는 세계 = 같은 거절 */
export const w_invite_decline = defineDoor<Id, { done: true }>({
  name: "w_invite_decline",
  mode: "write",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { id: args[0], key: args[1] } }),
  run: (ctx, input) =>
    onceDoor<{ done: true }>(ctx, "w_invite_decline", input.key, async () => {
      const w = await lockWorld(ctx, input.id);
      if (!isFail(w) && w.t.seat === "invited" && (w.t.mine ?? 0) > 0) return stop("applied");
      if (isFail(w) || w.t.seat === "gm" || !(await dropInvite(ctx.tx, w.id, ctx.viewer.id!))) return FORBIDDEN;
      return done({ done: true as const });
    }),
});

/* ── 초대 링크(GM 쪽) ─────────────────────────────────── */

export const w_link_list = defineDoor<{ id: unknown }, WorldLink[]>({
  name: "w_link_list",
  mode: "read",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { id: args[0] } }),
  run: async (ctx, input) => {
    const { tx } = ctx;
    const w = await peekWorld(ctx, input.id);
    if (isFail(w)) return w;
    const no = gate(ctx.viewer, w);
    if (no) return no;
    const rows = (await tx`select id, token, made_by, made_at, expires_at, uses_left from app.w_invites where world_id = ${w.id} order by made_at desc, id`) as unknown as Raw[];
    const makers = [...new Set(rows.map((r) => r.made_by).filter(Boolean))] as string[];
    const who = new Map(makers.length ? ((await tx`select id, nickname from app.member_names(${makers})`) as unknown as Raw[]).map((r) => [r.id as string, r.nickname as string]) : []);
    return done(
      rows.map((r) => ({ id: r.id as string, token: r.token as string, by: who.get(r.made_by as string) ?? null, made_at: iso(r.made_at), expires_at: r.expires_at ? iso(r.expires_at) : null, uses_left: (r.uses_left as number | null) ?? null })),
    );
  },
});

export const w_link_make = defineDoor<Id & { raw: unknown }, { done: true }>({
  name: "w_link_make",
  mode: "write",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { id: args[0], raw: args[1], key: args[2] } }),
  run: (ctx, input) =>
    onceDoor<{ done: true }>(ctx, "w_link_make", input.key, async () => {
      const { tx, now } = ctx;
      const w = await lockWorld(ctx, input.id);
      if (isFail(w)) return w;
      const no = gate(ctx.viewer, w);
      if (no) return no;
      const r = input.raw && typeof input.raw === "object" ? (input.raw as Raw) : {};
      const days = r.days === undefined ? WORLD_INVITE.days0 : r.days;
      const uses = r.uses === undefined ? WORLD_INVITE.uses0 : r.uses;
      if (!(WORLD_INVITE.days as readonly unknown[]).includes(days)) return invalid("days");
      if (!(WORLD_INVITE.uses as readonly unknown[]).includes(uses)) return invalid("uses");
      const [c] = (await tx`select count(*)::int as n from app.w_invites where world_id = ${w.id}`) as unknown as Raw[];
      if (Number(c?.n ?? 0) >= WORLD_INVITE.keep) return stop("link_full");
      const expires = days === null ? null : new Date(now.getTime() + (days as number) * 86_400_000);
      await tx`
        insert into app.w_invites (id, world_id, token, made_by, made_at, expires_at, uses_left)
        values (${newId()}, ${w.id}, ${newToken()}, ${ctx.viewer.id}, ${now}::timestamptz, ${expires}, ${uses as number | null})`;
      return done({ done: true as const }); // 링크 값은 답에 안 실어요(번호표에 남지 않게) — 목록을 다시 받아요
    }),
});

export const w_link_delete = defineDoor<Id & { link: unknown }, { done: true }>({
  name: "w_link_delete",
  mode: "write",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { id: args[0], link: args[1], key: args[2] } }),
  run: (ctx, input) =>
    onceDoor<{ done: true }>(ctx, "w_link_delete", input.key, async () => {
      const w = await lockWorld(ctx, input.id);
      if (isFail(w)) return w;
      const no = gate(ctx.viewer, w);
      if (no) return no;
      if (!isIdLike(input.link)) return invalid("link");
      const gone = await ctx.tx`delete from app.w_invites where id = ${input.link} and world_id = ${w.id} returning id`;
      return gone.length ? done({ done: true as const }) : stop("late");
    }),
});

/* ── 초대 링크(연 사람) ───────────────────────────────── */

type Tie = "in" | "waiting" | null;
/** 이 사람이 그 세계와 이미 이어져 있나(GM · 공동 GM · 참여 · 초대받음 = in / 이 세계의 링크로 신청해 둠 = waiting) */
async function tieOf(tx: Tx, memberId: string | null, worldId: string): Promise<Tie> {
  if (memberId === null) return null;
  const [r] = (await tx`
    select exists (select 1 from app.w_worlds where id = ${worldId} and gm_id = ${memberId})
        or exists (select 1 from app.w_world_people where world_id = ${worldId} and member_id = ${memberId}) as tied,
           exists (select 1 from app.w_invite_claims where world_id = ${worldId} and member_id = ${memberId}) as waiting`) as unknown as Raw[];
  return r?.tied === true ? "in" : r?.waiting === true ? "waiting" : null;
}
const arrived = (l: Link) => ({ state: "in" as const, board: l.board_id, world: l.world_id });

/** 링크가 가리키는 세계의 이름 — 손님도. 이미 이어진 사람에게는 다 쓴 · 끝난 링크여도 그 세계로 가는 주소를 줘요 */
export const w_link_look = defineDoor<{ token: unknown }, LinkLook>({
  name: "w_link_look",
  mode: "read",
  open: "anyone",
  reads: "server",
  input: (args) => ({ ok: true, value: { token: args[0] } }),
  run: async (ctx, { token }) => {
    if (!(await readWorldHome(ctx.tx)).on) return WORLD_OFF;
    const any = await findLink(ctx.tx, token, ctx.now, false);
    const tie = any ? await tieOf(ctx.tx, ctx.viewer.id, any.world_id) : null;
    if (any && tie === "in") return done({ name: any.name, ...arrived(any) });
    if (any && tie === "waiting") return done({ name: any.name, state: "waiting" as const });
    const link = any && (await findLink(ctx.tx, token, ctx.now));
    return link ? done({ name: link.name, state: "new" as const }) : BAD_LINK;
  },
});

/**
 * [초대 받기] — 이미 계정이 있는 사람. 승인된 사람은 바로 "초대받음"(다시 승인 없음 — D2 9장 ③), 승인 대기인 사람은 승인될 때까지 적어만 둬요.
 * 이미 이어져 있으면 횟수를 쓰지 않아요(R23). 거절된 사람은 못 써요.
 */
export const w_link_use = defineDoor<{ token: unknown; key: unknown }, LinkUsed>({
  name: "w_link_use",
  mode: "write",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { token: args[0], key: args[1] } }),
  run: (ctx, input) =>
    onceDoor<LinkUsed>(ctx, "w_link_use", input.key, async () => {
      const { tx, now } = ctx;
      const me = ctx.viewer.id!;
      const any = await findLink(tx, input.token, now, false);
      if (!any) return BAD_LINK;
      const locked = await lockWorld(ctx, any.world_id, true); // 같은 사람의 두 요청이 한 줄로 서게(볼 수 있나는 안 봐요 — 링크가 여는 길)
      if (isFail(locked)) return BAD_LINK;
      // 승인과 겹치지 않게 내 줄을 쥐고 **지금** 역할을 다시 봐요(승인 문은 이 줄을 바꿔요)
      const [m] = (await tx`select role from app.members where id = ${me} for share`) as unknown as Raw[];
      if (!m || m.role === "rejected") return FORBIDDEN;
      const tie = await tieOf(tx, me, any.world_id);
      if (tie === "in") return done(arrived(any));
      if (tie === "waiting") return done({ state: "waiting" as const });
      const link = await takeLink(tx, input.token, now);
      if (!link) return BAD_LINK;
      if (m.role === "pending") {
        await addClaim(tx, me, link, now);
        return done({ state: "waiting" as const });
      }
      await tx`
        insert into app.w_world_people (world_id, member_id, part, invited_by, invited_via, created_at)
        values (${link.world_id}, ${me}, 'invited', ${link.made_by}, 'link', ${now}::timestamptz)`;
      return done(arrived(link));
    }),
});

/* ── [내 세계] ───────────────────────────────────────── */

/** 나와 이어진 세계 — 게시판을 못 봐도(초대받은 세계는 늘 들어가요 · 20 문서 6장). 그 사람으로 내려가서 읽어요 */
export const w_mine = defineDoor<null, MyWorld[]>({
  name: "w_mine",
  mode: "read",
  open: "signed_in",
  input: () => ({ ok: true, value: null }),
  run: async (ctx) => {
    const { tx, viewer: v } = ctx;
    if (!memberish(v) && v.role !== "world_only") return FORBIDDEN;
    if (!(await readWorldHome(tx)).on) return WORLD_OFF;
    const rows = (await tx`
      select w.id, w.board_id, w.name, w.status, w.gm_id, p.co_gm, p.part from app.w_worlds w
      left join app.w_world_people p on p.world_id = w.id and p.member_id = ${v.id}
      where w.gm_id = ${v.id} or p.member_id is not null order by w.created_at desc, w.id`) as unknown as Raw[];
    return done(
      rows.map((r) => ({
        id: r.id as string, board: r.board_id as string, name: r.name as string, status: r.status as WorldStatus,
        seat: r.gm_id === v.id ? ("gm" as const) : r.co_gm === true ? ("cogm" as const) : r.part === "in" ? ("in" as const) : ("invited" as const),
      })),
    );
  },
});
