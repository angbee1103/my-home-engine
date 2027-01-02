/**
 * 목록 항목 하나의 검사(W9-② · D6b 13장) — 화면이 미리 보고, 서버가 저장하기 전에 **같은 함수로 한 번 더** 봐요(표 붙여넣기 · 세계관 파일도 이 길).
 * - 〈고칠 것〉(hard)이 하나라도 있으면 저장이 막혀요. 비어 있는 칸(soft)은 〈덜 채움〉 항목이면 안 막아요.
 * - 돌려주는 내용 묶음은 스키마에 있는 칸만이고, 지금 안 보이는 칸은 처음 값으로 돌아가요(안 쓰는 칸에 옛 값이 남지 않게).
 */
import { ACT_NAME } from "../textEffect";
import { FLEE_DICE } from "../battleSet";
import { ACTS } from "../engine/effects";
import { BOND_ROOM, CHAR_CONDS, readCond } from "../engine/cond";
import { fxWorldOf } from "../engine/fxWorld";
import type { Effect } from "../engine/types";
import { validEffect, type EffectFault } from "../engine/valid";
import { checkItem, methodOf, type ItemFault } from "../items";
import { BARS, LIST_KINDS, type ListKind } from "../keys";
import { ENTRY_LIMITS, EFFECT, HAPPEN } from "../limits";
import { aimsFit, checkSkill } from "../skills";
import { bodyText, lineText } from "../text-clean";
import { LT } from "../textList";
import { shotOf, type Frame } from "../fit";
import { REACTS, type React } from "../mpcs";
import { LK } from "../textKinds";
import { KINDS } from "./kinds";
import { SRC_KIND, at, labelOf, pairOf, pairTo, put, shown, type Col, type Field, type ListBase, type ListCtx, type Raw, type Src } from "./spec";

export type Fault = { /** 칸의 열쇠("n" = 이름) */ k: string; tab: string; why: string; /** 비어 있음뿐 — 덜 채운 항목이면 안 막아요 */ soft?: true };
export type Checked = { n: string; d: Raw; faults: Fault[] };

const W = LT.why;
const obj = (x: unknown): Raw => (x && typeof x === "object" && !Array.isArray(x) ? (x as Raw) : {});
const FILE = /^[A-Za-z0-9_-]{1,120}$/;

/** 화면이 받은 바탕(+ 아직 저장 안 한 새 항목) → 검사가 쓰는 모양 */
export function ctxOf(b: ListBase, more: readonly { kind: ListKind; id: string; n: string; draft: boolean; hidden: boolean; cat?: string; byG?: boolean; gone?: boolean }[] = []): ListCtx {
  const names = Object.fromEntries(
    LIST_KINDS.map((k) => [k, new Map((b.names[k] ?? []).map(([id, n, f, cat]) => [id, { n, draft: (f & 1) > 0, hidden: (f & 2) > 0, cat: cat ?? "", byG: (f & 4) > 0 }]))]),
  ) as unknown as Record<ListKind, Map<string, { n: string; draft: boolean; hidden: boolean; cat: string; byG?: boolean }>>;
  for (const x of more) {
    if (x.gone) names[x.kind].delete(x.id);
    else names[x.kind].set(x.id, { n: x.n, draft: x.draft, hidden: x.hidden, cat: x.cat ?? "", byG: x.byG === true });
  }
  const has = (k: ListKind) => (id: string) => names[k].has(id);
  const fx = fxWorldOf(b.rules, { ails: b.sys.ailment ? has("ailment") : null, crit: b.crit });
  return {
    ...b, names, method: (cat) => methodOf(b.lists, typeof cat === "string" ? cat : ""),
    fx: {
      ...fx, craft: b.craft,
      has: { ...fx.has, gauge: has("gauge"), recipe: has("recipe"), pet: has("pet"), mpc: has("mpc"), handout: has("handout"), info: (id) => b.infos.some((x) => x.id === id), flag: (id) => b.flags.some((f) => f.id === id), place: (id) => b.places.some((p) => p.id === id) },
    },
  };
}

