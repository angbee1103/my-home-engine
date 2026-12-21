/**
 * 위젯 안 설정(cfg) — 슬라이드 배너 · 미니갤러리 · D-day (F17 · D5 6장 · 15장 D · 시안 8-1 ~ 8-6).
 * 캘린더(F17 ②)는 calendarCfg.ts · 같이 쓰는 작은 손잡이는 cfgParts.ts.
 *
 * - 읽기(read*)는 너그럽게: 모르는 칸 · 틀린 값은 처음 값으로(팩 · 백업 · 옛 자료에서 와도 오류 없이 — D5 5-5).
 * - 검사(check*)는 엄하게: 저장할 때 문이 불러요. 모르는 칸이 있거나 값이 틀리면 통째로 거절(null).
 *   색 · 주소 · 글자로 CSS나 스크립트를 끼워 넣을 수 없게, 숫자는 범위 안만, 글자는 WIDGET_CFG_LIMITS까지.
 * - 열쇠 이름(slides · auto · trans · src · board …)은 D5 15장 D 그대로예요 — 배포 뒤 바꾸지도 지우지도 않아요.
 * - 그림은 `{ file }` 또는 `{ album_post }`(lib/media/refs) — 누가 그 그림을 붙일 수 있는지는 문(fake/widgetContent.ts)이 봐요.
 */

import { DECO_RANGE, WIDGET_CFG_LIMITS } from "@/lib/config/limits";
import { toImageRef, type ImageRef } from "@/lib/media/refs";
import { safeHref } from "@/lib/richtext/blocks";
import { checkCalendar, readCalendar } from "./calendarCfg";
import { checkBgm, checkThemeW, checkTodoW, readBgm, readThemePics } from "./f18Cfg";
import { checkLinks, checkNotice } from "./f18bCfg";
import { checkPopup, checkQuote, checkStickers, readQuote } from "./f19Cfg";
import { checkTx, clampNum, cleanLine, cleanTag, FITS, ID, inRange, isObj, len, oneOf, onlyKeys, readTx, type Fit } from "./cfgParts";

export { cleanTag, FITS, type Fit } from "./cfgParts";

const L = WIDGET_CFG_LIMITS;

/** 누르면 열 주소: https 또는 이 홈 안의 경로(서식 글의 링크와 같은 규칙 — D5 15장 E) · 비우면 없음 */
export function cleanLink(v: unknown): string | null {
  if (v === "" || v === undefined || v === null) return "";
  if (typeof v !== "string" || len(v) > L.link) return null;
  return safeHref(v);
}

/**
 * 사람이 친 주소를 저장할 모양으로 다듬기(확인 23-F17b 6장 — "링크를 걸었는데 안 열려요"):
 * 앞뒤 빈칸 빼기 · "http://"는 "https://"로 · "example.com/…"처럼 앞이 빠졌으면 "https://"를 붙임 ·
 * 이 홈의 주소를 통째로 붙여 넣으면 "/b/…"처럼 홈 안 주소로(같은 창에서 열려 브금이 안 끊겨요).
 * 다듬은 뒤에도 cleanLink를 통과해야 저장돼요.
 */
