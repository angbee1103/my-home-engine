/**
 * 캘린더 · 디데이 · 손님에게 보이기의 값 검사 — 가짜 문(lib/data/fake/calendar.ts · widgetContent.ts)과
 * 서버 문(lib/server/doors/calendar.ts · ddays.ts)이 같이 써요(25 문서 7장 1번 "규칙을 두 번 쓰지 않아요" · D10-B11).
 *
 * - 틀린 칸 이름의 차례는 가짜 문이 원래 내던 차례 그대로예요(화면이 이 차례로 안내를 골라요).
 * - 날짜는 글자("YYYY-MM-DD")로만 받아요(없는 날 · 2월 30일은 거절 — isDate). 달은 "YYYY-MM"(isYm).
 * - 만든 사람(by)은 답에 싣지 않아요(D7 H12 — calendarItem이 떼요).
 */

import { CALENDAR_STICKERS, EVENT_ALERTS } from "@/lib/config/keys";
import { CAL_COLORS, CAL_LIMITS, DECO_RANGE, WIDGET_CFG_LIMITS } from "@/lib/config/limits";
import { cleanName } from "@/lib/text/names";
import { readDday } from "@/lib/widgets/content";
import { isDate } from "@/lib/widgets/ddayMath";
import type { CalendarColorRow, CalendarEventItem, CalendarEventRow, DdayRow, Fail } from "./types";

const invalid = (...fields: string[]): Fail => ({ ok: false, error: "invalid", fields });

/** 처음 붙였을 때의 날짜 스티커 크기 · 자리 */
export const STICKER_LOOK_0 = { size: 100, x: 50, y: 50 } as const;

/** 일정 색 줄이 없을 때의 색(이름은 빈칸) */
export const CAL_COLOR_FALLBACK = "#8a8780";

/**
 * 일정 색 넷과 이름의 처음 값(시안 8-7의 예시 — 커뮤 · 마감 · 약속 · 기타).
 * 설치의 마지막 걸음 · 0010(B11 전에 설치한 홈)이 같은 값을 넣어요(tests/unit/calendar-0-sql.test.ts가 글자를 견줘요).
 */
export const CAL_COLORS_0: CalendarColorRow[] = [
  { i: 0, color: "#c4553f", name: "커뮤" },
  { i: 1, color: "#4f6fb3", name: "마감" },
  { i: 2, color: "#5b8a5f", name: "약속" },
  { i: 3, color: "#8a8780", name: "기타" },
];

const COLOR = /^#[0-9a-fA-F]{6}$/;

/** 이름 한 줄: 조종 글자 · 방향 바꾸기 글자 · 줄바꿈은 빈칸 · 앞뒤 빈칸 빼기 */
export function cleanCalText(raw: unknown, max: number): string | null {
  if (typeof raw !== "string") return null;
  const t = raw
    .replace(/[\u0000-\u001f\u007f‎‏‪-‮⁦-⁩]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return [...t].length <= max ? t : null;
}

/** 메모 글: 줄바꿈은 남기고 다른 조종 글자 · 방향 바꾸기 글자는 빼요 */
export function cleanCalMemo(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const t = raw.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f‎‏‪-‮⁦-⁩]/g, "");
  return [...t].length <= CAL_LIMITS.memo ? t : null;
}

/** 답에 싣는 일정 한 줄(만든 사람 번호는 떼요 — D7 H12) */
export const calendarItem = (e: CalendarEventRow | (Omit<CalendarEventRow, "by"> & { by?: unknown })): CalendarEventItem => ({ id: e.id, name: e.name, start: e.start, end: e.end, color: e.color, alarm: e.alarm });

/** 일정끼리의 차례(시작한 날 → 번호) */
export const byStart = (a: { start: string; id: string }, b: { start: string; id: string }) => (a.start < b.start ? -1 : a.start > b.start ? 1 : a.id.localeCompare(b.id));

export type CalEventInput = { start?: unknown; end?: unknown; name?: unknown; color?: unknown; alarm?: unknown };

/** 끝나는 날: 비우면 하루만 · 시작 날보다 뒤여야 해요(같거나 앞이면 하루만 — 시안 8-7). 모양이 틀리면 undefined */
export function endOf(start: string, raw: unknown): string | null | undefined {
  if (raw === null || raw === "" || raw === undefined) return null;
  if (!isDate(raw)) return undefined;
  return raw > start ? raw : null;
}

