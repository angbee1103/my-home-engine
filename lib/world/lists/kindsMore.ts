/**
 * 목록마다의 칸 — 물건 · 전투 · 사람 · 거점 · 기록의 열셋(W9-②-나 · 시안 11-3 `KD` · D11-W9-2 3-2). ★ 열쇠 이름은 그 목록의 읽기 함수(crafts · explores · gacha · enemies · trackers · mpcs · quests · bonds · pets · bases · board의 엔딩)의 것이에요.
 * 캐릭터 묶음과 아이템은 ./kinds.ts. 목록을 하나 더하려면 여기 한 덩어리 + 차례표(`KIND_ORDER`) 한 줄.
 */
import { BASE, BATTLE, BOND, CRAFT, DEX, EXPLORE, FARM, FLOW, GACHA, GAUGE, HAPPEN, MPC, PET, QUEST, TRACK, TRAIN } from "../limits";
import type { ListKind } from "../keys";
import { LK } from "../textKinds";
import { LT } from "../textList";
import { FRAME } from "./pics";
import type { Col, Field, KindSpec, ListCtx, Raw } from "./spec";

const F = LK.f;
const O = LK.o;
const N = LK.note;
const is = (k: string, ...v: string[]) => (d: Raw) => v.includes(String(d[k]));
const on = (k: string) => (d: Raw) => d[k] === true;
/** 그 시스템을 끈 세계면 한 줄로 알려 줘요 — 칸은 그대로(잠깐 껐다고 적은 것이 사라지지 않게) */
const offNote = (k: keyof typeof LK.sys, show?: (d: Raw) => boolean): Field => ({ t: "note", text: (_d, c) => (c.sys[k] ? "" : N.sysOff(LK.sys[k])), show: (d, c) => !c.sys[k] && (!show || show(d)) });
const item = (l: string): Col => ({ k: "i", l, t: "dd", src: "items" });
const itemCat = (l = F.itemOrCat): Col => ({ k: "i", l, t: "dd", src: "items+" });
const count = (k: string, l: string, r: { min: number; max: number }, d = 1): Col => ({ k, l, t: "num", ...r, d });

/* ── 레시피 ── */
const gradesOn = (c: ListCtx) => c.grades.length > 0;
const world = (d: Raw) => d.gm === "world";
const grade = (i: number): Field => ({ t: "dd", k: `g${i}`, l: F.g(String(i + 1)), lc: (c) => F.g(c.grades[i] ?? String(i + 1)), src: "items", none: LK.none.item, show: (d, c) => world(d) && i < c.grades.length, keep: (d) => world(d) });
const recipe: KindSpec = {
  name: CRAFT.name, ph: LK.ph.recipe, on: (b) => b.sys.craft,
  tabs: [
    { id: "base", l: LK.tab.out, fields: [
      { t: "seg", k: "gm", l: F.gm, opts: O.gm, d: "world" },
      { t: "note", text: (_d, c) => (gradesOn(c) ? N.gmWorld : N.gmOff), show: world },
      ...[0, 1, 2, 3, 4].map(grade),
      { t: "dd", k: "res", l: F.res, lc: (c, d) => (world(d) && gradesOn(c) ? F.resW : F.res), src: "items", none: LK.none.item, show: is("gm", "none", "world") },
      { t: "note", text: N.gmW2, show: (d, c) => world(d) && gradesOn(c) },
      { t: "num", k: "resN", l: F.resN, ...CRAFT.out, d: 1, u: LK.u.ea, show: (d, c) => d.gm === "none" || (world(d) && !gradesOn(c)) },
      { t: "rows", k: "own", l: F.own, max: CRAFT.own.max, min: CRAFT.own.min, add: LK.add.grade, order: true, show: is("gm", "own"), cols: [{ k: "n", l: F.ownN, t: "txt", max: CRAFT.ownN, need: true }, { k: "p", l: F.ownP, lc: (c) => (c.craft === "prob" ? F.ownP : F.ownS), t: "num", ...CRAFT.p, d: 0 }, item(F.ownI)] },
      { t: "note", text: (_d, c) => (c.craft === "prob" ? N.ownProb : N.ownScore), show: is("gm", "own") },
      { t: "num", k: "gN", l: F.gN, ...CRAFT.out, d: 1, u: LK.u.ea, show: (d, c) => d.gm === "own" || (world(d) && gradesOn(c)) },
      { t: "note", text: (d, c) => (d.gm === "own" ? N.ownG : d.gm === "none" ? N.noneG(c.grades[0] ?? "") : N.gmSame), show: (_d, c) => gradesOn(c) },
      { t: "dd", k: "fail", l: F.fail, src: "items", none: LK.none.fail },
    ] },
    { id: "mat", l: LK.tab.mats, fields: [{ t: "rows", k: "mats", l: F.mats, max: CRAFT.mats, min: 1, uniq: ["i"], add: LK.add.mat, cols: [item(F.mat), count("c", F.cnt, CRAFT.matN)] }, { t: "note", text: N.matGone }] },
    { id: "how", l: LK.tab.how, fields: [
      { t: "seg", k: "know", l: F.know, opts: O.know, d: "start" },
      { t: "note", text: N.learn, show: is("know", "learn") },
      { t: "seg", k: "where", l: F.where, opts: O.where, d: "any" },
      { t: "dd", k: "fac", l: F.fac, src: "facs", need: true, show: is("where", "fac") },
      { t: "num", k: "facLv", l: F.facLv, ...CRAFT.lv, d: 1, show: is("where", "fac") },
      offNote("base", is("where", "fac")),
      { t: "dd", k: "stat", l: F.stat, src: "statsT" },
      { t: "num", k: "succ", l: F.succ, ...CRAFT.dc, d: 10 },
      { t: "seg", k: "time", l: F.time, opts: O.time, d: "now" },
      { t: "num", k: "mins", l: F.mins, ...CRAFT.mins, d: 30, u: LK.u.min, show: is("time", "min") },
      { t: "txt", k: "okT", l: F.okT, max: CRAFT.say, ph: LK.ph.okT },
      { t: "txt", k: "ngT", l: F.ngT, max: CRAFT.say, ph: LK.ph.ngT },
    ] },
  ],
  also: (d, c) => {
    if (d.gm !== "own") return d.res || (world(d) && [0, 1, 2, 3, 4].some((i) => i < c.grades.length && d[`g${i}`])) ? null : { tab: "base", k: "res", why: LK.why.res, soft: true };
    const own = Array.isArray(d.own) ? (d.own as Raw[]) : [];
    const g = own.map((o) => c.names.item.get(String(o.i))).find((x) => x?.byG);
    if (g) return { tab: "base", k: "own", why: LK.why.byG(g.n) };
    if (own.length < CRAFT.own.min) return null; // 두 개 이상이 먼저예요
    const sum = own.reduce((a, o) => a + Number(o.p), 0);
    if (c.craft === "prob") return sum === 100 ? null : { tab: "base", k: "own", why: LK.why.sum(sum), soft: true };
    return own.some((o, i) => i > 0 && !(Number(o.p) > Number(own[i - 1]!.p))) ? { tab: "base", k: "own", why: LK.why.steps, soft: true } : null;
  },
};

