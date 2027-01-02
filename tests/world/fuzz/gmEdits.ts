import { entryOpenOf, type EntryOpen, type FlagRow } from "@/lib/world/blockEdit/form";
import { readEntry } from "@/lib/world/engine/blocks";
import { BAR_END, METHODS, SYSTEMS } from "@/lib/world/keys";
import type { ListOpen } from "@/lib/world/lists/types";
import type { PlaceOpen } from "@/lib/world/placeEdit/form";
import { REVIVES, type CharRules } from "@/lib/world/rules";
import { makeFlow, type Palette, type RawBlock, type Rng } from "./gen";

/**
 * GM 화면이 하는 저장을 **무작위로 만드는 쪽**(9단계 뒤 검토 · D11-review-9 2장) — 세계 설정 · 목록 관리 · 장소와 지도 편집 · 블록 편집기의 저장 문에 보낼 값.
 *
 * 여기서 만든 값은 그대로 **진짜 저장 문**에 보내요. 문이 받아 주면 그것이 "GM 화면이 만들 수 있는 조합"이고, 거절하면 그 걸음은 없던 일이에요
 * (검사를 시험 쪽에 다시 적지 않아요 — 문의 검사가 곧 기준이라서). 그래서 일부러 **말이 안 되는 것**(쓰는 중인 것 지우기 · 없는 스탯 고르기)도 섞어요.
 */
type Raw = Record<string, unknown>;
export type Look = {
  /** w_get의 GM 쪽 칸 묶음 */ side: Raw & { rules: CharRules; sys: Record<string, boolean> };
  rows: ListOpen[];
  /** 목록 설정(분류 · 희귀도 · 게시판 …) */ cfg: Raw;
  places: PlaceOpen[];
  map: Raw;
  entries: EntryOpen[];
  flags: FlagRow[];
};
export type Edit = { door: "w_save" | "w_list_save" | "w_place_save" | "w_block_save"; what: string; arg: Raw; /** 지우는 것의 번호(저장되면 어디에도 안 남아야 해요) */ gone?: string };

const put = (k: string, from: unknown, to: unknown): Edit => ({ door: "w_save", what: `세계 설정 › ${k}`, arg: { [k]: { from, to } } });
/** 묶음 안의 켬/끔 칸 하나를 뒤집어요 */
function flip(r: Rng, x: unknown): Raw | null {
  const o = (x ?? {}) as Raw;
  const keys = Object.keys(o).filter((k) => typeof o[k] === "boolean");
  if (!keys.length) return null;
  const k = r.pick(keys);
  return { ...o, [k]: !o[k] };
}

