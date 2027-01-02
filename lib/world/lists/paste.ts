/**
 * 표 붙여넣기의 표와 읽기(W9-②-다 · 시안 11-3 `tables` `readRow` · D6b 13장 "표 붙여넣기") — 화면과 서버가 같은 함수를 써요.
 *
 * - 표는 칸 정의(kinds.ts)에서 **저절로** 나와요: 기본 표(한 줄 = 항목 하나) + 여러 줄짜리 칸마다의 표(첫 칸 = 그 항목의 이름) + 효과의 표.
 *   칸을 더하면 표 · 양식 · 읽기가 같이 늘어요. 그림 · 조건 · 장소 연결은 표에 없어요(P24 — 붙여넣기로는 못 들어와요).
 * - 여기서는 글자 → 값만 해요. 되는 값인지는 그 뒤에 저장과 같은 검사(check.ts)를 한 번 더 지나요.
 */
import { EFFECT as FX, HAPPEN, PASTE } from "../limits";
import type { ListKind } from "../keys";
import { worldNameKey } from "../input";
import { lineText } from "../text-clean";
import { effectsFor, freshEff, picksOf, targetsOf, anyPick, effectOf, ALL_GAUGES, PART_0, type EffDraft, type FxPick, type PartDraft } from "../engine/effDraft";
import { EFFECT_KEYS, durationsOf, isEffect, pickOf, unitOf, type DurKey, type EffectKey } from "../engine/effects";
import { validEffect, type EffectFault } from "../engine/valid";
import { EFFECT_NAME, effectName } from "../textEffect";
import { UT } from "../textBond";
import { KIND_NAME, LT } from "../textList";
import { PA } from "../textPaste";
import { options, rowFirst, type Opt } from "./check";
import { KINDS } from "./kinds";
import { SRC_KIND, labelOf, pairTo, shown, type Col, type Field, type ListCtx, type Raw, type RowsOf, type Src } from "./spec";

const W = PA.why;
/** 읽는 자리 — c 세계 · d 그 항목의 내용(기본 표면 지금까지 읽은 값이 얹힌 것) · r 이 줄에서 앞 칸까지 읽은 값 */
export type PasteAt = { c: ListCtx; d: Raw; r: Raw };
type Got = { v: unknown } | { why: string };
export type PasteCol = {
  k: string;
  l: string;
  /** 비우면 안 되는 칸 */
  need: boolean;
  /** 고르는 칸 — 고칠 때의 펼침 목록 · 양식의 펼침 목록 */
  opts?: (a: PasteAt) => readonly Opt[];
  read: (raw: string, a: PasteAt) => Got;
  help: (a: PasteAt) => string;
  /** 이 줄에서 쓰는 칸인가(아니면 적은 것은 무시하고 알려요) */
  on?: (a: PasteAt) => boolean;
  /** 양식의 펼침 목록 — 앞 칸에 따라 달라지는 칸은 모두를(효과의 대상 · 지속) */
  form?: readonly string[];
  /** 양식의 예시 값 */
  ex?: (a: PasteAt) => string;
};
type FieldOf<T extends Field["t"]> = Extract<Field, { t: T }>;
/** 어디에 넣나 — main 항목의 칸 · ids 이름 묶음 · rows 여러 줄 · eff 효과. host = 그 칸이 든 바깥 줄(시설의 레벨 · 펫의 단계 · 시간대) */
export type PasteTo =
  | { t: "main" }
  | { t: "ids"; f: FieldOf<"ids">; host?: undefined }
  | { t: "rows"; f: FieldOf<"rows">; host?: FieldOf<"rows"> }
  | { t: "eff"; f: FieldOf<"eff">; host?: FieldOf<"rows"> };
export type PasteTable = { id: string; l: string; to: PasteTo; cols: readonly PasteCol[] };

