/**
 * 퀘스트의 셈(W6-② · 기획서 9장 · E장 · D11-W6-2 6장) — 받을 수 있나 · 진행도 · 물건 잠금 · 게시판에 뜨는 것. 한 벌(Sheet)만 읽고 바꿔요.
 * 서버의 문과 블록 엔진 · 연습실 · 시험이 같은 함수를 써요. 화면이 보낸 진행도는 안 받아요(Y95).
 */
import type { BoardDef } from "../items";
import type { Goal, QuestDef } from "../quests";
import { check, type CondCtx } from "./cond";
import type { Kit, QRow, Sheet } from "./types";

export const QROW_0: QRow = { st: "none", prog: [], n: 0, day: "", via: "give", inv: null, at: 0, team: "" };
export const rowOf = (s: Pick<Sheet, "quests">, q: string): QRow => s.quests?.[q] ?? QROW_0;
export const setRow = (s: Sheet, q: string, r: QRow): Sheet => ({ ...s, quests: { ...(s.quests ?? {}), [q]: r } });
export const goalKey = (g: Pick<Goal, "k" | "x">): string => `${g.k}:${g.x}`;
/** 지금 진행 중인 퀘스트(정의를 아는 것만) */
export const activeOf = (s: Pick<Sheet, "quests">, kit: Pick<Kit, "quest">): QuestDef[] =>
  Object.entries(s.quests ?? {}).flatMap(([id, r]) => { const q = r.st === "got" ? kit.quest?.(id) : undefined; return q ? [q] : []; });

/* ── 물건 잠금 ── */

/** 가방에 풀려 있는 그 물건의 수(장착 중 · 걸어 둔 교환이 잠근 것 빼고) */
export const openItem = (s: Pick<Sheet, "bag" | "held">, item: string): number => s.bag.filter((b) => b.item === item && b.slot === null).reduce((a, b) => a + Math.max(0, b.n - (s.held[b.id] ?? 0)), 0);
/** 진행 중인 퀘스트가 잠근 그 물건의 수 — 완수 조건 "건네기"의 수를 모두 더한 것(D11-W6-2 2장 ③) · 퀘스트를 끈 세계는 0 */
export const questNeed = (s: Pick<Sheet, "quests">, item: string, kit: Pick<Kit, "quest" | "questOn">): number =>
  kit.questOn === false ? 0 : activeOf(s, kit).reduce((a, q) => a + q.goals.filter((g) => g.k === "give" && g.x === item).reduce((x, g) => x + g.c, 0), 0);
/** 값 · 재료 · 씨앗으로 쓸 수 있는 그 물건의 수 — 장착 중 · 걸어 둔 교환 · 퀘스트가 잠근 만큼은 빼요(교육의 값 · 제작 · 심기 — Y99 · Y111) */
export const payable = (s: Sheet, item: string, kit: Pick<Kit, "quest" | "questOn">): number => Math.max(0, openItem(s, item) - questNeed(s, item, kit));
/**
 * 그 줄에서 남에게 넘기거나 버릴 수 있는 개수(버리기 · 주기 · 교환 · 팔기 · 선물이 모두 이 함수 하나 — Y96). 쓰기 · 장착은 안 막아요.
 * 퀘스트는 물건의 **수**를 잠그니까, 여러 줄로 나뉘어 있으면 다 합쳐서 필요한 만큼만 남으면 돼요
 */
export function moveFree(s: Sheet, row: string, kit: Pick<Kit, "quest" | "questOn">): number {
  const b = s.bag.find((x) => x.id === row);
  if (!b) return 0;
  const own = Math.max(0, b.n - (s.held[row] ?? 0));
  const need = questNeed(s, b.item, kit);
  return need ? Math.min(own, Math.max(0, openItem(s, b.item) - need)) : own;
}
/** 그 물건을 잠근 퀘스트의 이름(주인 · GM 쪽의 가방에만) */
export const lockedBy = (s: Pick<Sheet, "quests">, item: string, kit: Pick<Kit, "quest" | "questOn">): string[] =>
  kit.questOn === false ? [] : activeOf(s, kit).filter((q) => q.goals.some((g) => g.k === "give" && g.x === item)).map((q) => q.n);

/* ── 받기 ── */

