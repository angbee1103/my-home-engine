/**
 * 세계의 디자인 묶음(테마 모양 · 색 · 글꼴) — 시안의 공통 정의(STYLES · PALETTES · FONTS · themeVars)를 옮긴 것.
 * 저장하는 모양 = { v: 1, style, pal, cust, font, tfont, 브금 다섯, bg, bgDim, bgTr, fx, dark, cur } — font = 본문, tfont = 제목(null이면 본문과 같은 글꼴). 모르는 값 · 빠진 칸은 읽을 때 처음 값이 돼요(readDesign — 옛 묶음 · 남의 백업도 이 문을 지나요).
 */
import { WORLD_FONTS, WORLD_PALETTES, WORLD_STYLES, type WorldFont, type WorldPalette, type WorldStyle } from "./keys";
import { fxActive, readCursor, readScreenFx, type CursorCfg, type ScreenFxCfg } from "@/lib/effects/config";
import { HAPPEN, SKIN } from "./limits";
import { backPic, type BackPic } from "./fit";

/** 색 다섯: 바탕 · 칸 · 글자 · 강조 · 경고 */
export type WorldColors = { bg: string; sf: string; tx: string; ac: string; wn: string };
/**
 * 세계 브금(W4-② · D6b 14장 · 21 문서 3장 · 22장 C의 열쇠 그대로 + 플리 번호) — bgmOn = 깔기 · bgmYt · bgmList = 유튜브 영상 · 플리 번호(주소는 저장 안 함) ·
 * bgmT = 보일 이름(비우면 유튜브 제목) · bgmVol = 소리 크기(0 ~ 100)
 */
export type WorldBgm = { bgmOn: boolean; bgmYt: string; bgmList: string; bgmT: string; bgmVol: number };
/** 색 한 벌 — 샘플 또는 직접 고른 넷 */
export type WorldTone = { pal: WorldPalette; cust: Omit<WorldColors, "wn"> | null };
/**
 * 플레이 화면의 배경(W9-① · D11-W9-1 4장 ★) — bg = 배경 그림(파일 상태 w_design · w_ref "bg") · bgDim = 바탕색으로 덮는 정도 · bgTr = 칸 투명도 ·
 * fx = 화면 효과(홈의 화면 효과와 같은 모양 · 없으면 null) · dark = 다크 컬러칩(비우면 null — 플레이 화면에 버튼이 안 나와요. 지금 있는 pal · cust가 라이트)
 */
/**
 * 세계의 마우스 커서(★ `design.cur` · 확정 2026-12-30 · 28 문서 8-11) — at: `sys` 기본 커서(처음 값 — 컴퓨터의 원래 커서 · 홈 커서도 안 나와요) · `own` 이 세계 커서 · `home` 홈 커서 그대로.
 * cfg = 이 세계 커서의 칸(홈의 커서 설정과 같은 모양 · "어디서 나올까"는 늘 all) — own이 아니면 늘 null
 */
export const CURSOR_AT = ["sys", "own", "home"] as const;
export type WorldCursor = { at: (typeof CURSOR_AT)[number]; cfg: CursorCfg | null };
export type WorldSkin = { cur: WorldCursor; bg: BackPic | null; bgDim: number; bgTr: number; fx: ScreenFxCfg | null; dark: WorldTone | null };
export type WorldDesign = { v: 1; style: WorldStyle; font: WorldFont; tfont: WorldFont | null } & WorldTone & WorldBgm & WorldSkin;

