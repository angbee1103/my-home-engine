/**
 * 조건 엔진(W4-① · D6b 5-7 · D11 13-2 · 22장 E `check`) — 진입의 보이는 조건 · [조건] 블록 · 선택지의 보이는 조건이 **모두 이 함수 하나**를 지나요.
 * 뒤 묶음의 장소 · 핀 · 시설 · 퀘스트 · MPC도 같은 줄을 써요.
 *
 * - 조건 한 줄 = 무엇(열다섯 가지) · 이름(번호) · 상태(켜짐 / 꺼짐 …) 또는 비교(이상 / 같음 / 이하) · 값. 여러 줄이면 **모두** 맞아야 해요.
 * - 지금 실제로 따지는 것: 플래그 · 아이템 보유 · 화폐 · 스탯 · 상태스탯 · 특성 · 대화방 인원.
 *   일차 · 본 엔딩(W4-③). 시간대 · 방이 있는 장소(W5) · 시설 레벨(W7-②) · 펫(W7-④) · 유대(W7-⑤ — 이름 `room` = 같은 방의 다른 캐릭터들과의 유대 가운데 가장 높은 값).
 * - 본 엔딩 = 그 행동을 하는 캐릭터가 그 엔딩을 봤나(캐릭터가 없으면 안 맞음 — D11-W4-3 3장).
 * - 캐릭터를 보는 조건인데 캐릭터가 없으면(구경꾼 · GM이 누름) 좁은 쪽 = 안 맞음(D11-W0-4 4-3).
 * - 꺼진 시스템에 기대는 조건도 안 맞음(P15). DB도 시계도 몰라요 — 값은 넘겨받아요.
 */
import { BARS, type BarKey, type SysKey } from "../keys";
import { ENTRY_LIMITS as L } from "../limits";
import { facLv } from "./facLv";
import { alivePet } from "./lively";
import { bondTop } from "./bond";
import { scoreOf } from "./sheet";
import type { Kit, Sheet } from "./types";

/** 무엇(★ 배포 뒤 못 바꾸는 열쇠 — D6b 22장 C + D11 13-2의 trait · pet) */
export const COND_WHAT = ["flag", "day", "tz", "place", "room", "fac", "item", "coin", "stat", "bar", "bond", "quest", "end", "trait", "pet"] as const;
export type CondWhat = (typeof COND_WHAT)[number];
/** 조건 "유대"의 이름 값 — 같은 방의 누구와든(★ W7-⑤ · 다른 값이면 MPC 번호 = 호감도) */
export const BOND_ROOM = "room";
export const CMPS = ["ge", "eq", "le"] as const;
export type Cmp = (typeof CMPS)[number];
/** 상태: 플래그 켜짐 / 꺼짐 · 퀘스트 안 받음 / 받음 / 완료 · 펫 있음 / 없음 */
export const COND_STATES = ["on", "off", "none", "got", "done", "has", "no"] as const;
export type CondState = (typeof COND_STATES)[number];
/** 조건 한 줄 — at = 시설 레벨을 볼 장소(here = 그 일이 일어나는 방의 장소 · D11 8-6) */
export type Cond = { what: CondWhat; name: string; st: CondState | ""; cmp: Cmp; val: number; at?: string };

/** 상태로 보는 것 · 수를 견주는 것 · 이름(번호)을 고르는 것 */
const STATE_OF: Partial<Record<CondWhat, readonly CondState[]>> = { flag: ["on", "off"], quest: ["none", "got", "done"], pet: ["has", "no"] };
const CMP_OF: readonly CondWhat[] = ["day", "room", "fac", "item", "coin", "stat", "bar", "bond", "trait"];
const NAMED: readonly CondWhat[] = ["flag", "tz", "place", "fac", "item", "stat", "bar", "bond", "quest", "end", "trait"];
/** 캐릭터를 보는 조건 */
export const CHAR_CONDS: readonly CondWhat[] = ["item", "coin", "stat", "bar", "bond", "quest", "trait", "pet", "end"];
/** 그 조건이 기대는 시스템(꺼져 있으면 안 맞음 · 고르기에도 안 나와요) */
export const COND_SYS: Partial<Record<CondWhat, SysKey>> = { fac: "base", quest: "quest", end: "endings", pet: "pet" };
/** 지금 엔진이 실제로 따지는 것(나머지는 그 묶음 전까지 안 맞음) */
export const COND_NOW: readonly CondWhat[] = ["flag", "room", "item", "coin", "stat", "bar", "trait", "day", "end", "place", "tz", "bond", "quest", "fac", "pet"];

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const obj = (x: unknown): Record<string, unknown> | null => (x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : null);

