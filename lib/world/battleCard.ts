/**
 * 라운드 카드와 행동 줄의 모양(W8-① · 시안 World-Battle · D11-W0-4 5장) — 서버(전투 엔진)와 화면이 같은 모양을 써요.
 * 카드는 겉만: 적의 체력과 공격 · 우리 편의 막대 · 누가 냈나. **무엇을 냈나는 어디에도 안 실어요**(P4) — 내 것은 진입 줄의 문으로 그 사람에게만(BattleMine).
 */
import { statPick } from "./battleSet";
import type { Amt, Kit } from "./engine/types";
import type { BarKey } from "./keys";
import { BARS } from "./keys";
import { fitPut, type Shot } from "./fit";

/** 낸 행동 — hit 무기로 · gun 총으로(ammo = 쏠 탄환 · null이면 타격) · foe = 고른 적(null = 무작위) · item 아이템(row = 가방 줄 · foes = 고른 적) · skill 스킬(to = 고른 사람들 · foes = 고른 적들 — W8-①-나) · coop 협동 스킬(with = 같이 쓰는 사람들 · to · foes는 먼저 낸 사람 것 — W8-③-가) · heal 회복(lv = 단계 0부터) · flee 도주 */
export type BattleAct =
  | { t: "hit"; foe: string | null }
  | { t: "gun"; foe: string | null; ammo: string | null }
  | { t: "item"; row: string; to: string | null; /** 고른 여러 명(W9-②-다) */ tos?: string[]; foes?: string[] }
  | { t: "skill"; id: string; to: string[]; foes: string[] }
  | { t: "coop"; id: string; with: string[]; to: string[]; foes: string[] }
  | { t: "heal"; k: BarKey; to: string; lv: number }
  | { t: "flee" }
  /** 항복 — 대련에서만(W8-③-나) */
  | { t: "yield" };
/** 결과 한 줄 — c: ok 좋은 일 · wn 나쁜 일 · pic = 쓴 스킬의 그림(시안 — 그 캐릭터의 주인이 넣은 것) */
export type BLine = { t: string; c?: "ok" | "wn"; pic?: string };
/** 카드의 상태이상 표시 — m 표시 글자 · n 이름 · lv 겹 */
export type BAil = { m: string; n: string; lv: number };
/**
 * st: wait 행동을 받는 중 · pause GM이 멈춤 · done 지난 라운드 · over 전투 끝 · void 결과 없이 끝남.
 * foes의 fx = 걸린 것의 글("공격값 −3") · party의 pet = 같이 싸우는 펫(직접 공격하는 펫만 — 맞을 수 있어서 체력까지)
 * prev = 앞 라운드의 결과(이 카드 맨 위) · res = 이 라운드의 결과(마지막 카드만) · left = 멈춘 동안의 남은 시간(밀리초)
 */
