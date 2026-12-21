/**
 * 위젯 종류마다의 안쪽 화면 — "있는 것 목록"(D1 2-7 · 9장 · 23 문서 2장 9번).
 * 위젯 종류 하나 = 폴더 하나(features/widgets/<kind>/) + 여기 한 줄. 한 줄을 빼도 나머지는 돌아가요
 * (목록에 없는 종류는 창 틀만 그리고 안에 "안의 모습은 F○에서 만들어요" 자리를 그려요 — 게시판의 BoardPlace와 같은 생각).
 *
 * F17 ①: 슬라이드 배너 · 미니갤러리 · D-day. F17 ②: 캘린더(내용 탭 넷 — tabs).
 * F18 ①: 브금 플레이어 · 투두/위시 · 테마. F18 ②: 흐르는 공지 · 배너창. F19 ①: 대사 이미지 · 스티커 보관함 · 꾸밈 창.
 * 한 줄 = { Body(위젯 안) · Content(설정 › 내용 탭) · Text(설정 › 글자 탭에 더할 것) · contentLabel(내용 탭 이름 — 시안의 패널 탭 이름) }.
 */

import dynamic from "next/dynamic";
import type { ComponentType } from "react";
import type { IconName } from "@/components/icons/paths";
import type { WidgetKind } from "@/lib/config/keys";
import type { WidgetItem } from "@/lib/data/types";

export type WidgetBodyProps = { widget: WidgetItem; editing: boolean; mobile: boolean };

export type WidgetScreen = {
  Body: ComponentType<WidgetBodyProps>;
  Content?: ComponentType<WidgetBodyProps>;
  Text?: ComponentType<WidgetBodyProps>;
  contentLabel?: string;
  /** 내용 탭이 여럿인 종류(캘린더 — 시안 8-7의 "일정 · 보기 · 스티커 · 사진") — 있으면 Content 대신 써요 */
  tabs?: readonly { key: string; label: string; Pane: ComponentType<WidgetBodyProps> }[];
};

