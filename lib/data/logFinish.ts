/**
 * 로그 가져오기 [끝내기]가 받는 값의 검사(F14 · D8 7-5) — 가짜 문(lib/data/fake/log.ts)과 서버 문(lib/server/doors/logs.ts)이 같이 써요
 * (25 문서 7장 1번 "규칙을 두 번 쓰지 않아요" · 백엔드 B9에서 가짜 문 안에 있던 것을 옮김 — 차례 · 칸 이름 그대로).
 *
 * 차례: 화자(목록 · 수 · 한 사람씩 · 겹친 이름) → 기억할 화자 → 잊을 화자 → 처음 모습 → 어디서 가져왔나 → 날짜별 플레이 시간 → 글 모양 기억.
 * 틀리면 그 칸 이름(speakers · 화자 칸 이름 · remember · forget · view · from · dates · remember_style).
 */

import { LOG_LIMITS, SESSION_LIMITS } from "@/lib/config/limits";
import { checkSpeaker, checkView, isLogFrom, readView, type LogFrom, type LogSpeaker, type LogView } from "./log";
import { isDay, type SessionData } from "./trpg";
import type { Check } from "./validate";

export type LogFinishInput = {
  speakers?: unknown;
  /** "다음 로그에도 기억"을 켠 화자 이름 */
  remember?: unknown;
  /** 기억해 둔 것을 끈 화자 이름 — 게시판의 기억(얼굴까지)을 지워요(2026-12-15 · 없는 이름은 그냥 지나감) */
  forget?: unknown;
  view?: unknown;
  from?: unknown;
  /** 세션 카드의 날짜별 플레이 시간에 채우기(켰을 때만 — 없으면 그대로) */
  dates?: unknown;
  /** 이 글 모양을 이 게시판의 다음 로그에도(true = 기억 · false = 잊기 · 없으면 그대로) — 내 것만 */
  remember_style?: unknown;
};

export type LogFinish = {
  speakers: LogSpeaker[];
  remember: Set<string>;
  forget: string[];
  view: LogView;
  from: LogFrom | undefined;
  dates: { d: string; min: number }[] | null;
  style: boolean | undefined;
};

export function checkDates(raw: unknown): { d: string; min: number }[] | null {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > SESSION_LIMITS.dates) return null;
  const out: { d: string; min: number }[] = [];
  for (const x of raw) {
    const r = (x ?? {}) as { d?: unknown; min?: unknown };
    if (!isDay(r.d) || typeof r.min !== "number" || !Number.isInteger(r.min) || r.min < 1 || r.min > SESSION_LIMITS.dayMin) return null;
    if (out.some((y) => y.d === r.d)) return null;
    out.push({ d: r.d, min: r.min });
  }
  return out.sort((a, b) => a.d.localeCompare(b.d));
}

/** [끝내기]의 값 — old = 지금 세션 묶음(보내지 않은 처음 모습 · 어디서는 그대로) */
export function checkFinishInput(input: LogFinishInput | null | undefined, old: Pick<SessionData, "log_view" | "log_from">): Check<LogFinish> {
  const i = (input && typeof input === "object" ? input : {}) as LogFinishInput;
  const spRaw = i.speakers ?? [];
  if (!Array.isArray(spRaw) || spRaw.length > LOG_LIMITS.speakers) return { ok: false, field: "speakers" };
  const speakers: LogSpeaker[] = [];
  for (const x of spRaw) {
    const c = checkSpeaker(x);
    if (!c.ok) return { ok: false, field: c.field };
    if (speakers.some((s) => s.name === c.value.name)) return { ok: false, field: "speakers" };
    speakers.push(c.value);
  }
  const remRaw = i.remember ?? [];
  if (!Array.isArray(remRaw) || !remRaw.every((n) => typeof n === "string" && speakers.some((s) => s.name === n))) return { ok: false, field: "remember" };
  const fgRaw = i.forget ?? [];
  if (!Array.isArray(fgRaw) || fgRaw.length > LOG_LIMITS.speakers || !fgRaw.every((n) => typeof n === "string" && n.length > 0 && n.length <= LOG_LIMITS.name && !remRaw.includes(n))) return { ok: false, field: "forget" };
  const view = i.view === undefined ? { ok: true as const, value: readView(old.log_view) } : checkView(i.view);
  if (!view.ok) return { ok: false, field: view.field };
  const from: LogFrom | undefined = i.from === undefined ? old.log_from : isLogFrom(i.from) ? i.from : undefined;
  if (i.from !== undefined && !from) return { ok: false, field: "from" };
  const dates = i.dates === undefined || i.dates === null ? null : checkDates(i.dates);
  if (i.dates !== undefined && i.dates !== null && !dates) return { ok: false, field: "dates" };
  const style = i.remember_style;
  if (style !== undefined && typeof style !== "boolean") return { ok: false, field: "remember_style" };
  return { ok: true, value: { speakers, remember: new Set(remRaw as string[]), forget: [...new Set(fgRaw as string[])], view: view.value, from, dates, style } };
}
