import "server-only";
import { noteJoin } from "../notify/make";
import { recount } from "../notify/recount";
import { can, isOk } from "@/lib/auth/can";
import { JOIN_FLOOD, JOIN_TRY, LOGIN_IP_LOCK, LOGIN_LOCK, PENDING_MAX, PW_MAX, RESET_LOCK } from "@/lib/config/limits";
import type { MyApplication, SignInResult } from "@/lib/data/types";
import { checkAccountPassword, checkJoinAnswer, checkLoginId, checkNickname } from "@/lib/data/validate";
import { nameKey } from "@/lib/text/names";
import { normCode, resetCodeHash } from "../codes";
import type { Tx } from "../db";
import { FORBIDDEN, defineDoor, invalid, type GuardCtx } from "../door";
import { addClaim, findLink, lockClaims, releaseClaims, takeLink } from "@/lib/world/server/link";
import { newId } from "../ids";
import { hashPassword, verifyNobody, verifyPassword } from "../password";
import { clientKey, lockHit, rateClear, rateHit, ratePeek } from "../rate";

/**
 * 계정의 문(D2 2장 · 6장 · D8 19-2 · 25 문서 6장 B2) — 가짜 문(lib/data/fake/account.ts · index.ts)과 같은 이름 · 같은 답.
 *
 * 지키는 것:
 * - 로그인 실패는 **한 가지 답**(아이디가 없는지 · 비밀번호가 틀렸는지 안 알림). 없는 아이디에도 같은 세기의 비밀번호 계산을 한 번 해요(A1).
 * - 잠금은 "아이디 + 접속한 곳"으로 **먼저 세고 나서** 견줘요(A2 · A3 · X1-18). 아이디를 바꿔 가며 두드리는 것은 접속한 곳만으로도 세요
 *   (LOGIN_IP_LOCK — 비밀번호 계산이 CPU 시간을 쓰니까 · D10 7장).
 * - 승인 대기 · 거절됨은 **비밀번호까지 맞았을 때만** 알려요(A4).
 * - 초대 코드 · 다시 정하기 코드는 한 가지 답(틀림 · 기한 끝 · 다 씀 · 지움을 구분하지 않음 — A5 · A6).
 * - 가입 신청은 정해진 칸만 읽어요(역할 · 승인 값을 끼워 보내도 승인 대기로만 — A8). "이미 쓰는 아이디 / 이름"은 알려 줘요(확정).
 * - 거절된 신청은 아이디 · 닉네임을 붙잡지 않아요(같은 이름으로 새 신청이 오면 지우고 받아요 — A19 · X1-12).
 * - 비밀번호를 바꾸면 그 사람의 **모든 기기**가 다음 요청부터 손님이에요(D2 2-4 · 실험 9 · 10).
 */

const LOCKED = { ok: false as const, error: "blocked" as const, reason: "locked", left: 0 };
const wrong = (left: number) => ({ ok: false as const, error: "blocked" as const, reason: left <= 0 ? "locked" : "wrong", left });
const leftOf = (pre: Readonly<Record<string, unknown>>) => (typeof pre.left === "number" ? pre.left : 0);
const objectArg = (args: readonly unknown[]): Record<string, unknown> => (args[0] && typeof args[0] === "object" ? (args[0] as Record<string, unknown>) : {});
/** 아이디 칸: 앞뒤 빈칸 떼고 소문자(D2 2-4) · 말이 안 되게 긴 값은 잘라요(세는 열쇠가 길어지지 않게) */
const idOf = (raw: unknown) => (typeof raw === "string" ? raw.trim().toLowerCase().slice(0, 64) : "");
const lockKey = (id: string, headers: Headers) => `${id}\n${clientKey(headers)}`;

/* ── 로그인 · 로그아웃 ─────────────────────────────────────── */

type SignIn = { login_id: string; password: string; keep: boolean };

