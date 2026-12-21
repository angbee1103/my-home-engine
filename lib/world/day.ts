/**
 * 세계의 일차(W4-③ · 기획서 "같은 날 더 정한 것" · 09 6번 확정 · 시안 World-Set "시간") — 일차는 세계 전체에 하나예요.
 * 세계 설정 › 시간: 일차 표시 `dayOn`(처음 값 켬) · 표기 `dayFmt`(1일차 / DAY 1 / 직접 — `dayOwn`의 N 자리에 숫자) ·
 * 시간대 `tzOn`(처음 값 끔 — 기획서 1장) · 시간대 이름 `tzN`(2 ~ 6개 · 6자 — W5-③-가).
 * 시간대는 **방마다**예요(기획서 F장). 방의 지금 시간대는 번호(0부터)로 적고, 조건 · 진입 · 배경은 그 번호를 글자로 가리켜요("0" · "1" …).
 * 시간대가 한 바퀴 돌아도 일차는 그대로예요(확정 2026-12-20 · D11-W5-3 2장 ①).
 * 서버(엔진의 알림 줄) · 화면(머리줄 칩 · 일차 띠) · 세계 설정이 같은 함수를 써요.
 */
import { withJosa, type JosaPair } from "@/lib/text/josa";
import { FLOW, TIME } from "./limits";

/** 표기(★ 시안 `W0.dayFmt`의 값): 1일차 / DAY 1 / 직접 */
export const DAY_FMTS = ["n", "day", "own"] as const;
export type DayFmt = (typeof DAY_FMTS)[number];
export type DayRules = { dayOn: boolean; dayFmt: DayFmt; dayOwn: string; tzOn: boolean; tzN: string[] };
export const DAY_RULES_0: DayRules = { dayOn: true, dayFmt: "n", dayOwn: "제N막", tzOn: false, tzN: ["낮", "밤"] };