const key = (s: string) => worldNameKey(s);
/** "이름 (덧붙인 말)"의 앞부분으로도 알아봐요 */
const bare = (s: string) => key(s).split(" (")[0]!;
const col = (x: PasteCol): PasteCol => x;
const names = (o: readonly Opt[]) => PA.help.more(o.slice(0, 3).map((x) => x.n), o.length);
/** 이름으로 고르기 — 같은 이름이 둘이면 짐작하지 않고 까닭을 돌려줘요 */
function choose(raw: string, list: readonly Opt[]): Got {
  const k = key(raw);
  const hit = list.filter((o) => key(o.n) === k);
  const got = hit.length ? hit : list.filter((o) => bare(o.n) === k);
  return got.length === 1 ? { v: got[0]!.id } : { why: got.length ? W.two : W.none };
}
/** 큰 목록에서 고르기 — 세계의 바탕마다 이름표를 한 번만 만들어요(2,000줄이 2,000개를 뒤지지 않게) */
const memo = new WeakMap<ListCtx, Map<Src, Map<string, string | null>>>();
function byNameOf(src: Src, raw: string, a: PasteAt): Got {
  if (!SRC_KIND[src] && !src.startsWith("places") && src !== "flags" && src !== "chars") return choose(raw, options(src, a.c, a.d));
  let of = memo.get(a.c);
  if (!of) memo.set(a.c, (of = new Map()));
  let m = of.get(src);
  if (!m) {
    m = new Map();
    for (const o of options(src, a.c, a.d)) m.set(key(o.n), m.has(key(o.n)) ? null : o.id);
    of.set(src, m);
  }
  const id = m.get(key(raw));
  return id ? { v: id } : { why: id === null ? W.two : W.none };
}

/* ── 값 하나 ── */

const numOf = (raw: string): number | null => {
  const t = raw.replace(/[,\s]/g, "").replace(/^[−–]/, "-");
  return /^[-+]?\d+(\.\d+)?$/.test(t) ? Number(t) : null;
};
const readNum = (raw: string, min: number, max: number): Got => {
  const v = numOf(raw);
  return v === null ? { why: W.num } : v < min || v > max ? { why: W.range(min, max) } : { v };
};
const YES = ["켬", "가능", "예", "o", "true", "네", "있음"];
const NO = ["끔", "불가", "아니오", "아니요", "x", "false", "없음"];
const readBool = (raw: string): Got => (YES.includes(key(raw)) ? { v: true } : NO.includes(key(raw)) ? { v: false } : { why: W.bool });
/** "10+1D30" → 숫자와 주사위 하나씩(적힌 줄거리의 묶음 값 — 총 · 탄환) */
function readAmt(raw: string): Got {
  const t = raw.replace(/\s/g, "").toLowerCase();
  const H = HAPPEN.dice;
  const out = { n: 0, m: 0, add: 0 };
  for (const p of t.split("+")) {
    const m = /^(\d+)d(\d+)$/.exec(p);
    if (m && !out.n) Object.assign(out, { n: Number(m[1]), m: Number(m[2]) });
    else if (/^\d+$/.test(p)) out.add += Number(p);
    else return { why: W.amt };
  }
  return out.n > H.n || out.m > H.m || out.add > H.add || (out.n > 0 && out.m < 1) || out.n + out.add === 0 ? { why: W.amt } : { v: out };
}
/** "1D6+힘×2−3" → 수치 조각들 · 끝의 % 는 단위 */
export function readParts(raw: string, stats: readonly { id: string; n: string }[]): { parts: PartDraft[]; pct: boolean } | null {
  let t = raw.replace(/\s+/g, "").replace(/[−–]/g, "-");
  const pct = t.endsWith("%");
  if (pct) t = t.slice(0, -1);
  // 스탯 이름에 + − 가 들었을 수 있어서 긴 이름부터 앞에서 떼어 가요
  const list = stats.map((s) => ({ id: s.id, k: s.n.replace(/\s+/g, "").replace(/[−–]/g, "-").toLowerCase() })).sort((a, b) => b.k.length - a.k.length);
  const parts: PartDraft[] = [];
  while (t) {
    const sign: 1 | -1 = t[0] === "-" ? -1 : 1;
    if (t[0] === "+" || t[0] === "-") t = t.slice(1);
    else if (parts.length) return null;
    const dice = /^(\d+)d(\d+)/i.exec(t);
    const n = dice ? null : /^\d+(\.\d+)?/.exec(t);
    const st = dice || n ? undefined : list.find((s) => s.k && t.toLowerCase().startsWith(s.k));
    if (dice) parts.push({ ...PART_0, sign, kind: "dice", v: dice[1]!, m: Number(dice[2]) });
    else if (n) parts.push({ ...PART_0, sign, v: n[0] });
    else if (st) {
      const mul = /^[×x*](\d+(\.\d+)?)/i.exec(t.slice(st.k.length));
      parts.push({ ...PART_0, sign, kind: "stat", v: st.id, mul: mul?.[1] ?? "1" });
      t = t.slice(st.k.length + (mul?.[0].length ?? 0));
      continue;
    } else return null;
    t = t.slice((dice ?? n)![0].length);
  }
  return parts.length ? { parts, pct } : null;
}

