/** 캐릭터 한 명의 놀이 상태를 읽는 셈(W3-①) — 지금 스탯 · 걸린 효과의 합 · 시간이 지난 것 치우기 · 턴 보내기. DB도 시계도 몰라요 */
import { BAR } from "../limits";
import { ALL_GAUGES, EFFECTS, type EffectKey } from "./effects";
import { liveRows } from "./lively";
import { ailEnd, ailMark, ailRows } from "./ail";
import { bodyRows, madEnd, madMark } from "./body";
import type { EngineRules, FxRow, Kit, Sheet } from "./types";

export const clampBar = (v: number): number => Math.min(BAR.max, Math.max(BAR.min, Math.round(v)));
/** 반올림 — 음수도 같은 크기로(−2.5 → −3) */
export const round = (v: number): number => Math.sign(v) * Math.round(Math.abs(v));

/** 조건이 지금 맞나 — 시간대 · 장소는 그 캐릭터가 지금 있는 방의 것(kit.where — W5-③-가). 모르면 "안 맞음" */
export function condOk(c: Pick<FxRow, "cond" | "condP" | "condV">, s: Pick<Sheet, "bars"> & { id?: string }, kit: Pick<Kit, "battle" | "rules" | "where">): boolean {
  const at = s.id ? kit.where?.get(s.id) : undefined;
  switch (c.cond) {
    case "none":
      return true;
    case "le":
    case "ge": {
      const bar = c.condP;
      if (!bar || !kit.rules.bars[bar].on || typeof c.condV !== "number") return false;
      return c.cond === "le" ? s.bars[bar] <= c.condV : s.bars[bar] >= c.condV;
    }
    case "inBat":
      return kit.battle;
    case "outBat":
      return !kit.battle;
    case "tz":
      return at !== undefined && at.tz !== null && String(at.tz) === String(c.condV);
    case "place":
      return !!at?.place && at.place === c.condV;
    default:
      return false;
  }
}
/** 셀 때만 더하는 줄에 필요한 것 */
type Added = Pick<Kit, "stay" | "live" | "skillFx" | "ails" | "mind">;
/** 셀 때만 더하는 줄이 보는 칸 */
type Looked = Pick<Sheet, "gauges" | "ails" | "mut" | "mads" | "met"> & { id?: string; bars?: Sheet["bars"] };
/** 저장하지 않고 셀 때만 더하는 줄 — 장소 효과 "머무는 동안"(W5-③-가) · 시설 효과(W7-②) · 게이지가 0인 동안 · 펫 버프(W7-④) · 늘 붙어 있는 스킬(W7-⑤) · 상태이상이 걸려 있는 동안(W8-①-나) · 변이한 동안과 광기 증상 · 도달 수치를 넘은 동안(W8-②-나) */
export const addedFx = (s: Looked, kit: Added): readonly FxRow[] => {
  const st = (s.id ? kit.stay?.get(s.id) : undefined) ?? [];
  const lv = liveRows(s, kit);
  const sk = (s.id ? kit.skillFx?.get(s.id) : undefined) ?? [];
  const al = ailRows(s, kit);
  const bd = bodyRows(s, kit);
  return lv.length || sk.length || al.length || bd.length ? [...st, ...lv, ...al, ...bd, ...sk] : st;
};
/** 그 캐릭터에게 지금 걸린 줄 — 저장된 줄 + 셀 때만 더하는 줄 */
export const fxNow = (s: Pick<Sheet, "fx"> & Looked, kit: Added): readonly FxRow[] => {
  const st = addedFx(s, kit);
  return st.length ? [...s.fx, ...st] : s.fx;
};

