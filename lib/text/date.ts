/**
 * 날짜 · 시각 글 — 날짜는 홈의 시간대 하나로 세요(D8 6-4 · HOME_TZ).
 * 서버의 시계는 세계 표준시라 이 값을 안 두면 날짜가 아침 9시에 바뀌어요.
 * (홈마다의 시간대는 백엔드 때 홈 설정에서 와요 — 지금은 처음 값)
 */

import { HOME_TZ } from "@/lib/config/limits";

function parts(iso: string, tz: string = HOME_TZ.default): Record<string, string> | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const f = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  return Object.fromEntries(f.formatToParts(d).map((p) => [p.type, p.value]));
}

/** 목록의 날짜: 2026.11.24 (시안 2-1) */
export function listDate(iso: string): string {
  const p = parts(iso);
  return p ? `${p.year}.${p.month}.${p.day}` : "";
}

/** 짧은 날짜: 11.24 (시안 13-1의 잠금 줄 · 카드) */
export function shortDate(iso: string): string {
  const p = parts(iso);
  return p ? `${p.month}.${p.day}` : "";
}

/** 임시저장한 때: 11.28 23:40 (시안 2-5 · 6-5의 쓰던 글 줄) */
export function stampText(iso: string): string {
  const p = parts(iso);
  return p ? `${p.month}.${p.day} ${p.hour}:${p.minute}` : "";
}

/** 홈 시간대의 날짜 열쇠: 2026-11-24 (투두 완료 탭을 날짜별로 묶을 때 — F9) */
export function dayKey(iso: string): string {
  const p = parts(iso);
  return p ? `${p.year}-${p.month}-${p.day}` : "";
}

/** 두 자리 해 날짜: 26.11.24 (제어판 멤버 탭 "가입" — 시안 12-5) */
export function yyDate(iso: string): string {
  const p = parts(iso);
  return p ? `${(p.year ?? "").slice(2)}.${p.month}.${p.day}` : "";
}

/** 홈 시간대로 센 "며칠 전"(오늘 = 0) — 앞날이면 0 */
export function daysAgo(iso: string, now: Date = new Date()): number {
  const a = dayKey(iso);
  const b = dayKey(now.toISOString());
  if (!a || !b) return 0;
  const n = Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
  return Math.max(0, n);
}
