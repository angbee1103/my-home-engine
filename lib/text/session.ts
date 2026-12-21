/**
 * TRPG 세션 카드형의 화면 글(시안 9-1 · 9-2 · D4 4-7).
 *
 * 따옴표로 옮긴 시안 글은 그대로 두고, 시안에 없는 글(〈 〉)은 주석에 적었어요. 숫자는 limits.ts에서만 와요.
 * 시안의 예시 이름 · 시나리오 · 주소는 옮기지 않았어요(23 문서 2장 13번 ①).
 */

import { SESSION_LIMITS, TAG_MAX, TRASH_DAYS } from "@/lib/config/limits";
import type { SessionView } from "@/features/boards/session/views/types";
import { withJosa } from "./josa";

/* ── 시간 · 날짜 모양 ──────────────────────────────────── */

/** 5:32 */
export const hm = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
/** 5시간 32분 · 40분 · 3시간 · 0분 */
export function hmK(m: number): string {
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (!h && !r) return "0분";
  return [h ? `${h}시간` : "", r ? `${r}분` : ""].filter(Boolean).join(" ");
}
/** 48H 3M */
export const hmEn = (m: number) => `${Math.floor(m / 60)}H ${m % 60}M`;
const MON = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
/** MAR 14, 26 */
export const dEn = (d: string) => `${MON[Number(d.slice(5, 7)) - 1] ?? ""} ${Number(d.slice(8, 10))}, ${d.slice(2, 4)}`;
/** 2026.03.14 */
export const dK = (d: string) => d.replace(/-/g, ".");

/* ── 목록 ──────────────────────────────────────────────── */

export const LIST = {
  /** h1 옆 작은 글 */
  type: "세션 카드형",
  add: "+ 세션",
  addAria: "새 세션 등록",
  ruleLabel: "RULE",
  ruleAll: "전체",
  ruleGroup: "룰로 거르기",
  /** "12개 · 총 48시간 3분 · #공포만" */
  stat: (n: number, min: number, tag: string) => `${n}개 · 총 ${hmK(min)}${tag ? ` · #${tag}만` : ""}`,
  /** 〈잠긴 세션의 시간은 세지 않아요〉 — 잠금 칸이 있을 때 "총" 뒤에 붙는 작은 글(시안에 없음) */
  statLocked: (n: number) => `잠긴 세션 ${n}개는 시간에 안 셈`,
} as const;

/** 보기 방식 다섯(D5 15장 C `session` list_theme · 제어판에서 하나 고름 — F20) */
export const VIEW_LABEL: Record<SessionView, string> = {
  grid: "아카이브 그리드",
  play: "플레이리스트",
  log: "로그북 표",
  box: "카드 상자",
  strip: "띠 진열",
};

export const GRID = {
  /** 왼쪽 세로 글씨(디자인 글 — 게시판 이름과 상관없이 같아요) */
  side: "TRPG SESSION ARCHIVE",
  sideSub: (n: number, min: number) => `${n} SESSIONS · ${hmEn(min)}`,
} as const;

export const PLAY = {
  now: "지금 보는 세션",
  others: (n: number) => `다른 세션 · ${n}`,
  longest: (h: string) => `가장 긴 세션 ${h}`,
  all: "정보 전체",
} as const;

export const LOGBOOK = {
  head: { no: "NO.", date: "날짜", title: "시나리오", rule: "룰", who: "참여자", tags: "태그", time: "플레이 시간" },
  /** 〈줄을 누르면 펼쳐져요〉 — 표 머리 위 화면 읽기 도구용 설명 */
  caption: "세션 목록 · 줄을 누르면 날짜별 시간과 링크가 펼쳐져요",
} as const;

export const BOX = {
  hintPc: "휠·끌기로 넘겨요 · 올리면 쏙 올라오고, 누르면 상자에서 꺼내요",
  hintMobile: "위아래 버튼으로 넘겨요 · 카드를 누르면 꺼내요",
  lip: (n: number) => `SESSION BOX · ${n}`,
  up: "위로",
  down: "아래로",
  putBack: "상자에 다시 넣기",
} as const;

export const STRIP = {
  hintPc: "휠·끌기로 옆으로 흘러가요 · 띠에 올리면 원본 비율로 펼쳐져요 · 누르면 정보창",
  hintMobile: "옆으로 밀어요 · 띠를 누르면 펼쳐지고, 한 번 더 누르면 정보창",
  total: "TOTAL PLAY",
  /** 〈띠를 옆으로 넘기는 버튼〉 — 끌기에 버튼도 같이(CLAUDE.md 2장 · 시안에 없음) */
  prev: "앞 세션으로",
  next: "다음 세션으로",
} as const;

export const SPOIL = {
  cover: "스포일러 주의",
  reveal: "스포일러 주의 · 그림 보기",
  on: "스포일러 가림 켜기",
  off: "스포일러 가림 끄기",
  /** 〈이 화면에서만 바뀌어요〉 — 켜고 끈 뒤의 알림(D4 4-7 "보는 사람이 자기 화면에서만" · 시안에 없음) */
  onDone: "이 화면에서만 스포일러를 가렸어요",
  offDone: "이 화면에서만 스포일러 가림을 껐어요",
} as const;

/** 카드 · 줄의 화면 읽기 이름 */
export const openAria = (title: string) => `${title} 세션 정보 보기`;

/* ── 정보창 ────────────────────────────────────────────── */