export const sign_in = defineDoor<SignIn, SignInResult>({
  name: "sign_in",
  mode: "write",
  open: "anyone",
  input: (args) => {
    const raw = objectArg(args);
    const login_id = idOf(raw.login_id);
    const password = typeof raw.password === "string" ? raw.password : "";
    const fields = [!login_id && "login_id", !password && "password"].filter((x): x is string => !!x);
    if (fields.length) return { ok: false, fail: invalid(...fields) };
    return { ok: true, value: { login_id, password, keep: raw.keep === true } };
  },
  guard: async (pre, input) => {
    const ip = await lockHit(pre.db, "login_ip", clientKey(pre.headers), LOGIN_IP_LOCK, pre.now);
    const hit = await lockHit(pre.db, "login", lockKey(input.login_id, pre.headers), LOGIN_LOCK, pre.now);
    if (hit.over || ip.over) return LOCKED;
    pre.note.left = hit.left;
    return null;
  },
  run: async (ctx, input) => {
    const { tx, now } = ctx;
    // 같은 아이디는 거절되지 않은 줄 하나 + 거절된 줄 하나까지 있을 수 있어요(X1-12) — 거절되지 않은 쪽이 먼저
    const [m] = await tx`
      select m.id, m.role, s.pw_hash from app.members m left join app.member_secrets s on s.member_id = m.id
      where m.login_id = ${input.login_id} order by (m.role = 'rejected') limit 1`;
    if (input.password.length > PW_MAX) {
      await verifyNobody(input.password.slice(0, PW_MAX));
      return wrong(leftOf(ctx.pre));
    }
    const verdict = await verifyPassword((m?.pw_hash as string | null | undefined) ?? null, input.password);
    if (!m || !verdict.ok) return wrong(leftOf(ctx.pre));
    const id = m.id as string;
    if (verdict.weaker) await tx`update app.member_secrets set pw_hash = ${await hashPassword(input.password)} where member_id = ${id}`;
    await tx`update app.members set last_seen_at = ${now}::timestamptz where id = ${id}`;
    await rateClear(tx, "login", lockKey(input.login_id, ctx.headers));
    await ctx.session.start(id, input.keep);
    const role = m.role as string;
    return { ok: true, data: { status: role === "pending" ? "pending" : role === "rejected" ? "rejected" : "in" } };
  },
});

/**
 * 로그아웃 — 이 기기의 로그인 표시를 지워요(누구나 · 홈이 준비되지 않았어도).
 * 기기 알림 줄(endpoint)도 같이 지워요("기기 주소 + 그 사람"으로만 — D9 3장 6번 · B13).
 */
export const sign_out = defineDoor<{ endpoint: string | null }, null>({
  name: "sign_out",
  mode: "write",
  open: "anyone",
  beforeReady: true,
  input: (args) => ({ ok: true, value: { endpoint: typeof args[0] === "string" ? args[0].slice(0, 2000) : null } }),
  run: async (ctx, { endpoint }) => {
    // 이 기기의 기기 알림 줄 — 로그아웃하는 사람 것만(남의 기기 주소를 보내도 0줄 · 손님이 보내도 0줄 — S21 · D9 3장 6번).
    // 로그인 줄을 지우면 거기에 매인 기기 줄도 DB가 같이 지워요(S9) — 주소가 와도 한 번 더 지워 둬요.
    if (endpoint && ctx.viewer.id) await ctx.tx`delete from app.push_devices where endpoint = ${endpoint} and member_id = ${ctx.viewer.id}`;
    await ctx.session.end();
    await ctx.pass.clear(); // 이 브라우저가 푼 비밀번호 글도 다시 잠가요(X1-80 · B4)
    return { ok: true, data: null };
  },
});

/* ── 가입 신청 ──────────────────────────────────────────── */

const HOUR = 3_600_000;

type JoinIn = { nickname: unknown; login_id: unknown; password: unknown; password2?: unknown; invite?: unknown; answer?: unknown; age_ok?: unknown; world_link?: unknown };

/** 승인 대기로 들어가는 칸만 골라요(그 밖의 칸 — 역할 · 승인한 때 · 번호 — 은 버려요 · A8) */
function pickJoin(raw: Record<string, unknown>): JoinIn {
  return { nickname: raw.nickname, login_id: raw.login_id, password: raw.password, password2: raw.password2, invite: raw.invite, answer: raw.answer, age_ok: raw.age_ok, world_link: raw.world_link };
}

/** 쓸 수 있는 초대 코드인가(틀림 · 기한 지남 · 다 씀 · 지움 = 모두 "아니요") */
async function inviteOk(tx: Tx, code: string, now: Date): Promise<boolean> {
  if (!code) return false;
  const [r] = await tx`
    select 1 from app.invite_codes
    where code = ${code} and (expires_at is null or expires_at > ${now}::timestamptz) and (uses_left is null or uses_left > 0)`;
  return !!r;
}