/* ── 탐색 표 · 뽑기 표 ── */
const EX_COLS: readonly Col[] = [{ k: "ref", l: F.itemOrCat, t: "dd", src: "items+", pair: true }, count("min", F.min, EXPLORE.n), count("max", F.max, EXPLORE.n), count("w", F.ratio, EXPLORE.w)];
const exRows = (k: string, show?: Field["show"]): Field => ({ t: "rows", k, l: F.rows, max: EXPLORE.rows, min: 1, span: ["min", "max"], add: LK.add.row, cols: EX_COLS, ...(show ? { show, keep: true as const } : {}) });
const explore: KindSpec = {
  name: EXPLORE.name, ph: LK.ph.explore, on: (b) => b.sys.explore,
  tabs: [
    { id: "base", l: LK.tab.table, fields: [
      { t: "tgl", k: "byTz", l: F.byTz, sub: N.byTz, d: false, fill: (d, c) => ({ rowsT: c.tz.map((_, i) => { const own = Array.isArray(d.rowsT) ? d.rowsT[i] : null; return Array.isArray(own) && own.length ? own : (d.rows ?? []); }) }) },
      { t: "note", text: N.tzOff, show: (d, c) => d.byTz === true && !c.tz.length },
      exRows("rows", (d, c) => d.byTz !== true || !c.tz.length),
      { t: "rows", k: "rowsT", l: F.rows, max: EXPLORE.tz, add: "", cols: [], wrap: true, fix: (d, c) => (d.byTz === true ? c.tz.length : 0), show: (d, c) => d.byTz === true && c.tz.length > 0, keep: on("byTz"), sub: { l: F.tzPick, name: (i, _r, _d, c) => c.tz[i] ?? String(i + 1), fields: [exRows("rows")] } },
      { t: "note", text: N.ratio },
      { t: "note", text: N.cat },
    ] },
    { id: "how", l: LK.tab.guide, fields: N.guide.map((text): Field => ({ t: "note", text })) },
  ],
};
const gacha: KindSpec = {
  name: GACHA.name, ph: LK.ph.gacha, on: (b) => b.sys.gacha,
  tabs: [
    { id: "base", l: LK.tab.rows, fields: [
      { t: "tgl", k: "autoW", l: F.autoW, sub: N.autoW, d: false },
      { t: "rows", k: "rows", l: F.rows, max: GACHA.rows, min: 1, add: LK.add.row, cols: [itemCat(), count("c", F.cnt, GACHA.c), { ...count("w", F.w, GACHA.w), show: (_r, d) => d.autoW !== true }] },
      { t: "note", text: (d) => (d.autoW === true ? N.autoCat : N.cat) },
    ] },
    { id: "cost", l: LK.tab.cost, fields: [
      { t: "seg", k: "cost", l: F.cost, opts: O.cost, d: "coin" },
      { t: "note", text: N.rewardOnly, show: is("cost", "reward") },
      { t: "num", k: "costN", l: F.costN, ...GACHA.costN, d: 100, u: "coin", show: is("cost", "coin") },
      { t: "dd", k: "costI", l: F.costI, src: "items", need: true, show: is("cost", "item") },
      { t: "num", k: "costIN", l: F.costIN, ...GACHA.costIN, d: 1, u: LK.u.ea, show: is("cost", "item") },
      { t: "tgl", k: "ceil", l: F.ceil, sub: N.ceil, d: false },
      { t: "num", k: "ceilN", l: F.ceilN, ...GACHA.ceilN, d: 50, u: LK.u.time, show: on("ceil") },
      { t: "dd", k: "ceilR", l: F.ceilR, src: "rars", need: true, show: on("ceil") },
      { t: "tgl", k: "fx", l: F.fx, sub: N.fx, d: true },
    ] },
  ],
};

