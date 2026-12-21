/**
 * 게시판 꾸밈(요청 2026-12-04) — 게시판마다 색 넷 · 뒷배경. **처음 값은 둘 다 홈 테마 따라가기(null · theme).**
 *
 * boards.look = { v, colors: { bg, sf, tx, ac } | null, back: { mode, color, img, dim }, fs? }
 * - fs: 투두 / 위시 항목의 내용 글씨 크기(px · TODO_BODY_SIZE 안 · 2026-12-16) — 없으면 처음 값. 제어판 › 게시판 › 목록 모양에서 정해요.
 * - colors: null = 홈 테마 색 · 있으면 그 게시판의 목록 · 글 · 글쓰기 · 로그 화면이 이 넷으로 바뀌어요(포인트 위 글자 · 경고 색은 넷에서 셈).
 * - back.mode: theme(홈 테마 바탕 그대로) / color(단색 — back.color) / photo(사진 — back.img · GIF는 움직임 그대로 · 위에 바탕색을 dim%만큼 덮음).
 * - back.pc · back.mob: 사진을 PC · 폰 화면에 어떻게 맞출지(B5 고침 2026-12-10 "뒷배경 사진 어떻게 보이는지 조절하는 게 없어") —
 *   홈 바탕 사진 맞추기와 같은 모양 `{ fit, zoom, x, y }`(lib/shell/wallLook.ts · 셈도 같음). 없는 옛 값은 처음 값(가운데를 꽉 채움).
 * - 사진은 꾸밈 그림이라 **공개 통**(CLAUDE.md 4장 · D8 3-1) — 파일 상태 "decor" + board_id. 앨범에서 고르기는 없어요(비공개 사진을 공개로 끌어오지 않게).
 *
 * 영어 열쇠 이름(look · colors · back · mode · color · img · dim · pc · mob · fit · zoom · x · y)은 배포 뒤 못 바꿔요 — F23에서 D5 15장 C · E에 적기.
 * readX = 너그럽게(모르는 값은 처음 값) / checkX = 문이 쓰기 전에 엄하게.
 */

import { BOARD_BACK_MODES } from "@/lib/config/keys";
import { BOARD_BACK_DIM, TODO_BODY_SIZE } from "@/lib/config/limits";
import { toImageRef, type ImageRef } from "@/lib/media/refs";
import { checkWallAdj, readWallAdj, WALL_ADJ_0, type WallAdj } from "@/lib/shell/wallLook";
import type { Check } from "./validate";

export type BoardColors = { bg: string; sf: string; tx: string; ac: string };
export type BoardBack = { mode: (typeof BOARD_BACK_MODES)[number]; color: string; img: ImageRef | null; dim: number; pc: WallAdj; mob: WallAdj };
export type BoardLook = { v: 1; colors: BoardColors | null; back: BoardBack; fs?: number };

export const BOARD_LOOK_0: BoardLook = { v: 1, colors: null, back: { mode: "theme", color: "#2b2b2b", img: null, dim: BOARD_BACK_DIM.default, pc: { ...WALL_ADJ_0 }, mob: { ...WALL_ADJ_0 } } };

const HEX = /^#[0-9a-fA-F]{6}$/;
const hex = (v: unknown): v is string => typeof v === "string" && HEX.test(v);
const dimOk = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= BOARD_BACK_DIM.min && v <= BOARD_BACK_DIM.max && v % BOARD_BACK_DIM.step === 0;
const fsOk = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= TODO_BODY_SIZE.min && v <= TODO_BODY_SIZE.max;
const obj = (v: unknown) => (v && typeof v === "object" ? (v as Record<string, unknown>) : null);

function readColors(raw: unknown): BoardColors | null {
  const o = obj(raw);
  if (!o || !hex(o.bg) || !hex(o.sf) || !hex(o.tx) || !hex(o.ac)) return null;
  return { bg: o.bg.toLowerCase(), sf: o.sf.toLowerCase(), tx: o.tx.toLowerCase(), ac: o.ac.toLowerCase() };
}

export function readBoardLook(raw: unknown): BoardLook {
  const o = obj(raw);
  if (!o) return BOARD_LOOK_0;
  const b = obj(o.back) ?? {};
  const d = BOARD_LOOK_0.back;
  const mode = (BOARD_BACK_MODES as readonly unknown[]).includes(b.mode) ? (b.mode as BoardBack["mode"]) : d.mode;
  const img = toImageRef(b.img);
  return {
    v: 1,
    colors: readColors(o.colors),
    back: {
      mode: mode === "photo" && !img ? "theme" : mode,
      color: hex(b.color) ? b.color.toLowerCase() : d.color,
      img,
      dim: dimOk(b.dim) ? b.dim : d.dim,
      pc: readWallAdj(b.pc),
      mob: readWallAdj(b.mob),
    },
    ...(fsOk(o.fs) ? { fs: o.fs } : {}),
  };
}

/** 투두 / 위시 내용 글씨 크기(px) — 정한 적이 없으면 처음 값 */
export const todoBodySize = (look: unknown): number => readBoardLook(look).fs ?? TODO_BODY_SIZE.default;

/** 문이 받는 꾸밈 — 그림은 가리키기 모양만 여기서 보고, 누구의 파일인지는 문이 따로 봐요 */
export function checkBoardLook(raw: unknown): Check<BoardLook> {
  const o = obj(raw);
  if (!o) return { ok: false, field: "look" };
  let colors: BoardColors | null = null;
  if (o.colors !== null && o.colors !== undefined) {
    colors = readColors(o.colors);
    if (!colors) return { ok: false, field: "colors" };
  }
  const b = obj(o.back);
  if (!b || !(BOARD_BACK_MODES as readonly unknown[]).includes(b.mode)) return { ok: false, field: "back" };
  if (!hex(b.color)) return { ok: false, field: "color" };
  if (!dimOk(b.dim)) return { ok: false, field: "dim" };
  const img = b.img === null || b.img === undefined ? null : toImageRef(b.img);
  if (b.img !== null && b.img !== undefined && (!img || !("file" in img))) return { ok: false, field: "img" };
  if (b.mode === "photo" && !img) return { ok: false, field: "img" };
  // 맞춤은 없으면 처음 값(옛 화면) · 있으면 엄하게
  const pc = b.pc === undefined ? { ...WALL_ADJ_0 } : checkWallAdj(b.pc);
  const mob = b.mob === undefined ? { ...WALL_ADJ_0 } : checkWallAdj(b.mob);
  if (!pc || !mob) return { ok: false, field: "adj" };
  if (o.fs !== undefined && !fsOk(o.fs)) return { ok: false, field: "fs" };
  return { ok: true, value: { v: 1, colors, back: { mode: b.mode as BoardBack["mode"], color: b.color.toLowerCase(), img, dim: b.dim, pc, mob }, ...(o.fs !== undefined ? { fs: o.fs } : {}) } };
}

export const isDefaultLook = (l: BoardLook) => l.colors === null && l.back.mode === "theme";