export const join_apply = defineDoor<JoinIn, { status: "pending" }>({
  name: "join_apply",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: pickJoin(objectArg(args)) }),
  // 보낸 신청을 접속한 곳마다 **먼저** 세요(값이 틀려 거절될 신청도 · 거래 밖이라 거절로 끝나도 남아요) — "이미 쓰는 아이디 / 닉네임"을
  // 끝없이 물어보지 못하게(JOIN_TRY · V1 보안 점검 1차 · 27 문서 2장 라 · 정답지 A9-b). 답은 문 안에서 정해요(가짜 문과 같은 차례)
  guard: async (pre) => {
    const hit = await rateHit(pre.db, "join_try", clientKey(pre.headers), HOUR, pre.now);
    pre.note.tryOver = hit.n > JOIN_TRY.perHour;
    return null;
  },
  run: async (ctx, input) => {
    const { tx, now } = ctx;
    const [home] = await tx`select join_mode, join_q, age_on from app.home_public limit 1`;
    const mode = home!.join_mode as "open" | "invite" | "closed";
    const a = can(ctx.viewer, "join.apply", { mode });
    if (a.result === "hidden") return FORBIDDEN; // 이미 계정이 있는 사람(승인 대기 포함 — A11-a)
    if (a.result === "blocked") return { ok: false, error: "blocked", reason: a.reason };
    if (ctx.pre.tryOver === true) return { ok: false, error: "blocked", reason: "flood" };

    const ip = clientKey(ctx.headers);
    const hour = HOUR;
    if ((await ratePeek(tx, "join", ip, now)) >= JOIN_FLOOD.perHour) return { ok: false, error: "blocked", reason: "flood" };
    const [p] = await tx`select count(*)::int as n from app.members where role = 'pending'`;
    if ((p!.n as number) >= PENDING_MAX) return { ok: false, error: "blocked", reason: "pending_full" };

    const fields: string[] = [];
    const nick = checkNickname(input.nickname);
    const id = checkLoginId(input.login_id);
    const pw = checkAccountPassword(input.password);
    const ans = checkJoinAnswer((home!.join_q as string) ? input.answer : undefined);
    if (!nick.ok) fields.push("nickname");
    if (!id.ok) fields.push("login_id");
    if (!pw.ok || (typeof input.password === "string" && input.password.length > PW_MAX)) fields.push("password");
    if (input.password2 !== undefined && input.password2 !== input.password) fields.push("password2");
    if (!ans.ok) fields.push("answer");
    const key = nick.ok ? nameKey(nick.value) : "";
    // 거절된 줄은 견주지 않아요(X1-12)
    if (id.ok && (await tx`select 1 from app.members where login_id = ${id.value} and role <> 'rejected'`).length) fields.push("login_id_taken");
    if (nick.ok && (await tx`select 1 from app.members where name_key = ${key} and role <> 'rejected'`).length) fields.push("nickname_taken");
    const invite = typeof input.invite === "string" ? input.invite.trim().toUpperCase().slice(0, 64) : "";
    // 세계 초대 링크로 왔으면 초대 코드는 필요 없어요(D2 2-2) — 대신 링크가 맞아야 해요(틀림 · 끝남 · 다 씀 · 지움 = 같은 답)
    const byLink = input.world_link !== undefined && input.world_link !== null;
    if (byLink && !(await findLink(tx, input.world_link, now))) fields.push("link");
    if (mode === "invite" && !byLink && !(await inviteOk(tx, invite, now))) fields.push("invite");
    if (home!.age_on === true && input.age_ok !== true) fields.push("age");
    if (fields.length || !nick.ok || !id.ok || !pw.ok) return invalid(...fields);

    // 도배 막기: 된 신청만 세요(이 거래가 없던 일이 되면 센 것도 같이 — 둘이 동시에 와도 한도를 못 넘어요)
    const hit = await rateHit(tx, "join", ip, hour, now);
    if (hit.n > JOIN_FLOOD.perHour) return { ok: false, error: "blocked", reason: "flood" };
    // 초대 코드 · 세계 초대 링크의 남은 횟수는 "남아 있을 때만" 한 번에 줄여요(남은 1에 둘이 와도 한 사람만 — R2 · 늦은 쪽은 틀린 코드와 같은 말)
    const link = byLink ? await takeLink(tx, input.world_link, now) : null;
    if (byLink && !link) return invalid("link");
    if (mode === "invite" && !byLink) {
      const used = await tx`
        update app.invite_codes set uses_left = case when uses_left is null then null else uses_left - 1 end
        where code = ${invite} and (expires_at is null or expires_at > ${now}::timestamptz) and (uses_left is null or uses_left > 0)
        returning code`;
      if (!used.length) return invalid("invite");
    }
    // 같은 아이디 · 닮은 닉네임의 거절된 줄은 지우고 받아요(그 사람의 비밀번호 지문 · 로그인 표시도 같이 지워져요 — X1-12)
    await tx`delete from app.members where role = 'rejected' and (login_id = ${id.value} or name_key = ${key})`;
    const memberId = newId();
    const answer = ans.ok && ans.value.trim() ? ans.value.trim() : null;
    const made = await tx`
      insert into app.members (id, login_id, nickname, name_key, role, applied_at, answer, age_ok)
      values (${memberId}, ${id.value}, ${nick.value}, ${key}, 'pending', ${now}::timestamptz, ${answer}, ${home!.age_on === true ? true : null})
      on conflict do nothing
      returning id`;
    if (!made.length) {
      // 같은 순간에 같은 아이디 · 이름이 먼저 들어갔어요(R4) — 늦은 쪽은 "이미 쓰는 …"
      const taken: string[] = [];
      if ((await tx`select 1 from app.members where login_id = ${id.value} and role <> 'rejected'`).length) taken.push("login_id_taken");
      if ((await tx`select 1 from app.members where name_key = ${key} and role <> 'rejected'`).length) taken.push("nickname_taken");
      return invalid(...(taken.length ? taken : ["login_id_taken"]));
    }
    await tx`insert into app.member_secrets (member_id, pw_hash, changed_at) values (${memberId}, ${await hashPassword(pw.value)}, ${now}::timestamptz)`;
    if (link) await addClaim(tx, memberId, link, now); // 승인되면 그 세계에 "초대받음"(join_decide)
    // 주인 · "가입 승인"을 맡은 공동 작성자에게 알림(신청이 여럿이면 한 줄 · 이름은 안 실어요 — G15 · 가짜 문 noteJoin · B13)
    await noteJoin(ctx, memberId);
    await ctx.session.start(memberId, false);
    return { ok: true, data: { status: "pending" as const } };
  },
});