/* ── 적 · 추적자 ── */
const enemy: KindSpec = {
  name: BATTLE.name, ph: LK.ph.enemy, on: (b) => b.sys.battle,
  tabs: [
    { id: "base", l: LT.tab.base, fields: [{ t: "pic", k: "pic", l: F.pic, frame: FRAME.enemy }, { t: "num", k: "hp", l: F.hp, ...BATTLE.hp, d: BATTLE.hp0 }, { t: "parts", k: "atk", l: F.atk }, { t: "num", k: "atkN", l: F.atkN, ...BATTLE.atkN, d: 1, u: LK.u.time }] },
    { id: "text", l: LK.tab.text, fields: [
      { t: "txt", k: "inT", l: F.inT, max: BATTLE.text, ph: LK.ph.inT },
      { t: "rows", k: "atkT", l: F.atkT, max: BATTLE.lines, add: LK.add.line, cols: [{ k: "t", l: F.line, t: "txt", max: BATTLE.text, need: true }] },
      { t: "txt", k: "dieT", l: F.dieT, max: BATTLE.text, ph: LK.ph.dieT },
      { t: "area", k: "dex", l: F.dex, max: DEX.note, hint: N.dex },
    ] },
    { id: "eff", l: LT.tab.eff, fields: [
      { t: "eff", k: "hitE", l: F.hitE, ctx: () => "enemy", max: BATTLE.eff },
      { t: "eff", k: "meetE", l: F.meetE, ctx: () => "enemy", max: BATTLE.eff },
      { t: "tgl", k: "meet1", l: F.meet1, sub: N.meet1, d: true },
      { t: "eff", k: "spE", l: F.spE, ctx: () => "enemy", max: BATTLE.eff },
      { t: "note", text: N.spE },
    ] },
    { id: "weak", l: LK.tab.weak, fields: [
      { t: "rows", k: "weak", l: F.weak, max: BATTLE.weak, uniq: ["x"], add: LK.add.weak, cols: [{ k: "x", l: F.by, t: "dd", src: "weak" }, { k: "m", l: F.mul, t: "num", min: BATTLE.weakLow, max: BATTLE.weakM.max, d: BATTLE.weak0, step: BATTLE.weakStep }] },
      { t: "note", text: N.weak },
      { t: "rows", k: "drops", l: F.drops, max: BATTLE.drops, span: ["min", "max"], add: LK.add.drop, cols: [
        { k: "ref", l: F.what, t: "dd", src: "drops", pair: true }, { k: "min", l: F.min, t: "num", min: 1, max: (r) => (r.kind === "coin" ? BATTLE.dropCoin.max : BATTLE.dropN.max), d: 1 }, { k: "max", l: F.max, t: "num", min: 1, max: (r) => (r.kind === "coin" ? BATTLE.dropCoin.max : BATTLE.dropN.max), d: 1 },
        count("pct", F.pct, BATTLE.dropPct, 100),
      ] },
      { t: "note", text: N.cat },
      { t: "num", k: "rewB", l: F.rewB, ...BATTLE.rewB, d: 0, u: LK.u.pt },
      offNote("bond"),
      { t: "dd", k: "rewInfo", l: F.rewInfo, src: "infos", none: LK.none.info },
      { t: "note", text: N.rewInfo },
    ] },
  ],
};
const tracker: KindSpec = {
  name: TRACK.name, ph: LK.ph.tracker, on: (b) => b.sys.battle,
  tabs: [
    { id: "base", l: LK.tab.come, fields: [
      { t: "pic", k: "pic", l: F.pic, frame: FRAME.tracker },
      { t: "txt", k: "inT", l: F.inTk, max: TRACK.text, need: true, ph: LK.ph.inTk },
      { t: "area", k: "dex", l: F.dex, max: DEX.note, hint: N.dex },
      { t: "seg", k: "when", l: F.when, opts: O.when, d: "enter" },
      { t: "note", text: LT.note.turn, show: is("when", "pturn") },
      { t: "num", k: "pct", l: F.chance, ...TRACK.pct, d: TRACK.pct0, u: LK.u.pct },
      { t: "ids", k: "places", l: F.places, src: "places", max: TRACK.places, none: LK.none.places },
      { t: "conds", k: "conds", l: F.condsTk, max: TRACK.conds, char: false },
      { t: "note", text: N.tkAsk },
    ] },
    { id: "deal", l: LK.tab.deal, fields: [
      { t: "seg", k: "deal", l: F.deal, opts: O.deal, d: "run" },
      { t: "dd", k: "foe", l: F.foe, src: "enemies", need: true, show: is("deal", "fight") },
      { t: "dd", k: "rs", l: F.rs, src: "flee", none: LK.none.flee },
      { t: "num", k: "rv", l: F.rv, ...TRACK.rv, d: TRACK.rv0 },
      { t: "seg", k: "fail", l: F.failRun, opts: O.fail, d: "dmg" },
      { t: "parts", k: "fDmg", l: F.fDmg, show: is("fail", "dmg") },
      { t: "dd", k: "fAil", l: F.fAil, src: "ails", need: true, show: is("fail", "ail") },
      offNote("ailment", is("fail", "ail")),
      { t: "dd", k: "fPl", l: F.fPl, src: "places+", need: true, show: is("fail", "drag") },
      { t: "tgl", k: "chase.on", l: F.chase, sub: N.chase, d: false },
      { t: "num", k: "chase.n", l: F.chN, ...TRACK.chase, d: TRACK.chase0, u: LK.u.time, show: (d) => (d.chase as Raw | undefined)?.on === true },
      { t: "seg", k: "chase.unit", l: F.chU, opts: O.unit, d: "turn", show: (d) => (d.chase as Raw | undefined)?.on === true },
    ] },
  ],
};

