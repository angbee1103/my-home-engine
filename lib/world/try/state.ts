/**
 * 시험의 지금 모습(W9-⑤-나) — 대화방 · 캐릭터 · 플래그 · 횟수 · 일차 · 대화의 줄. 메모리에만 있어요(새로 고치면 사라져요).
 * 요청마다 사본을 고쳐서(step.ts) 되돌리기는 앞 모습으로 바꾸기만 하면 돼요.
 *
 * **시계는 멈춰 있어요** — [시간 보내기]를 눌러야 흘러요. 읽는 동안 제한시간이 끝나 버리지 않게, 되돌려도 남은 시간이 그대로게요.
 */
import { statsOf, traitsOf } from "../char";
import { begin, giveItem } from "../engine/bag";
import { lvKey } from "../engine/facLv";
import type { Timer } from "../engine/flow";
import type { Run } from "../engine/run";
import type { Kit, Sheet } from "../engine/types";
import { BARS } from "../keys";
import type { Raw } from "../kit/raw";
import { BAR, TRY } from "../limits";
import type { CharRules } from "../rules";
import { TY } from "../textTry";
import { HUNT_0, type Chase } from "../trackers";
import type { MsgLine, Scores } from "../types";
import { MATES, ME, type TryChar, type TrySetup } from "./form";
import { kitNow, type TryWorld } from "./world";

export type TryRoom = { id: string; name: string; place: string | null; tz: number; chars: string[]; visited: string[]; run: Run | null; timer: Timer | null; hunt: { rest: number; chase: Chase | null } };
/** 대화 한 줄 — 그 방의 것("모든 대화방"의 줄은 방마다 한 줄씩) */
export type TryLine = { room: string; l: MsgLine };
/** 지나온 블록 하나(최근 것이 뒤) */
export type Trail = { k: number; entry: string; block: string; n: string };
export type TryLetter = { id: string; to: string; title: string; from: string; at: number; came: boolean };
export type TryState = {
  /** 시험의 시각 · 시작한 시각 · 마지막 번호 · 줄의 차례 */ now: number; from: number; n: number; k: number;
  day: number; dayN: number;
  rooms: TryRoom[]; /** 지금 보는 방 */ at: string;
  sheets: Map<string, Sheet>; /** 복사한 캐릭터의 스킬 */ skills: readonly Raw[];
  /** 켜진 플래그 — 세계 = 번호 / 방 = 번호@r:방 / 캐릭터 = 번호@캐릭터 */ on: Set<string>;
  counts: Map<string, number>; seen: Set<string>; /** 시설@장소 → 레벨 */ lv: Map<string, number>; /** 내보낼 때를 기다리는 캐릭터 */ due: Set<string>;
  /** 페어인 두 사람(옆 칸에서 맺고 풀어요 — 협동 스킬 · 페어만 되는 회복) */ pairs: [string, string][];
  /** 공개된 비밀 핸드아웃(W10-①-가) */ opened: Set<string>;
  lines: TryLine[]; trail: Trail[]; letters: TryLetter[];
};

/** 사본 — 고칠 것만 새로(한 벌 · 줄은 통째로 갈아 끼우기만 해요) */
export const fork = (s: TryState): TryState => ({
  ...s, rooms: structuredClone(s.rooms), sheets: new Map(s.sheets), on: new Set(s.on), counts: new Map(s.counts), seen: new Set(s.seen), lv: new Map(s.lv), due: new Set(s.due), pairs: [...s.pairs], opened: new Set(s.opened), lines: [...s.lines], trail: [...s.trail], letters: s.letters.map((l) => ({ ...l })),
});
export const roomOf = (s: TryState, id: string): TryRoom => s.rooms.find((r) => r.id === id) ?? s.rooms[0]!;
export const roomWith = (s: TryState, char: string): TryRoom | undefined => s.rooms.find((r) => r.chars.includes(char));

/** 고르게 — 총점을 스탯마다 똑같이(남는 점수는 앞에서부터) */
export function evenStats(r: Pick<CharRules, "stats" | "total">): Scores {
  const n = Math.max(1, r.stats.length);
  const each = Math.floor(r.total / n);
  return Object.fromEntries(r.stats.map((s, i) => [s.id, Math.max(1, Math.min(10, each + (i < r.total - each * n ? 1 : 0)))]));
}
const mateSheet = (id: string, name: string, rules: CharRules, kit: Kit): Sheet => begin({ id, name, stats: Object.fromEntries(rules.stats.map((s) => [s.id, TRY.mate])), traits: traitsOf({}, rules) }, kit);