/** 내 가입 신청(승인 대기 · 거절된 본인만) — 그 사람으로 내려가서 읽어요(남의 줄은 DB가 안 내줘요) */
export const my_application = defineDoor<null, MyApplication>({
  name: "my_application",
  mode: "read",
  open: "signed_in",
  input: () => ({ ok: true, value: null }),
  run: async (ctx) => {
    const [m] = await ctx.tx`select nickname, login_id, applied_at, role from app.members where id = ${ctx.viewer.id}`;
    if (!m || (m.role !== "pending" && m.role !== "rejected")) return FORBIDDEN;
    return { ok: true, data: { nickname: m.nickname as string, login_id: m.login_id as string, applied_at: (m.applied_at as Date).toISOString(), state: m.role as "pending" | "rejected" } };
  },
});

/**
 * 가입 신청 취소(승인 대기 — D2 2-1 · D4 3-1 다). 계정을 지우고 로그아웃해요. 아이디 · 닉네임이 풀려요. 되돌릴 수 없어요.
 * 그 사람의 비밀번호 지문 · 로그인 표시(모든 기기) · 다시 정하기 코드는 DB가 같이 지워요(줄이 멤버에 매여 있어요).
 * 쓰던 글 · 알림 · 사진처럼 뒤 묶음의 표도 그 표를 만들 때 같이 지워지게 매어요(B5 · B6 · B9 · B13).
 */
export const join_cancel = defineDoor<null, { done: true }>({
  name: "join_cancel",
  mode: "write",
  open: "signed_in",
  input: () => ({ ok: true, value: null }),
  run: async (ctx) => {
    if (!isOk(can(ctx.viewer, "account.cancel"))) return FORBIDDEN;
    await lockClaims(ctx.tx, ctx.viewer.id);
    await releaseClaims(ctx.tx, ctx.viewer.id!); // 세계 초대 링크로 온 신청이면 쓴 횟수를 돌려줘요(D6a 4-4)
    const gone = await ctx.tx`delete from app.members where id = ${ctx.viewer.id} and role in ('pending', 'rejected') returning id`;
    if (!gone.length) return FORBIDDEN;
    await recount(ctx.tx, "join", ctx.now); // 취소한 신청은 안 읽은 가입 알림의 수에서 빠져요
    await ctx.session.end();
    return { ok: true, data: { done: true as const } };
  },
});

