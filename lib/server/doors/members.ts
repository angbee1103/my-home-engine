import "server-only";
import { noteCoReset } from "../notify/make";
import { recount } from "../notify/recount";
import { randomBytes } from "node:crypto";
import { can, isOk } from "@/lib/auth/can";
import { DELEGATE_KEYS, DELEGATE_KEYS_V1, type DelegateKey, type Role } from "@/lib/config/keys";
import { AGE_TEXT_MAX, AUDIT_SHOW, INVITE_CODE, INVITE_FORM, JOIN_Q_MAX, RESET_TTL } from "@/lib/config/limits";
import { delegateChanged, joinConfigChanged } from "@/lib/data/changes";
import type { AdminMember, AuditItem, Fail, InviteItem, JoinConfig, JoinMode, PendingApplicant } from "@/lib/data/types";
import { cleanName } from "@/lib/text/names";
import { demoteInWorlds, leaveWorlds } from "@/lib/world/server/leave";
import { acceptClaims, claimNotes, lockClaims, releaseClaims, worldIsOn } from "@/lib/world/server/link";
import { writeAudit } from "../audit";
import { resetCodeHash } from "../codes";
import type { Tx } from "../db";
import { FORBIDDEN, NOT_FOUND, defineDoor, invalid } from "../door";
import { dropOpenUploads } from "../files/openUploads";
import { isIdLike } from "../ids";

/**
 * 제어판 › 멤버의 문(25 문서 6장 B3 · D2 2장 · 3장 · 4-5 · 4-7) — 가짜 문(lib/data/fake/members.ts)과 같은 이름 · 같은 답.
 *
 * 누가 무엇을(서버는 "무슨 일인가"로 봐요 — 화면에서 숨긴 것은 권한이 아니에요 · D7 I4):
 * - member_list = "멤버 관리"(member.list) / member_role · member_kick · member_reset_code = 대상의 역할까지(D2 2-7 · can()의 memberAct)
 * - join_pending_list · join_decide = "가입 승인"(join.approve) / join_config_get · set · invite_create · delete = "가입 방식"
 * - delegate_get · delegate_set · audit_list = 주인만(스위치와 상관없이 — D7 I5)
 * 권한은 화면과 같은 함수 `can()`에 물어요. 역할 · 맡기기는 요청마다 DB에서 새로 읽어서, 멤버로 내려간 공동 작성자가 열어 둔
 * 제어판에서 저장해도 거절이에요(D7 A13 · 실험 11).
 *
 * 읽기 문 넷(member_list · join_pending_list · join_config_get · delegate_get) + audit_list는 "그 사람으로 내려가서" 읽어요 —
 * DB의 읽기 규칙(0002)이 한 번 더 걸러요(주인 = 전부 · "멤버 관리" = 승인된 사람 · "가입 승인" = 승인 대기 · 관리 기록 = 주인만).
 * 쓰기 문은 서버 그대로 읽고 `can()`이 지켜요. 바꾸는 일마다 같은 거래 안에서 관리 기록에 한 줄(lib/server/audit.ts) —
 * 일이 없던 일이 되면 기록도 같이 없던 일이에요.
 *
 * 동시에 누를 때(D7 R19): 바꾸는 물음은 늘 "그 줄이 아직 그 모습일 때만"(역할이 그대로 · 승인 대기 그대로)이라
 * 먼저 닿은 쪽 하나만 되고, 늦은 쪽은 "없음"이에요.
 */

/** 승인된 사람의 역할(멤버 탭에 나오는 사람 — 승인 대기 · 거절됨은 가입 승인 탭) */
type HomeRole = "owner" | "co" | "member" | "world_only";
const RANK: Record<HomeRole, number> = { owner: 0, co: 1, member: 2, world_only: 2 };
const iso = (v: unknown): string | null => (v instanceof Date ? v.toISOString() : typeof v === "string" ? v : null);
const objectArg = (raw: unknown): Record<string, unknown> => (raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {});
const done = <T>(data: T) => ({ ok: true as const, data });

function refuse(a: ReturnType<typeof can>): Fail {
  if (a.result === "notfound") return NOT_FOUND;
  if (a.result === "blocked") return { ok: false, error: "blocked", reason: a.reason };
  return FORBIDDEN;
}

type MemberLine = { id: string; nickname: string; login_id: string; role: HomeRole; approved_at: unknown; applied_at: unknown; last_seen_at: unknown };

