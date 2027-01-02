/** 목록 한 줄의 작은 글과 오른쪽 미리보기 — 물건 · 전투 · 사람 · 거점 · 기록의 열셋(W9-②-나 · 시안 11-3 `preview`). 캐릭터 묶음 · 아이템은 ./sum.ts · ./preview.ts */
import { FLEE_DICE } from "../battleSet";
import { BOND_ROOM, COND_STATES, readCond } from "../engine/cond";
import { atkText } from "../enemies";
import { exploreRows, readExplore, type ExploreRow } from "../explores";
import { shotOf, type Shot } from "../fit";
import { REACTS } from "../mpcs";
import type { ListKind } from "../keys";
import { atkParts } from "../pets";
import { LK } from "../textKinds";
import { LT } from "../textList";
import type { Preview } from "./preview";
import { pairOf, type ListCtx, type Raw } from "./spec";

const P = LK.pv;
const O = LK.o;
const str = (x: unknown) => (typeof x === "string" ? x : "");
export const rowsIn = (x: unknown): Raw[] => (Array.isArray(x) ? x.filter((r): r is Raw => !!r && typeof r === "object") : []);
const optN = (list: readonly (readonly [string, string])[], v: unknown) => list.find(([k]) => k === v)?.[1] ?? "";
const nameIn = (c: ListCtx, k: ListKind, id: unknown) => c.names[k].get(str(id))?.n ?? LT.lost;
/** 아이템 · 분류 전체 · 화폐의 이름 */
export const thingN = (c: ListCtx, id: unknown): string => {
  const s = str(id);
  return s === "coin" ? c.lists.coin : s.startsWith("cat:") ? LT.catAll(c.lists.cats.find((x) => x.id === s.slice(4))?.n ?? LT.lost) : nameIn(c, "item", s);
};
const scoreN = (c: ListCtx, id: unknown) => [...c.rules.stats, ...c.rules.traits].find((x) => x.id === id)?.n ?? "";
const placeN = (c: ListCtx, id: unknown) => c.places.find((x) => x.id === id)?.n ?? LT.lost;
const pays = (c: ListCtx, coin: unknown, items: readonly string[]) => [...(coin ? [`${Number(coin).toLocaleString("ko-KR")} ${c.lists.coin}`] : []), ...items].join(" · ") || LT.pv.none;

/** 조건 한 줄 — "일차 3 이상" · "플래그 문 열림 켜짐" */
export function condSay(raw: unknown, c: ListCtx): string {
  const r = readCond(raw);
  const C = LK.cond;
  if (!r) return LT.badge.bad;
  const st = (COND_STATES as readonly string[]).includes(r.st) ? C.states[r.st as keyof typeof C.states] : "";
  const cmp = (n: string) => `${n} ${r.val.toLocaleString("ko-KR")} ${C.cmps[r.cmp]}`;
  switch (r.what) {
    case "flag": return `${C.kinds.flag} ${c.flags.find((x) => x.id === r.name)?.n ?? LT.lost} ${st}`;
    case "day": case "room": case "coin": return cmp(r.what === "coin" ? c.lists.coin : C.kinds[r.what]);
    case "tz": return `${C.kinds.tz} ${c.tz[Number(r.name)] ?? LT.lost}`;
    case "place": return `${C.kinds.place} ${placeN(c, r.name)}`;
    case "fac": return cmp(`${!r.at || r.at === "here" ? "" : `${placeN(c, r.at)} `}${nameIn(c, "facility", r.name)} ${C.kinds.fac}`);
    case "item": return cmp(nameIn(c, "item", r.name));
    case "stat": case "trait": return cmp(scoreN(c, r.name) || LT.lost);
    case "bar": return cmp(c.rules.bars[r.name as "hp"]?.n ?? LT.lost);
    case "bond": return cmp(r.name === BOND_ROOM ? C.room : C.love(nameIn(c, "mpc", r.name)));
    case "quest": return `${nameIn(c, "quest", r.name)} ${st}`;
    case "end": return `${C.kinds.end} ${nameIn(c, "ending", r.name)}`;
    case "pet": return `${r.name ? nameIn(c, "pet", r.name) : C.kinds.pet} ${st}`;
  }
}
export const condsSay = (x: unknown, c: ListCtx) => (Array.isArray(x) ? x : []).map((r) => condSay(r, c)).join(" · ");
const goalSay = (g: Raw, c: ListCtx): string => {
  const x = g.k === "give" ? thingN(c, g.x) : g.k === "kill" ? nameIn(c, "enemy", g.x) : g.k === "place" ? placeN(c, g.x) : g.k === "flag" ? (c.flags.find((f) => f.id === g.x)?.n ?? LT.lost) : scoreN(c, g.x) || LT.lost;
  return `${optN(O.goal, g.k)} ${x}${g.k === "give" || g.k === "kill" ? ` ×${String(g.c ?? 1)}` : ""}`;
};
const pct = (n: number, all: number) => (all > 0 ? `${Math.round((n / all) * 1000) / 10}%` : LT.pv.dash);
const range = (r: ExploreRow, c: ListCtx) => P.range(thingN(c, pairOf(r)), r.min, r.max);

