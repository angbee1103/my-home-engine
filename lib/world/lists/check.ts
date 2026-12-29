/**
 * 목록 항목 하나의 검사(W9-② · D6b 13장) — 화면이 미리 보고, 서버가 저장하기 전에 **같은 함수로 한 번 더** 봐요(표 붙여넣기 · 세계관 파일도 이 길).
 * - 〈고칠 것〉(hard)이 하나라도 있으면 저장이 막혀요. 비어 있는 칸(soft)은 〈덜 채움〉 항목이면 안 막아요.
 * - 돌려주는 내용 묶음은 스키마에 있는 칸만이고, 지금 안 보이는 칸은 처음 값으로 돌아가요(안 쓰는 칸에 옛 값이 남지 않게).
 */
import { ACTS } from "../engine/effects";
import { fxWorldOf } from "../engine/fxWorld";
import type { Effect } from "../engine/types";
import { validEffect, type EffectFault } from "../engine/valid";
import { checkItem, methodOf, type ItemFault } from "../items";
import { BARS, LIST_KINDS, type ListKind } from "../keys";
import { EFFECT, HAPPEN } from "../limits";
import { checkSkill } from "../skills";
import { bodyText, lineText } from "../text-clean";
import { LT } from "../textList";
import { KINDS } from "./kinds";
import { at, put, shown, type Field, type ListBase, type ListCtx, type Raw, type Src } from "./spec";

export type Fault = { /** 칸의 열쇠("n" = 이름) */ k: string; tab: string; why: string; /** 비어 있음뿐 — 덜 채운 항목이면 안 막아요 */ soft?: true };
export type Checked = { n: string; d: Raw; faults: Fault[] };

const W = LT.why;
const obj = (x: unknown): Raw => (x && typeof x === "object" && !Array.isArray(x) ? (x as Raw) : {});
const FILE = /^[A-Za-z0-9_-]{1,120}$/;

/** 화면이 받은 바탕(+ 아직 저장 안 한 새 항목) → 검사가 쓰는 모양 */
export function ctxOf(b: ListBase, more: readonly { kind: ListKind; id: string; n: string; draft: boolean; hidden: boolean; cat?: string; gone?: boolean }[] = []): ListCtx {
  const names = Object.fromEntries(
    LIST_KINDS.map((k) => [k, new Map((b.names[k] ?? []).map(([id, n, f, cat]) => [id, { n, draft: (f & 1) > 0, hidden: (f & 2) > 0, cat: cat ?? "" }]))]),
  ) as unknown as Record<ListKind, Map<string, { n: string; draft: boolean; hidden: boolean; cat: string }>>;
  for (const x of more) {
    if (x.gone) names[x.kind].delete(x.id);
    else names[x.kind].set(x.id, { n: x.n, draft: x.draft, hidden: x.hidden, cat: x.cat ?? "" });
  }
  const has = (k: ListKind) => (id: string) => names[k].has(id);
  const fx = fxWorldOf(b.rules, { ails: b.sys.ailment ? has("ailment") : null, crit: b.crit });
  return {
    ...b, names, method: (cat) => methodOf(b.lists, typeof cat === "string" ? cat : ""),
    fx: {
      ...fx, craft: b.craft,
      has: { ...fx.has, gauge: has("gauge"), recipe: has("recipe"), pet: has("pet"), mpc: has("mpc"), handout: has("handout"), flag: (id) => b.flags.some((f) => f.id === id), place: (id) => b.places.some((p) => p.id === id) },
    },
  };
}

/** 고르는 목록(번호 · 이름) — 숨긴 것도 이미 고른 것은 남아요(hidden 표시) */
export function options(src: Src, c: ListCtx): { id: string; n: string; hidden?: boolean; draft?: boolean }[] {
  switch (src) {
    case "items": case "items+": case "ammo": {
      const all = [...c.names.item].filter(([, x]) => src !== "ammo" || c.method(x.cat) === "ammo").map(([id, x]) => ({ id, n: x.n, hidden: x.hidden, draft: x.draft }));
      return src === "items+" ? [...c.lists.cats.map((x) => ({ id: `cat:${x.id}`, n: LT.catAll(x.n) })), ...all] : all;
    }
    case "stats": return c.rules.stats;
    case "bars": return BARS.filter((b) => c.rules.bars[b].on).map((b) => ({ id: b, n: c.rules.bars[b].n }));
    case "cats": return c.lists.cats;
    case "rars": return c.lists.rars;
    case "slots": return c.rules.eq;
    case "chars": return c.chars;
    case "acts": return ACTS.map((a) => ({ id: a, n: a }));
  }
}
const known = (src: Src, id: string, c: ListCtx): boolean => {
  if (src === "items" || src === "ammo") return c.names.item.has(id) && (src === "items" || c.method(c.names.item.get(id)!.cat) === "ammo");
  if (src === "items+") return id.startsWith("cat:") ? c.lists.cats.some((x) => `cat:${x.id}` === id) : c.names.item.has(id);
  return options(src, c).some((o) => o.id === id);
};

/** 칸의 처음 값 */
export function first(f: Field, c: ListCtx): unknown {
  switch (f.t) {
    case "num": case "seg": case "tgl": return f.d;
    case "txt": case "area": return "";
    case "eff": case "rows": case "ids": return [];
    case "amt": return { n: 0, m: 0, add: 1 };
    case "dd": return f.none !== undefined || ["items", "ammo", "items+", "chars"].includes(f.src) ? "" : (options(f.src, c)[0]?.id ?? "");
    default: return null;
  }
}
export const fieldsOfKind = (k: ListKind): { tab: string; f: Field }[] => KINDS[k]!.tabs.flatMap((t) => t.fields.map((f) => ({ tab: t.id, f })));

