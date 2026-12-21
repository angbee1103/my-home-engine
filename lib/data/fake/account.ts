/**
 * 가짜 문 — 계정(F2 신청 취소 · F6 로그인 · 가입 신청 · 다시 정하기 · F21 ① 내 정보 · 탈퇴).
 *
 * 지키는 것(D2 2장 · 6장 · D8 19-2):
 * - 로그인 실패는 **한 가지 문구**(아이디가 없는지 · 비밀번호가 틀렸는지 안 알림). 없는 아이디도 똑같이 세고 잠가요.
 * - 승인 대기 · 거절됨은 **비밀번호까지 맞았을 때만** 알려요(아이디만으로 남의 가입 상태를 알 수 없게).
 * - 잠금은 먼저 세고 나서 확인해요(한꺼번에 여러 번 보내 잠금을 넘지 못하게 — X1-18).
 *   서버에서는 "아이디 + 접속한 곳"의 해시로 세요(D2 12장 D). 가짜는 아이디만 · 메모리에만(새로 고치면 풀려요).
 * - 초대 코드 · 다시 정하기 코드도 한 가지 문구(틀림 · 기한 끝 · 다 씀을 구분하지 않음).
 * - "이미 쓰는 아이디예요 / 이름이에요"는 알려 줘요(확정). 이름은 닮은 글자까지 같은 이름으로 봐요(X1-79).
 * - 거절된 신청은 아이디 · 닉네임을 붙잡지 않아요 — 같은 아이디나 닉네임으로 새 신청이 오면 지우고 받아요(X1-12).
 * - 비밀번호는 문 밖으로 나가지 않아요(가짜는 글자 그대로 두지만 어떤 답에도 안 실어요).
 */

import { can, isOk } from "@/lib/auth/can";
import { JOIN_FLOOD, JOIN_TRY, LOGIN_LOCK, PENDING_MAX, RESET_LOCK } from "@/lib/config/limits";
import { nameKey } from "@/lib/text/names";
import type { FakeDb, MemberRow, MyAccount, MyApplication, Result, SignInResult } from "../types";
import { checkAccountPassword, checkJoinAnswer, checkLoginId, checkNickname } from "../validate";
import { FORBIDDEN } from "./read";
import { clearCount, clearPasses, countHits, getDb, mutate, setSession } from "./store";
import { currentViewer, nicknameOf } from "./targets";
import { dropDevicesOf, dropNotifyOf, noteJoin, recount } from "./notify";
import { noteAudit } from "./audit";

const ok = <T>(data: T): Result<T> => ({ ok: true, data: structuredClone(data) });
const lockedAnswer = { ok: false as const, error: "blocked" as const, reason: "locked", left: 0 };

/** 먼저 한 번 세고, 넘었으면 확인하지 않아요(X1-18) */
function countTry(key: string, lock: { tries: number; minutes: number }): { over: boolean; left: number } {
  const n = countHits(key, lock.minutes * 60_000, true);
  return { over: n > lock.tries, left: Math.max(0, lock.tries - n) };
}

const wrongAnswer = (left: number) => ({ ok: false as const, error: "blocked" as const, reason: left <= 0 ? "locked" : "wrong", left });

function findLogin(d: FakeDb, loginId: string): MemberRow | undefined {
  return d.members.find((m) => m.login_id === loginId);
}

function passwordMatches(d: FakeDb, memberId: string, password: string): boolean {
  return d.member_secrets.some((s) => s.member_id === memberId && s.pw === password);
}

/* ── 로그인 ─────────────────────────────────────────────── */

export type SignInInput = { login_id: unknown; password: unknown; keep?: unknown };