/** 캐릭터가 있으면 잠기는 칸(주스탯 · 특성 · 상태 켜고 끄기 · 장비칸 · 시간대)을 고치는 번호 — 캐릭터가 없는 세계에서 자주 골라요 */
const DEEP = [3, 4, 5, 5, 5, 6, 6, 8, 10];
/** 세계 설정의 저장 하나 — deep = 잠기는 칸을 자주 */
export function setEdit(r: Rng, l: Look, deep = false): Edit | null {
  const s = l.side;
  const ru = s.rules;
  const roll = s.roll as Raw;
  const time = s.time as Raw;
  const refs = ["", ...ru.stats.map((x) => x.id), ...ru.traits.map((x) => x.id), "s-none"];
  const spots = ["", ...l.places.filter((p) => !p.isArea).map((p) => p.id)];
  switch (deep && r.chance(0.6) ? r.pick(DEEP) : r.int(0, 21)) {
    case 0: case 1: case 2: {
      // 시스템 켜고 끄기 — 하나에서 넷
      const to = { ...s.sys };
      for (let i = r.int(1, 4); i > 0; i--) { const k = r.pick(SYSTEMS); to[k] = !to[k]; }
      return put("sys", s.sys, to);
    }
    case 3: case 4: {
      // 상태 — 켜고 끄기 · 끝에 닿으면 · 저절로 회복
      const k = r.pick(["hp", "pol", "men"] as const);
      const b = ru.bars[k];
      const end = r.pick(BAR_END);
      const to = r.chance(0.5) ? { ...b, on: !b.on } : { ...b, end, mut: end === "mut" ? b.mut || "변한 것" : b.mut, regen: r.pick([0, 0, 10]) * (k === "pol" ? -1 : 1) };
      return put("bars", ru.bars, { ...ru.bars, [k]: to });
    }
    case 5: {
      // 주스탯 — 하나 빼거나 더해요(총점도 같이 맞춰요 · 캐릭터가 있으면 문이 막아요)
      const stats = r.chance(0.6) && ru.stats.length > 1 ? ru.stats.filter((_, i) => i !== r.int(0, ru.stats.length - 1)) : [...ru.stats, { id: `sz${r.int(100, 999)}`, n: `새 스탯 ${r.int(1, 99)}`, d: "" }];
      const total = Math.max(stats.length, Math.min(stats.length * 10, ru.total));
      return { door: "w_save", what: "세계 설정 › 주스탯", arg: { stats: { from: ru.stats, to: stats }, ...(total === ru.total ? {} : { total: { from: ru.total, to: total } }) } };
    }
    case 6:
      return ru.traits.length ? put("traits", ru.traits, ru.traits.filter((_, i) => i !== r.int(0, ru.traits.length - 1))) : put("trMode", ru.trMode, "give");
    case 7:
      return put("trMode", ru.trMode, ru.trMode === "give" ? "none" : "give");
    case 8: {
      const eq = r.chance(0.5) && ru.eq.length ? ru.eq.filter((_, i) => i !== r.int(0, ru.eq.length - 1)) : ru.eq.map((e, i) => (i === 0 ? { ...e, c: r.int(1, 3) } : e));
      return put("eq", ru.eq, eq);
    }
    case 9:
      return put("acts", ru.acts, Object.fromEntries(Object.keys(ru.acts).map((k) => [k, r.pick([0, 0, 1, 2, 3])])));
    case 10:
      return r.chance(0.5) ? put("tzOn", time.tzOn, !time.tzOn) : put("tzN", time.tzN, r.pick([["낮", "밤"], ["아침", "낮", "밤"], ["새벽", "아침", "낮", "저녁", "밤", "심야"]]));
    case 11:
      return put("revive", ru.revive, r.pick(REVIVES));
    case 12:
      return r.chance(0.5) ? put("bag", ru.bag, r.pick([0, 3, 40])) : put("skill", ru.skill, !ru.skill);
    case 13: {
      // 판정 · 주사위
      const k = r.pick(["critOn", "coop", "show", "dieM", "dieN", "succ"] as const);
      const to = k === "critOn" ? !roll.critOn : k === "coop" ? r.pick(["a", "b"]) : k === "show" ? r.pick(["calc", "res"]) : k === "dieM" ? r.pick([4, 6, 10, 20, 100]) : k === "dieN" ? r.int(1, 5) : r.pick([1, 10, 60]);
      return put(k, roll[k], to);
    }
    case 14: case 15: {
      // 전투 설정 — 스탯(없는 것도) · 깨어날 장소 · 켬/끔
      const c = s.combatSet as Raw;
      const k = r.pick(["atk", "def", "flee", "item", "pet", "miss", "wipe", "log", "crHow", "crEff", "turn"] as const);
      const to: Raw = { ...c };
      if (k === "atk" || k === "def" || k === "flee") to[k] = r.pick(refs);
      else if (k === "item" || k === "pet") to[k] = !c[k];
      else if (k === "miss") to.miss = c.miss === "skip" ? "hit" : "skip";
      else if (k === "wipe") Object.assign(to, c.wipe === "rule" ? { wipe: "faint", wipeTo: r.pick(spots) } : { wipe: "rule" });
      else if (k === "log") to.log = c.log === "full" ? "short" : "full";
      else if (k === "crHow") to.crHow = r.pick(["range", "pct", "both"]);
      else if (k === "crEff") to.crEff = c.crEff === "x2" ? "add" : "x2";
      else to.turn = r.pick([1, 10]);
      return put("combatSet", c, to);
    }
    case 16: {
      const h = s.healSet as Record<string, Raw>;
      const k = r.pick(["hp", "pol", "men"]);
      const f = r.pick(["who", "where", "stat"]);
      const v = f === "who" ? r.pick(["all", "pair", "off"]) : f === "where" ? r.pick(["both", "out"]) : r.pick(refs);
      return put("healSet", h, { ...h, [k]: { ...h[k], [f]: v } });
    }
    case 17: {
      const k = r.pick(["pairSet", "sparSet", "craftSet", "farmSet", "boxSet", "letterSet", "shop", "dexSet"]);
      if (k === "dexSet") { const d = s.dexSet as unknown as Raw; const x = r.pick(Object.keys(d)); return put(k, d, { ...d, [x]: d[x] === "q" ? "hide" : "q" }); }
      const to = flip(r, s[k]);
      return to ? put(k, s[k], to) : null;
    }
    case 18: {
      const m = s.map as Raw;
      return r.chance(0.5) ? put("map", m, { ...m, linkOnly: !m.linkOnly }) : put("map", m, { ...m, start: r.pick(spots) });
    }
    case 19:
      return put("refill", ru.refill, r.pick(["day", "gm", "both"]));
    case 20:
      return put("refillBase", ru.refillBase, r.pick(["real", "day"]));
    default:
      return put("newChar", ru.newChar, !ru.newChar);
  }
}

