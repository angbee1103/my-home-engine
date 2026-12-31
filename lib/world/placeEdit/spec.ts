/**
 * 장소의 칸(시안 11-5 `KD.pl` 탭 일곱 · 지역은 D6c 3장 — W9-③). 칸의 종류 · 검사는 목록 관리의 것을 그대로 써요(lists/spec.ts · lists/check.ts).
 * ★ 열쇠 이름은 엔진의 장소(engine/places.ts `placeData`)의 것이에요.
 */
import { CHAR_CONDS } from "../engine/cond";
import { PIN_KIND_0, PIN_SHAPES, PLACE_KINDS, type PlaceKind } from "../engine/places";
import { PLACE } from "../limits";
import type { Field, Raw, Tab } from "../lists/spec";
import { LT } from "../textList";
import { PLACE_KIND_NAME, PLT } from "../textPlace";
import { PE } from "../textPlaceEdit";

const { f: F, o: O, note: N, tab: T } = PE;
const conds = (d: Raw) => (Array.isArray(d.conds) ? (d.conds as Raw[]) : []);
const has = (d: Raw) => conds(d).length > 0;
const pinM = (d: Raw) => (d.pin as Raw | undefined)?.m;
const pinned = (d: Raw) => pinM(d) !== "none";
const flag = (d: Raw) => d.unlock === "flag";
/** 효과 창 한 벌의 끝(엔진의 읽기와 같음) */
const EFF_MAX = 8;
/** 종류 기본 핀 색 — 장소마다의 색을 처음 고를 때 여기서 시작해요 */
const kindColor = (d: Raw) => PIN_KIND_0[(PLACE_KINDS as readonly unknown[]).includes(d.kind) ? (d.kind as PlaceKind) : "normal"].c;

const OPEN: readonly Field[] = [
  { t: "seg", k: "unlock", l: F.unlock, opts: O.unlock, d: "open" },
  { t: "dd", k: "unlock_flag", l: F.unlockFlag, src: "flags", need: true, show: flag, hint: N.unlock },
  { t: "conds", k: "conds", l: F.conds, max: PLACE.conds, char: true },
];
const WHO: readonly Field[] = [
  { t: "seg", k: "who", l: F.who, opts: O.who, d: "any", show: (d) => conds(d).some((c) => c.what === "flag" || (CHAR_CONDS as readonly unknown[]).includes(c.what)), hint: N.who },
  { t: "area", k: "lock", l: F.lock, max: PLACE.lock, need: true, ph: PE.phLock, show: has },
];
const LINKS: Field = {
  t: "rows", k: "links", l: F.links, max: PLACE.links, add: PE.addLink, uniq: ["p"],
  cols: [{ t: "dd", k: "p", l: F.linkP, src: "layer" }, { t: "opt", k: "d", l: F.linkD, opts: O.dir, d: "both" }],
};
const PIN: Tab = {
  id: "pin", l: T.pin,
  fields: [
    { t: "seg", k: "pin.m", l: F.pinM, opts: O.pinM, d: "always" },
    { t: "note", text: N.pinNone, show: (d) => !pinned(d) },
    { t: "conds", k: "pin.conds", l: F.pinConds, max: PLACE.conds, char: true, show: (d) => pinM(d) === "cond", keep: true, hint: N.pinCond },
    { t: "num", k: "pin.x", l: F.x, ...PLACE.pin.x, d: 50, u: PE.pct, show: pinned, keep: true },
    { t: "num", k: "pin.y", l: F.y, ...PLACE.pin.y, d: 50, u: PE.pct, show: pinned, keep: true },
    { t: "col", k: "pin.c", l: F.pinC, none: PE.kindPin, base: kindColor, show: pinned, keep: true },
    { t: "seg", k: "pin.s", l: F.pinS, opts: [["", PE.kindPin], ...PIN_SHAPES.map((s) => [s, PLT.shapeName[s]] as const)], d: "", show: pinned, keep: true },
    { t: "num", k: "pin.z", l: F.pinZ, ...PLACE.pin.z, d: 100, u: PE.pct, show: pinned, keep: true },
    { t: "note", text: N.pin, show: pinned },
  ],
};
/** 이동 탭 맨 위 — 지금 세계에서 연결이 언제 쓰이는지. 세계 설정을 봐야 해서 화면이 따로 그려요 */
export const MOVE_TAB = "move";