const adminMember = (m: MemberLine): AdminMember => ({ id: m.id, nickname: m.nickname, login_id: m.login_id, role: m.role, joined_at: iso(m.approved_at), last_seen_at: iso(m.last_seen_at) });

/** 승인된 사람 한 줄(주인 · 공동 작성자 · 멤버 · 세계 전용 멤버) — 번호 모양이 아니면 DB에 묻지 않아요 */
async function homeMember(tx: Tx, id: unknown): Promise<MemberLine | null> {
  if (!isIdLike(id)) return null;
  const [m] = await tx`
    select id, nickname, login_id, role, approved_at, applied_at, last_seen_at from app.members
    where id = ${id} and role in ('owner', 'co', 'member', 'world_only')`;
  return (m as MemberLine | undefined) ?? null;
}

/** 다시 정하기 코드(RESET_FORM "R-XXXX-XXXX") — 헷갈리는 글자를 뺀 32글자에서 무작위로(바이트의 아래 5비트 — 고르게 나와요) */
function resetCode(): string {
  const a = INVITE_FORM.alphabet;
  const pick = (n: number) => [...randomBytes(n)].map((b) => a[b & 31]).join("");
  return `R-${pick(4)}-${pick(4)}`;
}
const inviteCode = (): string => [...randomBytes(INVITE_FORM.minLength)].map((b) => INVITE_FORM.alphabet[b & 31]).join("");

/* ── 멤버 탭 ───────────────────────────────────────────── */

/** 멤버 목록(승인 대기 · 거절됨은 가입 승인 탭) · 차례 = 주인 → 공동 작성자 → 가입한 차례. 비밀번호 · 가입 질문 답 · 코드는 안 실어요 */
export const member_list = defineDoor<null, AdminMember[]>({
  name: "member_list",
  mode: "read",
  open: "signed_in",
  input: () => ({ ok: true, value: null }),
  run: async (ctx) => {
    const a = can(ctx.viewer, "member.list");
    if (!isOk(a)) return refuse(a);
    const rows = (await ctx.tx`
      select id, nickname, login_id, role, approved_at, applied_at, last_seen_at from app.members
      where role in ('owner', 'co', 'member', 'world_only')`) as unknown as MemberLine[];
    const at = (m: MemberLine) => iso(m.approved_at) ?? iso(m.applied_at) ?? "";
    return done([...rows].sort((x, y) => RANK[x.role] - RANK[y.role] || at(x).localeCompare(at(y)) || x.id.localeCompare(y.id)).map(adminMember));
  },
});

type RoleIn = { id: unknown; to: unknown };

/** 역할 바꾸기(확인 창 뒤 바로 — D4 8장). 바꿀 값: 멤버 · 공동 작성자(주인만) · 세계 전용 멤버(세계형을 쓰는 홈에서만 — A14 · Y30).
 * 세계 전용 멤버로 내려가면 세계의 GM · 공동 GM 자리에서도 빠져요(O14). 제어판 › 세계형의 [홈 멤버로 올리기]도 이 문이에요(버튼은 world.promote) */
export const member_role = defineDoor<RoleIn, AdminMember>({
  name: "member_role",
  mode: "write",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { id: args[0], to: args[1] } }),
  run: async (ctx, input) => {
    const v = ctx.viewer;
    const m = await homeMember(ctx.tx, input.id);
    if (!m) return isOk(can(v, "member.list")) ? NOT_FOUND : FORBIDDEN;
    const to = input.to;
    if (to !== "member" && to !== "co" && to !== "world_only") return invalid("to");
    const world_on = to === "world_only" && (await worldIsOn(ctx.tx));
    const a = can(v, "member.role", { id: m.id, role: m.role, to: to as Role, world_on });
    if (!isOk(a)) return refuse(a);
    if (m.role === to) return done(adminMember(m));
    if (to === "world_only") await demoteInWorlds(ctx, m.id); // 세계 줄을 먼저(잠그는 차례 — 세계 → 사람)
    const [row] = await ctx.tx`
      update app.members set role = ${to} where id = ${m.id} and role = ${m.role}
      returning id, nickname, login_id, role, approved_at, applied_at, last_seen_at`;
    if (!row) return NOT_FOUND; // 같은 순간에 다른 쪽이 먼저 바꿨거나 내보냈어요
    await writeAudit(ctx.tx, ctx.now, v.id, "member.role", { kind: "member", label: m.nickname }, { from: m.role, to });
    return done(adminMember(row as MemberLine));
  },
});