/** 고르는 목록(번호 · 이름) — 숨긴 것도 이미 고른 것은 남아요(hidden 표시) */
export type Opt = { id: string; n: string; hidden?: boolean; draft?: boolean };
/** d = 지금 고치는 항목의 내용(그 항목 안에서 고르는 것 — 호감도 단계 · 대사의 때) */
export function options(src: Src, c: ListCtx, d: Raw = {}): Opt[] {
  const of = (k: ListKind): Opt[] => [...c.names[k]].map(([id, x]) => ({ id, n: x.n, hidden: x.hidden, draft: x.draft }));
  const cats = (): Opt[] => c.lists.cats.map((x) => ({ id: `cat:${x.id}`, n: LT.catAll(x.n) }));
  const stages = (): Opt[] => (Array.isArray(d.stages) ? d.stages.map(obj) : []).flatMap((s) => (typeof s.id === "string" && s.id ? [{ id: s.id, n: String(s.n ?? "") || LT.noName }] : []));
  switch (src) {
    case "items": case "enemies": case "ails": case "mpcs": case "facs": case "trains": case "gauges": case "tables": case "draws": case "recipes": case "quests": case "endings": case "pets": case "handouts": return of(SRC_KIND[src]!);
    case "foes": return [...of("enemy"), ...of("tracker")];
    // 그 창을 끈 MPC는 새로 안 고르게(이미 고른 것은 이름이 보여요)
    case "shops": case "edus": case "gifts": { const k = src === "shops" ? "shop" : src === "edus" ? "edu" : "gift"; return of("mpc").map((x) => ({ ...x, hidden: x.hidden || !c.be?.mpcs[x.id]?.[k] })); }
    case "tzs": return c.tz.map((n, i) => ({ id: String(i), n }));
    case "traits": return c.rules.traits;
    case "ammo": return of("item").filter((x) => c.method(c.names.item.get(x.id)!.cat) === "ammo");
    case "items+": return [...cats(), ...of("item")];
    case "drops": return [{ id: "coin", n: c.lists.coin }, ...cats(), ...of("item")];
    case "stats": return c.rules.stats;
    case "statsT": return [...c.rules.stats, ...c.rules.traits];
    case "flee": return [...c.rules.stats, ...c.rules.traits, { id: FLEE_DICE, n: LK.f.dice }];
    case "weak": return [...c.rules.stats, ...cats()];
    case "bars": return BARS.filter((b) => c.rules.bars[b].on).map((b) => ({ id: b, n: c.rules.bars[b].n }));
    case "cats": return c.lists.cats;
    case "rars": return c.lists.rars;
    case "slots": return c.rules.eq;
    case "chars": return c.chars;
    case "acts": return ACTS.map((a) => ({ id: a, n: ACT_NAME[a] }));
    case "flags": return c.flags;
    case "infos": return c.infos;
    case "places": return c.places.filter((p) => p.k !== "a");
    case "places+": return c.places;
    case "camps": return c.places.filter((p) => p.k === "c");
    case "areas": return (c.pl?.rows ?? []).filter((p) => p.isArea && p.id !== c.pl!.id);
    case "layer": return (c.pl?.rows ?? []).filter((p) => p.id !== c.pl!.id && (p.isArea ? "" : p.area) === (c.pl!.isArea ? "" : String(d.area ?? "")));
    case "inner": return (c.pl?.rows ?? []).filter((p) => p.area === c.pl!.id);
    case "kicks": return (c.pl?.rows ?? []).filter((p) => !p.isArea && p.id !== c.pl!.id && p.area === String(d.area ?? ""));
    case "boards": return c.lists.boards;
    case "stages": return stages();
    case "when": return [{ id: "always", n: LT.always }, ...stages().map((s) => ({ id: `st:${s.id}`, n: LT.atStage(s.n) })), ...c.tz.map((n, i) => ({ id: `tz:${i}`, n: LT.atTz(n) })), ...REACTS.filter((r) => reactOn(r, d ?? {})).map((r) => ({ id: r, n: LK.react[r] }))];
    case "faces": return [...new Set((Array.isArray(d?.faces) ? (d.faces as Raw[]) : []).map((f) => String(f?.n ?? "")).filter((n) => n.trim()))].map((n) => ({ id: n, n }));
  }
}
/** 그 반응이 나올 수 있나(그 기능을 켠 MPC) — 꺼도 적어 둔 대사는 남아요 */
const reactOn = (r: React, d: Raw): boolean => (r === "buy" || r === "sell" ? d.cShop === true : r === "edu" ? d.cEdu === true : d.cGift === true);
/** 그림 옆의 맞춤 — 손댄 것만 적어요 */
const fitAt = (k: string, raw: unknown, frame?: Frame): Raw => {
  const fit = shotOf(raw, frame);
  return fit ? { [`${k}_fit`]: fit } : {};
};
/** 이름을 적어 고르는 칸인가(목록이 길 수 있는 것) */
export const byName = (src: Src): boolean => !!SRC_KIND[src] || ["areas", "layer", "inner", "kicks"].includes(src) || src === "places" || src === "places+" || src === "camps" || src === "flags" || src === "infos" || ["foes", "shops", "edus", "gifts"].includes(src);
const known = (src: Src, id: string, c: ListCtx, d: Raw): boolean => {
  const cat = id.startsWith("cat:") && ["items+", "drops", "weak"].includes(src) && c.lists.cats.some((x) => `cat:${x.id}` === id);
  if (cat || (src === "drops" && id === "coin")) return true;
  if (src === "ammo") return c.names.item.has(id) && c.method(c.names.item.get(id)!.cat) === "ammo";
  const k = SRC_KIND[src];
  // 시간대를 끈 동안에는 시간대 대사를 "없어진 것"으로 안 봐요
  return k ? c.names[k].has(id) : options(src, c, d).some((o) => o.id === id) || (src === "when" && ((!c.tz.length && /^tz:[0-5]$/.test(id)) || (REACTS as readonly string[]).includes(id)));
};