/** 로그인(D2 2-4 · D4 7장) — 맞으면 그 사람으로 · 로그인 유지(keep)는 KEEP_DAYS(가짜는 표시만 남겨요) */
export async function sign_in(input: SignInInput): Promise<Result<SignInResult>> {
  const rawId = typeof input.login_id === "string" ? input.login_id.trim().toLowerCase() : "";
  const pw = typeof input.password === "string" ? input.password : "";
  const fields = [!rawId && "login_id", !pw && "password"].filter((x): x is string => !!x);
  if (fields.length) return { ok: false, error: "invalid", fields };

  const key = `login:${rawId}`;
  const t = countTry(key, LOGIN_LOCK);
  if (t.over) return lockedAnswer;

  const d = getDb();
  const m = findLogin(d, rawId);
  if (!m || !passwordMatches(d, m.id, pw)) return wrongAnswer(t.left);

  clearCount(key);
  mutate((db) => {
    const row = db.members.find((x) => x.id === m.id);
    if (row) row.last_seen_at = new Date().toISOString(); // 멤버 탭의 "마지막 접속"(F21)
  });
  setSession({ id: m.id, keepLogin: input.keep === true });
  clearPasses();
  return ok({ status: m.role === "pending" ? "pending" : m.role === "rejected" ? "rejected" : "in" });
}

/* ── 가입 신청 ──────────────────────────────────────────── */

export type JoinInput = {
  nickname: unknown;
  login_id: unknown;
  password: unknown;
  password2?: unknown;
  invite?: unknown;
  answer?: unknown;
  age_ok?: unknown;
};

/**
 * 가입 신청(D2 2-2) — 되면 승인 대기로 로그인돼요(승인 대기 화면으로).
 * 고칠 곳이 있으면 invalid + fields(칸 이름 · 이미 쓰는 것은 `login_id_taken` · `nickname_taken`).
 * 막히면 blocked + reason: join_closed(받지 않음) · flood(너무 자주) · pending_full(대기가 꽉 참).
 */
export async function join_apply(input: JoinInput): Promise<Result<{ status: "pending" }>> {
  const d = getDb();
  const v = currentViewer(d);
  const hour = 3600_000;
  // 보낸 신청을 먼저 세요(값이 틀려 거절될 신청도 — JOIN_TRY · 서버 문의 앞 걸음과 같은 차례 · 27 문서 2장 라)
  const tries = countHits("join_try:here", hour, true);
  const mode = d.home_public.join_mode;
  const a = can(v, "join.apply", { mode });
  if (a.result === "hidden") return FORBIDDEN; // 이미 계정이 있는 사람
  if (a.result === "blocked") return { ok: false, error: "blocked", reason: a.reason };
  if (tries > JOIN_TRY.perHour) return { ok: false, error: "blocked", reason: "flood" };

  if (countHits("join:here", hour, false) >= JOIN_FLOOD.perHour) return { ok: false, error: "blocked", reason: "flood" };
  if (d.members.filter((m) => m.role === "pending").length >= PENDING_MAX) return { ok: false, error: "blocked", reason: "pending_full" };

  const fields: string[] = [];
  const nick = checkNickname(input.nickname);
  const id = checkLoginId(input.login_id);
  const pw = checkAccountPassword(input.password);
  const ans = checkJoinAnswer(d.home_public.join_q ? input.answer : undefined);
  if (!nick.ok) fields.push("nickname");
  if (!id.ok) fields.push("login_id");
  if (!pw.ok) fields.push("password");
  if (input.password2 !== undefined && input.password2 !== input.password) fields.push("password2");
  if (!ans.ok) fields.push("answer");
  // 거절된 줄은 견주지 않아요(X1-12)
  const live = d.members.filter((m) => m.role !== "rejected");
  if (id.ok && live.some((m) => m.login_id === id.value)) fields.push("login_id_taken");
  if (nick.ok && live.some((m) => nameKey(m.nickname) === nameKey(nick.value))) fields.push("nickname_taken");
  let inviteAt = -1;
  if (mode === "invite") {
    const code = typeof input.invite === "string" ? input.invite.trim().toUpperCase() : "";
    const now = new Date().toISOString();
    inviteAt = d.invite_codes.findIndex((c) => c.code === code && (c.expires_at === null || c.expires_at > now) && (c.uses_left === null || c.uses_left > 0));
    if (inviteAt < 0) fields.push("invite");
  }
  if (d.home_public.age_on && input.age_ok !== true) fields.push("age");
  if (fields.length || !nick.ok || !id.ok || !pw.ok) return { ok: false, error: "invalid", fields };

  const memberId = `u-${id.value}-${Date.now().toString(36)}`;
  mutate((db) => {
    // 같은 아이디 · 닮은 닉네임의 거절된 줄은 지우고 받아요(X1-12)
    const gone = new Set(db.members.filter((m) => m.role === "rejected" && (m.login_id === id.value || nameKey(m.nickname) === nameKey(nick.value))).map((m) => m.id));
    db.members = db.members.filter((m) => !gone.has(m.id));
    db.member_secrets = db.member_secrets.filter((s) => !gone.has(s.member_id));
    db.members.push({
      id: memberId,
      login_id: id.value,
      nickname: nick.value,
      role: "pending",
      applied_at: new Date().toISOString(),
      approved_at: null,
      answer: ans.ok && ans.value.trim() ? ans.value.trim() : null,
      age_ok: d.home_public.age_on ? true : null,
    });
    db.member_secrets.push({ member_id: memberId, pw: pw.value });
    const inv = inviteAt >= 0 ? db.invite_codes[inviteAt] : undefined;
    if (inv && inv.uses_left !== null) inv.uses_left -= 1;
    noteJoin(db, memberId); // 주인 · "가입 승인"을 맡은 공동 작성자에게 알림(F22 · D8 4-2)
  });
  countHits("join:here", hour, true);
  setSession({ id: memberId, keepLogin: false });
  clearPasses();
  return ok({ status: "pending" });
}

