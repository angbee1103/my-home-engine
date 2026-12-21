/**
 * 위젯 종류 표(F16 · D1 2-7 · D3 6장 · D5 15장 C) — 이름 · 갈래 · 레이아웃 · 처음 폭 같은 "모양 정보"만 있어요(화면 코드는 없음).
 * 화면(위젯 안 내용)은 features/widgets/registry.ts의 "있는 것 목록"이 종류마다 한 줄로 가져요.
 *
 * - 열쇠 이름(kind · layout)은 D5 15장 C 그대로예요 — 배포 뒤 바꾸지도 지우지도 않아요. 한글 이름만 바꿀 수 있어요.
 * - 레이아웃: 투두 / 위시는 **게시판의 목록 모양을 따라가서** 레이아웃이 없어요(D5 6장) · 대사 이미지는 창이 없는 한 모양 ·
 *   꾸밈 창은 "창 종류 여섯"을 레이아웃 칸에 적어요(창 모양 셋은 위젯 안 설정 — F19).
 * - 이 홈에 없는 종류 · 레이아웃이 적혀 있으면 오류 없이 건너뛰거나 처음 레이아웃으로 읽어요(D1 2-7 · D5 5-5).
 */

import { POPUP_TYPES, WIDGET_KINDS, WIDGET_LAYOUTS, type WidgetKind } from "@/lib/config/keys";
import { DECO_RANGE, WIDGET_SIZE } from "@/lib/config/limits";

export type WidgetGroup = "f" | "d"; // 기능 위젯 · 꾸밈 위젯(D3 11장)

export type KindInfo = {
  kind: WidgetKind;
  label: string;
  group: WidgetGroup;
  /** 고를 수 있는 레이아웃(열쇠 · 한글 이름). 빈 목록이면 레이아웃 고르기가 없어요 */
  layouts: readonly { key: string; label: string }[];
  /** 꺼낼 때의 처음 폭(px · 시안 8-27의 예시 배치) */
  width: number;
  /** 크기 끝(넓은 위젯은 WIDGET_SIZE.wide까지) */
  maxWidth: number;
  /** 크기의 아래 끝이 WIDGET_SIZE.min과 다를 때(흐르는 공지 160 — D1 4-11) */
  minWidth?: number;
  /** 창 없이 그리는 위젯(대사 이미지 — 시안 8-11 "캐릭터 (창 없음)") */
  frameless: boolean;
  /** 모바일 홈에서 반 칸(두 개가 나란히 — 시안 1-2의 디데이 · 브금 플레이어) */
  mobileHalf: boolean;
  /** 모바일 홈에 늘 숨김(스티커 보관함 — D4 5-3 · 00 문서 10-15) */
  mobileNever: boolean;
};

const L = (keys: readonly string[], labels: string[]) => keys.map((key, i) => ({ key, label: labels[i] ?? key }));

const W = WIDGET_SIZE;

export const KINDS: Record<WidgetKind, KindInfo> = {
  banner: { kind: "banner", label: "슬라이드 배너", group: "f", layouts: L(WIDGET_LAYOUTS.banner, ["브라우저 창", "문서 편집기", "세로 탐색기", "꽉 찬 사진"]), width: 280, maxWidth: W.max, frameless: false, mobileHalf: false, mobileNever: false },
  gallery: { kind: "gallery", label: "미니갤러리", group: "f", layouts: L(WIDGET_LAYOUTS.gallery, ["보안 확인", "사진 탐색기", "밀착 인화지"]), width: 300, maxWidth: W.max, frameless: false, mobileHalf: false, mobileNever: false },
  dday: { kind: "dday", label: "D-day", group: "f", layouts: L(WIDGET_LAYOUTS.dday, ["가로 넘김", "세로 목록", "한 장씩"]), width: 560, maxWidth: W.wide, frameless: false, mobileHalf: true, mobileNever: false },
  calendar: { kind: "calendar", label: "캘린더", group: "f", layouts: L(WIDGET_LAYOUTS.calendar, ["포스터", "달력 한 장", "동그라미", "플래너", "포토 캘린더", "사진 위 달력"]), width: 360, maxWidth: W.wide, frameless: false, mobileHalf: false, mobileNever: false },
  bgm: { kind: "bgm", label: "브금 플레이어", group: "f", layouts: L(WIDGET_LAYOUTS.bgm, ["턴테이블", "옛 플레이어", "앨범 카드", "작은 바"]), width: 250, maxWidth: W.max, frameless: false, mobileHalf: true, mobileNever: false },
  notice: { kind: "notice", label: "흐르는 공지", group: "f", layouts: L(WIDGET_LAYOUTS.notice, ["글씨만", "상단 띠", "전광판", "마스킹 테이프", "창"]), width: 420, minWidth: DECO_RANGE.notice.width.min, maxWidth: DECO_RANGE.notice.width.max, frameless: false, mobileHalf: false, mobileNever: false },
  links: { kind: "links", label: "배너창", group: "f", layouts: L(WIDGET_LAYOUTS.links, ["목록", "작은 버튼", "흐르는 띠"]), width: 280, maxWidth: W.max, frameless: false, mobileHalf: false, mobileNever: false },
  todo: { kind: "todo", label: "투두/위시", group: "f", layouts: [], width: 260, maxWidth: W.max, frameless: false, mobileHalf: false, mobileNever: false },
  theme: { kind: "theme", label: "테마", group: "f", layouts: L(WIDGET_LAYOUTS.theme, ["목록", "미리보기 카드", "동그라미"]), width: 260, maxWidth: W.max, frameless: false, mobileHalf: false, mobileNever: false },
  quote: { kind: "quote", label: "대사 이미지", group: "d", layouts: [], width: 130, minWidth: DECO_RANGE.quote.size.min, maxWidth: DECO_RANGE.quote.size.max, frameless: true, mobileHalf: false, mobileNever: false },
  stickers: { kind: "stickers", label: "스티커 보관함", group: "d", layouts: L(WIDGET_LAYOUTS.stickers, ["스티커 시트", "칸칸 보관함", "스티커 앨범"]), width: 260, maxWidth: W.max, frameless: false, mobileHalf: false, mobileNever: true },
  popup: { kind: "popup", label: "꾸밈 창", group: "d", layouts: L(POPUP_TYPES, ["오류창", "다운로드 중", "새 메시지", "검색창", "404 페이지", "휴지통 비우기"]), width: 270, minWidth: DECO_RANGE.popup.width.min, maxWidth: DECO_RANGE.popup.width.max, frameless: false, mobileHalf: false, mobileNever: false },
};

