/**
 * 목록마다의 칸(시안 11-3 `KD` 그대로 + D11-W9-2 3-2의 "코드가 더 가진 칸"). ★ 열쇠 이름은 그 목록의 읽기 함수(items · skills · ailments · minds · pets)의 것이에요.
 * 이 파일 = 일곱(아이템 · 스킬 · 협동 스킬 · 상태이상 · 도달 문구 · 광기 · 생존 게이지 — W9-②-가), ./kindsMore.ts = 나머지 열셋(W9-②-나). 핸드아웃은 W10-①이 한 줄 더해요.
 */
import { AIL, BATTLE, BOND, CHAR_LIMITS, GAUGE, ITEM_LIMITS as I, LIST_MAX, MAD, PET, REACH, SKILL } from "../limits";
import type { ListKind } from "../keys";
import { LT } from "../textList";
import { KINDS_MORE } from "./kindsMore";
import { FRAME } from "./pics";
import type { Field, KindSpec, ListCtx, Raw } from "./spec";

const F = LT.f;
const O = LT.o;
const m = (d: Raw, c: ListCtx) => c.method(d.cat);
const isM = (...list: string[]) => (d: Raw, c: ListCtx) => list.includes(m(d, c));
const is = (k: string, ...v: string[]) => (d: Raw) => v.includes(String(d[k]));

/** 스킬 · 협동 스킬이 같이 쓰는 칸 — 늘 붙어 있는 스킬이면 횟수와 비용이 없어요 */
const stays = (d: Raw) => Array.isArray(d.eff) && d.eff.length > 0 && d.eff.every((e) => (e as Raw | null)?.dur === "always");
const pays = (...v: string[]) => (d: Raw) => !stays(d) && v.includes(String(d.cost));
const USE: readonly Field[] = [
  { t: "eff", k: "eff", l: F.eff, ctx: () => "skill", max: SKILL.eff, need: true },
  { t: "note", text: LT.note.always, show: stays },
  { t: "seg", k: "use", l: F.use, opts: O.use, d: "any", show: (d) => !stays(d) },
  { t: "seg", k: "cnt", l: F.cnt, opts: O.cnt, d: "bat", show: (d) => !stays(d) },
  { t: "num", k: "cntN", l: F.cntN, ...SKILL.cntN, d: 1, u: LT.u.time, show: (d) => !stays(d) && d.cnt === "day" },
  { t: "seg", k: "cost", l: F.cost, opts: O.cost, d: "none", show: (d) => !stays(d) },
  { t: "dd", k: "costB", l: F.costB, src: "bars", show: pays("bar") },
  { t: "dd", k: "costI", l: F.costI, src: "items", need: true, show: pays("item") },
  { t: "dd", k: "costA", l: F.costA, src: "acts", show: pays("act") },
  { t: "num", k: "costN", l: F.costN, ...SKILL.costN, d: 5, show: pays("bar", "item", "act") },
  { t: "num", k: "stack", l: F.stackMax, ...SKILL.stack, d: SKILL.stack0, u: LT.u.fold, hint: LT.note.stackMax, show: (d) => !stays(d) },
];

