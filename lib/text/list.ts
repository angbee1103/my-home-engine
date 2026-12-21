/**
 * 목록 틀 · 잠금 줄 · 비밀번호 창 · 공개 범위 칸 · 쓰던 글 줄의 글(D4 3-4 ~ 3-6 · 3-10 · 시안 2-1 · 2-5 · 6-5 · 13-1).
 *
 * 따옴표로 옮긴 시안 글은 그대로 두고, 시안에 없는 글(〈 〉)은 이 파일의 주석에 적었어요.
 * 숫자는 limits.ts에서만 와요.
 */

import type { Role, Visibility } from "@/lib/config/keys";
import { POSTPW_LOCK, POSTPW_MIN } from "@/lib/config/limits";
import type { ListKind, SortKey } from "@/lib/data/sort";
import { withJosa } from "./josa";

/* ── 목록 틀 ───────────────────────────────────────────── */

/** 검색 칸의 안내 글 — 게시판마다 찾는 칸(D4 3-10)과 같아요(시안 글 그대로) */
export const SEARCH_PLACEHOLDER: Record<ListKind, string> = {
  posting: "제목, 내용, 태그로 검색", // 본문 글자로도 찾아요(결정 2026-12-08 · F23 나-06 — 시안 2-1 · D4 3-10은 "제목 · 태그")
  album: "태그, 설명으로 검색",
  memo: "제목, 내용, 태그로 검색",
  pair: "페어, 캐릭터, 커뮤로 검색",
  card: "이름, 소속, 소개로 검색",
  todo: "제목, 내용, 태그로 검색",
  session: "시나리오·참여자·태그 검색",
};

/** 화면 읽기 도구가 읽는 검색 칸 이름: "로그에서 검색" */
export const searchLabel = (boardName: string) => `${boardName}에서 검색`;

/** 세는 말(D4 3-1 — 사진 = 장 / 프로필 = 명 / 그 밖 = 개) */
export const COUNT_UNIT: Record<ListKind, "개" | "장" | "명"> = {
  posting: "개",
  album: "장",
  memo: "개",
  pair: "개",
  card: "명",
  todo: "개",
  session: "개",
};

const SORT_LABEL: Record<SortKey, string> = {
  new: "최신순",
  old: "오래된 순",
  name: "가나다순",
  manual: "내가 정한 순서",
  play: "플레이 시간순",
};

/** 정렬 이름 — TRPG는 가나다순을 "제목순"이라고 불러요(시안 9-1) */
export function sortLabel(kind: ListKind, key: SortKey): string {
  if (kind === "session" && key === "name") return "제목순";
  return SORT_LABEL[key];
}

export const perPageText = (n: number, unit: string) => `한 페이지에 ${n}${unit} · 제어판에서 바꿀 수 있어요`;
export const allCountText = (n: number) => `전체 ${n}`;
/** 태그 줄이 한 줄을 넘을 때 [펼치기] · [접기](요청 2026-12-04 — 게시판 일곱 개 같이) */
export const TAG_FOLD = { open: "펼치기", close: "접기", label: "태그 줄" } as const;
export const EDIT_WORD = { on: "편집", off: "편집 끝내기" } as const;
/** "N개 선택" — 세는 말은 게시판마다(앨범 "N장 선택" — 시안 3-1 · 프로필 "N명 선택" — 시안 6-1) */
export const selectedText = (n: number, unit: string = "개") => `${n}${unit} 선택`;

/** 편집 줄의 "전체 선택" 칸 — 시안에 있는 게시판만 */
export const SELECT_ALL_LABEL: Partial<Record<ListKind, string>> = {
  posting: "이 페이지 전체 선택",
  memo: "전체 선택",
};

/** 편집 줄의 안내(시안 글 그대로) */
export const EDIT_HINT: Partial<Record<ListKind, string>> = {
  album: "사진을 눌러 고르기",
  pair: "페어를 눌러 고르기",
  card: "카드를 눌러 고르기",
  todo: "항목 왼쪽 칸을 눌러 골라요",
};

/* ── 잠금 줄 (D4 3-6) ──────────────────────────────────── */

export const LOCK_PASSWORD_TILE = "비밀번호 글";
export const LOCK_MEMBER_TITLE = "멤버에게만 보이는 글이에요";
/** 좁은 잠금 칸(세션 그리드 · 띠 · 폰 앨범)에 보이는 짧은 글 — 긴 글은 화면 읽기 도구에만 */
export const LOCK_MEMBER_SHORT = "멤버 공개";

