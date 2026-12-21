/**
 * TRPG 세션 한 장의 자료(D5 7-7 · 15장 E `session` · 시안 9-1 · 9-2 · D4 4-7).
 *
 * `{ rule, card: { img, ar }, spoiler, dates: [{ d, min }], who: [], room: { name, url }, threads: [{ n, u }], memo, has_log, log_view }`
 * - 시나리오 제목은 글 제목(posts.title) · 태그는 글 태그(posts.tags — 룰과 따로 · 마음대로 씀).
 * - card.ar = 그림의 가로 ÷ 세로. 세션카드 그림은 **자르지 않고 원본 비율 그대로** 보여요(시안 9-1).
 * - dates = 플레이한 날마다 시간(분). 플레이 시간 = 그 합(정렬 "플레이 시간순"도 이 값 — 23 문서 10장 L에서 넘긴 칸 이름을 여기서 확정).
 * - has_log = 백업 로그가 있나 — **로그 가져오기(F14)만 켜요.** 세션 등록 · 편집 창은 이 값을 못 바꿔요(문이 그대로 둬요).
 * - log_view = 로그 보기의 처음 모습(F14) — F13은 읽지도 고치지도 않고 그대로 둬요.
 *
 * readSession = 너그럽게 읽기(옛 자료 · 모르는 값은 처음 값) / checkSession = 문이 쓰기 전에 엄하게 보기.
 */

import { SESSION_AR, SESSION_LIMITS } from "@/lib/config/limits";
import { toImageRef, type ImageRef } from "@/lib/media/refs";
import { isLogFrom, type LogFrom } from "./log";
import { checkLink, type Check } from "./validate";

export type SessionDate = { d: string; min: number };
export type SessionLink = { n: string; u: string };

export type SessionData = {
  v: 1;
  rule: string;
  card: { img: ImageRef | null; ar: number };
  spoiler: boolean;
  dates: SessionDate[];
  who: string[];
  room: { name: string; url: string };
  threads: SessionLink[];
  memo: string;
  has_log: boolean;
  /** 로그 보기의 처음 모습(F14 — lib/data/log.ts의 LogView · 로그 가져오기만 바꿔요) */
  log_view?: unknown;
  /** 로그를 어디서 가져왔나(F14 — ccfolia · roll20 · paste · 로그 보기 머리의 한 줄 · 로그 가져오기만 바꿔요) */
  log_from?: LogFrom;
};

export const sessionDefaults = (): SessionData => ({
  v: 1,
  rule: "",
  card: { img: null, ar: SESSION_AR.default },
  spoiler: false,
  dates: [],
  who: [],
  room: { name: "", url: "" },
  threads: [],
  memo: "",
  has_log: false,
});

