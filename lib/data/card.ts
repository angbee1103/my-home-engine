/**
 * 프로필의 "내용" 묶음(D5 7-6 · D3 5-3 · 시안 6-3 ~ 6-6).
 *
 * 카드 하나 = 글 한 줄. 글 제목 = 캐릭터 이름 · 태그 · 공개 범위는 글 공통 칸이에요.
 * 로그로 담은 포스팅 글 · 다른 버전은 이 묶음이 아니라 "연결" 표(post_links — card_log · version)에 있어요.
 *
 * - 문(서버)과 화면이 같은 검사를 써요. 올리기 · 고치기(strict)는 틀린 칸을 거절하고,
 *   쓰던 글(느슨하게)은 처음 값으로 바꿔 담아요(쓰는 중이라 막지 않음 — 포스팅과 같은 생각).
 * - 색은 #rrggbb만 · 브금은 유튜브 주소만(URL_RULE) · 글꼴은 기본 글꼴 넷만(구글 폰트 · 올린 글꼴은 F20) ·
 *   소개 글은 정해진 서식만(normalizeBlocks — 글자 사이 포함 · D5 7-1).
 */

import { BASE_FONTS, type BaseFont } from "@/lib/config/keys";
import { CARD_BACK_0, CARD_LIMITS, DECO_RANGE, STAT_MAX, TITLE_MAX } from "@/lib/config/limits";
import { normalizeFx, type PostFx, DEFAULT_FX } from "@/lib/fx";
import { bgmSource } from "@/lib/media/youtube";
import { toCrop, toImageRef, type Crop, type ImageRef } from "@/lib/media/refs";
import { imageRefs, isHex, normalizeBlocks, plainText, EMPTY_BLOCKS, type Blocks } from "@/lib/richtext/blocks";

export type CardBackMode = "blur" | "color" | "photo";
export type CardBack = { mode: CardBackMode; blur: number; zoom: number; x: number; y: number; color: string; img: ImageRef | null };
/** 목록 흉상 — from = 이 카드의 전신 그림에서 잘라요(전신을 바꾸면 같이 바뀜) / 아니면 따로 올린 그림(img) */
export type CardBust = { from: boolean; img: ImageRef | null; pc: Crop; mob: Crop };
export type CardRow = { k: string; v: string };
export type StatRow = { k: string; n: number; c: string };
export type StatMax = (typeof STAT_MAX)[number];
export type CardBlock = { t: "text"; body: Blocks } | { t: "table"; rows: CardRow[] } | { t: "stat"; max: StatMax; rows: StatRow[] };
export type CardPic = { img: ImageRef; crop: Crop };
export type CardRel = { name: string; rel: string; line: string; face: CardPic | null };
/** 다른 버전 동그라미 — from = 이 카드의 전신에서 1:1로 잘라요 / 아니면 따로 올린 그림 */
export type CardFace = { from: boolean; img: ImageRef | null; crop: Crop };
export type CardFont = { name: BaseFont | null; body: BaseFont | null };

export type CardData = {
  v: 1;
  /** 소속 · 커뮤 이름 */
  aff: string;
  /** 날짜 — 목록과 게시글에 그대로 보여요(쓴 사람이 적는 글자 · 예 2025.03.14) */
  date: string;
  /** 캐릭터 색 — 스탯 막대 · 강조색이 따라가요(줄마다 덮어쓸 수 있음) */
  color: string;
  /** 한 줄 소개 — 목록 카드의 이름 아래 · 프로필 표 맨 위 */
  line: string;
  /** 전신 그림(원본 비율 그대로 보여요 — 잘리지 않음) */
  full: ImageRef | null;
  back: CardBack;
  bust: CardBust | null;
  tabs: { profile: boolean; log: boolean; rel: boolean };
  /** 두상(3:4) */
  head: CardPic | null;
  basics: CardRow[];
  intro: CardBlock[];
  rels: CardRel[];
  bgm: { title: string; url: string };
  /** 이 카드만의 글꼴(이름 · 제목 / 본문 — null = 테마 글꼴) */
  font: CardFont;
  fx: PostFx;
  /** 이 카드의 버전 이름 · 동그라미 그림(다른 카드의 다른 버전 줄에 이 이름 · 그림으로 보여요) */
  ver: { name: string; face: CardFace | null };
};

