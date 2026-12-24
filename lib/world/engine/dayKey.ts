/** 오늘(하루가 바뀌는 시각 · 한국 시각 — 세계 설정 › 채우는 시각 · 처음 값 새벽 5시 · W5-③-가) — "하루 N번"의 열쇠에 붙어요 */
import { DAY_EDGE } from "../limits";

export const dayKey = (now: number, h: number = DAY_EDGE.hour): string => new Date(now + (DAY_EDGE.tz - h) * 3_600_000).toISOString().slice(0, 10);
