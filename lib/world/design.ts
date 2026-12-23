/**
 * 세계의 디자인 묶음(테마 모양 · 색 · 글꼴) — 시안의 공통 정의(STYLES · PALETTES · FONTS · themeVars)를 옮긴 것.
 * 저장하는 모양 = { v: 1, style, pal, cust, font, tfont } — font = 본문, tfont = 제목(null이면 본문과 같은 글꼴). 모르는 값 · 빠진 칸은 읽을 때 처음 값이 돼요(readDesign — 옛 묶음 · 남의 백업도 이 문을 지나요).
 */
import { WORLD_FONTS, WORLD_PALETTES, WORLD_STYLES, type WorldFont, type WorldPalette, type WorldStyle } from "./keys";
import { HAPPEN } from "./limits";

/** 색 다섯: 바탕 · 칸 · 글자 · 강조 · 경고 */
export type WorldColors = { bg: string; sf: string; tx: string; ac: string; wn: string };
/**
 * 세계 브금(W4-② · D6b 14장 · 21 문서 3장 · 22장 C의 열쇠 그대로 + 플리 번호) — bgmOn = 깔기 · bgmYt · bgmList = 유튜브 영상 · 플리 번호(주소는 저장 안 함) ·
 * bgmT = 보일 이름(비우면 유튜브 제목) · bgmVol = 소리 크기(0 ~ 100)
 */
export type WorldBgm = { bgmOn: boolean; bgmYt: string; bgmList: string; bgmT: string; bgmVol: number };
export type WorldDesign = { v: 1; style: WorldStyle; pal: WorldPalette; cust: Omit<WorldColors, "wn"> | null; font: WorldFont; tfont: WorldFont | null } & WorldBgm;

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

export const HEX = /^#[0-9a-fA-F]{6}$/;
const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const oneOf = <T extends string>(list: readonly T[], v: unknown, d: T): T => (list.includes(v as T) ? (v as T) : d);

/** 새 세계의 디자인(시안의 처음 값 — 현대 · 라이트 블루) */
export const BGM_0: WorldBgm = { bgmOn: false, bgmYt: "", bgmList: "", bgmT: "", bgmVol: HAPPEN.vol.d };
export const designDefault = (font: WorldFont = "noto"): WorldDesign => ({ v: 1, style: "modern", pal: "light", cust: null, font, tfont: null, ...BGM_0 });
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

export function readDesign(raw: unknown): WorldDesign {
  const r = isObj(raw) ? raw : {};
  const d = designDefault();
  return {
    v: 1, style: oneOf(WORLD_STYLES, r.style, d.style), pal: oneOf(WORLD_PALETTES, r.pal, d.pal), cust: readCust(r.cust), font: oneOf(WORLD_FONTS, r.font, d.font),
    tfont: (WORLD_FONTS as readonly unknown[]).includes(r.tfont) ? (r.tfont as WorldFont) : null, ...readBgm(r),
  };
}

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
  return { "--w-bg": c.bg, "--w-sf": c.sf, "--w-tx": c.tx, "--w-ac": c.ac, "--w-wn": c.wn, "--w-on": on, "--w-fn": FONT_STACK[d.font], "--w-ft": FONT_STACK[d.tfont ?? d.font], "--w-rd": box.rd, "--w-bd": box.bd, "--w-scheme": contrast(c.sf, "#ffffff") > contrast(c.sf, "#111111") ? "dark" : "light" };
}