const CTRL = /[\u0000-\u001f\u007f\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g;
/** 세계 규칙 묶음에서 일차 칸 셋을 읽어요(없거나 틀리면 처음 값) */
export function readDayRules(rules: unknown): DayRules {
  const r = rules && typeof rules === "object" ? (rules as Record<string, unknown>) : {};
  const own = typeof r.dayOwn === "string" ? r.dayOwn.replace(CTRL, "").trim().slice(0, FLOW.dayOwn) : "";
  const tzN = tzNames(r.tzN);
  return {
    dayOn: r.dayOn !== false,
    dayFmt: (DAY_FMTS as readonly unknown[]).includes(r.dayFmt) ? (r.dayFmt as DayFmt) : "n",
    dayOwn: own.includes("N") ? own : DAY_RULES_0.dayOwn,
    tzOn: r.tzOn === true && tzN !== null,
    tzN: tzN ?? DAY_RULES_0.tzN,
  };
}
/** 시간대 이름 목록 — 2 ~ 6개 · 이름마다 1 ~ 6자(다듬은 뒤) · 틀리면 null(빈 이름은 시안 "이름이 빈 시간대가 있어요") */
function tzNames(raw: unknown): string[] | null {
  if (!Array.isArray(raw) || raw.length < TIME.tz.min || raw.length > TIME.tz.max) return null;
  const out: string[] = [];
  for (const x of raw) {
    if (typeof x !== "string" || new RegExp(CTRL.source).test(x)) return null;
    const t = x.trim();
    if (!t || [...t].length > TIME.tzName) return null;
    out.push(t);
  }
  return out;
}
/** 시간대 하나의 이름(번호 → 이름) — 시간대를 끈 세계 · 없는 번호는 빈 글 */
export const tzName = (r: Pick<DayRules, "tzOn" | "tzN">, i: number): string => (r.tzOn ? (r.tzN[i] ?? "") : "");
/** 방의 시간대 번호를 지금 규칙에 맞게(개수보다 크면 첫 시간대 — 백업 되돌리기 · 옛 값) */
export const tzFit = (r: Pick<DayRules, "tzN">, i: number): number => (Number.isInteger(i) && i >= 0 && i < r.tzN.length ? i : 0);
/** 다음 시간대(마지막 다음은 다시 첫 시간대 — 일차는 그대로) */
export const tzNext = (r: Pick<DayRules, "tzN">, i: number): number => (tzFit(r, i) + 1) % r.tzN.length;
/** 조건 · 진입 · 배경이 가리키는 시간대 글자("0" · "1" …) → 번호. 틀리면 null */
export const tzOf = (r: Pick<DayRules, "tzN">, key: string): number | null => (/^[0-9]$/.test(key) && Number(key) < r.tzN.length ? Number(key) : null);
/** 직접 쓴 표기가 저장해도 되는 모양인가(N이 있어야 해요 — 시안 "직접 쓴 일차 표기에 N을 넣어 주세요") */
export const dayOwnOk = (s: string): boolean => s.trim().length > 0 && s.trim().length <= FLOW.dayOwn && s.includes("N");

/** 일차 하나를 표기대로 — "3일차" / "DAY 3" / "제3막" */
export function dayLabel(r: DayRules, n: number): string {
  if (r.dayFmt === "day") return `DAY ${n}`;
  if (r.dayFmt === "own") return r.dayOwn.replace(/N/g, String(n));
  return `${n}일차`;
}
/**
 * 일차 +1의 알림 줄 — GM이 쓴 문구가 있으면 {일차}를 표기로 바꿔 넣고({시간대}는 시간대가 생기는 W5-③ 전까지 빈 글),
 * 없으면 〈2일차가 시작됐어요〉 · 일차 표시를 끈 세계는 〈다음 날이 됐어요〉(D11-W4-3 6장 11번).
 */
export function dayLine(r: DayRules, n: number, msg: string, tz = ""): string {
  const label = dayLabel(r, n);
  if (msg.trim()) return fillTime(msg, r.dayOn ? label : "", tz) || (r.dayOn ? `${withJosa(label, "이/가")} 시작됐어요` : "다음 날이 됐어요");
  return r.dayOn ? `${withJosa(label, "이/가")} 시작됐어요` : "다음 날이 됐어요";
}

/**
 * 문구의 {일차} · {시간대} 바로 뒤에 붙은 조사 — 채운 값의 받침에 맞게 다시 붙여요(D11-W5-3 14장 ① — "{시간대}이 되었다."가 "오후이 되었다."로 나오던 것).
 * 긴 것부터 · 뒤에 한글이 이어지면 조사로 안 봐요("{시간대}에는"은 그대로). 틀린 모양("이가")도 받아 줘요.
 */
const JOSA_AFTER: [RegExp, JosaPair][] = [
  [/^(?:\(이\)가|이\/가|이가)/, "이/가"],
  [/^(?:\(을\)를|을\/를)/, "을/를"],
  [/^(?:\(은\)는|은\/는)/, "은/는"],
  [/^(?:\(으\)로|으로\/로)/, "으로/로"],
  [/^와\/과/, "와/과"],
  [/^(?:이에요|예요)/, "이에요/예요"],
  [/^(?:이라고|라고)/, "이라고/라고"],
  [/^(?:이랑|랑)/, "이랑/랑"],
  [/^(?:이나|나)/, "이나/나"],
  [/^(?:으로|로)/, "으로/로"],
  [/^[이가]/, "이/가"],
  [/^[을를]/, "을/를"],
  [/^[은는]/, "은/는"],
  [/^[와과]/, "와/과"],
  [/^[아야]/, "아/야"],
];
function fillOne(msg: string, token: string, value: string): string {
  let out = "";
  let rest = msg;
  for (let at = rest.indexOf(token); at >= 0; at = rest.indexOf(token)) {
    out += rest.slice(0, at);
    rest = rest.slice(at + token.length);
    let pair: JosaPair | null = null;
    for (const [re, p] of JOSA_AFTER) {
      const m = re.exec(rest);
      if (m && !/^[가-힣]/.test(rest.slice(m[0].length))) {
        pair = p;
        rest = rest.slice(m[0].length);
        break;
      }
    }
    // 빈 값(일차를 끈 세계)이면 조사도 같이 비워요
    out += pair && value ? withJosa(value, pair) : value;
  }
  return out + rest;
}
/** 알림 문구의 {일차} · {시간대}를 채워요(뒤의 조사는 값에 맞게 · 빈 값이면 그 자리를 비우고 빈칸을 하나로) */
export const fillTime = (msg: string, day: string, tz: string): string => fillOne(fillOne(msg, "{일차}", day), "{시간대}", tz).replace(/\s{2,}/g, " ").trim();
/**
 * 방의 시간대가 바뀐 줄 — GM이 쓴 문구가 있으면 {시간대} · {일차}를 채우고, 없으면 〈이 방이 밤이 됐어요.〉
 * (시안의 괄호 "(일차는 그대로 3일차)"는 진행 중인 방의 안내 글이라 빼요 — D11-W5-3 3장)
 */
export function tzLine(r: DayRules, day: number, tz: number, msg: string): string {
  const name = tzName(r, tz);
  if (msg.trim()) {
    const t = fillTime(msg, r.dayOn ? dayLabel(r, day) : "", name);
    if (t) return t;
  }
  return `이 방이 ${withJosa(name, "이/가")} 됐어요.`;
}

/** 세계 설정 › 시간의 칸(★ 시안 `W0` 열쇠) — 규칙 묶음(w_world_private.rules)에 적어요 */
export const DAY_KEYS = ["dayOn", "dayFmt", "dayOwn", "tzOn", "tzN"] as const;
export type DayKey = (typeof DAY_KEYS)[number];
/** 칸 하나의 값 검사(세계 설정 저장 · Y63) — 직접 쓴 표기는 N이 있어야 해요 */
export function checkDay<K extends DayKey>(k: K, raw: unknown): { value: DayRules[K] } | null {
  if (k === "dayOn" || k === "tzOn") return typeof raw === "boolean" ? { value: raw as DayRules[K] } : null;
  if (k === "tzN") {
    const v = tzNames(raw);
    return v ? { value: v as DayRules[K] } : null;
  }
  if (k === "dayFmt") return (DAY_FMTS as readonly unknown[]).includes(raw) ? { value: raw as DayRules[K] } : null;
  if (typeof raw !== "string" || new RegExp(CTRL.source).test(raw)) return null;
  const t = raw.trim();
  return dayOwnOk(t) ? { value: t as DayRules[K] } : null;
}