/* ── 비밀번호 다시 정하기(D2 2-5 · 메일 없음 · 주인이 만든 코드) ── */

type ResetIn = { login_id: string; code: string; password: string };

const resetInput = (needPw: boolean) => (args: readonly unknown[]) => {
  const raw = objectArg(args);
  const login_id = idOf(raw.login_id);
  const code = normCode(raw.code);
  if (needPw) {
    const pw = checkAccountPassword(raw.password);
    if (!pw.ok || pw.value.length > PW_MAX) return { ok: false as const, fail: invalid("password") };
    return { ok: true as const, value: { login_id, code, password: pw.value } };
  }
  const fields = [!login_id && "login_id", !code && "code"].filter((x): x is string => !!x);
  if (fields.length) return { ok: false as const, fail: invalid(...fields) };
  return { ok: true as const, value: { login_id, code, password: "" } };
};

const resetGuard = async (pre: GuardCtx, input: ResetIn) => {
  const hit = await lockHit(pre.db, "reset", lockKey(input.login_id, pre.headers), RESET_LOCK, pre.now);
  if (hit.over) return LOCKED;
  pre.note.left = hit.left;
  return null;
};

/** 그 아이디의 살아 있는 코드가 이 코드인가 — 맞으면 그 사람의 번호 */
async function resetTarget(tx: Tx, loginId: string, code: string, now: Date): Promise<string | null> {
  if (!loginId || !code) return null;
  const [m] = await tx`select id from app.members where login_id = ${loginId} and role in ('member', 'co', 'world_only')`;
  if (!m) return null;
  const id = m.id as string;
  const hash = await resetCodeHash(tx, id, code);
  const [r] = await tx`select 1 from app.reset_codes where member_id = ${id} and code_hash = ${hash} and expires_at > ${now}::timestamptz`;
  return r ? id : null;
}

/** ① 아이디 + 코드(RESET_LOCK) — 무엇이 틀렸는지 · 시간이 지났는지 구분하지 않아요 */
export const reset_check = defineDoor<ResetIn, { ok: true }>({
  name: "reset_check",
  mode: "write", // 맞히면 센 횟수를 지워요
  open: "anyone",
  input: resetInput(false),
  guard: resetGuard,
  run: async (ctx, input) => {
    if (!(await resetTarget(ctx.tx, input.login_id, input.code, ctx.now))) return wrong(leftOf(ctx.pre));
    await rateClear(ctx.tx, "reset", lockKey(input.login_id, ctx.headers));
    return { ok: true, data: { ok: true as const } };
  },
});

/**
 * ② 새 비밀번호 — 코드를 한 번 더 같이 확인해요(X1-82). 바꾸면 코드는 사라지고(두 곳에서 동시에 써도 한 번만 — R3),
 * 그 사람의 **모든 기기**에서 로그아웃돼요(D2 2-4). 이 기기가 그 사람이었으면 이 기기도요.
 */
export const reset_set = defineDoor<ResetIn, { done: true }>({
  name: "reset_set",
  mode: "write",
  open: "anyone",
  input: resetInput(true),
  guard: resetGuard,
  run: async (ctx, input) => {
    const { tx, now } = ctx;
    const id = await resetTarget(tx, input.login_id, input.code, now);
    if (!id) return wrong(leftOf(ctx.pre));
    const hash = await resetCodeHash(tx, id, input.code);
    // "아직 있을 때만" 지워요 — 먼저 지운 쪽만 비밀번호를 바꿔요(R3)
    const used = await tx`delete from app.reset_codes where member_id = ${id} and code_hash = ${hash} and expires_at > ${now}::timestamptz returning member_id`;
    if (!used.length) return wrong(leftOf(ctx.pre));
    const pwHash = await hashPassword(input.password);
    await tx`
      insert into app.member_secrets (member_id, pw_hash, changed_at) values (${id}, ${pwHash}, ${now}::timestamptz)
      on conflict (member_id) do update set pw_hash = excluded.pw_hash, changed_at = excluded.changed_at`;
    await ctx.session.endAll(id);
    await rateClear(tx, "reset", lockKey(input.login_id, ctx.headers));
    await rateClear(tx, "login", lockKey(input.login_id, ctx.headers));
    return { ok: true, data: { done: true as const } };
  },
});
