/**
 * 페어의 "내용" 묶음(D5 7-5 · 15장 E · D3 5-3 · 시안 5-1 · 5-15 · 06 문서).
 *
 * 페어 하나 = 글 한 줄. 글 제목 = 페어 이름 · 태그 · 공개 범위는 글 공통 칸이에요.
 * - **같이 쓰는 칸**(여섯 페어틀이 모두 읽음): 영문 부제 · 한 줄 소개 · 시작한 날 · 번호 · 메인 페어 그림 · 캐릭터 목록(PAIR_CHARS) ·
 *   관계 묶음 이름 · 관계 줄 · 메모 · SD · 추가 그림.
 * - **목록 카드의 칸**(card): 카드 색 · 포인트 색 · 이름 글꼴 · 이름 칸(글자 / 사진) · CD 사진 · 커버 사진 · 영수증 줄 · 날짜 · VOL · 작은 글.
 *   확정(2026-12-02): 시안 5-15에서 고치는 카드 글자(커뮤 이름 · 가게 이름 · TOTAL · THANK YOU · 티켓 칸 · 띠지 번호)도 저장해요(texts · tk).
 *   비워 두면 5-1처럼 저절로 채운 값이 보여요(autoCard).
 * - **틀에만 있는 칸**(by_frame)은 pairFrames.ts(F12)가 다듬어요(틀을 바꿔도 지우지 않음 — 00 문서 13장 8번).
 * - 틀마다 따로 저장하는 글꼴(fonts) · 숨은 칸(hidden) · 화면 효과(fx — D4 3-12).
 *
 * 캐릭터를 빼면 그 캐릭터의 칸도 같이 지워져요(D5 7-5 · 시안의 "다시 넣으면 돌아옴"은 흉내).
 * 문(서버)과 화면이 같은 검사를 써요 — 올리기 · 고치기(strict)는 틀린 칸을 거절하고, 읽기는 처음 값으로 고쳐 읽어요.
 */

import { LIST_THEMES, PAIR_FRAMES } from "@/lib/config/keys";
import { PAIR_CHARS, PAIR_HEIGHT, PAIR_HEIGHT_BAR, PAIR_LIMITS, TITLE_MAX } from "@/lib/config/limits";
import { DEFAULT_FX, normalizeFx, type PostFx } from "@/lib/fx";
import { badFontPick, toFontPick, type FontPick } from "@/lib/media/fonts";
import { toCrop, toImageRef, type Crop, type ImageRef } from "@/lib/media/refs";
import { VIDEO_MIMES } from "@/lib/media/sniff";
import { isHex } from "@/lib/richtext/blocks";
import { byFrameProblem, byFrameRefs, normalizeByFrame, type ByFrame } from "./pairFrames";
import { frames2Videos } from "./pairFrames2";
import { dayKey, listDate } from "@/lib/text/date";

export type PairFrame = (typeof PAIR_FRAMES)[number];
export type PairListTheme = (typeof LIST_THEMES.pair)[number];
export const CHAR_KEYS = ["A", "B", "C", "D", "E", "F"] as const;
export type CharKey = (typeof CHAR_KEYS)[number];

/** 캐릭터마다의 처음 값(시안 5-15 CDEF — 키 · 대표색 · 머리 색 · 눈 색) */
export const CHAR_DEF: Record<CharKey, { h: number; point: string; hair: string; eye: string }> = {
  A: { h: 181, point: "#6b8fd6", hair: "#2b2b2b", eye: "#6b8fd6" },
  B: { h: 166, point: "#e07a8f", hair: "#e8d9b5", eye: "#7a4b2a" },
  C: { h: 174, point: "#6fbf8a", hair: "#5a3b2a", eye: "#3f7d4f" },
  D: { h: 158, point: "#e0b04a", hair: "#1f1f1f", eye: "#a9742a" },
  E: { h: 170, point: "#a98be0", hair: "#c9c9d6", eye: "#6a4fb0" },
  F: { h: 163, point: "#e08a5a", hair: "#7a3b2a", eye: "#b0502a" },
};

