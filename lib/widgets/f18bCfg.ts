/**
 * 흐르는 공지 · 배너창(F18 ② · D5 6장 · 15장 D · D3 6장 · 시안 8-13 · 8-14 · 8-19 · 8-20).
 *
 * - 위젯 안 설정(cfg)의 열쇠 이름은 D5 15장 D 그대로예요 — 배포 뒤 바꾸지도 지우지도 않아요.
 *   notice `{ msgs: [{ t, link }], sep, speed, dir, hover_pause, color, color_v, bar_bg, tape, rot, fs, font }` ·
 *   links `{ target, speed }`.
 *   - D5의 notice `w`(폭)는 cfg에 두지 않고 **위젯 줄의 폭(w)** 하나로 써요(서랍의 폭 막대 · 모서리 끌기 · 지난 배치가 다 그 칸을 봐서 —
 *     같은 뜻의 칸이 둘이면 어긋나요). F23에서 D5 15장 D에 적을 것.
 *   - rot · fs · font는 비우면(null) 그 모양의 처음 값(시안 8-13의 모양마다 다른 값)이에요. 모양을 바꾸면 문이 비워요.
 * - 배너창의 **배너 목록**(link_banners)과 **내 배너**(home_public.my_banner)는 위젯이 아니라 모든 테마가 같이 쓰는 기록 · 홈 설정이에요
 *   (D3 6장 · D5 5-2 · 00 문서 10-19). 그 칸의 검사도 여기 있어요.
 * - 읽기(read*)는 너그럽게 · 검사(check*)는 엄하게(content.ts와 같은 약속).
 */

import { DECO_RANGE, LINK_BANNER_LIMITS, NOTICE_LIMITS, WIDGET_CFG_LIMITS } from "@/lib/config/limits";
import { toImageRef, type ImageRef } from "@/lib/media/refs";
import { safeHref } from "@/lib/richtext/blocks";
import { clampNum, cleanLine, inRange, isObj, len, oneOf, onlyKeys } from "./cfgParts";

const HEX = /^#[0-9a-f]{6}$/i;
const isHex = (v: unknown): v is string => typeof v === "string" && HEX.test(v);

/** 누르면 열 주소: https 또는 이 홈 안의 경로 · 비우면 없음(content.ts의 cleanLink와 같은 규칙) */
function cleanLink(v: unknown): string | null {
  if (v === "" || v === undefined || v === null) return "";
  if (typeof v !== "string" || len(v) > WIDGET_CFG_LIMITS.link) return null;
  return safeHref(v);
}

/* ── 흐르는 공지 ─────────────────────────────────────── */

export const NOTICE_SEPS = ["✦", "·", "/", "—", ""] as const;
export type NoticeSep = (typeof NOTICE_SEPS)[number];
export const NOTICE_DIRS = ["left", "right", "stop"] as const;
export const NOTICE_FONTS = ["sans", "serif", "hand", "dot"] as const;
export type NoticeFont = (typeof NOTICE_FONTS)[number];
export const NOTICE_TAPES = ["plain", "stripe"] as const;

export type NoticeMsg = { t: string; link: string };
export type NoticeCfg = {
  msgs: NoticeMsg[];
  sep: NoticeSep;
  speed: number;
  dir: (typeof NOTICE_DIRS)[number];
  hover_pause: boolean;
  color: "home" | "custom";
  color_v: string;
  bar_bg: string;
  tape: (typeof NOTICE_TAPES)[number];
  /** null = 그 모양의 처음 값 */
  rot: number | null;
  fs: number | null;
  font: NoticeFont | null;
};

const SP = DECO_RANGE.notice.speed;
const FS = DECO_RANGE.notice.fontPx;
const ROT = DECO_RANGE.notice.rotateDeg;