/** 내 가입 신청(승인 대기 · 거절된 본인만) — 승인 대기 화면의 "닉네임 · 아이디 · 신청한 날" */
export async function my_application(): Promise<Result<MyApplication>> {
  const d = getDb();
  const v = currentViewer(d);
  const m = v.id ? d.members.find((x) => x.id === v.id) : undefined;
  if (!m || (m.role !== "pending" && m.role !== "rejected")) return FORBIDDEN;
  return ok({ nickname: m.nickname, login_id: m.login_id, applied_at: m.applied_at, state: m.role });
}

/**
 * 가입 신청 취소(승인 대기만 — D2 2-1 · D4 3-1 다).
 * 신청한 계정을 지우고 로그아웃해요. 아이디 · 닉네임이 풀려요. 되돌릴 수 없어요.
 */
export async function join_cancel(): Promise<Result<{ done: true }>> {
  const d = getDb();
  const v = currentViewer(d);
  if (!isOk(can(v, "account.cancel"))) return FORBIDDEN;
  mutate((db) => {
    db.members = db.members.filter((m) => m.id !== v.id);
    db.member_secrets = db.member_secrets.filter((s) => s.member_id !== v.id);
    db.drafts = db.drafts.filter((r) => r.owner_id !== v.id); // 나가면 쓰던 글도 지워져요(D3 5-6)
    db.log_styles = db.log_styles.filter((r) => r.owner_id !== v.id); // 기억한 로그 글 모양도(본인만의 것)
    db.book_presets = db.book_presets.filter((r) => r.owner_id !== v.id); // 리플레이북 설정 묶음도(본인만의 것)
    db.files = db.files.filter((f) => !(f.owner_id === v.id && f.state !== "post")); // 아무 데도 안 붙은 그 사람의 사진도(D8 3-4)
    if (v.id) dropNotifyOf(db, v.id); // 알림 · 알림 설정 · 기기 알림 기기도(D8 3-4)
    recount(db, "join");
  });
  setSession({ id: null, keepLogin: false });
  clearPasses();
  return { ok: true, data: { done: true } };
}

/* ── 비밀번호 다시 정하기(D2 2-5 · 메일 없음 · 주인이 만든 코드) ── */

