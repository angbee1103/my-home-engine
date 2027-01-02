/**
 * 진입 하나의 검사(W9-④ · 시안 `checkAll` · D11-W9-4 4장) — 화면이 미리 보고, 서버가 저장하기 전에 **같은 함수로 한 번 더** 봐요.
 * - 〈고칠 것〉 = 저장하면 값이 버려지거나 바뀌는 것(범위 밖 · 없어진 항목 · 확률 합 …) — 저장을 막아요.
 * - 〈확인할 것〉(ask) = 쓰다 만 칸 · 안 도는 블록 — 알리기만 해요(확정 2027-01-01 · 2장 ②).
 */
import { bgmSource } from "@/lib/media/youtube";
import { ACT_SYS, isAct } from "../engine/acts";
import { WHO5, amtText, readAmt, readRich, richText, type Amt, type BlockKind } from "../engine/blocks";
import { BOND_ROOM } from "../engine/cond";
import { entryMpc } from "../engine/mpc";
import { ENTRY_SYS, type SysKey } from "../keys";
import { isClock } from "../letters";
import { ENTRY_LIMITS as L, FLOW as FL, HAPPEN as H } from "../limits";
import { checkFields, condFault, ctxOf } from "../lists/check";
import type { Field, ListCtx, Raw } from "../lists/spec";
import { readDie } from "../rollRules";
import { lineText } from "../text-clean";
import { BE } from "../textBlocks";
import { ACT_NAME } from "../textEffect";
import { SYS_NAME } from "../textFlow";
import { LT } from "../textList";
import { count, depthOf, each, entryOf, shut, type BlockBase, type EBlock, type EntryOpen, type FlagRow } from "./form";
import { GAIN_NOW, isChase, isOwn, liveFields, sysOf } from "./spec";

const W = BE.why;
const A = BE.chk;
const obj = (x: unknown): Raw => (x && typeof x === "object" && !Array.isArray(x) ? (x as Raw) : {});
const rows = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
const str = (x: unknown): string => (typeof x === "string" ? x : "");
/** b = 블록의 번호(진입 설정이면 빈 글) · k = 칸 · ask = 〈확인할 것〉 */
export type Mark = { b: string; k: string; why: string; ask?: true };
/** 진입들을 볼 때의 세계 — on = 어디서든 켜는 플래그(고치는 중까지) */
export type BlockWorld = { c: ListCtx; on: ReadonlySet<string>; /** 덜 채운 장소 */ drafts: ReadonlyMap<string, string> };

/** 화면이 받은 바탕 + 고치는 중의 플래그 → 칸 · 검사가 보는 세계 */
export function blockCtx(base: Pick<BlockBase, "base" | "mpcs" | "boards" | "crit">, flags: readonly FlagRow[]): ListCtx {
  return { ...ctxOf({ ...base.base, flags: flags.map((f) => ({ id: f.id, n: f.n })) }), be: { flags, mpcs: base.mpcs, boards: base.boards, crit: base.crit } };
}
/** 블록들이 켜는 플래그 — [플래그] 켜기 · 효과 "플래그 켜기" · "장소 열기"(그 장소의 해금 플래그) */
export function flagsOnBy(l: readonly EBlock[], placeFlag: Readonly<Record<string, string>>): string[] {
  const out: string[] = [];
  each(l, (b) => {
    if (b.t === "flag" && b.v.on !== false) out.push(str(b.v.name));
    if (b.t === "effect") for (const e of rows(b.v.list).map(obj)) out.push(e.k === "flag_on" ? str(e.pick) : e.k === "place_open" ? (placeFlag[str(e.pick)] ?? "") : "");
  });
  return out.filter(Boolean);
}
const AMTS: Partial<Record<BlockKind, (v: Raw) => number>> = { gain: (v) => (v.kind === "coin" ? H.coin : H.cnt), lose: (v) => (v.kind === "coin" ? H.coin : H.cnt), letter: () => H.cnt };
/** 개수 칸의 글(저장된 것은 { n, m, add } · 고치는 중이면 글자) */
export const cntText = (x: unknown): string => (typeof x === "string" ? x : x && typeof x === "object" ? amtText(x as Amt) : "");
export const cntOk = (x: unknown, max: number): boolean => { const a = readAmt(x, max); return a !== null && a.n + a.add > 0; };