/** 칸의 처음 값 */
export function first(f: Field, c: ListCtx): unknown {
  switch (f.t) {
    case "num": case "seg": case "tgl": return f.d;
    case "txt": case "area": return "";
    case "eff": case "ids": case "conds": return [];
    case "backs": return {};
    case "rows": return f.fix ? Array.from({ length: f.fix({}, c) }, () => (f.wrap ? [] : rowFirst(f, {}, c))) : [];
    case "parts": return [{ sign: 1, kind: "dice", v: 1, m: 6 }];
    case "amt": return { n: 0, m: 0, add: 1 };
    // 세계 설정에 있는 짧은 목록은 첫 것이 처음 값 · 그 밖(목록 · 장소 · 플래그 …)은 비워 두고 고르게
    case "dd": return f.none !== undefined || !["cats", "rars", "slots", "bars", "acts", "stats", "statsT"].includes(f.src) ? "" : (options(f.src, c)[0]?.id ?? "");
    default: return null;
  }
}
type Rows = Extract<Field, { t: "rows" }>;
const colFirst = (col: Col): Raw => (col.t === "dd" ? (col.pair ? { kind: "item", ref: "" } : { [col.k]: col.d ?? "" }) : col.t === "txt" ? { [col.k]: "" } : col.t === "pic" ? { [col.k]: null } : col.t === "id" ? {} : { [col.k]: col.d });
/** 줄 하나의 처음 값 — ids는 이미 쓰는 줄 번호들(겹치지 않게) */
export function rowFirst(f: Pick<Rows, "cols" | "sub">, d: Raw, c: ListCtx, ids: readonly string[] = []): Raw {
  let out: Raw = {};
  for (const col of f.cols) {
    if (col.t === "id") {
      let n = 1;
      while (ids.includes(`${col.p}${n}`)) n++;
      out[col.k] = `${col.p}${n}`;
    } else out = { ...out, ...colFirst(col) };
  }
  if (f.sub && (!f.sub.show || f.sub.show(d, c))) for (const x of f.sub.fields) if (x.t !== "note" && shown(x, d, c)) out = put(out, x.k, first(x, c));
  return out;
}
export const fieldsOfKind = (k: ListKind): { tab: string; f: Field }[] => KINDS[k]!.tabs.flatMap((t) => t.fields.map((f) => ({ tab: t.id, f })));

/** 새 항목의 내용 — 지금 보이는 칸의 처음 값들 */
export function newData(k: ListKind, c: ListCtx): Raw {
  return fill(k, {}, c);
}
/** 빈 열쇠를 처음 값으로 채워요(옛 자료 · 새 칸) */
export const fill = (k: ListKind, d: Raw, c: ListCtx): Raw => fillAll(fieldsOfKind(k), d, c);
export function fillAll(fields: readonly { f: Field }[], d: Raw, c: ListCtx): Raw {
  let out = d;
  for (const { f } of fields) if (f.t !== "note" && at(out, f.k) === undefined && (!f.k.includes(".") || shown(f, out, c))) out = put(out, f.k, first(f, c));
  return out;
}

