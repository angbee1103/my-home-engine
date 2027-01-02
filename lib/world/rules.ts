/**
 * 세계의 캐릭터 규칙(세계 설정 › 캐릭터 규칙 — 시안 11-1 · D6b 22장 C의 열쇠 이름 그대로).
 *
 * - DB에는 세계 안쪽 설정의 규칙 묶음(`w_world_private.rules`)에 적혀요. 없는 칸은 처음 값이에요(빈 세계도 바로 캐릭터를 만들 수 있게).
 * - 주스탯 · 특성 · 프로필 칸에는 **바뀌지 않는 번호(id)**가 있어요. 캐릭터는 이름이 아니라 번호로 점수를 적어서, GM이 이름을 고쳐도 안 끊겨요.
 * - 특성 한 줄에는 효과(e) · 단위(u) · 1점당 값(v)이 같이 있어요(W3-①). 효과가 없는 특성은 e가 빈 글자예요.
 * - 상태(bars) · 시작 아이템과 화폐(items · money) · 가방 칸(bag) · 장비칸(eq)은 W3-①이 더했어요. 저절로 회복(bars의 regen) · 사망과 부활(revive · reviveV · newChar)은 W8-①-나 · 끝에 닿으면(bars의 end · mut · grace · mutE)은 W8-②-나.
 * - 행동 횟수(acts · refill · refillH · refillBase)는 W5-③-가가 더했어요 — 종류는 엔진의 ACTS(조사 · 탐색 · 제작 · 키우기 · 훈련 · 회복) · 0 = 무제한.
 * - 화면과 서버가 같은 함수를 써요.
 */
import { lineText } from "./text-clean";
import { ACTS, TRAIT_EFFECTS, groupOf, isEffect, unitOf, type EffectKey } from "./engine/effects";
import type { Effect } from "./engine/types";
import { BARS, BAR_END, EQ_KINDS, GUN_SLOT, TRAIT_MODES, type BarEnd, type BarKey, type EqKind, type TraitMode } from "./keys";
import { BAG, BAR, EFFECT, MUT, REVIVE, RULE_LIMITS as R, SKILL, TIME } from "./limits";

export type StatDef = { id: string; n: string; d: string };
/** e = 효과 종류(빈 글자 = 없음) · u = 숫자 / % · v = 1점당 값 */
export type TraitDef = { id: string; n: string; d: string; e: EffectKey | ""; u: "n" | "p"; v: number };
/** ml = 여러 줄 */
export type PfDef = { id: string; n: string; ml: boolean };
/**
 * 상태 하나 — 켬 · 표시 이름 · 시작값 · 잠잘 때마다 저절로 회복(★ 시안 `regen` · 0 = 끔 · 오염도는 빼기) ·
 * 끝에 닿으면(★ 시안 `end` · `mut` · `grace` · `mutE` — W8-②-나): 사망 / 변이 / 아무 일 없음 · 변이 이름 · 유예 시간 · 변이한 동안 효과. 이 넷은 GM 쪽만 알아요(w_char_rules가 떼고 줘요)
 */
