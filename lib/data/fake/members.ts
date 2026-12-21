/**
 * 가짜 문 — 제어판 › 멤버(F21 ① · 시안 12-5 · 12-6 · D2 2장 · 3장 · 4-5 · 4-7 · D4 3-1 다 · 8장).
 *
 * 누가 무엇을(서버가 "무슨 일인가"로 봐요 — 화면에서 숨기는 것은 권한이 아니에요 · D2 3-3):
 * - member_list = "멤버 관리"(member.list). 비밀번호 · 가입 질문 답 · 코드는 안 실어요.
 * - member_role · member_kick · member_reset_code = 대상의 역할까지 봐요(D2 2-7):
 *   주인 → 멤버 · 공동 작성자 · 세계 전용 멤버 / 공동 작성자("멤버 관리") → 멤버 · 세계 전용 멤버만. 자기 자신은 누구도.
 *   V1에는 세계 전용 멤버를 주는 길이 없어요(바꿀 값 world_only는 거절 — D1 2-3).
 * - join_pending_list · join_decide = "가입 승인"(join.approve). 공동 작성자는 공동 작성자로 받을 수 없어요.
 * - join_config_get · join_config_set · invite_create · invite_delete = "가입 방식"(join.config · invite.manage).
 * - delegate_get · delegate_set = 주인만(delegate.manage — 스위치와 상관없이).
 * 손님 · 승인 대기 · 세계 전용 멤버 · 멤버 · 맡기기를 끈 공동 작성자는 거절이에요(시험 door-f21).
 *
 * - 내보내면 그 사람의 글 · 댓글은 남고 이름은 "나간 멤버"로 보여요. 계정 · 비밀번호 · 쓰던 글 · 코드는 지워요(D2 2-6 · D8 3-4).
 *   그 사람이 이 기기에서 로그인해 있었으면 다음 요청부터 손님이에요(가짜 — 서버는 그 사람의 모든 기기를 끊어요).
 * - 다시 정하기 코드는 한 사람에 하나(새로 만들면 옛 코드는 없어져요 · RESET_TTL · 한 번만). 화면은 만든 그때 한 번만 받아요.
 *   서버에서는 코드를 되돌려 읽을 수 없는 모양으로만 남기고, 공동 작성자가 만들면 주인에게 알림 · 관리 기록(F22 · 백엔드).
 * - 가입 질문 답 · 연령 확인 표시는 승인 · 거절이 끝나면 지워요(D2 2-2).
 * - 초대 코드는 서버가 무작위로 만들어요(INVITE_FORM — 헷갈리는 글자를 뺀 영어 대문자 + 숫자 10자).
 * - 바꾸는 일마다 관리 기록에 한 줄(누가 · 언제 · 무엇을 — 주인만 봐요 · ./audit.ts). 다시 정하기 코드는 기록에 안 적어요(만든 사실만).
 */

import { can, isOk } from "@/lib/auth/can";
import { DELEGATE_KEYS, DELEGATE_KEYS_V1, type DelegateKey, type Role } from "@/lib/config/keys";
import { AGE_TEXT_MAX, INVITE_CODE, INVITE_FORM, JOIN_Q_MAX, RESET_TTL } from "@/lib/config/limits";
import { cleanName } from "@/lib/text/names";
import type { AdminMember, Fail, FakeDb, InviteItem, JoinConfig, JoinMode, MemberRow, PendingApplicant, Result } from "../types";
import { FORBIDDEN, NOT_FOUND } from "./read";
import { getDb, mutate } from "./store";
import { currentViewer } from "./targets";
import { dropNotifyOf, noteCoReset, recount } from "./notify";
import { noteAudit } from "./audit";
import { delegateChanged, joinConfigChanged } from "../changes";

const invalid = (...fields: string[]): Fail => ({ ok: false, error: "invalid", fields });
const done = <T>(data: T): Result<T> => ({ ok: true, data: structuredClone(data) });