/* ── 칸 → 표의 칸 ── */

type Scalar = FieldOf<"txt" | "area" | "num" | "seg" | "dd" | "tgl" | "amt" | "parts">;
const isScalar = (f: Field): f is Scalar => ["txt", "area", "num", "seg", "dd", "tgl", "amt", "parts"].includes(f.t);
const optsOf = (list: readonly (readonly [string, string])[]): readonly Opt[] => list.map(([id, n]) => ({ id, n }));
const BOOL: readonly Opt[] = [{ id: "켬", n: "켬" }, { id: "끔", n: "끔" }];

function scalar(f: Scalar, c: ListCtx, l = labelOf(f, c, {})): PasteCol {
  const base = { k: f.k, l, on: (a: PasteAt) => shown(f, { ...a.d, ...a.r }, a.c) && !(f.t === "tgl" && f.off?.({ ...a.d, ...a.r }, a.c)) };
  switch (f.t) {
    case "txt": case "area": return col({ ...base, need: false, read: (raw) => ([...raw].length > f.max ? { why: W.long(f.max) } : { v: raw }), help: () => PA.help.txt(f.max), ex: () => f.ph ?? "" });
    case "num": return col({ ...base, need: false, read: (raw) => readNum(raw, f.min, f.max), help: () => PA.help.num(f.min, f.max), ex: () => String(f.d ?? "") });
    case "seg": return col({ ...base, need: false, opts: () => optsOf(f.opts), read: (raw) => choose(raw, optsOf(f.opts)), help: () => names(optsOf(f.opts)), ex: () => f.opts.find(([v]) => v === f.d)?.[1] ?? "" });
    case "tgl": return col({ ...base, need: false, opts: () => BOOL, read: readBool, help: () => PA.help.bool, ex: () => (f.d ? "켬" : "끔") });
    case "amt": return col({ ...base, need: false, read: readAmt, help: () => PA.help.amt, ex: () => "1D6+2" });
    case "parts": return col({ ...base, need: false, read: (raw) => { const got = readParts(raw, []); return got && !got.pct ? { v: got.parts.map((p) => ({ sign: p.sign, kind: p.kind, v: Number(p.v), ...(p.kind === "dice" ? { m: p.m } : {}) })) } : { why: W.amt }; }, help: () => PA.help.parts, ex: () => "1D6+2" });
    case "dd": return col({ ...base, need: false, opts: (a) => options(f.src, a.c, a.d).filter((o) => !o.hidden), read: (raw, a) => (f.none && key(raw) === key(f.none) ? { v: "" } : byNameOf(f.src, raw, a)), help: (a) => (SRC_KIND[f.src] ? PA.help.ref : names(options(f.src, a.c, a.d))), ex: (a) => options(f.src, a.c, a.d)[0]?.n ?? "" });
  }
}
/** 줄의 칸 하나 */
function cell(x: Col, c: ListCtx): PasteCol | null {
  if (x.t === "pic" || x.t === "id") return null;
  const base = { k: x.k, l: labelOf(x, c, {}), on: (a: PasteAt) => !x.show || x.show(a.r, a.d, a.c) };
  switch (x.t) {
    case "txt": return col({ ...base, need: x.need === true, read: (raw) => ([...raw].length > x.max ? { why: W.long(x.max) } : { v: raw }), help: () => PA.help.txt(x.max), ex: () => x.ph ?? base.l });
    case "num": { const max = (a: PasteAt) => (typeof x.max === "function" ? x.max(a.r) : x.max); return col({ ...base, need: false, read: (raw, a) => readNum(raw, x.min, max(a)), help: (a) => PA.help.num(x.min, max(a)), ex: () => String(x.d ?? "") }); }
    case "opt": return col({ ...base, need: false, opts: () => optsOf(x.opts), read: (raw) => choose(raw, optsOf(x.opts)), help: () => names(optsOf(x.opts)), ex: () => x.opts[0]![1] });
    case "dd": {
      const src = (a: PasteAt) => (typeof x.src === "function" ? x.src(a.r) : x.src);
      return col({ ...base, need: x.none === undefined && x.d === undefined, opts: (a) => options(src(a), a.c, a.d).filter((o) => !o.hidden), read: (raw, a) => byNameOf(src(a), raw, a), help: (a) => (SRC_KIND[src(a)] ? PA.help.ref : names(options(src(a), a.c, a.d))), ex: (a) => options(src(a), a.c, a.d)[0]?.n ?? "" });
    }
  }
}

