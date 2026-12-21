/**
 * 가짜 문 — 캘린더(F17 ②): 한 달 받기 · 일정 · 일정 색 · 날짜 스티커 · 이달 메모 · 스티커 보관함.
 *
 * 누가 볼 수 있나 / 못 보나 (D3 6장 · 8-3 · 16장 C · D4 5-4 · 5-5 · D7 H1 ~ H8 · 10장 ②)
 * - 일정 · 날짜 스티커 · "이달 일정 N개" · 일정 색 이름 · 플래너의 이달 메모 = 멤버부터 · "손님에게 일정 보이기"를 켜면 누구나
 *   (can "calendar.view"). 못 보는 사람(손님 · 승인 대기 · 세계 전용 멤버)에게는 **문이 처음부터 안 줘요** — 빈 목록 · null.
 * - 날짜 스티커만은 위젯마다 따로 열 수 있어요(위젯 설정 stk = "all" · 2026-12-16) — 문 calendar_sticker_days(서버 문과 같은 거르기).
 * - 디데이 기념일 = "손님에게 디데이 보이기"를 따라요(can "dday.view" — 캘린더 스위치와 따로 · D7 H2 · H3).
 * - 공휴일은 늘 보여요(화면이 셈 — lib/widgets/calendarMath.ts).
 * - 바꾸기(일정 · 색 · 스티커 붙이기 · 메모) = 주인 · "테마 · 꾸미기"를 맡은 공동 작성자(calendar.manage).
 *   스티커 보관함에 넣기 · 빼기 = 같은 사람(sticker.manage). 남이 만든 일정도 고쳐요(같이 쓰는 기록 — D3 12장).
 * - 스티커 보관함(그림) = 홈을 보는 누구나(D3 8-3) — 단 앨범 글을 가리키는 스티커는 그 글을 읽을 수 있는 사람에게만.
 * - 만든 사람 번호(by)는 답에 싣지 않아요.
 */

import { can, isOk } from "@/lib/auth/can";
import type { Viewer } from "@/lib/auth/types";
import { CAL_COLORS, CAL_LIMITS, IMG_TYPES } from "@/lib/config/limits";
import { toImageRef } from "@/lib/media/refs";
import { anniversariesIn, inMonth } from "@/lib/widgets/calendarMath";
import { isYm, readCalendar } from "@/lib/widgets/calendarCfg";
import { isDate } from "@/lib/widgets/ddayMath";
import {
  CAL_COLOR_FALLBACK,
  STICKER_LOOK_0,
  byOrd,
  byStart,
  calendarItem,
  checkColorPatch,
  checkEventPatch,
  checkNewEvent,
  checkStickerLook,
  cleanCalMemo,
  isBaseSticker,
  type CalEventInput,
} from "../calendarInput";
import { byStickerOrd, stickerFilesAfterDelete, stickerName } from "../stickerInput";
import type { CalendarEventItem, CalendarEventRow, CalendarMonth, CalendarStickerDays, CalendarStickerRow, Fail, FakeDb, Result, StickerItem, StickerRow } from "../types";
import { deleteBlobs } from "./blobs";
import { albumFile, readableFile, readablePost } from "./files";
import { FORBIDDEN, NOT_FOUND } from "./read";
import { getDb, mutate } from "./store";
import { currentViewer } from "./targets";

export { STICKER_LOOK_0, type CalEventInput };

const done = <T>(data: T): Result<T> => ({ ok: true, data: structuredClone(data) });
const invalid = (...fields: string[]): Fail => ({ ok: false, error: "invalid", fields });
const IMAGE_TYPES = IMG_TYPES as readonly string[];

