/**
 * 위젯 색 다섯 줄(D4 5-6 · R8-fix 6장 · D3 6장) — 선 · 그림자 / 윗부분 / 배경 / 글자 / 포인트.
 *
 * | 줄 | 바꾸는 곳 |
 * |---|---|
 * | line 선 · 그림자 | 굵은 선과 그림자 전부(창 테두리 · 버튼 테두리 · 칸 선) |
 * | bar 윗부분 | 창 윗줄(윗줄 글자는 윗부분 밝기에 맞춰 저절로) |
 * | bg 배경 | 몸통 |
 * | tx 글자 | 글자(옅은 구분선은 글자 색을 배경에 섞은 색) |
 * | ac 포인트 | 강조 |
 *
 * - 처음에는 "홈 테마 색 따라가기"(mode follow). 줄을 하나라도 바꾸면 "이 위젯만 따로 정한 색"(custom)이 돼요.
 * - 모양(레이아웃)마다 "어느 줄이 어디를 바꾸는지"(LMAP) · "늘 같은 처음 색"(LFIX) · "안 쓰는 줄"(LOFF)은 **코드 안의 표 세 개**예요
 *   (D4 5-6 · D5 5-3 — 팩 · DB에는 고른 색만 들어가요). 값은 캔버스 R8 고침(r8-bundle `patch_r8.py` · `loff.json`) 그대로예요.
 *   안 쓰는 줄은 숨기지 않고 흐리게 + "이 모양에는 이 색을 쓰는 곳이 없어요"(줄은 그대로 쓸 수 있어요 — 컬러 세트 때문에).
 * - 새 모양을 더하면 이 표에 줄을 더하고 "색을 하나씩 바꿔 보기" 시험을 통과해야 해요(23 문서 10장 E · tests/screens/widgets.spec.ts).
 */

import { WIDGET_COLOR_LINES, type WidgetKind } from "@/lib/config/keys";
import { luminance } from "@/lib/shell/theme";

export type ColorLine = (typeof WIDGET_COLOR_LINES)[number];
export type WidgetColors = Record<ColorLine, string>;
export type ThemeColors = { bg: string; sf: string; tx: string; ac: string };

/** 화면 이름(시안 8-27 · 7-3 색 탭) */
export const COLOR_LINE_LABEL: Record<ColorLine, string> = { line: "선 · 그림자", bar: "윗부분", bg: "배경", tx: "글자", ac: "포인트" };

/**
 * LMAP — 모양 열쇠 → 위젯 CSS 변수(--sf 몸통 · --tx 글자 · --ac 강조)가 어느 색 줄을 따르는지.
 * 없으면 --sf ← 배경 · --tx ← 글자 · --ac ← 포인트. (몸통이 잉크 · 포인트 색으로 칠해진 "뒤집힌" 모양만 다름)
 */
const LMAP: Partial<Record<WidgetKind, Record<string, Partial<Record<"sf" | "tx" | "ac", ColorLine>>>>> = {
  gallery: { film: { sf: "tx", tx: "bg" } }, // 밀착 인화지: 몸통이 잉크 색
  bgm: { pill: { sf: "tx", tx: "bg" } }, // 작은 바
  calendar: { dots: { sf: "ac", ac: "bg" } }, // 동그라미: 몸통이 포인트 색
};

/** LFIX — 모양 열쇠 → 홈 테마를 따르지 않고 늘 같은 처음 색 */
const LFIX: Partial<Record<WidgetKind, Record<string, Partial<WidgetColors>>>> = {
  bgm: { turn: { bg: "#1c1c1c", tx: "#eeeeee" } }, // 턴테이블: 늘 어두운 몸통에서 시작
};

/**
 * LOFF — 모양 열쇠 → 그 모양에서 안 쓰는 색 줄(R8-11).
 * 스티커 보관함의 캔버스 열쇠 "box"는 D5 15장 C의 `tin`(칸칸 보관함)이에요. 투두 / 위시는 게시판의 목록 모양 열쇠(mag · os)로 봐요.
 * 대사 이미지는 창이 없어서 색 줄을 쓰지 않아요(R8 "안 고친 것" — 8-11 · 8-12) — 다섯 줄 모두 흐림.
 */
const LOFF: Partial<Record<WidgetKind, Record<string, readonly ColorLine[]>>> = {
  banner: { web: ["ac"], edit: ["ac"], tall: ["ac"] },
  dday: { row: ["ac"], list: ["ac"], poster: ["ac"] },
  stickers: { tin: ["ac"] },
  todo: { mag: ["ac"], os: ["ac"] },
  quote: { "": ["line", "bar", "bg", "tx", "ac"] },
};

