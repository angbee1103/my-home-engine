/**
 * 캘린더 위젯 안 설정(cfg · F17 ② · D5 6장 · 15장 D · 시안 8-7 · 8-8).
 *
 * D5 15장 D의 calendar 칸 그대로 — `{ ws, hol, dd, band, ps, board, tag, months, fit, zoom, x, y, tx: { notes } }`.
 * 단 **플래너의 "이달 메모" 글(memo)은 안 설정에 두지 않아요**(D7 10장 ② · D8 — 일정과 같은 읽기 규칙을 받는
 * 따로 된 자리 `calendar_memos`에 달마다 · 홈 전체에 한 벌). 메모 제목 글자(tx.notes)는 꾸밈 글이라 여기 있어요.
 *
 * - stk(2026-12-16) = 날짜에 붙인 스티커를 누구에게 보일지(이 위젯만): all 모두에게(일정을 못 보는 손님에게도) / with 일정이 보이는 사람에게만(처음 값 ·
 *   전과 같음) / off 이 위젯에는 안 그려요. 일정 · 메모와는 따로예요 — 손님 몫은 문 calendar_sticker_days가 이 값을 보고 줘요.
 * - 읽기(readCalendar)는 너그럽게 · 검사(checkCalendar)는 엄하게(cfgParts.ts의 손잡이 — content.ts와 같은 규칙).
 * - months = 달마다 직접 넣은 사진({ "YYYY-MM": 그림 }) · board · tag = 앨범 태그에서 달마다 고를 때의 게시판 · 태그.
 *   셋 다 "가리키는 칸"이라 주인 쪽이 아니면 문이 빼고 줘요(X1-07 · lib/widgets/guestCfg.ts의 표) — 보는 사람에게는 view가 결과만.
 * - 열쇠 이름은 배포 뒤 바꾸지도 지우지도 않아요(D5 10장).
 */

import { CAL_LIMITS, DECO_RANGE } from "@/lib/config/limits";
import { toImageRef, type ImageRef } from "@/lib/media/refs";
import { checkTx, clampNum, cleanTag, FITS, ID, inRange, isObj, oneOf, onlyKeys, readTx, type Fit } from "./cfgParts";

const Z = DECO_RANGE.calendar.zoomPct;
const YM = /^(\d{4})-(0[1-9]|1[0-2])$/;

export const CAL_TX_KEYS = ["notes"] as const;
export type CalTxKey = (typeof CAL_TX_KEYS)[number];
/** 플래너 메모 제목의 처음 글(시안 8-7 "NOTES") */
export const CAL_TX_0: Record<CalTxKey, string> = { notes: "NOTES" };

export const CAL_STK = ["all", "with", "off"] as const;

export type CalendarCfg = {
  /** 주 시작: 0 = 일요일 · 1 = 월요일 */
  ws: 0 | 1;
  /** 공휴일 보이기 */
  hol: boolean;
  /** 디데이 기념일을 달력에 저절로 넣기 */
  dd: boolean;
  /** 달력 한 장의 강조 띠: 0 없음 · 1 일요일 · 2 토요일 */
  band: 0 | 1 | 2;
  /** 붙인 스티커를 누구에게 보일지 */
  stk: (typeof CAL_STK)[number];
  /** 포토 캘린더 · 사진 위 달력의 사진: album = 앨범 태그에서 달마다 / mine = 달마다 직접 */
  ps: "album" | "mine";
  board: string | null;
  tag: string;
  months: Record<string, ImageRef>;
  fit: Fit;
  zoom: number;
  x: number;
  y: number;
  tx: Partial<Record<CalTxKey, string>>;
};

export const CALENDAR_0: CalendarCfg = { ws: 0, hol: true, dd: true, band: 0, stk: "with", ps: "album", board: null, tag: "", months: {}, fit: "cover", zoom: 100, x: 50, y: 35, tx: {} };

export const isYm = (v: unknown): v is string => typeof v === "string" && YM.test(v) && Number(v.slice(0, 4)) >= 1900 && Number(v.slice(0, 4)) <= 2200;

export function readCalendar(raw: unknown): CalendarCfg {
  const o = isObj(raw) ? raw : {};
  const months: Record<string, ImageRef> = {};
  if (isObj(o.months)) {
    for (const [k, v] of Object.entries(o.months).slice(0, CAL_LIMITS.months)) {
      const img = isYm(k) ? toImageRef(v) : null;
      if (img) months[k] = img;
    }
  }
  return {
    ws: o.ws === 1 ? 1 : 0,
    hol: o.hol !== false,
    dd: o.dd !== false,
    band: o.band === 1 || o.band === 2 ? o.band : 0,
    stk: oneOf(o.stk, CAL_STK) ? o.stk : "with",
    ps: o.ps === "mine" ? "mine" : "album",
    board: typeof o.board === "string" && ID.test(o.board) ? o.board : null,
    tag: cleanTag(o.tag) ?? "",
    months,
    fit: oneOf(o.fit, FITS) ? o.fit : "cover",
    zoom: clampNum(o.zoom, Z.min, Z.max, CALENDAR_0.zoom),
    x: clampNum(o.x, 0, 100, CALENDAR_0.x),
    y: clampNum(o.y, 0, 100, CALENDAR_0.y),
    tx: readTx(o.tx, CAL_TX_KEYS),
  };
}

const KEYS = ["ws", "hol", "dd", "band", "stk", "ps", "board", "tag", "months", "fit", "zoom", "x", "y", "tx"] as const;

export function checkCalendar(raw: unknown): CalendarCfg | null {
  if (!isObj(raw) || !onlyKeys(raw, KEYS)) return null;
  if ((raw.ws !== 0 && raw.ws !== 1) || typeof raw.hol !== "boolean" || typeof raw.dd !== "boolean") return null;
  if (raw.band !== 0 && raw.band !== 1 && raw.band !== 2) return null;
  // 이 칸이 생기기 전에 만든 설정(옛 화면 · 옛 테마 팩)도 받아요
  if (raw.stk !== undefined && !oneOf(raw.stk, CAL_STK)) return null;
  if (raw.ps !== "album" && raw.ps !== "mine") return null;
  if (raw.board !== null && !(typeof raw.board === "string" && ID.test(raw.board))) return null;
  const tag = cleanTag(raw.tag);
  if (tag === null) return null;
  if (!isObj(raw.months) || Object.keys(raw.months).length > CAL_LIMITS.months) return null;
  const months: Record<string, ImageRef> = {};
  for (const [k, v] of Object.entries(raw.months)) {
    const img = toImageRef(v);
    if (!isYm(k) || !img) return null;
    months[k] = img;
  }
  if (!oneOf(raw.fit, FITS) || !inRange(raw.zoom, Z.min, Z.max) || !inRange(raw.x, 0, 100) || !inRange(raw.y, 0, 100)) return null;
  const tx = checkTx(raw.tx, CAL_TX_KEYS);
  if (!tx) return null;
  return { ws: raw.ws, hol: raw.hol, dd: raw.dd, band: raw.band, stk: raw.stk ?? "with", ps: raw.ps, board: (raw.board as string | null) ?? null, tag, months, fit: raw.fit, zoom: raw.zoom as number, x: raw.x as number, y: raw.y as number, tx };
}

export const calText = (c: CalendarCfg, k: CalTxKey) => (c.tx[k]?.trim() ? c.tx[k]! : CAL_TX_0[k]);