/** 효과 줄들의 검사 — 틀린 줄의 차례와 까닭까지(화면의 목록이 그 줄에 표시) */
export function checkEffects(list: readonly unknown[], f: Extract<Field, { t: "eff" }>, d: Raw, c: ListCtx, id: string): { eff: Effect[]; bad: { i: number; why: EffectFault }[] } {
  const spot = { ctx: f.ctx(d, c), when: f.when?.(d), self: id, save: true };
  const eff: Effect[] = [];
  const bad: { i: number; why: EffectFault }[] = [];
  list.forEach((e, i) => {
    const r = validEffect(e, spot, c.fx);
    // 고르는 대상은 한 벌에 아군 쪽 하나 · 적 쪽 하나(스킬 창과 같은 규칙 — aimsFit)
    if (r.ok && spot.ctx === "item" && !aimsFit([...eff, r.value])) bad.push({ i, why: "mix" });
    else if (r.ok) eff.push(r.value);
    else bad.push({ i, why: r.why[0]! });
  });
  return { eff, bad };
}

const ITEM_AT: Record<ItemFault, [string, string, string]> = {
  n: ["", "n", W.name], cat: ["base", "cat", W.cat], rar: ["base", "rar", W.choice], pic: ["base", "pic", W.pic], d: ["base", "d", W.long], say: ["base", "say", W.long], eff: ["eff", "eff", W.eff], when: ["use", "when", W.choice],
  slot: ["use", "slot", W.empty], left: ["use", "left", W.choice], unit: ["use", "unit", W.choice], stack: ["use", "stack", W.choice], price: ["trade", "buy", W.choice], am: ["eff", "gun.am", W.choice], hit: ["eff", "gun.hit", W.amt], dmg: ["eff", "ammo.dmg", W.amt],
};

