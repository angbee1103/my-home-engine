/**
 * 리플레이북 쪽 그리기의 공통 모양(F15).
 *
 * 쪽 나누기(layout)가 쪽마다 "그릴 것 목록"(Op)을 만들고, **미리보기(SVG)와 PDF가 같은 목록을 그대로 그려요** —
 * 그래서 미리보기의 쪽 나누기 · 줄 바꿈이 PDF와 같아요. 단위는 모두 mm · 원점은 재단선 안쪽(판형)의 왼쪽 위예요.
 * 글자의 y는 글줄의 바탕선(baseline)이에요.
 */

/** 글꼴: body = 고른 책 글꼴 · sans = 본고딕(주사위 카드 · 쪽 번호처럼 늘 고딕인 곳) */
export type Fam = "body" | "sans";

export type TextOp = {
  t: "text";
  x: number;
  y: number;
  s: string;
  size: number;
  fam: Fam;
  bold?: boolean;
  color: string;
  /** x가 글의 어디인가(처음 값 왼쪽) */
  anchor?: "start" | "middle" | "end";
  /** 기울임(도) — 엔딩 문구 */
  skew?: number;
  opacity?: number;
  /** 세로쓰기(책등) — 글자마다 아래로 쌓아요 */
  vertical?: boolean;
  /** 미리보기에만 그려요(백지 · 바코드 자리 같은 안내 — PDF에는 안 들어가요) */
  po?: boolean;
};

export type RectOp = {
  t: "rect";
  x: number;
  y: number;
  w: number;
  h: number;
  fill?: string;
  fillOpacity?: number;
  stroke?: string;
  strokeOpacity?: number;
  sw?: number;
  dash?: number[];
  /** 둥근 모서리(mm) */
  r?: number;
  po?: boolean;
};

export type LineOp = { t: "line"; x1: number; y1: number; x2: number; y2: number; color: string; sw: number; dash?: number[]; po?: boolean };
export type CircleOp = { t: "circle"; cx: number; cy: number; r: number; stroke: string; sw: number; dash?: number[] };
/** 그림 — box 칸에 cover로 꽉 차게(확대 · 보이는 곳은 crop) */
export type ImageOp = { t: "image"; key: string; x: number; y: number; w: number; h: number; zoom: number; px: number; py: number; gray: boolean };

export type Op = TextOp | RectOp | LineOp | CircleOp | ImageOp;

/** 쪽 하나 — n = 쪽 번호(속표지가 1) · side = 오른쪽(홀수 · recto) / 왼쪽(짝수 · verso) */
export type BookPage = {
  n: number;
  side: "r" | "v";
  kind: "title" | "copy" | "toc" | "blank" | "body" | "cover-front" | "cover-back" | "inside";
  ops: Op[];
  /** 이 쪽이 속한 장(본문 쪽) */
  chap?: number;
};

/** 글자 너비 재기 — em(글자 크기 1일 때의 너비)을 돌려줘요 */
export type Measure = (text: string, fam: Fam, bold: boolean) => number;