export const KINDS: Partial<Record<ListKind, KindSpec>> = {
  ...KINDS_MORE,
  skill: {
    name: CHAR_LIMITS.skill.n, ph: LT.ph.skill, on: (b) => b.rules.skill && b.sys.bond,
    tabs: [{ id: "base", l: LT.tab.base, fields: [{ t: "dd", k: "owner", l: F.owner, src: "chars", need: true }, ...USE, { t: "note", text: LT.note.skillPic }] }],
  },
  coop_skill: {
    name: SKILL.coop, ph: LT.ph.coop, on: (b) => b.sys.bond,
    tabs: [
      { id: "base", l: LT.tab.base, fields: [
        { t: "area", k: "d", l: F.d, max: SKILL.d, ph: LT.ph.coopD },
        { t: "seg", k: "ppl", l: F.ppl, opts: O.ppl, d: "2" },
        { t: "num", k: "bond", l: F.bond, ...BOND.at, d: 0, u: LT.u.over },
      ] },
      { id: "eff", l: LT.tab.eff, fields: USE },
    ],
  },
  ailment: {
    name: AIL.name, ph: LT.ph.ail, on: (b) => b.sys.ailment,
    tabs: [
      { id: "base", l: LT.tab.base, fields: [
        { t: "txt", k: "mark", l: F.mark, max: AIL.mark, need: true, ph: LT.ph.mark },
        { t: "area", k: "d", l: F.d, max: AIL.d },
        { t: "seg", k: "dur", l: F.dur, opts: O.ailDur, d: "turn" },
        { t: "num", k: "durN", l: F.durN, ...AIL.durN, d: AIL.durN0, show: is("dur", "turn", "hour") },
        { t: "note", text: LT.note.turn, show: is("dur", "turn") },
        { t: "num", k: "auto", l: F.auto, ...AIL.auto, d: 0, u: "%" },
        { t: "seg", k: "stack", l: F.again, opts: O.again, d: "time" },
        { t: "num", k: "stackN", l: F.stackMax, ...AIL.stackN, d: AIL.stackN0, u: LT.u.fold, show: is("stack", "up") },
      ] },
      { id: "eff", l: LT.tab.eff, fields: [
        { t: "seg", k: "tick", l: F.tick, opts: O.tick, d: "turn" },
        { t: "num", k: "tickN", l: F.tickN, ...AIL.tickN, d: AIL.tickN0, u: LT.u.min, show: is("tick", "min") },
        { t: "eff", k: "eff", l: F.eff, ctx: () => "ail", max: AIL.eff },
        { t: "note", text: LT.note.ail },
      ] },
      { id: "cure", l: LT.tab.cure, fields: [
        { t: "rows", k: "cureI", l: F.cureI, max: AIL.cure, uniq: ["i"], add: LT.add.item, cols: [{ k: "i", l: F.itemOrCat, t: "dd", src: "items+" }] },
        { t: "txt", k: "cureA", l: F.cureA, max: AIL.act, ph: LT.ph.cureA, hint: LT.note.cureA },
      ] },
    ],
  },
  threshold: {
    name: 0, ph: "", on: () => true,
    tabs: [{ id: "base", l: LT.tab.text, fields: [
      { t: "note", text: LT.note.reach },
      { t: "dd", k: "bar", l: F.bar, src: "bars", need: true },
      { t: "num", k: "at", l: F.at, ...REACH.at, d: 30 },
      { t: "seg", k: "dir", l: F.dir, opts: O.dir, d: "down" },
      { t: "area", k: "t", l: F.t, max: REACH.t, need: true, ph: LT.ph.reach },
      { t: "eff", k: "eff", l: F.effOpt, ctx: () => "reach", max: REACH.eff },
      { t: "note", text: LT.note.reachOnce },
    ] }],
  },
  madness: {
    name: MAD.name, ph: LT.ph.mad, on: (b) => b.sys.madness && b.rules.bars.men.on,
    tabs: [{ id: "base", l: LT.tab.sym, fields: [
      { t: "area", k: "t", l: F.symT, max: MAD.t, need: true, ph: LT.ph.madT },
      { t: "seg", k: "dur", l: F.dur, opts: O.ailDur, d: "turn" },
      { t: "num", k: "durN", l: F.durN, ...MAD.durN, d: MAD.durN0, show: is("dur", "turn", "hour") },
      { t: "note", text: LT.note.turn, show: is("dur", "turn") },
      { t: "eff", k: "eff", l: F.effOpt, ctx: () => "mad", max: MAD.eff },
      { t: "note", text: LT.note.mad },
    ] }],
  },
  gauge: {
    name: GAUGE.name, ph: LT.ph.gauge, on: (b) => b.sys.gauge,
    tabs: [{ id: "base", l: LT.tab.gauge, fields: [
      { t: "num", k: "start", l: F.start, ...GAUGE.v, d: GAUGE.v.max },
      { t: "seg", k: "when", l: F.less, opts: O.less, d: "turn" },
      { t: "note", text: LT.note.turn, show: is("when", "turn") },
      { t: "num", k: "hours", l: F.hours, ...GAUGE.hours, d: 6, u: LT.u.hour, show: is("when", "hour") },
      { t: "num", k: "amt", l: F.lessN, ...GAUGE.amt, d: 5 },
      { t: "eff", k: "zeroE", l: F.zeroE, ctx: () => "gauge", max: PET.eff },
      { t: "rows", k: "fill", l: F.fill, max: GAUGE.fill, uniq: ["i"], add: LT.add.item, cols: [{ k: "i", l: F.itemOrCat, t: "dd", src: "items+" }, { k: "v", l: F.plus, t: "num", ...GAUGE.fillV, d: 30 }] },
      { t: "note", text: LT.note.gauge },
    ] }],
  },
  item: {
    name: I.name, ph: LT.ph.item, on: () => true,
    tabs: [
      { id: "base", l: LT.tab.base, fields: [
        { t: "dd", k: "cat", l: F.cat, src: "cats", need: true },
        { t: "note", text: (d, c) => LT.method[m(d, c)][1] },
        { t: "dd", k: "rar", l: F.rar, src: "rars", need: true },
        { t: "pic", k: "pic", l: F.pic, frame: FRAME.item },
        { t: "area", k: "d", l: F.itemD, max: I.desc, ph: LT.ph.itemD },
        { t: "txt", k: "say", l: F.say, max: I.say, ph: LT.ph.say, show: isM("use", "equip", "learn") },
      ] },
      { id: "eff", l: LT.tab.eff, fields: [
        { t: "eff", k: "eff", l: F.eff, ctx: (d, c) => (m(d, c) === "equip" ? "equip" : "item"), when: (d) => (d.when === "bat" || d.when === "out" ? d.when : "any"), max: I.effects, byG: "effG", show: isM("use", "equip", "learn") },
        { t: "amt", k: "gun.hit", l: F.hit, hint: LT.note.hit, show: isM("gun") },
        { t: "ids", k: "gun.am", l: F.am, src: "ammo", max: BATTLE.am, none: LT.none.am, show: isM("gun") },
        { t: "amt", k: "ammo.dmg", l: F.dmg, hint: LT.note.dmg, show: isM("ammo") },
        { t: "note", text: LT.note.noEff, show: isM("mat", "key") },
      ] },
      { id: "use", l: LT.tab.use, fields: [
        { t: "seg", k: "when", l: F.when, opts: O.use, d: "any", show: isM("use", "equip") },
        { t: "note", text: LT.note.banned, show: isM("use", "equip") },
        { t: "dd", k: "slot", l: F.slot, src: "slots", need: true, show: isM("equip") },
        { t: "num", k: "left", l: F.left, ...I.left, d: I.left0, show: isM("equip") },
        { t: "seg", k: "unit", l: F.unit, opts: O.unit, d: "turn", show: isM("equip") },
        { t: "note", text: LT.note.turn, show: (d, c) => m(d, c) === "equip" && d.unit !== "hour" },
        { t: "note", text: LT.note.worn, show: isM("equip") },
        { t: "num", k: "stack", l: F.stack, ...I.stack, d: I.stack0, u: LT.u.ea },
      ] },
      { id: "trade", l: LT.tab.trade, fields: [
        { t: "tgl", k: "noSell", l: F.noSell, sub: LT.note.noSell, d: false, off: (d, c) => (m(d, c) === "key" ? LT.note.keySell : "") },
        { t: "num", k: "buy", l: F.buy, ...I.price, d: null, opt: true, u: "coin", show: (d, c) => m(d, c) !== "key" && d.noSell !== true },
        { t: "num", k: "sell", l: F.sell, ...I.price, d: null, opt: true, u: "coin", show: (d, c) => m(d, c) !== "key" && d.noSell !== true },
        { t: "note", text: LT.note.price, show: (d, c) => m(d, c) !== "key" && d.noSell !== true },
        { t: "tgl", k: "give", l: F.give, d: true, off: (d, c) => (m(d, c) === "key" ? LT.note.keyGive : "") },
      ] },
    ],
  },
};
/** 화면에 나오는 차례(시안) · 묶음 */
export const KIND_ORDER: readonly { g: string; kinds: readonly ListKind[] }[] = [
  { g: LT.group.char, kinds: ["skill", "coop_skill", "ailment", "threshold", "madness", "gauge", "pet"] },
  { g: LT.group.thing, kinds: ["item", "recipe", "explore", "gacha"] },
  { g: LT.group.fight, kinds: ["enemy", "tracker"] },
  { g: LT.group.people, kinds: ["mpc", "quest", "training", "bond_stage"] },
  { g: LT.group.base, kinds: ["farm", "facility"] },
  { g: LT.group.rec, kinds: ["ending", "handout"] },
];
export const LIST_NOW: readonly ListKind[] = KIND_ORDER.flatMap((g) => g.kinds);
export const isListNow = (k: unknown): k is ListKind => (LIST_NOW as readonly unknown[]).includes(k);
export const maxOf = (k: ListKind): number => (["item", "recipe", "explore"].includes(k) ? LIST_MAX.big : LIST_MAX.small);
