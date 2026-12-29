/**
 * 아이템과 목록 설정(W3-① · 시안 11-3 › 아이템 · D6b 5-5) — 화면 저장(W9-②) · 세계관 파일(W10-③) · 백업 · 연습 물건이 모두 이 검사를 지나요.
 * 목록 설정(분류 · 희귀도 · 화폐 이름)은 세계 설정의 규칙 묶음 안(`rules.lists`)에 있어요(D6b 17장 4번).
 */
import { durationsOf } from "./engine/effects";
import type { Amt, Effect, ItemDef } from "./engine/types";
import { validEffect, type EffectWorld } from "./engine/valid";
import { GRADES, ITEM_UNITS, ITEM_WHEN, METHODS, RAR_COLORS, type Method, type RarColor } from "./keys";
import { BATTLE, BOARDS, HAPPEN, ITEM_LIMITS as L } from "./limits";
import { BOND_0, bondSetOf, type BondSet } from "./bonds";
import { MAD_SET_0, readMadSet, type MadSet } from "./minds";
import { lineText, bodyText } from "./text-clean";
import { shotOf } from "./fit";

export type CatDef = { id: string; n: string; m: Method; /** 장착 분류의 공격 스탯(주스탯 번호 · 빈 값 = 세계 기본) */ a: string };
export type RarDef = { id: string; n: string; c: RarColor; w: number };
/** 게시판(목록 설정 › 퀘스트 — 시안 `boards` · W6-②): m = gm 건 것 모두 / rand 무작위로 바뀜 · c = 한 번에 보이는 수 · h = 바뀌는 시간(실제 시간) */
export type BoardDef = { id: string; n: string; m: "gm" | "rand"; c: number; h: number };
export type Lists = { boards: BoardDef[]; cats: CatDef[]; rars: RarDef[]; coin: string; /** MPC 호감도 쓰기(목록 설정 › MPC 공통 — 시안 `CF.mp.loveW` · 처음 값 켬 · W6-①) */ loveW: boolean; /** 광기 표를 뽑는 때(★ `madness` — 시안 `CF.md` · W8-②-나) */ madness: MadSet; /** 유대 설정(★ `bond` — 시안 `CF.bd` · W7-⑤) */ bond: BondSet };

/** 기본 세트의 분류 다섯 · 희귀도 넷 · 화폐(시안 `DATA_BASE`) — 목록 설정을 고치는 화면은 W9-② */
export const LISTS_0: Lists = {
  boards: [],
  cats: [
    { id: "c1", n: "소모품", m: "use", a: "" },
    { id: "c2", n: "장비", m: "equip", a: "" },
    { id: "c3", n: "재료", m: "mat", a: "" },
    { id: "c4", n: "중요", m: "key", a: "" },
    { id: "c5", n: "배우기", m: "learn", a: "" },
  ],
  rars: [
    { id: "r1", n: "흔함", c: "gray", w: 100 },
    { id: "r2", n: "드묾", c: "blue", w: 30 },
    { id: "r3", n: "귀함", c: "purple", w: 8 },
    { id: "r4", n: "전설", c: "gold", w: 1 },
  ],
  coin: "코인",
  loveW: true,
  madness: MAD_SET_0,
  bond: BOND_0,
};

const ID = /^[a-z][a-z0-9]{0,15}$/;
const FILE = /^[A-Za-z0-9_-]{1,120}$/;
type Raw = Record<string, unknown>;
const obj = (x: unknown): Raw => (x && typeof x === "object" && !Array.isArray(x) ? (x as Raw) : {});
const int = (x: unknown, r: { min: number; max: number }): number | null => (typeof x === "number" && Number.isInteger(x) && x >= r.min && x <= r.max ? x : null);

