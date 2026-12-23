/**
 * 편지의 설정과 도착 셈(W7-③ · 기획서 10장 "편지" · 시안 World-Set "편지 설정" · D11-W7-3 2장 · 3장). 화면 · 서버가 같은 함수를 써요.
 *
 * - ★ 열쇠(배포 뒤 못 바꿔요): 세계 규칙 `rules.letter` = when(now 바로 · min N분 뒤 · tz 다음 시간대 · pick 보내는 사람이 정함) · m(분) · att(물건 넣기 허용)
 * - "다음 시간대" = **편지를 보낸 방**의 시간대가 한 번 바뀔 때(그 방이 완료되거나 지워지면 바로 — D11-W7-3 6장 3번). 그 전에는 도착하는 때가 없어요(null).
 * - "보내는 사람이 정함"(확정 2026-12-23) = 쓸 때 [바로] 또는 실제 날짜 · 시각. 지난 때 · 30일 넘는 때는 못 골라요(Y126).
 */
import { DAY_EDGE, LETTER } from "./limits";

export const LETTER_WHEN = ["now", "min", "tz", "pick"] as const;
export type LetterWhen = (typeof LETTER_WHEN)[number];
export type LetterSet = { when: LetterWhen; m: number; att: boolean };
/** 새 세계의 처음 값 — 기획서대로 바로 · 물건 넣기 허용 */
export const LETTER_SET_0: LetterSet = { when: "now", m: LETTER.m0, att: true };

const obj = (x: unknown): Record<string, unknown> => (x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : {});
/** 저장 검사(화면 · 서버가 같은 함수) — 분은 다섯 분씩 */
export function checkLetterSet(raw: unknown): LetterSet | null {
  const r = obj(raw);
  const m = r.m;
  if (Object.keys(r).length !== 3 || typeof m !== "number" || !Number.isInteger(m) || m < LETTER.min.min || m > LETTER.min.max || m % LETTER.min.step !== 0) return null;
  if (!(LETTER_WHEN as readonly unknown[]).includes(r.when) || typeof r.att !== "boolean") return null;
  return { when: r.when as LetterWhen, m, att: r.att };
}
export const letterSetOf = (rules: unknown): LetterSet => checkLetterSet(obj(rules).letter) ?? LETTER_SET_0;

const MIN = 60_000;
/**
 * 도착하는 때(밀리초) — null = 다음 시간대를 기다림 · "bad" = 고를 수 없는 때.
 * pick은 "보내는 사람이 정함"인 세계에서만 봐요(다른 세계에서는 화면이 보낸 때를 무시 — Y126). 시간대를 끈 세계의 "다음 시간대"는 바로
 */
export function arriveOf(set: LetterSet, now: number, pick: number | null, tzOn: boolean): number | null | "bad" {
  switch (set.when) {
    case "min":
      return now + set.m * MIN;
    case "tz":
      return tzOn ? null : now;
    case "pick":
      if (pick === null) return now;
      return pick <= now || pick > now + LETTER.pickDays * 86_400_000 ? "bad" : pick;
    default:
      return now;
  }
}
/** 한국 시각으로 days일 뒤의 h시 mi분(밀리초) */
export function atClock(now: number, days: number, h: number, mi: number): number {
  const shift = DAY_EDGE.tz * 3_600_000;
  const day = Math.floor((now + shift) / 86_400_000);
  return (day + days) * 86_400_000 - shift + h * 3_600_000 + mi * MIN;
}
/** "HH:MM"이 다음에 오는 때([편지] 블록의 "정한 시각에") — 지금과 같은 분이면 내일 */
export function nextClock(now: number, hm: string): number {
  const [h, m] = hm.split(":").map(Number) as [number, number];
  const t = atClock(now, 0, h, m);
  return t > now ? t : atClock(now, 1, h, m);
}
export const isClock = (x: unknown): x is string => typeof x === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(x);
/** 퀘스트 보상 "나중에 편지"가 오는 때 — 실제 다음 날 아침(D11-W7-3 2장 ②) */
export const questLetterAt = (now: number): number => atClock(now, 1, LETTER.questHour, 0);
