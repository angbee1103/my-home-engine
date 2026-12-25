/** 효과를 실제로 거는 곳(W3-① · D6b 22장 E `apply`) — 바뀐 한 벌과 바뀐 줄을 돌려줘요. 하나라도 못 하는 효과가 있으면 아무것도 안 바꿔요 */
import { RULE_LIMITS } from "../limits";
import type { BarKey } from "../keys";
import { ALL_GAUGES, classOf, slowPct, unitOf, type EffectCtx, type EffectKey } from "./effects";
import { clampBar, condOk, round, scoreOf, sumOf } from "./sheet";
import { actLeft, actMax, fillAct, isAct } from "./acts";
import { learn } from "./know";
import { givePet, moveGauge } from "./lively";
import { moveFavor } from "./mpc";
import { bondAll, bondOf, bondOn, bondWith } from "./bond";
import type { Change, Effect, FxEnd, FxRow, Kit, Part, Sheet } from "./types";

/** 지금 할 수 있는 "한 번 바뀌는 효과" — 나머지(상태이상 · 플래그 · 호감도 …)는 그 시스템이 생기는 묶음이 여기에 더해요(행동 횟수 채우기 = W5-③-가 · 레시피 배우기 = W7-① · 생존 게이지 ± · 펫 얻기 = W7-④ · 유대 = W7-⑤) */
const NOW_OK: readonly EffectKey[] = ["hp", "pol", "men", "act_refill", "favor", "learn_recipe", "gauge", "pet_get", "bond"];
export const effectLater = (e: Effect): boolean => (classOf(e.k) === "one" && !NOW_OK.includes(e.k)) || !["me", "pick", "picks", "room"].includes(e.tg) || (e.parts ?? []).some((p) => ["dmg", "foes"].includes(p.kind));

/** 수치 조각을 값 하나로(조각 사이의 + − → 최소 · 최대 → 반올림은 쓰는 곳에서) */
export function amountOf(e: Pick<Effect, "parts" | "min" | "max">, me: Sheet, tg: Sheet, kit: Kit): number {
  const one = (p: Part): number => {
    const of = p.who === "tg" ? tg : me;
    switch (p.kind) {
      case "num":
        return Number(p.v);
      case "dice":
        return kit.roll(Number(p.v), p.m ?? 6);
      case "stat": {
        const id = String(p.v);
        const k = kit.rules.stats.some((s) => s.id === id) ? "stat" : "trait";
        // 협동 참여자 합 · 가장 높은 값은 협동 스킬이 생기는 W8-③이 넓혀요 — 그때까지는 나와 대상으로
        const v = p.who === "sum" ? scoreOf(me, kit, k, id) + (tg.id === me.id ? 0 : scoreOf(tg, kit, k, id)) : p.who === "hi" ? Math.max(scoreOf(me, kit, k, id), scoreOf(tg, kit, k, id)) : scoreOf(of, kit, k, id);
        return v * (p.mul ?? 1);
      }
      case "bar":
        return of.bars[p.v as BarKey] ?? 0;
      case "bond":
        // 나와 대상 사이의 유대(W7-⑤ — 대상이 나면 0)
        return bondOf(me, tg.id, kit);
      default:
        return 0;
    }
  };
  let v = e.parts.reduce((a, p) => a + p.sign * one(p), 0);
  if (e.min !== null) v = Math.max(e.min, v);
  if (e.max !== null) v = Math.min(e.max, v);
  return Math.round(v * 100) / 100;
}

/** 효과 "유대"의 양 — 한 쌍마다 같은 값(주사위는 한 번만 굴려요) */
export const bondAmt = (e: Effect, me: Sheet, kit: Kit): number => { const v = amountOf(e, me, me, kit); return e.unit === "p" ? (v * (kit.bond?.set.max ?? 0)) / 100 : v; };

/** 상태 하나를 바꿔요 — 오염도가 오를 때 · 정신력이 깎일 때는 "덜 오르기 · 덜 깎이기"가 먼저 걸려요(빼기로 걸려 있으면 그만큼 더 — M3) */
export function moveBar(s: Sheet, kit: Kit, k: BarKey, by: number): { s: Sheet; by: number } {
  if (!kit.rules.bars[k].on) return { s, by: 0 };
  const slow = k === "pol" && by > 0 ? sumOf(s, kit, "pol_slow").p : k === "men" && by < 0 ? sumOf(s, kit, "men_slow").p : 0;
  const real = round((by * (100 - slowPct(slow))) / 100);
  const to = clampBar(s.bars[k] + real);
  const moved = to - s.bars[k];
  return { s: moved ? { ...s, bars: { ...s.bars, [k]: to } } : s, by: moved };
}