/* ── MPC ── */
/** 표정의 이름을 바꾸면 그 표정을 쓰는 대사도 새 이름으로 · 표정을 빼면 그 대사는 기본 그림으로 */
const faceFollow = (was: Raw, now: Raw): Raw => {
  const of = (d: Raw) => (Array.isArray(d.faces) ? (d.faces as Raw[]) : []).map((f) => String(f.n ?? ""));
  const [a, b] = [of(was), of(now)];
  const lines = Array.isArray(now.lines) ? (now.lines as Raw[]) : [];
  const gone = a.filter((n) => n && !b.includes(n));
  if (!gone.length || !lines.some((l) => gone.includes(String(l.face ?? "")))) return now;
  const to = a.length === b.length ? new Map(a.map((n, i) => [n, b[i]!])) : new Map<string, string>();
  return { ...now, lines: lines.map((l) => (gone.includes(String(l.face ?? "")) ? { ...l, face: to.get(String(l.face)) ?? "" } : l)) };
};
const loves = (d: Raw, c: ListCtx) => d.loveOn === true && c.lists.loveW;
const mpc: KindSpec = {
  name: MPC.name, ph: LK.ph.mpc, on: () => true,
  tabs: [
    { id: "base", l: LT.tab.base, fields: [
      { t: "area", k: "d", l: F.d, max: MPC.desc },
      { t: "seg", k: "pm", l: F.pm, opts: O.pm, d: "none" },
      { t: "pic", k: "pic", l: F.pic0, need: true, frame: FRAME.mpc, show: is("pm", "one", "many") },
      { t: "rows", k: "faces", l: F.faces, max: MPC.faces, min: 1, uniq: ["n"], add: LK.add.face, show: is("pm", "many"), cols: [{ k: "n", l: F.faceN, t: "txt", max: MPC.faceName, need: true }, { k: "p", l: F.pic, t: "pic", need: true, frame: FRAME.mpc }], follow: faceFollow },
      { t: "dd", k: "place", l: F.place, src: "places+", none: LK.none.place },
      { t: "conds", k: "conds", l: F.condsM, max: MPC.conds, char: false },
      { t: "note", text: N.mpcCond },
    ] },
    { id: "can", l: LK.tab.can, fields: [
      { t: "note", text: N.mpcTalk },
      { t: "tgl", k: "cShop", l: F.cShop, sub: (_d, c) => (c.sys.shop ? N.cShop : N.sysOff(LK.sys.shop)), d: false },
      { t: "tgl", k: "cGift", l: F.cGift, sub: N.cGift, d: false },
      { t: "tgl", k: "cEdu", l: F.cEdu, sub: (_d, c) => (c.sys.growth ? N.cEdu : N.sysOff(LK.sys.growth)), d: false },
      { t: "tgl", k: "cQuest", l: F.cQuest, sub: (_d, c) => (c.sys.quest ? N.cQuest : N.sysOff(LK.sys.quest)), d: false },
    ] },
    { id: "talk", l: LK.tab.talk, fields: [{ t: "rows", k: "lines", l: F.lines, max: MPC.lines, add: LK.add.say, cols: [{ k: "w", l: F.lineW, t: "dd", src: "when", d: "always" }, { k: "face", l: F.lineF, t: "dd", src: "faces", none: LK.none.face, show: (_r, d) => d.pm === "many" }, { k: "t", l: F.lineT, t: "txt", max: MPC.line, need: true }] }, { t: "note", text: N.lines }] },
    { id: "love", l: LK.tab.love, fields: [
      { t: "tgl", k: "loveOn", l: F.loveOn, sub: (_d, c) => (c.lists.loveW ? N.loveOn : N.loveOff), d: false },
      { t: "rows", k: "stages", l: F.stages, max: MPC.stages, uniq: ["n"], add: LK.add.stage, show: loves, keep: true, cols: [{ k: "id", l: "", t: "id", p: "s" }, { k: "n", l: F.stageN, t: "txt", max: MPC.stageName, need: true }, count("a", F.stageA, MPC.stageAt, 0)] },
      { t: "rows", k: "likes", l: F.likes, max: MPC.gifts, uniq: ["i"], add: LK.add.more, show: on("cGift"), keep: true, cols: [itemCat(), count("v", F.up, MPC.giftV, 5)] },
      { t: "rows", k: "hates", l: F.hates, max: MPC.gifts, uniq: ["i"], add: LK.add.more, show: on("cGift"), keep: true, cols: [itemCat(), count("v", F.dn, MPC.giftV, 5)] },
      { t: "num", k: "other", l: F.other, ...MPC.other, d: 1, u: F.up, show: on("cGift"), keep: true },
    ] },
    { id: "edu", l: LK.tab.edu, fields: [
      { t: "rows", k: "edu", l: F.edu, max: MPC.edu, min: 1, uniq: ["t"], add: LK.add.edu, show: on("cEdu"), keep: true, cols: [{ k: "t", l: F.cEdu, t: "dd", src: "trains" }, { k: "s", l: F.eduS, t: "dd", src: "stages", none: LK.none.eduS, show: (_r, d, c) => loves(d, c) }] },
      { t: "note", text: N.edu, show: on("cEdu") },
    ] },
    { id: "shop", l: LK.tab.shop, fields: [
      { t: "rows", k: "sell", l: F.sell, max: MPC.sell, uniq: ["i"], add: LK.add.sell, show: on("cShop"), keep: true, cols: [itemCat(), { k: "p", l: F.price, t: "num", ...MPC.price, d: null, opt: true }, { k: "k", l: F.stock, t: "opt", opts: O.stock, d: "inf" }, { ...count("n", "N", MPC.stock), show: (r) => r.k === "n" || r.k === "day" }] },
      { t: "rows", k: "buy", l: F.buy, max: MPC.buy, uniq: ["i"], add: LK.add.buy, show: on("cShop"), keep: true, cols: [itemCat(), { k: "p", l: F.price, t: "num", ...MPC.price, d: null, opt: true }] },
      { t: "note", text: N.shop, show: on("cShop") },
      { t: "rows", k: "adj", l: F.adj, max: MPC.stages, uniq: ["s"], add: LK.add.more, show: (d, c) => d.cShop === true && loves(d, c), keep: true, cols: [{ k: "s", l: F.adjS, t: "dd", src: "stages" }, count("v", F.adjV, MPC.adj, 0)] },
    ] },
  ],
};

