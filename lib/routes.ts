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
 * | 세계형(V2 W1-③) | `/b/<게시판>/<세계>/char`(캐릭터 만들기) · `?redo=`(고쳐서 다시 신청) · `?c=`(캐릭터 보기) |
 * | 세계형(V2 W2-①) | `/b/<게시판>/<세계>/play`(플레이 화면) · `?r=<방>`(그 방) |
 * | 세계형(V2 W1-②) | `/invite#<링크 값>`(세계 초대 링크) · `/my-worlds`(나와 이어진 세계) |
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
  /** 세계의 캐릭터 — 만들기(redo = 거절된 캐릭터를 고쳐서 다시 신청) · 보기(char) */
  worldChar: (boardId: string, worldId: string, o: { char?: string; redo?: string } = {}) =>
    `/b/${seg(boardId)}/${seg(worldId)}/char${o.char ? `?c=${seg(o.char)}` : o.redo ? `?redo=${seg(o.redo)}` : ""}`,
  /** 세계의 플레이 화면(대화방) — room = 그 방을 연 채로 */
  worldPlay: (boardId: string, worldId: string, room?: string) => `/b/${seg(boardId)}/${seg(worldId)}/play${room ? `?r=${seg(room)}` : ""}`,
  /** 세계의 목록 관리(GM 쪽) */
  worldLists: (boardId: string, worldId: string) => `/b/${seg(boardId)}/${seg(worldId)}/lists`,
  /** 세계의 장소 · 지도 편집(GM 쪽) */
  worldPlaces: (boardId: string, worldId: string) => `/b/${seg(boardId)}/${seg(worldId)}/places`,
  /** 세계의 블록 편집기(GM 쪽) — entry = 그 진입을 연 채로 */
  worldBlocks: (boardId: string, worldId: string, entry?: string, block?: string) => `/b/${seg(boardId)}/${seg(worldId)}/blocks${entry ? `?it=${seg(entry)}${block ? `&bl=${seg(block)}` : ""}` : ""}`,
  /** 세계의 GM 도구(W9-⑤) — GM · 공동 GM만 · s = 칸 · c = 캐릭터 · r = 대화방 */
  worldTool: (boardId: string, worldId: string, o: { s?: string; c?: string; r?: string } = {}) => {
    const q = Object.entries(o).flatMap(([k, v]) => (v ? [`${k}=${seg(v)}`] : [])).join("&");
    return `/b/${seg(boardId)}/${seg(worldId)}/tool${q ? `?${q}` : ""}`;
  },
  /** 세계 하나의 소개를 연 세계 목록(세계형) */
  world: (boardId: string, worldId: string) => `/b/${seg(boardId)}?w=${seg(worldId)}`,
  /** 세계 초대 링크를 연 화면 — 링크 값은 # 뒤에(서버 · 방문 기록에 안 남게) · [내 세계](나와 이어진 세계 모음) */
  invite: "/invite",
  myWorlds: "/my-worlds",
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

/** 글쓰기 · 고치기 · 세계의 플레이 화면 · GM 화면(목록 관리 · 장소 · 블록)인가 — 폰에서는 머리줄 · 아래 탭 없이 그 화면만 그려요(시안 2-6 · 10-10 · AppShell) */
export function isWritePath(pathname: string | null | undefined): boolean {
  return /^\/b\/[^/]+\/(write|[^/]+\/edit|[^/]+\/play|[^/]+\/lists|[^/]+\/places|[^/]+\/blocks|[^/]+\/tool|[^/]+\/log\/(import|book))\/?$/.test(pathname ?? "");
}