/** 한 칸 그림 + 맞춤 */
export type PairPic = { img: ImageRef; crop: Crop };
/** 칸마다 맞춤이 여럿인 그림(메인 그림 PC / 폰 · 카드 그림은 목록 모양마다 비율이 달라요) */
export type PairImg = { img: ImageRef; crops: Record<string, Crop> };

export type PairChar = {
  key: CharKey;
  name: string;
  sex: string;
  /** 키(cm · 글자 — 막대는 숫자만 읽어요) */
  h: string;
  feats: string[];
  hair: string;
  eye: string;
  /** 포인트 색(띠 · 키 막대 색) */
  point: string;
  /** 대사 한 줄 */
  line: string;
  /** 그릴 때 참고 */
  note: string;
  bust: PairPic | null;
  full: PairPic | null;
  head: PairPic | null;
};

export type PairRel = { a: CharKey; b: CharKey; call: string; t: string };
export type PairExtra = { img: ImageRef; crops: Record<string, Crop>; label: string };
export type KV = { k: string; v: string };

/** 카드의 글자 칸(확정 2026-12-02 — 비면 저절로) */
export const CARD_TEXT_KEYS = ["comm", "shop", "total_k", "total_v", "thanks", "tk_no", "tk_who", "tk_sub", "obi_no"] as const;
export type CardTextKey = (typeof CARD_TEXT_KEYS)[number];

export type PairCard = {
  color: string;
  accent: string;
  name_font: FontPick | null;
  name_mode: "text" | "photo";
  name_img: PairImg | null;
  cd_img: PairImg | null;
  /** 목록 모양마다의 큰 그림(영수증 SD 토큰 · CD 커버 · 티켓 포스터 · 띠지 투명 배경 그림 · 미니멀 페어 그림) — 비율마다 맞춤 */
  cover_img: PairImg | null;
  /** 영수증 줄(비면 저절로 — 캐릭터 이름 · 관계 · 태그) */
  lines: KV[];
  /** CD의 날짜(비면 시작한 날) */
  date: string;
  /** 띠지 VOL(비면 "VOL. 번호") */
  vol: string;
  /** 띠지의 작은 글(비면 캐릭터 · 시작한 날 · 태그) */
  small: string;
  texts: Partial<Record<CardTextKey, string>>;
  /** 티켓 아래 세 칸(칸 이름 · 값 — 비면 NO · SEAT · TAG) */
  tk: KV[];
};

export type PairFonts = Partial<Record<PairFrame, { name: FontPick | null; body: FontPick | null }>>;

export type PairData = {
  v: 1;
  frame: PairFrame;
  sub: string;
  intro: string;
  /** 시작한 날 — 쓴 사람이 적는 글자(예 2025.03.14). 날수(D+)를 이 날에서 세요 */
  since: string;
  /** 번호(예 01) */
  no: string;
  main: PairImg | null;
  chars: PairChar[];
  rel_title: string;
  rels: PairRel[];
  memo: string;
  extras: PairExtra[];
  card: PairCard;
  /** 틀에만 있는 칸(F12 — pairFrames.ts) */
  by_frame: ByFrame;
  fonts: PairFonts;
  hidden: Record<string, boolean>;
  fx: PostFx;
};

/** 칸 비율(시안 5-15) */
export const PAIR_RATIO = { bust: 1, full: 3 / 5, head: 3 / 4, mainPc: 16 / 9, mainMob: 9 / 16 } as const;
/** 목록 모양마다 카드 큰 그림의 비율 · 이름(시안 5-15 LR) */
export const COVER_SLOT: Record<PairListTheme, { key: string; ratio: number; label: string }> = {
  receipt: { key: "r11", ratio: 1, label: "SD 토큰 1:1" },
  cd: { key: "r11", ratio: 1, label: "커버 1:1" },
  ticket: { key: "r45", ratio: 4 / 5, label: "포스터 4:5" },
  obi: { key: "r34", ratio: 3 / 4, label: "투명 배경 그림 3:4" },
  minimal: { key: "r45", ratio: 4 / 5, label: "페어 그림 4:5" },
};