/* ── 퀘스트 · 교육 · 유대 단계 ── */
const GOAL_SRC = { give: "items", kill: "enemies", place: "places+", flag: "flags", roll: "stats" } as const;
const quest: KindSpec = {
  name: QUEST.name, ph: LK.ph.quest, on: (b) => b.sys.quest,
  tabs: [
    { id: "base", l: LT.tab.base, fields: [
      { t: "area", k: "d", l: F.qd, max: QUEST.desc },
      { t: "seg", k: "from", l: F.from, opts: O.from, d: "block" },
      { t: "dd", k: "mpc", l: F.mpc, src: "mpcs", need: true, show: is("from", "mpc") },
      { t: "dd", k: "board", l: F.board, src: "boards", need: true, show: is("from", "board") },
      { t: "note", text: N.board, show: is("from", "board") },
      { t: "conds", k: "conds", l: F.condsQ, max: QUEST.conds, char: true },
      { t: "note", text: N.quest },
    ] },
    { id: "goal", l: LK.tab.goal, fields: [
      { t: "rows", k: "goals", l: F.goals, max: QUEST.goals, min: 1, uniq: ["k", "x"], add: LK.add.goal, cols: [
        { k: "k", l: F.goalK, t: "opt", opts: O.goal, d: "give", resets: ["x"] }, { k: "x", l: F.goalX, t: "dd", src: (r) => GOAL_SRC[r.k as keyof typeof GOAL_SRC] ?? "items" },
        { ...count("c", F.goalC, QUEST.goalN), show: (r) => r.k === "give" || r.k === "kill" }, { k: "t", l: F.goalT, t: "txt", max: QUEST.goalT, ph: LK.ph.goalT },
      ] },
      { t: "note", text: N.goalT },
    ] },
    { id: "rew", l: LK.tab.rew, fields: [
      { t: "rows", k: "rewI", l: F.rewI, max: QUEST.items, uniq: ["i"], add: LT.add.item, cols: [item(F.rewI), count("c", F.cnt, QUEST.itemN)] },
      { t: "num", k: "rewC", l: F.rewC, ...QUEST.coin, d: 0, u: "coin" },
      { t: "rows", k: "rewL", l: F.rewL, max: QUEST.love, uniq: ["m"], add: LK.add.love, cols: [{ k: "m", l: F.mpc, t: "dd", src: "mpcs" }, count("v", F.up, QUEST.loveV, 5)] },
      { t: "num", k: "rewB", l: F.rewQ, ...QUEST.bond, d: 0, u: LK.u.pt },
      offNote("bond"),
      { t: "eff", k: "rewE", l: F.rewE, ctx: () => "reward", max: HAPPEN.effects },
      { t: "tgl", k: "letter", l: F.letter, sub: (_d, c) => (c.sys.letter ? N.letter : N.sysOff(LK.sys.letter)), d: false },
      { t: "area", k: "letT", l: F.letT, max: QUEST.letT, need: true, ph: LK.ph.letT, show: on("letter") },
      { t: "dd", k: "lfrom", l: F.lfrom, src: "mpcs", none: LK.none.from, show: on("letter") },
    ] },
    { id: "rep", l: LK.tab.rep, fields: [
      { t: "seg", k: "rep", l: F.rep, opts: O.rep, d: "once" },
      { t: "tgl", k: "retake", l: F.retake, sub: N.retake, d: true },
      { t: "tgl", k: "invite", l: F.invite, sub: N.invite, d: true },
    ] },
  ],
};
const training: KindSpec = {
  name: TRAIN.name, ph: LK.ph.training, on: (b) => b.sys.growth,
  tabs: [
    { id: "base", l: LT.tab.base, fields: [
      { t: "txt", k: "say", l: F.say, max: TRAIN.say, ph: LK.ph.say },
      { t: "dd", k: "stat", l: F.up1, src: "statsT", need: true },
      { t: "num", k: "amt", l: F.amt, ...TRAIN.amt, d: 1 },
      { t: "conds", k: "conds", l: F.condsT, max: TRAIN.conds, char: true },
      { t: "note", text: N.edu1 },
    ] },
    { id: "cost", l: LK.tab.pay, fields: [
      { t: "num", k: "coin", l: F.rewC, ...TRAIN.coin, d: 0, u: "coin" },
      { t: "dd", k: "item", l: F.item0, src: "items", none: LK.none.item },
      { t: "num", k: "itemN", l: F.itemN, ...TRAIN.itemN, d: 1, u: LK.u.ea, show: (d) => !!d.item },
      { t: "seg", k: "chk", l: F.chk, opts: O.chk, d: "no" },
      { t: "dd", k: "cs", l: F.stat, src: "statsT", show: is("chk", "yes") },
      { t: "num", k: "cv", l: F.succ, ...TRAIN.cv, d: 10, show: is("chk", "yes") },
      { t: "num", k: "day", l: F.day, ...TRAIN.day, d: 1, u: LK.u.time },
      { t: "note", text: N.eduAct },
    ] },
  ],
};
const bond_stage: KindSpec = {
  name: BOND.stage, ph: LK.ph.bond, on: (b) => b.sys.bond,
  tabs: [{ id: "base", l: LK.tab.stage, fields: [{ t: "num", k: "at", l: F.at, ...BOND.at, d: 0, u: LK.u.over }, { t: "txt", k: "d", l: F.bd, max: BOND.d, ph: LK.ph.bd }, { t: "note", text: N.bond }] }],
};

