/**
 * 블록 27종 · 진입 설정의 칸(W9-④ · 시안 10-1 `BT` · D6b 5-3) — 칸의 종류 · 검사는 목록 관리의 것을 그대로 쓰고(lists/spec.ts), 갈래와 엮인 줄처럼 여기에만 있는 것은 Own이에요.
 * ★ 열쇠(k)는 엔진의 것 그대로예요(engine/blocks.ts). 끈 시스템의 블록도 칸은 같아요 — 고르기 창이 흐리게, 검사가 〈확인할 것〉으로 알려요.
 */
import { GAIN_KINDS, type BlockKind } from "../engine/blocks";
import { ENTRY_LIMITS as L, FLOW as FL, HAPPEN as H } from "../limits";
import { ROLL_KINDS, ROLL_SYS, type RollKind, type SysKey } from "../keys";
import { first } from "../lists/check";
import type { Field, ListCtx, Raw } from "../lists/spec";
import { dieText } from "../rollRules";
import { BE, SCOPE_NAME } from "../textBlocks";
import { ROLL_KIND_NAME } from "../textRun";
import { fork, type EBlock } from "./form";

/** 여기에만 있는 칸 — rich 굵게 · 색 글 · shown 그림이나 영상 · opts 선택지 · votes 후보 · probs 확률(셋은 줄마다 갈래) · ans 정답 · foes 적과 수 · cnt 숫자나 주사위 · die 주사위 · yt 유튜브 주소 · clock 시각 · cond 조건 한 줄 · crit 대성공 갈래 · tdef 시간이 끝나면 고를 선택지 · face 표정 */
export type Own = { t: "rich" | "shown" | "opts" | "votes" | "probs" | "ans" | "foes" | "cnt" | "die" | "yt" | "clock" | "cond" | "crit" | "tdef" | "face"; k: string; l: string; lc?: (c: ListCtx, d: Raw) => string; show?: (d: Raw, c: ListCtx) => boolean; hint?: string };
export type BField = Field | Own;
const OWN: readonly string[] = ["rich", "shown", "opts", "votes", "probs", "ans", "foes", "cnt", "die", "yt", "clock", "cond", "crit", "tdef", "face"];
export const isOwn = (f: BField): f is Own => OWN.includes(f.t);
export type Cat = "story" | "judge" | "do" | "flow";
/** br = 갈림길 · sys = 기대는 시스템(끈 세계에서는 그 블록이 아무 일도 안 해요) */
export type BlockSpec = { cat: Cat; br?: true; sys?: SysKey; fields: readonly BField[] };

const B = BE.b;
const O = BE.o;
type Show = (d: Raw, c: ListCtx) => boolean;
const seg = (k: string, l: string, opts: readonly (readonly [string, string])[], x: { hint?: string; show?: Show } = {}): Field => ({ t: "seg", k, l, opts, d: opts[0]![0], ...x });
const is = (k: string, ...v: unknown[]): Show => (d) => v.includes(d[k]);
const both = (a: Show, b: Show): Show => (d, c) => a(d, c) && b(d, c);
/** "조건에 맞는 사람"일 때의 두 칸 — 어떤 사람 · 무엇을 */
const twFields = (when: Show): Field[] => [
  seg("tw", B.tw, O.tw, { show: when }),
  { t: "dd", k: "twn", l: B.twn.flag, src: "flags", need: true, show: both(when, is("tw", "flag")) },
  { t: "dd", k: "twn", l: B.twn.item, src: "items", need: true, show: both(when, is("tw", "item")) },
  { t: "dd", k: "twn", l: B.twn.trait, src: "traits", need: true, show: both(when, is("tw", "trait")) },
];
const target = (k: "to" | "who", l: string, hint: string = B.targetH): Field[] => [seg(k, l, O.who5, { hint }), ...twFields(is(k, "cond"))];
const speak: BField[] = [
  seg("who", B.speak, O.speak),
  { t: "dd", k: "mpc", l: B.mpc, src: "mpcs", need: true, show: is("who", "mpc") },
  { t: "face", k: "face", l: B.face, show: (d, c) => d.who === "mpc" && (c.be?.mpcs[String(d.mpc)]?.faces.length ?? 0) > 0 },
  { t: "txt", k: "wname", l: B.wname, max: L.wname, need: true, ph: B.wnamePh, show: is("who", "name") },
];
const sees = (when: Show = () => true): Field[] => [seg("to", B.sees, O.sees, { hint: B.seesH, show: when }), ...twFields(both(when, is("to", "cond")))];
export const isChase = (d: Raw, c: ListCtx): boolean => (Array.isArray(d.foes) ? (d.foes as Raw[]) : []).some((f) => c.names.tracker.has(String(f.n)));
/** 판정이 무엇으로 성공을 가르나 — 화면의 안내 한 줄 */
function ruleSay(d: Raw, c: ListCtx): string {
  const s = [...c.rules.stats, ...c.rules.traits].find((x) => x.id === d.stat)?.n ?? "";
  const die = typeof d.dice === "string" && d.dice.trim() ? d.dice.trim() : d.dice && typeof d.dice === "object" ? dieText(d.dice as { n: number; m: number }) : B.dieWorld(ROLL_KIND_NAME[d.kind as RollKind] ?? "");
  return B.rule1(`${[s, die, B.bonus].filter(Boolean).join(" + ")} ≥ ${String(d.dc)}`);
}