export type BarDef = { on: boolean; n: string; start: number; regen: number; end: BarEnd; mut: string; grace: number; mutE: Effect[] };
/** 시작 아이템 한 줄 — item = 아이템의 번호 */
export type StartItem = { item: string; n: number };
/** 장비칸 한 가지 — c = 칸 수 · k = 글형 / 그림형 */
export type EqDef = { id: string; n: string; c: number; k: EqKind };
/** 행동 횟수의 종류(★ 엔진 ACTS — 시안은 한글 이름이 열쇠지만 파일 · DB에는 영어로) */
export type ActKind = (typeof ACTS)[number];
/** 채우기(★ 시안 `refill`): 실제 하루마다 / GM이 채움 / 둘 다 */
export const REFILLS = ["day", "gm", "both"] as const;
/** 채우는 기준(★ D11 7장 · 13-6 `refillBase`): 실제 하루 / 세계 일차 */
export const REFILL_BASES = ["real", "day"] as const;
/** 부활 버튼(★ 시안 `revive`): 끔 · GM만 누름 · 본인도 누름 — 끔이면 부활 아이템과 스킬도 안 돼요 */
export const REVIVES = ["off", "gm", "self"] as const;
export type CharRules = {
  stats: StatDef[]; traits: TraitDef[]; total: number; trMode: TraitMode; trN: number; skill: boolean; /** 스킬 공개(★ `skillOpen` · 확정 2026-12-30 · 28 문서 8-9) — 켬 = 세계 안을 보는 모두 · 끔(처음 값) = 그 캐릭터의 주인과 GM 쪽만 */ skillOpen: boolean; /** 스킬을 쓸 때 대화방에 나오는 세계의 대사(★ skillSay.ts — 비우면 처음 글) */ skillSay: string; pf: PfDef[];
  bars: Record<BarKey, BarDef>; items: StartItem[]; money: number; /** 0 = 제한 없음 */ bag: number; eq: EqDef[];
  /** 행동 횟수 — 종류마다 하루 몇 번(0 = 무제한) · 채우기 · 채우는 시각(한국 시각) · 채우는 기준 */
  acts: Record<ActKind, number>; refill: (typeof REFILLS)[number]; refillH: number; refillBase: (typeof REFILL_BASES)[number];
  /** 사망 · 부활(W8-①-나) — 부활 버튼 · 부활하면 체력 · 사망 후 새 캐릭터(켜면 사망한 캐릭터를 "한 사람당 캐릭터 수"에 안 세요) */
  revive: (typeof REVIVES)[number]; reviveV: number; newChar: boolean;
};
export type RuleKey = keyof CharRules;
export const RULE_KEYS: readonly RuleKey[] = ["stats", "traits", "total", "trMode", "trN", "skill", "skillOpen", "skillSay", "pf", "bars", "items", "money", "bag", "eq", "acts", "refill", "refillH", "refillBase", "revive", "reviveV", "newChar"];
/** 상태의 원래 이름(설정 화면 · 이름을 비웠을 때) */
export const BAR_NAME: Record<BarKey, string> = { hp: "체력", pol: "오염도", men: "정신력" };

const END_0: Pick<BarDef, "end" | "mut" | "grace" | "mutE"> = { end: "none", mut: "", grace: MUT.grace0, mutE: [] };
/** 새 세계의 처음 값(시안 World-Set `W0`) */
export const RULES_0: CharRules = {
  stats: [
    { id: "s1", n: "힘", d: "들고 밀고 싸우기" },
    { id: "s2", n: "민첩", d: "피하고 빨리 움직이기" },
    { id: "s3", n: "관찰", d: "찾고 알아채기" },
    { id: "s4", n: "지능", d: "읽고 고치고 치료하기" },
  ],
  traits: [
    { id: "t1", n: "의술", d: "다친 사람 돌보기", e: "heal_dice", u: "n", v: 1 },
    { id: "t2", n: "전투경험", d: "싸움에 익숙함", e: "crit_rate", u: "p", v: 0.2 },
    { id: "t3", n: "요리사", d: "재료로 음식 만들기", e: "grade_prob", u: "p", v: 5 },
  ],
  total: R.total0,
  trMode: "none",
  trN: R.trN0,
  skill: true,
  skillOpen: false,
  skillSay: "",
  pf: [
    { id: "p1", n: "키", ml: false },
    { id: "p2", n: "특징", ml: true },
  ],
  // 기획서 "상태스탯 켜기 — 기본 체력만"
  // 끝에 닿으면 — 체력만 사망이고 나머지 둘은 GM이 정하기 전까지 아무 일 없음(이 칸이 없던 세계도 그대로 놀게 — D11-W8-2 3장 5번)
  bars: { hp: { on: true, n: BAR_NAME.hp, start: BAR.max, regen: 0, ...END_0, end: "death" }, pol: { on: false, n: BAR_NAME.pol, start: BAR.min, regen: 0, ...END_0 }, men: { on: false, n: BAR_NAME.men, start: BAR.max, regen: 0, ...END_0 } },
  items: [],
  money: 0,
  bag: BAG.bag0,
  eq: [
    { id: "e1", n: "무기", c: 1, k: "txt" },
    { id: "e2", n: "방어구", c: 1, k: "txt" },
  ],
  // 기획서 2장 "행동 횟수: 처음 값 무제한 · 횟수 채우기: 둘 다, 새벽 5시"(시안의 예시 값 탐색 3 · 훈련 2는 예시라 안 가져와요)
  acts: { search: 0, explore: 0, craft: 0, farm: 0, train: 0, heal: 0 },
  refill: "both",
  refillH: 5,
  refillBase: "real",
  revive: "off",
  reviveV: REVIVE.hp0,
  newChar: true,
};

const ID = /^[a-z][a-z0-9]{0,15}$/;
/** 화면이 새 줄에 붙이는 번호(앞 글자 = 종류) */
export function ruleId(kind: "s" | "t" | "p" | "e", taken: readonly { id: string }[]): string {
  for (;;) {
    const id = kind + Array.from(crypto.getRandomValues(new Uint8Array(6)), (x) => (x % 36).toString(36)).join("");
    if (!taken.some((x) => x.id === id)) return id;
  }
}
export const sameName = (a: string, b: string): boolean => a.normalize("NFC").trim().toLowerCase() === b.normalize("NFC").trim().toLowerCase();