/* ── 펫 · 키울 것 · 시설 · 엔딩 ── */
const fights = is("role", "atk");
const buffs = is("role", "atk", "buff");
const staged = (d: Raw) => d.byS === true && Array.isArray(d.stages) && d.stages.length > 0;
const pet: KindSpec = {
  name: PET.name, ph: LK.ph.pet, on: (b) => b.sys.pet,
  tabs: [
    { id: "base", l: LT.tab.base, fields: [
      { t: "pic", k: "pic", l: F.pic },
      { t: "num", k: "hp", l: F.hp, ...PET.hp, d: 20 },
      { t: "seg", k: "role", l: F.role, opts: O.role, d: "buff" },
      { t: "parts", k: "atk", l: F.atk, show: fights },
      { t: "eff", k: "buff", l: F.buff, ctx: () => "pet", max: PET.eff, show: buffs },
      { t: "note", text: N.pet },
    ] },
    { id: "grow", l: LK.tab.grow, fields: [
      { t: "tgl", k: "byS", l: F.byS, sub: N.byS, d: false, fill: (d) => ({ stages: (Array.isArray(d.stages) ? (d.stages as Raw[]) : []).map((s) => ({ ...s, atk: Array.isArray(s.atk) && s.atk.length ? s.atk : (d.atk ?? []), buff: Array.isArray(s.buff) && s.buff.length ? s.buff : (d.buff ?? []) })) }) },
      { t: "rows", k: "stages", l: F.petStages, max: PET.stages, uniq: ["a"], add: LK.add.stage, cols: [{ k: "n", l: F.petN, t: "txt", max: PET.stageN, need: true }, count("a", F.petA, PET.stageA, 0), { k: "h", l: F.petH, t: "txt", max: PET.stageH }, { k: "p", l: F.pic, t: "pic" }],
        sub: { l: F.petPick, name: (i, r) => LK.stageOf(i + 1, String(r.n ?? "")), show: (d) => d.byS === true && d.role !== "none", fields: [{ t: "parts", k: "atk", l: F.atkS, show: fights }, { t: "eff", k: "buff", l: F.buffS, ctx: () => "pet", max: PET.eff }] } },
      { t: "note", text: N.petGrow },
      { t: "note", text: (d) => (d.role === "none" ? N.byS2 : staged(d) ? N.byS1 : N.byS0), show: on("byS") },
      { t: "rows", k: "feeds", l: F.feeds, max: PET.feeds, uniq: ["item"], add: LK.add.feed, cols: [{ k: "item", l: F.itemOrCat, t: "dd", src: "items+" }, count("hp", F.feedHp, PET.feedHp, 0), count("grow", F.feedGrow, PET.feedGrow, 5)] },
      { t: "num", k: "withN", l: F.withN, ...PET.withN, d: 1 },
      { t: "seg", k: "hunger.when", l: F.hunger, opts: O.hunger, d: "none" },
      { t: "num", k: "hunger.every", l: F.every, ...GAUGE.hours, d: 6, u: LK.u.hour, show: (d) => (d.hunger as Raw | undefined)?.when === "hour" },
      { t: "num", k: "hunger.amt", l: F.hunN, ...PET.hungerAmt, d: 1, show: (d) => !["none", "undefined"].includes(String((d.hunger as Raw | undefined)?.when)) },
      { t: "note", text: N.hunger, show: (d) => !["none", "undefined"].includes(String((d.hunger as Raw | undefined)?.when)) },
      { t: "seg", k: "get", l: F.get, opts: O.get, d: "reward" },
      { t: "dd", k: "ss", l: F.ss, src: "statsT", show: is("get", "summon") },
      { t: "num", k: "sv", l: F.sv, ...PET.dc, d: 10, show: is("get", "summon") },
    ] },
  ],
  also: (d) => {
    const i = (Array.isArray(d.feeds) ? (d.feeds as Raw[]) : []).findIndex((f) => !f.hp && !f.grow);
    return i < 0 ? null : { tab: "grow", k: "feeds", why: LK.why.feed(i + 1) };
  },
};
const farm: KindSpec = {
  name: FARM.name, ph: LK.ph.farm, on: (b) => b.sys.farm,
  tabs: [
    { id: "base", l: LT.tab.base, fields: [
      { t: "seg", k: "fk", l: F.fk, opts: O.fk, d: "crop" },
      { t: "pic", k: "pic", l: F.pic },
      { t: "dd", k: "seed", l: F.seed, src: "items", need: true },
      { t: "seg", k: "where", l: F.whereF, opts: O.where, d: "any" },
      { t: "dd", k: "fac", l: F.fac, src: "facs", need: true, show: is("where", "fac") },
      offNote("base", is("where", "fac")),
    ] },
    { id: "stage", l: LK.tab.farm, fields: [
      { t: "rows", k: "stages", l: F.farmStages, max: FARM.stages, min: 1, order: true, add: LK.add.stage, cols: [{ k: "n", l: F.name, t: "txt", max: FARM.stageN, need: true }, { k: "h", l: F.hours, t: "num", ...FARM.stageH, d: 1, step: FARM.stageStep }, { k: "t", l: F.then, t: "txt", max: FARM.stageT }, { k: "p", l: F.pic, t: "pic" }] },
      { t: "note", text: N.grow },
    ] },
    { id: "care", l: LK.tab.care, fields: [
      { t: "tgl", k: "care", l: F.care, sub: N.care, d: false },
      { t: "txt", k: "careN", l: F.careN, max: FARM.careN, need: true, ph: LK.ph.careN, show: on("care") },
      { t: "num", k: "careH", l: F.careH, ...FARM.careH, d: 4, u: LK.u.hour, show: on("care") },
      { t: "seg", k: "careB", l: F.careB, opts: O.careB, d: "amt", show: on("care") },
      { t: "num", k: "careV", l: F.careV, ...FARM.careV, d: 1, show: on("care") },
      { t: "tgl", k: "hchk", l: F.hchk, sub: N.hchk, d: false },
      { t: "dd", k: "hs", l: F.stat, src: "statsT", show: on("hchk") },
      { t: "num", k: "hv", l: F.succ, ...FARM.hv, d: 10, show: on("hchk") },
      { t: "seg", k: "ymode", l: F.ymode, opts: O.ymode, d: "all" },
      { t: "rows", k: "yield", l: F.yield, max: FARM.yield, min: 1, span: ["a", "b"], add: LK.add.yield, cols: [item(F.item), count("a", F.min, FARM.amt), count("b", F.max, FARM.amt), { ...count("w", F.w, FARM.w), show: (_r, d) => d.ymode === "one" }] },
      { t: "note", text: N.yOne, show: is("ymode", "one") },
      { t: "seg", k: "failY", l: F.failY, opts: O.failY, d: "none", show: on("hchk") },
      { t: "seg", k: "after", l: F.after, opts: O.after, d: "gone" },
      { t: "num", k: "regN", l: F.regN, ...FARM.regN, d: 1, u: LK.u.time, show: is("after", "regrow") },
      { t: "num", k: "prodH", l: F.prodH, ...FARM.prodH, d: 12, u: LK.u.hour, show: is("after", "prod") },
    ] },
  ],
};
const facility: KindSpec = {
  name: BASE.name, ph: LK.ph.facility, on: (b) => b.sys.base,
  tabs: [
    { id: "base", l: LT.tab.base, fields: [
      { t: "pic", k: "pic", l: F.pic },
      { t: "num", k: "maxLv", l: F.maxLv, ...BASE.lv, d: 1 },
      { t: "ids", k: "camps", l: F.camps, src: "camps", max: BASE.camps, none: LK.none.camps },
      { t: "conds", k: "conds", l: F.condsF, max: BASE.conds, char: true },
      { t: "note", text: N.fac },
      { t: "seg", k: "who", l: F.who, opts: O.who, d: "all" },
      { t: "seg", k: "pay", l: F.pay, opts: O.pay, d: "inv" },
      { t: "note", text: N.payOff, show: (_d, c) => !c.sys.storage },
    ] },
    { id: "lv", l: LK.tab.lv, fields: [
      { t: "rows", k: "levels", l: F.levels, max: BASE.lv.max, add: "", cols: [], fix: (d) => (typeof d.maxLv === "number" ? Math.min(BASE.lv.max, Math.max(1, Math.round(d.maxLv))) : 1),
        sub: { l: F.lvPick, name: (i) => LK.lv(i + 1), fields: [
          { t: "num", k: "coin", l: F.coin, ...BASE.coin, d: 0, u: "coin" },
          { t: "rows", k: "items", l: F.items, max: BASE.items, uniq: ["i"], add: LT.add.item, cols: [item(F.item), count("c", F.cnt, BASE.itemN)] },
          { t: "eff", k: "eff", l: F.effF, ctx: () => "fac", max: BASE.eff },
        ] } },
      { t: "note", text: N.lv },
    ] },
  ],
};
const ending: KindSpec = {
  name: FLOW.ending.name, ph: LK.ph.ending, on: (b) => b.sys.endings,
  tabs: [{ id: "base", l: LK.tab.card, fields: [{ t: "pic", k: "pic", l: F.cardPic }, { t: "area", k: "body", l: F.body, max: FLOW.ending.text, need: true }, { t: "note", text: N.ending }] }],
};