/** 칸 비율(시안 6-5 Card-Write) — 두상 3:4 · 관계 얼굴 1:1 · 다른 버전 동그라미 1:1 */
export const CARD_RATIO = { head: 3 / 4, face: 1, ver: 1 } as const;
/** 게시판의 카드 비율(D5 15장 C — card 3x5 · 3x4 · 1x1) → 가로 ÷ 세로 */
export function cardRatioOf(listTheme: string | null | undefined): number {
  return listTheme === "3x4" ? 3 / 4 : listTheme === "1x1" ? 1 : 3 / 5;
}

const crop0 = (): Crop => ({ zoom: 100, x: 50, y: 50 });

export function cardDefaults(color = "#b5523b"): CardData {
  return {
    v: 1,
    aff: "",
    date: "",
    color,
    line: "",
    full: null,
    back: { mode: "blur", ...CARD_BACK_0, img: null },
    bust: null,
    tabs: { profile: true, log: true, rel: true },
    head: null,
    basics: [
      { k: "키", v: "" },
      { k: "나이", v: "" },
      { k: "성별", v: "" },
      { k: "생일", v: "" },
    ],
    intro: [{ t: "text", body: EMPTY_BLOCKS }],
    rels: [],
    bgm: { title: "", url: "" },
    font: { name: null, body: null },
    fx: DEFAULT_FX,
    ver: { name: "", face: null },
  };
}

/* ── 읽기(옛 모양 · 모르는 값은 처음 값으로) ─────────────── */