/** 창이 고르는 목록들 — 숨긴 것은 새로 안 고르게 뺌(효과 창 · 붙여넣기가 같이 써요) */
export function fxPicks(c: ListCtx): FxPick {
  const of = (k: ListKind) => [...c.names[k]].filter(([, x]) => !x.hidden).map(([id, x]) => ({ id, n: x.n }));
  return { rules: c.rules, w: c.fx, of: { ail: of("ailment"), gauge: c.sys.gauge ? of("gauge") : [], recipe: c.sys.craft ? of("recipe") : [], pet: c.sys.pet ? of("pet") : [], mpc: of("mpc"), handout: c.sys.handout ? of("handout") : [], info: c.infos, flag: c.flags, place: c.places }, tz: c.tz };
}
const fxMemo = new WeakMap<ListCtx, FxPick>();
const picks = (c: ListCtx): FxPick => { const had = fxMemo.get(c); if (had) return had; const p = fxPicks(c); fxMemo.set(c, p); return p; };

/** 효과 표의 칸 — 앞 칸(효과 종류)에 따라 뒤 칸이 달라져요 */
function effCols(f: FieldOf<"eff">, c: ListCtx): PasteCol[] {
  const L = PA.l;
  const spot = (a: PasteAt) => ({ ctx: f.ctx(a.d, a.c), when: f.when?.(a.d) });
  const kinds = (a: PasteAt): Opt[] => { const s = spot(a); return effectsFor(s.ctx, s.when, picks(a.c)).map((k) => ({ id: k, n: effectName(k, a.c.rules) })); };
  const k = (a: PasteAt): EffectKey | null => (isEffect(a.r.k) ? a.r.k : null);
  const what = (a: PasteAt): Opt[] => { const e = k(a); const kind = e && pickOf(e); return !e || !kind ? [] : [...(anyPick(e) ? [{ id: kind === "gauge" ? ALL_GAUGES : "", n: kind === "gauge" ? LT.eff.allGauges : LT.eff.anyAil }] : []), ...picksOf(kind, picks(a.c))]; };
  const tgs = (a: PasteAt): Opt[] => { const s = spot(a); const e = k(a); return e ? targetsOf(s.ctx, e, s.when).map((t) => ({ id: t, n: (UT.set.tgs as Record<string, string>)[t] ?? t })) : []; };
  const durs = (a: PasteAt): Opt[] => { const e = k(a); return e ? durationsOf(spot(a).ctx, e).map((d) => ({ id: d, n: PA.durs[d as keyof typeof PA.durs] ?? d })) : []; };
  const many = (a: PasteAt) => a.r.tg === "picks" || a.r.tg === "foeN";
  const timed = (a: PasteAt) => ["next", "turn", "hour", "phour"].includes(String(a.r.dur));
  const enemy = f.ctx({}, c) === "enemy";
  return [
    ...(f.byG && c.grades.length ? [col({ k: "g", l: L.grade, need: false, opts: (a) => a.c.grades.map((n, i) => ({ id: String(i), n })), read: (raw, a) => choose(raw, a.c.grades.map((n, i) => ({ id: String(i), n }))), help: (a) => PA.help.more(a.c.grades.slice(0, 3), a.c.grades.length), on: (a) => Array.isArray(a.d[f.byG!]) })] : []),
    // 여기에 안 되는 효과면 "없는 이름"이 아니라 그렇게 알려요
    col({ k: "k", l: L.kind, need: true, opts: kinds, read: (raw0, a) => { const raw = oldKind(raw0); const got = choose(raw, kinds(a)); return "v" in got ? got : ALL_KINDS(a.c).some((o) => bare(o.n) === bare(raw)) ? { why: W.here } : got; }, help: () => PA.help.eff, ex: (a) => kinds(a)[0]?.n ?? "" }),
    col({ k: "pick", l: L.pick, need: false, opts: what, read: (raw, a) => choose(raw, what(a)), on: (a) => what(a).length > 0, help: () => PA.help.pick }),
    ...(["item", "skill", "pet", "enemy", "place"].includes(f.ctx({ cat: "" }, c)) ? [
      col({ k: "tg", l: L.tg, need: false, opts: tgs, form: Object.values(UT.set.tgs), read: (raw, a) => choose(raw, tgs(a)), help: () => names(Object.values(UT.set.tgs).map((n) => ({ id: n, n }))), ex: (a) => tgs(a)[0]?.n ?? "" }),
      col({ k: "tgN", l: L.tgN, need: false, read: (raw) => readNum(raw, FX.foes.min, FX.picks.max), on: many, help: () => PA.help.num(FX.picks.min, FX.picks.max) }),
    ] : []),
    col({ k: "val", l: L.val, need: false, read: (raw, a) => { const got = readParts(raw, [...a.c.rules.stats, ...a.c.rules.traits]); return got ? { v: got } : { why: W.val }; }, on: (a) => { const e = k(a); return !e || unitOf(e) !== "x"; }, help: () => PA.help.val, ex: () => "10" }),
    col({ k: "dur", l: L.dur, need: false, opts: durs, form: Object.values(PA.durs), read: (raw, a) => choose(raw, durs(a)), help: () => names(Object.values(PA.durs).map((n) => ({ id: n, n }))), ex: (a) => durs(a)[0]?.n ?? "" }),
    col({ k: "durN", l: L.durN, need: false, read: (raw) => readNum(raw, FX.dur.min, FX.dur.max), on: timed, help: () => PA.help.durN }),
    ...(enemy ? [col({ k: "pct", l: L.pct, need: false, read: (raw: string) => readNum(raw.replace(/%$/, ""), FX.pct.min, FX.pct.max), help: () => PA.help.num(FX.pct.min, FX.pct.max), ex: () => "100" })] : []),
  ];
}
/** 이름이 바뀐 효과는 전에 만들어 둔 표의 이름으로도 읽어요("행동 횟수" → "행동 횟수 최대" · 2027-01-02) */
const oldKind = (raw: string): string => (bare(raw) === bare("행동 횟수") ? EFFECT_NAME.act_max : raw);
const allMemo = new WeakMap<ListCtx, Opt[]>();
const ALL_KINDS = (c: ListCtx): Opt[] => { const had = allMemo.get(c); if (had) return had; const l = EFFECT_KEYS.map((k) => ({ id: k, n: effectName(k, c.rules) })); allMemo.set(c, l); return l; };