/** 핸드아웃(W10-①-가 · 시안 11-3 `KD.ho`) — "받는 캐릭터" 칸 대신 [캐릭터에게 주기] 단추(확정 2027-01-02) */
const handout: KindSpec = {
  name: DEX.name, ph: LK.ph.handout, on: (b) => b.sys.handout,
  tabs: [
    { id: "base", l: LK.tab.hand, fields: [{ t: "area", k: "body", l: F.handB, max: DEX.body, need: true }, { t: "pic", k: "pic", l: F.pic }] },
    { id: "who", l: LK.tab.open, fields: [
      { t: "seg", k: "open", l: F.open, opts: O.open, d: "all" },
      { t: "dd", k: "flag", l: F.flag, src: "flags", need: true, show: is("open", "flag") },
      { t: "note", text: N.openFlag, show: is("open", "flag") },
      { t: "note", text: (d) => (d.open === "all" ? N.openAll : N.openSec) },
      { t: "tgl", k: "self", l: F.self, sub: N.self, d: false, show: (d) => d.open !== "all" },
      { t: "note", text: N.handGive },
    ] },
  ],
};

export const KINDS_MORE: Partial<Record<ListKind, KindSpec>> = { recipe, explore, gacha, enemy, tracker, mpc, quest, training, bond_stage, pet, farm, facility, ending, handout };