const obj = (x: unknown): Record<string, unknown> => (x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : {});
const str = (x: unknown, max: number) => (typeof x === "string" ? x.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").slice(0, max) : "");
const num = (x: unknown, lo: number, hi: number, d: number) => (typeof x === "number" && Number.isFinite(x) ? Math.round(Math.min(hi, Math.max(lo, x))) : d);
const hex = (x: unknown, d: string) => (isHex(x) ? (x as string).toLowerCase() : d);
const font = (x: unknown): BaseFont | null => ((BASE_FONTS as readonly unknown[]).includes(x) ? (x as BaseFont) : null);
const pic = (x: unknown): CardPic | null => {
  const o = obj(x);
  const img = toImageRef(o.img);
  return img ? { img, crop: toCrop(o.crop) } : null;
};
const rows = (x: unknown): CardRow[] =>
  (Array.isArray(x) ? x : []).slice(0, CARD_LIMITS.rows).map((r) => ({ k: str(obj(r).k, CARD_LIMITS.field), v: str(obj(r).v, CARD_LIMITS.field) }));
const statMax = (x: unknown): StatMax => ((STAT_MAX as readonly unknown[]).includes(x) ? (x as StatMax) : 100);

function block(x: unknown, color: string): CardBlock | null {
  const o = obj(x);
  if (o.t === "text") return { t: "text", body: normalizeBlocks(o.body, "full") ?? EMPTY_BLOCKS };
  if (o.t === "table") return { t: "table", rows: rows(o.rows) };
  if (o.t === "stat") {
    const max = statMax(o.max);
    const list = (Array.isArray(o.rows) ? o.rows : []).slice(0, CARD_LIMITS.rows).map((r) => {
      const q = obj(r);
      return { k: str(q.k, CARD_LIMITS.field), n: num(q.n, 0, max, 0), c: hex(q.c, color) };
    });
    return { t: "stat", max, rows: list };
  }
  return null;
}

/** 글의 data → 카드 묶음(F1 ~ F9의 옛 가짜 글 { memo } 도 소개 글 하나로 읽어요) */
export function readCard(data: unknown): CardData {
  const o = obj(data);
  const base = cardDefaults();
  const color = hex(o.color, base.color);
  const b = obj(o.back);
  const mode: CardBackMode = b.mode === "color" || b.mode === "photo" ? b.mode : "blur";
  const bust = obj(o.bust);
  const tabs = obj(o.tabs);
  const bgm = obj(o.bgm);
  const f = obj(o.font);
  const ver = obj(o.ver);
  const face = obj(ver.face);
  const intro = Array.isArray(o.intro)
    ? o.intro.slice(0, CARD_LIMITS.blocks).map((x) => block(x, color)).filter((x): x is CardBlock => x !== null)
    : typeof o.memo === "string"
      ? [{ t: "text" as const, body: normalizeBlocks({ v: 1, blocks: [{ t: "p", c: [{ text: o.memo }] }] }, "full") ?? EMPTY_BLOCKS }]
      : base.intro;
  return {
    v: 1,
    aff: str(o.aff, CARD_LIMITS.field),
    date: str(o.date, CARD_LIMITS.field),
    color,
    line: str(o.line, CARD_LIMITS.field),
    full: toImageRef(o.full),
    back: {
      mode,
      blur: num(b.blur, DECO_RANGE.card.backBlur.min, DECO_RANGE.card.backBlur.max, CARD_BACK_0.blur),
      zoom: num(b.zoom, DECO_RANGE.card.zoom.min, DECO_RANGE.card.zoom.max, CARD_BACK_0.zoom),
      x: num(b.x, 0, 100, CARD_BACK_0.x),
      y: num(b.y, 0, 100, CARD_BACK_0.y),
      color: hex(b.color, CARD_BACK_0.color),
      img: mode === "photo" ? toImageRef(b.img) : null,
    },
    bust: o.bust && typeof o.bust === "object" ? { from: bust.from !== false, img: bust.from === false ? toImageRef(bust.img) : null, pc: toCrop(bust.pc), mob: toCrop(bust.mob) } : null,
    tabs: { profile: tabs.profile !== false, log: tabs.log !== false, rel: tabs.rel !== false },
    head: pic(o.head),
    basics: Array.isArray(o.basics) ? rows(o.basics) : base.basics,
    intro,
    rels: (Array.isArray(o.rels) ? o.rels : []).slice(0, CARD_LIMITS.rels).map((r) => {
      const q = obj(r);
      return { name: str(q.name, CARD_LIMITS.field), rel: str(q.rel, CARD_LIMITS.field), line: str(q.line, CARD_LIMITS.field), face: pic(q.face) };
    }),
    bgm: { title: str(bgm.title, CARD_LIMITS.field), url: typeof bgm.url === "string" && bgmSource(bgm.url.trim()) ? bgm.url.trim() : "" },
    font: { name: font(f.name), body: font(f.body) },
    fx: normalizeFx(o.fx),
    ver: {
      name: str(ver.name, CARD_LIMITS.field),
      face: ver.face && typeof ver.face === "object" ? { from: face.from !== false, img: face.from === false ? toImageRef(face.img) : null, crop: toCrop(face.crop) } : null,
    },
  };
}

/* ── 문의 검사 ──────────────────────────────────────────── */

export type Checked<T> = { ok: true; value: T } | { ok: false; field: string };

/** 글자가 끝을 넘었나(읽기는 잘라 담지만 올리기 · 고치기는 거절해요 — 쓴 글이 몰래 잘리지 않게) */
function tooLong(raw: unknown): string | null {
  const o = obj(raw);
  const long = (x: unknown) => typeof x === "string" && x.length > CARD_LIMITS.field;
  if (["aff", "date", "line"].some((k) => long(o[k]))) return "card";
  if (long(obj(o.bgm).title) || long(obj(o.ver).name)) return "card";
  const many = (x: unknown, n: number) => Array.isArray(x) && x.length > n;
  if (many(o.intro, CARD_LIMITS.blocks) || many(o.basics, CARD_LIMITS.rows) || many(o.rels, CARD_LIMITS.rels)) return "card";
  const rowLong = (x: unknown) => Array.isArray(x) && (x.length > CARD_LIMITS.rows || x.some((r) => long(obj(r).k) || long(obj(r).v) || long(obj(r).name) || long(obj(r).rel) || long(obj(r).line)));
  if (rowLong(o.basics) || rowLong(o.rels)) return "card";
  if (Array.isArray(o.intro) && o.intro.some((b) => rowLong(obj(b).rows))) return "card";
  return null;
}

/**
 * 카드 묶음 검사(문 · 쓰던 글 저장이 같이 씀).
 * strict = 올리기 · 고치기: 유튜브가 아닌 브금 주소 · 색 코드가 아닌 색 · 사진 없는 사진 배경 · 끝을 넘은 글자는 거절.
 */
export function checkCard(raw: unknown, strict: boolean): Checked<CardData> {
  if (raw === undefined || raw === null) return { ok: true, value: cardDefaults() };
  if (typeof raw !== "object") return strict ? { ok: false, field: "card" } : { ok: true, value: cardDefaults() };
  const value = readCard(raw);
  if (strict) {
    const o = raw as Record<string, unknown>;
    const url = typeof obj(o.bgm).url === "string" ? (obj(o.bgm).url as string).trim() : "";
    if (url && !bgmSource(url)) return { ok: false, field: "bgm" };
    if (o.color !== undefined && !isHex(o.color)) return { ok: false, field: "color" };
    const back = obj(o.back);
    if (back.mode === "color" && back.color !== undefined && !isHex(back.color)) return { ok: false, field: "back" };
    if (value.back.mode === "photo" && !value.back.img) return { ok: false, field: "back" };
    const long = tooLong(raw);
    if (long) return { ok: false, field: long };
    // 소개 글이 정해진 서식으로 다듬어지지 않으면(모양이 틀림) 거절
    if (Array.isArray(o.intro) && o.intro.some((b) => obj(b).t === "text" && normalizeBlocks(obj(b).body, "full") === null)) return { ok: false, field: "intro" };
  }
  return { ok: true, value };
}

/** 이 카드에 넣은 그림 전부(붙일 수 있는지 문이 봐요 — X1-15) · 전신에서 자른 칸은 전신 하나로 셈 */
export function cardRefs(c: CardData): ImageRef[] {
  const out: ImageRef[] = [];
  if (c.full) out.push(c.full);
  if (c.back.mode === "photo" && c.back.img) out.push(c.back.img);
  if (c.bust && !c.bust.from && c.bust.img) out.push(c.bust.img);
  if (c.head) out.push(c.head.img);
  for (const r of c.rels) if (r.face) out.push(r.face.img);
  if (c.ver.face && !c.ver.face.from && c.ver.face.img) out.push(c.ver.face.img);
  for (const b of c.intro) if (b.t === "text") out.push(...imageRefs(b.body));
  return out;
}

/** 소개 글 · 표 · 스탯창의 글자(찾기용) */
export function introText(c: CardData): string {
  return c.intro
    .map((b) => (b.t === "text" ? plainText(b.body) : b.t === "table" ? b.rows.map((r) => `${r.k} ${r.v}`).join(" ") : ""))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

/** 찾기용 글 — 프로필의 검색은 이름 · 소속 · 소개(D4 3-10) */
export function cardSearchText(name: string, c: CardData): string {
  return [name, c.aff, c.line, introText(c)].join(" ");
}

/** 이름 검사(= 글 제목 · 꼭 써야 함) */
export function checkCardName(raw: unknown): Checked<string> {
  if (typeof raw !== "string" || !raw.trim()) return { ok: false, field: "title" };
  const t = raw.replace(/\s+/g, " ").trim();
  return t.length > TITLE_MAX ? { ok: false, field: "title" } : { ok: true, value: t };
}

/** 목록 흉상의 그림 — 전신에서 자르면 전신 그림 */
export function bustImage(c: CardData): ImageRef | null {
  if (!c.bust) return c.full;
  return c.bust.from ? c.full : c.bust.img;
}

/** 다른 버전 동그라미의 그림 — 전신에서 자르면 전신 그림 · 맞춤이 없으면 전신 가운데 */
export function faceOf(c: CardData): CardPic | null {
  if (c.ver.face) {
    const img = c.ver.face.from ? c.full : c.ver.face.img;
    return img ? { img, crop: c.ver.face.crop } : null;
  }
  return c.full ? { img: c.full, crop: crop0() } : null;
}

/**
 * 프로필 목록의 "내가 정한 순서"(D4 11장 8번 · 편집 모드의 ↑ ↓) — 정한 자리(manual_ord)가 앞 · 없으면 그 뒤에 최신순 ·
 * 같은 때면 번호 차례. 가짜 문 · 서버 문의 card_move가 같이 써요(백엔드 B8 · 규칙 한 벌).
 */
export type ManualRow = { id: string; manual_ord?: number | null; created_at: string };
export function byManualOrder(a: ManualRow, b: ManualRow): number {
  const x = a.manual_ord ?? Number.POSITIVE_INFINITY;
  const y = b.manual_ord ?? Number.POSITIVE_INFINITY;
  if (x !== y) return x < y ? -1 : 1;
  return a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : a.id.localeCompare(b.id);
}

/** 다른 버전 줄의 한 칸(읽을 수 있는 카드만 실려요 — D7 G7) */
export type CardVersion = { id: string; board_id: string; title: string; name: string; face: CardPic | null };