export type BattleCard = {
  v: 1; t: "battle"; run: string; block: string; round: number; st: "wait" | "pause" | "done" | "over" | "void"; ends: string | null; left: number | null;
  foes: { id: string; n: string; pic: string | null; fit?: Shot; hp: number; max: number; atk: string; atkN: number; ails?: BAil[]; fx?: string[]; /** 적 자리에 선 캐릭터(변이 전투 — W8-②-나) · 변이 이름 · 같이 싸우는 펫 · 변이가 풀려 빠짐 · in = 그 캐릭터가 행동을 냄(무엇인지는 안 실려요) */ ch?: string; in?: true; mut?: string; pet?: { n: string; hp: number; max: number }; off?: true }[];
  party: { id: string; n: string; st: "think" | "in" | "fled" | "dead" | "gone"; bars: { k: BarKey; n: string; v: number }[]; ails?: BAil[]; pet?: { n: string; hp: number; max: number }; /** 변이했으면 그 이름(W8-②-나) */ mut?: string; /** 대련에서 준 피해(W8-③-나) */ dealt?: number }[];
  prev: BLine[]; res: BLine[]; end: "" | "win" | "lose" | "flee";
  /** 대련이면(W8-③-나) — real 실제 상태 · max 턴 수(0 = 없음) · bets 두 사람이 건 것의 글 · win 끝났을 때 이긴 사람(무승부면 빈 글 · 진행 중이면 null). 적은 없고 party가 두 사람이에요 */
  spar?: { real: boolean; max: number; bets: { n: string; t: string }[]; win: string | null };
};
/** 내 캐릭터 하나의 행동 줄 — items = null이면 전투 중 아이템을 끈 세계 */
export type BattleMine = {
  id: string; n: string; act: BattleAct | null; out: "fled" | "dead" | "gone" | null; weapon: string; atk: string; crit: string;
  gun: { n: string; hit: Amt; ammo: { id: string; n: string; c: number; dmg: Amt }[] } | null;
  /** aim = 누구에게 쓸지 고름 · back = 사망한 사람을 고름(부활) · foes = 고를 적의 수(0 = 안 고름) */
  items: { row: string; n: string; c: number; aim: boolean; /** 고른 여러 명 — 몇 명까지(W9-②-다) */ aims?: number; back?: boolean; /** 변이한 사람을 고름(변이 풀기 — W8-②-나) */ mut?: true; foes?: number }[] | null;
  /** 스킬(W8-①-나) — aims = 고를 사람 수 · back = 사망한 사람을 고름 · foes = 고를 적의 수 · why = 지금 못 쓰는 까닭 · 글(효과 · 횟수 · 비용)은 문이 채워요 */
  skills: BattleSkill[];
  heals: { k: BarKey; n: string; statN: string; sv: number; dice: string[]; /** "페어만"이면 지금 고를 수 있는 사람(없으면 빈 목록 — W8-③-가) */ to?: string[] }[];
  /** 남은 회복 횟수(null = 안 세는 세계 · 가상 체력 대련 — W10-①-가) */
  healCnt: { left: number; max: number } | null;
  /** 협동 스킬(W8-③-가) — 이 전투에 같이 쓸 사람이 있는 것만 · calls = 나와 같이 쓰려고 이미 낸 것(고른 상대에게만 — Y180) */
  coops: BattleCoop[];
  calls: BattleCall[];
  /** stat이 비면 스탯 없이 주사위만(sv = 도주 판정 보너스만) */
  flee: { stat: string; sv: number; die: string; dc: number };
  /** 변이한 캐릭터 · 대련하는 사람이면 그 쪽에서 본 상대(적으로 고를 캐릭터들) · 물건을 쓸 사람(W8-②-나) */
  side?: { foes: { id: string; n: string }[]; who: { id: string; n: string }[] };
};
export type BattleSkill = { id: string; n: string; aims: number; back: boolean; mut?: true; foes: number; why: string | null; used: number; eff?: string; cnt?: string; cost?: string; pic?: string | null };
/** near = 같이 쓸 수 있는 사람들 · links = 서로 이어지는 둘(3명 이상이면 한 줄로 이어지게 골라요) */
export type BattleCoop = BattleSkill & { ppl: "2" | "3"; near: string[]; links: [string, string][] };
/** from = 먼저 낸 사람들의 이름 · with = 같이 쓰는 사람들(나는 빼고) */
export type BattleCall = { id: string; n: string; from: string; with: string[] };
export type BattleView = { card: string; block: string; round: number; paused: boolean; mine: BattleMine[]; foes: { id: string; n: string }[]; who: { id: string; n: string }[]; /** 이 방의 사망한 캐릭터(부활의 대상) */ downs: { id: string; n: string }[]; /** 이 방의 변이한 캐릭터(변이 풀기의 대상 — W8-②-나) */ muts?: { id: string; n: string }[]; /** 대련(W8-③-나) — 도주 대신 항복 · 회복은 나에게만 */ spar?: { real: boolean } };

export const combatStats = (kit: Pick<Kit, "rules">) => ({ stat: (id: string) => statPick(kit.rules, id) });

type Raw = Record<string, unknown>;
const obj = (x: unknown): Raw | null => (x && typeof x === "object" && !Array.isArray(x) ? (x as Raw) : null);
const str = (x: unknown, max: number): string => (typeof x === "string" ? x.slice(0, max) : "");
const num = (x: unknown): number => (typeof x === "number" && Number.isFinite(x) ? x : 0);
const one = <T extends string>(x: unknown, l: readonly T[], d: T): T => ((l as readonly unknown[]).includes(x) ? (x as T) : d);
const objs = (x: unknown, max: number): Raw[] => (Array.isArray(x) ? x.slice(0, max).map(obj).filter((o): o is Raw => !!o) : []);
const lines = (x: unknown): BLine[] => objs(x, 300).map((o) => ({ t: str(o.t, 600), ...(o.c === "ok" || o.c === "wn" ? { c: o.c as "ok" | "wn" } : {}), ...(typeof o.pic === "string" && /^[A-Za-z0-9_-]{1,120}$/.test(o.pic) ? { pic: o.pic } : {}) })).filter((l) => l.t);