export const BLOCKS: Record<BlockKind, BlockSpec> = {
  text: { cat: "story", fields: [{ t: "rich", k: "body", l: B.body }, ...speak, seg("dest", B.dest, O.dest, { hint: B.destH }), ...sees(is("dest", "room")), { t: "shown", k: "pic", l: B.shown }] },
  choice: {
    cat: "story", br: true,
    fields: [
      { t: "txt", k: "q", l: B.q, max: L.q, need: true, ph: B.qPh }, { t: "opts", k: "opts", l: B.opts },
      seg("who", B.chWho, O.chWho), { t: "note", text: B.chTie, show: is("who", "major") },
      seg("hideMode", B.hideMode, O.hide), { t: "txt", k: "lockMsg", l: B.lockMsg, max: L.lock, ph: B.lockPh, show: is("hideMode", "lock") },
      { t: "num", k: "lim", l: B.lim, min: L.lim.min, max: L.lim.max, d: 0, hint: B.limH }, seg("limU", B.limU, O.unit, { show: (d) => Number(d.lim) > 0 }), { t: "tdef", k: "tdef", l: B.tdef, show: (d) => Number(d.lim) > 0 },
    ],
  },
  rand: {
    cat: "story",
    fields: [...speak, ...sees(), { t: "rows", k: "list", l: B.lines, max: L.lines.max, add: B.lineAdd, hint: B.lineH, cols: [{ t: "txt", k: "t", l: B.line, max: L.line, need: true }, { t: "num", k: "w", l: B.w, min: L.weight.min, max: L.weight.max, d: 1 }] }],
  },
  roll: {
    cat: "judge", br: true,
    fields: [
      { t: "seg", k: "kind", l: B.kind, opts: ROLL_KINDS.map((k) => [k, ROLL_KIND_NAME[k]] as const), d: "search", hint: B.kindH }, { t: "dd", k: "stat", l: B.stat, src: "statsT", none: B.statNone, hint: B.statH },
      { t: "num", k: "dc", l: B.dc, min: L.dc.min, max: L.dc.max, d: 8, u: "" }, { t: "die", k: "dice", l: B.die }, { t: "note", text: ruleSay },
      seg("who", B.who, O.rollWho, { hint: B.whoH }), { t: "num", k: "coop", l: B.coop, min: L.coop.min, max: L.coop.max, d: 2, u: B.people, show: is("who", "coop") }, seg("rule", B.rule, O.rule, { hint: B.ruleH, show: is("who", "each") }),
      { t: "tgl", k: "hide", l: B.hide, d: false, sub: B.hideH }, { t: "txt", k: "hmsg", l: B.hmsg, max: L.hmsg, ph: B.hmsgPh, show: is("hide", true) },
      { t: "crit", k: "crit", l: B.crit },
    ],
  },
  prob: { cat: "judge", br: true, fields: [{ t: "probs", k: "rows", l: B.probs }] },
  cond: { cat: "judge", br: true, fields: [{ t: "cond", k: "what", l: B.cond }] },
  vote: {
    cat: "judge", br: true, sys: "vote",
    fields: [
      { t: "txt", k: "q", l: B.q, max: FL.vote.q, need: true, ph: B.qPh }, seg("cand", B.vote, O.cand), { t: "votes", k: "opts", l: B.votes, show: is("cand", "list") },
      seg("tie", B.tie, O.tie, { hint: B.tieH, show: is("cand", "list") }), { t: "note", text: B.charsSay, show: is("cand", "chars") },
      { t: "tgl", k: "open", l: B.openV, d: true, sub: B.openVs }, { t: "tgl", k: "abst", l: B.abst, d: false },
      seg("closeBy", B.closeBy, O.closeBy), { t: "num", k: "close", l: B.close, min: FL.vote.close.min, max: FL.vote.close.max, d: 30, u: B.min, show: is("closeBy", "time", "first") },
    ],
  },
  puzzle: {
    cat: "judge", br: true, sys: "puzzle",
    fields: [
      { t: "txt", k: "q", l: B.pq, max: L.q, need: true, ph: B.pqPh }, { t: "ans", k: "ans", l: B.ans, hint: B.ansH }, { t: "num", k: "tries", l: B.tries, min: FL.puzzle.tries.min, max: FL.puzzle.tries.max, d: 3, u: B.time1, hint: B.triesH },
      { t: "txt", k: "hint", l: B.hint, max: FL.puzzle.hint, ph: B.hintPh }, seg("hintWhen", B.hintWhen, O.hintWhen, { show: (d) => !!String(d.hint ?? "").trim() }),
      { t: "num", k: "hintN", l: B.hintN, min: FL.puzzle.hintN.min, max: FL.puzzle.hintN.max, d: 1, u: B.time1, show: (d) => !!String(d.hint ?? "").trim() && d.hintWhen === "after" },
    ],
  },
  battle: {
    cat: "do", br: true, sys: "battle",
    fields: [
      { t: "foes", k: "foes", l: B.foes, hint: B.foeH }, { t: "note", text: B.chase, show: isChase },
      { t: "dd", k: "fstat", l: B.fstat, src: "flee", none: B.fstatW, show: (d, c) => !isChase(d, c) }, { t: "num", k: "fdc", l: B.fdc, min: L.dc.min, max: L.dc.max, d: 7, u: "", show: (d, c) => !isChase(d, c) },
      { t: "area", k: "intro", l: B.intro, max: H.body, ph: B.introPh, show: (d, c) => !isChase(d, c) },
    ],
  },
  effect: { cat: "do", fields: [{ t: "eff", k: "list", l: B.eff, ctx: () => "reward", max: H.effects }, ...target("who", B.target)] },
  gain: {
    cat: "do",
    fields: [
      seg("kind", B.give, O.gain),
      { t: "dd", k: "name", l: B.item, src: "items", need: true, show: is("kind", "item") }, { t: "dd", k: "name", l: B.table, src: "tables", need: true, hint: B.tableH, show: is("kind", "explore") },
      { t: "dd", k: "name", l: B.recipe, src: "recipes", need: true, show: is("kind", "recipe") }, { t: "dd", k: "name", l: B.pet, src: "pets", need: true, show: is("kind", "pet") },
      { t: "dd", k: "name", l: B.hand, src: "handouts", need: true, hint: B.handH, show: is("kind", "handout") },
      { t: "txt", k: "title", l: B.infoT, max: H.title, need: true, ph: B.infoTPh, show: is("kind", "info") }, { t: "area", k: "body", l: B.infoB, max: H.body, show: is("kind", "info") }, { t: "note", text: B.infoN, show: is("kind", "info") },
      { t: "dd", k: "name", l: B.actK, src: "acts", need: true, show: is("kind", "act") }, { t: "note", text: B.actGain, show: is("kind", "act") },
      { t: "cnt", k: "cnt", l: B.cnt, lc: (_c, d) => (d.kind === "coin" ? B.coinN : d.kind === "explore" ? B.drawN : d.kind === "act" ? B.actN : B.cnt), hint: B.cntH, show: is("kind", "item", "explore", "coin", "act") }, { t: "tgl", k: "rare", l: B.rare, d: false, show: is("kind", "explore") },
      ...target("to", B.to),
    ],
  },
  lose: { cat: "do", fields: [seg("kind", B.give, O.lose), { t: "dd", k: "name", l: B.item, src: "items", need: true, show: is("kind", "item") }, { t: "dd", k: "name", l: B.actK, src: "acts", need: true, show: is("kind", "act") }, { t: "note", text: B.actLose, show: is("kind", "act") }, { t: "cnt", k: "cnt", l: B.cnt, lc: (_c, d) => (d.kind === "coin" ? B.coinN : d.kind === "act" ? B.actN : B.cnt), hint: B.cntH }, ...target("who", B.from, B.fromH)] },
  move: { cat: "do", fields: [{ t: "dd", k: "place", l: B.place, src: "places", need: true, hint: B.placeH }, seg("who", B.mvWho, O.move, { hint: B.mvH })] },
  quest: { cat: "do", sys: "quest", fields: [seg("mode", B.qMode, O.quest), { t: "dd", k: "quest", l: B.quest, src: "quests", need: true }, ...target("to", B.qTo)] },
  shop: { cat: "do", sys: "shop", fields: [{ t: "dd", k: "shop", l: B.shop, src: "shops", need: true, hint: B.shopH }, seg("tab", B.tab, O.tab)] },
  board: { cat: "do", sys: "quest", fields: [{ t: "dd", k: "board", l: B.board, src: "boards", need: true }, { t: "note", text: (d, c) => (d.board ? B.boardQ((c.be?.boards[String(d.board)] ?? []).join(" · ")) : "") }] },
  edu: { cat: "do", sys: "growth", fields: [{ t: "dd", k: "mpc", l: B.mpc, src: "edus", need: true, hint: B.eduH }] },
  gift: { cat: "do", fields: [{ t: "dd", k: "mpc", l: B.mpc, src: "gifts", need: true, hint: B.giftH }] },
  flag: {
    cat: "do",
    fields: [
      { t: "dd", k: "name", l: B.flag, src: "flags", need: true }, { t: "note", text: (d, c) => { const f = c.be?.flags.find((x) => x.id === d.name); return f ? B.scope(SCOPE_NAME[f.scope]) : ""; } },
      { t: "tgl", k: "on", l: B.onoff, d: true }, ...((when: Show): Field[] => [seg("to", B.flTo, O.flagTo, { hint: B.targetH, show: when }), ...twFields(both(when, is("to", "cond")))])((d, c) => c.be?.flags.find((x) => x.id === d.name)?.scope === "char"),
    ],
  },
  letter: {
    cat: "do", sys: "letter",
    fields: [
      { t: "dd", k: "from", l: B.sender, src: "mpcs", need: true }, ...target("to", B.to), { t: "area", k: "body", l: B.letBody, max: H.body, need: true },
      { t: "dd", k: "item", l: B.letItem, src: "items", none: B.letNone }, { t: "cnt", k: "icnt", l: B.letN, hint: B.cntH, show: (d) => !!d.item },
      seg("by", B.by, O.by), { t: "num", k: "wait", l: B.wait, min: 0, max: H.wait, d: 0, u: B.hour, hint: B.waitH, show: is("by", "wait") }, { t: "clock", k: "at", l: B.at, show: is("by", "at") },
    ],
  },
  draw: { cat: "do", sys: "gacha", fields: [{ t: "dd", k: "table", l: B.draw, src: "draws", need: true }, { t: "num", k: "n", l: B.drawTimes, min: H.draw.min, max: H.draw.max, d: 1, u: B.time1 }, ...target("to", B.to)] },
  bgm: {
    cat: "do",
    fields: [
      seg("mode", B.bgm, O.bgm), { t: "yt", k: "url", l: B.url, show: is("mode", "set") }, { t: "txt", k: "title", l: B.bt, max: H.bgmTitle, ph: B.btPh, show: is("mode", "set") },
      seg("scope", B.bAt, O.bgmAt), { ...seg("fade", B.fade, O.fade), d: "slow" } as Field,
    ],
  },
  timer: {
    cat: "flow", br: true, sys: "timer",
    fields: [
      { t: "txt", k: "label", l: B.label, max: FL.timer.label, ph: B.labelPh }, { t: "num", k: "min", l: B.dur, min: FL.timer.n.min, max: FL.timer.n.max, d: 10, u: "" }, { ...seg("minU", B.durU, O.unit), d: "m" } as Field,
      { t: "tgl", k: "show", l: B.bar, d: false, sub: B.barS }, { t: "tgl", k: "lock", l: B.lock, d: true, sub: B.lockS },
      seg("stop", B.stop, O.stop, { hint: B.stopH }), { t: "dd", k: "stopFlag", l: B.stopFlag, src: "flags", need: true, show: is("stop", "flag") },
    ],
  },
  time: {
    cat: "flow",
    fields: [
      seg("mode", B.tMode, O.time, { hint: B.tModeH }), { t: "dd", k: "tod", l: B.tod, src: "tzs", need: true, show: is("mode", "set") }, { t: "tgl", k: "sleep", l: B.sleep, d: false, sub: B.sleepS, show: is("mode", "next", "set") },
      { t: "txt", k: "msg", l: B.msg, max: FL.time.msg, ph: B.msgPh },
    ],
  },
  ending: { cat: "flow", fields: [{ t: "dd", k: "name", l: B.ending, src: "endings", need: true }, { t: "area", k: "body", l: B.endBody, max: FL.ending.body }, { t: "shown", k: "pic", l: B.shown }, seg("to", B.endTo, O.endTo, { hint: B.endToH })] },
  pause: { cat: "flow", fields: [{ t: "num", k: "sec", l: B.sec, min: FL.pause.min, max: FL.pause.max, d: 2, u: B.secU }, { t: "tgl", k: "dots", l: B.dots, d: true }] },
  end: { cat: "flow", fields: [] },
};
/** 모든 블록 공통(D6b 5-3) — [끝]에는 메모만 */
export const COMMON: readonly Field[] = [{ t: "txt", k: "memo", l: B.memo, max: L.memo, ph: B.memoPh }, seg("once", B.once, O.once, { hint: B.onceH })];
export const fieldsOf = (t: BlockKind): readonly BField[] => [...BLOCKS[t].fields, ...(t === "end" ? COMMON.slice(0, 1) : COMMON)];
/** 지금 보이는 칸 — 같은 열쇠를 쓰는 칸(아이템 · 탐색 표 …)은 그 가운데 보이는 것 하나 */
export const liveFields = (t: BlockKind, v: Raw, c: ListCtx): BField[] => fieldsOf(t).filter((f) => !f.show || f.show(v, c));
/** 그 블록이 기대는 시스템 — 판정은 종류마다 */
export const sysOf = (b: Pick<EBlock, "t" | "v">): SysKey | undefined => (b.t === "roll" ? ROLL_SYS[b.v.kind as RollKind] : BLOCKS[b.t].sys);
/** 지금 고를 수 있는 [얻기] */
export const GAIN_NOW = GAIN_KINDS.filter((k) => O.gain.some(([x]) => x === k));

