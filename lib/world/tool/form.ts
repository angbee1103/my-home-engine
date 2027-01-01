/**
 * GM 도구가 주고받는 모양(W9-⑤ · 시안 11-7 · D11 11장 · D11-W9-5) — 화면과 문이 같이 써요. DB도 시계도 몰라요.
 *
 * - **바꿀 것 하나 = 값 하나**(ToolPut): 무엇을(k) · 누구 또는 어느 방의(at) · 그 가운데 무엇(x) · 화면이 본 값(was) → 바꿀 값(to).
 *   was를 같이 보내서, 그사이 값이 바뀌었으면 아무것도 적용하지 않고 지금 값을 돌려줘요(R62 · R63).
 * - 아이템은 **주기만** 있어요(빼는 길 없음 — 확정 2026-12-03 · Y14). 그래서 was가 없고(0) to = 줄 개수예요.
 */
import type { BarKey, FlagScope } from "../keys";
import { BARS } from "../keys";
import { FLOW, LOCK_MAX, TOOL } from "../limits";
import { lineText } from "../text-clean";
import { ACTS } from "../engine/effects";

/** ★ 손댄 기록에 적는 이름이라 배포 뒤 바꾸지 않아요 */
export const CHAR_TOOLS = ["bar", "gauge", "ail", "mut", "mad", "life", "stat", "trait", "coin", "item", "act", "favor", "bond", "quest", "pet", "petk"] as const;
export const TOOL_KINDS = [...CHAR_TOOLS, "flag", "cnt", "day", "tz"] as const;
export type ToolKind = (typeof TOOL_KINDS)[number];
export type ToolVal = number | string | boolean;
/**
 * k마다의 값: bar · gauge · stat · trait · coin · favor · bond · pet(체력) · day · tz = 수 / ail(걸림) · mad(있음 — 빼기만) · flag(켜짐) · life(살아 있음 — 부활만) = 참 · 거짓 /
 * mut = 남은 유예(시간 · 0 = 변이 풀기) / act · cnt = 쓴 수(0 = 모두 돌려주기) / quest = none · got · done · quit / petk = 펫의 번호(빈 글 = 없음) / item = 줄 개수(g = 등급)
 * at: 캐릭터 · 방의 번호(세계의 것이면 빈 글) — bond는 번호가 앞선 사람 · x는 상대
 */
export type ToolPut = { k: ToolKind; at: string; x: string; was: ToolVal; to: ToolVal; g?: number | null };
export const MANY_WHAT = ["item", "coin", "bar", "act"] as const;
/** 한꺼번에 주기 한 줄 — how = 고른 방식(기록의 글에) · chars = 화면이 보여 준 받을 사람 · n = 더할 양(act는 안 써요 — 가득) */
export type ToolMany = { how: "all" | "room" | "pick"; room: string; chars: string[]; what: (typeof MANY_WHAT)[number]; x: string; g: number | null; n: number };
export type ToolSave = { puts: ToolPut[]; many: ToolMany[]; why: string; tell: boolean };

/** 못 고치는 까닭 */
export type ToolWhy = "gone" | "dead" | "alive" | "battle" | "full" | "range" | "off" | "pet";
export type ToolSaved =
  | { saved: true; n: number; /** 한꺼번에 주기에서 빠진 사람 */ skip: { n: string; why: ToolWhy }[]; /** 알림을 받은 주인 수 */ told: number }
  | { saved: false; /** 그사이 바뀐 값(열쇠 → 지금 값) */ moved: { key: string; now: ToolVal }[]; stuck: { key: string; why: ToolWhy }[] };

export const keyOf = (p: Pick<ToolPut, "k" | "at" | "x"> & { g?: number | null }): string => `${p.k}|${p.at}|${p.x}${p.g === undefined || p.g === null ? "" : `|${p.g}`}`;
/** 줄이 없을 때의 값 */
export const none = (k: ToolKind): ToolVal => (k === "quest" ? "none" : k === "petk" ? "" : k === "ail" || k === "mad" || k === "flag" || k === "life" ? false : 0);
/** 전투를 멈춰야 고칠 수 있는 것(Y211) */
export const inFight = (k: ToolKind): boolean => ["bar", "gauge", "ail", "mut", "mad", "life", "stat", "trait"].includes(k);
/** 사망한 캐릭터에게도 되는 것 */
export const onDead = (k: ToolKind): boolean => ["life", "flag", "cnt", "coin", "item"].includes(k);
/** 기록에서 되돌릴 수 있는 것 — 값이 하나인 것만(준 아이템 · 부활 · 펫 · 일차의 일은 되돌릴 값이 아니에요) */
export const undoable = (k: ToolKind): boolean => !["item", "life", "petk", "mad", "day"].includes(k);
export const QUEST_ST = ["none", "got", "done", "quit"] as const;