const ails = (x: unknown): { ails?: BAil[] } => { const l = objs(x, 30).map((o) => ({ m: str(o.m, 8), n: str(o.n, 40), lv: Math.max(1, num(o.lv)) })).filter((o) => o.n); return l.length ? { ails: l } : {}; };
/** 저장된 · 채널로 온 라운드 카드를 읽어요(flowCards.ts의 readFlow가 불러요) */
export function readBattle(c: Raw): BattleCard {
  return {
    v: 1, t: "battle", run: str(c.run, 80), block: str(c.block, 80), round: Math.max(1, num(c.round)), st: one(c.st, ["wait", "pause", "done", "over", "void"] as const, "void"),
    ends: typeof c.ends === "string" ? c.ends : null, left: typeof c.left === "number" ? c.left : null,
    foes: objs(c.foes, 40).map((f) => ({ id: str(f.id, 20), n: str(f.n, 40), pic: typeof f.pic === "string" ? str(f.pic, 120) : null, ...fitPut(f.fit), hp: num(f.hp), max: Math.max(1, num(f.max)), atk: str(f.atk, 120), atkN: Math.max(1, num(f.atkN)), ...ails(f.ails), ...(Array.isArray(f.fx) && f.fx.length ? { fx: f.fx.slice(0, 30).map((t) => str(t, 80)).filter((t) => t) } : {}), ...(typeof f.ch === "string" ? { ch: str(f.ch, 80) } : {}), ...mutOf(f.mut), ...petOf(f.pet), ...(f.in === true ? { in: true as const } : {}), ...(f.off === true ? { off: true as const } : {}) })),
    party: objs(c.party, 60).map((p) => ({ id: str(p.id, 80), n: str(p.n, 40), st: one(p.st, ["think", "in", "fled", "dead", "gone"] as const, "think"), bars: objs(p.bars, 3).filter((x) => (BARS as readonly unknown[]).includes(x.k)).map((x) => ({ k: x.k as BarKey, n: str(x.n, 12), v: num(x.v) })), ...ails(p.ails), ...petOf(p.pet), ...mutOf(p.mut), ...(typeof p.dealt === "number" ? { dealt: num(p.dealt) } : {}) })),
    prev: lines(c.prev), res: lines(c.res), end: one(c.end, ["", "win", "lose", "flee"] as const, ""), ...sparOf(c.spar),
  };
}
const sparOf = (x: unknown): Pick<BattleCard, "spar"> => {
  const o = obj(x);
  return o ? { spar: { real: o.real === true, max: Math.max(0, num(o.max)), bets: objs(o.bets, 2).map((b) => ({ n: str(b.n, 40), t: str(b.t, 120) })), win: typeof o.win === "string" ? str(o.win, 40) : null } } : {};
};
const mutOf = (x: unknown): { mut?: string } => (typeof x === "string" && x ? { mut: str(x, 24) } : {});
const petOf = (x: unknown): { pet?: { n: string; hp: number; max: number } } => { const o = obj(x); return o ? { pet: { n: str(o.n, 40), hp: num(o.hp), max: Math.max(1, num(o.max)) } } : {}; };
/** 화면이 보낸 행동의 모양 검사(되는 행동인지는 엔진이) */
export function readBattleAct(raw: unknown): BattleAct | null {
  const o = obj(raw);
  const ref = (x: unknown): string | null | undefined => (x === null || x === undefined ? null : typeof x === "string" && /^[A-Za-z0-9_-]{1,120}$/.test(x) ? x : undefined);
  /** 번호 목록 — 없으면 빈 목록 · 하나라도 틀리거나 겹치면 undefined */
  const refs = (x: unknown): string[] | undefined => (x === undefined || x === null ? [] : Array.isArray(x) && x.length <= 20 && x.every((y) => typeof y === "string" && /^[A-Za-z0-9_-]{1,120}$/.test(y)) && new Set(x).size === x.length ? (x as string[]) : undefined);
  if (!o) return null;
  switch (o.t) {
    case "hit":
    case "gun": {
      const [foe, ammo] = [ref(o.foe), ref(o.ammo)];
      return foe === undefined || ammo === undefined ? null : o.t === "hit" ? { t: "hit", foe } : { t: "gun", foe, ammo };
    }
    case "item": {
      const [row, to] = [ref(o.row), ref(o.to)];
      const [tos, foes] = [refs(o.tos), refs(o.foes)];
      return row && to !== undefined && tos && foes ? { t: "item", row, to, ...(tos.length ? { tos } : {}), ...(foes.length ? { foes } : {}) } : null;
    }
    case "skill": {
      const [id, to, foes] = [ref(o.id), refs(o.to), refs(o.foes)];
      return id && to && foes ? { t: "skill", id, to, foes } : null;
    }
    case "coop": {
      const [id, mates, to, foes] = [ref(o.id), refs(o.with), refs(o.to), refs(o.foes)];
      return id && mates?.length && to && foes ? { t: "coop", id, with: mates, to, foes } : null;
    }
    case "heal": {
      const to = ref(o.to);
      return to && (BARS as readonly unknown[]).includes(o.k) && typeof o.lv === "number" && Number.isInteger(o.lv) && o.lv >= 0 && o.lv < 10 ? { t: "heal", k: o.k as BarKey, to, lv: o.lv } : null;
    }
    case "flee":
    case "yield":
      return { t: o.t };
    default:
      return null;
  }
}
/** 이 라운드에 행동을 내야 하는 수 · 낸 수(변이 전투면 적 자리의 캐릭터도 — W8-②-나) */
export function turnsIn(c: Pick<BattleCard, "party" | "foes">): { all: number; done: number } {
  const party = c.party.filter((p) => p.st === "in" || p.st === "think");
  const foes = c.foes.filter((f) => f.ch && !f.off && f.hp > 0);
  return { all: party.length + foes.length, done: party.filter((p) => p.st === "in").length + foes.filter((f) => f.in).length };
}