export type ResetInput = { login_id: unknown; code: unknown; password?: unknown };

function findResetCode(d: FakeDb, loginId: string, code: string) {
  const m = findLogin(d, loginId);
  if (!m) return null;
  const now = new Date().toISOString();
  const row = d.reset_codes.find((r) => r.member_id === m.id && r.code === code && r.expires_at > now);
  return row ? { member: m, row } : null;
}

function normCode(raw: unknown): string {
  return typeof raw === "string" ? raw.trim().toUpperCase() : "";
}

/** ① 아이디 + 코드(RESET_LOCK) — 무엇이 틀렸는지 · 시간이 지났는지 구분하지 않아요 */
export async function reset_check(input: ResetInput): Promise<Result<{ ok: true }>> {
  const loginId = typeof input.login_id === "string" ? input.login_id.trim().toLowerCase() : "";
  const code = normCode(input.code);
  const fields = [!loginId && "login_id", !code && "code"].filter((x): x is string => !!x);
  if (fields.length) return { ok: false, error: "invalid", fields };
  const key = `reset:${loginId}`;
  const t = countTry(key, RESET_LOCK);
  if (t.over) return lockedAnswer;
  if (!findResetCode(getDb(), loginId, code)) return wrongAnswer(t.left);
  clearCount(key);
  return ok({ ok: true as const });
}

/**
 * ② 새 비밀번호 — 코드를 한 번 더 같이 확인해요(X1-82). 바꾸면 코드는 사라지고,
 * 그 사람의 모든 기기에서 로그아웃돼요(D2 2-4). 가짜는 이 브라우저가 그 사람이면 로그아웃.
 */
export async function reset_set(input: ResetInput): Promise<Result<{ done: true }>> {
  const loginId = typeof input.login_id === "string" ? input.login_id.trim().toLowerCase() : "";
  const code = normCode(input.code);
  const pw = checkAccountPassword(input.password);
  if (!pw.ok) return { ok: false, error: "invalid", fields: ["password"] };
  const key = `reset:${loginId}`;
  const t = countTry(key, RESET_LOCK);
  if (t.over) return lockedAnswer;
  const d = getDb();
  const hit = findResetCode(d, loginId, code);
  if (!hit) return wrongAnswer(t.left);
  const memberId = hit.member.id;
  mutate((db) => {
    db.member_secrets = db.member_secrets.filter((s) => s.member_id !== memberId);
    db.member_secrets.push({ member_id: memberId, pw: pw.value });
    db.reset_codes = db.reset_codes.filter((r) => r.member_id !== memberId);
    dropDevicesOf(db, memberId); // 모든 기기가 로그아웃되니 기기 알림도 끊어요(D8 4-5)
  });
  clearCount(key);
  clearCount(`login:${loginId}`);
  if (currentViewer(getDb()).id === memberId) {
    setSession({ id: null, keepLogin: false });
    clearPasses();
  }
  return ok({ done: true as const });
}

/* ── 내 정보 · 탈퇴(F21 ① · 시안 12-8 · D2 2-6 · 4-7) ─────────── */

/** 내 정보 — 본인만(멤버 · 세계 전용 멤버 · 공동 작성자 · 주인). 비밀번호는 실리지 않아요 */
export async function my_account(): Promise<Result<MyAccount>> {
  const d = getDb();
  const v = currentViewer(d);
  if (!isOk(can(v, "account.self"))) return FORBIDDEN;
  const m = d.members.find((x) => x.id === v.id)!;
  return ok({ nickname: m.nickname, login_id: m.login_id, role: v.role });
}