const FAULT_AT: Partial<Record<EffectFault, string>> = { pick: "pick", self_ail: "pick", target: "tg", foe: "tg", foe_only: "tg", foe_when: "tg", self_revive: "tg", self_cover: "tg", mix: "tg", tgn: "tgN", parts: "val", unit: "val", range: "val", minus: "val", dice: "val", dur: "dur", bat_when: "dur", pct: "pct" };
/** 읽은 칸들 → 효과 한 줄. 안 되면 어느 칸이 왜 */
export function effectFrom(f: FieldOf<"eff">, a: PasteAt, self: string): { v: unknown } | { k: string; why: string } {
  const e = a.r.k as EffectKey;
  const [ctx, when] = [f.ctx(a.d, a.c), f.when?.(a.d)];
  const p = picks(a.c);
  const val = a.r.val as { parts: PartDraft[]; pct: boolean } | undefined;
  const need = pickOf(e);
  if (need && a.r.pick === undefined && !anyPick(e)) return { k: "pick", why: W.empty };
  if (unitOf(e) !== "x" && !val) return { k: "val", why: W.empty };
  const start = freshEff(e, ctx, when, p);
  const tgs = targetsOf(ctx, e, when);
  const dur = (a.r.dur as DurKey | undefined) ?? start.dur;
  const d: EffDraft = {
    ...start, pick: need ? (typeof a.r.pick === "string" ? a.r.pick : need === "gauge" ? ALL_GAUGES : "") : "", tg: (a.r.tg as EffDraft["tg"] | undefined) ?? (tgs.includes("me") ? "me" : start.tg), tgN: a.r.tgN === undefined ? "2" : String(a.r.tgN),
    parts: val?.parts ?? start.parts, unit: val?.pct ? "p" : unitOf(e) === "p" ? "p" : "n", dur, durN: a.r.durN === undefined ? (dur === "next" ? "1" : "2") : String(a.r.durN), ...(a.r.pct === undefined ? {} : { pct: String(a.r.pct) }),
  };
  // 비율로만 되는 효과에 숫자만 적은 것은 %로 읽지만, 숫자로만 되는 효과에 %를 적은 것은 틀린 것으로 알려요
  if (val?.pct && unitOf(e) === "N") return { k: "val", why: LT.eff.fault.unit };
  const raw = effectOf(d, ctx);
  const got = validEffect(raw, { ctx, when, self, save: true }, a.c.fx);
  return got.ok ? { v: got.value } : { k: FAULT_AT[got.why[0]!] ?? "k", why: LT.eff.fault[got.why[0]!] };
}