type Raw = Record<string, unknown>;
const obj = (x: unknown): Raw => (x && typeof x === "object" && !Array.isArray(x) ? (x as Raw) : {});
const ID = /^[A-Za-z0-9_-]{1,120}$/;
/** 횟수 기록의 열쇠(진입의 것만 — e:진입:…) */
const CNT = /^e:[A-Za-z0-9_-]{1,120}:(?:w|r:[A-Za-z0-9_-]{1,120}|c:[A-Za-z0-9_-]{1,120})(?::d{1,2}:[0-9-]{1,12})?$/;
const int = (v: unknown, a: number, b: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= a && v <= b;
const BIG = 10_000_000;

/** 그 칸의 값으로 쓸 수 있는 꼴인가(끝값은 세계 설정을 아는 곳이 다시 봐요 — apply.ts) */
function fits(k: ToolKind, v: unknown, was: boolean): v is ToolVal {
  switch (k) {
    case "ail":
    case "flag":
      return typeof v === "boolean";
    case "mad":
      return v === was; // 있음 → 없음만
    case "life":
      return v === !was; // 사망 → 삶만
    case "quest":
      return (QUEST_ST as readonly unknown[]).includes(v);
    case "petk":
      return v === "" || (typeof v === "string" && ID.test(v));
    case "item":
      return was ? v === 0 : int(v, TOOL.give.min, TOOL.give.max);
    case "day":
      return int(v, 1, FLOW.time.dayMax);
    default:
      return int(v, 0, BIG);
  }
}
function readPut(raw: unknown): ToolPut | null {
  const r = obj(raw);
  const k = r.k as ToolKind;
  if (!(TOOL_KINDS as readonly unknown[]).includes(k) || typeof r.at !== "string" || typeof r.x !== "string" || !fits(k, r.was, true) || !fits(k, r.to, false) || r.was === r.to) return null;
  const world = k === "day" || (k === "flag" && r.at === "") || (k === "cnt" && r.at === "");
  if (world ? r.at !== "" : !ID.test(r.at)) return null;
  const bare = k === "day" || k === "tz" || k === "mut" || k === "life" || k === "coin" || k === "pet" || k === "petk";
  if (bare ? r.x !== "" : k === "cnt" ? !CNT.test(r.x) : !ID.test(r.x)) return null;
  if (k === "bar" && !(BARS as readonly unknown[]).includes(r.x)) return null;
  if (k === "act" && !(ACTS as readonly unknown[]).includes(r.x)) return null;
  if (k === "bond" && !(r.at < r.x)) return null;
  // 횟수의 열쇠에 적힌 주인(w · r:방 · c:캐릭터)과 at이 같아야 해요
  if (k === "cnt" && (r.x.split(":")[2] === "w" ? "" : r.x.split(":")[3]) !== r.at) return null;
  if (k !== "item") return { k, at: r.at, x: r.x, was: r.was as ToolVal, to: r.to as ToolVal };
  const g = r.g ?? null;
  return g === null || int(g, 0, 4) ? { k, at: r.at, x: r.x, was: 0, to: r.to as number, g: g as number | null } : null;
}
function readMany(raw: unknown): ToolMany | null {
  const r = obj(raw);
  const what = r.what as ToolMany["what"];
  const chars = Array.isArray(r.chars) && r.chars.length >= 1 && r.chars.length <= Math.min(TOOL.chars, LOCK_MAX.chars) && r.chars.every((c) => typeof c === "string" && ID.test(c)) ? [...new Set(r.chars as string[])] : null;
  if (!chars || !["all", "room", "pick"].includes(r.how as string) || !(MANY_WHAT as readonly unknown[]).includes(what)) return null;
  const g = r.g ?? null;
  const x = typeof r.x === "string" ? r.x : "";
  const ok =
    what === "item" ? ID.test(x) && int(r.n, TOOL.give.min, TOOL.give.max) && (g === null || int(g, 0, 4))
    : what === "bar" ? (BARS as readonly unknown[]).includes(x) && int(r.n, -100, 100) && r.n !== 0
    : what === "coin" ? x === "" && int(r.n, -TOOL.coin, TOOL.coin) && r.n !== 0
    : x === "" || (ACTS as readonly unknown[]).includes(x);
  const room = r.how === "room" && typeof r.room === "string" && ID.test(r.room) ? r.room : "";
  return ok ? { how: r.how as ToolMany["how"], room, chars, what, x, g: what === "item" ? (g as number | null) : null, n: what === "act" ? 0 : (r.n as number) } : null;
}
/** 보낸 것 통째 — 하나라도 틀리면 null(Y209) */
export function readTool(raw: unknown): ToolSave | null {
  const r = obj(raw);
  if (!Array.isArray(r.puts) || !Array.isArray(r.many) || r.puts.length > TOOL.puts || r.many.length > TOOL.many || r.puts.length + r.many.length === 0) return null;
  const puts = r.puts.map(readPut);
  const many = r.many.map(readMany);
  const why = lineText(r.why ?? "", TOOL.why);
  if (why === null || puts.some((p) => !p) || many.some((m) => !m)) return null;
  const list = puts as ToolPut[];
  return new Set(list.map(keyOf)).size === list.length ? { puts: list, many: many as ToolMany[], why, tell: r.tell !== false } : null;
}

/* ── 화면이 받는 것(모두 GM 쪽에게만) ── */

export type Named = { id: string; n: string };
export type ToolBase = {
  /** 캐릭터(승인된 · 주인이 있는 것 — 사망한 사람도) · 열린 대화방 */
  chars: (Named & { by: string; dead: boolean })[];
  rooms: (Named & { place: string; chars: string[] })[];
  /** 지금 규칙 — 켠 것만 */
  bars: { k: BarKey; n: string; /** 끝에 닿으면 */ end: string }[];
  stats: Named[]; traits: Named[]; total: number; coin: string; bag: number; revive: number;
  gauges: Named[]; ails: Named[]; mads: Named[];
  items: (Named & { cat: string; /** 등급마다 효과가 다른 것 — 등급의 수 */ g?: number })[];
  grades: string[];
  mpcs: (Named & { st: { n: string; a: number }[] })[];
  bond: { n: string; max: number; st: { n: string; at: number }[] } | null;
  quests: Named[] | null;
  pets: (Named & { hp: number })[] | null;
  acts: { k: string; n: string; max: number }[];
  flags: (Named & { scope: FlagScope })[];
  entries: Named[];
  tz: string[];
  /** 메뉴줄에 보일 것 */
  day: number; logs: number;
};
/** 캐릭터 한 명 — vals = 지금 값(열쇠 → 값 · 없으면 none()) */
export type ToolChar = {
  id: string; n: string; by: string; dead: boolean;
  vals: Record<string, ToolVal>;
  room: Named | null;
  /** 싸우는 중인 방 — block = 멈출 때 보낼 블록 */
  fight: (Named & { block: string; paused: boolean }) | null;
  bag: { id: string; n: string; sub: string; c: number }[];
  used: number;
  claims: { n: string; c: number }[];
};
/** 한꺼번에 주기의 미리보기가 쓰는 겉 */
export type ToolLine = { id: string; dead: boolean; fight: boolean; coin: number; bars: Partial<Record<BarKey, number>>; free: number; has: Record<string, number> };
export type ToolFight = { room: string; n: string; block: string; round: number; paused: boolean; spar: boolean; /** 남은 시간(밀리초 — 멈췄을 때) */ left: number | null; ends: string | null; max: number; foes: { id: string; n: string; hp: number; max: number; ch: boolean }[] };
export type ToolWorld = {
  day: number; rooms: (Named & { place: string; tz: number; people: number })[];
  /** 켜진 플래그의 열쇠(flag|방|플래그) · 쓴 횟수(cnt|방|열쇠) */
  vals: Record<string, ToolVal>;
  fights: ToolFight[]; timers: (Named & { label: string; ends: string })[];
  hunt: boolean; huntOn: boolean;
};
/** 적용하지 않고 바로 하는 것 */
export type ToolFix = { t: "battle"; foes?: Record<string, number>; round?: number; /** 초 */ left?: number } | { t: "timer"; secs: number };

/* ── 손댄 기록 · 점검 ── */
export const LOG_FLT = ["all", "char", "world", "etc"] as const;
export type LogFlt = (typeof LOG_FLT)[number];
export type ToolLog = { id: string; at: string; by: string | null; flt: Exclude<LogFlt, "all">; text: string; why: string; told: boolean; /** 되돌릴 것(값이 하나인 것만) */ back: Omit<ToolPut, "was"> | null };
export type ToolLogs = { rows: ToolLog[]; n: number; page: number; pages: number };
export type RecentRow = { at: string; by: string | null; k: string; what: string[] };
export type CheckRow = { at: "list" | "place" | "entry"; kind: string; id: string; n: string; why: string; /** bad 고칠 것 · ask 확인할 것 · draft 덜 채움 */ st: "bad" | "ask" | "draft" };
export type ToolCheck = { rows: CheckRow[]; /** 종류마다 모두 몇 개 */ n: Record<CheckRow["at"], { bad: number; ask: number; draft: number }> };