export const PALETTE_COLORS: Record<WorldPalette, WorldColors> = {
  teal: { bg: "#0b1620", sf: "#12263a", tx: "#d4ecf5", ac: "#3ad0e0", wn: "#ff7a59" },
  wine: { bg: "#1a1416", sf: "#271d21", tx: "#eadfce", ac: "#d4a24c", wn: "#c0463f" },
  light: { bg: "#eef0f3", sf: "#ffffff", tx: "#1b1f24", ac: "#2f6df6", wn: "#d9534f" },
  beige: { bg: "#c8c5b6", sf: "#ebe8da", tx: "#171717", ac: "#1b4f9c", wn: "#b3321f" },
  rose: { bg: "#fbeff0", sf: "#fffafa", tx: "#3a2a2e", ac: "#d9567a", wn: "#c2410c" },
  forest: { bg: "#0f1a14", sf: "#172a1f", tx: "#dcefe0", ac: "#6fcf97", wn: "#e8845c" },
  violet: { bg: "#15111f", sf: "#211a33", tx: "#e6defa", ac: "#a98bff", wn: "#ff7d9a" },
};
/** 칸 모서리 · 테두리 굵기(테마마다) */
export const STYLE_BOX: Record<WorldStyle, { rd: string; bd: string }> = {
  sf: { rd: "0px", bd: "1px" },
  gothic: { rd: "0px", bd: "1px" },
  modern: { rd: "12px", bd: "1.5px" },
  retro: { rd: "0px", bd: "2px" },
};
export const FONT_STACK: Record<WorldFont, string> = {
  noto: '"Noto Sans KR", sans-serif',
  plex: '"IBM Plex Sans KR", "Noto Sans KR", sans-serif',
  dodum: '"Gowun Dodum", "Noto Sans KR", sans-serif',
  batang: '"Gowun Batang", "Noto Serif KR", serif',
};

/** 올린 파일의 번호 모양 */
export const FILE_ID = /^[A-Za-z0-9_-]{1,80}$/;
export const HEX = /^#[0-9a-fA-F]{6}$/;
const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const oneOf = <T extends string>(list: readonly T[], v: unknown, d: T): T => (list.includes(v as T) ? (v as T) : d);

/** 새 세계의 디자인(시안의 처음 값 — 현대 · 라이트 블루) */
export const BGM_0: WorldBgm = { bgmOn: false, bgmYt: "", bgmList: "", bgmT: "", bgmVol: HAPPEN.vol.d };
export const CUR_0: WorldCursor = { at: "sys", cfg: null };
/** 커서 칸 읽기 — 모르는 값은 기본 커서 */
export function readCur(raw: unknown): WorldCursor {
  const r = isObj(raw) ? raw : {};
  const at = oneOf(CURSOR_AT, r.at, "sys");
  return { at, cfg: at === "own" ? { ...readCursor(r.cfg), scope: "all" } : null };
}
export const SKIN_0: WorldSkin = { cur: CUR_0, bg: null, bgDim: SKIN.dim.d, bgTr: SKIN.tr.d, fx: null, dark: null };
export const designDefault = (font: WorldFont = "noto"): WorldDesign => ({ v: 1, style: "modern", pal: "light", cust: null, font, tfont: null, ...BGM_0, ...SKIN_0 });
export const YT_ID = /^[A-Za-z0-9_-]{11}$/;
export const LIST_ID = /^[A-Za-z0-9_-]{10,64}$/;
/** 세계 브금 칸 읽기 — 모르는 값은 처음 값 */
export function readBgm(r: Record<string, unknown>): WorldBgm {
  const yt = typeof r.bgmYt === "string" && YT_ID.test(r.bgmYt) ? r.bgmYt : "";
  const list = typeof r.bgmList === "string" && LIST_ID.test(r.bgmList) ? r.bgmList : "";
  const vol = typeof r.bgmVol === "number" && Number.isInteger(r.bgmVol) && r.bgmVol >= HAPPEN.vol.min && r.bgmVol <= HAPPEN.vol.max ? r.bgmVol : HAPPEN.vol.d;
  return { bgmOn: r.bgmOn === true && !!(yt || list), bgmYt: yt, bgmList: list, bgmT: typeof r.bgmT === "string" ? r.bgmT.replace(/[\u0000-\u001f\u007f]/g, "").slice(0, HAPPEN.bgmTitle) : "", bgmVol: vol };
}

export function readCust(raw: unknown): WorldDesign["cust"] {
  if (!isObj(raw)) return null;
  const { bg, sf, tx, ac } = raw;
  return [bg, sf, tx, ac].every((c) => typeof c === "string" && HEX.test(c)) ? { bg: bg as string, sf: sf as string, tx: tx as string, ac: ac as string } : null;
}