export function pairListTheme(raw: string | null | undefined): PairListTheme {
  return (LIST_THEMES.pair as readonly string[]).includes(raw ?? "") ? (raw as PairListTheme) : "receipt";
}

export function charDefaults(key: CharKey): PairChar {
  const d = CHAR_DEF[key];
  return { key, name: "", sex: "", h: String(d.h), feats: [], hair: d.hair, eye: d.eye, point: d.point, line: "", note: "", bust: null, full: null, head: null };
}

export function cardDefaults(color = "#e07a8f"): PairCard {
  return { color, accent: "#111111", name_font: null, name_mode: "text", name_img: null, cd_img: null, cover_img: null, lines: [], date: "", vol: "", small: "", texts: {}, tk: [] };
}

export function pairDefaults(frame: PairFrame = "full"): PairData {
  return {
    v: 1,
    frame,
    sub: "",
    intro: "",
    since: "",
    no: "",
    main: null,
    chars: [charDefaults("A"), charDefaults("B")],
    rel_title: "",
    rels: [
      { a: "A", b: "B", call: "", t: "" },
      { a: "B", b: "A", call: "", t: "" },
    ],
    memo: "",
    extras: [],
    card: cardDefaults(),
    by_frame: {},
    fonts: {},
    hidden: {},
    fx: DEFAULT_FX,
  };
}

/* ── 읽기(옛 모양 · 모르는 값은 처음 값으로) ─────────────── */