const HEX = /^#[0-9a-f]{6}$/i;

export function isHex(v: unknown): v is string {
  return typeof v === "string" && HEX.test(v);
}

/** 색 다섯 줄 값 검사(모르는 칸 · 색 코드가 아닌 값은 거절 — 글자로 CSS를 끼워 넣을 수 없게) */
export function checkColors(raw: unknown): WidgetColors | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const keys = Object.keys(o);
  if (keys.length !== WIDGET_COLOR_LINES.length || keys.some((k) => !(WIDGET_COLOR_LINES as readonly string[]).includes(k))) return null;
  const out = {} as WidgetColors;
  for (const k of WIDGET_COLOR_LINES) {
    const v = o[k];
    if (!isHex(v)) return null;
    out[k] = v.toLowerCase();
  }
  return out;
}

/** 홈 테마 색에서 만든 처음 다섯 줄(시안 HOME — 선 = 글씨 · 윗부분 = 면 · 배경 = 면 · 글자 = 글씨 · 포인트 = 포인트) */
export function homeLines(t: ThemeColors): WidgetColors {
  return { line: t.tx, bar: t.sf, bg: t.sf, tx: t.tx, ac: t.ac };
}

/** 그 모양의 "홈 테마 색 따라가기" 값(LFIX · LMAP을 거친 — 따로 정하기로 넘어갈 때 이 값에서 시작) */
export function homeOf(kind: WidgetKind, look: string, t: ThemeColors): WidgetColors {
  const h = { ...homeLines(t), ...(LFIX[kind]?.[look] ?? {}) };
  const m = LMAP[kind]?.[look];
  if (!m) return h;
  const base: Record<"sf" | "tx" | "ac", ColorLine> = { sf: "bg", tx: "tx", ac: "ac" };
  const o = { ...h };
  (Object.keys(m) as ("sf" | "tx" | "ac")[]).forEach((vk) => {
    o[m[vk]!] = h[base[vk]];
  });
  return o;
}

/** 지금 그 위젯에 걸린 다섯 줄 */
export function colorsOf(kind: WidgetKind, look: string, mode: "follow" | "custom", colors: WidgetColors | null, t: ThemeColors): WidgetColors {
  return mode === "custom" && colors ? colors : homeOf(kind, look, t);
}

/** 그 모양에서 안 쓰는 줄 */
export function offLines(kind: WidgetKind, look: string): readonly ColorLine[] {
  return LOFF[kind]?.[look] ?? [];
}

/** 섞은 색(옅은 구분선 · 흐린 글자)은 CSS의 color-mix로 — 여기서는 밝기만 셈 */
function onColor(hex: string): string {
  return luminance(hex) > 0.4 ? "#111111" : "#ffffff";
}

/**
 * 위젯 하나에 거는 CSS 변수(시안 widget_common의 이름 그대로).
 * --wl 선 · --sf 몸통 · --tx 글자 · --ac 강조 · --wb 윗줄 · --on 강조 위 글자 · --bt 윗줄 글자 · --mu 흐린 글자 · --ln 옅은 구분선
 */
export function widgetVars(kind: WidgetKind, look: string, c: WidgetColors): Record<string, string> {
  const m = LMAP[kind]?.[look] ?? {};
  const sf = c[m.sf ?? "bg"];
  const tx = c[m.tx ?? "tx"];
  const ac = c[m.ac ?? "ac"];
  return {
    "--wl": c.line,
    "--sf": sf,
    "--tx": tx,
    "--ac": ac,
    "--wb": c.bar,
    "--on": onColor(ac),
    "--bt": onColor(c.bar),
    "--mu": `color-mix(in srgb, ${tx} 60%, ${sf})`,
    "--ln": `color-mix(in srgb, ${tx} 16%, ${sf})`,
  };
}

/** 시안의 컬러 세트 셋(처음 모습 · 예시 이름 — 7-3 · 8-27) */
export const SEED_COLOR_SETS: { name: string; colors: WidgetColors }[] = [
  { name: "먹색 기본", colors: { line: "#111111", bar: "#ffffff", bg: "#ffffff", tx: "#111111", ac: "#c4553f" } },
  { name: "밤 창문", colors: { line: "#e8e4da", bar: "#2c2c31", bg: "#1f1f22", tx: "#efece4", ac: "#e0a458" } },
  { name: "라벤더 편지", colors: { line: "#4b3f72", bar: "#ded4ff", bg: "#f7f4ff", tx: "#2d2640", ac: "#8a6fd1" } },
];
