/**
 * 라운드 카드와 행동 줄의 모양(W8-① · 시안 World-Battle · D11-W0-4 5장) — 서버(전투 엔진)와 화면이 같은 모양을 써요.
 * 카드는 겉만: 적의 체력과 공격 · 우리 편의 막대 · 누가 냈나. **무엇을 냈나는 어디에도 안 실어요**(P4) — 내 것은 진입 줄의 문으로 그 사람에게만(BattleMine).
 */
import { statPick } from "./battleSet";
import type { Amt, Kit } from "./engine/types";
import type { BarKey } from "./keys";
import { BARS } from "./keys";

/** 낸 행동 — hit 무기로 · gun 총으로(ammo = 쏠 탄환 · null이면 타격) · foe = 고른 적(null = 무작위) · item 아이템(row = 가방 줄) · heal 회복(lv = 단계 0부터) · flee 도주 */
export type BattleAct =
  | { t: "hit"; foe: string | null }
  | { t: "gun"; foe: string | null; ammo: string | null }
  | { t: "item"; row: string; to: string | null }
  | { t: "heal"; k: BarKey; to: string; lv: number }
  | { t: "flee" };
/** 결과 한 줄 — c: ok 좋은 일 · wn 나쁜 일 */
export type BLine = { t: string; c?: "ok" | "wn" };
/**
 * st: wait 행동을 받는 중 · pause GM이 멈춤 · done 지난 라운드 · over 전투 끝 · void 결과 없이 끝남.
 * prev = 앞 라운드의 결과(이 카드 맨 위) · res = 이 라운드의 결과(마지막 카드만) · left = 멈춘 동안의 남은 시간(밀리초)
 */
export type BattleCard = {
  v: 1; t: "battle"; run: string; block: string; round: number; st: "wait" | "pause" | "done" | "over" | "void"; ends: string | null; left: number | null;
  foes: { id: string; n: string; pic: string | null; hp: number; max: number; atk: string; atkN: number }[];
  party: { id: string; n: string; st: "think" | "in" | "fled" | "dead" | "gone"; bars: { k: BarKey; n: string; v: number }[] }[];
  prev: BLine[]; res: BLine[]; end: "" | "win" | "lose" | "flee";
};
/** 내 캐릭터 하나의 행동 줄 — items = null이면 전투 중 아이템을 끈 세계 */
export type BattleMine = {
  id: string; n: string; act: BattleAct | null; out: "fled" | "dead" | "gone" | null; weapon: string; atk: string; crit: string;
  gun: { n: string; hit: Amt; ammo: { id: string; n: string; c: number; dmg: Amt }[] } | null;
  items: { row: string; n: string; c: number; aim: boolean }[] | null;
  heals: { k: BarKey; n: string; statN: string; sv: number; dice: string[] }[];
  flee: { stat: string; sv: number; die: string; dc: number };
};
export type BattleView = { card: string; block: string; round: number; paused: boolean; mine: BattleMine[]; foes: { id: string; n: string }[]; who: { id: string; n: string }[] };

export const combatStats = (kit: Pick<Kit, "rules">) => ({ stat: (id: string) => statPick(kit.rules, id) });

type Raw = Record<string, unknown>;
const obj = (x: unknown): Raw | null => (x && typeof x === "object" && !Array.isArray(x) ? (x as Raw) : null);
const str = (x: unknown, max: number): string => (typeof x === "string" ? x.slice(0, max) : "");
const num = (x: unknown): number => (typeof x === "number" && Number.isFinite(x) ? x : 0);
const one = <T extends string>(x: unknown, l: readonly T[], d: T): T => ((l as readonly unknown[]).includes(x) ? (x as T) : d);
const objs = (x: unknown, max: number): Raw[] => (Array.isArray(x) ? x.slice(0, max).map(obj).filter((o): o is Raw => !!o) : []);
const lines = (x: unknown): BLine[] => objs(x, 300).map((o) => ({ t: str(o.t, 400), ...(o.c === "ok" || o.c === "wn" ? { c: o.c as "ok" | "wn" } : {}) })).filter((l) => l.t);

/** 저장된 · 채널로 온 라운드 카드를 읽어요(flowCards.ts의 readFlow가 불러요) */
export function readBattle(c: Raw): BattleCard {
  return {
    v: 1, t: "battle", run: str(c.run, 80), block: str(c.block, 80), round: Math.max(1, num(c.round)), st: one(c.st, ["wait", "pause", "done", "over", "void"] as const, "void"),
    ends: typeof c.ends === "string" ? c.ends : null, left: typeof c.left === "number" ? c.left : null,
    foes: objs(c.foes, 40).map((f) => ({ id: str(f.id, 20), n: str(f.n, 40), pic: typeof f.pic === "string" ? str(f.pic, 120) : null, hp: num(f.hp), max: Math.max(1, num(f.max)), atk: str(f.atk, 120), atkN: Math.max(1, num(f.atkN)) })),
    party: objs(c.party, 60).map((p) => ({ id: str(p.id, 80), n: str(p.n, 40), st: one(p.st, ["think", "in", "fled", "dead", "gone"] as const, "think"), bars: objs(p.bars, 3).filter((x) => (BARS as readonly unknown[]).includes(x.k)).map((x) => ({ k: x.k as BarKey, n: str(x.n, 12), v: num(x.v) })) })),
    prev: lines(c.prev), res: lines(c.res), end: one(c.end, ["", "win", "lose", "flee"] as const, ""),
  };
}
/** 화면이 보낸 행동의 모양 검사(되는 행동인지는 엔진이) */
export function readBattleAct(raw: unknown): BattleAct | null {
  const o = obj(raw);
  const ref = (x: unknown): string | null | undefined => (x === null || x === undefined ? null : typeof x === "string" && /^[A-Za-z0-9_-]{1,120}$/.test(x) ? x : undefined);
  if (!o) return null;
  switch (o.t) {
    case "hit":
    case "gun": {
      const [foe, ammo] = [ref(o.foe), ref(o.ammo)];
      return foe === undefined || ammo === undefined ? null : o.t === "hit" ? { t: "hit", foe } : { t: "gun", foe, ammo };
    }
    case "item": {
      const [row, to] = [ref(o.row), ref(o.to)];
      return row && to !== undefined ? { t: "item", row, to } : null;
    }
    case "heal": {
      const to = ref(o.to);
      return to && (BARS as readonly unknown[]).includes(o.k) && typeof o.lv === "number" && Number.isInteger(o.lv) && o.lv >= 0 && o.lv < 10 ? { t: "heal", k: o.k as BarKey, to, lv: o.lv } : null;
    }
    case "flee":
      return { t: "flee" };
    default:
      return null;
  }
}
