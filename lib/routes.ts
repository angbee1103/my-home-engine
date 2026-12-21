/**
 * 화면 주소 — 버튼이 가는 곳은 여기에서만 만들어요(D4 10장 연결 표).
 *
 * 주소의 모양(F5에서 정함 · 23 문서 7장 8번 · 10장 N):
 * | 화면 | 주소 |
 * |---|---|
 * | 홈(바탕화면) · 모바일 홈의 탭 | `/` · `/?tab=boards` · `/?tab=widgets` · `/?tab=menu` · 캘린더의 그날 `/?day=YYYY-MM-DD`(F22) |
 * | 게시판 목록 | `/b/<게시판 번호>` (+ `?page ?q ?tag ?sort` — F3의 목록 틀) |
 * | 글 하나(글 보기 · 사진 크게 보기 · 메모 타래 · 세션 정보창 · 페어 · 프로필) | `/b/<게시판>/<글 번호>` |
 * | 메모 낱장 하나 | `/b/<게시판>/<글 번호>?entry=<낱장 번호>` |
 * | 글쓰기 · 고치기 | `/b/<게시판>/write` · `/b/<게시판>/<글 번호>/edit` |
 * | TRPG 백업 로그 보기 · 가져오기(F13 자리 · F14) | `/b/<게시판>/<세션>/log` · `/b/<게시판>/<세션>/log/import` |
 * | 제어판 · 내 정보 | `/admin` · `/admin/<구역>` · `/admin/me` |
 * | 로그인 쪽(F6) | `/login?next=` · `/join` · `/join/wait`(승인 대기 · 거절됨) · `/reset`(비밀번호 다시 정하기) |
 * - "같은 화면 안에서 열리는 것"(크게 보기 · 타래 · 정보창)도 글 주소를 가져요(D4 11장 14번) — 그 게시판 화면이 목록 위에 열어요.
 * - 게시판 · 글은 **번호**로 가리켜요(이름을 바꿔도 주소가 안 바뀌게). 번호는 주소에 넣을 때 늘 encodeURIComponent.
 * - 로그인 뒤 "오려던 곳"은 홈 안의 경로만 받아요(safeNext — D4 15장 D).
 */

import { safeNext } from "@/lib/data/validate";

export type HomeTab = "home" | "boards" | "widgets" | "menu";
export const HOME_TABS: readonly HomeTab[] = ["home", "boards", "widgets", "menu"];

const seg = (s: string) => encodeURIComponent(s);

export const ROUTES = {
  home: "/",
  /** 모바일 홈의 아래 탭(PC에서는 바탕화면이 그대로 보여요) */
  homeTab: (tab: HomeTab) => (tab === "home" ? "/" : `/?tab=${tab}`),
  /** 홈의 캘린더 위젯에서 그날을 열기(F22 · 일정 알림이 가리켜요 — 캘린더 위젯이 ?day=를 읽어 그달 · 그날 보기를 열어요) */
  homeDay: (date: string) => `/?day=${encodeURIComponent(date)}`,
  /** 게시판 목록 */
  board: (boardId: string) => `/b/${seg(boardId)}`,
  /** 글 하나(그 게시판 화면이 알맞게 열어요) */
  post: (boardId: string, postId: string) => `/b/${seg(boardId)}/${seg(postId)}`,
  /** 메모 낱장 하나(F9 · 링크 복사 · 알림이 가리켜요 — 낱장이 지워졌으면 타래 맨 위로) */
  entry: (boardId: string, postId: string, entryId: string) => `/b/${seg(boardId)}/${seg(postId)}?entry=${seg(entryId)}`,
  /** 새 글 쓰기(F7) */
  write: (boardId: string) => `/b/${seg(boardId)}/write`,
  /** 올린 글 고치기(F7 — 쓴 사람만) */
  edit: (boardId: string, postId: string) => `/b/${seg(boardId)}/${seg(postId)}/edit`,
  /** TRPG 세션의 백업 로그 보기(F13이 자리를 만들고 F14가 화면을 그려요) */
  sessionLog: (boardId: string, postId: string) => `/b/${seg(boardId)}/${seg(postId)}/log`,
  /** TRPG 세션의 로그 가져오기(그 세션을 고칠 수 있는 사람 · F14) */
  sessionLogImport: (boardId: string, postId: string) => `/b/${seg(boardId)}/${seg(postId)}/log/import`,
  /** TRPG 세션의 리플레이북 만들기(그 세션을 고칠 수 있는 사람 · F15 — F14는 자리만) */
  sessionLogBook: (boardId: string, postId: string) => `/b/${seg(boardId)}/${seg(postId)}/log/book`,
  /** 제어판 — 구역을 안 적으면 그 사람이 볼 수 있는 첫 구역(F20 · F21) */
  admin: (section?: string) => (section ? `/admin/${seg(section)}` : "/admin"),
  /** 내 정보(멤버 · 세계 전용 멤버에게는 제어판 대신 이것만 — D4 5-1) */
  me: "/admin/me",
  /** 로그인 — 로그인하면 next로 돌아와요(홈 안의 경로만 — safeNext) */
  login: (next?: string) => {
    const n = next === undefined ? "/" : safeNext(next);
    return n === "/" ? "/login" : `/login?next=${encodeURIComponent(n)}`;
  },
  /** 가입 신청(F6) */
  join: "/join",
  /** 승인 대기 · 거절됨 — 로그인한 승인 대기 · 거절된 본인의 화면(F6) */
  joinWait: "/join/wait",
  /** 비밀번호 다시 정하기(주인이 만든 코드 — F6) */
  reset: "/reset",
} as const;

export function toHomeTab(v: string | null | undefined): HomeTab {
  return (HOME_TABS as readonly string[]).includes(v ?? "") ? (v as HomeTab) : "home";
}

/** 글쓰기 · 고치기 화면인가 — 폰에서는 머리줄 · 아래 탭 없이 그 화면만 그려요(시안 2-6 · AppShell) */
export function isWritePath(pathname: string | null | undefined): boolean {
  return /^\/b\/[^/]+\/(write|[^/]+\/edit|[^/]+\/log\/(import|book))\/?$/.test(pathname ?? "");
}