function newId(prefix: string): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return `${prefix}-${crypto.randomUUID()}`;
  } catch {
    /* 예비 길로 */
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

const calVisible = (d: FakeDb, v: Viewer) => isOk(can(v, "calendar.view", { guest_calendar: d.home_public.guest_calendar }));
const ddVisible = (d: FakeDb, v: Viewer) => isOk(can(v, "dday.view", { guest_dday: d.home_public.guest_dday }));
const manager = (v: Viewer) => isOk(can(v, "calendar.manage"));

/** 이 사람이 볼 수 있는 보관함 스티커인가(앨범 글은 그 글을 읽을 수 있을 때만) */
const stickerReadable = (d: FakeDb, v: Viewer, s: StickerRow) => readableFile(d, v, s.img) !== null;

/* ── 읽기 ─────────────────────────────────────────── */

/** 그달의 날짜 스티커 + 그 그림(보는 사람이 읽을 수 있는 것만) */
function monthStickers(d: FakeDb, v: Viewer, ym: string): Pick<CalendarMonth, "stickers" | "mine"> {
  // 보관함 스티커가 못 읽는 앨범 글이면 그 날짜의 스티커는 빼요(번호도 안 감)
  const stickers = d.calendar_stickers
    .filter((s) => s.date.slice(0, 7) === ym)
    .filter((s) => {
      if (!s.sticker.startsWith("u:")) return true;
      const row = d.stickers.find((x) => `u:${x.id}` === s.sticker);
      return !!row && stickerReadable(d, v, row);
    })
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  // 날짜에 붙인 "내 스티커"의 그림(어느 테마의 보관함 것이든 — 남은 u: 줄만 · 보관함 차례대로)
  const used = new Set(stickers.map((s) => s.sticker));
  const mine = [...d.stickers]
    .sort(byStickerOrd)
    .filter((s) => used.has(`u:${s.id}`))
    .map((s) => ({ id: s.id, name: s.name, img: s.img }));
  return { stickers, mine };
}

/** 한 달의 날짜 스티커만 — "모두에게"로 둔 · 꺼내 둔 캘린더 위젯(또는 일정을 볼 수 있는 사람)에게만 · 그 밖에는 빈 목록(서버 문과 같음) */
export async function calendar_sticker_days(widgetId: unknown, ym: unknown): Promise<Result<CalendarStickerDays>> {
  if (!isYm(ym)) return invalid("ym");
  const d = getDb();
  const v = currentViewer(d);
  const w = d.widgets.find((x) => x.id === widgetId && x.kind === "calendar" && x.out && x.deleted_at === null);
  const open = !!w && (readCalendar(w.cfg).stk === "all" || calVisible(d, v));
  return done({ ym, ...(open ? monthStickers(d, v, ym) : { stickers: [], mine: [] }) });
}

/** 한 달 — 그달에 걸친 일정 · 날짜 스티커 · 이달 메모 · 디데이 기념일 · 일정 색 */
export async function calendar_month(ym: unknown): Promise<Result<CalendarMonth>> {
  if (!isYm(ym)) return invalid("ym");
  const d = getDb();
  const v = currentViewer(d);
  const visible = calVisible(d, v);
  const anns = ddVisible(d, v) ? anniversariesIn(ym, [...d.ddays].sort(byOrd)) : [];
  const colors = Array.from({ length: CAL_COLORS }, (_, i) => {
    const c = d.calendar_colors.find((x) => x.i === i);
    return { color: c?.color ?? CAL_COLOR_FALLBACK, name: visible ? (c?.name ?? "") : "" };
  });
  if (!visible) return done({ ym, visible, manage: false, events: [], stickers: [], mine: [], memo: null, anns, colors });
  const events = d.calendar_events
    .filter((e) => inMonth(e, ym))
    .sort(byStart)
    .map(calendarItem);
  const { stickers, mine } = monthStickers(d, v, ym);
  const memo = d.calendar_memos.find((m) => m.month === ym)?.body ?? "";
  return done({ ym, visible, manage: manager(v), events, stickers, mine, memo, anns, colors });
}

/** 그 테마의 스티커 보관함(테마마다 따로 — D10-B12 190 · 누구나 — 앨범 글 스티커는 읽을 수 있는 사람에게만) */
export async function sticker_list(themeId: unknown): Promise<Result<StickerItem[]>> {
  const d = getDb();
  const v = currentViewer(d);
  if (typeof themeId !== "string" || !d.themes.some((t) => t.id === themeId)) return NOT_FOUND;
  const list = d.stickers
    .filter((s) => s.theme_id === themeId)
    .sort(byStickerOrd)
    .filter((s) => stickerReadable(d, v, s));
  return done(list.map((s) => ({ id: s.id, name: s.name, img: s.img })));
}

/**
 * 보관함 스티커를 뺀 뒤(보관함에서 빼기 · 테마 지우기 — 줄은 이미 뺀 뒤 · mutate 안에서) 그 스티커들이 올린 그림 파일을 정리해요(서버 문과 같음).
 * 같은 파일을 남은 스티커가 쓰면 그 스티커로 옮겨 적고 남겨요 · 아무도 안 쓰면 지워요.
 */
export function dropStickerFiles(db: FakeDb, ids: readonly string[]): void {
  const files = db.files.filter((f) => f.state === "decor" && f.sticker_id && ids.includes(f.sticker_id)).map((f) => f.id);
  if (!files.length) return;
  const { keep, drop } = stickerFilesAfterDelete(files, db.stickers);
  for (const [fid, sid] of keep) {
    const f = db.files.find((x) => x.id === fid);
    if (f) f.sticker_id = sid;
  }
  db.files = db.files.filter((f) => !drop.includes(f.id));
  if (drop.length) void deleteBlobs(drop);
}

/* ── 일정 ─────────────────────────────────────────── */

/** 일정 하나 넣기(그날 일정 창 · 설정 › 일정의 [+ 일정 추가]) — 이름이 비면 "새 일정" */
export async function calendar_event_create(input: CalEventInput): Promise<Result<CalendarEventItem>> {
  const d = getDb();
  const v = currentViewer(d);
  if (!manager(v) || v.id === null) return FORBIDDEN;
  if (!input || typeof input !== "object") return invalid("input");
  if (d.calendar_events.length >= CAL_LIMITS.events) return { ok: false, error: "blocked", reason: "calendar_full" };
  const c = checkNewEvent(input);
  if (!c.ok) return c;
  const row: CalendarEventRow = { id: newId("e"), ...c.value, by: v.id };
  mutate((db) => {
    db.calendar_events.push(row);
  });
  return done(calendarItem(row));
}

/** 일정 고치기(보내지 않은 칸은 그대로) */
export async function calendar_event_update(id: unknown, patch: CalEventInput): Promise<Result<CalendarEventItem>> {
  const d = getDb();
  const v = currentViewer(d);
  if (!manager(v)) return calVisible(d, v) ? FORBIDDEN : NOT_FOUND;
  const e = typeof id === "string" ? d.calendar_events.find((x) => x.id === id) : undefined;
  if (!e) return NOT_FOUND;
  const c = checkEventPatch(e, patch);
  if (!c.ok) return c;
  const saved = mutate((db) => {
    const row = db.calendar_events.find((x) => x.id === e.id)!;
    Object.assign(row, c.next);
    return row;
  });
  return done(calendarItem(saved));
}

/** 일정 지우기(휴지통에 안 가는 작은 것 — 화면은 알림이 사라질 때 이 문을 불러요 · D4 3-1 나) */
export async function calendar_event_delete(id: unknown): Promise<Result<{ count: number }>> {
  const d = getDb();
  const v = currentViewer(d);
  if (!manager(v)) return calVisible(d, v) ? FORBIDDEN : NOT_FOUND;
  if (typeof id !== "string" || !d.calendar_events.some((x) => x.id === id)) return NOT_FOUND;
  mutate((db) => {
    db.calendar_events = db.calendar_events.filter((x) => x.id !== id);
  });
  return done({ count: 1 });
}

/** 일정 색 하나 — 색(#rrggbb) · 이름(모든 테마의 캘린더가 같이 써요) */
export async function calendar_color_set(i: unknown, patch: { color?: unknown; name?: unknown }): Promise<Result<{ i: number; color: string; name: string }>> {
  const d = getDb();
  if (!manager(currentViewer(d))) return FORBIDDEN;
  const c = checkColorPatch(i, patch);
  if (!c.ok) return c;
  const saved = mutate((db) => {
    let row = db.calendar_colors.find((x) => x.i === c.i);
    if (!row) {
      row = { i: c.i, color: CAL_COLOR_FALLBACK, name: "" };
      db.calendar_colors.push(row);
    }
    if (c.color !== undefined) row.color = c.color;
    if (c.name !== undefined) row.name = c.name;
    return row;
  });
  return done({ i: saved.i, color: saved.color, name: saved.name });
}

/* ── 날짜 스티커 · 이달 메모 ─────────────────────── */

/** 그날의 스티커를 붙이거나(이름 · "u:<번호>") 떼요(null) — 날짜마다 하나 */
export async function calendar_sticker_set(date: unknown, sticker: unknown): Promise<Result<{ date: string; sticker: string | null }>> {
  const d = getDb();
  const v = currentViewer(d);
  if (!manager(v)) return FORBIDDEN;
  if (!isDate(date)) return invalid("date");
  if (sticker !== null) {
    const mine = typeof sticker === "string" && sticker.startsWith("u:") && d.stickers.some((s) => `u:${s.id}` === sticker && stickerReadable(d, v, s));
    if (!isBaseSticker(sticker) && !mine) return invalid("sticker");
  }
  mutate((db) => {
    // 같은 날 스티커를 바꾸면 직접 맞춘 크기 · 자리는 그대로 둬요
    const was = db.calendar_stickers.find((s) => s.date === date);
    db.calendar_stickers = db.calendar_stickers.filter((s) => s.date !== date);
    if (sticker !== null) db.calendar_stickers.push({ date, sticker: sticker as CalendarStickerRow["sticker"], size: was?.size ?? STICKER_LOOK_0.size, x: was?.x ?? STICKER_LOOK_0.x, y: was?.y ?? STICKER_LOOK_0.y });
  });
  return done({ date, sticker: sticker as string | null });
}

/** 붙인 스티커의 크기 · 자리 맞추기(크기 STICKER_PCT · 좌우 · 위아래 0 ~ 100) — 붙인 스티커가 없는 날이면 없는 것 */
export async function calendar_sticker_look(date: unknown, look: unknown): Promise<Result<{ date: string; size: number; x: number; y: number }>> {
  const d = getDb();
  const v = currentViewer(d);
  if (!manager(v)) return FORBIDDEN;
  if (!isDate(date)) return invalid("date");
  const next = checkStickerLook(look);
  if (!next) return invalid("look");
  if (!d.calendar_stickers.some((s) => s.date === date)) return NOT_FOUND;
  mutate((db) => {
    db.calendar_stickers = db.calendar_stickers.map((s) => (s.date === date ? { ...s, ...next } : s));
  });
  return done({ date, ...next });
}

/** 플래너의 이달 메모(달마다 따로 · 홈 전체에 한 벌 — D8) */
export async function calendar_memo_set(ym: unknown, body: unknown): Promise<Result<{ ym: string; memo: string }>> {
  const d = getDb();
  const v = currentViewer(d);
  if (!manager(v) || v.id === null) return FORBIDDEN;
  if (!isYm(ym)) return invalid("ym");
  const memo = cleanCalMemo(body);
  if (memo === null) return invalid("memo");
  const by = v.id;
  mutate((db) => {
    db.calendar_memos = db.calendar_memos.filter((m) => m.month !== ym);
    if (memo.trim()) db.calendar_memos.push({ month: ym, body: memo, updated_by: by, updated_at: new Date().toISOString() });
  });
  return done({ ym, memo });
}

/* ── 스티커 보관함 ───────────────────────────────── */

/**
 * [내 스티커 올리기] · [앨범에서 고르기] — 그 테마의 보관함에(CAL_LIMITS.stickers개까지 · 테마마다).
 * 그림 = 내가 올린 아직 안 붙은 그림(temp → 꾸밈 그림 · 공개 통) 또는 내가 읽을 수 있는 앨범 글.
 * 남이 올린 그림 · 글 사진 · 다른 곳의 꾸밈 그림 번호는 거절(X1-15와 같은 생각).
 */
export async function sticker_add(themeId: unknown, img: unknown): Promise<Result<StickerItem>> {
  const d = getDb();
  const v = currentViewer(d);
  if (!isOk(can(v, "sticker.manage")) || v.id === null) return FORBIDDEN;
  if (typeof themeId !== "string" || !d.themes.some((t) => t.id === themeId)) return NOT_FOUND;
  const box = d.stickers.filter((s) => s.theme_id === themeId);
  if (box.length >= CAL_LIMITS.stickers) return { ok: false, error: "blocked", reason: "stickers_full" };
  const ref = toImageRef(img);
  if (!ref) return invalid("image");
  let adopt: string | null = null;
  if ("file" in ref) {
    const f = d.files.find((x) => x.id === ref.file);
    if (!f || !IMAGE_TYPES.includes(f.type) || f.state !== "temp" || f.owner_id !== v.id) return invalid("image");
    adopt = f.id;
  } else {
    const p = readablePost(d, v, ref.album_post);
    if (!p || !albumFile(d, p)) return invalid("image");
  }
  const row: StickerRow = { id: newId("s"), theme_id: themeId, img: ref, name: stickerName(box.length), ord: Math.max(0, ...box.map((s) => s.ord)) + 1, created_at: new Date().toISOString() };
  mutate((db) => {
    db.stickers.push(row);
    const f = adopt ? db.files.find((x) => x.id === adopt) : undefined;
    if (f) Object.assign(f, { state: "decor", sticker_id: row.id, post_id: null, draft_id: null });
  });
  return done({ id: row.id, name: row.name, img: row.img });
}

/**
 * 보관함에서 스티커를 빼요 — 날짜에 붙인 것 · 바탕화면에 붙인 것도 같이 빠지고 올린 그림도 지워요
 * (같은 그림을 다른 테마의 보관함이 같이 쓰면 — 테마 복사 — 파일은 남기고 그 스티커로 옮겨 적어요 · dropStickerFiles)
 * (시안 8-7 "달력에 붙인 것도 같이 빠져요" · 8-15 "붙여 둔 것도 같이 빠져요"). placed = 날짜 스티커 수 · desk = 바탕화면에 붙인 수.
 */
export async function sticker_delete(id: unknown): Promise<Result<{ count: number; placed: number; desk: number }>> {
  const d = getDb();
  if (!isOk(can(currentViewer(d), "sticker.manage"))) return FORBIDDEN;
  const s = typeof id === "string" ? d.stickers.find((x) => x.id === id) : undefined;
  if (!s) return NOT_FOUND;
  const key = `u:${s.id}`;
  const placed = d.calendar_stickers.filter((x) => x.sticker === key).length;
  const desk = d.placed_stickers.filter((x) => x.sticker_id === s.id).length;
  mutate((db) => {
    db.stickers = db.stickers.filter((x) => x.id !== s.id);
    db.calendar_stickers = db.calendar_stickers.filter((x) => x.sticker !== key);
    db.placed_stickers = db.placed_stickers.filter((x) => x.sticker_id !== s.id);
    dropStickerFiles(db, [s.id]);
  });
  return done({ count: 1, placed, desk });
}