/**
 * 내보내기(확인 창 · 되돌릴 수 없어요). 계정 · 비밀번호 지문 · 로그인 표시(모든 기기) · 다시 정하기 코드는 같이 지워져요 —
 * 그 사람의 폰 · 컴퓨터는 다음 요청부터 손님이에요(D7 A12 · X1-72). 글 · 댓글은 남고 이름은 "나간 멤버"(그 표가 생기는 B4 · B6부터).
 */
export const member_kick = defineDoor<{ id: unknown }, { done: true }>({
  name: "member_kick",
  mode: "write",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { id: args[0] } }),
  run: async (ctx, input) => {
    const v = ctx.viewer;
    const m = await homeMember(ctx.tx, input.id);
    if (!m) return isOk(can(v, "member.list")) ? NOT_FOUND : FORBIDDEN;
    const a = can(v, "member.kick", { id: m.id, role: m.role });
    if (!isOk(a)) return refuse(a);
    await writeAudit(ctx.tx, ctx.now, v.id, "member.kick", { kind: "member", label: m.nickname }, { role: m.role });
    await ctx.session.endAll(m.id);
    await leaveWorlds(ctx, m.id, "removed"); // 세계형: GM 자리는 저절로 안 넘기고 주인이 정해요(D6a 10-7 · X1-21)
    await dropOpenUploads(ctx, m.id); // 올리다 만 사진이 있어도 내보낼 수 있게
    const gone = await ctx.tx`delete from app.members where id = ${m.id} and role = ${m.role} returning id`;
    if (!gone.length) return NOT_FOUND;
    return done({ done: true as const });
  },
});

/**
 * 다시 정하기 코드(RESET_TTL · 한 번만 · 한 사람에 하나 — 새로 만들면 옛 코드는 없어져요). 코드는 이 답에만 한 번 실려요.
 * DB에는 홈의 비밀 값을 섞은 지문만(lib/server/codes.ts의 resetCodeHash — 쓰는 쪽 reset_check · reset_set과 같은 함수).
 * 관리 기록에는 "누가 누구의 코드를 만들었나"만(코드는 안 적어요 · D3 4장). 공동 작성자가 만들면 주인에게 알림 — 알림 표가 생기는 B13에서.
 */
export const member_reset_code = defineDoor<{ id: unknown }, { code: string; expires_at: string }>({
  name: "member_reset_code",
  mode: "write",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { id: args[0] } }),
  run: async (ctx, input) => {
    const { tx, now, viewer: v } = ctx;
    const m = await homeMember(tx, input.id);
    if (!m) return isOk(can(v, "member.list")) ? NOT_FOUND : FORBIDDEN;
    const a = can(v, "member.resetcode", { id: m.id, role: m.role });
    if (!isOk(a)) return refuse(a);
    const code = resetCode();
    const expires = new Date(now.getTime() + RESET_TTL.minutes * 60_000);
    const hash = await resetCodeHash(tx, m.id, code);
    await tx`
      insert into app.reset_codes (member_id, code_hash, made_by, made_at, expires_at)
      values (${m.id}, ${hash}, ${v.id}, ${now}::timestamptz, ${expires}::timestamptz)
      on conflict (member_id) do update set code_hash = excluded.code_hash, made_by = excluded.made_by, made_at = excluded.made_at, expires_at = excluded.expires_at`;
    await writeAudit(tx, now, v.id, "reset.create", { kind: "member", label: m.nickname });
    await noteCoReset(ctx, v, m.id); // 공동 작성자가 만들면 주인에게 알림(코드 글자는 안 실어요 — D7 B10-b · 가짜 문 noteCoReset · B13)
    return done({ code, expires_at: expires.toISOString() });
  },
});

/* ── 가입 승인 ─────────────────────────────────────────── */

