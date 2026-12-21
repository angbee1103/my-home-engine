/**
 * 캘린더의 처음 모습(F17 ②) — 일정 색 넷 · 날짜 스티커 · 이달 메모 · 예시 일정(이름은 지어낸 것).
 *
 * - 날짜는 **이달 · 다음 달**로 잡아요(미리보기를 여는 날에 맞춰 — 처음 열었을 때 달력에 일정이 보이게).
 * - 일정 · 메모에는 표식 낱말(CANARY-)이 든 것이 있어요 — 손님 쪽에게 새면 시험이 잡아요(D7 2장 3번).
 * - 일정 색 넷과 이름은 시안 8-7의 예시(커뮤 · 마감 · 약속 · 기타).
 * (store.ts · seed.ts가 이 파일을 불러요 — 여기서는 store를 부르지 않아요)
 */

import { ymOf, ymParts } from "@/lib/widgets/calendarMath";
import { todayKey } from "@/lib/widgets/ddayMath";
import { CAL_COLORS_0 } from "../calendarInput";
import type { CalendarEventRow, CalendarMemoRow, CalendarStickerRow } from "../types";

/** 시안 8-7의 일정 색 넷과 이름(설치 · 서버와 같은 값 — lib/data/calendarInput.ts) */
export { CAL_COLORS_0 };

export type CalendarSeed = { events: CalendarEventRow[]; stickers: CalendarStickerRow[]; memos: CalendarMemoRow[] };

/**
 * people = 주인 · 공동 작성자 번호 · canary = 표식 낱말 만들기 · today = 홈 시간대의 오늘("YYYY-MM-DD").
 * 첫 두 일정(e-1 · e-2)은 F1부터 있던 줄이에요(이름에 표식 낱말).
 */
export function seedCalendar(people: { owner: string; co: string }, canary: () => string, today: string = todayKey(), now = new Date().toISOString()): CalendarSeed {
  const { y, m } = ymParts(today.slice(0, 7));
  const ym = ymOf(y, m);
  const next = ymOf(y, m + 1);
  const at = (mon: string, d: number) => `${mon}-${String(d).padStart(2, "0")}`;
  const ev = (id: string, name: string, start: string, end: string | null, color: number, alarm: CalendarEventRow["alarm"], by: string): CalendarEventRow => ({ id, name, start, end, color, alarm, by });
  const events: CalendarEventRow[] = [
    ev("e-1", `정기 모임 ${canary()}`, at(ym, 5), null, 0, "all", people.owner),
    ev("e-2", `여행 ${canary()}`, at(ym, 20), at(ym, 22), 1, "off", people.co),
    ev("e-3", "원고 마감", at(ym, 3), null, 1, "me", people.owner),
    ev("e-4", "그림 올리기", at(ym, 12), at(ym, 14), 3, "off", people.owner),
    ev("e-5", "합작 마감", at(ym, 27), null, 1, "me", people.owner),
    ev("e-6", "통화 약속", at(ym, 12), null, 2, "off", people.co),
    ev("e-7", "다음 달 세션", at(next, 6), null, 0, "all", people.owner),
  ];
  const stickers: CalendarStickerRow[] = [
    { date: at(ym, 5), sticker: "ring", size: 100, x: 50, y: 50 },
    { date: at(ym, 27), sticker: "heart", size: 140, x: 50, y: 50 },
    { date: at(ym, 3), sticker: "check", size: 100, x: 50, y: 50 },
  ];
  const memos: CalendarMemoRow[] = [{ month: ym, body: `이달에 할 것 — 합작 원고 마무리 ${canary()}`, updated_by: people.owner, updated_at: now }];
  return { events, stickers, memos };
}