const colorIndexOk = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0 && n < CAL_COLORS;
const alarmOk = (a: unknown): a is CalendarEventRow["alarm"] => (EVENT_ALERTS as readonly unknown[]).includes(a);

/** 일정 하나 넣기의 값 — 이름이 비면 "새 일정" · 색 0 · 알림 끔 */
export function checkNewEvent(input: unknown): { ok: true; value: Omit<CalendarEventRow, "id" | "by"> } | Fail {
  if (!input || typeof input !== "object") return invalid("input");
  const o = input as CalEventInput;
  if (!isDate(o.start)) return invalid("start");
  const start = o.start;
  const end = endOf(start, o.end);
  if (end === undefined) return invalid("end");
  const name = o.name === undefined ? "새 일정" : cleanCalText(o.name, CAL_LIMITS.name);
  if (name === null) return invalid("name");
  const color = o.color === undefined ? 0 : o.color;
  if (!colorIndexOk(color)) return invalid("color");
  const alarm = o.alarm === undefined ? "off" : o.alarm;
  if (!alarmOk(alarm)) return invalid("alarm");
  return { ok: true, value: { name: name || "새 일정", start, end, color, alarm } };
}

/** 일정 고치기의 값(보내지 않은 칸은 그대로) — 바뀌는 칸만 돌려줘요 */
export function checkEventPatch(e: Pick<CalendarEventRow, "start" | "end">, patch: unknown): { ok: true; next: Partial<Omit<CalendarEventRow, "id" | "by">> } | Fail {
  if (!patch || typeof patch !== "object") return invalid("patch");
  const p = patch as CalEventInput;
  const next: Partial<Omit<CalendarEventRow, "id" | "by">> = {};
  const start = p.start === undefined ? e.start : isDate(p.start) ? p.start : null;
  if (start === null) return invalid("start");
  next.start = start;
  if (p.end !== undefined) {
    const end = endOf(start, p.end);
    if (end === undefined) return invalid("end");
    next.end = end;
  } else if (e.end && e.end <= start) next.end = null; // 시작 날을 끝나는 날 뒤로 옮기면 하루만
  if (p.name !== undefined) {
    const n = cleanCalText(p.name, CAL_LIMITS.name);
    if (n === null) return invalid("name");
    next.name = n || "새 일정";
  }
  if (p.color !== undefined) {
    if (!colorIndexOk(p.color)) return invalid("color");
    next.color = p.color;
  }
  if (p.alarm !== undefined) {
    if (!alarmOk(p.alarm)) return invalid("alarm");
    next.alarm = p.alarm;
  }
  return { ok: true, next };
}

/** 일정 색 하나 바꾸기의 값 — 색(#rrggbb · 작은 글자로 적어요) · 이름 */
export function checkColorPatch(i: unknown, patch: unknown): { ok: true; i: number; color?: string; name?: string } | Fail {
  if (!colorIndexOk(i)) return invalid("i");
  if (!patch || typeof patch !== "object") return invalid("patch");
  const p = patch as { color?: unknown; name?: unknown };
  if (p.color !== undefined && !(typeof p.color === "string" && COLOR.test(p.color))) return invalid("color");
  const name = p.name === undefined ? undefined : cleanCalText(p.name, CAL_LIMITS.colorName);
  if (name === null) return invalid("name");
  return { ok: true, i, ...(typeof p.color === "string" ? { color: p.color.toLowerCase() } : {}), ...(name !== undefined ? { name } : {}) };
}

/** 기본 날짜 스티커 이름인가(내 스티커 "u:<번호>"는 스티커 보관함이 있어야 해서 문이 따로 봐요) */
export const isBaseSticker = (s: unknown): boolean => typeof s === "string" && (CALENDAR_STICKERS as readonly string[]).includes(s);