function refuse(a: ReturnType<typeof can>): Fail {
  if (a.result === "notfound") return NOT_FOUND;
  if (a.result === "blocked") return { ok: false, error: "blocked", reason: a.reason };
  return FORBIDDEN;
}

const HOME_ROLES = ["owner", "co", "member", "world_only"] as const;
type HomeRole = (typeof HOME_ROLES)[number];
const isHomeRole = (r: string): r is HomeRole => (HOME_ROLES as readonly string[]).includes(r);

function adminMember(m: MemberRow & { role: HomeRole }): AdminMember {
  return { id: m.id, nickname: m.nickname, login_id: m.login_id, role: m.role, joined_at: m.approved_at, last_seen_at: m.last_seen_at ?? null };
}

/** 무작위 글자(가짜는 브라우저의 crypto — 없으면 Math.random) */
function pick(n: number): string {
  const a = INVITE_FORM.alphabet;
  const out: string[] = [];
  try {
    const buf = new Uint32Array(n);
    crypto.getRandomValues(buf);
    for (const x of buf) out.push(a[x % a.length]!);
    return out.join("");
  } catch {
    for (let i = 0; i < n; i++) out.push(a[Math.floor(Math.random() * a.length)]!);
    return out.join("");
  }
}

/* ── 멤버 탭 ───────────────────────────────────────────── */

/** 멤버 목록(주인 · 공동 작성자 · 멤버 · 세계 전용 멤버 — 승인 대기 · 거절됨은 가입 승인 탭) · 차례 = 주인 → 공동 작성자 → 가입한 차례 */
export async function member_list(): Promise<Result<AdminMember[]>> {
  const d = getDb();
  const a = can(currentViewer(d), "member.list");
  if (!isOk(a)) return refuse(a);
  const rank: Record<HomeRole, number> = { owner: 0, co: 1, member: 2, world_only: 2 };
  const list = d.members
    .filter((m): m is MemberRow & { role: HomeRole } => isHomeRole(m.role))
    .sort((x, y) => rank[x.role] - rank[y.role] || (x.approved_at ?? x.applied_at).localeCompare(y.approved_at ?? y.applied_at))
    .map(adminMember);
  return done(list);
}

function homeMember(d: FakeDb, id: unknown): (MemberRow & { role: HomeRole }) | null {
  if (typeof id !== "string") return null;
  const m = d.members.find((x) => x.id === id);
  return m && isHomeRole(m.role) ? (m as MemberRow & { role: HomeRole }) : null;
}

/** 역할 바꾸기(확인 창 뒤 바로 — D4 8장). 바꿀 값: 멤버 · 공동 작성자(주인만) — V1에 세계 전용 멤버를 주는 길은 없어요 */
export async function member_role(id: unknown, to: unknown): Promise<Result<AdminMember>> {
  const d = getDb();
  const v = currentViewer(d);
  const m = homeMember(d, id);
  if (!m) return isOk(can(v, "member.list")) ? NOT_FOUND : FORBIDDEN;
  if (to !== "member" && to !== "co" && to !== "world_only") return invalid("to");
  const a = can(v, "member.role", { id: m.id, role: m.role, to: to as Role });
  if (!isOk(a)) return refuse(a);
  if (m.role === to) return done(adminMember(m));
  const from = m.role; // 아래에서 같은 줄을 고치기 전에(관리 기록의 "앞")
  const row = mutate((db) => {
    const r = db.members.find((x) => x.id === m.id)!;
    r.role = to;
    noteAudit(db, v.id, "member.role", { kind: "member", label: m.nickname }, { from, to });
    return { ...r } as MemberRow & { role: HomeRole };
  });
  return done(adminMember(row));
}