/** 목록 관리의 저장 하나 — 지우기 · 숨기기 · 덜 채움 · 이름 바꾸기 · 칸 비우기 · 목록 설정 */
export function listEdit(r: Rng, l: Look): Edit | null {
  const one = (x: ListOpen, what: string): Edit => ({ door: "w_list_save", what: `목록 › ${x.kind} 〈${x.n}〉 ${what}`, arg: { items: [x], cfg: {} } });
  const p = r.int(0, 11);
  if (p >= 10) {
    // 목록 설정 — 분류의 쓰는 방식을 바꾸거나 · 줄 하나를 빼요
    const k = r.pick(["cats", "cats", "rars", "boards"]);
    const now = (l.cfg[k] ?? []) as Raw[];
    if (!now.length) return null;
    const i = r.int(0, now.length - 1);
    const to = k === "cats" && r.chance(0.6) ? now.map((c, j) => (j === i ? { ...c, m: r.pick(METHODS) } : c)) : now.filter((_, j) => j !== i);
    return { door: "w_list_save", what: `목록 설정 › ${k} 〈${String(now[i]!.n)}〉`, arg: { items: [], cfg: { [k]: { from: now, to } } } };
  }
  if (!l.rows.length) return null;
  const x = r.pick(l.rows);
  if (p <= 2) return { ...one({ ...x, del: true } as ListOpen, "지우기"), gone: x.id };
  if (p <= 4) return one({ ...x, hidden: !x.hidden }, x.hidden ? "다시 보이기" : "숨기기");
  if (p === 5) return one({ ...x, n: `${x.n.slice(0, 12)} ${r.int(2, 99)}` }, "이름 바꾸기");
  if (p === 6) return one({ ...x, draft: !x.draft }, x.draft ? "덜 채움 풀기" : "덜 채움으로");
  // 칸을 하나에서 셋 비우고 덜 채움으로(쓰다 만 항목)
  const d = { ...x.d };
  const keys = Object.keys(d);
  for (let i = r.int(1, 3); i > 0 && keys.length; i--) delete d[keys.splice(r.int(0, keys.length - 1), 1)[0]!];
  return one({ ...x, d, draft: p === 7 ? x.draft : true }, "칸 비우기");
}

/** 장소 · 지도 편집의 저장 하나 */
export function placeEdit(r: Rng, l: Look): Edit | null {
  if (!l.places.length) return null;
  const x = r.pick(l.places);
  const p = r.int(0, 5);
  const one = (y: PlaceOpen, what: string): Edit => ({ door: "w_place_save", what: `장소 〈${x.n}〉 ${what}`, arg: { items: [y] } });
  if (p <= 1) return { ...one({ ...x, del: true } as PlaceOpen, "지우기"), gone: x.id };
  if (p === 2) return one({ ...x, draft: !x.draft }, x.draft ? "덜 채움 풀기" : "덜 채움으로");
  if (p === 3) return { door: "w_place_save", what: "지도 › 연결된 곳만", arg: { items: [], map: { from: l.map, to: { ...l.map, linkOnly: !l.map.linkOnly } } } };
  const d = { ...x.d };
  const keys = Object.keys(d);
  if (keys.length) delete d[r.pick(keys)];
  return one({ ...x, d, draft: true }, "칸 비우기");
}