/** 일차가 넘어가 끝난 줄인가("다음 스토리까지" · 세계 일차로 세는 "오늘 하루") — dayN = 세계의 일차가 넘어간 수 */
export const dayOver = (f: Pick<FxRow, "ends" | "day">, dayN: number): boolean => f.ends === "story" && typeof f.day === "number" && f.day < dayN;
/** 시간이 지난 것 · 일차가 넘어가 끝난 것을 치워요(끝나는 때를 적어 두고 **볼 때** 계산 — D6b 22장 E · D11-W7-5 12-7 ③). 장착한 시간제 장비가 끝났으면 그 장비와 효과도 */
export function tidy(s0: Sheet, now: number, dayN = 0): Sheet {
  const s = s0.fx.some((f) => dayOver(f, dayN)) ? { ...s0, fx: s0.fx.filter((f) => !dayOver(f, dayN)) } : s0;
  const over = (until: number | null) => until !== null && until <= now;
  const gone = new Set(s.bag.filter((b) => b.slot !== null && over(b.until)).map((b) => b.id));
  if (!gone.size && !s.fx.some((f) => over(f.until))) return s;
  return { ...s, bag: s.bag.filter((b) => !gone.has(b.id)), fx: s.fx.filter((f) => !over(f.until) && !(f.ends === "worn" && f.ref !== null && gone.has(f.ref))) };
}

/**
 * 지금 걸려 있는 같은 종류 효과의 합(숫자 · % 따로). 특성이 늘 주는 것까지.
 * pick = 어느 스탯 · 어느 게이지 — "모두"에 걸린 것(빈 값 · all)도 같이 세요
 */
export function sumOf(s: Sheet, kit: Kit, k: EffectKey, pick = ""): { n: number; p: number } {
  const out = { n: 0, p: 0 };
  for (const f of fxNow(s, kit)) if (f.k === k && (f.pick === pick || f.pick === "" || f.pick === ALL_GAUGES) && condOk(f, s, kit)) out[f.unit] += f.amt;
  for (const t of kit.rules.traits) if (t.e === k) out[t.u] += (s.traits[t.id] ?? 1) * t.v;
  return out;
}

/** 캐릭터의 겉을 셈하는 데 쓰는 것(가방 · 화폐는 없어요) */
export type Outer = { id?: string; stats: Sheet["stats"]; traits: Sheet["traits"]; bars: Sheet["bars"]; fx: readonly Omit<FxRow, "ctx" | "ref" | "ord">[]; gauges?: Sheet["gauges"]; ails?: Sheet["ails"]; mut?: Sheet["mut"]; mads?: Sheet["mads"]; met?: Sheet["met"] };
/** 지금 스탯 = 원래 점수 + 걸린 효과(0 밑으로는 안 내려가요 · 위로는 안 막아요) */
export function scoreOf(s: Outer, kit: Pick<Kit, "battle" | "rules" | "where"> & Added, k: "stat" | "trait", id: string): number {
  const base = (k === "stat" ? s.stats : s.traits)[id] ?? 0;
  const add = { n: 0, p: 0 };
  for (const f of [...s.fx, ...addedFx(s, kit)]) if (f.k === k && f.pick === id && condOk(f, s, kit)) add[f.unit] += f.amt;
  return Math.max(0, round(base + add.n + (base * add.p) / 100));
}

/** 일로 끝나는 줄을 끝내요(전투 끝 · 장소 옮김 · 일차가 넘어감 — 그 일이 생기는 묶음이 불러요) */
export const endOf = (s: Sheet, what: "bat" | "move" | "story"): Sheet => {
  const fx = s.fx.filter((f) => f.ends !== what);
  return fx.length === s.fx.length ? s : { ...s, fx };
};
/**
 * "다음 N번"을 한 번 썼어요 — 그 값이 **실제로 셈에 들어간 때만** 불러요(D11-W7-5 12-7 ④). 지금 조건이 맞아서 세어진 줄만 하나씩 줄고, 다 쓰면 사라져요.
 * pick = 어느 스탯의 판정이었나(sumOf와 같은 규칙 — 민첩 판정 보너스는 힘 판정에서 안 줄어요)
 */