/** 저장 · 붙여넣기 · 파일 · 백업에서 들어온 한 줄을 읽어요 — 틀리면 null(그 줄은 버려요) */
export function readCond(raw: unknown, /** 이름을 아직 안 고른 줄도(쓰다 만 [조건] 블록 — W9-④) */ open = false): Cond | null {
  const r = obj(raw);
  if (!r || !(COND_WHAT as readonly unknown[]).includes(r.what)) return null;
  const what = r.what as CondWhat;
  const name = typeof r.name === "string" ? r.name : "";
  const blank = open && name === "";
  if (NAMED.includes(what) && !ID.test(name) && !blank) return null;
  if (what === "pet" && name !== "" && !ID.test(name)) return null;
  const states = STATE_OF[what];
  const st = states ? (states.includes(r.st as CondState) ? (r.st as CondState) : null) : "";
  if (st === null) return null;
  const cmp = (CMPS as readonly unknown[]).includes(r.cmp) ? (r.cmp as Cmp) : "eq";
  const val = typeof r.val === "number" && Number.isInteger(r.val) && Math.abs(r.val) <= L.val ? r.val : CMP_OF.includes(what) ? null : 0;
  if (val === null) return null;
  if (what === "bar" && !blank && !(BARS as readonly string[]).includes(name)) return null;
  const at = what === "fac" ? (r.at === undefined || r.at === "here" ? "here" : ID.test(String(r.at)) ? String(r.at) : null) : undefined;
  if (at === null) return null;
  return { what, name: NAMED.includes(what) || what === "pet" ? name : "", st, cmp, val, ...(at ? { at } : {}) };
}
/** 이름(번호)을 골라야 하는데 아직 안 고른 줄(쓰다 만 [조건] 블록 — W9-④) */
export const condOpen = (c: Cond): boolean => NAMED.includes(c.what) && !c.name;
export const readConds = (raw: unknown, max: number = L.conds): Cond[] => (Array.isArray(raw) ? raw.slice(0, max).map((r) => readCond(r)).filter((c): c is Cond => c !== null) : []);

/** 조건이 보는 세상 — 부르는 쪽(서버 문 · 메모리)이 채워요 */
export type CondCtx = {
  /** 그 행동을 하는 캐릭터(없으면 null) */
  char: Sheet | null;
  /** 플래그가 켜져 있나 — 범위(세계 / 이 방 / 그 캐릭터)는 넘겨주는 쪽이 플래그 정의로 골라요 */
  flagOn: (flag: string, char: string | null) => boolean;
  /** 이 대화방에 든 캐릭터 수 */
  roomN: number;
  /** 켠 시스템 */
  sysOn: (k: SysKey) => boolean;
  /** mpc · loveW = 조건 "호감도"(W6-① — 없으면 MPC를 모름 → 안 맞음) · base = 조건 "시설 레벨"(W7-② — 없으면 모두 0) */
  kit: Pick<Kit, "rules" | "battle" | "mpc" | "loveW" | "base" | "live" | "bond">;
  /** 같은 방의 살아 있는 캐릭터들(조건 "유대"의 `room` — W7-⑤ · 없으면 안 맞음) */
  mates?: readonly string[];
  /** 세계의 일차(W4-③ — 없으면 1) · 그 캐릭터가 본 엔딩인가 */
  day?: number;
  seen?: (ending: string, char: string) => boolean;
  /** 지금 장소(그 방의 장소 번호 — 장소 없는 방이면 null · W5-①) · 그 장소가 든 지역(W5-② — 조건 "방이 있는 장소"에 지역을 고르면 그 지역 안 어디든 · D6c 5장) */
  place?: string | null;
  area?: string | null;
  /** 이 방의 지금 시간대 번호(W5-③-가 — 시간대를 끈 세계 · 모름 = null → 조건 "시간대"는 안 맞음) */
  tz?: number | null;
};