const PLACE_TABS: readonly Tab[] = [
  { id: "base", l: T.base, fields: [
    { t: "dd", k: "area", l: F.area, src: "areas", none: PE.outer, show: (d, c) => !!c.pl?.rows.some((p) => p.isArea) || !!d.area, keep: true, hint: N.area },
    { t: "seg", k: "kind", l: F.kind, opts: PLACE_KINDS.map((k) => [k, PLACE_KIND_NAME[k]] as const), d: "normal" },
    { t: "note", text: (d) => N.kind((PLACE_KINDS as readonly unknown[]).includes(d.kind) ? (d.kind as PlaceKind) : "normal") },
    { t: "back", k: "bg", l: F.bg, hint: N.bg },
    { t: "backs", k: "bg_tz", l: F.bgTz, show: (_d, c) => c.tz.length > 0, keep: true, hint: N.bgTz },
  ] },
  { id: "in", l: T.in, fields: [
    { t: "area", k: "text", l: F.text, max: PLACE.text, need: true, ph: PE.phText, hint: N.text },
    { t: "pic", k: "pic", l: F.pic },
    { t: "seg", k: "when", l: F.when, opts: O.when, d: "first" },
  ] },
  { id: "open", l: T.open, fields: [
    ...OPEN, { t: "note", text: N.conds }, ...WHO,
    { t: "tgl", k: "kick", l: F.kick, d: false, sub: N.kick },
    { t: "dd", k: "kick_to", l: F.kickTo, src: "kicks", none: PE.kickAuto, show: (d) => d.kick === true, hint: N.kickTo },
  ] },
  { id: MOVE_TAB, l: T.move, fields: [
    LINKS,
    { t: "tgl", k: "can_exit", l: F.exit, d: false, show: (d) => !!d.area, sub: PE.exitSub },
    { t: "tgl", k: "cost.on", l: F.cost, d: false, sub: N.cost },
    { t: "rows", k: "cost.rows", l: F.costRows, max: PLACE.cost.rows, min: 1, add: PE.addCost, show: (d) => (d.cost as Raw | undefined)?.on === true, keep: true, uniq: ["k", "x"], cols: [
      { t: "opt", k: "k", l: F.costK, opts: O.cost, d: "coin", resets: ["x"] },
      { t: "dd", k: "x", l: F.costX, src: (r) => (r.k === "act" ? "acts" : r.k === "gauge" ? "gauges" : "items"), show: (r) => r.k !== "coin" },
      { t: "num", k: "n", l: F.costN, min: PLACE.cost.min, max: PLACE.cost.max, d: 1 },
    ] },
  ] },
  { id: "eff", l: T.eff, fields: [
    { t: "tgl", k: "eff.on", l: F.eff, d: false, sub: N.eff },
    { t: "eff", k: "eff.list", l: F.effList, ctx: () => "place", max: EFF_MAX, need: true, show: (d) => (d.eff as Raw | undefined)?.on === true, keep: true },
  ] },
  PIN,
];
const AREA_TABS: readonly Tab[] = [
  { id: "base", l: T.base, fields: [
    { t: "seg", k: "kind", l: F.kind, opts: PLACE_KINDS.map((k) => [k, PLACE_KIND_NAME[k]] as const), d: "normal", hint: N.areaKind },
    { t: "dd", k: "area_start", l: F.areaStart, src: "inner", none: N.areaFirst, show: (_d, c) => !!c.pl?.rows.some((p) => p.area === c.pl!.id), keep: true, hint: N.areaStart },
    { t: "note", text: N.areaIn },
    { t: "back", k: "area_map", l: F.areaMap, plain: true, hint: N.areaMap },
    { t: "tgl", k: "near_only", l: F.nearOnly, d: false, sub: N.nearOnly },
  ] },
  { id: "open", l: T.open, fields: [...OPEN, { t: "note", text: N.areaConds }, ...WHO] },
  { id: MOVE_TAB, l: T.move, fields: [LINKS] },
  PIN,
];
export const placeTabs = (isArea: boolean): readonly Tab[] => (isArea ? AREA_TABS : PLACE_TABS);
export const placeFields = (isArea: boolean): { tab: string; f: Field }[] => placeTabs(isArea).flatMap((t) => t.fields.map((f) => ({ tab: t.id, f })));