/** 종류마다의 안쪽 화면(필요할 때 불러와요 — next/dynamic) */
export const WIDGET_SCREENS: Partial<Record<WidgetKind, WidgetScreen>> = {
  banner: {
    Body: dynamic(() => import("./banner/BannerBody").then((m) => m.BannerBody)),
    Content: dynamic(() => import("./banner/BannerContent").then((m) => m.BannerContent)),
    contentLabel: "사진",
  },
  gallery: {
    Body: dynamic(() => import("./gallery/GalleryBody").then((m) => m.GalleryBody)),
    Content: dynamic(() => import("./gallery/GalleryContent").then((m) => m.GalleryContent)),
    Text: dynamic(() => import("./gallery/GalleryContent").then((m) => m.GalleryText)),
    contentLabel: "사진",
  },
  dday: {
    Body: dynamic(() => import("./dday/DdayBody").then((m) => m.DdayBody)),
    Content: dynamic(() => import("./dday/DdayContent").then((m) => m.DdayContent)),
    Text: dynamic(() => import("./dday/DdayContent").then((m) => m.DdayText)),
    contentLabel: "디데이",
  },
  calendar: {
    Body: dynamic(() => import("./calendar/CalendarBody").then((m) => m.CalendarBody)),
    tabs: [
      { key: "ev", label: "일정", Pane: dynamic(() => import("./calendar/CalendarContent").then((m) => m.CalendarEvents)) },
      { key: "view", label: "보기", Pane: dynamic(() => import("./calendar/CalendarContent").then((m) => m.CalendarView)) },
      { key: "stk", label: "스티커", Pane: dynamic(() => import("./calendar/CalendarStickers").then((m) => m.CalendarStickers)) },
      { key: "ph", label: "사진", Pane: dynamic(() => import("./calendar/CalendarContent").then((m) => m.CalendarPhoto)) },
    ],
  },
  bgm: {
    Body: dynamic(() => import("./bgm/BgmBody").then((m) => m.BgmBody)),
    Content: dynamic(() => import("./bgm/BgmContent").then((m) => m.BgmContent)),
    Text: dynamic(() => import("./bgm/BgmContent").then((m) => m.BgmText)),
    contentLabel: "플레이리스트",
  },
  todo: {
    Body: dynamic(() => import("./todo/TodoBody").then((m) => m.TodoBody)),
    Content: dynamic(() => import("./todo/TodoContent").then((m) => m.TodoContent)),
    contentLabel: "게시판",
  },
  theme: {
    Body: dynamic(() => import("./theme/ThemeBody").then((m) => m.ThemeBody)),
    tabs: [
      { key: "th", label: "테마", Pane: dynamic(() => import("./theme/ThemeContent").then((m) => m.ThemeManage)) },
      { key: "look", label: "위젯 모양", Pane: dynamic(() => import("./theme/ThemeContent").then((m) => m.ThemeLook)) },
    ],
  },
  notice: {
    Body: dynamic(() => import("./notice/NoticeBody").then((m) => m.NoticeBody)),
    tabs: [
      { key: "msg", label: "공지", Pane: dynamic(() => import("./notice/NoticeContent").then((m) => m.NoticeMsgs)) },
      { key: "look", label: "모양", Pane: dynamic(() => import("./notice/NoticeContent").then((m) => m.NoticeLook)) },
    ],
  },
  links: {
    Body: dynamic(() => import("./links/LinksBody").then((m) => m.LinksBody)),
    tabs: [
      { key: "b", label: "배너", Pane: dynamic(() => import("./links/LinksContent").then((m) => m.LinksBanners)) },
      { key: "mine", label: "내 배너", Pane: dynamic(() => import("./links/LinksContent").then((m) => m.LinksMine)) },
    ],
  },
  quote: {
    Body: dynamic(() => import("./quote/QuoteBody").then((m) => m.QuoteBody)),
    tabs: [
      { key: "pic", label: "그림", Pane: dynamic(() => import("./quote/QuoteContent").then((m) => m.QuotePic)) },
      { key: "lines", label: "대사", Pane: dynamic(() => import("./quote/QuoteContent").then((m) => m.QuoteLines)) },
      { key: "mo", label: "모션", Pane: dynamic(() => import("./quote/QuoteContent").then((m) => m.QuoteMotionPane)) },
      { key: "bub", label: "말풍선", Pane: dynamic(() => import("./quote/QuoteContent").then((m) => m.QuoteBubblePane)) },
    ],
  },
  stickers: {
    Body: dynamic(() => import("./stickers/StickersBody").then((m) => m.StickersBody)),
    Content: dynamic(() => import("./stickers/StickersContent").then((m) => m.StickersContent)),
    contentLabel: "스티커",
  },
  popup: {
    Body: dynamic(() => import("./popup/PopupBody").then((m) => m.PopupBody)),
    tabs: [
      { key: "win", label: "창", Pane: dynamic(() => import("./popup/PopupContent").then((m) => m.PopupLook)) },
      { key: "tx", label: "문구", Pane: dynamic(() => import("./popup/PopupContent").then((m) => m.PopupText)) },
    ],
  },
};

/** 서랍 · 위젯 창의 종류 그림(시안 8-27) */
export const WIDGET_ICON: Record<WidgetKind, IconName> = {
  banner: "wBanner",
  gallery: "wGallery",
  dday: "wDday",
  calendar: "wCalendar",
  bgm: "wBgm",
  notice: "wNotice",
  links: "wLinks",
  todo: "wTodo",
  theme: "wTheme",
  quote: "wQuote",
  stickers: "wStickers",
  popup: "wPopup",
};

/** 안쪽 화면을 만드는 묶음(23 문서 3장) — 자리 글에 써요 */
export const WIDGET_STAGE: Record<WidgetKind, string> = {
  banner: "F17",
  gallery: "F17",
  dday: "F17",
  calendar: "F17 ②",
  bgm: "F18 ①",
  notice: "F18 ②",
  links: "F18 ②",
  todo: "F18 ①",
  theme: "F18 ①",
  quote: "F19",
  stickers: "F19",
  popup: "F19",
};

/**
 * 안쪽 자리의 가로 : 세로(창 폭을 바꾸면 높이도 같이 — 시안 10-6 "가로세로 비율을 유지한 채").
 * 안쪽 화면이 생기면 그 화면이 제 비율을 정해요(이 값은 자리 그림에만 써요).
 */
export const WIDGET_PLACEHOLDER_RATIO: Record<WidgetKind, number> = {
  banner: 4 / 3,
  gallery: 1,
  dday: 16 / 5,
  calendar: 1,
  bgm: 5 / 4,
  notice: 5,
  links: 4 / 3,
  todo: 4 / 3,
  theme: 4 / 3,
  quote: 3 / 4,
  stickers: 4 / 3,
  popup: 3 / 2,
};