function checkBlock(b: EBlock, w: BlockWorld, each1: boolean, say: (k: string, why: string, ask?: boolean) => void): void {
  const { c } = w;
  const v = b.v;
  const live = liveFields(b.t, v, c);
  const sys = sysOf(b);
  if (sys && !c.sys[sys]) say("", A.off(SYS_NAME[sys][0]), true);
  // 모르는 종류(더 새 버전에서 적은 것)는 적힌 대로 두고 알리기만
  if (b.t === "gain" && !(GAIN_NOW as readonly unknown[]).includes(v.kind)) return say("kind", A.later, true);
  // 목록 관리와 같은 칸 — 빈 칸(soft)은 여기서는 확인할 것
  for (const f of checkFields(live.filter((f): f is Field => !isOwn(f)).map((f) => ({ tab: "", f })), b.id, v, c).faults) say(f.k, f.why === LT.why.empty ? emptySay(b.t, f.k) : f.why, f.soft);
  const flag = (id: string, k: string) => {
    const f = c.be?.flags.find((x) => x.id === id);
    if (f && !w.on.has(id)) say(k, A.noFlag(f.n), true);
  };
  const stub = (k: string, x: { n: string; draft: boolean } | undefined) => x?.draft && say(k, A.draft(x.n), true);
  // 받는 사람 · 보이는 대상
  const who = str(v[live.some((f) => f.t === "seg" && f.k === "to") ? "to" : "who"]);
  if (live.some((f) => f.t === "seg" && (f.k === "to" || f.k === "who") && (WHO5 as readonly string[]).includes(who))) {
    if (who === "branch" && !each1) say("who", A.branch, true);
    if (who === "cond" && v.tw === "flag" && v.twn) flag(str(v.twn), "twn");
  }
  switch (b.t) {
    case "text": {
      const n = richText(readRich(v.body)).length;
      if (!richText(readRich(v.body)).trim() && !v.pic && !v.clip) say("body", A.body, true);
      if (rows(v.body).reduce((s: number, r) => s + str(obj(r).t).length, 0) > L.body || rows(v.body).length > L.runs || n > L.body) say("body", LT.why.long);
      if (v.who === "mpc") stub("mpc", c.names.mpc.get(str(v.mpc)));
      break;
    }
    case "rand": if (v.who === "mpc") stub("mpc", c.names.mpc.get(str(v.mpc))); break;
    case "choice": {
      const o = rows(v.opts).map(obj);
      if (o.length < 1 || o.length > L.opts.max) say("opts", W.rows(L.opts.min, L.opts.max));
      if (o.some((x) => lineText(str(x.t), L.opt) === null)) say("opts", LT.why.long);
      else if (o.some((x) => !str(x.t).trim())) say("opts", A.opt, true);
      for (const x of o) if (x.c) { const why = condFault(x.c, true, c); if (why) say("opts", why === LT.why.empty ? W.cond : why); else if (obj(x.c).st !== "off") flag(str(obj(x.c).name), "opts"); }
      if (v.hideMode === "lock" && o.some((x) => x.c) && !str(v.lockMsg).trim()) say("lockMsg", A.lock, true);
      break;
    }
    case "roll": {
      if (v.dice !== null && v.dice !== "" && v.dice !== undefined && !readDie(v.dice)) say("dice", W.die);
      if (!c.rules.stats.length && v.kind === "flee") say("stat", A.noStat, true);
      if (v.crit === true && !c.be?.crit) say("crit", A.critOff, true);
      break;
    }
    case "prob": {
      const p = rows(v.rows).map((x) => Number(obj(x).p));
      const sum = p.reduce((s, x) => s + (x || 0), 0);
      if (p.length < L.probs.min || p.length > L.probs.max) say("rows", W.rows(L.probs.min, L.probs.max));
      if (p.some((x) => !Number.isInteger(x) || x < 0 || x > 100)) say("rows", LT.why.range(0, 100));
      else if (sum > 100) say("rows", W.prob(sum));
      else if (p.some((x) => x === 0)) say("rows", A.zero, true);
      break;
    }
    case "cond": {
      const why = condFault(v, true, c);
      if (why) say("what", v.name === "" ? A.cond : why, v.name === "");
      else if (v.what === "flag" && v.st !== "off") flag(str(v.name), "what");
      break;
    }
    case "vote":
      if (v.cand !== "chars") {
        const o = rows(v.opts).map(str);
        if (o.length < 1 || o.length > FL.vote.opts.max) say("opts", W.rows(FL.vote.opts.min, FL.vote.opts.max));
        if (o.some((x) => lineText(x, FL.vote.opt) === null)) say("opts", LT.why.long);
        else if (o.some((x) => !x.trim())) say("opts", A.cand, true);
      }
      break;
    case "puzzle": {
      const a = rows(v.ans).map(str);
      if (a.length > FL.puzzle.ans.max) say("ans", W.rows(FL.puzzle.ans.min, FL.puzzle.ans.max));
      if (a.some((x) => lineText(x, FL.puzzle.ansLen) === null)) say("ans", LT.why.long);
      else if (!a.some((x) => x.trim())) say("ans", A.ans, true);
      if (str(v.hint).trim() && v.hintWhen === "after" && Number(v.tries) > 0 && Number(v.hintN) >= Number(v.tries)) say("hintN", A.hint, true);
      break;
    }
    case "battle": {
      const f = rows(v.foes).map(obj);
      if (f.length > H.foes) say("foes", W.rows(1, H.foes));
      if (f.some((x) => x.n && !c.names.enemy.has(str(x.n)) && !c.names.tracker.has(str(x.n)))) say("foes", LT.why.gone);
      if (f.some((x) => !cntOk(x.c, H.cnt))) say("foes", W.amt);
      if (!f.some((x) => x.n)) say("foes", A.foe, true);
      else if (f.some((x) => !x.n)) say("foes", A.foe1, true);
      for (const x of f) stub("foes", c.names.enemy.get(str(x.n)) ?? c.names.tracker.get(str(x.n)));
      if (isChase(v, c)) {
        if (f.some((x) => x.n && !c.names.tracker.has(str(x.n)))) say("foes", A.mix, true);
        if (b.br.find((x) => x.k === "win")?.ch.length) say("foes", A.chaseWin, true);
      } else if (!c.rules.stats.length && !v.fstat) say("fstat", A.noStat, true);
      break;
    }
    case "effect": if (!rows(v.list).length) say("list", A.eff, true); break;
    case "gain": case "lose": case "letter": {
      const k = b.t === "letter" ? "icnt" : "cnt";
      if (live.some((f) => f.t === "cnt") && !cntOk(v[k], AMTS[b.t]!(v))) say(k, W.amt);
      if (b.t === "letter" && v.by === "at" && !isClock(v.at)) say("at", W.clock);
      if (b.t !== "letter" && v.kind === "act" && isAct(v.name)) {
        const s = ACT_SYS[v.name];
        if (!c.sys[s]) say("name", A.off(SYS_NAME[s][0]), true);
        else if (!c.rules.acts[v.name]) say("name", A.actFree(ACT_NAME[v.name]), true);
      }
      const kind = b.t === "letter" ? "item" : ({ item: "item", explore: "explore", recipe: "recipe", pet: "pet", handout: "handout" } as const)[str(v.kind) as "item"];
      if (b.t === "gain" && v.kind === "handout" && !c.sys.handout) say("kind", A.off(SYS_NAME.handout[0]), true);
      if (kind) stub(b.t === "letter" ? "item" : "name", c.names[kind].get(str(b.t === "letter" ? v.item : v.name)));
      break;
    }
    case "move": { const n = w.drafts.get(str(v.place)); if (n !== undefined) say("place", A.draft(n), true); if (v.who === "branch" && !each1) say("who", A.branch, true); break; }
    case "quest": stub("quest", c.names.quest.get(str(v.quest))); break;
    case "shop": case "edu": case "gift": {
      const m = c.names.mpc.get(str(b.t === "shop" ? v.shop : v.mpc));
      const k = b.t === "shop" ? "shop" : "mpc";
      if (m?.draft) stub(k, m);
      else if (m && c.be && !c.be.mpcs[str(v[k])]?.[b.t]) say(k, A.mpcOff, true);
      break;
    }
    case "board": if (v.board && c.be && !(c.be.boards[str(v.board)] ?? []).length) say("board", A.boardQ, true); break;
    case "bgm": if (v.mode === "set") { if (!str(v.url).trim()) say("url", A.url, true); else if (!bgmSource(v.url)) say("url", W.url); } break;
    case "draw": stub("table", c.names.gacha.get(str(v.table))); break;
    case "timer": if (v.stop === "flag" && v.stopFlag) flag(str(v.stopFlag), "stopFlag"); break;
    case "time": if (v.mode !== "day" && !c.tz.length) say("mode", A.tzOff, true); break;
    case "ending": stub("name", c.names.ending.get(str(v.name))); break;
  }
}
/** 빈 칸의 글 — 칸마다 무엇이 비었는지 */
function emptySay(t: BlockKind, k: string): string {
  if (k === "q") return A.q;
  if (k === "wname") return A.wname;
  if (k === "twn") return A.twn;
  if (k === "body" || k === "from") return A.letter;
  if (k === "mpc") return t === "text" || t === "rand" ? A.mpc : A.mpc2;
  const at: Partial<Record<BlockKind, string>> = { gain: A.what, lose: A.what, move: A.place, quest: A.quest, shop: A.shop, board: A.board, flag: A.flag, draw: A.table, ending: A.ending, timer: A.stop };
  return at[t] ?? LT.why.empty;
}