export function fixLink(raw: string, origin?: string): string {
  let v = raw.trim();
  if (!v) return "";
  if (/^http:\/\//i.test(v)) v = `https://${v.slice(7)}`;
  else if (!/^[a-z][a-z0-9+.-]*:/i.test(v) && !v.startsWith("/") && /^[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?([/?#]|$)/i.test(v)) v = `https://${v}`;
  if (origin) {
    const o = origin.replace(/^http:/i, "https:").replace(/\/$/, "");
    if (v.toLowerCase().startsWith(o.toLowerCase() + "/") || v.toLowerCase() === o.toLowerCase()) v = v.slice(o.length) || "/";
  }
  return v;
}

/** 바깥 주소인가(새 창 · 안전 설정으로 열어요) */
export const isOutside = (href: string) => /^https:\/\//i.test(href);

/* ── 슬라이드 배너 ───────────────────────────────────── */

export type BannerSlide = { img: ImageRef; cap: string; link: string; fit: Fit; zoom: number; x: number; y: number };
export type BannerCfg = { slides: BannerSlide[]; auto: number; trans: "slide" | "fade" };

const B_ZOOM = DECO_RANGE.banner.zoomPct;
export const BANNER_AUTO = DECO_RANGE.banner.autoSec;
export const BANNER_0: BannerCfg = { slides: [], auto: 5, trans: "slide" };
export const SLIDE_0 = { cap: "", link: "", fit: "cover" as Fit, zoom: B_ZOOM.min, x: 50, y: 50 };

function readSlide(raw: unknown): BannerSlide | null {
  if (!isObj(raw)) return null;
  const img = toImageRef(raw.img);
  if (!img) return null;
  return {
    img,
    cap: cleanLine(raw.cap, L.cap) ?? "",
    link: cleanLink(raw.link) ?? "",
    fit: oneOf(raw.fit, FITS) ? raw.fit : "cover",
    zoom: clampNum(raw.zoom, B_ZOOM.min, B_ZOOM.max, B_ZOOM.min),
    x: clampNum(raw.x, 0, 100, 50),
    y: clampNum(raw.y, 0, 100, 50),
  };
}

export function readBanner(raw: unknown): BannerCfg {
  const o = isObj(raw) ? raw : {};
  const slides = Array.isArray(o.slides) ? o.slides.map(readSlide).filter((s): s is BannerSlide => !!s).slice(0, L.slides) : [];
  return {
    slides,
    auto: (BANNER_AUTO as readonly number[]).includes(o.auto as number) ? (o.auto as number) : BANNER_0.auto,
    trans: o.trans === "fade" ? "fade" : "slide",
  };
}

export function checkBanner(raw: unknown): BannerCfg | null {
  if (!isObj(raw) || !onlyKeys(raw, ["slides", "auto", "trans"])) return null;
  if (!Array.isArray(raw.slides) || raw.slides.length > L.slides) return null;
  const slides: BannerSlide[] = [];
  for (const s of raw.slides) {
    if (!isObj(s) || !onlyKeys(s, ["img", "cap", "link", "fit", "zoom", "x", "y"])) return null;
    const img = toImageRef(s.img);
    const cap = cleanLine(s.cap, L.cap);
    const link = cleanLink(s.link);
    if (!img || cap === null || link === null || !oneOf(s.fit, FITS)) return null;
    if (!inRange(s.zoom, B_ZOOM.min, B_ZOOM.max) || !inRange(s.x, 0, 100) || !inRange(s.y, 0, 100)) return null;
    slides.push({ img, cap, link, fit: s.fit, zoom: s.zoom as number, x: s.x as number, y: s.y as number });
  }
  if (!(BANNER_AUTO as readonly number[]).includes(raw.auto as number) || (raw.trans !== "slide" && raw.trans !== "fade")) return null;
  return { slides, auto: raw.auto as number, trans: raw.trans };
}

/* ── 미니갤러리 ──────────────────────────────────────── */

export const GALLERY_TX_KEYS = ["cap1", "cap2", "cap3", "capBtn", "gPath", "gStat", "fLab"] as const;
export type GalleryTxKey = (typeof GALLERY_TX_KEYS)[number];
/** 위젯 안의 바꿀 수 있는 글자 일곱 곳의 처음 값(시안 8-3 — 보안 확인 글은 시안 그대로 · 주소 · 필름 글씨는 홈 이름 대신 일반 글) */
export const GALLERY_TX_0: Record<GalleryTxKey, string> = {
  cap1: "Select all squares with",
  cap2: "a human",
  cap3: "If there are none, click skip",
  capBtn: "VERIFY",
  gPath: "앨범 › 전체",
  gStat: "눌러서 크게 보기",
  fLab: "FILM 400",
};
export const GALLERY_ORDS = ["new", "old", "rand"] as const;
export const GALLERY_NUMS = DECO_RANGE.gallery.maxPhotos;

/** 골라 넣은 사진 하나 — 칸에 보이는 부분(꽉 채우기 / 전체 보이기 · 확대 · 좌우 · 위아래 — 확인 23-F17b 6장) */
export type GalleryMine = { img: ImageRef; cap: string; fit: Fit; zoom: number; x: number; y: number };
const G_ZOOM = DECO_RANGE.gallery.zoomPct;
/** 처음 맞춤 = 예전 모습 그대로(꽉 채우기 · 가운데 위쪽 — 시안 50% 30%) */
export const MINE_LOOK_0 = { fit: "cover" as Fit, zoom: G_ZOOM.min, x: 50, y: 30 };
export type GalleryCfg = {
  src: "album" | "mine";
  board: string | null;
  tag: string;
  ord: (typeof GALLERY_ORDS)[number];
  num: number;
  mine: GalleryMine[];
  cap_mode: "split" | "nine";
  cap_icon: "person" | "photo";
  tap: "big" | "post";
  tx: Partial<Record<GalleryTxKey, string>>;
};
export const GALLERY_0: GalleryCfg = { src: "album", board: null, tag: "", ord: "new", num: 12, mine: [], cap_mode: "split", cap_icon: "person", tap: "big", tx: {} };

export function readGallery(raw: unknown): GalleryCfg {
  const o = isObj(raw) ? raw : {};
  const mine = Array.isArray(o.mine)
    ? o.mine
        .map((m) =>
          isObj(m) && toImageRef(m.img)
            ? {
                img: toImageRef(m.img)!,
                cap: cleanLine(m.cap, L.cap) ?? "",
                fit: oneOf(m.fit, FITS) ? m.fit : MINE_LOOK_0.fit,
                zoom: clampNum(m.zoom, G_ZOOM.min, G_ZOOM.max, MINE_LOOK_0.zoom),
                x: clampNum(m.x, 0, 100, MINE_LOOK_0.x),
                y: clampNum(m.y, 0, 100, MINE_LOOK_0.y),
              }
            : null,
        )
        .filter((m): m is GalleryMine => !!m)
        .slice(0, L.mine)
    : [];
  return {
    src: o.src === "mine" ? "mine" : "album",
    board: typeof o.board === "string" && ID.test(o.board) ? o.board : null,
    tag: cleanTag(o.tag) ?? "",
    ord: oneOf(o.ord, GALLERY_ORDS) ? o.ord : "new",
    num: (GALLERY_NUMS as readonly number[]).includes(o.num as number) ? (o.num as number) : GALLERY_0.num,
    mine,
    cap_mode: o.cap_mode === "nine" ? "nine" : "split",
    cap_icon: o.cap_icon === "photo" ? "photo" : "person",
    tap: o.tap === "post" ? "post" : "big",
    tx: readTx(o.tx, GALLERY_TX_KEYS),
  };
}

export function checkGallery(raw: unknown): GalleryCfg | null {
  const keys = ["src", "board", "tag", "ord", "num", "mine", "cap_mode", "cap_icon", "tap", "tx"];
  if (!isObj(raw) || !onlyKeys(raw, keys)) return null;
  if (raw.src !== "album" && raw.src !== "mine") return null;
  if (raw.board !== null && !(typeof raw.board === "string" && ID.test(raw.board))) return null;
  const tag = cleanTag(raw.tag);
  if (tag === null || !oneOf(raw.ord, GALLERY_ORDS) || !(GALLERY_NUMS as readonly number[]).includes(raw.num as number)) return null;
  if (!Array.isArray(raw.mine) || raw.mine.length > L.mine) return null;
  const mine: GalleryMine[] = [];
  for (const m of raw.mine) {
    // 맞춤 칸(fit · zoom · x · y)은 23-F17b 6장에서 생겨 없어도 돼요(없으면 처음 맞춤)
    if (!isObj(m) || !onlyKeys(m, ["img", "cap", "fit", "zoom", "x", "y"])) return null;
    const img = toImageRef(m.img);
    const cap = cleanLine(m.cap, L.cap);
    if (!img || cap === null) return null;
    if (m.fit !== undefined && !oneOf(m.fit, FITS)) return null;
    if (m.zoom !== undefined && !inRange(m.zoom, G_ZOOM.min, G_ZOOM.max)) return null;
    if ((m.x !== undefined && !inRange(m.x, 0, 100)) || (m.y !== undefined && !inRange(m.y, 0, 100))) return null;
    mine.push({ img, cap, fit: (m.fit as Fit | undefined) ?? MINE_LOOK_0.fit, zoom: (m.zoom as number | undefined) ?? MINE_LOOK_0.zoom, x: (m.x as number | undefined) ?? MINE_LOOK_0.x, y: (m.y as number | undefined) ?? MINE_LOOK_0.y });
  }
  if ((raw.cap_mode !== "split" && raw.cap_mode !== "nine") || (raw.cap_icon !== "person" && raw.cap_icon !== "photo") || (raw.tap !== "big" && raw.tap !== "post")) return null;
  const tx = checkTx(raw.tx, GALLERY_TX_KEYS);
  if (!tx) return null;
  return { src: raw.src, board: (raw.board as string | null) ?? null, tag, ord: raw.ord, num: raw.num as number, mine, cap_mode: raw.cap_mode, cap_icon: raw.cap_icon, tap: raw.tap, tx };
}

export const galleryText = (c: GalleryCfg, k: GalleryTxKey) => (c.tx[k]?.trim() ? c.tx[k]! : GALLERY_TX_0[k]);

/* ── D-day ───────────────────────────────────────────── */

const D_ZOOM = DECO_RANGE.dday.zoomPct;
export type DdayPhoto = { on: boolean; img: ImageRef | null; fit: Fit; zoom: number; x: number; y: number; rule: boolean };
export const DDAY_PHOTO_0: DdayPhoto = { on: false, img: null, fit: "contain", zoom: 100, x: 50, y: 50, rule: true };
export const DDAY_TX_KEYS = ["pre", "add", "since"] as const;
export type DdayTxKey = (typeof DDAY_TX_KEYS)[number];
export const DDAY_TX_0: Record<DdayTxKey, string> = { pre: "D+", add: "디데이 추가", since: "SINCE" };
export const DDAY_FMTS = ["dplus", "nth"] as const;
export const DDAY_ANNS = ["both", "hund", "year"] as const;

export type DdayCfg = {
  /** 보일 디데이와 차례 — 칸이 없으면(null) 모든 디데이를 디데이 차례대로 */
  show: string[] | null;
  photo: Record<string, DdayPhoto>;
  from1: boolean;
  fmt: (typeof DDAY_FMTS)[number];
  ann: (typeof DDAY_ANNS)[number];
  /** 한 장씩 모양에서 저절로 넘기기(한 장에 머무는 초 · 0 = 끔 · 2026-12-16) */
  auto: number;
  tx: Partial<Record<DdayTxKey, string>>;
};
export const DDAY_AUTO = DECO_RANGE.dday.autoSec;
export const DDAY_0: DdayCfg = { show: null, photo: {}, from1: true, fmt: "dplus", ann: "both", auto: 0, tx: {} };

function readPhoto(raw: unknown): DdayPhoto | null {
  if (!isObj(raw)) return null;
  return {
    on: raw.on === true,
    img: toImageRef(raw.img),
    fit: oneOf(raw.fit, FITS) ? raw.fit : "contain",
    zoom: clampNum(raw.zoom, D_ZOOM.min, D_ZOOM.max, 100),
    x: clampNum(raw.x, 0, 100, 50),
    y: clampNum(raw.y, 0, 100, 50),
    rule: raw.rule !== false,
  };
}

export function readDday(raw: unknown): DdayCfg {
  const o = isObj(raw) ? raw : {};
  const show = Array.isArray(o.show) ? [...new Set(o.show.filter((x): x is string => typeof x === "string" && ID.test(x)))].slice(0, L.ddays) : null;
  const photo: Record<string, DdayPhoto> = {};
  if (isObj(o.photo)) {
    for (const [k, v] of Object.entries(o.photo).slice(0, L.ddays * 2)) {
      const p = ID.test(k) ? readPhoto(v) : null;
      if (p) photo[k] = p;
    }
  }
  return {
    show,
    photo,
    from1: o.from1 !== false,
    fmt: oneOf(o.fmt, DDAY_FMTS) ? o.fmt : "dplus",
    ann: oneOf(o.ann, DDAY_ANNS) ? o.ann : "both",
    auto: (DDAY_AUTO as readonly unknown[]).includes(o.auto) ? (o.auto as number) : 0,
    tx: readTx(o.tx, DDAY_TX_KEYS),
  };
}

export function checkDday(raw: unknown): DdayCfg | null {
  if (!isObj(raw) || !onlyKeys(raw, ["show", "photo", "from1", "fmt", "ann", "auto", "tx"])) return null;
  let show: string[] | null = null;
  if (raw.show !== null) {
    if (!Array.isArray(raw.show) || raw.show.length > L.ddays || !raw.show.every((x) => typeof x === "string" && ID.test(x))) return null;
    if (new Set(raw.show).size !== raw.show.length) return null;
    show = raw.show as string[];
  }
  if (!isObj(raw.photo) || Object.keys(raw.photo).length > L.ddays * 2) return null;
  const photo: Record<string, DdayPhoto> = {};
  for (const [k, v] of Object.entries(raw.photo)) {
    if (!ID.test(k) || !isObj(v) || !onlyKeys(v, ["on", "img", "fit", "zoom", "x", "y", "rule"])) return null;
    const img = v.img === null ? null : toImageRef(v.img);
    if (v.img !== null && !img) return null;
    if (typeof v.on !== "boolean" || typeof v.rule !== "boolean" || !oneOf(v.fit, FITS)) return null;
    if (!inRange(v.zoom, D_ZOOM.min, D_ZOOM.max) || !inRange(v.x, 0, 100) || !inRange(v.y, 0, 100)) return null;
    photo[k] = { on: v.on, img, fit: v.fit, zoom: v.zoom as number, x: v.x as number, y: v.y as number, rule: v.rule };
  }
  if (typeof raw.from1 !== "boolean" || !oneOf(raw.fmt, DDAY_FMTS) || !oneOf(raw.ann, DDAY_ANNS)) return null;
  // 이 칸이 생기기 전에 만든 설정(옛 화면 · 옛 테마 팩)도 받아요
  if (raw.auto !== undefined && !(DDAY_AUTO as readonly unknown[]).includes(raw.auto)) return null;
  const tx = checkTx(raw.tx, DDAY_TX_KEYS);
  if (!tx) return null;
  return { show, photo, from1: raw.from1, fmt: raw.fmt, ann: raw.ann, auto: (raw.auto as number | undefined) ?? 0, tx };
}

export const ddayText = (c: DdayCfg, k: DdayTxKey) => (c.tx[k]?.trim() ? c.tx[k]! : DDAY_TX_0[k]);

/* ── 종류마다 ────────────────────────────────────────── */

/** 이 위젯의 cfg가 가리키는 그림 모두(문이 붙이기 규칙을 봐요) */
export function cfgImages(kind: string, cfg: unknown): ImageRef[] {
  if (kind === "banner") return readBanner(cfg).slides.map((s) => s.img);
  if (kind === "gallery") return readGallery(cfg).mine.map((m) => m.img);
  if (kind === "dday") return Object.values(readDday(cfg).photo).flatMap((p) => (p.img ? [p.img] : []));
  if (kind === "calendar") return Object.values(readCalendar(cfg).months);
  if (kind === "bgm") {
    const b = readBgm(cfg);
    return b.disc_img ? [b.disc_img] : [];
  }
  if (kind === "theme") return Object.values(readThemePics((cfg as { pics?: unknown } | null)?.pics)).map((p) => p.img);
  if (kind === "quote") {
    const q = readQuote(cfg);
    return q.img ? [q.img] : [];
  }
  return [];
}

/** 저장할 때의 검사(위젯 12종 — F17 ~ F19) */
export function checkCfg(kind: string, raw: unknown): Record<string, unknown> | null {
  if (kind === "banner") return checkBanner(raw);
  if (kind === "gallery") return checkGallery(raw);
  if (kind === "dday") return checkDday(raw);
  if (kind === "calendar") return checkCalendar(raw);
  if (kind === "bgm") return checkBgm(raw);
  if (kind === "todo") return checkTodoW(raw);
  if (kind === "theme") return checkThemeW(raw);
  if (kind === "notice") return checkNotice(raw);
  if (kind === "links") return checkLinks(raw);
  if (kind === "quote") return checkQuote(raw);
  if (kind === "stickers") return checkStickers(raw);
  if (kind === "popup") return checkPopup(raw);
  return null;
}