/** 새 블록 */
export function newBlock(t: BlockKind, id: string, c: ListCtx): EBlock {
  const v: Raw = {};
  for (const f of fieldsOf(t)) if (!isOwn(f) && f.t !== "note" && v[f.k] === undefined) v[f.k] = first(f, c);
  const own: Partial<Record<BlockKind, Raw>> = {
    text: { body: [], pic: null, clip: null, face: "" }, rand: { who: "mpc", face: "", list: [{ t: "", w: 1 }, { t: "", w: 1 }] }, choice: { opts: [1, 2].map((n) => ({ t: B.opt(n), c: null })), limU: "m", tdef: 0 },
    roll: { stat: c.rules.stats[0]?.id ?? "", dice: null, crit: false }, prob: { rows: [{ p: 30 }] }, cond: { what: "flag", name: "", st: "on", cmp: "eq", val: 0 }, vote: { opts: [B.cand(1), B.cand(2)] }, puzzle: { ans: [""] },
    battle: { foes: [{ n: "", c: "1" }] }, gain: { cnt: "1" }, lose: { cnt: "1" }, letter: { icnt: "1", at: "" }, bgm: { url: "" }, ending: { pic: null, clip: null }, time: c.tz.length ? { mode: "next" } : {},
  };
  return fork({ id, t, v: { ...v, ...own[t] }, br: [] });
}