const obj = (x: unknown): Record<string, unknown> => (x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : {});
const str = (x: unknown, max: number = PAIR_LIMITS.field) => (typeof x === "string" ? x.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").slice(0, max) : "");
const hex = (x: unknown, d: string) => (isHex(x) ? (x as string).toLowerCase() : d);
const isKey = (x: unknown): x is CharKey => (CHAR_KEYS as readonly unknown[]).includes(x);
const isFrame = (x: unknown): x is PairFrame => (PAIR_FRAMES as readonly unknown[]).includes(x);

function pic(x: unknown): PairPic | null {
  const o = obj(x);
  const img = toImageRef(o.img);
  return img ? { img, crop: toCrop(o.crop) } : null;
}
function img(x: unknown): PairImg | null {
  const o = obj(x);
  const ref = toImageRef(o.img);
  if (!ref) return null;
  const crops: Record<string, Crop> = {};
  for (const [k, c] of Object.entries(obj(o.crops)).slice(0, 8)) if (/^[a-z0-9]{1,8}$/.test(k)) crops[k] = toCrop(c);
  return { img: ref, crops };
}
const kvs = (x: unknown, n: number): KV[] => (Array.isArray(x) ? x : []).slice(0, n).map((r) => ({ k: str(obj(r).k), v: str(obj(r).v) }));

function readChar(x: unknown, key: CharKey): PairChar {
  const o = obj(x);
  const d = charDefaults(key);
  return {
    key,
    name: str(o.name),
    sex: str(o.sex),
    h: typeof o.h === "number" ? String(o.h) : typeof o.h === "string" ? str(o.h, PAIR_LIMITS.short) : d.h,
    feats: (Array.isArray(o.feats) ? o.feats : []).slice(0, PAIR_LIMITS.feats).map((f) => str(f)),
    hair: hex(o.hair, d.hair),
    eye: hex(o.eye, d.eye),
    point: hex(o.point, d.point),
    line: str(o.line),
    note: str(o.note),
    bust: pic(o.bust),
    full: pic(o.full),
    head: pic(o.head),
  };
}

function readCard(x: unknown): PairCard {
  const o = obj(x);
  const base = cardDefaults();
  const t = obj(o.texts);
  const texts: Partial<Record<CardTextKey, string>> = {};
  for (const k of CARD_TEXT_KEYS) if (typeof t[k] === "string") texts[k] = str(t[k]);
  return {
    color: hex(o.color, base.color),
    accent: hex(o.accent, base.accent),
    name_font: toFontPick(o.name_font),
    name_mode: o.name_mode === "photo" ? "photo" : "text",
    name_img: img(o.name_img),
    cd_img: img(o.cd_img),
    cover_img: img(o.cover_img),
    lines: kvs(o.lines, PAIR_LIMITS.lines),
    date: str(o.date),
    vol: str(o.vol),
    small: str(o.small, PAIR_LIMITS.memo),
    texts,
    tk: kvs(o.tk, 3),
  };
}

function readFonts(x: unknown): PairFonts {
  const o = obj(x);
  const out: PairFonts = {};
  for (const f of PAIR_FRAMES) {
    const v = obj(o[f]);
    const name = toFontPick(v.name);
    const body = toFontPick(v.body);
    if (name || body) out[f] = { name, body };
  }
  return out;
}

/** 글의 data → 페어 묶음(F1 ~ F10의 옛 가짜 글 { memo } 은 메모 칸으로 읽어요) */
export function readPair(data: unknown): PairData {
  const o = obj(data);
  const base = pairDefaults(isFrame(o.frame) ? o.frame : "full");
  const seen = new Set<CharKey>();
  const chars: PairChar[] = [];
  for (const c of Array.isArray(o.chars) ? o.chars : []) {
    const key = obj(c).key;
    if (!isKey(key) || seen.has(key) || chars.length >= PAIR_CHARS.max) continue;
    seen.add(key);
    chars.push(readChar(c, key));
  }
  // 캐릭터는 늘 두 명 이상(PAIR_CHARS.min) — 모자라면 빈 자리를 채워요
  for (const k of CHAR_KEYS) {
    if (chars.length >= PAIR_CHARS.min) break;
    if (!seen.has(k)) {
      seen.add(k);
      chars.push(charDefaults(k));
    }
  }
  const keys = new Set(chars.map((c) => c.key));
  const rels = Array.isArray(o.rels)
    ? o.rels
        .slice(0, PAIR_LIMITS.rels)
        .map((r) => obj(r))
        .filter((r) => isKey(r.a) && isKey(r.b) && keys.has(r.a) && keys.has(r.b))
        .map((r) => ({ a: r.a as CharKey, b: r.b as CharKey, call: str(r.call), t: str(r.t) }))
    : base.rels;
  const hidden: Record<string, boolean> = {};
  for (const [k, v] of Object.entries(obj(o.hidden)).slice(0, 64)) if (/^[a-z0-9_]{1,32}$/.test(k) && typeof v === "boolean") hidden[k] = v;
  return {
    v: 1,
    frame: base.frame,
    sub: str(o.sub),
    intro: str(o.intro),
    since: str(o.since, PAIR_LIMITS.since),
    no: str(o.no, PAIR_LIMITS.short),
    main: img(o.main),
    chars,
    rel_title: str(o.rel_title),
    rels,
    memo: str(o.memo, PAIR_LIMITS.memo),
    extras: (Array.isArray(o.extras) ? o.extras : []).slice(0, PAIR_LIMITS.extras).flatMap((x) => {
      const i = img(x);
      return i ? [{ ...i, label: str(obj(x).label) }] : [];
    }),
    card: readCard(o.card),
    by_frame: normalizeByFrame(o.by_frame, chars.map((c) => c.key)),
    fonts: readFonts(o.fonts),
    hidden,
    fx: normalizeFx(o.fx),
  };
}

/* ── 문의 검사 ──────────────────────────────────────────── */

export type Checked<T> = { ok: true; value: T } | { ok: false; field: string };

/** 글자 · 줄이 끝을 넘었나 · 모양이 틀렸나(읽기는 잘라 담지만 올리기 · 고치기는 거절 — 쓴 글이 몰래 잘리지 않게) */
function strictProblem(raw: Record<string, unknown>): string | null {
  const long = (x: unknown, n: number = PAIR_LIMITS.field) => typeof x === "string" && x.length > n;
  if (["sub", "intro", "rel_title"].some((k) => long(raw[k])) || long(raw.since, PAIR_LIMITS.since) || long(raw.no, PAIR_LIMITS.short) || long(raw.memo, PAIR_LIMITS.memo)) return "pair";
  if (raw.frame !== undefined && !isFrame(raw.frame)) return "frame";
  const chars = raw.chars;
  if (chars !== undefined) {
    if (!Array.isArray(chars) || chars.length < PAIR_CHARS.min || chars.length > PAIR_CHARS.max) return "chars";
    const keys = new Set<unknown>();
    for (const c of chars) {
      const o = obj(c);
      if (!isKey(o.key) || keys.has(o.key)) return "chars";
      keys.add(o.key);
      if (["name", "sex", "line", "note"].some((k) => long(o[k])) || long(o.h, PAIR_LIMITS.short)) return "chars";
      if (Array.isArray(o.feats) && (o.feats.length > PAIR_LIMITS.feats || o.feats.some((f) => long(f)))) return "chars";
      for (const k of ["hair", "eye", "point"]) if (o[k] !== undefined && !isHex(o[k])) return "color";
    }
  }
  if (Array.isArray(raw.rels) && (raw.rels.length > PAIR_LIMITS.rels || raw.rels.some((r) => long(obj(r).call) || long(obj(r).t)))) return "rels";
  if (Array.isArray(raw.extras) && (raw.extras.length > PAIR_LIMITS.extras || raw.extras.some((x) => long(obj(x).label)))) return "extras";
  const card = obj(raw.card);
  if (card.color !== undefined && !isHex(card.color)) return "color";
  if (card.accent !== undefined && !isHex(card.accent)) return "color";
  if (badFontPick(card.name_font)) return "font";
  if (["date", "vol"].some((k) => long(card[k])) || long(card.small, PAIR_LIMITS.memo)) return "card";
  if (Array.isArray(card.lines) && (card.lines.length > PAIR_LIMITS.lines || card.lines.some((r) => long(obj(r).k) || long(obj(r).v)))) return "card";
  if (Array.isArray(card.tk) && (card.tk.length > 3 || card.tk.some((r) => long(obj(r).k) || long(obj(r).v)))) return "card";
  if (Object.values(obj(card.texts)).some((v) => long(v))) return "card";
  for (const v of Object.values(obj(raw.fonts))) if (badFontPick(obj(v).name) || badFontPick(obj(v).body)) return "font";
  return byFrameProblem(raw.by_frame);
}

/** 페어 묶음 검사(문이 씀) — strict = 올리기 · 고치기 */
export function checkPair(raw: unknown, strict: boolean): Checked<PairData> {
  if (raw === undefined || raw === null) return { ok: true, value: pairDefaults() };
  if (typeof raw !== "object" || Array.isArray(raw)) return strict ? { ok: false, field: "pair" } : { ok: true, value: pairDefaults() };
  if (strict) {
    const bad = strictProblem(raw as Record<string, unknown>);
    if (bad) return { ok: false, field: bad };
  }
  return { ok: true, value: readPair(raw) };
}

/** 이 페어에 넣은 그림 · 올린 글꼴 · 영상 전부(붙일 수 있는지 문이 봐요 — X1-15 · 종류는 문의 checkKinds가 따로) */
export function pairRefs(p: PairData): ImageRef[] {
  const out: ImageRef[] = [];
  if (p.main) out.push(p.main.img);
  for (const c of p.chars) for (const x of [c.bust, c.full, c.head]) if (x) out.push(x.img);
  for (const x of p.extras) out.push(x.img);
  for (const x of [p.card.name_img, p.card.cd_img, p.card.cover_img]) if (x) out.push(x.img);
  out.push(...byFrameRefs(p.by_frame));
  out.push(...frames2Videos(p.by_frame));
  for (const f of fontsIn(p)) if ("file" in f) out.push({ file: f.file });
  return out;
}

/** 글꼴 칸이 받는 파일의 이름표(올린 글꼴 — F11) */
export const PAIR_FONT_TYPES: readonly string[] = ["font/woff2", "font/ttf"];

/**
 * 칸마다 받는 파일 종류(가짜 문 · 서버 문이 같이 써요 — 백엔드 B8 · 규칙 한 벌):
 * 그림 칸에는 그림만(글꼴 · 영상 파일이면 "image") · 영상 칸에는 영상 파일만("video" — 앨범 글을 가리킬 수도 없음) ·
 * 글꼴 칸에는 글꼴 파일만("font"). typeOf = 파일 번호 → 이름표(없는 파일이면 undefined).
 * 누구의 파일인가(X1-15)는 문이 따로 봐요. 틀린 칸이 없으면 null.
 */
export function pairKindProblem(pair: PairData, typeOf: (id: string) => string | undefined): "image" | "video" | "font" | null {
  const fontIds = new Set(fontsIn(pair).flatMap((f) => ("file" in f ? [f.file] : [])));
  const videos = pairVideos(pair);
  const videoIds = new Set(videos.flatMap((r) => ("file" in r ? [r.file] : [])));
  if (videos.some((r) => !("file" in r))) return "video";
  const video: readonly string[] = VIDEO_MIMES;
  for (const r of pairRefs(pair)) {
    if (!("file" in r) || fontIds.has(r.file) || videoIds.has(r.file)) continue;
    const t = typeOf(r.file);
    if (t !== undefined && (PAIR_FONT_TYPES.includes(t) || video.includes(t))) return "image";
  }
  for (const id of videoIds) {
    const t = typeOf(id);
    if (t === undefined || !video.includes(t)) return "video";
  }
  for (const id of fontIds) {
    const t = typeOf(id);
    if (t === undefined || !PAIR_FONT_TYPES.includes(t)) return "font";
  }
  return null;
}

/** 이 페어의 영상 파일(메신저 사진 · 동영상 칸) */
export const pairVideos = (p: PairData): ImageRef[] => frames2Videos(p.by_frame);

/** 이 페어가 쓰는 글꼴 전부(이름 글꼴 · 틀마다의 글꼴) */
export function fontsIn(p: PairData): FontPick[] {
  const out: FontPick[] = [];
  const push = (f: FontPick | null | undefined) => {
    if (f && !out.some((x) => JSON.stringify(x) === JSON.stringify(f))) out.push(f);
  };
  push(p.card.name_font);
  for (const v of Object.values(p.fonts)) {
    push(v?.name);
    push(v?.body);
  }
  return out;
}

/** 찾기용 글 — 페어 · 캐릭터 · 커뮤(시안 5-1 "페어, 캐릭터, 커뮤로 검색") + 부제 · 한 줄 소개 */
/**
 * 페어 찾기용 글 — 만들 때 · 고칠 때 · 처음 자료가 **이 함수 하나**를 써요(F23 나-08).
 * 페어 이름 · 캐릭터 · 커뮤(D4 3-10) + 부제 · 소개 · 태그(다른 게시판처럼 태그로도 찾아요).
 */
export function pairSearchText(title: string, p: PairData, tags: readonly string[]): string {
  return [title, ...p.chars.map((c) => c.name), p.card.texts.comm ?? "", p.sub, p.intro, ...tags].join(" ").replace(/\s+/g, " ").trim();
}

/** 페어 이름 검사(= 글 제목 · 꼭 써야 함) */
export function checkPairName(raw: unknown): Checked<string> {
  if (typeof raw !== "string" || !raw.trim()) return { ok: false, field: "title" };
  const t = raw.replace(/\s+/g, " ").trim();
  return t.length > TITLE_MAX ? { ok: false, field: "title" } : { ok: true, value: t };
}

export function checkFrame(raw: unknown): Checked<PairFrame> {
  return isFrame(raw) ? { ok: true, value: raw } : { ok: false, field: "frame" };
}

/* ── 보이는 값(목록 · 바로 편집이 같이 씀) ──────────────── */

/** 시작한 날 글자(2025.03.14 · 2025-03-14 · 2025/3/14) → 날짜 열쇠 */
function sinceKey(since: string): string | null {
  const m = since.trim().match(/^(\d{4})[.\-/ ]\s*(\d{1,2})[.\-/ ]\s*(\d{1,2})\.?$/);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** 함께한 날수(D+ · 시작한 날부터 오늘까지 — 홈 시간대) · 시작한 날이 없으면 올린 날부터 */
export function pairDays(p: PairData, createdAt: string, now: Date = new Date()): number {
  const start = sinceKey(p.since) ?? dayKey(createdAt);
  const today = dayKey(now.toISOString());
  if (!start || !today) return 0;
  const ms = Date.parse(`${today}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`);
  return Number.isFinite(ms) ? Math.max(0, Math.round(ms / 86_400_000)) : 0;
}

/** 시작한 날(비면 올린 날) */
export const sinceText = (p: PairData, createdAt: string) => p.since.trim() || listDate(createdAt);

/** 시작한 날을 "2025년 3월 14일"로(메신저 대화형의 날짜 줄 — 날짜로 못 읽는 글이면 쓴 그대로) */
export function sinceLong(p: PairData, createdAt: string): string {
  const raw = p.since.trim();
  const key = sinceKey(raw) ?? (raw ? null : dayKey(createdAt));
  if (!key) return raw;
  const [y, m, d] = key.split("-").map(Number);
  return `${y}년 ${m}월 ${d}일`;
}

/** 캐릭터 이름(비면 "캐릭터 A") */
export const charName = (c: PairChar) => c.name.trim() || `캐릭터 ${c.key}`;

/** 키 글자 → 숫자(막대) */
export function heightNum(h: string): number {
  const n = parseFloat(String(h).replace(/[^0-9.]/g, ""));
  return Number.isFinite(n) ? Math.max(PAIR_HEIGHT.min, Math.min(PAIR_HEIGHT.max, n)) : 0;
}

/** 키 막대의 눈금 — 바닥(floor)부터 꼭대기(top)까지를 `PAIR_HEIGHT_BAR.px`에 담아요. 키가 없는(0) 캐릭터는 막대 0 */
export type HeightScale = { floor: number; top: number; pxPerCm: number; bars: number[]; ticks: number[] };

export function heightScale(heights: number[]): HeightScale {
  const { px, below, tick } = PAIR_HEIGHT_BAR;
  const real = heights.filter((h) => h > 0);
  if (real.length === 0) return { floor: 0, top: 0, pxPerCm: 0, bars: heights.map(() => 0), ticks: [] };
  const lo = Math.min(...real);
  const hi = Math.max(...real);
  const floor = Math.max(0, Math.floor((lo - below) / tick) * tick);
  const top = Math.max(floor + tick, Math.ceil(hi / tick) * tick);
  const pxPerCm = px / (top - floor);
  const bars = heights.map((h) => (h > 0 ? Math.max(2, Math.round((h - floor) * pxPerCm)) : 0));
  const ticks: number[] = [];
  for (let t = floor; t <= top; t += tick) ticks.push(t);
  return { floor, top, pxPerCm, bars, ticks };
}

/** 글자색 — 바탕이 밝으면 검정 · 어두우면 흰색(시안 lum > 0.35) */
export function inkOn(color: string): string {
  const n = isHex(color) ? color.slice(1) : "111111";
  const L = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const lum = 0.2126 * L(parseInt(n.slice(0, 2), 16)) + 0.7152 * L(parseInt(n.slice(2, 4), 16)) + 0.0722 * L(parseInt(n.slice(4, 6), 16));
  return lum > 0.35 ? "#111111" : "#f4f4f4";
}

export type CardCtx = { title: string; tags: string[]; createdAt: string; homeName: string; count: number | null };

/** 목록 카드의 저절로 채운 값(확정 — 비면 이 값) */
export function autoCard(p: PairData, ctx: CardCtx) {
  const no = p.no.trim() || "00";
  const tag = ctx.tags[0] ?? "";
  const since = sinceText(p, ctx.createdAt);
  const days = pairDays(p, ctx.createdAt);
  const names = p.chars.map(charName);
  const comm = p.card.texts.comm?.trim() ?? "";
  const countPad = ctx.count === null ? null : String(ctx.count).padStart(2, "0");
  const t: Record<CardTextKey, string> = {
    comm,
    shop: `${ctx.homeName.trim().toUpperCase()} PAIR`.trim(),
    total_k: "TOTAL",
    total_v: `${days}일`,
    thanks: "THANK YOU",
    tk_no: `PAIR NO.${no}`,
    tk_who: names.join(" · "),
    tk_sub: [comm, tag ? `#${tag}` : ""].filter(Boolean).join(" / "),
    obi_no: countPad ? `${no}/${countPad}` : no,
  };
  const lines: KV[] = [...names.map((n) => ({ k: n, v: "1" })), ...(p.rel_title.trim() ? [{ k: p.rel_title.trim(), v: p.rels[0]?.call.trim() || "-" }] : []), ...(tag ? [{ k: `#${tag}`, v: since.slice(2) }] : [])];
  const tk: KV[] = [
    { k: "NO :", v: no },
    { k: "SEAT :", v: p.chars.map((c) => c.key).join("-") },
    { k: "TAG :", v: tag || "-" },
  ];
  return {
    no,
    tag,
    since,
    days,
    year: since.slice(0, 4),
    names,
    texts: t,
    lines,
    tk,
    date: since,
    vol: `VOL. ${no}`,
    small: [names[0] ?? "", `× ${names.slice(1).join(" · ")}`, `SINCE ${since}`, tag ? `#${tag}` : ""].filter(Boolean).join("\n"),
  };
}

/** 카드에 실제로 보일 값(쓴 값 → 비면 저절로) */
export function cardModel(p: PairData, ctx: CardCtx) {
  const a = autoCard(p, ctx);
  const pick = (k: CardTextKey) => (p.card.texts[k]?.trim() ? p.card.texts[k]!.trim() : a.texts[k]);
  const texts = Object.fromEntries(CARD_TEXT_KEYS.map((k) => [k, pick(k)])) as Record<CardTextKey, string>;
  const lines = p.card.lines.filter((l) => l.k.trim() || l.v.trim());
  const tk = [0, 1, 2].map((i) => ({ k: p.card.tk[i]?.k.trim() || a.tk[i]!.k, v: p.card.tk[i]?.v.trim() || a.tk[i]!.v }));
  const more = p.chars.length - 2;
  return {
    ...a,
    title: ctx.title,
    texts,
    lines: lines.length ? lines : a.lines,
    tk,
    date: p.card.date.trim() || a.date,
    vol: p.card.vol.trim() || a.vol,
    small: p.card.small.trim() || a.small,
    a: a.names[0] ?? "",
    b: (a.names[1] ?? "") + (more > 0 ? ` 외 ${more}명` : ""),
    color: p.card.color,
    ink: inkOn(p.card.color),
    code: `0${a.no}00 ${String(a.days).padStart(4, "0")}`,
  };
}
export type CardModel = ReturnType<typeof cardModel>;

/** 이 틀의 글꼴(이름 · 본문) */
export function frameFonts(p: PairData, frame: PairFrame = p.frame): { name: FontPick | null; body: FontPick | null } {
  return p.fonts[frame] ?? { name: null, body: null };
}