const len = (s: string) => [...s].length;
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const clip = (v: unknown, max: number) => [...str(v).replace(/[\r\n]+/g, " ")].slice(0, max).join("");
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** "YYYY-MM-DD"이고 달력에 있는 날인가 */
export function isDay(v: unknown): v is string {
  if (typeof v !== "string" || !DATE.test(v)) return false;
  const [y, m, d] = v.split("-").map(Number) as [number, number, number];
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

export function clampAr(v: unknown): number {
  const n = typeof v === "number" && Number.isFinite(v) && v > 0 ? v : SESSION_AR.default;
  return Math.round(Math.min(SESSION_AR.max, Math.max(SESSION_AR.min, n)) * 1e4) / 1e4;
}

function readDates(raw: unknown): SessionDate[] {
  if (!Array.isArray(raw)) return [];
  const out: SessionDate[] = [];
  for (const x of raw.slice(0, SESSION_LIMITS.dates)) {
    const o = (x ?? {}) as { d?: unknown; min?: unknown };
    if (!isDay(o.d)) continue;
    const min = typeof o.min === "number" && Number.isFinite(o.min) ? Math.round(o.min) : 0;
    out.push({ d: o.d, min: Math.min(SESSION_LIMITS.dayMin, Math.max(0, min)) });
  }
  return out.sort((a, b) => a.d.localeCompare(b.d));
}

/** 이 홈에서 열어도 되는 주소(https만 — 그 밖은 빈 값으로 읽어요) */
function safeUrl(v: unknown): string {
  const c = checkLink(v);
  return c.ok && len(c.value) <= SESSION_LIMITS.url ? c.value : "";
}

/** 너그럽게 읽기 — 화면 · 정렬 · 찾기가 써요 */
export function readSession(raw: unknown): SessionData {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const card = (o.card && typeof o.card === "object" ? o.card : {}) as { img?: unknown; ar?: unknown };
  const room = (o.room && typeof o.room === "object" ? o.room : {}) as { name?: unknown; url?: unknown };
  const who = Array.isArray(o.who) ? o.who.map((w) => clip(w, SESSION_LIMITS.field).trim()).filter(Boolean).slice(0, SESSION_LIMITS.who) : [];
  const threads = Array.isArray(o.threads)
    ? o.threads
        .map((t) => (t && typeof t === "object" ? (t as { n?: unknown; u?: unknown }) : {}))
        .map((t) => ({ n: clip(t.n, SESSION_LIMITS.field).trim(), u: safeUrl(t.u) }))
        .filter((t) => t.u)
        .slice(0, SESSION_LIMITS.threads)
    : [];
  const out: SessionData = {
    v: 1,
    rule: clip(o.rule, SESSION_LIMITS.rule).trim(),
    card: { img: toImageRef(card.img), ar: clampAr(card.ar) },
    spoiler: o.spoiler === true,
    dates: readDates(o.dates),
    who,
    room: { name: clip(room.name, SESSION_LIMITS.field).trim(), url: safeUrl(room.url) },
    threads,
    memo: [...str(o.memo)].slice(0, SESSION_LIMITS.memo).join(""),
    has_log: o.has_log === true,
  };
  if (o.log_view !== undefined) out.log_view = o.log_view;
  if (isLogFrom(o.log_from)) out.log_from = o.log_from;
  return out;
}

/** 플레이 시간(분) = 날짜마다 시간의 합 */
export function playMinutes(raw: unknown): number {
  return readSession(raw).dates.reduce((sum, x) => sum + x.min, 0);
}

/** 처음 플레이한 날(목록의 날짜 · 최신순은 올린 날이에요) */
export function firstDay(s: SessionData): string | null {
  return s.dates[0]?.d ?? null;
}

/** 찾기용 글 — 시나리오 제목 · 룰 · 참여자 · 태그(시안 9-1 "시나리오·참여자·태그 검색" · 메모는 정보창에만이라 빼요) */
export function sessionSearchText(title: string, s: SessionData, tags: string[]): string {
  return [title, s.rule, ...s.who, ...tags].filter(Boolean).join(" ");
}

/** 이 세션이 붙인 그림(문이 "이 글의 것 또는 내가 올린 것"인지 봐요 — X1-15) */
export function sessionRefs(s: SessionData): ImageRef[] {
  return s.card.img ? [s.card.img] : [];
}

/**
 * 엄하게 보기(올리기 · 고치기) — 틀린 칸이 있으면 그 칸 이름으로 거절해요.
 * has_log · log_view · log_from은 받지 않아요(문이 옛 값을 그대로 둬요 — 로그 가져오기만 바꿔요).
 */
export function checkSession(raw: unknown): Check<Omit<SessionData, "has_log" | "log_view" | "log_from">> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, field: "session" };
  const o = raw as Record<string, unknown>;

  const rule = o.rule === undefined ? "" : o.rule;
  if (typeof rule !== "string" || len(rule.trim()) > SESSION_LIMITS.rule || /[\r\n]/.test(rule)) return { ok: false, field: "rule" };

  const card = (o.card ?? {}) as { img?: unknown; ar?: unknown };
  if (typeof card !== "object") return { ok: false, field: "card" };
  const img = card.img === null || card.img === undefined ? null : toImageRef(card.img);
  if (card.img !== null && card.img !== undefined && !img) return { ok: false, field: "card" };
  if (card.ar !== undefined && (typeof card.ar !== "number" || !Number.isFinite(card.ar) || card.ar <= 0)) return { ok: false, field: "card" };

  // 플레이한 날 — 하나 이상 · 날짜와 시간이 맞아야(시안 9-1 "플레이한 날짜와 시간을 하나 이상 써 주세요")
  if (!Array.isArray(o.dates) || o.dates.length === 0 || o.dates.length > SESSION_LIMITS.dates) return { ok: false, field: "dates" };
  const dates: SessionDate[] = [];
  for (const x of o.dates) {
    const r = (x ?? {}) as { d?: unknown; min?: unknown };
    if (!isDay(r.d) || typeof r.min !== "number" || !Number.isInteger(r.min) || r.min < 1 || r.min > SESSION_LIMITS.dayMin) return { ok: false, field: "dates" };
    dates.push({ d: r.d, min: r.min });
  }
  dates.sort((a, b) => a.d.localeCompare(b.d));

  const whoRaw = o.who === undefined ? [] : o.who;
  if (!Array.isArray(whoRaw) || whoRaw.length > SESSION_LIMITS.who) return { ok: false, field: "who" };
  const who: string[] = [];
  for (const w of whoRaw) {
    if (typeof w !== "string") return { ok: false, field: "who" };
    const v = w.trim();
    if (!v) continue;
    if (len(v) > SESSION_LIMITS.field || /[\r\n]/.test(v)) return { ok: false, field: "who" };
    if (!who.includes(v)) who.push(v);
  }

  const roomRaw = (o.room ?? {}) as { name?: unknown; url?: unknown };
  const roomName = roomRaw.name === undefined ? "" : roomRaw.name;
  const roomUrl = roomRaw.url === undefined ? "" : roomRaw.url;
  if (typeof roomName !== "string" || len(roomName.trim()) > SESSION_LIMITS.field) return { ok: false, field: "room" };
  if (typeof roomUrl !== "string") return { ok: false, field: "room" };
  let url = "";
  if (roomUrl.trim()) {
    const c = checkLink(roomUrl);
    if (!c.ok || len(c.value) > SESSION_LIMITS.url) return { ok: false, field: "room" };
    url = c.value;
  }

  const thRaw = o.threads === undefined ? [] : o.threads;
  if (!Array.isArray(thRaw) || thRaw.length > SESSION_LIMITS.threads) return { ok: false, field: "threads" };
  const threads: SessionLink[] = [];
  for (const t of thRaw) {
    const r = (t ?? {}) as { n?: unknown; u?: unknown };
    const n = r.n === undefined ? "" : r.n;
    if (typeof n !== "string" || typeof r.u !== "string" || len(n.trim()) > SESSION_LIMITS.field) return { ok: false, field: "threads" };
    if (!r.u.trim()) continue; // 주소가 빈 줄은 빼요(시안 — 빈 줄은 저장하지 않음)
    const c = checkLink(r.u);
    if (!c.ok || len(c.value) > SESSION_LIMITS.url) return { ok: false, field: "threads" };
    threads.push({ n: n.trim(), u: c.value });
  }

  const memo = o.memo === undefined ? "" : o.memo;
  if (typeof memo !== "string" || len(memo) > SESSION_LIMITS.memo) return { ok: false, field: "memo" };

  return {
    ok: true,
    value: {
      v: 1,
      rule: rule.trim(),
      card: { img, ar: clampAr(card.ar) },
      spoiler: o.spoiler === true,
      dates,
      who,
      room: { name: roomName.trim(), url },
      threads,
      memo,
    },
  };
}