export const join_pending_list = defineDoor<null, PendingApplicant[]>({
  name: "join_pending_list",
  mode: "read",
  open: "signed_in",
  input: () => ({ ok: true, value: null }),
  run: async (ctx) => {
    const a = can(ctx.viewer, "join.approve", {});
    if (!isOk(a)) return refuse(a);
    const rows = await ctx.tx`
      select id, nickname, login_id, applied_at, answer, age_ok from app.members where role = 'pending' order by applied_at, id`;
    const via = await claimNotes(ctx.tx);
    return done(rows.map((m) => ({ id: m.id as string, nickname: m.nickname as string, login_id: m.login_id as string, applied_at: iso(m.applied_at)!, answer: (m.answer as string | null) ?? null, age_ok: (m.age_ok as boolean | null) ?? null, ...(via.has(m.id as string) ? { via: via.get(m.id as string) } : {}) })));
  },
});

/**
 * 승인 · 거절(D2 2-3). 승인 = 고른 역할로(주인: 멤버 · 공동 작성자 / 공동 작성자: 멤버만 · 세계형을 쓰는 홈이면 둘 다 세계 전용 멤버도) · 거절 = "거절됨".
 * 세계 초대 링크로 온 신청이면: 승인 = 그 세계에 "초대받음"(어느 역할로 받았든) · 거절 = 쓴 횟수를 링크에 돌려줘요(D6a 4-4).
 * 둘 다 가입 질문 답 · 연령 확인 표시를 지워요(D7 B10). 승인 대기일 때만 — 승인 · 거절 · 신청 취소가 겹치면 먼저 닿은 쪽만(R19).
 */
export const join_decide = defineDoor<{ id: unknown; input: unknown }, { role: "member" | "co" | "world_only" | "rejected" }>({
  name: "join_decide",
  mode: "write",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { id: args[0], input: args[1] } }),
  run: async (ctx, raw) => {
    const { tx, now, viewer: v } = ctx;
    const r = objectArg(raw.input);
    const approve = r.approve === true;
    const to = approve ? (r.to === undefined ? "member" : r.to) : undefined;
    if (approve && to !== "member" && to !== "co" && to !== "world_only") return invalid("to");
    const a = can(v, "join.approve", approve ? { to: to as Role, world_on: to === "world_only" && (await worldIsOn(tx)) } : {});
    if (!isOk(a)) return refuse(a);
    if (!isIdLike(raw.id)) return NOT_FOUND;
    const role = approve ? (to as "member" | "co" | "world_only") : "rejected";
    await lockClaims(tx, raw.id);
    const [row] = await tx`
      update app.members
         set role = ${role}, answer = null, age_ok = null,
             approved_at = case when ${approve} then ${now}::timestamptz else approved_at end,
             rejected_at = case when ${approve} then rejected_at else ${now}::timestamptz end
       where id = ${raw.id} and role = 'pending'
       returning nickname`;
    if (!row) return NOT_FOUND;
    if (approve) await acceptClaims(tx, raw.id, now);
    else await releaseClaims(tx, raw.id);
    await recount(tx, "join", now); // 처리한 신청은 안 읽은 가입 알림의 수에서 빠져요(모두 처리했으면 읽음)
    await writeAudit(tx, now, v.id, approve ? "join.approve" : "join.reject", { kind: "member", label: row.nickname as string }, approve ? { to: role } : {});
    return done({ role });
  },
});

/* ── 가입 방식 ─────────────────────────────────────────── */

const JOIN_MODES: readonly JoinMode[] = ["open", "invite", "closed"];

async function readJoinConfig(tx: Tx): Promise<JoinConfig> {
  const [h] = await tx`select join_mode, join_q, age_on, age_text from app.home_public limit 1`;
  const invites = await tx`select code, made_at, expires_at, uses_left from app.invite_codes order by made_at, code`;
  return {
    mode: h!.join_mode as JoinMode,
    join_q: h!.join_q as string,
    age_on: h!.age_on === true,
    age_text: h!.age_text as string,
    invites: invites.map((c): InviteItem => ({ code: c.code as string, made_at: iso(c.made_at), expires_at: iso(c.expires_at), uses_left: (c.uses_left as number | null) ?? null })),
  };
}

export const join_config_get = defineDoor<null, JoinConfig>({
  name: "join_config_get",
  mode: "read",
  open: "signed_in",
  input: () => ({ ok: true, value: null }),
  run: async (ctx) => {
    const a = can(ctx.viewer, "join.config");
    if (!isOk(a)) return refuse(a);
    return done(await readJoinConfig(ctx.tx));
  },
});