/** 모양마다의 처음 글자 크기 · 글꼴 · 기울기(시안 8-13 ly2) */
export const NOTICE_LOOK_0: Record<string, { fs: number; font: NoticeFont; rot: number }> = {
  text: { fs: 34, font: "serif", rot: 0 },
  bar: { fs: 13, font: "sans", rot: 0 },
  tick: { fs: 18, font: "dot", rot: 0 },
  tape: { fs: 15, font: "hand", rot: 0 }, // 처음 기울기 0°(확정 2026-12-13 — 전에는 큰 글씨 -3° · 테이프 4°)
  win: { fs: 15, font: "sans", rot: 0 },
};

export const NOTICE_0: NoticeCfg = {
  msgs: [],
  sep: "✦",
  speed: SP.default,
  dir: "left",
  hover_pause: true,
  color: "home",
  color_v: "#c4553f",
  bar_bg: "#111111",
  tape: "plain",
  rot: null,
  fs: null,
  font: null,
};

function readMsg(raw: unknown): NoticeMsg | null {
  if (!isObj(raw)) return null;
  const t = cleanLine(raw.t, NOTICE_LIMITS.text);
  if (t === null) return null;
  return { t, link: cleanLink(raw.link) ?? "" };
}

export function readNotice(raw: unknown): NoticeCfg {
  const o = isObj(raw) ? raw : {};
  const msgs = Array.isArray(o.msgs) ? o.msgs.map(readMsg).filter((m): m is NoticeMsg => !!m).slice(0, NOTICE_LIMITS.msgs) : [];
  return {
    msgs,
    sep: oneOf(o.sep, NOTICE_SEPS) ? o.sep : NOTICE_0.sep,
    speed: clampNum(o.speed, SP.min, SP.max, NOTICE_0.speed),
    dir: oneOf(o.dir, NOTICE_DIRS) ? o.dir : "left",
    hover_pause: o.hover_pause !== false,
    color: o.color === "custom" ? "custom" : "home",
    color_v: isHex(o.color_v) ? o.color_v.toLowerCase() : NOTICE_0.color_v,
    bar_bg: isHex(o.bar_bg) ? o.bar_bg.toLowerCase() : NOTICE_0.bar_bg,
    tape: o.tape === "stripe" ? "stripe" : "plain",
    rot: typeof o.rot === "number" && Number.isFinite(o.rot) ? clampNum(o.rot, ROT.min, ROT.max, 0) : null,
    fs: typeof o.fs === "number" && Number.isFinite(o.fs) ? clampNum(o.fs, FS.min, FS.max, 15) : null,
    font: oneOf(o.font, NOTICE_FONTS) ? o.font : null,
  };
}

const NOTICE_KEYS = ["msgs", "sep", "speed", "dir", "hover_pause", "color", "color_v", "bar_bg", "tape", "rot", "fs", "font"] as const;

export function checkNotice(raw: unknown): NoticeCfg | null {
  if (!isObj(raw) || !onlyKeys(raw, NOTICE_KEYS)) return null;
  if (!Array.isArray(raw.msgs) || raw.msgs.length > NOTICE_LIMITS.msgs) return null;
  const msgs: NoticeMsg[] = [];
  for (const m of raw.msgs) {
    if (!isObj(m) || !onlyKeys(m, ["t", "link"])) return null;
    const t = cleanLine(m.t, NOTICE_LIMITS.text);
    const link = cleanLink(m.link);
    if (t === null || link === null) return null;
    msgs.push({ t, link });
  }
  if (!oneOf(raw.sep, NOTICE_SEPS) || !inRange(raw.speed, SP.min, SP.max) || !oneOf(raw.dir, NOTICE_DIRS)) return null;
  if (typeof raw.hover_pause !== "boolean" || (raw.color !== "home" && raw.color !== "custom")) return null;
  if (!isHex(raw.color_v) || !isHex(raw.bar_bg) || !oneOf(raw.tape, NOTICE_TAPES)) return null;
  if (raw.rot !== null && !inRange(raw.rot, ROT.min, ROT.max)) return null;
  if (raw.fs !== null && !inRange(raw.fs, FS.min, FS.max)) return null;
  if (raw.font !== null && !oneOf(raw.font, NOTICE_FONTS)) return null;
  return {
    msgs,
    sep: raw.sep,
    speed: raw.speed as number,
    dir: raw.dir,
    hover_pause: raw.hover_pause,
    color: raw.color,
    color_v: (raw.color_v as string).toLowerCase(),
    bar_bg: (raw.bar_bg as string).toLowerCase(),
    tape: raw.tape,
    rot: raw.rot as number | null,
    fs: raw.fs as number | null,
    font: raw.font as NoticeFont | null,
  };
}