/** 목록 한 줄의 작은 글 */
export function sumMore(kind: ListKind, d: Raw, c: ListCtx): string[] {
  const n = (x: unknown) => rowsIn(x).length;
  switch (kind) {
    case "recipe": return [optN(O.gm, d.gm), rowsIn(d.mats).map((m) => P.x(thingN(c, m.i), m.c)).join(" + ")];
    case "explore": {
      const t = readExplore("x", "x", d);
      return [t.byTz && c.tz.length ? LK.f.byTz : "", exploreRows(t, c.tz.length ? 0 : null).slice(0, 4).map((r) => range(r, c)).join(" · ")];
    }
    case "gacha": return [d.cost === "coin" ? pays(c, d.costN, []) : d.cost === "item" ? P.x(thingN(c, d.costI), d.costIN) : P.reward, rowsIn(d.rows).slice(0, 4).map((r) => thingN(c, r.i)).join(" · ")];
    case "enemy": return [`${P.hp} ${String(d.hp ?? "")}`, `${P.atk} ${P.atkOf(atkText(atkParts(d.atk)), d.atkN ?? 1)}`];
    case "tracker": return [`${optN(O.when, d.when)} ${String(d.pct ?? "")}%`, optN(O.deal, d.deal)];
    case "mpc": return [d.place ? placeN(c, d.place) : LK.none.place, [d.cShop && LK.f.cShop, d.cGift && LK.f.cGift, d.cEdu && LK.f.cEdu, d.cQuest && LK.f.cQuest].filter(Boolean).join(" · ")];
    case "quest": return [d.from === "mpc" ? nameIn(c, "mpc", d.mpc) : d.from === "board" ? (c.lists.boards.find((b) => b.id === d.board)?.n ?? LT.lost) : optN(O.from, d.from), rowsIn(d.goals).map((g) => goalSay(g, c)).join(" · ")];
    case "training": return [`${scoreN(c, d.stat) || LT.lost} +${String(d.amt ?? "")}`, pays(c, d.coin, d.item ? [P.x(thingN(c, d.item), d.itemN)] : [])];
    case "bond_stage": return [P.atOf(d.at ?? 0), str(d.d)];
    case "pet": return [optN(O.role, d.role), n(d.stages) ? rowsIn(d.stages).map((s) => str(s.n)).join(" → ") : ""];
    case "farm": return [d.fk === "ani" ? P.ani : P.crop, rowsIn(d.yield).map((y) => thingN(c, y.i)).join(" · ")];
    case "facility": return [P.max(d.maxLv ?? 1), n(d.conds) ? condsSay(d.conds, c) : ""];
    case "ending": return [str(d.body)];
    case "handout": return [P.openOf[str(d.open)] ?? P.openOf.never!, str(d.body)];
    default: return [];
  }
}