const ENDS: Partial<Record<Effect["dur"], FxEnd>> = { next: "next", turn: "turn", bat: "bat", day: "time", hour: "time", move: "move", story: "story", perm: "perm", always: "worn" };
const HOUR = 3_600_000;

export type Source = { ctx: EffectCtx; from: string; ref: string | null };
/** 걸릴 줄 하나 — 값은 지금 정해져요(주사위도 지금 굴려요) */
function fxOf(e: Effect, amt: number, src: Source, kit: Kit, dayEnd: number, ord: number): FxRow {
  // 행동 횟수를 세계 일차로 채우는 세계의 "오늘 하루"는 일차가 넘어갈 때 끝나요(T4 — 실제 하루로 채우는 세계는 채우는 시각까지)
  const byDay = e.dur === "story" || (e.dur === "day" && !!kit.today?.startsWith("d:"));
  if (byDay) return { ...fxOf0(e, amt, src, kit, ord), ends: "story", day: kit.live?.dayN ?? null };
  return { ...fxOf0(e, amt, src, kit, ord), until: e.dur === "hour" ? kit.now + (e.durN ?? 1) * HOUR : e.dur === "day" ? dayEnd : null, ...(e.dur === "next" && (e.durN ?? 1) > 1 ? { uses: e.durN! } : {}) };
}
function fxOf0(e: Effect, amt: number, src: Source, kit: Kit, ord: number): FxRow {
  return {
    id: kit.id(), k: e.k, pick: e.pick, amt, unit: e.unit, cond: e.cond, condP: e.condP ?? null, condV: e.condV ?? null, ctx: src.ctx, from: src.from, ref: src.ref,
    ends: ENDS[e.dur] ?? "perm", left: e.dur === "turn" ? (e.durN ?? 1) : null, until: null, ord,
  };
}

/** pick = 고른 한 명 · picks = 고른 여러 명(스킬 — W7-⑦) */
export type Cast = { me: string; pick: string | null; picks?: readonly string[]; room: readonly string[] };
/** 그 효과가 걸릴 사람들 — 적이 대상인 것은 아무에게도(전투가 생기는 W8-①이 적 쪽을 이어요 · 아군 전원에게 새지 않게 — G5) */
export const aimed = (tg: Effect["tg"], c: Cast): string[] => (tg === "me" ? [c.me] : tg === "pick" ? (c.pick ? [c.pick] : []) : tg === "picks" ? [...new Set(c.picks ?? [])] : tg === "room" ? [...c.room] : []);
/**
 * 효과 묶음을 걸어요. all = 이 방의 살아 있는 캐릭터들의 한 벌(번호 → 한 벌) · cast = 누가 · 누구에게
 * 돌려주는 것: 바뀐 한 벌들(새 묶음) · 바뀐 것 목록. 바뀐 것이 없으면 빈 목록이에요
 */