function list<T extends { id: string; n: string }>(raw: unknown, lim: { min: number; max: number }, max: number, make: (r: Raw, id: string, n: string) => T | null): T[] | null {
  if (!Array.isArray(raw) || raw.length < lim.min || raw.length > lim.max) return null;
  const out: T[] = [];
  for (const x of raw) {
    const r = obj(x);
    const n = lineText(r.n, max);
    const v = typeof r.id === "string" && ID.test(r.id) && n && !out.some((o) => o.id === r.id || o.n === n) ? make(r, r.id, n) : null;
    if (!v) return null;
    out.push(v);
  }
  return out;
}
/** 저장된 목록 설정 → 쓰는 모양. 없거나 틀린 갈래는 기본 세트로 */
export function readLists(raw: unknown): Lists {
  const r = obj(raw);
  return {
    boards: list<BoardDef>(r.boards, { min: 0, max: BOARDS.max }, BOARDS.name, (x, id, n) => {
      const c = int(x.c ?? 3, BOARDS.n);
      const h = int(x.h ?? 24, BOARDS.h);
      return c !== null && h !== null && (x.m === "gm" || x.m === "rand") ? { id, n, m: x.m, c, h } : null;
    }) ?? LISTS_0.boards,
    cats: list<CatDef>(r.cats, L.cats, L.catName, (x, id, n) => ((METHODS as readonly unknown[]).includes(x.m) ? { id, n, m: x.m as Method, a: typeof x.a === "string" && ID.test(x.a) ? x.a : "" } : null)) ?? LISTS_0.cats,
    rars: list<RarDef>(r.rars, L.rars, L.rarName, (x, id, n) => {
      const w = int(x.w, L.weight);
      return w !== null && (RAR_COLORS as readonly unknown[]).includes(x.c) ? { id, n, c: x.c as RarColor, w } : null;
    }) ?? LISTS_0.rars,
    coin: lineText(r.coin, L.coin) || LISTS_0.coin,
    loveW: r.loveW !== false,
    madness: readMadSet(r.madness),
    bond: bondSetOf({ lists: r }),
  };
}
/** 분류의 쓰는 방식 — 없어진 분류는 "재료"(직접 못 씀)로 쳐요 */
export const methodOf = (lists: Lists, cat: string): Method => lists.cats.find((c) => c.id === cat)?.m ?? "mat";

export type ItemFault = "n" | "cat" | "rar" | "pic" | "d" | "say" | "eff" | "when" | "slot" | "left" | "unit" | "stack" | "price" | "am" | "hit" | "dmg";
const REF = /^[A-Za-z0-9_-]{1,64}$/;
/** 피해값(숫자 + 주사위 · 면이 0이면 n은 그냥 숫자 — 블록의 개수 칸과 같은 약속) — 0뿐인 것은 틀린 것(때려도 아무 일이 없어서) */
function amt(x: unknown): Amt | null {
  const r = obj(x);
  const [n, m, add] = [int(r.n ?? 0, { min: 0, max: HAPPEN.dice.n }), int(r.m ?? 0, { min: 0, max: HAPPEN.dice.m }), int(r.add ?? 0, { min: 0, max: HAPPEN.dice.add })];
  if (n === null || m === null || add === null || (n === 0 && m > 0) || n + add === 0) return null;
  return { n, m, add };
}
/**
 * 아이템 한 개의 검사 — eq = 이 세계의 장비칸 번호들. 쓰는 방식에 안 맞는 칸은 처음 값으로 돌려놔요(안 쓰는 칸에 옛 값이 남지 않게).
 * 효과는 놓이는 곳을 쓰는 방식이 정해요: 장착 = equip / 쓰기 · 배우기 = item
 */