/**
 * 멤버 공개 잠금 줄의 뒤쪽 글.
 * - 손님: "로그인하면 볼 수 있어요"(시안 글)
 * - 승인 대기: 〈가입이 승인되면 볼 수 있어요〉 — 이미 로그인한 사람이라(F2의 못 들어가는 화면과 같은 글 · 확정 2026-12-01)
 * - 세계 전용 멤버: 뒤쪽 글 없음 — 승인으로 풀리는 것이 아니라서(V2에서 세계 쪽 안내를 더할 수 있어요)
 */
export function memberLockText(role: Role): string {
  if (role === "pending") return `${LOCK_MEMBER_TITLE} · 가입이 승인되면 볼 수 있어요`;
  if (role === "world_only") return LOCK_MEMBER_TITLE;
  return `${LOCK_MEMBER_TITLE} · 로그인하면 볼 수 있어요`;
}

/* ── 비밀번호 창 (13-1) ────────────────────────────────── */

const NUMBER_WORD = ["영", "한", "두", "세", "네", "다섯", "여섯", "일곱", "여덟", "아홉", "열"];
/** 세는 말 앞의 숫자: 5 → "다섯"(번) · 열을 넘으면 숫자 그대로 */
export const countWord = (n: number) => NUMBER_WORD[n] ?? String(n);

export const PW_DIALOG = {
  title: "비밀번호가 걸린 글이에요",
  sub: "글쓴이에게 받은 비밀번호를 써 주세요.",
  label: "글 비밀번호",
  show: "보기",
  hide: "숨기기",
  showLabel: "글 비밀번호 보이기",
  open: "열기",
  cancel: "취소",
  empty: "비밀번호를 써 주세요",
  wrong: (left: number) => `비밀번호가 맞지 않아요. ${left}번 더 틀리면 ${POSTPW_LOCK.minutes}분 동안 못 열어요.`,
  locked: `${countWord(POSTPW_LOCK.tries)} 번 틀려서 ${POSTPW_LOCK.minutes}분 동안 이 글을 열 수 없어요.`,
} as const;

/* ── 공개 범위 칸 (D4 3-5) ─────────────────────────────── */

/** 비공개 안내의 ○○(D4 3-5 — 글 · 사진 · 페어 · 세션) */
const VIS_NOUN: Record<ListKind, string> = {
  posting: "글",
  album: "사진",
  memo: "글",
  pair: "페어",
  card: "글",
  todo: "글",
  session: "세션",
};

export const privateNote = (kind: ListKind) => `비공개 ${withJosa(VIS_NOUN[kind], "은/는")} 쓴 사람과 홈 주인에게만 보여요. 공동 작성자도 못 봐요.`;

/** 세션을 "전체 공개"로 고를 때(D8 15장 ⑤ 확정 · 시안에 없는 글) */
export const SESSION_PUBLIC_NOTE = "로그에는 같이 한 사람들의 대사가 들어 있어요 · 공개해도 되는지 확인해 주세요";

export const VIS_FIELD = {
  legend: "공개 범위",
  pwLabel: "글 비밀번호",
  /** 게시판마다(시안 3-3 · 3-4 앨범 "사진 비밀번호") */
  pwLabelOf: (kind: ListKind) => `${VIS_NOUN[kind]} 비밀번호`,
  /** 비밀번호 글을 고칠 때(D4 3-5 "비워 두면 지금 비밀번호 그대로") */
  pwKeep: "비워 두면 지금 비밀번호 그대로예요",
  /** 〈짧은 비밀번호〉 — 시안에 없는 글(POSTPW_MIN · X1-13) */
  pwShort: `글 비밀번호는 ${POSTPW_MIN}자 이상으로 정해 주세요`,
} as const;

/** 목록 · 카드의 딱지(전체 공개가 아닐 때만 — D4 3-5) */
export function visBadge(vis: Visibility): string | null {
  return vis === "all" ? null : { member: "멤버 공개", password: "비밀번호", private: "비공개" }[vis];
}

/* ── 쓰던 글 · 고치던 내용 (D4 3-4) ────────────────────── */

export const DRAFT_TEXT = {
  new: { line: (stamp: string) => `쓰던 글이 있어요 · ${stamp}에 임시저장`, resume: "이어 쓰기", discard: "새로 쓰기" },
  /** 〈고치던 내용이 있어요〉 — 시안에 없는 줄(D4 12장 ① 확정) */
  edit: { line: (stamp: string) => `고치던 내용이 있어요 · ${stamp}에 임시저장`, resume: "이어 고치기", discard: "올린 글대로" },
} as const;