/** 블록 편집기의 저장 하나 — 진입 지우기 · 덜 채움 · 장소 옮기기 · 블록 하나 빼기 · 플래그 지우기와 이름 바꾸기 */
export function blockEdit(r: Rng, l: Look): Edit | null {
  const p = r.int(0, 7);
  if (p >= 6) {
    if (!l.flags.length) return null;
    const f = r.pick(l.flags);
    return { door: "w_block_save", what: `플래그 〈${f.n}〉 ${p === 6 ? "지우기" : "이름 바꾸기"}`, arg: { items: [], flags: p === 6 ? { del: [f.id] } : { name: [{ id: f.id, n: `${f.n.slice(0, 10)} ${r.int(2, 99)}` }] } }, ...(p === 6 ? { gone: f.id } : {}) };
  }
  const list = l.entries.filter((e) => !e.lazy);
  if (!list.length) return null;
  const x = r.pick(list);
  const one = (y: Raw, what: string): Edit => ({ door: "w_block_save", what: `진입 〈${x.n}〉 ${what}`, arg: { items: [y] } });
  if (p <= 1) return { ...one({ ...x, del: true }, "지우기"), gone: x.id };
  if (p === 2) return one({ ...x, draft: !x.draft }, x.draft ? "덜 채움 풀기" : "덜 채움으로");
  if (p === 3) return one({ ...x, place: r.chance(0.3) || !l.places.length ? null : r.pick(l.places).id }, "장소 옮기기");
  if (p === 4 && x.blocks.length > 1) return one({ ...x, blocks: x.blocks.filter((_, i) => i !== r.int(0, x.blocks.length - 1)) }, "블록 하나 빼기");
  // 블록의 칸 하나를 비워요(쓰다 만 블록)
  if (!x.blocks.length) return null;
  const i = r.int(0, x.blocks.length - 1);
  const v = { ...x.blocks[i]!.v };
  const keys = Object.keys(v);
  if (keys.length) delete v[r.pick(keys)];
  return one({ ...x, draft: r.chance(0.5) ? true : x.draft, blocks: x.blocks.map((b, j) => (j === i ? { ...b, v } : b)) }, "블록의 칸 비우기");
}

/** deep = 캐릭터가 없는 세계(세계 설정의 잠기는 칸까지 바뀌어요) */
export function anyEdit(r: Rng, l: Look, deep = false): Edit | null {
  const p = r.int(0, 11);
  // 장소가 몇 없는 세계(기본 세트에서 시작)는 장소부터 늘려요
  if (l.places.length < 4 && p >= 8) return newPlace(r, l);
  return p <= (deep ? 4 : 3) ? setEdit(r, l, deep) : p <= 6 ? listEdit(r, l) : p === 7 ? placeEdit(r, l) : p <= 9 ? blockEdit(r, l) : p === 10 ? refSwap(r, l) : newEntry(r, l, r.int(1, 9999));
}

/* ── 가리키는 것을 새로 만드는 저장 ── */

const mapStr = (x: unknown, f: (s: string) => string): unknown =>
  typeof x === "string" ? f(x) : Array.isArray(x) ? x.map((v) => mapStr(v, f)) : x && typeof x === "object" ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, mapStr(v, f)])) : x;
const leaves = (x: unknown, out: string[] = []): string[] => {
  if (typeof x === "string") out.push(x);
  else if (x && typeof x === "object") for (const v of Object.values(x)) leaves(v, out);
  return out;
};
/** 항목 하나의 칸에 적힌 번호를 **같은 목록의 다른 항목**으로 바꿔 끼워요(그 항목을 새로 쓰게 돼요) — to = 새로 가리키는 항목 */
export function refSwap(r: Rng, l: Look): (Edit & { to: ListOpen }) | null {
  const kindOf = new Map(l.rows.map((x) => [x.id, x.kind]));
  for (let i = 0; i < 12; i++) {
    const a = r.pick(l.rows);
    const refs = [...new Set(leaves(a.d).filter((v) => v !== a.id && kindOf.has(v)))];
    if (!refs.length) continue;
    const from = r.pick(refs);
    const others = l.rows.filter((x) => x.kind === kindOf.get(from) && x.id !== from && x.id !== a.id);
    if (!others.length) continue;
    const to = r.pick(others);
    return { door: "w_list_save", what: `목록 › ${a.kind} 〈${a.n}〉 가리키는 것 바꾸기(→ 〈${to.n}〉)`, arg: { items: [{ ...a, d: mapStr(a.d, (v) => (v === from ? to.id : v)) }], cfg: {} }, to };
  }
  return null;
}
/** 같은 화면을 보던 두 GM의 저장 한 쌍 — 한 명은 어떤 항목을 새로 쓰게 하고, 다른 한 명은 바로 그 항목을 지워요(둘 다 되면 없는 것을 가리키게 돼요) */
export function racePair(r: Rng, l: Look): [Edit, Edit] | null {
  const a = refSwap(r, l);
  return a ? [a, { door: "w_list_save", what: `목록 › ${a.to.kind} 〈${a.to.n}〉 지우기(동시에)`, arg: { items: [{ ...a.to, del: true }], cfg: {} }, gone: a.to.id }] : null;
}