/** 줄 목록 검사 — 수 · 번호 · 빈 이름 · 겹친 이름 · 글자 수. 하나라도 틀리면 null */
function rows<T>(raw: unknown, lim: { min: number; max: number }, name: number, make: (r: Record<string, unknown>, id: string, n: string) => T | null): T[] | null {
  if (!Array.isArray(raw) || raw.length < lim.min || raw.length > lim.max) return null;
  const out: T[] = [];
  const ids = new Set<string>();
  const names: string[] = [];
  for (const x of raw) {
    const r = x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : null;
    const n = r && lineText(r.n, name);
    if (!r || typeof r.id !== "string" || !ID.test(r.id) || ids.has(r.id) || !n || names.some((y) => sameName(y, n))) return null;
    const v = make(r, r.id, n);
    if (!v) return null;
    ids.add(r.id);
    names.push(n);
    out.push(v);
  }
  return out;
}
const withDesc = (r: Record<string, unknown>, id: string, n: string) => {
  const d = lineText(r.d ?? "", R.desc);
  return d === null ? null : { id, n, d };
};
/**
 * 판정 보너스의 단위는 숫자뿐이에요(확정 2026-12-25 · D11-W7-5 12-8 ⓒ — %는 아무 일도 안 했어요). 전에 %로 적어 둔 특성은 **읽을 때는 그대로 두고**(특성 목록이 통째로 처음 값이 되지 않게 · 셈에서는 여전히 0)
 * 특성을 고쳐 저장할 때 "고칠 것"으로 알려요
 */
export const oldPct = (t: Pick<TraitDef, "e" | "u">): boolean => t.e !== "" && t.u === "p" && groupOf(t.e) === "roll" && unitOf(t.e) === "N";
/** 특성 — 효과는 늘 켜져 있는 것만(TRAIT_EFFECTS). 효과 칸이 없던 때의 줄은 "없음"으로 읽어요 */
const withEffect = (r: Record<string, unknown>, id: string, n: string, stored = false): TraitDef | null => {
  const base = withDesc(r, id, n);
  if (!base) return null;
  if (r.e === undefined || r.e === "") return { ...base, e: "", u: "n", v: 1 };
  if (!(TRAIT_EFFECTS as readonly unknown[]).includes(r.e) || typeof r.v !== "number" || !(r.v >= EFFECT.per.min && r.v <= EFFECT.per.max)) return null;
  const e = r.e as EffectKey;
  const only = unitOf(e);
  if ((only === "p" && r.u !== "p") || (only === "N" && r.u !== "n" && !(stored && oldPct({ e, u: r.u as "n" | "p" }))) || (r.u !== "n" && r.u !== "p")) return null;
  return { ...base, e, u: r.u, v: Math.round(r.v * 100) / 100 };
};
/** 끝에 닿으면(W8-②-나) — 칸이 없으면 처음 값. 체력에는 "아무 일 없음"이 없어요. 효과는 여기서 모양만 봐요(세계에 맞는지는 저장하는 문 · 쓸 때 엔진이) */
function readEnd(k: BarKey, b: Record<string, unknown>): Pick<BarDef, "end" | "mut" | "grace" | "mutE"> | null {
  const end = b.end === undefined ? RULES_0.bars[k].end : b.end;
  const mut = lineText(b.mut ?? "", MUT.name);
  const grace = b.grace === undefined ? MUT.grace0 : int(b.grace, MUT.grace.min, MUT.grace.max);
  const mutE = b.mutE === undefined ? [] : b.mutE;
  if (!(BAR_END as readonly unknown[]).includes(end) || (k === "hp" && end === "none") || mut === null || grace === null) return null;
  if (!Array.isArray(mutE) || mutE.length > MUT.eff || !mutE.every((e) => !!e && typeof e === "object" && isEffect((e as { k?: unknown }).k))) return null;
  return { end: end as BarEnd, mut, grace, mutE: mutE as Effect[] };
}
/** 끝에 닿으면 변이인 상태가 하나라도 있나 — 변이 풀기 · 유예 늘리기를 쓸 수 있는 세계 */
export const mutates = (bars: Record<BarKey, { on: boolean; end?: BarEnd }>): boolean => BARS.some((k) => bars[k].on && bars[k].end === "mut");
/** 상태 셋 — 켠 것이 하나는 있어야 해요(시안 "하나 남은 상태는 못 꺼요") */
function readBars(raw: unknown): CharRules["bars"] | null {
  const r = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;
  if (!r) return null;
  const out = {} as CharRules["bars"];
  for (const k of BARS) {
    const b = r[k] && typeof r[k] === "object" ? (r[k] as Record<string, unknown>) : null;
    const n = b && lineText(b.n, BAR.name);
    const start = b && int(b.start, BAR.min, BAR.max);
    // 저절로 회복은 W8-①-나가 더한 칸이라 없으면 끔 — 오염도는 내려가는 것이 회복이라 빼기로 적어요
    const heal = b && (b.regen === undefined || b.regen === 0 ? 0 : int(k === "pol" ? -Number(b.regen) : b.regen, REVIVE.regen.min, REVIVE.regen.max));
    const end = b && readEnd(k, b);
    if (!b || typeof b.on !== "boolean" || n === null || (b.on && !n) || start === null || heal === null || !end || (b.on && end.end === "mut" && !end.mut)) return null;
    out[k] = { on: b.on, n: n || BAR_NAME[k], start, regen: k === "pol" && heal ? -heal : (heal ?? 0), ...end };
  }
  const on = BARS.filter((k) => out[k].on).map((k) => out[k].n);
  return on.length && !on.some((n, i) => on.findIndex((x) => sameName(x, n)) !== i) ? out : null;
}
const ITEM_ID = /^[A-Za-z0-9_-]{1,64}$/;
function readStart(raw: unknown): StartItem[] | null {
  if (!Array.isArray(raw) || raw.length > BAG.items.max) return null;
  const out: StartItem[] = [];
  for (const x of raw) {
    const r = x && typeof x === "object" ? (x as Record<string, unknown>) : {};
    const n = int(r.n, BAG.itemN.min, BAG.itemN.max);
    if (n === null || typeof r.item !== "string" || !ITEM_ID.test(r.item) || out.some((o) => o.item === r.item)) return null;
    out.push({ item: r.item, n });
  }
  return out;
}
const int = (x: unknown, min: number, max: number): number | null => (typeof x === "number" && Number.isInteger(x) && x >= min && x <= max ? x : null);