/** 그 모양에서 실제로 쓰는 글자 크기 · 글꼴 · 기울기 */
export function noticeLook(c: NoticeCfg, layout: string): { fs: number; font: NoticeFont; rot: number } {
  const d = NOTICE_LOOK_0[layout] ?? NOTICE_LOOK_0.win!;
  return { fs: c.fs ?? d.fs, font: c.font ?? d.font, rot: c.rot ?? d.rot };
}

/**
 * 흐르는 한 바퀴의 시간(초) — 시안 8-13의 셈 그대로(글자 수 × 글자 크기 × 0.95 ÷ 속도 · 4초보다 짧지 않게).
 * 속도가 같으면 공지가 길수록 · 글자가 클수록 한 바퀴가 길어져서 글자가 지나가는 빠르기는 비슷해요.
 */
export function noticeSeconds(c: NoticeCfg, fs: number): number {
  const chars = c.msgs.reduce((a, m) => a + [...m.t].length + 3, 0);
  return Math.max(4, Math.round((chars * fs * 0.95) / c.speed));
}

/* ── 배너창 ─────────────────────────────────────────── */

export const LINK_TARGETS = ["new", "same"] as const;
export type LinksCfg = { target: (typeof LINK_TARGETS)[number]; speed: number };
const LSP = DECO_RANGE.links.speed;
export const LINKS_0: LinksCfg = { target: "new", speed: LSP.default };

export function readLinks(raw: unknown): LinksCfg {
  const o = isObj(raw) ? raw : {};
  return { target: o.target === "same" ? "same" : "new", speed: clampNum(o.speed, LSP.min, LSP.max, LINKS_0.speed) };
}

export function checkLinks(raw: unknown): LinksCfg | null {
  if (!isObj(raw) || !onlyKeys(raw, ["target", "speed"])) return null;
  if (!oneOf(raw.target, LINK_TARGETS) || !inRange(raw.speed, LSP.min, LSP.max)) return null;
  return { target: raw.target, speed: raw.speed as number };
}

/** 흐르는 띠 한 바퀴(초) — 시안 8-19의 셈(배너 수 × 190 ÷ 속도 · 8초보다 짧지 않게) */
export function flowSeconds(n: number, speed: number): number {
  return Math.max(8, Math.round((Math.max(1, n) * 190) / speed));
}

/* ── 배너 한 줄(모든 테마가 같이 — link_banners · D3 6장) ── */

export type LinkBannerInput = { img: ImageRef | null; name: string; url: string; bc: string };

/** 배너 주소는 바깥 홈만 — https(URL_RULE · D4 15장 D). 비우면 안 열리는 배너(시안의 "[새 배너]") */
export function cleanBannerUrl(v: unknown): string | null {
  if (v === "" || v === undefined || v === null) return "";
  if (typeof v !== "string" || len(v) > LINK_BANNER_LIMITS.url) return null;
  const h = safeHref(v.trim());
  return h && /^https:\/\//i.test(h) ? h : null;
}

/** 배너 이름(그림이 없을 때 글자 배너에 보이는 글 · 목록의 이름 · 화면 읽기 이름) */
export function cleanBannerName(v: unknown): string | null {
  const t = cleanLine(v, LINK_BANNER_LIMITS.name);
  return t === null ? null : t.trim();
}

/** 저장할 때의 검사 — 그림은 { file }만(배너 목록은 손님도 읽어서 앨범 글 사진은 안 받아요 — 테마의 곡 그림과 같은 생각) */
export function checkBannerInput(raw: unknown): LinkBannerInput | null {
  if (!isObj(raw) || !onlyKeys(raw, ["img", "name", "url", "bc"])) return null;
  const img = raw.img === null || raw.img === undefined ? null : toImageRef(raw.img);
  if (raw.img !== null && raw.img !== undefined && (!img || !("file" in img))) return null;
  const name = cleanBannerName(raw.name);
  const url = cleanBannerUrl(raw.url);
  if (name === null || url === null || !isHex(raw.bc)) return null;
  return { img, name, url, bc: (raw.bc as string).toLowerCase() };
}

