/**
 * 보는 사람 바꾸기 도구의 손잡이 — 가짜 자료를 "서버 바깥에서" 바로 바꿔요.
 * 만드는 동안 직접 역할마다의 화면을 눌러 보려고 있는 것이고, 진짜 자료 빌드에는 들어가지 않아요(23 문서 6장 ①).
 * 화면 코드는 이 파일을 부르지 않아요(화면은 늘 lib/data의 문으로만).
 */

import type { BaseFont, DelegateKey } from "@/lib/config/keys";
import { INVITE_FORM, RESET_TTL } from "@/lib/config/limits";
import { clearPasses, getDb, getSession, mutate, resetDb, setSession } from "@/lib/data/fake/store";
import { JOIN_FIELDS_0, PEOPLE, postingPer } from "@/lib/data/fake/seed";
import { getSim, setSim, type Sim } from "@/lib/data/fake/simulate";
import { notifySessionChanged } from "@/lib/data/session";
import { runDaily } from "@/lib/data/fake/notify";

export type PersonaKey = "guest" | keyof typeof PEOPLE;

export const PERSONAS: { key: PersonaKey; id: string | null; label: string; note: string }[] = [
  { key: "guest", id: null, label: "손님", note: "로그인 안 함" },
  { key: "pending", id: PEOPLE.pending, label: "승인 대기", note: "새싹" },
  { key: "world", id: PEOPLE.world, label: "세계 전용 멤버", note: "길손 · V1에는 주는 길 없음" },
  { key: "member1", id: PEOPLE.member1, label: "멤버", note: "밤송이 · 시험 글을 쓴 사람" },
  { key: "member2", id: PEOPLE.member2, label: "멤버 2", note: "은행잎 · 남의 글 시험용" },
  { key: "co", id: PEOPLE.co, label: "공동 작성자", note: "도토리 · 아래 스위치로 맡기기" },
  { key: "owner", id: PEOPLE.owner, label: "주인", note: "솔방울" },
];

export function currentPersona(): PersonaKey {
  const id = getSession().id;
  return PERSONAS.find((p) => p.id === id)?.key ?? "guest";
}

/** 보는 사람 바꾸기 = 로그아웃 + 다른 사람으로 로그인. 이 기기에 저장해 둔 자료를 지워요(X1-80) */
export function switchPersona(key: PersonaKey): void {
  const p = PERSONAS.find((x) => x.key === key);
  setSession({ id: p?.id ?? null, keepLogin: false });
  clearPasses();
  notifySessionChanged(true);
}

export function readSwitches() {
  const d = getDb();
  return {
    delegates: { ...d.home_private.delegates },
    guest_calendar: d.home_public.guest_calendar,
    guest_dday: d.home_public.guest_dday,
  };
}

/** 맡기기 스위치 — "게시판 설정"을 끄면 "게시판 권한 · 지우기"도 같이 꺼져요(D2 3-1) */
export function setDelegate(key: DelegateKey, on: boolean): void {
  mutate((d) => {
    d.home_private.delegates[key] = on;
    if (key === "boards" && !on) d.home_private.delegates.perm = false;
  });
  notifySessionChanged(false);
}

export function setGuestSwitch(which: "guest_calendar" | "guest_dday", on: boolean): void {
  mutate((d) => {
    d.home_public[which] = on;
  });
  notifySessionChanged(false);
}

/** [가짜 자료 처음으로] — 이 브라우저의 가짜 자료를 처음 모습으로 */
export function resetFake(): void {
  resetDb();
  setSim({ down: false, saveFail: false });
  notifySessionChanged(true);
}

/* ── F6: 로그인과 문 확인용(/dev/doors) — 진짜로는 제어판(F21) · 설치 · 서버가 하는 일을 흉내만 ── */

/** 가입 방식 · 가입 화면의 칸(진짜는 제어판 › 멤버 › 가입 방식 — F21) */
export function setJoinConfig(next: { mode?: "open" | "invite" | "closed"; question?: boolean; age?: boolean }): void {
  mutate((d) => {
    if (next.mode) d.home_public.join_mode = next.mode;
    if (next.question !== undefined) d.home_public.join_q = next.question ? JOIN_FIELDS_0.join_q : "";
    if (next.age !== undefined) d.home_public.age_on = next.age;
  });
  notifySessionChanged(false);
}

export function readJoinConfig() {
  const d = getDb();
  return { mode: d.home_public.join_mode, question: !!d.home_public.join_q, age: d.home_public.age_on, invites: d.invite_codes.map((c) => ({ ...c })) };
}

/** 다시 정하기 코드 만들기(진짜는 제어판 › 멤버 › [다시 정하기 코드] — F21). 한 사람에 살아 있는 코드 하나 */
export function makeResetCode(memberId: string): string {
  const pick = () => Array.from({ length: 4 }, () => INVITE_FORM.alphabet[Math.floor(Math.random() * INVITE_FORM.alphabet.length)]).join("");
  const code = `R-${pick()}-${pick()}`;
  mutate((d) => {
    d.reset_codes = d.reset_codes.filter((r) => r.member_id !== memberId);
    d.reset_codes.push({ member_id: memberId, code, expires_at: new Date(Date.now() + RESET_TTL.minutes * 60_000).toISOString() });
  });
  return code;
}