/** 칸 하나의 검사 — 틀리면 null. 총점은 주스탯 수와 같이 봐야 해서 rulesFit이 한 번 더 봐요 */
/** stored = 이미 저장된 것을 읽는 중(전에 되던 값을 봐줘요 — oldPct) */
export function checkRule(key: RuleKey, raw: unknown, stored = false): { value: CharRules[RuleKey] } | null {
  const wrap = (v: CharRules[RuleKey] | null) => (v === null ? null : { value: v });
  switch (key) {
    case "stats":
      return wrap(rows<StatDef>(raw, R.stats, R.statName, withDesc));
    case "traits":
      return wrap(rows<TraitDef>(raw, R.traits, R.traitName, (r, id, n) => withEffect(r, id, n, stored)));
    case "pf":
      return wrap(rows<PfDef>(raw, R.pf, R.pfName, (r, id, n) => (typeof r.ml === "boolean" ? { id, n, ml: r.ml } : null)));
    case "total":
      return wrap(int(raw, R.stats.min * R.stat.min, R.stats.max * R.stat.max));
    case "trN":
      return wrap(int(raw, R.trN.min, R.trN.max));
    case "trMode":
      return wrap((TRAIT_MODES as readonly unknown[]).includes(raw) ? (raw as TraitMode) : null);
    case "skill":
    case "skillOpen":
      return wrap(typeof raw === "boolean" ? raw : null);
    case "skillSay":
      return wrap(lineText(raw, SKILL.head));
    case "bars":
      return wrap(readBars(raw));
    case "items":
      return wrap(readStart(raw));
    case "money":
      return wrap(int(raw, BAG.money.min, BAG.money.max));
    case "bag":
      return wrap(int(raw, 0, BAG.bag.max));
    case "acts": {
      const r = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;
      if (!r || Object.keys(r).some((k) => !(ACTS as readonly string[]).includes(k))) return null;
      const out = {} as Record<ActKind, number>;
      for (const k of ACTS) {
        const v = r[k] === undefined ? 0 : int(r[k], TIME.act.min, TIME.act.max);
        if (v === null) return null;
        out[k] = v;
      }
      return wrap(out);
    }
    case "refill":
      return wrap((REFILLS as readonly unknown[]).includes(raw) ? (raw as CharRules["refill"]) : null);
    case "refillH":
      return wrap(int(raw, TIME.refillH.min, TIME.refillH.max));
    case "refillBase":
      return wrap((REFILL_BASES as readonly unknown[]).includes(raw) ? (raw as CharRules["refillBase"]) : null);
    case "revive":
      return wrap((REVIVES as readonly unknown[]).includes(raw) ? (raw as CharRules["revive"]) : null);
    case "reviveV":
      return wrap(int(raw, REVIVE.hp.min, REVIVE.hp.max));
    case "newChar":
      return wrap(typeof raw === "boolean" ? raw : null);
    case "eq":
      return wrap(
        rows<EqDef>(raw, BAG.eq, BAG.eqName, (r, id, n) => {
          const c = int(r.c, BAG.eqN.min, BAG.eqN.max);
          return c !== null && id !== GUN_SLOT && (EQ_KINDS as readonly unknown[]).includes(r.k) ? { id, n, c, k: r.k as EqKind } : null;
        }),
      );
  }
}
/** 주스탯 수에 맞는 총점의 범위(하나에 최소 1 · 최대 10) */
export const totalRange = (n: number): { min: number; max: number } => ({ min: n * R.stat.min, max: n * R.stat.max });
export const rulesFit = (r: Pick<CharRules, "stats" | "total">): boolean => r.total >= totalRange(r.stats.length).min && r.total <= totalRange(r.stats.length).max;