/** 주소에서 보이는 부분(목록의 둘째 줄 — 시안 host()) */
export function bannerHost(url: string): string {
  return url.replace(/^https?:\/\//i, "").replace(/\/$/, "");
}

/* ── 내 배너(홈 설정 — home_public.my_banner · D3 4장) ── */

export const MY_BANNER_SIZES = ["wide", "small"] as const;
export type MyBannerSize = (typeof MY_BANNER_SIZES)[number];
/** show = 배너창 아래에 보이기 · img = 내 배너 그림(직접 올린 꾸밈 그림) · size = 200×40 / 88×31 · name = 이름(그림 대신 글 · 코드의 alt) · copy = 복사 단추 글자 */
export type MyBanner = { show: boolean; img: ImageRef | null; size: MyBannerSize; name: string; copy: string };
export const MY_BANNER_0: MyBanner = { show: true, img: null, size: "wide", name: "", copy: "" };

export function readMyBanner(raw: unknown): MyBanner {
  const o = isObj(raw) ? raw : {};
  const img = toImageRef(o.img);
  return {
    show: o.show !== false,
    img: img && "file" in img ? img : null,
    size: o.size === "small" ? "small" : "wide",
    name: (cleanLine(o.name, LINK_BANNER_LIMITS.myName) ?? "").trim(),
    copy: (cleanLine(o.copy, LINK_BANNER_LIMITS.copy) ?? "").trim(),
  };
}

export function checkMyBanner(raw: unknown): MyBanner | null {
  if (!isObj(raw) || !onlyKeys(raw, ["show", "img", "size", "name", "copy"])) return null;
  if (typeof raw.show !== "boolean" || !oneOf(raw.size, MY_BANNER_SIZES)) return null;
  const img = raw.img === null ? null : toImageRef(raw.img);
  if (raw.img !== null && (!img || !("file" in img))) return null;
  const name = cleanLine(raw.name, LINK_BANNER_LIMITS.myName);
  const copy = cleanLine(raw.copy, LINK_BANNER_LIMITS.copy);
  if (name === null || copy === null) return null;
  return { show: raw.show, img, size: raw.size, name: name.trim(), copy: copy.trim() };
}

export function myBannerSize(size: MyBannerSize): { w: number; h: number } {
  return DECO_RANGE.links.myBanner[size === "small" ? 1 : 0]!;
}

/** 웹 문서 속성 값에 넣는 글(따옴표 · 꺾쇠 · & 를 글자로 — 이름에 코드가 섞여도 남의 홈에서 실행되지 않게) */
export function attrText(v: string): string {
  return v.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/'/g, "&#39;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/**
 * 손님이 자기 홈에 걸 코드(시안 8-19 "복사되는 코드" — `<a><img></a>`).
 * - 주소 · 그림 주소는 https 또는 이 홈의 주소만 넣어요(그 밖이면 빈 글자 — 호출하는 쪽이 이 홈 주소를 넘김).
 * - 이름은 attrText로 글자로만. 새 창으로 열 때 rel="noopener"(시안에 없음 — 받는 홈이 우리 홈 창을 건드리지 못하게).
 * - 그림이 없으면 글자 링크로.
 */
export function bannerCode(homeUrl: string, imgUrl: string | null, size: MyBannerSize, alt: string): string {
  const href = attrText(homeUrl);
  const name = attrText(alt);
  if (!imgUrl) return `<a href="${href}" target="_blank" rel="noopener">${name}</a>`;
  const { w, h } = myBannerSize(size);
  return `<a href="${href}" target="_blank" rel="noopener"><img src="${attrText(imgUrl)}" width="${w}" height="${h}" alt="${name}"></a>`;
}