export function spendNext(s: Sheet, kit: Pick<Kit, "battle" | "rules" | "where">, k: EffectKey, pick = ""): Sheet {
  const hit = (f: FxRow) => f.ends === "next" && f.k === k && (f.pick === pick || f.pick === "" || f.pick === ALL_GAUGES) && condOk(f, s, kit);
  if (!s.fx.some(hit)) return s;
  return { ...s, fx: s.fx.flatMap((f) => (!hit(f) ? [f] : (f.uses ?? 1) > 1 ? [{ ...f, uses: f.uses! > 2 ? f.uses! - 1 : null }] : [])) };
}

/**
 * 진입을 누를 때 적어 두는 표 — 그 흐름이 끝날 때 한 턴 줄어들 것(걸린 N턴 효과 · 장착 중인 턴제 장비 · 걸려 있는 상태이상 · 광기 증상)의 번호.
 * 흐름 중에 새로 걸린 것은 여기에 없어서 그 흐름 끝에서 안 줄어요 — "걸린 뒤 내 진입 N번"(확정 2026-12-25 · D11-W7-5 12-8 ⓐ ⓑ)
 */
export const turnMarks = (s: Sheet): string[] => [...s.fx.flatMap((f) => (f.ends === "turn" ? [f.id] : [])), ...s.bag.flatMap((b) => (b.slot !== null && b.left !== null && b.until === null ? [b.id] : [])), ...(s.ails ?? []).map((r) => ailMark(r)), ...(s.mads ?? []).flatMap((r) => (r.left !== null ? [madMark(r)] : []))];
/**
 * 이 캐릭터의 턴이 하나 끝났어요(진입의 흐름이 끝남 · 장소 옮기기 한 번 · 전투 라운드 한 번 — W4 · W5 · W8이 불러요).
 * N턴 효과 · 장착 중인 턴제 장비 · 상태이상의 남은 횟수가 하나 줄고, 0이 되면 사라져요. marks = 줄어들 것(없으면 모두)
 */
export function passTurn(s0: Sheet, kit: Kit, marks?: readonly string[]): Sheet {
  const s = madEnd(ailEnd(s0, kit, marks), kit, marks);
  const mine = marks && new Set(marks);
  const worn = new Set<string>();
  const bag = s.bag.flatMap((b) => {
    if (b.slot === null || b.left === null || b.until !== null || kit.item(b.item)?.unit === "hour" || (mine && !mine.has(b.id))) return [b];
    if (b.left > 1) return [{ ...b, left: b.left - 1 }];
    worn.add(b.id);
    return [];
  });
  const fx = s.fx.flatMap((f) => {
    if (f.ends === "worn" && f.ref !== null && worn.has(f.ref)) return [];
    if (f.ends !== "turn" || (mine && !mine.has(f.id))) return [f];
    return (f.left ?? 0) > 1 ? [{ ...f, left: f.left! - 1 }] : [];
  });
  return { ...s, bag, fx };
}

/** "행동 못 함"에 걸렸나 — what = 하려는 일(all = "모든 행동"에만). 상태이상 · 게이지가 0인 동안처럼 셀 때만 더하는 줄도 봐요(W8-①-나) */
export const stunned = (s: Sheet, what: "all" | "item" | "move" | "battle", kit: Added & Pick<Kit, "battle" | "rules" | "where">): boolean => fxNow(s, kit).some((f) => f.k === "stun" && (f.pick === "all" || f.pick === what) && condOk(f, s, kit));

/** 새 캐릭터의 처음 상태(막대 · 화폐) — 시작 아이템은 bag.ts의 begin이 넣어요 */
export const bars0 = (r: EngineRules): Sheet["bars"] => ({ hp: r.bars.hp.start, pol: r.bars.pol.start, men: r.bars.men.start });

/** 그 효과가 사람에게 좋은 쪽인가(칩의 색) — 줄이는 것이 좋은 효과(상점 가격 · 적 공격력 …)는 이름이 이미 "줄이기 · 낮추기"예요 */
export function goodFx(k: EffectKey, amt: number): boolean {
  if (k === "stun") return false;
  if (EFFECTS[k][1] === "x") return true;
  return k === "shop_price" ? amt <= 0 : amt >= 0;
}