/** 저장된 묶음 → 규칙. 없는 칸 · 모양이 틀린 칸은 처음 값으로(총점이 범위를 벗어나면 가까운 쪽으로) */
export function readRules(raw: unknown): CharRules {
  const r = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const get = <K extends RuleKey>(k: K): CharRules[K] => {
    const c = r[k] === undefined ? null : checkRule(k, r[k], true);
    return (c ? c.value : RULES_0[k]) as CharRules[K];
  };
  const stats = get("stats");
  const lim = totalRange(stats.length);
  return { stats, traits: get("traits"), total: Math.min(lim.max, Math.max(lim.min, get("total"))), trMode: get("trMode"), trN: get("trN"), skill: get("skill"), skillOpen: get("skillOpen"), skillSay: get("skillSay"), pf: get("pf"), bars: get("bars"), items: get("items"), money: get("money"), bag: get("bag"), eq: get("eq"),
    acts: get("acts"), refill: get("refill"), refillH: get("refillH"), refillBase: get("refillBase"),
    revive: get("revive"), reviveV: get("reviveV"), newChar: get("newChar") };
}

/**
 * 캐릭터가 있는 세계에서 막는 것(시안 11-1 "진행 중에는 잠김" · Y34) — 막히면 그 칸의 이름.
 * 주스탯 = 더하기 · 지우기(이름 · 설명 · 차례는 됨) / 총점 / 특성 · 프로필 칸 = 지우기(더하기는 됨) / 프로필 칸의 한 줄 ↔ 여러 줄 /
 * 상태 켜고 끄기(이름 · 시작값은 됨) / 장비칸 더하기 · 지우기 · 칸 수(이름 · 모양 · 차례는 됨). 가방 칸은 "지금 가장 많이 든 수"를 알아야 해서 서버가 따로 봐요(bagShort)
 */
export function lockedChange(now: CharRules, next: CharRules): RuleKey | null {
  const ids = (l: readonly { id: string }[]) => new Set(l.map((x) => x.id));
  const [s, t, p] = [ids(next.stats), ids(next.traits), new Map(next.pf.map((x) => [x.id, x.ml]))];
  if (next.stats.length !== now.stats.length || now.stats.some((x) => !s.has(x.id))) return "stats";
  if (next.total !== now.total) return "total";
  if (now.traits.some((x) => !t.has(x.id))) return "traits";
  if (now.pf.some((x) => p.get(x.id) !== x.ml)) return "pf";
  if (BARS.some((k) => now.bars[k].on !== next.bars[k].on)) return "bars";
  const e = new Map(next.eq.map((x) => [x.id, x.c]));
  if (next.eq.length !== now.eq.length || now.eq.some((x) => e.get(x.id) !== x.c)) return "eq";
  return null;
}
/** 가방 칸을 지금 가장 많이 든 수(held) 밑으로 줄이려 하나 */
export const bagShort = (next: number, held: number): boolean => next > 0 && next < held;
/** 켠 상태(차례대로) */
export const barsOn = (r: Pick<CharRules, "bars">): BarKey[] => BARS.filter((k) => r.bars[k].on);

/** 특성 단계가 있나(포인트를 나누고 · 특성이 하나라도 있을 때) */
export const hasTraits = (r: CharRules): boolean => r.trMode === "give" && r.traits.length > 0;