export const INFO = {
  aria: "세션 정보",
  head: (no: string | null) => (no ? `SESSION · ${no}` : "SESSION"),
  close: "닫기",
  days: (n: number) => `${n}일 플레이`,
  who: "참여자",
  tags: "태그 · 누르면 그 태그만",
  links: "링크",
  memo: "메모",
  roomDefault: "티알방",
  threadDefault: "타래",
  logView: "백업 로그 보기",
  logImport: "+ 로그 가져오기",
  edit: "편집",
  del: "삭제",
  /** 태그를 누르면 */
  tagOnly: (t: string) => `#${t} 세션만 보여요`,
  /** 〈새 창에서 열려요〉 — 바깥 링크의 화면 읽기 이름에 붙임(시안에 없음) */
  newTab: "새 창에서 열려요",
} as const;

export const DEL = {
  line: `이 세션을 지울까요? 휴지통에서 ${TRASH_DAYS}일 동안 되살릴 수 있어요.`,
  done: (title: string) => `${title} · 휴지통으로 옮겼어요 (${TRASH_DAYS}일 보관)`,
} as const;

/* ── 등록 · 편집 창 ────────────────────────────────────── */

export const FORM = {
  titleNew: "새 세션 등록",
  titleEdit: "세션 편집",
  sub: "카드 그림은 자르지 않고 원본 비율 그대로 올라가요",
  dropLabel: "세션카드 그림 올리기",
  drop: "세션카드 그림 올리기\n누르거나 끌어다 놓기",
  noteEmpty: "가로형·세로형 아무거나 괜찮아요. 목록에서도 잘리지 않아요.",
  noteHas: (wide: boolean) => `원본 비율 ${wide ? "가로형" : "세로형"} · 다시 누르면 바꿔요`,
  /** 〈그림을 빼요〉 — 넣은 그림 빼기(시안에 없음 · 카드 그림은 꼭이 아니라서) */
  imgRemove: "그림 빼기",
  uploading: "올리는 중…",
  spoil: "스포일러 가림",
  spoilSub: "목록에서 흐리게 보여요",
  /** 공개 범위 칸 아래 시안 글(시안의 "(9-3)" 같은 보드 번호는 뺌) */
  logVis: "백업 로그도 이 공개 범위를 따라가요.",
  title: "시나리오 제목",
  titlePh: "예: 심해의 등대",
  rule: "룰",
  rulePh: "예: CoC 7th",
  dates: "플레이한 날 · 날짜마다 시간",
  total: "합계",
  date: "날짜",
  hours: "시간",
  mins: "분",
  dropDate: "이 날 빼기",
  addDate: "+ 날짜 추가",
  who: "참여자 · 쓰고 엔터",
  whoPh: "예: PC 이름",
  whoAdd: "참여자 추가",
  tags: "태그 · 마음대로 쓰고 엔터 (룰과 따로예요)",
  tagsPh: "예: 타이만, 공포",
  tagAdd: "태그 추가",
  used: "쓴 적 있는 태그",
  remove: "빼기",
  room: "티알방 링크 · 이름과 주소",
  roomNamePh: "이름 (예: 티알방)",
  roomNameAria: "티알방 링크 이름",
  roomUrlPh: "https://ccfolia.com/rooms/…",
  roomUrlAria: "티알방 주소",
  threads: "타래 링크 · 이름과 주소",
  threadNamePh: "이름 (예: 본편 타래)",
  threadNameAria: "타래 이름",
  threadUrlPh: "주소",
  threadUrlAria: "타래 주소",
  dropThread: "이 타래 빼기",
  addThread: "+ 타래 추가",
  log: "백업 로그 연결",
  logOn: "저장하면 로그 가져오기 화면으로 이어져요",
  logOff: '로그가 없으면 꺼 두세요. 나중에 카드에서 "+ 로그 가져오기"를 눌러도 돼요',
  /** 〈이미 로그가 있어요〉 — 편집 창에서 로그가 이어져 있을 때(시안은 같은 켜고 끄기 · 로그는 F14 가져오기만 바꿔서 글로 · 시안에 없음) */
  logHas: "백업 로그가 이어져 있어요 · 로그는 로그 보기에서 고쳐요",
  memo: "메모",
  memoPh: "정보창에만 보여요",
  cancel: "그만두기",
  saveNew: "세션 올리기",
  saveEdit: "고친 내용 저장",
  needTitle: "시나리오 제목을 써 주세요",
  needDate: "플레이한 날짜와 시간을 하나 이상 써 주세요",
  /** 〈주소는 https로 시작해야 해요〉 — 시안에 없음(D4 · 바깥 링크는 https만) */
  badUrl: "주소는 https://로 시작해야 해요",
  /** 〈칸이 너무 길어요〉 — 시안에 없음(끝 값은 limits.ts) */
  tooMany: (what: string, n: number) => `${withJosa(what, "은/는")} ${n}개까지 적을 수 있어요`,
  done: (title: string) => `${title} · 세션을 올렸어요`,
  edited: "고친 내용을 저장했어요",
  /** 〈그림을 올리지 못했어요〉 — 올리기 실패(시안에 없음 — F4 올리기 줄의 글과 같은 결) */
  imgFail: "그림을 올리지 못했어요 · 다시 해 주세요",
  /** 〈쓰던 내용을 버리고 닫을까요?〉 — 쓴 것이 있을 때 [그만두기](시안에 없음 · D4 3-13 "쓰던 내용이 있는 창") */
  leaveAsk: "쓰던 내용을 버리고 닫을까요?",
  leaveYes: "버리고 닫기",
  leaveNo: "계속 쓰기",
} as const;

/** 이 홈에서 정한 칸 수 끝을 화면 글로 */
export const LIMIT_TEXT = {
  dates: FORM.tooMany("플레이한 날", SESSION_LIMITS.dates),
  who: FORM.tooMany("참여자", SESSION_LIMITS.who),
  threads: FORM.tooMany("타래 링크", SESSION_LIMITS.threads),
  tags: FORM.tooMany("태그", TAG_MAX.perPost),
} as const;