/** 진입 설정의 검사 */
function checkHead(o: EntryOpen, w: BlockWorld, say: (k: string, why: string, ask?: boolean) => void): void {
  const { c } = w;
  const d = o.d;
  const n = lineText(o.n, L.name);
  if (!n) say("n", n === null ? LT.why.long : W.name);
  if (o.place && !c.places.some((p) => p.id === o.place && p.k !== "a")) say("place", W.place);
  else if (o.place && w.drafts.has(o.place)) say("place", A.draft(w.drafts.get(o.place)!), true);
  const sys: SysKey | undefined = ENTRY_SYS[o.kind];
  if (sys && !c.sys[sys]) say("kind", A.off(SYS_NAME[sys][0]), true);
  if (o.kind === "shop" || o.kind === "facility") {
    const x = c.names[o.kind === "shop" ? "mpc" : "facility"].get(str(d.open));
    if (!d.open) say("open", A.open, true);
    else if (!x) say("open", LT.why.gone);
    else if (o.kind === "shop" && c.be && !c.be.mpcs[str(d.open)]?.shop) say("open", A.mpcOff, true);
  }
  if (d.tod && c.tz.length && !(Number(d.tod) < c.tz.length)) say("tod", LT.why.gone);
  if (d.act && !isAct(d.act)) say("act", LT.why.gone);
  const int = (x: unknown, r: { min: number; max: number }) => typeof x === "number" && Number.isInteger(x) && x >= r.min && x <= r.max;
  if (d.act && !int(d.actN, L.actN)) say("actN", LT.why.range(L.actN.min, L.actN.max));
  if (d.cnt !== "none" && !int(d.cntN, L.cntN)) say("cntN", LT.why.range(L.cntN.min, L.cntN.max));
  if (lineText(str(d.lock), L.lock) === null) say("lock", LT.why.long);
  // 조건 줄은 덜 고르면 저장할 때 사라져서(= 늘 보이는 버튼이 돼서) 꼭 다 골라야 해요
  const conds = rows(d.conds).map(obj);
  if (conds.length > L.conds) say("conds", LT.why.many);
  conds.forEach((x, i) => {
    const why = condFault(x, true, c);
    if (why) return say("conds", LT.why.line(i + 1, x.name === "" && x.what !== BOND_ROOM ? W.cond : why));
    if (x.what === "flag" && x.st !== "off" && !w.on.has(str(x.name))) say("conds", LT.why.line(i + 1, A.noFlag(c.flags.find((f) => f.id === x.name)?.n ?? "")), true);
    if (o.kind === "facility" && x.what === "fac" && x.name === d.open && x.cmp !== "ge" && x.val === 0) say("conds", LT.why.line(i + 1, A.facZero), true);
  });
  if (o.kind === "mpc" && d.noGift !== true) {
    const mpcs = [...c.names.mpc].map(([id, m]) => ({ id, n: m.n }));
    const m = entryMpc(entryOf(o), mpcs);
    let gives = false;
    each(o.blocks, (b) => void (gives ||= b.t === "gift" && b.v.mpc === m));
    if (m && c.lists.loveW && c.be?.mpcs[m]?.love && c.be.mpcs[m]!.gift && !gives) say("gift", BE.gift, true);
  }
}