/** 복사한 캐릭터의 시계를 시험의 시계로 — 게이지 · 펫 · 상태이상 · 변이처럼 세계의 흐르는 시계로 세는 것만. 걸어 둔 교환 · 대련은 없어요 */
export function rebase(c: TryChar, id: string, flow: number, dayN: number): Sheet {
  const s = structuredClone(c.sheet);
  const [df, dd] = [flow - c.flow, dayN - c.dayN];
  return {
    ...s, id, held: {}, money: s.money + (s.dareC ?? 0), dareC: undefined, pat: null,
    fx: s.fx.map((f) => (f.day === undefined || f.day === null ? f : { ...f, day: f.day + dd })),
    gauges: Object.fromEntries(Object.entries(s.gauges ?? {}).map(([k, g]) => [k, { ...g, t: g.t + df, d: g.d + dd }])),
    pet: s.pet ? { ...s.pet, buff: s.pet.buff === c.sheet.id ? id : s.pet.buff, t: s.pet.t + df, d: s.pet.d + dd, alertT: s.pet.alertT === null ? null : s.pet.alertT + df, alertD: s.pet.alertD === null ? null : s.pet.alertD + dd } : (s.pet ?? null),
    ails: (s.ails ?? []).map((a) => ({ ...a, t: a.t + df, a: a.a + df, until: a.until === null ? null : a.until + df })),
    mut: s.mut ? { ...s.mut, from: s.mut.from + df, until: s.mut.until + df } : (s.mut ?? null),
    mads: (s.mads ?? []).map((m) => ({ ...m, from: m.from + df, until: m.until === null ? null : m.until + df })),
    // 같이 하던 사람은 이 시험에 없어요 — 혼자 받은 것으로
    quests: Object.fromEntries(Object.entries(s.quests ?? {}).map(([q, r]) => [q, { ...r, team: "", inv: null }])),
  };
}

/** 처음 모습 — 방 하나에 시험 캐릭터와 동료들 */
export function startTry(w: TryWorld, x: TrySetup, copied: TryChar | null, now: number): TryState {
  const { rules } = w.defs;
  const s: TryState = {
    now, from: now, n: 0, k: 0, day: x.day, dayN: 0, rooms: [], at: "", sheets: new Map(), skills: copied?.skills.map((r) => ({ ...r, owner_char: ME })) ?? [], on: new Set(), counts: new Map(), seen: new Set(), lv: new Map(), due: new Set(), pairs: [], opened: new Set(), lines: [], trail: [], letters: [],
  };
  const room: TryRoom = { id: "try-room", name: TY.room, place: x.place || null, tz: x.tz, chars: [ME], visited: x.place ? [x.place] : [], run: null, timer: null, hunt: { rest: HUNT_0.rest, chase: null } };
  s.rooms.push(room);
  s.at = room.id;
  for (const [fac, lv] of Object.entries(x.lv)) if (lv > 0) for (const c of w.base.camps) s.lv.set(lvKey(fac, c), lv);
  const { kit } = kitNow(w, s, s.skills, { roll: (n) => n, id: () => `try-${++s.n}` });
  if (x.who === "copy" && copied) s.sheets.set(ME, rebase(copied, ME, now, 0));
  else {
    let me = begin({ id: ME, name: TY.me, stats: x.who === "set" ? statsOf(x.stats, rules) : evenStats(rules), traits: traitsOf({}, rules) }, kit);
    if (x.who === "set") {
      const bars = { ...me.bars };
      for (const k of BARS) if (rules.bars[k].on && x.bars[k] !== undefined) bars[k] = Math.max(BAR.min, Math.min(BAR.max, x.bars[k]!));
      me = { ...me, bars, chk: bars };
      for (const g of x.bag) { const it = kit.item(g.item); if (it) me = giveItem(me, it, g.n, kit, "force", it.effG && g.g !== null && g.g < it.effG.length ? g.g : null).s; }
    }
    s.sheets.set(ME, me);
  }
  for (const id of MATES.slice(0, x.mates)) addMate(w, s, room, id, kit);
  for (const f of x.on) turnFlag(w, s, f, room.id, room.chars);
  for (const f of x.who === "copy" ? (copied?.flags ?? []) : []) s.on.add(`${f}@${ME}`);
  return s;
}
export function addMate(w: TryWorld, s: TryState, room: TryRoom, id: string, kit: Kit): void {
  s.sheets.set(id, mateSheet(id, TY.mate(MATES.indexOf(id as (typeof MATES)[number]) + 1), w.defs.rules, kit));
  room.chars.push(id);
}
/** 플래그 하나를 켜요 — 범위대로(세계 · 이 방 · 이 방의 캐릭터 모두) */
function turnFlag(w: TryWorld, s: TryState, f: string, room: string, chars: readonly string[]): void {
  const scope = w.scope.get(f);
  if (scope === "world") s.on.add(f);
  else if (scope === "room") s.on.add(`${f}@r:${room}`);
  else if (scope === "char") for (const c of chars) s.on.add(`${f}@${c}`);
}
/** 처음 시험 장소 — 세계 설정의 처음 장소 */
export const firstPlace = (w: TryWorld): string => (w.set.by.has(w.set.map.start) ? w.set.map.start : (w.set.list.find((p) => !p.isArea)?.id ?? ""));