export type TakeWhy = "quest_gone" | "quest_have" | "quest_once" | "quest_quit" | "quest_day";
/** 내 기록 때문에 못 받나(이미 받음 · 한 번짜리를 끝냄 · 포기한 뒤 다시 못 받음 · 오늘 이미 함) — 초대받을 때도 같은 셈 */
export function rowWhy(q: QuestDef, r: QRow, today: string): Exclude<TakeWhy, "quest_gone"> | null {
  if (r.st === "got") return "quest_have";
  if (q.rep === "once" && r.n > 0) return "quest_once";
  if (r.st === "quit" && !q.retake) return "quest_quit";
  if (q.rep === "daily" && r.n > 0 && r.day === today) return "quest_day";
  return null;
}
/** 지금 받을 수 있나 — 받는 조건이 안 맞으면 없는 퀘스트와 같은 답(D11-W6-2 2장 ① · Y93). 완수 조건이 하나도 없는 퀘스트는 아직 못 받는 것이에요 */
export function takeWhy(q: QuestDef | undefined, s: Sheet, x: CondCtx, today: string): TakeWhy | null {
  if (!q || q.hidden || !q.goals.length || !check(q.conds, { ...x, char: s })) return "quest_gone";
  return rowWhy(q, rowOf(s, q.id), today);
}
/** 받아요 — 진행도는 처음부터(받을 때 이미 그 장소면 부르는 쪽이 markPlace로 바로 채워요) */
export const startQuest = (s: Sheet, q: QuestDef, via: QRow["via"], now: number, team = ""): Sheet => setRow(s, q.id, { ...rowOf(s, q.id), st: "got", prog: [], via, inv: null, at: now, team });

/* ── 같이 하는 사람(D11-W6-2 11장) ── */

/**
 * 그 퀘스트를 같이 하는 사람들 — 나 먼저, 그다음은 받은 차례. 살아 있고 진행 중인 사람만.
 * all = 판에 실은 한 벌들(다른 방에 있는 같이 하는 사람도 서버가 같이 실어요). 혼자거나 진행 중이 아니면 나만
 */
export function teamOf(all: Iterable<Sheet>, q: string, me: Sheet): Sheet[] {
  const r = rowOf(me, q);
  if (r.st !== "got" || !r.team) return [me];
  const at = (s: Sheet) => rowOf(s, q);
  const mates = [...all].filter((s) => s.id !== me.id && s.alive && at(s).st === "got" && at(s).team === r.team);
  return [me, ...mates.sort((a, b) => at(a).at - at(b).at || (a.id < b.id ? -1 : 1))];
}

/* ── 진행도 ── */

function mark(s: Sheet, kit: Pick<Kit, "quest" | "questOn">, hit: (g: Goal) => boolean): Sheet {
  if (kit.questOn === false || !s.quests) return s;
  let out = s;
  for (const q of activeOf(s, kit)) {
    const r = rowOf(out, q.id);
    const add = q.goals.filter((g) => hit(g) && !r.prog.includes(goalKey(g))).map(goalKey);
    // GM이 그사이 완수 조건을 바꿨으면 없어진 조건의 자취는 같이 치워요
    if (add.length) out = setRow(out, q.id, { ...r, prog: [...r.prog.filter((k) => q.goals.some((g) => goalKey(g) === (KILL.exec(k)?.[1] ?? k))), ...add] });
  }
  return out;
}
/** 그 장소에 왔어요(area = 그 장소가 든 지역 — 지역을 고른 조건은 그 안 어디든) */
export const markPlace = (s: Sheet, kit: Pick<Kit, "quest" | "questOn">, place: string | null, area: string | null): Sheet =>
  place ? mark(s, kit, (g) => g.k === "place" && (g.x === place || g.x === area)) : s;
/** 그 스탯의 판정에 성공했어요(숨긴 판정은 안 세요 — 진행도로 결과가 새지 않게 · D11-W6-2 6장 10번) */
export const markRoll = (s: Sheet, kit: Pick<Kit, "quest" | "questOn">, stat: string): Sheet => (stat ? mark(s, kit, (g) => g.k === "roll" && g.x === stat) : s);

/** 처치한 수(W8-①-나) — 진행도에 "kill:적--수" 한 칸으로(적 번호 뒤 빼기 둘) */
const KILL = /^(kill:.+)--([0-9]{1,5})$/;
const killsIn = (prog: readonly string[], key: string): number => prog.reduce((a, p) => { const m = KILL.exec(p); return m && m[1] === key ? Math.max(a, Number(m[2])) : a; }, 0);
/** 이긴 전투의 적들(적 번호 → 수) — 그 적을 처치하는 조건마다 더해요. 조건의 수를 넘으면 거기까지 */
export function markKill(s: Sheet, kit: Pick<Kit, "quest" | "questOn">, kills: ReadonlyMap<string, number>): Sheet {
  if (kit.questOn === false || !s.quests) return s;
  let out = s;
  for (const q of activeOf(s, kit)) {
    const r = rowOf(out, q.id);
    let prog = [...r.prog];
    for (const x of new Set(q.goals.flatMap((g) => (g.k === "kill" && kills.has(g.x) ? [g.x] : [])))) {
      const key = goalKey({ k: "kill", x });
      const need = Math.max(...q.goals.filter((g) => g.k === "kill" && g.x === x).map((g) => g.c));
      const n = Math.min(need, killsIn(prog, key) + kills.get(x)!);
      prog = [...prog.filter((p) => KILL.exec(p)?.[1] !== key), `${key}--${n}`];
    }
    if (prog.length !== r.prog.length || prog.some((p, i) => p !== r.prog[i])) out = setRow(out, q.id, { ...r, prog });
  }
  return out;
}