/** 아이디 · 닉네임 · 상태 표(가짜 계정 — 비밀번호는 모두 FAKE_LOGIN_PASSWORD) */
export function readAccounts() {
  return getDb().members.map((m) => ({ id: m.id, login_id: m.login_id, nickname: m.nickname, role: m.role }));
}

/** 홈 상태 흉내: 설치 전(주인 0명 · 설치한 때 없음) / 주인 줄 없음(설치는 마침) — [가짜 자료 처음으로]로 돌아와요 */
export function simulateInstall(kind: "setup" | "broken"): void {
  mutate((d) => {
    const owners = new Set(d.members.filter((m) => m.role === "owner").map((m) => m.id));
    d.members = d.members.filter((m) => !owners.has(m.id));
    d.member_secrets = d.member_secrets.filter((s) => !owners.has(s.member_id));
    if (kind === "setup") d.home_private.installed_at = null;
    else d.home_private.installed_at ??= new Date().toISOString();
  });
  setSession({ id: null, keepLogin: false });
  clearPasses();
  notifySessionChanged(true);
}

/** 고장 흉내(서버에 못 닿음 · 저장 실패) */
export function readSim(): Sim {
  return getSim();
}

export function writeSim(next: Sim): void {
  setSim(next);
  notifySessionChanged(false);
}

/* ── 포스팅 게시판(F7) — 제어판 › 게시판 › 목록 모양 · 댓글(F20)의 흉내 ── */

export type PostingBoardLook = { id: string; name: string; theme: string; comments: "on" | "off"; per_pc: number; per_mob: number };

export function readPostingBoards(): PostingBoardLook[] {
  return getDb()
    .boards.filter((b) => b.t === "board" && b.kind === "posting" && b.deleted_at === null)
    .map((b) => ({ id: b.id, name: b.name, theme: b.list_theme ?? "list", comments: b.comments, per_pc: b.per_pc, per_mob: b.per_mob }));
}

/** 목록 모양을 바꾸면 한 쪽 개수도 그 모양의 처음 값으로(제어판 시안 12-3과 같은 다루기 — 지금 값이 앞 모양의 처음 값일 때만) */
export function setPostingBoard(id: string, patch: { theme?: "list" | "thumb" | "photo"; comments?: "on" | "off" }): void {
  mutate((d) => {
    const b = d.boards.find((x) => x.id === id);
    if (!b) return;
    if (patch.theme) {
      const before = postingPer(b.list_theme);
      const after = postingPer(patch.theme);
      if (b.per_pc === before.pc) b.per_pc = after.pc;
      if (b.per_mob === before.mobile) b.per_mob = after.mobile;
      b.list_theme = patch.theme;
    }
    if (patch.comments) b.comments = patch.comments;
  });
  notifySessionChanged(false);
}

/* ── 페어 게시판 눌러 보기(F11 확인용 — 진짜는 제어판 › 게시판 F20) ── */

export type PairBoardLook = { id: string; name: string; theme: string; font: BaseFont | null };

export function readPairBoards(): PairBoardLook[] {
  return getDb()
    .boards.filter((b) => b.t === "board" && b.kind === "pair" && b.deleted_at === null)
    .map((b) => ({ id: b.id, name: b.name, theme: b.list_theme ?? "receipt", font: b.list_font?.body ?? null }));
}

export type SessionBoardLook = { id: string; name: string; view: string };

/** TRPG 세션 게시판의 보기 방식(F13 확인용 — 진짜는 제어판 › 게시판 F20) */
export function readSessionBoards(): SessionBoardLook[] {
  return getDb()
    .boards.filter((b) => b.t === "board" && b.kind === "session" && b.deleted_at === null)
    .map((b) => ({ id: b.id, name: b.name, view: b.list_theme ?? "grid" }));
}

/** 보기 방식(grid · play · log · box · strip) */
export function setSessionBoard(id: string, view: string): void {
  mutate((d) => {
    const b = d.boards.find((x) => x.id === id);
    if (b) b.list_theme = view;
  });
  notifySessionChanged(false);
}

/** 목록 모양(receipt · cd · ticket · obi · minimal) · 목록 글자 폰트(기본 글꼴 넷 · null = 테마 글꼴) */
export function setPairBoard(id: string, patch: { theme?: string; font?: BaseFont | null }): void {
  mutate((d) => {
    const b = d.boards.find((x) => x.id === id);
    if (!b) return;
    if (patch.theme) b.list_theme = patch.theme;
    if (patch.font !== undefined) b.list_font = { name: b.list_font?.name ?? null, body: patch.font };
  });
  notifySessionChanged(false);
}

/* ── 알림(F22) ─────────────────────────────────────────── */

/** 지금 보는 사람이 "이 기기에서 로그인 유지"로 들어온 것처럼(기기 알림 켜기 시험 — X1-14) */
export function readKeepLogin(): boolean {
  return getSession().keepLogin;
}

export function setKeepLogin(on: boolean): void {
  const s = getSession();
  if (!s.id) return;
  setSession({ ...s, keepLogin: on });
  notifySessionChanged(false);
}

/** 날마다 도는 일(오늘의 일정 알림 · 백업할 때 · 저장 공간 · 오래된 알림 정리)을 지금 한 번 더 — 서버에서는 하루 한 번 예약 실행 */
export function runDailyNow(): void {
  mutate((d) => runDaily(d, new Date(), true));
  notifySessionChanged(false);
}