/** 진입 하나 — 차례는 진입 설정 → 블록(위에서 아래로) */
export function checkEntry(o: EntryOpen, w: BlockWorld): Mark[] {
  const out: Mark[] = [];
  const say = (b: string) => (k: string, why: string, ask?: boolean) => void (out.some((m) => m.b === b && m.why === why) || out.push({ b, k, why, ...(ask ? { ask: true as const } : {}) }));
  checkHead(o, w, say(""));
  const n = count(o.blocks);
  if (n > L.blocks) say("")("blocks", W.blocks(L.blocks));
  if (depthOf(o.blocks) > L.depth) say("")("blocks", W.depth(L.depth));
  const ids = new Set<string>();
  const once = o.d.cnt === "n" && o.d.cntBy === "world" && o.d.cntN === 1;
  const go = (l: readonly EBlock[], each1: boolean): void => {
    let over: "end" | "all" | null = null;
    for (const b of l) {
      const at = say(b.id);
      if (ids.has(b.id)) at("", W.dup);
      ids.add(b.id);
      if (over && !(b.t === "end" && over === "all")) at("", over === "all" ? A.deadAll : A.dead, true);
      if (!over) over = b.t === "end" ? "end" : shut(b) ? "all" : null;
      checkBlock(b, w, each1, at);
      if (b.t === "time" && b.v.mode === "day" && b.v.once !== "world" && !once) at("mode", A.day, true);
      for (const x of b.br) go(x.ch, each1 || (b.t === "roll" && b.v.who === "each"));
    }
  };
  go(o.blocks, false);
  return out;
}
export const bad = (l: readonly Mark[]): Mark[] => l.filter((m) => !m.ask);
export const asks = (l: readonly Mark[]): Mark[] => l.filter((m) => m.ask);
