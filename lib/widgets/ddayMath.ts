/**
 * D-day 셈(F17 · 시안 8-5 · 8-6) — 며칠째인지 · 다음 기념일까지 며칠인지.
 *
 * - 날짜는 홈의 시간대(HOME_TZ) "YYYY-MM-DD"로만 셈해요(기기 시간대가 달라도 같은 날수 — 서버와 같게).
 * - 세는 법: 시작한 날을 1일로(from1) / 0일로. 아직 오지 않은 날은 "D-N"(세는 법과 상관없이 남은 날수).
 * - 숫자 모양: D+000(앞 글 · 기본 "D+") / 000일째.
 * - 다음 기념일: 100일 · 주년 / 100일마다 / 주년만 — 가장 가까운 것 하나(시안 그대로).
 */

import { dayKey } from "@/lib/text/date";

const DAY = 86400000;
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** "YYYY-MM-DD" → 그날 0시(UTC 기준 숫자 — 날수 빼기에만 써요) · 못 읽으면 null */
export function dayNum(s: string): number | null {
  const m = DATE.exec(s);
  if (!m) return null;
  const t = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const back = new Date(t);
  // 2월 30일처럼 없는 날은 거절
  if (back.getUTCFullYear() !== Number(m[1]) || back.getUTCMonth() !== Number(m[2]) - 1 || back.getUTCDate() !== Number(m[3])) return null;
  return t / DAY;
}

export const isDate = (s: unknown): s is string => typeof s === "string" && dayNum(s) !== null;

/** 홈 시간대의 오늘 */
export function todayKey(now: Date = new Date()): string {
  return dayKey(now.toISOString());
}

export type DdayCount = {
  ok: boolean;
  /** 아직 오지 않은 날 */
  future: boolean;
  /** 보이는 숫자(미래면 남은 날수) */
  num: number;
  /** "2025.03.14" */
  date: string;
  /** 다음 기념일 이름 · 남은 날수(없으면 null) */
  next: { name: string; left: number } | null;
};

export function countDday(since: string, opt: { from1: boolean; ann: "both" | "hund" | "year" }, today: string = todayKey()): DdayCount {
  const s = dayNum(since);
  const t = dayNum(today);
  if (s === null || t === null) return { ok: false, future: false, num: 0, date: "----.--.--", next: null };
  const diff = t - s;
  const date = since.replace(/-/g, ".");
  if (diff < 0) return { ok: true, future: true, num: -diff, date, next: null };
  const add = opt.from1 ? 1 : 0;
  const days = diff + add;
  const cands: { at: number; name: string }[] = [];
  if (opt.ann !== "year") {
    const at = (Math.floor(days / 100) + 1) * 100;
    cands.push({ at, name: `${at}일` });
  }
  if (opt.ann !== "hund") {
    const m = DATE.exec(since)!;
    for (let y = 1; y < 200; y++) {
      // 2월 29일에 시작했으면 그 해에 없으면 3월 1일(Date가 저절로 넘겨요)
      const at = Math.round(Date.UTC(Number(m[1]) + y, Number(m[2]) - 1, Number(m[3])) / DAY) - s + add;
      if (at > days) {
        cands.push({ at, name: `${y}주년` });
        break;
      }
    }
  }
  cands.sort((a, b) => a.at - b.at);
  const nx = cands[0];
  return { ok: true, future: false, num: days, date, next: nx ? { name: nx.name, left: nx.at - days } : null };
}