export function checkItem(id: string, raw: unknown, lists: Lists, world: EffectWorld, eq: readonly { id: string }[]): { ok: true; value: ItemDef } | { ok: false; why: ItemFault[] } {
  const r = obj(raw);
  const why = new Set<ItemFault>();
  const n = lineText(r.n, L.name);
  if (!n) why.add("n");
  const cat = lists.cats.find((c) => c.id === r.cat);
  if (!cat) why.add("cat");
  const rar = lists.rars.find((c) => c.id === (r.rar ?? lists.rars[0]!.id));
  if (!rar) why.add("rar");
  const pic = r.pic === null || r.pic === undefined ? null : typeof r.pic === "string" && FILE.test(r.pic) ? r.pic : undefined;
  if (pic === undefined) why.add("pic");
  const itemFit = pic ? shotOf(r.pic_fit, "std") : undefined;
  const d = bodyText(r.d ?? "", L.desc);
  if (d === null) why.add("d");
  const say = lineText(r.say ?? "", L.say);
  if (say === null) why.add("say");
  const m = cat?.m ?? "mat";
  const acts = m === "use" || m === "learn" || m === "equip";
  const when = acts && m !== "learn" ? (ITEM_WHEN as readonly unknown[]).includes(r.when ?? "any") ? ((r.when ?? "any") as ItemDef["when"]) : null : "any";
  if (!when) why.add("when");
  const ctx = m === "equip" ? "equip" : "item";
  const readAll = (x: unknown): Effect[] => {
    if (!Array.isArray(x) || x.length > L.effects) return why.add("eff"), [];
    return x.flatMap((e) => {
      const got = validEffect(e, { ctx, when: when ?? "any" }, world);
      if (!got.ok) why.add("eff");
      return got.ok ? [got.value] : [];
    });
  };
  const byG = acts && m !== "learn" && Array.isArray(r.effG);
  const eff = acts && !byG ? readAll(r.eff ?? []) : [];
  // 적힌 등급만큼(세계 등급은 다섯까지 — 그보다 높은 등급의 물건은 마지막 줄을 써요 · bag.ts effectsOf)
  const effG = byG ? GRADES.slice(0, Math.max(1, (r.effG as unknown[]).length)).map((g) => readAll((r.effG as unknown[])[g] ?? [])) : null;
  const slot = m === "equip" ? (eq.find((e) => e.id === r.slot)?.id ?? null) : "";
  if (slot === null) why.add("slot");
  const left = m === "equip" ? int(r.left ?? L.left0, L.left) : L.left0;
  if (left === null) why.add("left");
  const unit = m === "equip" ? ((ITEM_UNITS as readonly unknown[]).includes(r.unit ?? "turn") ? ((r.unit ?? "turn") as ItemDef["unit"]) : null) : "turn";
  if (!unit) why.add("unit");
  const stack = int(r.stack ?? (m === "equip" || m === "gun" ? 1 : L.stack0), L.stack);
  // 총 · 탄환(W8-① · 28 문서 8-4) — 총은 맞는 탄환을 여러 가지 정할 수 있어요(그 번호가 진짜 탄환인지는 쓸 때 봐요)
  const g = obj(r.gun);
  const am = m === "gun" ? (Array.isArray(g.am) && g.am.length <= BATTLE.am && g.am.every((x) => typeof x === "string" && REF.test(x)) ? [...new Set(g.am as string[])] : null) : [];
  if (am === null) why.add("am");
  const hit = m === "gun" ? amt(g.hit) : null;
  if (m === "gun" && !hit) why.add("hit");
  const dmg = m === "ammo" ? amt(obj(r.ammo).dmg) : null;
  if (m === "ammo" && !dmg) why.add("dmg");
  if (stack === null) why.add("stack");
  // 중요 아이템은 늘 팔 수 없고 · 주고받을 수 없어요
  const noSell = m === "key" || r.noSell === true;
  const price = (x: unknown): number | null | undefined => (noSell || x === null || x === undefined ? null : (int(x, L.price) ?? undefined));
  const [buy, sell] = [price(r.buy), price(r.sell)];
  if (buy === undefined || sell === undefined) why.add("price");
  if (why.size) return { ok: false, why: [...why] };
  return { ok: true, value: { id, n: n!, cat: cat!.id, rar: rar!.id, pic: pic!, ...(itemFit ? { pic_fit: itemFit } : {}), d: d!, say: say!, eff, effG, when: when!, slot: slot!, left: left!, unit: unit!, stack: stack!, noSell, buy: buy!, sell: sell!, give: m !== "key" && r.give !== false, ...(hit ? { gun: { am: am!, hit } } : {}), ...(dmg ? { ammo: { dmg } } : {}) } };
}