const KV_MAX = 12;
/** 미리보기 — out은 이름 · 그림 · 설명이 든 처음 모습(preview.ts) */
export function previewMore(kind: ListKind, n: string, d: Raw, c: ListCtx, out: Preview, effs: (x: unknown) => string): void {
  const kv = (k: string, v: string) => void out.kv.push([k, v]);
  const many = <T,>(l: readonly T[], one: (x: T) => void) => {
    l.slice(0, KV_MAX).forEach(one);
    if (l.length > KV_MAX) kv(P.moreK, P.more(l.length - KV_MAX));
  };
  const chip = (t: string) => void out.chips.push({ t });
  const sys = (t: string) => (out.say = { who: LT.pv.sys, text: t });
  switch (kind) {
    case "recipe": {
      chip(optN(O.know, d.know));
      kv(P.mats, rowsIn(d.mats).map((m) => P.x(thingN(c, m.i), m.c)).join(", ") || LT.pv.none);
      if (d.gm === "own") rowsIn(d.own).forEach((o) => kv(`${str(o.n) || "?"} (${c.craft === "prob" ? `${String(o.p)}%` : `+${String(o.p)}`})`, P.x(o.i ? thingN(c, o.i) : "?", d.gN)));
      else if (d.gm === "world" && c.grades.length) c.grades.forEach((g, i) => kv(g, P.x(d[`g${i}`] || d.res ? thingN(c, d[`g${i}`] || d.res) : "?", d.gN)));
      else kv(P.ok, P.x(d.res ? thingN(c, d.res) : "?", d.resN));
      kv(P.ng, d.fail ? P.ngSome(thingN(c, d.fail)) : P.ngNone);
      kv(P.roll, P.rollOf(scoreN(c, d.stat), d.succ));
      kv(P.time, d.time === "min" ? P.mins(d.mins) : P.now);
      break;
    }
    case "explore": {
      const t = readExplore("x", "x", d);
      const list = (rows: readonly ExploreRow[], pre = "") => {
        const all = rows.reduce((a, r) => a + r.w, 0);
        many(rows, (r) => kv(`${pre}${range(r, c)}`, pct(r.w, all)));
      };
      if (t.byTz && c.tz.length) c.tz.forEach((z, i) => list(exploreRows(t, i), `${z} · `));
      else list(t.rows);
      break;
    }
    case "gacha": {
      const l = rowsIn(d.rows);
      const all = l.reduce((a, r) => a + (Number(r.w) || 0), 0);
      many(l, (r) => kv(P.x(thingN(c, r.i), r.c), `${d.autoW === true ? P.byRar : pct(Number(r.w) || 0, all)}${str(r.i).startsWith("cat:") ? P.one : ""}`));
      kv(P.cost, d.cost === "coin" ? pays(c, d.costN, []) : d.cost === "item" ? P.x(d.costI ? thingN(c, d.costI) : "?", d.costIN) : P.reward);
      if (d.ceil === true) kv(P.ceil, P.ceilOf(d.ceilN, c.lists.rars.find((r) => r.id === d.ceilR)?.n ?? "?"));
      break;
    }
    case "enemy":
      kv(P.hp, String(d.hp ?? ""));
      kv(P.atk, P.atkOf(atkText(atkParts(d.atk)), d.atkN ?? 1));
      kv(P.hit, effs(d.hitE));
      if (rowsIn(d.weak).length) kv(P.weak, rowsIn(d.weak).map((w) => P.x(str(w.x).startsWith("cat:") ? thingN(c, w.x) : scoreN(c, w.x) || LT.lost, w.m)).join(", "));
      if (rowsIn(d.drops).length) kv(P.drops, rowsIn(d.drops).map((r) => `${P.range(thingN(c, pairOf(r)), r.min, r.max)} (${String(r.pct)}%)`).join(", "));
      sys(str(d.inT) || P.noIn);
      break;
    case "tracker":
      kv(P.come, `${optN(O.when, d.when)} · ${String(d.pct)}%`);
      kv(P.places, Array.isArray(d.places) && d.places.length ? d.places.map((x) => placeN(c, x)).join(" · ") : P.anyDanger);
      kv(P.deal, d.deal === "fight" ? P.fight(d.foe ? nameIn(c, "enemy", d.foe) : "?") : P.run(d.rs === FLEE_DICE ? LK.f.dice : scoreN(c, d.rs) || LK.none.flee, d.rv));
      kv(P.fail, d.fail === "ail" ? (d.fAil ? nameIn(c, "ailment", d.fAil) : "?") : d.fail === "drag" ? (d.fPl ? placeN(c, d.fPl) : "?") : `${optN(O.fail, "dmg")} ${atkText(atkParts(d.fDmg))}`);
      sys(str(d.inT) || P.noSay);
      break;
    case "mpc": {
      if (d.pm === "none") out.pic = null;
      const love = d.loveOn === true && c.lists.loveW;
      if (love && rowsIn(d.stages).length) chip(P.love(rowsIn(d.stages).map((s) => str(s.n)).join(" → ")));
      kv(P.place, d.place ? placeN(c, d.place) : LK.none.place);
      if (rowsIn(d.conds).length) kv(P.conds, condsSay(d.conds, c));
      if (d.cEdu === true) rowsIn(d.edu).slice(0, 3).forEach((r) => {
        const st = love ? rowsIn(d.stages).find((s) => s.id === r.s) : undefined;
        kv(P.eduOf(nameIn(c, "training", r.t)), st ? P.over(str(st.n)) : LK.none.eduS);
      });
      if (d.cShop === true) rowsIn(d.sell).slice(0, 4).forEach((r) => kv(`${thingN(c, r.i)}${P.left(str(r.k), r.n)}`, r.p === null || r.p === undefined ? P.perItem : pays(c, r.p, []) === LT.pv.none ? `0 ${c.lists.coin}` : pays(c, r.p, [])));
      const who = n || LK.ph.mpc;
      const look = (face: unknown): { pic?: string; fit?: Shot } => {
        const f = d.pm === "many" && face ? rowsIn(d.faces).find((x) => x.n === face) : undefined;
        return f && str(f.p) ? { pic: str(f.p), fit: shotOf(f.p_fit, "sq") } : out.pic ? { pic: out.pic, fit: out.fit } : {};
      };
      const always = rowsIn(d.lines).find((l) => l.w === "always");
      out.say = { who, text: str(always?.t) || P.noTalk, ...look(always?.face) };
      out.says = REACTS.flatMap((r) => rowsIn(d.lines).filter((l) => l.w === r && str(l.t)).slice(0, 1).map((l) => ({ when: LK.react[r], who, text: str(l.t), ...look(l.face) })));
      break;
    }
    case "quest":
      chip(optN(O.rep, d.rep));
      if (d.invite === true) chip(P.invite);
      if (rowsIn(d.conds).length) kv(P.take, condsSay(d.conds, c));
      kv(P.goal, rowsIn(d.goals).map((g) => goalSay(g, c)).join(" · ") || LT.pv.none);
      kv(P.rew, pays(c, d.rewC, [...rowsIn(d.rewI).map((r) => P.x(thingN(c, r.i), r.c)), ...rowsIn(d.rewL).map((r) => P.loveUp(nameIn(c, "mpc", r.m), r.v)), ...(d.rewB ? [P.bondUp(d.rewB)] : []), ...(rowsIn(d.rewE).length ? [effs(d.rewE)] : [])]));
      if (d.letter === true) out.say = { who: d.lfrom ? nameIn(c, "mpc", d.lfrom) : d.from === "mpc" && d.mpc ? nameIn(c, "mpc", d.mpc) : n, text: str(d.letT) || P.noSay };
      break;
    case "training":
      kv(P.up, `${scoreN(c, d.stat) || "?"} +${String(d.amt ?? "")}`);
      kv(P.cost, pays(c, d.coin, d.item ? [P.x(thingN(c, d.item), d.itemN)] : []));
      kv(P.chk, d.chk === "yes" ? P.rollOf(scoreN(c, d.cs), d.cv) : LT.pv.none);
      kv(P.day, P.dayOf(d.day));
      if (rowsIn(d.conds).length) kv(P.base, condsSay(d.conds, c));
      out.say = { who: LT.pv.me, text: str(d.say) || P.noSay };
      break;
    case "bond_stage":
      kv(P.at, P.atOf(d.at ?? 0));
      break;
    case "pet": {
      kv(P.hp, String(d.hp ?? ""));
      const fight = (x: Raw) => (d.role === "atk" ? [P.role.atk(atkText(atkParts(x.atk))), ...(rowsIn(x.buff).length ? [effs(x.buff)] : [])].join(" · ") : d.role === "buff" ? P.role.buff(effs(x.buff)) : P.role.none);
      kv(P.battle, fight(d));
      kv(P.grow, rowsIn(d.stages).map((s) => `${str(s.n)} ${String(s.a)}`).join(" → ") || LT.pv.none);
      if (d.byS === true && d.role !== "none") rowsIn(d.stages).forEach((s) => kv(P.stage(str(s.n) || "?"), fight(s)));
      if (rowsIn(d.feeds).length) kv(P.feeds, rowsIn(d.feeds).map((f) => thingN(c, f.item)).join(", "));
      const h = (d.hunger ?? {}) as Raw;
      if (h.when && h.when !== "none") kv(P.hunger, `${optN(O.hunger, h.when).replace("N", String(h.every ?? ""))} −${String(h.amt ?? "")}`);
      break;
    }
    case "farm": {
      chip(d.fk === "ani" ? P.ani : P.crop);
      kv(d.fk === "ani" ? P.young : P.seed, d.seed ? thingN(c, d.seed) : "?");
      kv(P.stages, rowsIn(d.stages).map((s) => P.hour(str(s.n) || "?", s.h)).join(" → ") || LT.pv.none);
      const y = rowsIn(d.yield);
      const all = y.reduce((a, r) => a + (Number(r.w) || 0), 0);
      kv(d.ymode === "one" ? P.harvest1 : P.harvest, y.map((r) => `${P.range(thingN(c, r.i), r.a, r.b)}${d.ymode === "one" ? ` (${pct(Number(r.w) || 0, all)})` : ""}`).join(d.ymode === "one" ? " / " : ", ") || LT.pv.none);
      break;
    }
    case "facility":
      chip(P.max(d.maxLv ?? 1));
      if (rowsIn(d.conds).length) kv(P.build, condsSay(d.conds, c));
      rowsIn(d.levels).slice(0, Number(d.maxLv) || 1).forEach((l, i) => kv(LK.lv(i + 1), P.lvOf(pays(c, l.coin, rowsIn(l.items).map((r) => P.x(thingN(c, r.i), r.c))), effs(l.eff))));
      break;
    case "ending":
      chip(`${P.seen} 1 / ${c.names.ending.size}`);
      out.d = str(d.body);
      break;
    case "handout":
      out.d = str(d.body);
      kv(P.open, d.open === "flag" ? (c.flags.find((f) => f.id === d.flag)?.n ? `${P.openOf.flag} · ${c.flags.find((f) => f.id === d.flag)!.n}` : P.openOf.flag!) : (P.openOf[str(d.open)] ?? P.openOf.never!));
      if (d.open !== "all" && d.self === true) chip(P.self);
      break;
    default:
  }
}
/** 탐색 표 "한 번 뽑아 보기"(시안) — 화면에서만 흉내. 분류 줄은 그 분류의 무엇인지까지는 안 정해요 */
export function drawOnce(d: Raw, tz: number | null, c: ListCtx, rnd: () => number = Math.random): string {
  const rows = exploreRows(readExplore("x", "x", d), tz);
  let at = rnd() * rows.reduce((a, r) => a + r.w, 0);
  const r = rows.find((x) => (at -= x.w) < 0) ?? rows.at(-1);
  if (!r) return P.gotNone;
  const n = r.min + Math.floor(rnd() * (r.max - r.min + 1));
  return P.got(r.kind === "cat" ? P.ofCat(c.lists.cats.find((x) => x.id === r.ref)?.n ?? LT.lost) : thingN(c, r.ref), n);
}
