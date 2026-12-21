/**
 * 캘린더 셈(F17 ② · 시안 8-7) — 달의 칸 · 공휴일 · 디데이 기념일 · 기간 일정.
 *
 * - 날짜는 모두 홈 시간대의 "YYYY-MM-DD" 글자로만 다뤄요(기기 시간대가 달라도 같은 칸 — D-day 셈과 같은 생각).
 *   요일은 날짜 글자에서 바로 셈해요(UTC 날수 — 시간대와 상관없음).
 * - 공휴일은 holidays.ts(양력 고정 + 음력 날짜 표 + 선거일 · 임시공휴일 + 대체공휴일 규칙 — 확인 23-F17b 6장).
 * - 디데이 기념일은 시안 그대로 "시작한 날 = 1일"로 세어 100일마다 · 해마다(같은 달 같은 날)에 들어가요.
 */

import { dayNum } from "./ddayMath";

const DAY = 86400000;
const pad = (n: number) => String(n).padStart(2, "0");

/** 공휴일은 해마다 표 + 대체공휴일 규칙(holidays.ts · 확인 2026-12-05 "(나) 표 미리 넣기") */
export { holidayOf, holidaysOf } from "./holidays";

/** "YYYY-MM"(m은 0부터) */
export const ymOf = (y: number, m: number) => {
  const t = new Date(Date.UTC(y, m, 1));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}`;
};
export const ymParts = (ym: string) => ({ y: Number(ym.slice(0, 4)), m: Number(ym.slice(5, 7)) - 1 });
export const addMonths = (ym: string, d: number) => {
  const { y, m } = ymParts(ym);
  return ymOf(y, m + d);
};

/** 요일(0 = 일요일) */
export function dowOf(dk: string): number {
  const n = dayNum(dk);
  return n === null ? 0 : (((n + 4) % 7) + 7) % 7; // 1970-01-01은 목요일
}

export type DayCell = { dk: string; d: number; inMonth: boolean; dow: number };

/** 한 달의 칸(주마다 일곱 칸 · 앞뒤 달의 날짜도 채움) — ws = 주 시작(0 일요일 · 1 월요일) */
export function monthWeeks(ym: string, ws: 0 | 1): DayCell[][] {
  const { y, m } = ymParts(ym);
  const first = Date.UTC(y, m, 1) / DAY;
  const days = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const off = (((first + 4) % 7) - ws + 7) % 7;
  const rows = Math.ceil((off + days) / 7);
  const out: DayCell[][] = [];
  for (let r = 0; r < rows; r++) {
    const row: DayCell[] = [];
    for (let c = 0; c < 7; c++) {
      const n = first + r * 7 + c - off;
      const t = new Date(n * DAY);
      const dk = `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
      row.push({ dk, d: t.getUTCDate(), inMonth: t.getUTCMonth() === m, dow: (((n + 4) % 7) + 7) % 7 });
    }
    out.push(row);
  }
  return out;
}

/** 요일 이름을 주 시작에 맞춰 돌림 */
export const rotate = <T,>(list: readonly T[], ws: 0 | 1): T[] => [...list.slice(ws), ...list.slice(0, ws)];

/** 그달에 드는 디데이 기념일(시작한 날 = 1일 · 100일마다 · 해마다) */
export function anniversariesIn(ym: string, ddays: readonly { name: string; since: string }[]): { date: string; name: string }[] {
  const { y, m } = ymParts(ym);
  const from = Date.UTC(y, m, 1) / DAY;
  const to = Date.UTC(y, m + 1, 0) / DAY;
  const out: { date: string; name: string }[] = [];
  for (const q of ddays) {
    const s = dayNum(q.since);
    if (s === null) continue;
    // 100일마다(n = 날수 + 1)
    const k0 = Math.max(1, Math.ceil((from - s + 1) / 100));
    for (let k = k0; s + k * 100 - 1 <= to; k++) {
      const n = s + k * 100 - 1;
      if (n >= from) out.push({ date: keyOf(n), name: `${q.name} ${k * 100}일` });
    }
    // 해마다(같은 달 같은 날 · 2월 29일은 없는 해에 안 들어감)
    const sm = Number(q.since.slice(5, 7)) - 1;
    const sd = Number(q.since.slice(8, 10));
    const sy = Number(q.since.slice(0, 4));
    if (sm === m && y > sy) {
      const t = Date.UTC(y, m, sd) / DAY;
      if (t >= from && t <= to) out.push({ date: keyOf(t), name: `${q.name} ${y - sy}주년` });
    }
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

function keyOf(n: number): string {
  const t = new Date(n * DAY);
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** 기간 일정이 그날에 드는가(끝나는 날이 없으면 하루만) */
export const onDay = (e: { start: string; end: string | null }, dk: string) => e.start <= dk && dk <= (e.end ?? e.start);

/** 그달에 걸친 일정인가 */
export const inMonth = (e: { start: string; end: string | null }, ym: string) => e.start.slice(0, 7) <= ym && (e.end ?? e.start).slice(0, 7) >= ym;

/** 기간 일정의 날수(시작 · 끝 포함) */
export function spanDays(start: string, end: string | null): number {
  const a = dayNum(start);
  const b = end ? dayNum(end) : a;
  return a === null || b === null ? 1 : b - a + 1;
}

/** "11.18 ~ 11.20" */
export const rangeText = (start: string, end: string | null) => (end ? `${Number(start.slice(5, 7))}.${Number(start.slice(8))} ~ ${Number(end.slice(5, 7))}.${Number(end.slice(8))}` : "");

/** "앨범에서 달마다": 볼 수 있는 사진을 달마다 하나씩 돌려 써요(위젯 · 설정 › 사진이 같은 사진을 보게 한 곳에서) */
export function monthPic<T>(pics: readonly T[], ym: string): T | null {
  if (!pics.length) return null;
  const { y, m } = ymParts(ym);
  return pics[(((y * 12 + m) % pics.length) + pics.length) % pics.length]!;
}