/** 그 사람이 남긴 "본인만의 것"을 지워요(나가면 — D2 2-6 · D8 3-4) */
function dropPersonal(db: FakeDb, id: string): void {
  db.members = db.members.filter((x) => x.id !== id);
  db.member_secrets = db.member_secrets.filter((s) => s.member_id !== id);
  db.reset_codes = db.reset_codes.filter((r) => r.member_id !== id);
  db.drafts = db.drafts.filter((r) => r.owner_id !== id);
  db.log_styles = db.log_styles.filter((r) => r.owner_id !== id);
  db.book_presets = db.book_presets.filter((r) => r.owner_id !== id);
  db.files = db.files.filter((f) => !(f.owner_id === id && f.state !== "post"));
  dropNotifyOf(db, id); // 알림 · 알림 설정 · 기기 알림 기기도(D8 3-4)
}

/** 내보내기(확인 창 · 되돌릴 수 없어요). 글 · 댓글은 남고 이름은 "나간 멤버" */
export async function member_kick(id: unknown): Promise<Result<{ done: true }>> {
  const d = getDb();
  const v = currentViewer(d);
  const m = homeMember(d, id);
  if (!m) return isOk(can(v, "member.list")) ? NOT_FOUND : FORBIDDEN;
  const a = can(v, "member.kick", { id: m.id, role: m.role });
  if (!isOk(a)) return refuse(a);
  const role = m.role;
  mutate((db) => {
    noteAudit(db, v.id, "member.kick", { kind: "member", label: m.nickname }, { role });
    dropPersonal(db, m.id);
  });
  return done({ done: true as const });
}

/** 다시 정하기 코드(RESET_TTL · 한 번만 · 한 사람에 하나). 답에만 한 번 실려요 — 다시 읽는 문은 없어요 */
export async function member_reset_code(id: unknown): Promise<Result<{ code: string; expires_at: string }>> {
  const d = getDb();
  const v = currentViewer(d);
  const m = homeMember(d, id);
  if (!m) return isOk(can(v, "member.list")) ? NOT_FOUND : FORBIDDEN;
  const a = can(v, "member.resetcode", { id: m.id, role: m.role });
  if (!isOk(a)) return refuse(a);
  const code = `R-${pick(4)}-${pick(4)}`;
  const expires_at = new Date(Date.now() + RESET_TTL.minutes * 60_000).toISOString();
  mutate((db) => {
    db.reset_codes = db.reset_codes.filter((r) => r.member_id !== m.id);
    db.reset_codes.push({ member_id: m.id, code, expires_at });
    noteCoReset(db, v.id, m.id); // 공동 작성자가 만들면 주인에게 알림(D2 2-5 · F22)
    noteAudit(db, v.id, "reset.create", { kind: "member", label: m.nickname }); // 코드는 안 적어요
  });
  return done({ code, expires_at });
}

/* ── 가입 승인 ─────────────────────────────────────────── */

export async function join_pending_list(): Promise<Result<PendingApplicant[]>> {
  const d = getDb();
  const a = can(currentViewer(d), "join.approve", {});
  if (!isOk(a)) return refuse(a);
  const list = d.members
    .filter((m) => m.role === "pending")
    .sort((x, y) => x.applied_at.localeCompare(y.applied_at))
    .map((m) => ({ id: m.id, nickname: m.nickname, login_id: m.login_id, applied_at: m.applied_at, answer: m.answer ?? null, age_ok: m.age_ok ?? null }));
  return done(list);
}

/**
 * 승인 · 거절(D2 2-3). 승인 = 고른 역할로(주인: 멤버 · 공동 작성자 / 공동 작성자: 멤버만) · 거절 = "거절됨"(REJECT_KEEP 뒤 저절로 지워짐).
 * 둘 다 가입 질문 답 · 연령 확인 표시를 지워요. 먼저 닿은 쪽만 돼요(신청 취소와 겹치면 없는 것 — D7 R19).
 */