type Bad = (why: string, soft?: boolean) => void;
/** 지금 고치는 자리 — c 세계 · id 그 항목의 번호 · d 그 칸이 든 내용(줄 안의 칸이면 그 줄이 얹힌 것) */
type At = { c: ListCtx; id: string; d: Raw };
/** 칸 하나의 검사 — 돌려주는 값이 저장되는 값 */
function one(f: Exclude<Field, { t: "note" }>, x: unknown, a: At, bad: Bad): unknown {
  const { c, id, d } = a;
  switch (f.t) {
    case "txt": case "area": {
      const t = f.t === "txt" ? lineText(x, f.max) : bodyText(x, f.max);
      if (t === null) return bad(W.long), typeof x === "string" ? x : "";
      if (f.need && !t.trim()) bad(W.empty, true);
      return t;
    }
    case "num":
      if (x === null && f.opt) return null;
      if (typeof x !== "number" || !Number.isInteger(x) || x < f.min || x > f.max) return bad(W.range(f.min, f.max)), x;
      return x;
    case "seg": return f.opts.some(([v]) => v === x) ? x : (bad(W.choice), x);
    case "tgl": return f.off?.(d, c) ? f.k === "noSell" : typeof x === "boolean" ? x : f.d;
    case "back":
      return x === null || (typeof x === "string" && FILE.test(x)) ? x : (bad(W.pic), null);
    case "backs": {
      const l = Object.entries(obj(x)).filter(([k, v]) => /^[0-5]$/.test(k) && v !== null);
      if (l.some(([, v]) => typeof v !== "string" || !FILE.test(v))) bad(W.pic);
      return Object.fromEntries(l.filter(([, v]) => typeof v === "string" && FILE.test(v)));
    }
    case "col": return x === null || (typeof x === "string" && /^#[0-9a-fA-F]{6}$/.test(x)) ? x : (bad(W.choice), null);
    case "pic":
      if (x === null && f.need) bad(W.empty, true);
      return x === null || (typeof x === "string" && FILE.test(x)) ? x : (bad(W.pic), null);
    case "dd":
      if (x === "" || typeof x !== "string") return f.need && bad(W.empty, true), "";
      return known(f.src, x, c, d) ? x : (bad(W.gone), x);
    case "ids": {
      const l = Array.isArray(x) ? [...new Set(x.filter((v): v is string => typeof v === "string"))] : [];
      if (l.length > f.max) bad(W.many);
      if (l.some((v) => !known(f.src, v, c, d))) bad(W.gone);
      return l;
    }
    case "amt": {
      const r = obj(x);
      const v = { n: Number(r.n) || 0, m: Number(r.m) || 0, add: Number(r.add) || 0 };
      const H = HAPPEN.dice;
      if (![v.n, v.m, v.add].every((q) => Number.isInteger(q) && q >= 0) || v.n > H.n || v.m > H.m || v.add > H.add || (v.n === 0 && v.m > 0) || v.n + v.add === 0) bad(W.amt, v.n + v.add === 0);
      return v;
    }
    case "parts": {
      const l = (Array.isArray(x) ? x : []).map(obj);
      if (!l.length) bad(W.amt, true);
      if (l.length > EFFECT.parts) bad(W.many);
      const int = (v: unknown, lo: number, hi: number) => typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi;
      for (const p of l) if (![1, -1].includes(p.sign as number) || !(p.kind === "num" ? int(p.v, 0, EFFECT.num) : p.kind === "dice" && int(p.v, EFFECT.dice.min, EFFECT.dice.max) && (EFFECT.sides as readonly unknown[]).includes(p.m))) bad(W.amt);
      return l.map((p) => ({ sign: p.sign, kind: p.kind, v: p.v, ...(p.kind === "dice" ? { m: p.m } : {}) }));
    }
    case "conds": {
      const l = Array.isArray(x) ? x : [];
      if (l.length > f.max) bad(W.many);
      return l.map((r, i) => {
        const v = readCond(r);
        const why = condFault(r, f.char, c);
        if (why) bad(W.line(i + 1, why));
        return v ?? r;
      });
    }
    case "eff": {
      const l = Array.isArray(x) ? x : [];
      if (l.length > f.max) bad(W.many);
      if (f.need && !l.length) bad(W.empty, true);
      const got = checkEffects(l, f, d, c, id);
      if (got.bad.length) return bad(LT.eff.fault[got.bad[0]!.why]), l;
      return got.eff;
    }
    case "rows": return checkRows(f, x, a, bad);
  }
}
/** 조건 한 줄의 고칠 것 — 가리키는 것이 있나 · 그 자리에서 되는 종류인가(없으면 빈 글) */
export function condFault(raw: unknown, char: boolean, c: ListCtx): string {
  const r = readCond(raw);
  if (!r) return obj(raw).name === "" ? W.empty : W.choice;
  if (!char && CHAR_CONDS.includes(r.what)) return W.choice;
  if (r.val < 0 || r.val > ENTRY_LIMITS.val) return W.range(0, ENTRY_LIMITS.val);
  const has = (k: ListKind) => c.names[k].has(r.name);
  const ok = (() => {
    switch (r.what) {
      case "flag": return c.flags.some((x) => x.id === r.name);
      case "tz": return !c.tz.length || Number(r.name) < c.tz.length;
      case "place": return c.places.some((x) => x.id === r.name);
      case "fac": return has("facility") && (!r.at || r.at === "here" || c.places.some((x) => x.id === r.at));
      case "item": return has("item");
      case "stat": return c.rules.stats.some((x) => x.id === r.name);
      case "trait": return c.rules.traits.some((x) => x.id === r.name);
      case "bond": return r.name === BOND_ROOM || has("mpc");
      case "quest": return has("quest");
      case "end": return has("ending");
      case "pet": return !r.name || has("pet");
      default: return true;
    }
  })();
  return ok ? "" : W.gone;
}
function checkRows(f: Rows, x: unknown, a: At, bad: Bad): unknown[] {
  const { c, d } = a;
  let l = (Array.isArray(x) ? x : []).map((r) => (f.wrap ? { rows: Array.isArray(r) ? r : [] } : obj(r)));
  if (f.fix) {
    const n = f.fix(d, c);
    l = Array.from({ length: n || l.length }, (_, i) => l[i] ?? (f.wrap ? { rows: [] } : rowFirst(f, d, c)));
  }
  if (l.length > f.max) bad(W.many);
  if (f.min && l.length < f.min) bad(f.min > 1 ? W.least(f.min) : W.last, true);
  const seen = new Set<string>();
  const ids = new Set<unknown>();
  const sub = f.sub && (!f.sub.show || f.sub.show(d, c)) ? f.sub : null;
  const out = l.map((r, i): Raw => {
    const row: Raw = {};
    const no = (col: { l: string }, why: string, soft?: boolean) => bad(l.length > 1 || f.cols.length > 1 ? W.cell(i + 1, labelOf(col, c, d), why) : why, soft);
    for (const col of f.cols) {
      if (col.show && !col.show(r, d, c)) {
        Object.assign(row, colFirst(col));
        continue;
      }
      const v = r[col.k];
      switch (col.t) {
        case "num": {
          const max = typeof col.max === "function" ? col.max(r) : col.max;
          row[col.k] = v;
          if (v === null && col.opt) break;
          const u = col.step ?? 1;
          if (typeof v !== "number" || !Number.isFinite(v) || Math.abs(v / u - Math.round(v / u)) > 1e-6 || v < col.min || v > max) no(col, col.step ? W.stepped(col.min, max, u) : W.range(col.min, max));
          else row[col.k] = Math.round(v / u) * u === v ? v : Number((Math.round(v / u) * u).toFixed(2));
          break;
        }
        case "opt":
          row[col.k] = v;
          if (!col.opts.some(([o]) => o === v)) no(col, W.choice);
          break;
        case "txt": {
          const t = lineText(v ?? "", col.max);
          row[col.k] = t ?? (typeof v === "string" ? v : "");
          if (t === null) no(col, W.long);
          else if (col.need && !t.trim()) no(col, W.empty, true);
          break;
        }
        case "pic":
          row[col.k] = typeof v === "string" && FILE.test(v) ? v : null;
          if (col.need && row[col.k] === null) no(col, W.empty, true);
          if (row[col.k] !== null) Object.assign(row, fitAt(col.k, r[`${col.k}_fit`], col.frame));
          break;
        case "id": {
          let k = typeof v === "string" && /^[A-Za-z0-9_-]{1,16}$/.test(v) && !ids.has(v) ? v : "";
          for (let n = 1; !k; n++) if (!ids.has(`${col.p}${n}`) && !l.some((y) => (y as Raw)[col.k] === `${col.p}${n}`)) k = `${col.p}${n}`;
          ids.add(k);
          row[col.k] = k;
          break;
        }
        case "dd": {
          const s = col.pair ? pairOf(r) : typeof v === "string" ? v : "";
          Object.assign(row, col.pair ? pairTo(s) : { [col.k]: s });
          if (!s) {
            if (col.none === undefined) no(col, W.empty);
          } else if (!known(typeof col.src === "function" ? col.src(r) : col.src, s, c, d)) no(col, W.gone);
        }
      }
    }
    if (f.span && typeof row[f.span[0]] === "number" && typeof row[f.span[1]] === "number" && (row[f.span[0]] as number) > (row[f.span[1]] as number)) bad(W.line(i + 1, W.order));
    if (f.uniq) {
      const k = f.uniq.map((u) => String(row[u] ?? "")).join("\n");
      if (seen.has(k) && f.uniq.every((u) => row[u] !== "" && row[u] !== undefined)) bad(W.dup);
      seen.add(k);
    }
    let got = row;
    if (f.sub)
      for (const x of f.sub.fields) {
        if (x.t === "note") continue;
        // 줄 안의 칸은 그 줄이 얹힌 내용으로 봐요(보이는 때를 정하는 바깥 칸도 보이게)
        const view = { ...d, ...r };
        if (!sub || !shown(x, view, c)) got = put(got, x.k, sub ? first(x, c) : (Array.isArray(first(x, c)) ? [] : first(x, c)));
        else got = put(got, x.k, one(x, at(r, x.k) ?? first(x, c), { ...a, d: view }, (why, soft) => bad(W.cell2(f.sub!.name(i, r, d, c), x.l, why), soft)));
      }
    return got;
  });
  return f.wrap ? out.map((r) => r.rows) : out;
}

type Add = (tab: string, k: string, why: string, soft?: boolean) => void;
/** 탭마다의 칸을 모두 봐요 — 돌려주는 묶음은 그 칸들만(스키마에 없는 열쇠는 떨어져 나가요). 목록 항목 · 장소(W9-③)가 같이 써요 */
export function checkFields(fields: readonly { tab: string; f: Field }[], id: string, raw: unknown, c: ListCtx): { src: Raw; out: Raw; faults: Fault[]; add: Add } {
  const src = obj(raw);
  const faults: Fault[] = [];
  const add: Add = (tab, k, why, soft) => {
    // 한 칸에 하나만 적어요 — 꼭 고칠 것이 비어 있음보다 먼저
    const had = faults.findIndex((f) => f.k === k);
    const one = { k, tab, why, ...(soft ? { soft: true as const } : {}) };
    if (had < 0) faults.push(one);
    else if (faults[had]!.soft && !soft) faults[had] = one;
  };
  const a: At = { c, id, d: src };
  let out: Raw = {};
  for (const { tab, f } of fields) {
    if (f.t === "note") continue;
    const now = at(src, f.k);
    if (!shown(f, src, c)) {
      // 잠깐 끈 기능의 줄은 그대로 둬요(그 칸이 보일 때 다시 검사해요)
      if (now !== undefined && f.keep && (f.keep === true || f.keep(src, c))) out = put(out, f.k, one(f, now, a, () => undefined));
      else if (!f.k.includes(".")) out = put(out, f.k, first(f, c));
      continue;
    }
    out = put(out, f.k, one(f, now ?? first(f, c), a, (why, soft) => add(tab, f.k, why, soft)));
    if (f.t === "pic" && at(out, f.k) !== null) out = { ...out, ...fitAt(f.k, src[`${f.k}_fit`], f.frame) };
    if ((f.t === "back" || f.t === "backs") && src[`${f.k}_at`] !== undefined) out = { ...out, [`${f.k}_at`]: obj(src[`${f.k}_at`]) };
    if (f.t === "eff" && f.byG && Array.isArray(src[f.byG])) {
      const grades = (src[f.byG] as unknown[]).slice(0, 5).map((g) => one({ ...f, need: undefined }, g ?? [], a, (why) => add(tab, f.k, why)));
      out = put(put(out, f.byG, grades.length ? grades : [[]]), f.k, []);
    }
  }
  return { src, out, faults, add };
}

export function checkOne(kind: ListKind, id: string, name: unknown, raw: unknown, c: ListCtx): Checked {
  const spec = KINDS[kind]!;
  const got = checkFields(fieldsOfKind(kind), id, raw, c);
  const { faults, add } = got;
  let out = got.out;
  const more = spec.also?.(out, c);
  if (more) add(more.tab, more.k, more.why, more.soft);
  let n = "";
  if (spec.name) {
    const t = lineText(name, spec.name);
    if (!t) add("", "n", t === null ? W.long : W.name);
    n = t ?? (typeof name === "string" ? name : "");
  } else n = reachName(out);

  // 그 목록의 엄격한 검사가 따로 있는 것 — 같은 답이 나오게 그 함수도 지나요
  if (kind === "item" && !faults.length) {
    const r = checkItem(id, { ...out, n }, c.lists, c.fx, c.rules.eq);
    if (r.ok) {
      const { id: _i, n: _n, ...rest } = r.value;
      void _i;
      void _n;
      out = rest;
    } else for (const w of r.why) add(...ITEM_AT[w]);
  }
  if (kind === "skill" || kind === "coop_skill") {
    const always = Array.isArray(out.eff) && out.eff.length > 0 && out.eff.every((e) => obj(e).dur === "always");
    if (always) out = { ...out, cnt: "inf", cost: "none", use: "any" };
    const tab = kind === "skill" ? "base" : "eff";
    if (!faults.length) {
      const r = checkSkill({ ...out, n }, c.fx, { item: (i) => c.names.item.has(i) });
      if (r.ok) {
        const { n: _n, ...rest } = r.value;
        void _n;
        out = { ...out, ...rest };
      } else add(r.why === "n" ? "" : tab, r.why === "n" ? "n" : r.why === "cost" ? "cost" : "eff", r.why === "mix" ? W.mix : r.why === "aim" ? W.aim : r.why === "cost" ? W.cost : r.fault ? LT.eff.fault[r.fault] : W.eff);
    }
  }
  return { n, d: out, faults };
}
/** 저장을 막는 것 — 덜 채운 항목이면 비어 있는 칸은 빼고 */
export const blocks = (faults: readonly Fault[], draft: boolean): Fault[] => faults.filter((f) => !(draft && f.soft));

/** 도달 문구는 이름이 없어서 상태 · 수치 · 방향이 이름이에요(그래서 같은 것은 하나만) */
export const reachName = (d: Raw): string => `${String(d.bar || "-")} ${String(d.at ?? "-")} ${String(d.dir || "-")}`.slice(0, 60);
export const EFFECT_PARTS = EFFECT.parts;