/** 가입 받기 · 가입 질문 · 연령 안내([저장] 줄 — D4 8장). 보내지 않은 칸은 그대로 · 잘못된 칸이 하나라도 있으면 아무것도 안 바꿔요 */
export const join_config_set = defineDoor<{ raw: unknown }, JoinConfig>({
  name: "join_config_set",
  mode: "write",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { raw: args[0] } }),
  run: async (ctx, input) => {
    const { tx, now, viewer: v } = ctx;
    const a = can(v, "join.config");
    if (!isOk(a)) return refuse(a);
    const r = objectArg(input.raw);
    const allowed = ["mode", "join_q", "age_on", "age_text"];
    if (Object.keys(r).some((k) => !allowed.includes(k))) return invalid("patch");
    const before = await readJoinConfig(tx);
    const bad: string[] = [];
    if ("mode" in r && !JOIN_MODES.includes(r.mode as JoinMode)) bad.push("mode");
    const q = "join_q" in r ? (typeof r.join_q === "string" ? cleanName(r.join_q) : null) : undefined;
    if (q === null || (q !== undefined && [...q].length > JOIN_Q_MAX)) bad.push("join_q");
    if ("age_on" in r && typeof r.age_on !== "boolean") bad.push("age_on");
    const t = "age_text" in r ? (typeof r.age_text === "string" ? cleanName(r.age_text) : null) : undefined;
    if (t === null || (t !== undefined && [...t].length > AGE_TEXT_MAX)) bad.push("age_text");
    const ageOn = "age_on" in r ? r.age_on === true : before.age_on;
    const ageText = t ?? before.age_text;
    if (ageOn && !ageText) bad.push("age_text_empty");
    if (bad.length) return invalid(...bad);
    const after = { mode: "mode" in r ? (r.mode as JoinMode) : before.mode, join_q: q ?? before.join_q, age_on: ageOn, age_text: ageText };
    const fields = joinConfigChanged(before, after);
    if (fields.length) {
      await tx`
        update app.home_public set join_mode = ${after.mode}, join_q = ${after.join_q}, age_on = ${after.age_on}, age_text = ${after.age_text},
               updated_at = ${now}::timestamptz`;
      await writeAudit(tx, now, v.id, "join.config", { kind: "home", label: null }, { fields, ...(fields.includes("mode") ? { mode: after.mode } : {}) });
    }
    return done(await readJoinConfig(tx));
  },
});

/** 초대 코드 만들기(확인 창 뒤 바로) — 끝나는 날(일 · null = 없음) · 쓸 수 있는 횟수(null = 제한 없음)는 INVITE_CODE의 값만 */
export const invite_create = defineDoor<{ raw: unknown }, InviteItem>({
  name: "invite_create",
  mode: "write",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { raw: args[0] } }),
  run: async (ctx, input) => {
    const { tx, now, viewer: v } = ctx;
    const a = can(v, "invite.manage");
    if (!isOk(a)) return refuse(a);
    const r = objectArg(input.raw);
    const days = r.days === undefined ? INVITE_CODE.defaultExpiryDays : r.days;
    const uses = r.uses === undefined ? INVITE_CODE.defaultUses : r.uses;
    if (!(INVITE_CODE.expiryDays as readonly unknown[]).includes(days)) return invalid("days");
    if (!(INVITE_CODE.uses as readonly unknown[]).includes(uses)) return invalid("uses");
    const expires = days === null ? null : new Date(now.getTime() + (days as number) * 86_400_000);
    // 겹치면(32^10 — 거의 없음) 새로 뽑아요
    for (let i = 0; i < 5; i++) {
      const code = inviteCode();
      const [row] = await tx`
        insert into app.invite_codes (code, made_by, made_at, expires_at, uses_left)
        values (${code}, ${v.id}, ${now}::timestamptz, ${expires}, ${uses as number | null})
        on conflict (code) do nothing
        returning code, made_at, expires_at, uses_left`;
      if (!row) continue;
      await writeAudit(tx, now, v.id, "invite.create", { kind: "invite", label: code }, { days, uses });
      return done({ code, made_at: iso(row.made_at), expires_at: iso(row.expires_at), uses_left: (row.uses_left as number | null) ?? null });
    }
    throw new Error("invite code collision");
  },
});