/* ── 표 ── */

/** 부모 줄의 번호 칸(시설의 레벨 · 펫의 단계 · 시간대) — 번호나 이름으로 */
function indexCol(h: FieldOf<"rows">, c: ListCtx): PasteCol {
  const rows = (a: PasteAt): Raw[] => { const x = a.d[h.k]; const l = Array.isArray(x) ? x : []; const n = h.fix ? h.fix(a.d, a.c) : l.length; return Array.from({ length: n }, (_, i) => (h.wrap ? {} : ((l[i] ?? {}) as Raw))); };
  const opts = (a: PasteAt): Opt[] => rows(a).map((r, i) => ({ id: String(i), n: h.sub!.name(i, r, a.d, a.c) }));
  return col({
    k: "@i", l: h.sub!.l.replace(/^고칠 /, ""), need: true, opts, form: h.wrap ? c.tz : h.fix ? Array.from({ length: h.max }, (_, i) => h.sub!.name(i, {}, {}, c)) : [],
    read: (raw, a) => { const n = numOf(raw.replace(/^(레벨|lv\.?|단계)\s*/i, "").replace(/(단계|레벨|번)$/, "")); const o = opts(a); if (n !== null) return Number.isInteger(n) && n >= 1 && n <= o.length ? { v: String(n - 1) } : { why: W.idx(o.length) }; return choose(raw, o); },
    help: () => PA.help.idx, ex: () => "1",
  });
}
const short = (l: string) => l.split(" (")[0]!;
/** 같은 이름의 칸이 둘이면 뒤엣것에 탭 이름을 붙여요(칸 이름으로 알아보니까) */
function unique(cols: { c: PasteCol; tab: string }[]): PasteCol[] {
  const seen = new Set<string>();
  return cols.map(({ c, tab }) => {
    let l = c.l;
    if (seen.has(key(l))) l = `${l} (${tab})`;
    for (let n = 2; seen.has(key(l)); n++) l = `${c.l} ${n}`;
    seen.add(key(l));
    return l === c.l ? c : { ...c, l };
  });
}
const tableMemo = new WeakMap<ListCtx, Map<ListKind, PasteTable[]>>();
export function tablesOf(kind: ListKind, c: ListCtx): PasteTable[] {
  const of = tableMemo.get(c) ?? new Map<ListKind, PasteTable[]>();
  tableMemo.set(c, of);
  const had = of.get(kind);
  if (had) return had;
  const spec = KINDS[kind]!;
  const K = KIND_NAME[kind];
  const main: { c: PasteCol; tab: string }[] = [];
  const more: PasteTable[] = [];
  if (spec.name) main.push({ tab: "", c: col({ k: "n", l: PA.l.one, need: true, read: (raw) => { const n = lineText(raw, spec.name); return n === null ? { why: W.long(spec.name) } : n ? { v: n } : { why: W.empty }; }, help: () => PA.help.txt(spec.name), ex: () => spec.ph }) });
  const par = (): PasteCol[] => [
    ...(kind === "skill" ? [col({ k: "@o", l: PA.l.owner, need: true, opts: (a: PasteAt) => options("chars", a.c, {}), read: (raw: string, a: PasteAt) => byNameOf("chars", raw, a), help: () => PA.help.ref })] : []),
    col({ k: "@p", l: PA.l.parent(K), need: true, read: (raw) => ({ v: lineText(raw, PASTE.cell) ?? raw }), help: () => PA.help.par(K), ex: (a) => [...a.c.names[kind].values()][0]?.n ?? spec.ph }),
  ];
  const rows = (f: FieldOf<"rows">, host: FieldOf<"rows"> | undefined, l: string) => {
    if (f.k === "rowsT" && !c.tz.length) return;
    const own = f.cols.flatMap((x) => cell(x, c) ?? []);
    const subs = (f.sub?.fields ?? []).filter(isScalar).map((x) => { const s = scalar(x, c); return { ...s, on: (a: PasteAt) => (!f.sub!.show || f.sub!.show(a.d, a.c)) && s.on!(a) }; });
    const id = `r:${host ? `${host.k}/` : ""}${f.k}`;
    if (own.length + subs.length) more.push({ id, l, to: { t: "rows", f, ...(host ? { host } : {}) }, cols: unique([...par(), ...(host ? [indexCol(host, c)] : []), ...(f.fix ? [indexCol(f, c)] : []), ...own, ...subs].map((x) => ({ c: x, tab: "" }))) });
    for (const x of f.sub?.fields ?? []) {
      if (x.t === "rows") rows(x, f, f.wrap ? l : PA.tables.sub(short(l), short(labelOf(x, c, {}))));
      if (x.t === "eff") effs(x, f, PA.tables.sub(short(l), short(labelOf(x, c, {}))));
    }
  };
  const effs = (f: FieldOf<"eff">, host: FieldOf<"rows"> | undefined, l: string) => void more.push({ id: `e:${host ? `${host.k}/` : ""}${f.k}`, l, to: { t: "eff", f, ...(host ? { host } : {}) }, cols: unique([...par(), ...(host ? [indexCol(host, c)] : []), ...effCols(f, c)].map((x) => ({ c: x, tab: "" }))) });
  for (const t of spec.tabs)
    for (const f of t.fields) {
      if (isScalar(f)) {
        // 제작 등급을 끈 세계의 등급 칸처럼 이 세계에 없는 칸은 표에서 빼요
        if (/^g[0-4]$/.test(f.k) && kind === "recipe" && Number(f.k[1]) >= c.grades.length) continue;
        if (!main.some((x) => x.c.k === f.k)) main.push({ tab: t.l, c: scalar(f, c) });
        continue;
      }
      // 이름이 없는 목록(도달 문구)은 부모를 가리킬 길이 없어서 기본 표만
      if (!spec.name || f.t === "note" || f.t === "pic" || f.t === "conds") continue;
      const l = PA.tables.of(K, short(labelOf(f, c, {})));
      if (f.t === "ids") more.push({ id: `i:${f.k}`, l, to: { t: "ids", f }, cols: [...par(), col({ k: "v", l: PA.l.one, need: true, opts: (a) => options(f.src, a.c, a.d).filter((o) => !o.hidden), read: (raw, a) => byNameOf(f.src, raw, a), help: () => PA.help.ref, ex: (a) => options(f.src, a.c, a.d)[0]?.n ?? "" })] });
      if (f.t === "rows") rows(f, undefined, f.k === "rowsT" ? PA.tables.sub(l, PA.tables.tz) : l);
      if (f.t === "eff") effs(f, undefined, l);
    }
  const out = [{ id: "main", l: PA.tables.main(K), to: { t: "main" as const }, cols: unique(main) }, ...more];
  of.set(kind, out);
  return out;
}