const cmpOk = (a: number, c: Cmp, b: number) => (c === "ge" ? a >= b : c === "le" ? a <= b : a === b);

/** 조건 한 줄이 지금 맞나 */
export function check1(c: Cond, x: CondCtx): boolean {
  const sys = COND_SYS[c.what];
  if (sys && !x.sysOn(sys)) return false;
  if (CHAR_CONDS.includes(c.what) && !x.char) return false;
  const s = x.char!;
  switch (c.what) {
    case "flag": {
      const on = x.flagOn(c.name, x.char?.id ?? null);
      return c.st === "off" ? !on : on;
    }
    case "room":
      return cmpOk(x.roomN, c.cmp, c.val);
    case "day":
      return cmpOk(x.day ?? 1, c.cmp, c.val);
    case "end":
      return x.seen?.(c.name, s.id) === true;
    case "tz":
      // 이 방의 시간대가 그 시간대인가(W5-③-가 — 시간대는 번호 글자 "0" · "1" …로 가리켜요 · 끈 세계는 안 맞음)
      return x.tz !== null && x.tz !== undefined && String(x.tz) === c.name;
    case "place":
      // 지금 이 방의 장소가 그곳인가(W5-① · 기획서 5장 "장소") — 지역을 고르면 그 지역 안 어디든(W5-② · D6c 5장)
      return x.place === c.name || (!!x.area && x.area === c.name);
    case "item":
      return cmpOk(s.bag.filter((b) => b.item === c.name).reduce((a, b) => a + b.n, 0), c.cmp, c.val);
    case "coin":
      return cmpOk(s.money, c.cmp, c.val);
    case "stat":
    case "trait":
      return cmpOk(scoreOf(s, x.kit, c.what, c.name), c.cmp, c.val);
    case "bar": {
      const bar = c.name as BarKey;
      return x.kit.rules.bars[bar]?.on === true && cmpOk(s.bars[bar], c.cmp, c.val);
    }
    case "bond": {
      // 호감도(W6-① — 이름 = MPC 번호): 호감도를 끈 세계 · MPC면 0으로 셈(Y91). `room`이면 캐릭터끼리의 유대(W7-⑤ — 같은 방에 다른 사람이 없거나 시스템을 끄면 안 맞음)
      if (c.name === BOND_ROOM) {
        const top = bondTop(s, x.mates ?? [], x.kit);
        return top !== null && cmpOk(top, c.cmp, c.val);
      }
      const m = x.kit.mpc?.(c.name);
      if (!m) return false;
      return cmpOk(x.kit.loveW !== false && m.loveOn ? (s.favor?.[m.id] ?? 0) : 0, c.cmp, c.val);
    }
    case "quest": {
      // 퀘스트 상태(W6-② · Y101) — 받음 = 지금 진행 중 · 완료 = 마지막이 완료(다시 받으면 받음) · 안 받음 = 나머지(포기 · 초대만 받음도)
      const st = s.quests?.[c.name]?.st;
      return c.st === "got" ? st === "got" : c.st === "done" ? st === "done" : st !== "got" && st !== "done";
    }
    case "fac":
      // 시설 레벨(W7-② · D11 8-6) — at: here = 지금 이 방의 장소(베이스캠프가 아니면 0) · 고른 베이스캠프. 거점을 끈 세계는 위에서 이미 안 맞음
      return cmpOk(facLv(x.kit, c.name, !c.at || c.at === "here" ? x.place : c.at), c.cmp, c.val);
    case "pet": {
      // 펫(W7-④ · D11 8-5) — 있음 / 없음 · 종류를 고르면 그 종류만(떠난 펫은 없는 것)
      const p = alivePet(s, x.kit);
      return (p !== null && (!c.name || p.pet === c.name)) === (c.st === "has");
    }
    default:
      return false;
  }
}
/** 여러 줄이면 모두 맞아야 해요(없으면 늘 맞음) */
export const check = (conds: readonly Cond[], x: CondCtx): boolean => conds.every((c) => check1(c, x));
