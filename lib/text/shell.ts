/**
 * 앱 틀(메뉴줄 · 바탕화면 · 모바일 홈 · 소리) 화면 글(F5).
 * 따옴표 글은 시안 1-1 · 1-2 · 8-9 · 8-21의 글 그대로, 나머지는 시안에 없어 F5가 정한 글이에요(23 문서 10장 N).
 */

import type { BoardKind } from "@/lib/config/keys";
import { withJosa } from "./josa";

export const KIND_LABEL: Record<BoardKind, string> = {
  posting: "포스팅형",
  album: "앨범형",
  memo: "메모형",
  pair: "페어 정리",
  card: "프로필형",
  todo: "투두/위시",
  session: "TRPG 세션",
  world: "세계형",
};

export const SHELL = {
  boards: "게시판",
  widgets: "위젯",
  theme: "테마",
  notices: "알림",
  noticeEmpty: "새 알림이 없어요.",
  controlPanel: "제어판",
  myInfo: "내 정보",
  myWorlds: "내 세계",
  login: "로그인",
  logout: "로그아웃",
  loggedOut: "로그아웃했어요",
  pendingLine: "가입 승인을 기다리고 있어요",
  rejectedLine: "가입이 어려워요",
  externalLink: "바깥 링크 · 새 창",
  menuBoardsEmpty: "볼 수 있는 게시판이 없어요",
  themeMenuHint: "주인이 누르면 대표 테마가 바뀌어요. 손님은 처음에 대표 테마로 봐요.",
  themeMenuHintViewer: "눌러서 다른 테마를 구경해요. 내 화면에서만 바뀌어요.",
  themeMenuHintClosed: "내 화면에서만 바뀌어요. 대표 테마는 위젯 서랍을 열고 누르거나 제어판에서 바꿔요.",
  themeHint: (manage: boolean, drawerOpen: boolean): string => (!manage ? SHELL.themeMenuHintViewer : drawerOpen ? SHELL.themeMenuHint : SHELL.themeMenuHintClosed),
  themeMain: "대표",
  themeMainChanged: "대표 테마를 바꿨어요 · 손님에게도 이 테마로 보여요",
  themeViewChanged: "내 화면에서만 바뀌었어요 · 다른 사람에게는 그대로예요",
  themeBack: "대표 테마로 돌아가기",
  themeChange: "테마 바꾸기",
  homeTab: "홈",
  menuTab: "메뉴",
  bottomNav: "아래 메뉴",
  boardShortcuts: "게시판 바로가기",
  backHome: "홈 바탕화면",
  /** PC 메뉴줄 맨 오른쪽 사람 모양 버튼(로그인 · 내 정보 · 제어판 · 로그아웃 — 고침 2026-12-12) */
  accountMenu: "계정 메뉴",
} as const;

/** 테마 메뉴 · 모바일 메뉴의 "이 기기에서 효과 끄기"(F19 ② · 2026-12-07) */
export const FX_PREF = {
  fxOff: "화면 효과 끄기",
  cursorOff: "커서 효과 끄기",
  on: "나옴",
  offWord: "꺼짐",
  note: "이 기기에서만 꺼져요. 다른 사람에게는 그대로 나와요.",
} as const;

/** 소리 메뉴(시안 1-1 · 1-2 · 8-9) */
export const SOUND = {
  menu: "소리",
  bgmOff: "브금 끄기",
  sfxOff: "클릭 효과음 끄기",
  on: "나옴",
  offWord: "꺼짐",
  note: "이 기기에서만 꺼져요. 다른 사람에게는 그대로 나와요.",
  mutedMark: " · 소리 끔",
  playing: "재생 중",
  paused: "멈춤",
  loading: "불러오는 중",
  none: "브금 없음",
  error: "브금을 불러오지 못했어요",
  play: "브금 틀기",
  pause: "브금 멈추기",
  next: "다음 곡",
  prev: "이전 곡",
  firstTap: "폰 브라우저는 소리 자동 재생을 막아서, 처음 한 번은 재생 버튼을 눌러야 나와요.",
  postBgm: "글 브금",
  homeBgm: "홈 브금",
  noBgmLine: "이 테마에는 브금이 없어요",
  offLine: "이 기기에서 브금을 꺼 뒀어요",
} as const;

/** 메뉴줄 ♪ 글 — "♪ [곡] 재생 중 · 소리 끔" (♪는 아이콘으로 그려요) */
export function soundLabel(o: { status: string; title: string | null; muted: boolean; source: "home" | "post" | "world" | null; short?: boolean }): string {
  const state =
    o.status === "none" ? SOUND.none : o.status === "playing" ? SOUND.playing : o.status === "loading" ? SOUND.loading : o.status === "error" ? SOUND.paused : SOUND.paused;
  const what = o.source === "post" ? `[${SOUND.postBgm}] ` : !o.short && o.title && o.status === "playing" ? `${o.title} ` : "";
  return `${what}${state}${o.muted ? SOUND.mutedMark : ""}`;
}

/** "○○ 게시판 목록" 같은 이름 뒤 조사가 필요한 글 */
export function boardOpenLabel(name: string): string {
  return `${withJosa(name, "으로/로")} 가기`;
}