export async function join_decide(id: unknown, input: unknown): Promise<Result<{ role: "member" | "co" | "rejected" }>> {
  const d = getDb();
  const v = currentViewer(d);
  const r = input && typeof input === "object" ? (input as Record<string, unknown>) : {};
  const approve = r.approve === true;
  const to = approve ? (r.to === undefined ? "member" : r.to) : undefined;
  if (approve && to !== "member" && to !== "co" && to !== "world_only") return invalid("to");
  const a = can(v, "join.approve", approve ? { to: to as Role } : {});
  if (!isOk(a)) return refuse(a);
  const m = typeof id === "string" ? d.members.find((x) => x.id === id && x.role === "pending") : undefined;
  if (!m) return NOT_FOUND;
  const role = approve ? (to as "member" | "co") : "rejected";
  mutate((db) => {
    const row = db.members.find((x) => x.id === m.id)!;
    row.role = role;
    row.answer = null;
    row.age_ok = null;
    if (approve) row.approved_at = new Date().toISOString();
    recount(db, "join");
    noteAudit(db, v.id, approve ? "join.approve" : "join.reject", { kind: "member", label: m.nickname }, approve ? { to: role } : {});
  });
  return done({ role });
}

/* ── 가입 방식 ─────────────────────────────────────────── */

function inviteItem(c: FakeDb["invite_codes"][number]): InviteItem {
  return { code: c.code, made_at: c.made_at ?? null, expires_at: c.expires_at, uses_left: c.uses_left };
}

export async function join_config_get(): Promise<Result<JoinConfig>> {
  const d = getDb();
  const a = can(currentViewer(d), "join.config");
  if (!isOk(a)) return refuse(a);
  const h = d.home_public;
  return done({ mode: h.join_mode, join_q: h.join_q, age_on: h.age_on, age_text: h.age_text, invites: d.invite_codes.map(inviteItem) });
}

const JOIN_MODES: readonly JoinMode[] = ["open", "invite", "closed"];

/** 가입 받기 · 가입 질문 · 연령 안내([저장] 줄로 — D4 8장). 보내지 않은 칸은 그대로 · 잘못된 칸이 하나라도 있으면 아무것도 안 바꿔요 */
export async function join_config_set(raw: unknown): Promise<Result<JoinConfig>> {
  const d = getDb();
  const v = currentViewer(d);
  const a = can(v, "join.config");
  if (!isOk(a)) return refuse(a);
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const allowed = ["mode", "join_q", "age_on", "age_text"];
  if (Object.keys(r).some((k) => !allowed.includes(k))) return invalid("patch");
  const bad: string[] = [];
  if ("mode" in r && !JOIN_MODES.includes(r.mode as JoinMode)) bad.push("mode");
  const q = "join_q" in r ? (typeof r.join_q === "string" ? cleanName(r.join_q) : null) : undefined;
  if (q === null || (q !== undefined && [...q].length > JOIN_Q_MAX)) bad.push("join_q");
  if ("age_on" in r && typeof r.age_on !== "boolean") bad.push("age_on");
  const t = "age_text" in r ? (typeof r.age_text === "string" ? cleanName(r.age_text) : null) : undefined;
  if (t === null || (t !== undefined && [...t].length > AGE_TEXT_MAX)) bad.push("age_text");
  const ageOn = "age_on" in r ? r.age_on === true : d.home_public.age_on;
  const ageText = t ?? d.home_public.age_text;
  if (ageOn && !ageText) bad.push("age_text_empty");
  if (bad.length) return invalid(...bad);
  mutate((db) => {
    const h = db.home_public;
    const before = { mode: h.join_mode, join_q: h.join_q, age_on: h.age_on, age_text: h.age_text };
    if ("mode" in r) h.join_mode = r.mode as JoinMode;
    if (typeof q === "string") h.join_q = q;
    if ("age_on" in r) h.age_on = ageOn;
    if (typeof t === "string") h.age_text = t;
    const after = { mode: h.join_mode, join_q: h.join_q, age_on: h.age_on, age_text: h.age_text };
    const fields = joinConfigChanged(before, after);
    if (fields.length) noteAudit(db, v.id, "join.config", { kind: "home", label: null }, { fields, ...(fields.includes("mode") ? { mode: after.mode } : {}) });
  });
  return join_config_get();
}

