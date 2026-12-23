/**
 * 퀘스트 · 교육(목록 "퀘스트" · "교육 · 훈련" — W6-② · 기획서 9 · 10장 · 시안 11-3 `KD.qs` · `KD.tr` · D11-W6-2 3장). 서버(블록 엔진 · 문)와 연습실이 같은 모양을 써요.
 *
 * - ★ 열쇠는 시안의 칸 이름 그대로예요(배포 뒤 못 바꿔요).
 *   퀘스트: n · d · from(mpc · board · block) · mpc · board · conds · goals[{ k, x, c, t }] · rewI[{ i, c }] · rewC · rewL[{ m, v }] · rewB · rewE · letter · letT · lfrom(편지를 보낸 MPC — W7-③ · 비우면 그 퀘스트를 준 MPC나 퀘스트 이름) · rep(once · again · daily) · retake · invite
 *   교육: n · say · stat · amt · conds · coin · item · itemN · chk(no · yes) · cs · cv · day
 * - 완수 조건 `k`: give 건네기(x = 아이템) · kill 처치(x = 적 — W8-①부터 셈) · place 장소 가기(x = 장소 · 지역) · flag 플래그(x = 플래그) · roll 판정 성공(x = 스탯).
 *   `t` = 보일 글(D11-W6-2 6장 2번 — 플래그 이름은 참여자에게 안 보내서). 비우면 종류마다 정해진 글.
 * - 틀린 줄은 버리고 범위를 넘는 수는 잘라요(저장 · 붙여넣기 · 세계관 파일 · 백업 어디서 와도 같은 함수).
 */
import { readEffects } from "./engine/blocks";
import { readConds, type Cond } from "./engine/cond";
import type { Effect } from "./engine/types";
import { QUEST as Q, TRAIN as T } from "./limits";
import { lineText } from "./text-clean";

export const QUEST_FROM = ["mpc", "board", "block"] as const;
export const GOAL_KINDS = ["give", "kill", "place", "flag", "roll"] as const;
export const QUEST_REP = ["once", "again", "daily"] as const;
export type GoalKind = (typeof GOAL_KINDS)[number];
export type Goal = { k: GoalKind; x: string; c: number; t: string };
export type QuestDef = {
  id: string; n: string; d: string;
  from: (typeof QUEST_FROM)[number]; mpc: string; board: string;
  conds: Cond[]; goals: Goal[];
  rewI: { i: string; c: number }[]; rewC: number; rewL: { m: string; v: number }[]; rewB: number; rewE: Effect[]; letter: boolean; letT: string; lfrom: string;
  rep: (typeof QUEST_REP)[number]; retake: boolean; invite: boolean;
  /** 목록에서 숨김(새로 못 받고 · 이미 받은 사람은 끝까지 — D11-W6-2 6장 9번) */
  hidden: boolean;
};
export type TrainDef = {
  id: string; n: string; say: string; stat: string; amt: number; conds: Cond[];
  coin: number; item: string; itemN: number; chk: "no" | "yes"; cs: string; cv: number; day: number;
};

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const obj = (x: unknown): Record<string, unknown> => (x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : {});
const rows = (x: unknown, max: number): Record<string, unknown>[] => (Array.isArray(x) ? x.slice(0, max).map(obj) : []);
const id = (x: unknown): string => (typeof x === "string" && ID.test(x) ? x : "");
const one = <T extends string>(x: unknown, list: readonly T[], d: T): T => ((list as readonly unknown[]).includes(x) ? (x as T) : d);
const int = (x: unknown, r: { min: number; max: number }, d: number): number => {
  const n = typeof x === "string" && x.trim() !== "" ? Number(x) : x;
  return typeof n === "number" && Number.isFinite(n) ? Math.min(r.max, Math.max(r.min, Math.round(n))) : d;
};
const text = (x: unknown, max: number): string => (typeof x === "string" ? (lineText(x, max) ?? lineText(x.slice(0, max), max) ?? "") : "");
const body = (x: unknown, max: number): string => (typeof x === "string" ? [...x].slice(0, max).join("") : "");

/** 저장된 퀘스트 하나를 읽어요(목록 줄의 번호 · 이름 + data) */
export function readQuest(qid: string, name: string, raw: unknown, hidden = false): QuestDef {
  const d = obj(raw);
  const goals: Goal[] = [];
  for (const g of rows(d.goals, Q.goals)) {
    const k = one(g.k, ["", ...GOAL_KINDS] as const, "");
    const x = id(g.x);
    // 같은 것을 두 번 적은 줄은 처음 것만(진행도의 열쇠가 "종류:무엇"이라서)
    if (!k || !x || goals.some((y) => y.k === k && y.x === x)) continue;
    goals.push({ k, x, c: k === "give" || k === "kill" ? int(g.c, Q.goalN, 1) : 1, t: text(g.t, Q.goalT) });
  }
  return {
    id: qid, n: text(name, Q.name), d: body(d.d, Q.desc),
    from: one(d.from, QUEST_FROM, "block"), mpc: d.from === "mpc" ? id(d.mpc) : "", board: d.from === "board" ? id(d.board) : "",
    conds: readConds(d.conds, Q.conds), goals,
    rewI: rows(d.rewI, Q.items).flatMap((r) => (id(r.i) ? [{ i: id(r.i), c: int(r.c, Q.itemN, 1) }] : [])),
    rewC: int(d.rewC, Q.coin, 0), rewL: rows(d.rewL, Q.love).flatMap((r) => (id(r.m) ? [{ m: id(r.m), v: int(r.v, Q.loveV, Q.loveV.min) }] : [])),
    rewB: int(d.rewB, Q.bond, 0), rewE: readEffects(d.rewE), letter: d.letter === true, letT: body(d.letT, Q.letT), lfrom: id(d.lfrom),
    rep: one(d.rep, QUEST_REP, "once"), retake: d.retake !== false, invite: d.invite !== false, hidden,
  };
}
/** 저장된 교육 하나를 읽어요 — 오르는 스탯이 없으면 못 쓰는 교육(stat 빈 글) */
export function readTrain(tid: string, name: string, raw: unknown): TrainDef {
  const d = obj(raw);
  const item = id(d.item);
  return {
    id: tid, n: text(name, T.name), say: text(d.say, T.say), stat: id(d.stat), amt: int(d.amt, T.amt, 1), conds: readConds(d.conds, T.conds),
    coin: int(d.coin, T.coin, 0), item, itemN: item ? int(d.itemN, T.itemN, 1) : 0, chk: d.chk === "yes" ? "yes" : "no", cs: id(d.cs), cv: int(d.cv, T.cv, 10), day: int(d.day, T.day, 1),
  };
}