/** 저장된 내용 묶음 → 아이템. 저장할 때 검사한 것이라 여기서는 모양만 다시 맞춰요 — 그 뒤에 규칙이 바뀌어 안 맞게 된 효과는 **그 줄만** 빼요 */
export function readItem(id: string, name: string, data: unknown, lists: Lists, world: EffectWorld, eq: readonly { id: string }[]): ItemDef {
  const r = obj(data);
  const full = checkItem(id, { ...r, n: name }, lists, world, eq);
  if (full.ok) return full.value;
  const m = methodOf(lists, typeof r.cat === "string" ? r.cat : "");
  const ctx = m === "equip" ? "equip" : "item";
  const when = (ITEM_WHEN as readonly unknown[]).includes(r.when) ? (r.when as ItemDef["when"]) : "any";
  const good = (x: unknown) => (Array.isArray(x) ? x.filter((e) => validEffect(e, { ctx, when }, world).ok) : []);
  const soft: Raw = {
    n: name || "?", cat: lists.cats.some((c) => c.id === r.cat) ? r.cat : lists.cats.find((c) => c.m === "mat")?.id ?? lists.cats[0]!.id, rar: lists.rars.some((x) => x.id === r.rar) ? r.rar : lists.rars[0]!.id,
    pic: typeof r.pic === "string" ? r.pic : null, pic_fit: r.pic_fit, d: typeof r.d === "string" ? r.d : "", say: typeof r.say === "string" ? r.say : "", when,
    ...(Array.isArray(r.effG) ? { effG: r.effG.map(good) } : { eff: good(r.eff) }),
    slot: r.slot, left: r.left, unit: r.unit, stack: r.stack, noSell: r.noSell, buy: r.buy, sell: r.sell, give: r.give, gun: r.gun, ammo: r.ammo,
  };
  const again = checkItem(id, soft, lists, world, eq);
  const size = (x: unknown): number => (Array.isArray(x) ? x.length : 0);
  const lost = Array.isArray(r.effG) ? r.effG.some((g, i) => size(g) > size((soft.effG as unknown[])[i])) : size(r.eff) > size(soft.eff);
  if (again.ok) return lost ? { ...again.value, lost: true } : again.value;
  // 장비칸이 없어진 장비 등 — 들고는 있되 쓸 수는 없는 물건으로
  const mat = lists.cats.find((c) => c.m === "mat")?.id ?? lists.cats[0]!.id;
  return { id, n: name || "?", cat: again.why.includes("slot") ? (soft.cat as string) : mat, rar: soft.rar as string, pic: null, d: lineText(soft.d, L.desc) ?? "", say: "", eff: [], effG: null, when: "any", slot: "", left: L.left0, unit: "turn", stack: L.stack0, noSell: true, buy: null, sell: null, give: r.give !== false };
}

/** 특성에 붙인 효과가 그 자리에 맞나(세계 설정이 같이 써요) */
export const traitFits = (k: Parameters<typeof durationsOf>[1]): boolean => durationsOf("trait", k).length > 0;

/** 세계 설정 › 시스템 › 상점(W6-① — 규칙 묶음의 lists에서 두 칸만 · 세계 설정 칸과 같은 모양) */
export function shopOf(rules: unknown): { coin: string; loveW: boolean } {
  const r = rules && typeof rules === "object" && !Array.isArray(rules) ? (rules as Record<string, unknown>) : {};
  const l = readLists(r.lists);
  return { coin: l.coin, loveW: l.loveW };
}