/**
 * 서로 다른 화면의 두 GM — 한 명은 아이템 하나를 **다른 화면에서** 새로 쓰게 하고(세계 설정의 시작 아이템 · 블록 편집기의 새 진입),
 * 다른 한 명은 목록 관리에서 바로 그 아이템을 지워요. 항목의 고친 차례 번호(rev)로는 못 막는 겹침이에요 — 세계 줄의 잠금과 저장할 때의 다시 보기가 막아야 해요
 */
export function crossPair(r: Rng, l: Look): [Edit, Edit] | null {
  const items = l.rows.filter((x) => x.kind === "item" && !x.draft);
  if (!items.length) return null;
  const x = r.pick(items);
  const del: Edit = { door: "w_list_save", what: `목록 › item 〈${x.n}〉 지우기(동시에)`, arg: { items: [{ ...x, del: true }], cfg: {} }, gone: x.id };
  const ru = l.side.rules;
  if (r.chance(0.5)) return [put("items", ru.items, [...ru.items.filter((i) => i.item !== x.id), { item: x.id, n: 1 }].slice(-8)), del];
  const entry = gainEntry(`y${r.int(1000, 9999)}`, x.id);
  return [{ door: "w_block_save", what: `새 진입 〈${entry.n}〉([얻기] ${x.n})`, arg: { items: [entry] } }, del];
}
/** 블록 하나짜리 새 진입 — [얻기: 그 아이템 1개](블록 편집기가 보내는 모양 그대로) */
export const gainEntry = (pre: string, item: string): EntryOpen => ({
  ...entryOpenOf(readEntry({ id: `tmp-${pre}`, place_id: null, name: `얻기 ${pre}`, kind: "act", ord: 0, rev: 0, data: { blocks: [{ id: `${pre}b1`, t: "gain", v: { kind: "item", name: item, cnt: "1", to: "presser" }, br: [] }] } })),
  rev: 0,
});
/** 장소 · 지도 편집으로 새 장소 하나(빈 세계에서 시작할 때) — 칸은 비워 두고 서버가 처음 값으로 채우게 */
export function newPlace(r: Rng, l: Look): Edit {
  const n = `장소 ${r.int(1, 9999)}`;
  const link = l.places.filter((p) => !p.isArea);
  const d: Raw = { text: `${n}에 들어선다.`, ...(r.chance(0.5) && link.length ? { links: [{ p: r.pick(link).id, d: "both" }] } : {}) };
  return { door: "w_place_save", what: `새 장소 〈${n}〉`, arg: { items: [{ id: `tmp-p${r.int(1000, 99999)}`, n, isArea: false, d, rev: 0, draft: r.chance(0.3) }] } };
}

/**
 * 그 세계에 지금 있는 것으로 고른 재료 — 블록을 무작위로 만드는 쪽(gen.ts)에 넘겨요.
 * "없는 번호" 자리에도 있는 것을 넣어요: 블록 편집기의 저장 문은 없는 것을 가리키는 블록을 〈없어진 항목〉으로 거절해서, 없는 번호가 섞이면 진입이 통째로 안 들어가요
 * (없는 것을 가리키게 되는 길은 "저장한 뒤에 지우기"뿐이고, 그 길은 지우기 쪽 저장이 밟아요). flags = 이 세계에 플래그가 없으면 같이 만들 새 플래그
 */