/* ── 붙여넣은 글 → 칸 ── */

/** 탭으로 나눈 글(엑셀 · 시트의 복사) — 따옴표로 싼 칸은 줄바꿈 · 탭 · 따옴표를 담아요 */
export function splitTsv(text: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [];
  let i = 0;
  const s = text.replace(/\r\n?/g, "\n");
  while (i <= s.length) {
    let v = "";
    // 닫는 따옴표 뒤가 칸의 끝일 때만 "싼 칸"으로 봐요(그냥 따옴표로 시작하는 글은 그대로)
    const q = s[i] === '"' ? /^"((?:[^"]|"")*)"(?=\t|\n|$)/.exec(s.slice(i)) : null;
    if (q) {
      v = q[1]!.replace(/""/g, '"');
      i += q[0].length;
    } else {
      let j = i;
      while (j < s.length && s[j] !== "\t" && s[j] !== "\n") j++;
      v = s.slice(i, j);
      i = j;
    }
    row.push(v.trim());
    if (i >= s.length || s[i] === "\n") {
      if (row.some((x) => x)) out.push(row);
      row = [];
    }
    i++;
  }
  return out;
}
export type Pasted = { /** 표의 칸 차례로 맞춘 줄들 */ rows: string[][]; head: boolean; lost: string[]; extra: boolean; noTab: boolean; more: boolean };
/** 첫 줄이 칸 이름이면 이름대로 맞추고(차례가 달라도 돼요), 아니면 표의 차례 그대로 */
export function readPasted(text: string, t: PasteTable, max: number): Pasted {
  const all = splitTsv(text);
  const none: Pasted = { rows: [], head: false, lost: [], extra: false, noTab: false, more: false };
  if (!all.length) return none;
  if (t.cols.length > 1 && !text.includes("\t")) return { ...none, noTab: true };
  const first = all[0]!.map(key);
  const at = first.map((h) => t.cols.findIndex((x) => key(x.l) === h || (bare(x.l) === h && t.cols.filter((y) => bare(y.l) === h).length === 1)));
  const hits = at.filter((i) => i >= 0).length;
  const head = hits > 0 && hits * 2 > first.filter(Boolean).length;
  const body = head ? all.slice(1) : all;
  const rows = body.slice(0, max).map((r) => {
    const out = t.cols.map(() => "");
    if (head) at.forEach((i, j) => { if (i >= 0) out[i] = r[j] ?? ""; });
    else t.cols.forEach((_, i) => (out[i] = r[i] ?? ""));
    return out;
  });
  return { rows, head, lost: head ? all[0]!.filter((h, j) => h && at[j]! < 0) : [], extra: !head && body.some((r) => r.slice(t.cols.length).some((x) => x)), noTab: false, more: body.length > max };
}