/** 붙인 스티커의 크기 · 자리(크기 STICKER_PCT · 좌우 · 위아래 0 ~ 100 · 다른 칸 없음) */
export function checkStickerLook(look: unknown): { size: number; x: number; y: number } | null {
  if (typeof look !== "object" || look === null || Array.isArray(look)) return null;
  const o = look as Record<string, unknown>;
  if (Object.keys(o).some((k) => k !== "size" && k !== "x" && k !== "y")) return null;
  const P = DECO_RANGE.calendar.stickerPct;
  const int = (n: unknown, lo: number, hi: number) => typeof n === "number" && Number.isInteger(n) && n >= lo && n <= hi;
  if (!int(o.size, P.min, P.max) || !int(o.x, 0, 100) || !int(o.y, 0, 100)) return null;
  return { size: o.size as number, x: o.x as number, y: o.y as number };
}

/* ── 디데이(모든 테마가 같이 — D3 6장) ───────────────── */

const L = WIDGET_CFG_LIMITS;

export function cleanDdayName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const n = cleanName(raw);
  return n && [...n].length <= L.ddayName ? n : null;
}
export function cleanDdayLine(raw: unknown): string | null {
  if (raw === undefined || raw === null) return "";
  if (typeof raw !== "string") return null;
  const n = cleanName(raw);
  return [...n].length <= L.ddayLine ? n : null;
}

export type DdayInput = { name?: unknown; since?: unknown; line?: unknown };

/** 새 디데이의 값 — 이름을 안 주면 "새 디데이" · 날짜를 안 주면 오늘(홈 시간대 — 문이 넘겨요) */
export function checkNewDday(input: unknown, today: string): { ok: true; value: Pick<DdayRow, "name" | "since" | "line"> } | Fail {
  const o = (input && typeof input === "object" ? input : {}) as DdayInput;
  const name = o.name === undefined ? "새 디데이" : cleanDdayName(o.name);
  const since = o.since === undefined ? today : isDate(o.since) ? o.since : null;
  const line = cleanDdayLine(o.line);
  if (!name) return invalid("name");
  if (!since) return invalid("since");
  if (line === null) return invalid("line");
  return { ok: true, value: { name, since, line } };
}

/** 디데이 고치기의 값(보내지 않은 칸은 그대로) */
export function checkDdayPatch(patch: unknown): { ok: true; next: Partial<Pick<DdayRow, "name" | "since" | "line">> } | Fail {
  if (!patch || typeof patch !== "object") return invalid("patch");
  const p = patch as DdayInput;
  const next: Partial<Pick<DdayRow, "name" | "since" | "line">> = {};
  if (p.name !== undefined) {
    const n = cleanDdayName(p.name);
    if (!n) return invalid("name");
    next.name = n;
  }
  if (p.since !== undefined) {
    if (!isDate(p.since)) return invalid("since");
    next.since = p.since;
  }
  if (p.line !== undefined) {
    const l = cleanDdayLine(p.line);
    if (l === null) return invalid("line");
    next.line = l;
  }
  return { ok: true, next };
}

/** D-day 위젯 설정에서 그 디데이를 뺀 모양(바뀔 것이 없으면 null) — 디데이를 지울 때 모든 D-day 위젯(휴지통의 위젯도)에 */
export function ddayCfgWithout(cfg: Record<string, unknown>, id: string): Record<string, unknown> | null {
  const c = readDday(cfg);
  if (c.show === null && !c.photo[id]) return null;
  if (c.show !== null && !c.show.includes(id) && !c.photo[id]) return null;
  const photo = { ...c.photo };
  delete photo[id];
  return { ...cfg, show: c.show === null ? null : c.show.filter((x) => x !== id), photo };
}

/** 디데이끼리의 차례(차례 번호 → 번호) */
export const byOrd = (a: { ord: number; id: string }, b: { ord: number; id: string }) => a.ord - b.ord || a.id.localeCompare(b.id);

/* ── 손님에게 보이기(홈 전체 스위치 둘 — D3 6장 · D4 5-5) ── */

export function checkGuestShow(input: unknown): { ok: true; dday?: boolean; calendar?: boolean } | Fail {
  if (!input || typeof input !== "object") return invalid("input");
  const o = input as { dday?: unknown; calendar?: unknown };
  if (o.dday !== undefined && typeof o.dday !== "boolean") return invalid("dday");
  if (o.calendar !== undefined && typeof o.calendar !== "boolean") return invalid("calendar");
  return { ok: true, ...(typeof o.dday === "boolean" ? { dday: o.dday } : {}), ...(typeof o.calendar === "boolean" ? { calendar: o.calendar } : {}) };
}