export function paletteOf(r: Rng, l: Look, flags: FlagRow[] = []): Palette {
  const ids = (k: string) => l.rows.filter((x) => x.kind === k && !x.draft).map((x) => x.id);
  const any = (k: string, ghost: string) => (ids(k).length ? r.pick(ids(k)) : ghost);
  const all = [...l.flags, ...flags];
  const flag = (scope: string) => { const f = all.filter((x) => x.scope === scope); return f.length ? r.pick(f).id : (all[0]?.id ?? "f-none"); };
  const spots = l.places.filter((p) => !p.isArea && !p.draft).map((p) => p.id);
  const areas = l.places.filter((p) => p.isArea && !p.draft).map((p) => p.id);
  const spot = () => (spots.length ? r.pick(spots) : "pl-none");
  const item = () => any("item", "it-none");
  return {
    flags: { world: flag("world"), room: flag("room"), char: flag("char"), never: flag("world"), ghost: flag("world") }, item: item(), itemGhost: item(), ending: any("ending", "en-none"), endingGhost: any("ending", "en-none"),
    stat: l.side.rules.stats[0]!.id, yt: "fuzzFUZZ_01",
    places: { here: spot(), other: spot(), hidden: spot(), ghost: spot(), ...(areas.length ? { area: r.pick(areas) } : {}) },
    mpc: { on: any("mpc", "mp-none"), off: any("mpc", "mp-none"), ghost: any("mpc", "mp-none") },
    quest: { on: any("quest", "qs-none"), hard: any("quest", "qs-none"), ghost: any("quest", "qs-none"), board: String((l.cfg.boards as { id: string }[] | undefined)?.[0]?.id ?? "bd-none") },
    recipe: { on: any("recipe", "rc-none"), start: any("recipe", "rc-none"), ghost: any("recipe", "rc-none") },
    hand: { all: any("handout", "ho-none"), self: any("handout", "ho-none"), flag: any("handout", "ho-none"), ghost: any("handout", "ho-none") },
    live: { turn: any("gauge", "gg-none"), day: any("gauge", "gg-none"), pet: any("pet", "pt-none"), summon: any("pet", "pt-none"), ghost: any("pet", "gp-none") },
    bond: { free: any("gacha", "gc-none"), coin: any("gacha", "gc-none"), hidden: any("gacha", "gc-none"), ghost: any("gacha", "gc-none"), rare: item() },
    explore: { on: any("explore", "ex-none"), tz: any("explore", "ex-none"), hidden: any("explore", "ex-none"), empty: any("explore", "ex-none"), ghost: any("explore", "ex-none") },
    fight: { weak: any("enemy", "en-none"), hard: any("enemy", "en-none"), ghost: any("enemy", "en-none"), gun: item(), ammo: item(), other: item() },
    hunt: { run: any("tracker", "tk-none"), fight: any("tracker", "tk-none"), drag: any("tracker", "tk-none") },
    body: { bleed: any("ailment", "ai-none"), bone: any("ailment", "ai-none"), daze: any("ailment", "ai-none"), ghost: any("ailment", "ai-none"), shot: item(), bomb: item() },
    fac: { on: any("facility", "fc-none"), far: any("facility", "fc-none"), off: any("facility", "fc-none"), hidden: any("facility", "fc-none"), ghost: any("facility", "fc-none") },
  };
}
/** 블록 편집기로 새 진입 하나 — 무작위 흐름(gen.ts)을 이 세계의 것으로 채워서. 저장 문의 검사를 지나야 들어가요(덜 채움으로 보내면 쓰다 만 것도) */
export function newEntry(r: Rng, l: Look, n: number): Edit {
  const pre = `z${n}x${r.int(100, 999)}`;
  // 플래그가 없는 세계(기본 세트에서 시작)는 범위마다 하나씩 같이 만들어요
  const add: FlagRow[] = l.flags.length ? [] : (["world", "room", "char"] as const).map((scope) => ({ id: `tmp-${pre}${scope}`, n: `플래그 ${pre} ${scope}`, scope }));
  const flow = makeFlow(r.int(1, 1_000_000), { palette: paletteOf(r, l, add), time: true, max: 12 });
  const own = (b: RawBlock): RawBlock => ({ ...b, id: `${pre}${b.id}`, ...(b.br ? { br: b.br.map((x) => ({ k: x.k, ch: x.ch.map(own) })) } : {}) });
  const spots = l.places.filter((p) => !p.isArea && !p.draft);
  const place = spots.length && r.chance(0.6) ? r.pick(spots).id : null;
  const kind = typeof flow.data.kind === "string" ? flow.data.kind : "act";
  const open = entryOpenOf(readEntry({ id: `tmp-${pre}`, place_id: place, name: `무작위 진입 ${n}`, kind, ord: 0, rev: 0, data: { ...flow.data, blocks: flow.data.blocks.map(own) } }));
  return { door: "w_block_save", what: `새 진입 〈${open.n}〉(블록 ${flow.n}개)`, arg: { items: [{ ...open, rev: 0, draft: r.chance(0.3) }], ...(add.length ? { flags: { add } } : {}) } };
}