/** 배경 칸 읽기 — 모르는 값 · 범위 밖은 처음 값 */
export function readSkin(r: Record<string, unknown>): WorldSkin {
  const n = (v: unknown, lim: { min: number; max: number; d: number }) => (typeof v === "number" && Number.isInteger(v) && v >= lim.min && v <= lim.max ? v : lim.d);
  const file = isObj(r.bg) ? r.bg.file : null;
  const fx = isObj(r.fx) ? readScreenFx(r.fx) : null;
  return {
    cur: readCur(r.cur),
    bg: typeof file === "string" && FILE_ID.test(file) ? backPic(file, r.bg) : null, bgDim: n(r.bgDim, SKIN.dim), bgTr: n(r.bgTr, SKIN.tr), fx: fx && fxActive(fx) ? fx : null,
    dark: isObj(r.dark) && (WORLD_PALETTES as readonly unknown[]).includes(r.dark.pal) ? { pal: r.dark.pal as WorldPalette, cust: readCust(r.dark.cust) } : null,
  };
}

export function readDesign(raw: unknown): WorldDesign {
  const r = isObj(raw) ? raw : {};
  const d = designDefault();
  return {
    v: 1, style: oneOf(WORLD_STYLES, r.style, d.style), pal: oneOf(WORLD_PALETTES, r.pal, d.pal), cust: readCust(r.cust), font: oneOf(WORLD_FONTS, r.font, d.font),
    tfont: (WORLD_FONTS as readonly unknown[]).includes(r.tfont) ? (r.tfont as WorldFont) : null, ...readBgm(r), ...readSkin(r),
  };
}

/** 고른 색(라이트 / 다크)으로 — 다크 컬러칩이 없는 세계는 늘 라이트. 바뀌는 것은 색뿐이에요 */
export const toneOf = (d: WorldDesign, dark: boolean): WorldDesign => (dark && d.dark ? { ...d, ...d.dark } : d);
/**
 * 플레이 화면 밖(목록 카드 · 소개 · 캐릭터 화면)에 보내는 디자인 — 배경 · 효과 · 다크 · 이 세계 커서는 빼요(그 화면들은 라이트 그대로 · 세계 안을 못 읽는 사람에게 그림 번호 0 — Y188 · Y199).
 * 커서는 "홈 커서 그대로"인지만 가요(캐릭터 화면이 홈 커서를 쉬게 할지 정해요)
 */
export const outerDesign = (d: WorldDesign): WorldDesign => ({ ...d, ...SKIN_0, cur: d.cur.at === "home" ? { at: "home", cfg: null } : CUR_0 });
/** 플레이 화면에 깔 그림 — 지금 방의 장소에 그림이 있으면 그것, 없으면 세계의 그림(확정 2026-12-29 · 장소의 그림은 W9-③이 넘겨요) */
export const backdropOf = (d: WorldDesign, place: BackPic | null = null): BackPic | null => place ?? d.bg;

export function colorsOf(d: WorldDesign): WorldColors {
  const p = PALETTE_COLORS[d.pal];
  return d.cust ? { ...d.cust, wn: p.wn } : p;
}

const lum = (hex: string): number => {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => {
    const x = v / 255;
    return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(n >> 16) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255);
};
export const contrast = (a: string, b: string): number => {
  const x = lum(a);
  const y = lum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

/** 그 세계의 색 · 글꼴 · 모서리를 CSS 변수로(세계 쪽 칸의 맨 바깥에 붙여요 — 홈 테마의 변수와 이름이 안 겹쳐요) */
export function designVars(d: WorldDesign): Record<string, string> {
  const c = colorsOf(d);
  const box = STYLE_BOX[d.style];
  const on = contrast(c.ac, "#ffffff") >= contrast(c.ac, "#111111") ? "#ffffff" : "#111111";
  return { "--w-bg": c.bg, "--w-sf": c.sf, "--w-tx": c.tx, "--w-ac": c.ac, "--w-wn": c.wn, ...(d.bgTr ? { "--w-pn": `color-mix(in srgb, ${c.sf} ${100 - d.bgTr}%, transparent)` } : {}), "--w-on": on, "--w-fn": FONT_STACK[d.font], "--w-ft": FONT_STACK[d.tfont ?? d.font], "--w-rd": box.rd, "--w-bd": box.bd, "--w-scheme": contrast(c.sf, "#ffffff") > contrast(c.sf, "#111111") ? "dark" : "light" };
}