/** 초대 코드 만들기(확인 창 뒤 바로) — 끝나는 날(일 · null = 없음) · 쓸 수 있는 횟수(null = 제한 없음)는 INVITE_CODE의 값만 */
export async function invite_create(raw: unknown): Promise<Result<InviteItem>> {
  const d = getDb();
  const v = currentViewer(d);
  const a = can(v, "invite.manage");
  if (!isOk(a)) return refuse(a);
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const days = r.days === undefined ? INVITE_CODE.defaultExpiryDays : r.days;
  const uses = r.uses === undefined ? INVITE_CODE.defaultUses : r.uses;
  if (!(INVITE_CODE.expiryDays as readonly unknown[]).includes(days)) return invalid("days");
  if (!(INVITE_CODE.uses as readonly unknown[]).includes(uses)) return invalid("uses");
  let code = pick(INVITE_FORM.minLength);
  while (d.invite_codes.some((c) => c.code === code)) code = pick(INVITE_FORM.minLength);
  const now = Date.now();
  const row = {
    code,
    made_at: new Date(now).toISOString(),
    expires_at: days === null ? null : new Date(now + (days as number) * 86_400_000).toISOString(),
    uses_left: uses as number | null,
  };
  mutate((db) => {
    db.invite_codes.push(row);
    noteAudit(db, v.id, "invite.create", { kind: "invite", label: code }, { days, uses });
  });
  return done(inviteItem(row));
}

/** 초대 코드 지우기(확인 창 · 되돌릴 수 없어요). 이미 들어온 사람은 그대로 */
export async function invite_delete(code: unknown): Promise<Result<{ done: true }>> {
  const d = getDb();
  const v = currentViewer(d);
  const a = can(v, "invite.manage");
  if (!isOk(a)) return refuse(a);
  if (typeof code !== "string" || !d.invite_codes.some((c) => c.code === code)) return NOT_FOUND;
  mutate((db) => {
    db.invite_codes = db.invite_codes.filter((c) => c.code !== code);
    noteAudit(db, v.id, "invite.delete", { kind: "invite", label: code });
  });
  return done({ done: true as const });
}

/* ── 맡기기(주인만) ─────────────────────────────────────── */

export async function delegate_get(): Promise<Result<Record<DelegateKey, boolean>>> {
  const d = getDb();
  const a = can(currentViewer(d), "delegate.manage");
  if (!isOk(a)) return refuse(a);
  return done({ ...d.home_private.delegates });
}

/**
 * 맡기기 스위치([저장] 줄로). V1 화면의 아홉 칸만 받아요("세계형 홈 설정"은 V2 — 보내도 거절).
 * "게시판 설정"이 꺼져 있으면 "게시판 권한 · 지우기"도 꺼져요(D2 3-1).
 */
export async function delegate_set(raw: unknown): Promise<Result<Record<DelegateKey, boolean>>> {
  const d = getDb();
  const v = currentViewer(d);
  const a = can(v, "delegate.manage");
  if (!isOk(a)) return refuse(a);
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const bad = Object.entries(r).filter(([k, val]) => !(DELEGATE_KEYS_V1 as readonly string[]).includes(k) || typeof val !== "boolean");
  if (bad.length) return invalid(...bad.map(([k]) => k));
  mutate((db) => {
    const before = { ...db.home_private.delegates };
    for (const k of DELEGATE_KEYS) if (k in r) db.home_private.delegates[k] = r[k] === true;
    if (!db.home_private.delegates.boards) db.home_private.delegates.perm = false;
    const ch = delegateChanged(before, db.home_private.delegates);
    if (ch.on.length || ch.off.length) noteAudit(db, v.id, "delegate.set", { kind: "home", label: null }, ch);
  });
  return delegate_get();
}