/** 닉네임 바꾸기 — NICK_LEN · 다른 사람과 같은(닮은 글자 포함 — X1-79) 이름은 안 돼요. 거절된 신청의 이름은 견주지 않아요(X1-12) */
export async function account_nickname(raw: unknown): Promise<Result<MyAccount>> {
  const d = getDb();
  const v = currentViewer(d);
  if (!isOk(can(v, "account.self"))) return FORBIDDEN;
  const nick = checkNickname(raw);
  if (!nick.ok) return { ok: false, error: "invalid", fields: ["nickname"] };
  if (d.members.some((m) => m.id !== v.id && m.role !== "rejected" && nameKey(m.nickname) === nameKey(nick.value))) return { ok: false, error: "invalid", fields: ["nickname_taken"] };
  mutate((db) => {
    const row = db.members.find((x) => x.id === v.id);
    if (row) row.nickname = nick.value;
  });
  return my_account();
}

/**
 * 비밀번호 바꾸기 — 지금 비밀번호를 한 번 더 물어요(LOGIN_LOCK과 같은 횟수로 세요 · 먼저 세고 확인 — X1-18).
 * 바꾸면 그 사람의 다른 기기는 모두 로그아웃돼요(서버 · D2 2-4). 이 기기는 그대로예요(가짜는 기기가 하나라 표시만).
 */
export async function account_password(input: { current?: unknown; next?: unknown }): Promise<Result<{ done: true }>> {
  const d = getDb();
  const v = currentViewer(d);
  if (!isOk(can(v, "account.self")) || !v.id) return FORBIDDEN;
  const cur = typeof input.current === "string" ? input.current : "";
  const next = checkAccountPassword(input.next, "next");
  if (!cur || !next.ok) return { ok: false, error: "invalid", fields: [!cur && "current", !next.ok && "next"].filter((x): x is string => !!x) };
  const key = `pwchange:${v.id}`;
  const t = countTry(key, LOGIN_LOCK);
  if (t.over) return lockedAnswer;
  if (!passwordMatches(d, v.id, cur)) return wrongAnswer(t.left);
  if (cur === next.value) return { ok: false, error: "invalid", fields: ["same"] };
  const id = v.id;
  mutate((db) => {
    db.member_secrets = db.member_secrets.filter((s) => s.member_id !== id);
    db.member_secrets.push({ member_id: id, pw: next.value });
    db.reset_codes = db.reset_codes.filter((r) => r.member_id !== id);
    dropDevicesOf(db, id); // 다른 기기는 로그아웃 — 기기 알림도 끊어요(D8 4-5 · 이 기기는 다시 켜면 돼요)
  });
  clearCount(key);
  return ok({ done: true as const });
}

/**
 * 탈퇴(멤버 · 세계 전용 멤버 · 공동 작성자 — 주인은 없음). 화면에서 "탈퇴"를 그대로 써야 눌려요(D4 3-1 다).
 * 글 · 댓글은 남고 이름은 "나간 멤버". 계정 · 쓰던 글 · 아무 데도 안 붙은 사진은 지우고 로그아웃해요(D2 2-6 · D8 3-4).
 */
export async function account_leave(confirm: unknown): Promise<Result<{ done: true }>> {
  const d = getDb();
  const v = currentViewer(d);
  if (!isOk(can(v, "account.leave")) || !v.id) return FORBIDDEN;
  if (confirm !== "탈퇴") return { ok: false, error: "invalid", fields: ["confirm"] };
  const id = v.id;
  mutate((db) => {
    noteAudit(db, id, "member.leave", { kind: "member", label: nicknameOf(db, id) }); // 이름이 지워지기 전에
    db.members = db.members.filter((m) => m.id !== id);
    db.member_secrets = db.member_secrets.filter((s) => s.member_id !== id);
    db.reset_codes = db.reset_codes.filter((r) => r.member_id !== id);
    db.drafts = db.drafts.filter((r) => r.owner_id !== id);
    db.log_styles = db.log_styles.filter((r) => r.owner_id !== id);
    db.book_presets = db.book_presets.filter((r) => r.owner_id !== id);
    db.files = db.files.filter((f) => !(f.owner_id === id && f.state !== "post"));
    dropNotifyOf(db, id);
  });
  setSession({ id: null, keepLogin: false });
  clearPasses();
  return ok({ done: true as const });
}