/* ── 줄 하나 읽기 ── */

export type RowRead = { r: Raw; /** 적은 칸(빈 칸은 빼고) */ set: Set<string>; bad: { k: string; why: string }[]; note: { k: string; why: string }[] };
/** 칸들을 앞에서부터 읽어요 — d = 그 항목의 내용(기본 표면 새 항목의 처음 값) */
export function readRow(cols: readonly PasteCol[], cells: readonly string[], c: ListCtx, d: Raw, r0: Raw = {}): RowRead {
  const out: RowRead = { r: { ...r0 }, set: new Set(), bad: [], note: [] };
  cols.forEach((x, i) => {
    if (x.k in r0) return;
    const raw = (cells[i] ?? "").trim();
    const a = { c, d, r: out.r };
    if (!raw) {
      if (x.need) out.bad.push({ k: x.k, why: W.empty });
      return;
    }
    if (x.on && !x.on(a)) return void out.note.push({ k: x.k, why: W.unused });
    const got = x.read(raw, a);
    if ("why" in got) return void out.bad.push({ k: x.k, why: got.why });
    out.set.add(x.k);
    out.r = { ...out.r, [x.k]: got.v };
  });
  return out;
}
/** 여러 줄짜리 칸의 줄 하나 — 비운 칸은 처음 값 */
export function rowFrom(f: RowsOf, got: RowRead, d: Raw, c: ListCtx, had: readonly Raw[]): Raw {
  let row = rowFirst(f, d, c, had.map((x) => String(x.id ?? "")));
  for (const x of f.cols) if (got.set.has(x.k)) row = x.t === "dd" && x.pair ? { ...row, ...pairTo(String(got.r[x.k])) } : { ...row, [x.k]: got.r[x.k] };
  for (const x of f.sub?.fields ?? []) if (isScalar(x) && got.set.has(x.k)) row = { ...row, [x.k]: got.r[x.k] };
  return row;
}