/** 새 항목의 내용 — 지금 보이는 칸의 처음 값들 */
export function newData(k: ListKind, c: ListCtx): Raw {
  return fill(k, {}, c);
}
/** 빈 열쇠를 처음 값으로 채워요(옛 자료 · 새 칸) */
export function fill(k: ListKind, d: Raw, c: ListCtx): Raw {
  let out = d;
  for (const { f } of fieldsOfKind(k)) if (f.t !== "note" && at(out, f.k) === undefined && (!f.k.includes(".") || shown(f, out, c))) out = put(out, f.k, first(f, c));
  return out;
}

/** 효과 줄들의 검사 — 틀린 줄의 차례와 까닭까지(화면의 목록이 그 줄에 표시) */
export function checkEffects(list: readonly unknown[], f: Extract<Field, { t: "eff" }>, d: Raw, c: ListCtx, id: string): { eff: Effect[]; bad: { i: number; why: EffectFault }[] } {
  const spot = { ctx: f.ctx(d, c), when: f.when?.(d), self: id, save: true };
  const eff: Effect[] = [];
  const bad: { i: number; why: EffectFault }[] = [];
  list.forEach((e, i) => {
    const r = validEffect(e, spot, c.fx);
    if (r.ok) eff.push(r.value);
    else bad.push({ i, why: r.why[0]! });
  });
  return { eff, bad };
}

const ITEM_AT: Record<ItemFault, [string, string, string]> = {
  n: ["", "n", W.name], cat: ["base", "cat", W.cat], rar: ["base", "rar", W.choice], pic: ["base", "pic", W.pic], d: ["base", "d", W.long], say: ["base", "say", W.long], eff: ["eff", "eff", W.eff], when: ["use", "when", W.choice],
  slot: ["use", "slot", W.empty], left: ["use", "left", W.choice], unit: ["use", "unit", W.choice], stack: ["use", "stack", W.choice], price: ["trade", "buy", W.choice], am: ["eff", "gun.am", W.choice], hit: ["eff", "gun.hit", W.amt], dmg: ["eff", "ammo.dmg", W.amt],
};

export function checkOne(kind: ListKind, id: string, name: unknown, raw: unknown, c: ListCtx): Checked {
  const spec = KINDS[kind]!;
  const src = obj(raw);
  const faults: Fault[] = [];
  const add = (tab: string, k: string, why: string, soft?: boolean) => {
    if (!faults.some((f) => f.k === k)) faults.push({ k, tab, why, ...(soft ? { soft: true as const } : {}) });
  };
  let out: Raw = {};
  for (const { tab, f } of fieldsOfKind(kind)) {
    if (f.t === "note") continue;
    if (!shown(f, src, c)) {
      if (!f.k.includes(".")) out = put(out, f.k, first(f, c));
      continue;
    }
    const x = at(src, f.k) ?? first(f, c);
    out = put(out, f.k, one(f, x, (why, soft) => add(tab, f.k, why, soft)));
    if (f.t === "eff" && f.byG && Array.isArray(src[f.byG])) {
      const grades = (src[f.byG] as unknown[]).slice(0, 5).map((g) => one({ ...f, need: undefined }, g ?? [], (why) => add(tab, f.k, why)));
      out = put(put(out, f.byG, grades.length ? grades : [[]]), f.k, []);
    }
  }
  function one(f: Exclude<Field, { t: "note" }>, x: unknown, bad: (why: string, soft?: boolean) => void): unknown {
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
      case "tgl": return f.off?.(src, c) ? f.k === "noSell" : typeof x === "boolean" ? x : f.d;
      case "pic": return x === null || (typeof x === "string" && FILE.test(x)) ? x : (bad(W.pic), null);
      case "dd":
        if (x === "" || typeof x !== "string") return f.need && bad(W.empty, true), "";
        return known(f.src, x, c) ? x : (bad(W.gone), x);
      case "ids": {
        const l = Array.isArray(x) ? [...new Set(x.filter((v): v is string => typeof v === "string"))] : [];
        if (l.length > f.max) bad(W.many);
        if (l.some((v) => !known(f.src, v, c))) bad(W.gone);
        return l;
      }
      case "amt": {
        const r = obj(x);
        const v = { n: Number(r.n) || 0, m: Number(r.m) || 0, add: Number(r.add) || 0 };
        const H = HAPPEN.dice;
        if (![v.n, v.m, v.add].every((q) => Number.isInteger(q) && q >= 0) || v.n > H.n || v.m > H.m || v.add > H.add || (v.n === 0 && v.m > 0) || v.n + v.add === 0) bad(W.amt, v.n + v.add === 0);
        return v;
      }
      case "eff": {
        const l = Array.isArray(x) ? x : [];
        if (l.length > f.max) bad(W.many);
        if (f.need && !l.length) bad(W.empty, true);
        const got = checkEffects(l, f, src, c, id);
        if (got.bad.length) return bad(LT.eff.fault[got.bad[0]!.why]), l;
        return got.eff;
      }
      case "rows": {
        const l = (Array.isArray(x) ? x : []).map(obj);
        if (l.length > f.max) bad(W.many);
        const seen = new Set<unknown>();
        return l.map((r) =>
          Object.fromEntries(
            f.cols.map((col) => {
              const v = r[col.k];
              if (col.t === "num") return typeof v === "number" && Number.isInteger(v) && v >= col.min && v <= col.max ? [col.k, v] : (bad(W.range(col.min, col.max)), [col.k, v]);
              if (typeof v !== "string" || !v) bad(W.empty);
              else if (!known(col.src, v, c)) bad(W.gone);
              else if (seen.has(v)) bad(W.dup);
              seen.add(v);
              return [col.k, typeof v === "string" ? v : ""];
            }),
          ),
        );
      }
    }
  }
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