/** 진행도를 볼 때 필요한 것 — 플래그가 켜져 있나 · 지금 있는 장소 · 그 지역 */
export type GoalCtx = { flagOn: (flag: string, char: string | null) => boolean; place: string | null; area: string | null };
export type GoalNow = { g: Goal; have: number; need: number };
/**
 * 완수 조건마다 지금 얼마나 — 건네기 · 플래그는 지금 셈 · 장소 · 판정 · 처치는 받은 뒤에 한 것.
 * team = 같이 하는 사람들(나 포함 — teamOf): 건네기는 모두의 것을 더하고, 나머지는 한 명이라도 했으면 채운 것(D11-W6-2 11장)
 */
export function goalsNow(q: QuestDef, s: Sheet, x: GoalCtx, team: readonly Sheet[] = [s]): GoalNow[] {
  return q.goals.map((g) => {
    const done = team.some((t) => rowOf(t, q.id).prog.includes(goalKey(g)));
    const have =
      g.k === "give" ? Math.min(g.c, team.reduce((a, t) => a + openItem(t, g.x), 0))
      : g.k === "flag" ? Number(team.some((t) => x.flagOn(g.x, t.id)))
      : g.k === "place" ? Number(done || g.x === x.place || (x.area !== null && g.x === x.area))
      : g.k === "roll" ? Number(done)
      : Math.min(g.c, Math.max(0, ...team.map((t) => killsIn(rowOf(t, q.id).prog, goalKey(g)))));
    return { g, have, need: g.c };
  });
}
export const allMet = (list: readonly GoalNow[]): boolean => list.length > 0 && list.every((x) => x.have >= x.need);

/** 가방에 풀려 있는 그 물건을 n개까지 빼요 — 걸어 둔 교환 · 장착한 것은 안 건드려요 · 반쯤 쓴 것부터(교육의 값도 같은 함수) */
export function takeOpen(s: Sheet, item: string, n: number): Sheet {
  let left = n;
  const less = new Map<string, number>();
  for (const b of s.bag.filter((x) => x.item === item && x.slot === null).sort((x, y) => (x.left ?? Infinity) - (y.left ?? Infinity) || (x.grade ?? -1) - (y.grade ?? -1) || x.ord - y.ord)) {
    const got = Math.min(left, Math.max(0, b.n - (s.held[b.id] ?? 0)));
    if (got > 0) less.set(b.id, b.n - got);
    left -= got;
  }
  return less.size ? { ...s, bag: s.bag.flatMap((b) => (!less.has(b.id) ? [b] : less.get(b.id)! > 0 ? [{ ...b, n: less.get(b.id)! }] : [])) } : s;
}
/** 건네기 물건을 빼요 — 앞사람(완료를 누른 사람)의 것부터 필요한 만큼만 · 다 합쳐도 모자라면 가진 만큼(완료 처리 블록) */
export function payGoals(team: readonly Sheet[], q: QuestDef): Sheet[] {
  let out = [...team];
  for (const g of q.goals) {
    if (g.k !== "give") continue;
    let left = g.c;
    out = out.map((s) => {
      const n = Math.min(left, openItem(s, g.x));
      left -= n;
      return n > 0 ? takeOpen(s, g.x, n) : s;
    });
  }
  return out;
}
/** 완료로 적어요 */
export const closeRow = (s: Sheet, q: string, today: string): Sheet => setRow(s, q, { ...rowOf(s, q), st: "done", prog: [], team: "", n: rowOf(s, q).n + 1, day: today });

/* ── 게시판 ── */

/** 글자에서 고른 셈(FNV-1a) — 무작위 게시판을 모두에게 같게 */
function hash(t: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 0x01000193) >>> 0;
  // 끝 글자만 다른 번호끼리도 골고루 섞이게 한 번 더
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}
/** 무작위 게시판의 지금 칸 · 다음에 바뀌는 때 */
export const boardSlot = (b: Pick<BoardDef, "h">, now: number): { n: number; next: number } => {
  const len = b.h * 3_600_000;
  const n = Math.floor(now / len);
  return { n, next: (n + 1) * len };
};
/** 지금 그 게시판에 걸린 퀘스트 — gm = 건 것 모두 / rand = 시간 칸마다 정해진 셈으로 c개(모두에게 같음 · 표를 안 늘려요 · D11-W6-2 6장 6번) */
export function boardQuests(b: BoardDef, list: readonly QuestDef[], now: number): QuestDef[] {
  const all = list.filter((q) => q.from === "board" && q.board === b.id && !q.hidden && q.goals.length > 0);
  if (b.m === "gm") return all;
  const { n } = boardSlot(b, now);
  const got = new Set([...all].map((q) => ({ id: q.id, h: hash(`${b.id}:${n}:${q.id}`) })).sort((x, y) => x.h - y.h || (x.id < y.id ? -1 : 1)).slice(0, b.c).map((x) => x.id));
  return all.filter((q) => got.has(q.id));
}