/** 이 홈이 아는 종류인가(모르는 종류는 건너뜀 — D1 2-7) */
export function isKind(k: unknown): k is WidgetKind {
  return typeof k === "string" && (WIDGET_KINDS as readonly string[]).includes(k);
}

/** 그 종류의 처음 레이아웃(레이아웃이 없는 종류는 빈 글자) */
export function firstLayout(kind: WidgetKind): string {
  return KINDS[kind].layouts[0]?.key ?? "";
}

/** 아는 레이아웃이면 그대로, 모르면 처음 레이아웃(D5 5-5 "기본 모양으로 바꿔 가져왔어요") */
export function safeLayout(kind: WidgetKind, layout: unknown): string {
  const list = KINDS[kind].layouts;
  if (list.length === 0) return "";
  return typeof layout === "string" && list.some((l) => l.key === layout) ? layout : firstLayout(kind);
}

export function layoutLabel(kind: WidgetKind, layout: string): string {
  return KINDS[kind].layouts.find((l) => l.key === layout)?.label ?? "";
}

/** 종류 · 레이아웃을 한 줄로("슬라이드 배너 · 브라우저 창") */
export function kindLine(kind: WidgetKind, layout: string): string {
  const l = layoutLabel(kind, layout);
  return l ? `${KINDS[kind].label} · ${l}` : KINDS[kind].label;
}

/** 폭의 끝(종류마다) */
export function widthRange(kind: WidgetKind): { min: number; max: number } {
  return { min: KINDS[kind].minWidth ?? W.min, max: KINDS[kind].maxWidth };
}

/**
 * 흐르는 공지의 모양 가운데 바탕화면에 그대로 붙이는 것(글씨만 · 전광판 · 마스킹 테이프 — 시안 8-13 "바탕화면에 놓는 공지").
 * 창이 없고(윗줄 · 줄이기 · 닫기 없음) 통째로 끌어서 옮기고 기울일 수 있어요.
 */
export const NOTICE_PLACED = ["text", "tick", "tape"] as const;

/** 창 없이 그리는가 — 대사 이미지 · 바탕화면에 붙이는 공지 · 상단 띠 */
export function isFrameless(kind: WidgetKind, layout: string): boolean {
  return KINDS[kind].frameless || (kind === "notice" && ((NOTICE_PLACED as readonly string[]).includes(layout) || layout === "bar"));
}

/**
 * 제 창 틀을 스스로 그리는 위젯(꾸밈 창 — 시안 8-17의 창 모양 셋 · 윗줄 · [×]가 위젯 안의 그림이에요).
 * 공통 창 틀(윗줄 · 줄이기 · 크게 보기)은 그리지 않고, 끌어 옮기기 · [×] 닫기는 공통 틀의 것을 그대로 써요.
 * 색 다섯 줄은 그대로 써요(창 없는 위젯과 달리 — ColorPanel은 isFrameless만 봐요).
 */
export function ownChrome(kind: WidgetKind): boolean {
  return kind === "popup";
}

/** 메뉴줄 바로 아래 홈 폭 가득 붙는 띠(흐르는 공지 · 상단 띠 — 시안 8-13) — 끌어서 옮기지 않아요 */
export function isBand(kind: WidgetKind, layout: string): boolean {
  return kind === "notice" && layout === "bar";
}

export function clampWidth(kind: WidgetKind, w: number): number {
  const r = widthRange(kind);
  if (KINDS[kind].frameless) return Math.round(Math.max(80, Math.min(r.max, w)));
  return Math.round(Math.max(r.min, Math.min(r.max, w)));
}

/** 새로 꺼낼 때 모바일 홈에 보일지 — 꾸밈 위젯은 처음엔 꺼짐 · 스티커는 늘 숨김(D4 5-3) */
export function mobileDefault(kind: WidgetKind): boolean {
  return KINDS[kind].group === "f" && !KINDS[kind].mobileNever;
}