/** 초대 코드 지우기(확인 창 · 되돌릴 수 없어요 — 줄을 바로 지워요 · D10-B1 ⑲). 이미 들어온 사람은 그대로 */
export const invite_delete = defineDoor<{ code: unknown }, { done: true }>({
  name: "invite_delete",
  mode: "write",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { code: args[0] } }),
  run: async (ctx, input) => {
    const a = can(ctx.viewer, "invite.manage");
    if (!isOk(a)) return refuse(a);
    if (typeof input.code !== "string" || input.code.length > 64) return NOT_FOUND;
    const gone = await ctx.tx`delete from app.invite_codes where code = ${input.code} returning code`;
    if (!gone.length) return NOT_FOUND;
    await writeAudit(ctx.tx, ctx.now, ctx.viewer.id, "invite.delete", { kind: "invite", label: input.code });
    return done({ done: true as const });
  },
});

/* ── 맡기기(주인만) ─────────────────────────────────────── */

const delegatesOf = (stored: unknown): Record<DelegateKey, boolean> => {
  const s = objectArg(stored);
  return Object.fromEntries(DELEGATE_KEYS.map((k) => [k, s[k] === true])) as Record<DelegateKey, boolean>;
};

export const delegate_get = defineDoor<null, Record<DelegateKey, boolean>>({
  name: "delegate_get",
  mode: "read",
  open: "signed_in",
  input: () => ({ ok: true, value: null }),
  run: async (ctx) => {
    const a = can(ctx.viewer, "delegate.manage");
    if (!isOk(a)) return refuse(a);
    const [h] = await ctx.tx`select delegates from app.home_private limit 1`;
    if (!h) return FORBIDDEN;
    return done(delegatesOf(h.delegates));
  },
});

/**
 * 맡기기 스위치([저장] 줄). V1 화면의 아홉 칸만 받아요("세계형 홈 설정"은 V2 — 보내도 거절).
 * "게시판 설정"이 꺼져 있으면 "게시판 권한 · 지우기"도 꺼져요(D2 3-1). 공동 작성자의 권한은 다음 요청부터 바로 바뀌어요(실험 11).
 */
export const delegate_set = defineDoor<{ raw: unknown }, Record<DelegateKey, boolean>>({
  name: "delegate_set",
  mode: "write",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { raw: args[0] } }),
  run: async (ctx, input) => {
    const { tx, now, viewer: v } = ctx;
    const a = can(v, "delegate.manage");
    if (!isOk(a)) return refuse(a);
    const r = objectArg(input.raw);
    // "세계형 홈 설정" 스위치는 세계형을 쓰는 홈에서만(끈 홈에서는 V1과 같은 열쇠만 받아요)
    const worldOn = "world" in r && (await ctx.tx`select 1 from app.w_home where use_world`).length > 0;
    const bad = Object.entries(r).filter(([k, val]) => !((DELEGATE_KEYS_V1 as readonly string[]).includes(k) || (k === "world" && worldOn)) || typeof val !== "boolean");
    if (bad.length) return invalid(...bad.map(([k]) => k));
    const [h] = await tx`select delegates from app.home_private limit 1 for update`;
    const before = delegatesOf(h?.delegates);
    const after = { ...before };
    for (const k of DELEGATE_KEYS) if (k in r) after[k] = r[k] === true;
    if (!after.boards) after.perm = false;
    const ch = delegateChanged(before, after);
    if (ch.on.length || ch.off.length) {
      await tx`update app.home_private set delegates = ${tx.json(after)}, updated_at = ${now}::timestamptz`;
      await writeAudit(tx, now, v.id, "delegate.set", { kind: "home", label: null }, ch);
    }
    return done(after);
  },
});

/* ── 관리 기록(주인만 · 25 문서 9장 ①) ───────────────────── */

/** 최근 것부터 AUDIT_SHOW줄 — "그 사람으로 내려가서" 읽어서 주인이 아니면 DB도 0줄을 내줘요(D7 B8 · I5) */
export const audit_list = defineDoor<null, AuditItem[]>({
  name: "audit_list",
  mode: "read",
  open: "signed_in",
  input: () => ({ ok: true, value: null }),
  run: async (ctx) => {
    if (!isOk(can(ctx.viewer, "audit.view"))) return FORBIDDEN;
    const rows = await ctx.tx`
      select id, at, actor_name, action, target_label, meta from app.audit_log order by id desc limit ${AUDIT_SHOW}`;
    return done(rows.map((r) => ({ id: String(r.id), at: iso(r.at)!, by_name: (r.actor_name as string | null) ?? null, action: r.action as string, target: (r.target_label as string | null) ?? null, meta: objectArg(r.meta) })));
  },
});