export function applyEffects(effects: readonly Effect[], all: ReadonlyMap<string, Sheet>, cast: Cast, src: Source, kit: Kit, dayEnd: number): { all: Map<string, Sheet>; changes: Change[] } {
  const now = new Map(all);
  const changes: Change[] = [];
  for (const e of effects) {
    if (e.k === "bond") {
      // 유대(W7-⑤) — 고른 한 명 = 나와 그 사람 · 고른 여러 명 = 나와 고른 사람들 하나하나 / 나 = 나와 같은 방 사람들 / 같은 방 전원 = 서로 모두. %는 유대 범위의 %
      const me = now.get(cast.me);
      if (!bondOn(kit) || !me?.alive || !condOk({ cond: e.cond, condP: e.condP ?? null, condV: e.condV ?? null }, me, kit)) continue;
      const amt = bondAmt(e, me, kit);
      const live = cast.room.filter((id) => now.get(id)?.alive);
      changes.push(...(e.tg === "pick" || e.tg === "picks" ? bondWith(now, kit, cast.me, aimed(e.tg, cast).filter((id) => now.get(id)?.alive), amt) : e.tg === "me" ? bondWith(now, kit, cast.me, live, amt) : bondAll(now, kit, live, amt)));
      continue;
    }
    for (const id of aimed(e.tg, cast)) {
      const me = now.get(cast.me)!;
      let t = now.get(id);
      if (!t?.alive) continue;
      const amt = unitOf(e.k) === "x" ? 0 : amountOf(e, me, t, kit);
      const cls = classOf(e.k);
      if (cls === "one") {
        // 한 번 바뀌는 것은 쓰는 사람의 조건을 지금 봐요
        if (!condOk({ cond: e.cond, condP: e.condP ?? null, condV: e.condV ?? null }, me, kit)) continue;
        if (e.k === "favor") {
          // 호감도(W6-①) — 그 MPC를 끈 세계 · 끈 MPC · 모르는 MPC면 안 바뀜(부르는 쪽이 GM 한 줄 — Y91)
          const m = kit.mpc?.(e.pick);
          const got = m ? moveFavor(t, m, Math.round(amt), kit.loveW) : null;
          if (!got) continue;
          t = got.s;
          changes.push(got.ch);
          now.set(id, t);
          continue;
        }
        if (e.k === "learn_recipe") {
          // 레시피 배우기(W7-①) — 없는 레시피 · 이미 아는 것이면 바뀐 것 없음(책은 안 사라져요 — Y110)
          const r = kit.recipe?.(e.pick);
          const next = r && learn(t, r);
          if (!r || !next) continue;
          t = next;
          changes.push({ t: "recipe", who: id, id: r.id, n: r.n });
          now.set(id, t);
          continue;
        }
        if (e.k === "gauge") {
          // 생존 게이지 ±(W7-④) — 고른 게이지 하나(비우거나 "모든 게이지"면 모두). 끈 세계 · 없는 게이지면 바뀐 것 없음
          for (const g of (kit.live?.gauges ?? []).filter((x) => !e.pick || e.pick === ALL_GAUGES || x.id === e.pick)) {
            const got = moveGauge(t, kit, g.id, amt);
            if (!got?.by) continue;
            t = got.s;
            changes.push({ t: "gauge", who: id, id: g.id, n: g.n, by: got.by, to: got.to });
          }
          now.set(id, t);
          continue;
        }
        if (e.k === "pet_get") {
          // 펫 얻기(W7-④) — 이미 있으면 〈받을 것〉에(쓰는 아이템은 bag.ts가 먼저 막아요 — Y11)
          const def = kit.live?.petOn ? kit.live.pet(e.pick) : undefined;
          if (!def || def.hidden) continue;
          const got = givePet(t, kit, def, src.ctx === "reward" ? "reward" : "pet");
          t = got.s;
          changes.push({ t: "pet", who: id, id: def.id, n: def.n, kept: got.kept });
          now.set(id, t);
          continue;
        }
        if (e.k === "act_refill") {
          // 행동 횟수 채우기(W5-③-가) — 그 종류를 가득으로. 무제한 · 이미 가득이면 바뀐 것 없음
          if (!isAct(e.pick) || actLeft(t, kit, e.pick) === null) continue;
          const filled = fillAct(t, e.pick);
          if (filled === t) continue;
          t = filled;
          const max = actMax(t, kit, e.pick);
          changes.push({ t: "act", who: id, k: e.pick, to: max, max });
          now.set(id, t);
          continue;
        }
        const k = e.k as BarKey;
        const got = moveBar(t, kit, k, amt); // %도 100이 끝이라 숫자와 같아요
        if (!got.by) continue;
        t = got.s;
        changes.push({ t: "bar", who: id, k, by: got.by, to: t.bars[k] });
      } else if (e.dur === "perm" && (e.k === "stat" || e.k === "trait")) {
        // 영구 스탯 = 학습지: 줄을 걸지 않고 원래 점수를 올려요(설정의 범위 안에서)
        if (!condOk({ cond: e.cond, condP: e.condP ?? null, condV: e.condV ?? null }, me, kit)) continue;
        const key = e.k === "stat" ? "stats" : "traits";
        const lim = RULE_LIMITS[e.k];
        const was = t[key][e.pick] ?? lim.min;
        const to = Math.min(lim.max, Math.max(lim.min, round(was + (e.unit === "p" ? (was * amt) / 100 : amt))));
        if (to === was) continue;
        t = { ...t, [key]: { ...t[key], [e.pick]: to } };
        changes.push({ t: "score", who: id, k: e.k, id: e.pick, by: to - was, to });
      } else {
        if (unitOf(e.k) !== "x" && amt === 0) continue;
        const row = fxOf(e, amt, src, kit, dayEnd, t.fx.reduce((a, f) => Math.max(a, f.ord), 0) + 1);
        t = { ...t, fx: [...t.fx, row] };
        changes.push({ t: "fx", who: id, k: e.k, row });
      }
      now.set(id, t);
    }
  }
  return { all: now, changes };
}
