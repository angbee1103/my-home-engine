/**
 * 전투(W8-① · D6b 9장 · D11 8-1 · D11-W0-4 5장 · 기획서 8장 · 28 문서 8-4) — run.ts의 판 위에서 도는 기다리는 블록이에요(투표 · 퍼즐과 같은 방식).
 *
 * - 전투의 모든 것은 흐름 줄의 "기다림" 안에 있어요(적의 남은 체력 · 낸 행동 · 남은 시간). 끝나면 사라져요. 캐릭터가 깎인 값은 진짜 값 하나에 바로.
 * - **마지막 사람이 내는 순간 바로 결과**(볼 때 계산으로 시간 끝도) — 라운드마다 한 번. 결과 줄은 다음 라운드 카드 맨 위에, 마지막 라운드만 자기 카드에.
 * - 결과가 나기 전에는 누가 냈나("냈어요")만 카드에 실어요. 무엇을 냈나는 그 사람에게만(GM에게도 안 가요 — P4).
 * - 때리고 맞는 셈은 strike.ts · 적에게 걸린 것은 foe.ts · 물건과 스킬을 쓰는 것은 battleCast.ts에 있어요(W8-①-나).
 * - 총: 쏘기 · 타격은 스탯 · 크리티컬 · 공격 버프와 상관없이 정해진 피해값만. 탄환은 **결과가 날 때** 한 발 줄어요(빗나가도) — 확정 2026-12-25 · D11-W8-1 1장.
 */
import { skillText } from "../skillSay";
import { combatStats, type BattleAct, type BattleCard, type BattleMine, type BattleView, type BLine } from "../battleCard";
import { fleePick } from "../battleSet";
import { atkText } from "../enemies";
import { BARS } from "../keys";
import { BAG, BATTLE } from "../limits";
import { dieOf, dieText } from "../rollRules";
import { staysOn } from "../skills";
import { AT } from "../textAil";
import { FT } from "../textBattle";
import { HT } from "../textHunt";
import { LV } from "../textPet";
import { ailsOf, takeAil } from "./ail";
import { aimAt, aimFits, aimsOf, effectsOf, flagItem, foeAims, needsTarget, revives, useWhy as usableWhy } from "./bag";
import { bondAll, bondHeal, bondLine, bondLines } from "./bond";
import { deadLines, fallOne, falls, reap, rise, wakeOne } from "./death";
import { foeAils, foeEnd, foeFxText, foeMarks, foeStunned, type FoeRow } from "./foe";
import { rollAmt } from "./happen";
import { rigRoll } from "./rig";
import { RG } from "../textRig";
import { oneOfCat } from "./gacha";
import { heal, healCnt, healFits, healsNow } from "./heal";
import { fleeOf, huntEnd, punish, startHunt, trackerOf } from "./hunt";
import { moveChars } from "./move";
import { startOf } from "./places";
import { ammoOf, gunOf } from "./gun";
import { syncPets, turnStart, withPet } from "./lively";
import { gainInfo, metFoe } from "./dex";
import { markKill } from "./quest";
import { actors, blockOf, bump, countOf, emit, enter, gmNote, go, next, placeTurn, sys1, told, voidRun, type Board, type Run, type RunRes } from "./run";
import { endOf, passTurn, scoreOf, spendNext, stunned, sumOf, turnMarks } from "./sheet";
import { coop, callsFor, coopsFor, coopWhy } from "./coop";
import { effOf, skillAims, skillWhy } from "./skill";
import { counters, foeHits, foeTimes, petIn, petTurn, strike, weaponOf, type Add, type Round } from "./strike";
import { grant } from "./trade";
import type { Effect, ItemDef, Kit, Sheet } from "./types";
import { mirror, mutTurn, sideOf } from "./mutBattle";
import { resolveSpar, settleSpar, sparFace, sparSheet, sparSide, sparText, voidSpar } from "./spar";
import type { SkillCard } from "../flowCards";
import { SPT } from "../textSpar";
import { mutName } from "./body";
import { BDT } from "../textBody";
import { aimOk, alive, askers, downs, fighters, foeFx, foeOn, inBattle, item, nameOf, put, set, skill, special, usedOf, type BattleWait, type Blk } from "./battleCast";

/* ── 카드 ── */

function card(b: Board, kit: Kit, run: Run, w: BattleWait, st: BattleCard["st"], prev: BLine[], res: BLine[], end: BattleCard["end"] = ""): BattleCard {
  return {
    v: 1, t: "battle", run: run.id, block: w.block, round: w.round, st, ends: w.ends === null ? null : new Date(w.ends).toISOString(), left: w.left,
    foes: w.foes.map((f) => {
      const c = f.ch ? b.sheets.get(f.ch) : undefined;
      return { id: f.id, n: f.n, pic: f.d.pic, ...(f.d.fit ? { fit: f.d.fit } : {}), hp: f.hp, max: f.d.hp, atk: atkText(f.d.atk), atkN: f.d.atkN, ...(f.ails?.length ? { ails: foeAils(f, kit) } : {}), ...(f.fx?.length ? { fx: foeFxText(f, kit) } : {}), ...(c ? { ...faceMore(c, kit), ch: c.id, ...(w.acts[c.id] ? { in: true as const } : {}) } : {}), ...(f.off ? { off: true as const } : {}) };
    }),
    party: w.who.map((id) => {
      const s = w.spar ? sparSheet(b, w, id) : b.sheets.get(id);
      // 가상 체력 대련이면 막대는 가상 체력 하나 · 대련에는 펫이 안 나와요
      const { pet, ...more } = faceMore(s, kit);
      return { id, n: nameOf(b, id), st: w.out[id] ?? (w.acts[id] ? "in" : "think"), bars: s ? BARS.filter((k) => kit.rules.bars[k].on && (!w.spar?.v || k === "hp")).map((k) => ({ k, n: kit.rules.bars[k].n, v: s.bars[k] })) : [], ...more, ...(pet && !w.spar ? { pet } : {}), ...(w.spar ? { dealt: w.spar.dealt[id] ?? 0 } : {}) };
    }),
    prev, res, end, ...(w.spar ? { spar: sparFace(b, w, st === "over") } : {}),
  };
}
/** 카드의 상태이상 표시 · 같이 싸우는 펫(W8-①-나) · 변이 이름(W8-②-나) */
function faceMore(s: Sheet | undefined, kit: Kit): Pick<BattleCard["party"][number], "ails" | "pet" | "mut"> {
  const list = s ? ailsOf(s, kit).map(({ r, d }) => ({ m: d.mark, n: d.n, lv: r.n })) : [];
  const pet = petIn(s, kit);
  return { ...(list.length ? { ails: list } : {}), ...(pet ? { pet } : {}), ...(s?.mut ? { mut: mutName(kit, s.mut.bar) } : {}) };
}
/** 줄의 글 — 적의 이름과 수("좀비 ×2 · 거인" · 쓰러진 것도 그대로) */
const textOf = (b: Board, w: BattleWait) => w.spar ? sparText(b, w) : FT.text(w.round, FT.foes([...new Set(w.foes.map((f) => f.d.n))].map((n) => ({ n, c: w.foes.filter((f) => f.d.n === n).length }))));
export function fix(b: Board, kit: Kit, run: Run, w: BattleWait, st: BattleCard["st"], o: { res?: BLine[]; end?: BattleCard["end"] } = {}): void {
  // 도주 · 사망한 사람은 다른 방에서 움직일 수 있게 풀려요(D6b 8-3)
  run.bound = askers(w);
  b.out.fixes.push({ room: b.room, id: w.card, card: card(b, kit, run, w, st, w.prev, o.res ?? [], o.end), text: textOf(b, w) });
  b.out.runChanged = true;
}

/* ── 시작 ── */

export function startBattle(b: Board, kit: Kit, run: Run, blk: Blk): void {
  const skip = (t: string) => { gmNote(b, kit, run, blk.id, t); next(run); };
  if (!b.sys.battle || !kit.fight) return skip(FT.gm.off);
  if (!kit.rules.bars.hp.on) return skip(FT.gm.hp);
  // 적 자리에 추적자(W8-②-가 · 기획서 8장) — 다른 적과 안 섞여요. "도주만"이면 전투 대신 도주 판정 카드
  const tks = blk.v.foes.flatMap((x) => trackerOf(kit, x.n) ?? []);
  const tk = tks[0];
  if (tk && blk.v.foes.length > 1) gmNote(b, kit, run, blk.id, HT.gm.more);
  const fights = tk?.deal === "fight" && !!kit.enemy?.(tk.foe);
  const foes: FoeRow[] = [];
  let gone = false;
  for (const x of tk ? (fights ? [{ n: tk.foe, c: { n: 1, m: 0, add: 0 } }] : []) : blk.v.foes) {
    const d = kit.enemy?.(x.n);
    if (!d) { gone = true; continue; }
    const n = Math.min(rollAmt(x.c, kit), BATTLE.foes - foes.length);
    for (let i = 0; i < n; i++) foes.push({ id: `f${foes.length + 1}`, n: d.n, hp: d.hp, d });
  }
  // 같은 이름이 여럿이면 번호를 붙여요("좀비 1 · 좀비 2")
  for (const f of foes) f.d = { ...f.d };
  for (const n of new Set(foes.map((f) => f.n))) {
    const same = foes.filter((f) => f.d.n === n);
    if (same.length > 1) same.forEach((f, i) => (f.n = FT.numbered(n, i + 1)));
  }
  // 이름과 그림은 추적자의 것으로(퀘스트의 "처치"는 싸울 적의 번호로 세요)
  if (tk && foes[0]) Object.assign(foes[0], { n: tk.n, d: { ...foes[0].d, n: tk.n, ...(tk.pic ? { pic: tk.pic, fit: tk.fit } : {}), inT: "" } });
  if (!foes.length && !tk) return skip(FT.gm.none);
  if (gone) gmNote(b, kit, run, blk.id, FT.gm.gone);
  // 싸우는 사람 = 그 순간 이 방에 든, 다른 방에 안 묶인 살아 있는 캐릭터 모두(D6b 8-3 "참가자")
  const who = actors(b).filter((c) => b.sheets.get(c.id)?.alive).map((c) => c.id);
  if (!who.length) return skip(FT.gm.alone);
  const say = (t: string) => { if (t) emit(b, kit, { room: b.room, kind: "acct", scope: "room", to: [], by: "acct", name: b.sysName, text: t, rich: [{ t }] }); };
  say(blk.v.intro);
  if (tk) {
    say(tk.inT);
    if (tk.deal === "fight" && !fights) gmNote(b, kit, run, blk.id, HT.gm.noFoe(tk.n));
    if (!fights) return startHunt(b, kit, run, blk.id, tk, who);
    sys1(b, kit, "room", HT.come(tk.n));
  }
  for (const d of new Map(foes.map((f) => [f.d.id, f.d])).values()) say(d.inT);
  const w: BattleWait = { t: "battle", block: blk.id, card: "", round: 1, foes, who, acts: {}, out: {}, ends: kit.now + set(kit).turn * 60_000, left: null, prev: [], ...(tk ? { tk } : {}) };
  w.prev = meet(b, kit, w);
  // 도감의 "만난 적"(W10-①-가) — 추적자와의 싸움이면 추적자만(싸우는 적의 이름은 안 보여 준 것이라)
  for (const id of who) for (const [k, x] of tk ? ([["tracker", tk.id]] as const) : [...new Set(foes.map((f) => f.d.id))].map((x) => ["enemy", x] as const)) put(b, id, metFoe(b.sheets.get(id)!, kit, k, x));
  openBattle(b, kit, run, w);
}
/** 첫 라운드 카드를 띄워요 — [전투] 블록 · 추적자 · 변이 전투(mutBattle.ts)가 같이 써요 */
export function openBattle(b: Board, kit: Kit, run: Run, w: BattleWait): void {
  run.wait = w;
  run.bound = [...askers(w)];
  b.out.runChanged = true;
  if (reap(b, kit)) mark(b, w);
  w.card = emit(b, kit, { room: b.room, kind: "battle", scope: "room", to: [], by: null, name: "", text: textOf(b, w), card: card(b, kit, run, w, "wait", w.prev, []) }).id;
  if (!fighters(w).length || !alive(w).length) {
    const prev = w.prev;
    w.prev = [];
    return close(b, kit, run, w, blockOf(run, w.block) as Blk | undefined, prev);
  }
  run.bound = askers(w);
  b.out.notes.push({ kind: w.tk ? "w_tracker" : "w_battle", to: "room", chars: askers(w) });
}
/** 마주칠 때 효과 — "처음 볼 때만"이면 캐릭터마다 한 번(횟수 기록) */
function meet(b: Board, kit: Kit, w: BattleWait): BLine[] {
  const out: BLine[] = [];
  for (const d of new Map(w.foes.map((f) => [f.d.id, f.d])).values()) {
    const eff = foeFx(d.meetE, kit);
    if (!eff.length) continue;
    for (const id of w.who) {
      const key = meetKey(d.id, id);
      if (d.meet1 && countOf(b, key) > 0) continue;
      if (d.meet1) bump(b, key);
      const t = foeOn(b, inBattle(kit), eff, id, [id], d.n);
      if (t) out.push({ t: FT.line.meet(d.n, nameOf(b, id), t) });
    }
  }
  return out;
}
export { weaponOf };
export type { BattleWait, FoeRow };
export const meetKey = (enemy: string, char: string): string => `m:${enemy}:c:${char}`;
/** 이 전투에서 사망했다가 부활한 사람은 다시 싸워요(다음 라운드부터 행동 — D11-W8-1b 3장) */
function rejoin(b: Board, w: BattleWait): string[] {
  const back = w.who.filter((id) => w.out[id] === "dead" && b.sheets.get(id)?.alive && b.chars.some((c) => c.id === id));
  for (const id of back) { delete w.out[id]; wakeOne(b, id); }
  return back;
}
/** 판의 사람과 전투의 사람을 맞춰요 — 바뀌었으면 true */
function mark(b: Board, w: BattleWait): boolean {
  let any = rejoin(b, w).length > 0;
  any = mirror(b, w).moved || any;
  for (const id of fighters(w)) {
    const c = b.chars.find((x) => x.id === id);
    if (c?.alive && b.sheets.get(id)?.alive) continue;
    w.out[id] = c ? "dead" : "gone";
    delete w.acts[id];
    any = true;
  }
  return any;
}

/* ── 내기 ── */

export function battleAct(b: Board, kit: Kit, run: Run, char: string | null, gm: boolean, round: number, act: BattleAct | { t: "pause"; on: boolean }): RunRes {
  const w = run.wait as BattleWait;
  if (act.t === "pause") return gm ? pauseBattle(b, kit, run, act.on) : { ok: false, why: "not_yours" };
  if (!char || !askers(w).includes(char)) return { ok: false, why: "not_yours" };
  if (w.round !== round) return { ok: false, why: "late" };
  if (w.left !== null) return { ok: false, why: "paused" };
  // 변이한 캐릭터는 상대편 캐릭터들을 적으로 봐요(W8-②-나)
  const at = w.spar ? sparSide(b, kit, w, char) : { b, kit, w: w.mut?.id === char ? sideOf(b, inBattle(kit, w), w) : w };
  const why = actWhy(at.b, inBattle(at.kit, at.w), at.w, at.b.sheets.get(char)!, act);
  if (why) return { ok: false, why };
  w.acts[char] = act;
  w.seq = [...(w.seq ?? []).filter((c) => c !== char), char];
  b.out.runChanged = true;
  if (askers(w).every((c) => w.acts[c])) resolve(b, kit, run, false);
  else fix(b, kit, run, w, "wait");
  return { ok: true };
}
/** 그 행동을 낼 수 없는 까닭 — 결과가 날 때 다시 봐요(그사이 물건이 없어졌을 수 있어서) */
function actWhy(b: Board, kit: Kit, w: BattleWait, s: Sheet, a: BattleAct): "bad_pick" | "item_gone" | "item_no" | "skill_no" | "heal_none" | null {
  if ((a.t === "hit" || a.t === "gun") && a.foe !== null && !alive(w).some((f) => f.id === a.foe)) return "bad_pick";
  const here = (id: string) => fighters(w).includes(id);
  /** 부활이면 이 방의 사망한 사람 · 변이 풀기면 이 방의 변이한 사람 · 아니면 같이 싸우는 사람 */
  const who = (id: string, eff: readonly Effect[]) => aimOk(b, w, eff, id);
  const live = (ids: readonly string[], max: number) => ids.length <= max && ids.every((id) => alive(w).some((f) => f.id === id));
  switch (a.t) {
    case "hit":
      return null;
    case "gun": {
      const gun = gunOf(s, kit);
      if (!gun) return "bad_pick";
      const list = ammoOf(s, gun, kit);
      // 탄환이 있으면 맞는 탄환을 골라야 하고, 없으면 타격(고른 것 없이)
      return list.length ? (list.some((x) => x.it.id === a.ammo) ? null : "bad_pick") : a.ammo === null ? null : "bad_pick";
    }
    case "item": {
      if (!set(kit).item) return "bad_pick";
      const row = s.bag.find((x) => x.id === a.row);
      const it = row && kit.item(row.item);
      const why = usableWhy(s, a.row, kit);
      if (why || !it || flagItem(it, row.grade)) return why === "item_gone" ? "item_gone" : "item_no";
      const eff = effectsOf(it, row.grade);
      if (!live(a.foes ?? [], foeAims(eff)) || (foeAims(eff) > 1 && !a.foes?.length)) return "bad_pick";
      const aims = aimsOf(eff);
      if (aims > 1) return a.tos?.length && a.tos.length <= aims && a.tos.every((id) => who(id, eff)) ? null : "bad_pick";
      return aims ? (a.to !== null && who(a.to, eff) ? null : "bad_pick") : null;
    }
    case "skill": {
      const d = kit.skills?.(s.id).find((k) => k.id === a.id);
      if (!d || skillWhy(d, s, usedOf(b, kit, w, s.id, d), kit)) return "skill_no";
      const eff = effOf(d, kit);
      const [aims, foes] = [skillAims(eff), foeAims(eff)];
      if (!live(a.foes, foes) || (foes > 1 && !a.foes.length)) return "bad_pick";
      return a.to.length <= aims && (aims === 0 || a.to.length > 0) && a.to.every((id) => who(id, eff)) ? null : "bad_pick";
    }
    case "coop":
      return coopWhy(b, kit, w, s, a);
    case "heal":
      return healsNow(kit).some((h) => h.k === a.k && a.lv >= 0 && a.lv < h.dice.length && healFits(h, s.id, a.to, kit)) && here(a.to) ? (healCnt(s, kit)?.left === 0 ? "heal_none" : null) : "bad_pick";
    case "flee":
      return w.spar ? "bad_pick" : null;
    case "yield":
      return w.spar ? null : "bad_pick"; // 항복은 대련에서만 · 도주는 전투에서만(W8-③-나)
  }
}
/** GM의 일시정지 — 남은 시간을 들고 멈춰요. 다시 시작하면 그 자리에서(낸 행동은 그대로 · 다 내 둔 채였으면 바로 결과) */
function pauseBattle(b: Board, kit: Kit, run: Run, on: boolean): RunRes {
  const w = run.wait as BattleWait;
  if ((w.left !== null) === on) return { ok: false, why: "late" };
  if (on) {
    w.left = Math.max(0, (w.ends ?? kit.now) - kit.now);
    w.ends = null;
    sys1(b, kit, "room", w.spar ? SPT.pauseOn(w.round, FT.card.left(w.left / 1000)) : FT.pause.on(w.round, w.left / 1000));
  } else {
    w.ends = kit.now + w.left!;
    w.left = null;
    sys1(b, kit, "room", w.spar ? SPT.pauseOff : FT.pause.off);
    // 멈춘 사이 안 낸 사람이 빠져서 다 낸 셈이면 바로 결과
    if (askers(w).every((c) => w.acts[c])) return resolve(b, kit, run, false), { ok: true };
  }
  fix(b, kit, run, w, on ? "pause" : "wait");
  return { ok: true };
}
/** 적 체력 · 라운드 · 남은 시간 고치기(W9-⑤ · D11 11장 · Y14) — **멈춘 전투에서만.** 적 자리에 선 캐릭터의 체력은 캐릭터 칸에서 · 대련은 멈추기만 돼요 */
export type BattleFix = { foes?: Readonly<Record<string, number>>; round?: number; /** 밀리초 */ left?: number };
export function fixBattle(b: Board, kit: Kit, x: BattleFix): RunRes {
  const run = b.run;
  const w = run?.wait;
  if (!run || w?.t !== "battle" || w.spar) return { ok: false, why: "no_run" };
  if (w.left === null) return { ok: false, why: "running" };
  const rows = Object.entries(x.foes ?? {}).map(([id, hp]) => ({ f: w.foes.find((f) => f.id === id), hp }));
  if (rows.some(({ f, hp }) => !f || f.ch || f.hp <= 0 || hp < 1 || hp > f.d.hp)) return { ok: false, why: "bad_pick" };
  for (const { f, hp } of rows) f!.hp = hp;
  if (x.round !== undefined) w.round = x.round;
  if (x.left !== undefined) w.left = Math.min(x.left, set(kit).turn * 60_000);
  fix(b, kit, run, w, "pause");
  return { ok: true };
}
/** 볼 때 계산 — 빠진 사람 · 시간 끝 · 다 낸 셈이 됨. 바뀐 것이 있으면 true */
export function settleBattle(b: Board, kit: Kit, run: Run): boolean {
  const w = run.wait as BattleWait;
  if (w.spar) return settleSpar(b, kit, run);
  const moved = mark(b, w);
  // 변이 전투에서 그 캐릭터가 방을 떠났으면 결과 없이 · 사망했거나 변이가 풀렸으면 그대로 끝나요(W8-②-나)
  if (w.mut?.out === "gone") return void voidRun(b, kit), true;
  if (w.mut?.out && fighters(w).length) return close(b, kit, run, w, blockOf(run, w.block) as Blk | undefined, []), true;
  if (!fighters(w).length) {
    // 모두 방을 떠났으면(도주 · 사망 없이) 결과 없이 끝나요
    if (Object.values(w.out).every((x) => x === "gone")) return void voidRun(b, kit), true;
    close(b, kit, run, w, blockOf(run, w.block) as Blk | undefined, []);
    return true;
  }
  if (w.left === null) {
    if (w.ends !== null && w.ends <= kit.now) return resolve(b, kit, run, true), true;
    if (askers(w).every((c) => w.acts[c])) return resolve(b, kit, run, false), true;
  }
  if (moved) fix(b, kit, run, w, w.left === null ? "wait" : "pause");
  return moved;
}
/** 결과 없이 끝날 때의 카드 — "이번 전투" 효과도 끝나요 */
export function voidBattle(b: Board, kit: Kit, run: Run): void {
  const w = run.wait as BattleWait;
  if (w.spar) return voidSpar(b, kit, run);
  fix(b, kit, run, w, "void");
  over(b, w);
  if (w.tk) huntEnd(b, kit, w.tk, "void");
}
export const over = (b: Board, w: BattleWait): void => {
  for (const id of [...w.who, ...(w.mut ? [w.mut.id] : [])]) {
    const s = b.sheets.get(id);
    let t = s && endOf(s, "bat");
    // 적 하나에게 몰기로 한 반격은 그 적이 없으면 뜻이 없어요
    if (t?.fx.some((f) => f.k === "counter" && f.pick)) t = { ...t, fx: t.fx.filter((f) => !(f.k === "counter" && f.pick)) };
    if (t && t !== s) put(b, id, t);
  }
};

/* ── 라운드의 결과 ── */

/** 맞을 때 쓰이는 효과 */
const GUARDS: ReadonlySet<string> = new Set(["def", "dodge", "dmg_cut", "taunt", "cover", "counter"]);
function resolve(b: Board, kit0: Kit, run: Run, timeout: boolean): void {
  const w = run.wait as BattleWait;
  if (w.spar) return resolveSpar(b, kit0, run, timeout);
  const kit = inBattle(kit0, w);
  const L: BLine[] = [];
  const add: Add = (t, c) => void L.push({ t, ...(c ? { c } : {}) });
  const turn = fighters(w);
  const mu = w.mut && !w.mut.out ? w.mut.id : null;
  w.taken ??= {};
  const r: Round = { b, kit, foes: w.foes, full: set(kit).log === "full", add, hits: new Map(), got: new Map(), back: new Set(), casts: [], taken: w.taken, put: (id, s) => put(b, id, s), name: (id) => nameOf(b, id), fighters: () => fighters(w) };
  // 이 라운드의 턴에 줄어들 것 — 전투의 "N턴" = 그 효과가 쓰이는 차례 N번(D11-W8-1b 12장): 내 행동에 쓰이는 것은 내 차례 바로 앞에, 맞을 때 쓰이는 것(도발 · 방어 …)은 적의 차례 바로 앞에 걸려 있던 것만 줄어요
  const marks = new Map([...turn, ...(mu ? [mu] : [])].map((id) => [id, turnMarks(b.sheets.get(id)!)]));
  const foeM = new Map(w.foes.map((f) => [f.id, foeMarks(f, kit, "start")]));
  const late = new Set(timeout ? [...marks.keys()].filter((c) => !w.acts[c]) : []);
  r.late = late;
  const blk = blockOf(run, w.block) as Blk | undefined;
  // 체력 0 = 그 자리에서 사망(같은 라운드에 부활시킬 수 있게 바로) · 방의 사망 줄은 카드 뒤에
  const fallNow = () => {
    for (const id of askers(w)) {
      const got = fallOne(b, kit, id);
      for (const t of got.lines) add(t, "wn"); // 변이 · 광기 증상 · 수치 도달 문구(W8-②-나)
      if (!got.died) continue;
      if (id !== mu) w.out[id] = "dead";
      add(FT.line.dead(nameOf(b, id)), "wn");
    }
    if (mu && mirror(b, w).freed) add(BDT.fight.freed(nameOf(b, mu)), "ok");
  };
  const backNow = () => { for (const id of rejoin(b, w)) r.back.add(id); };
  const joined = new Set<string>(); // 협동 스킬로 차례를 쓴 사람들(모둠의 첫 차례에 한꺼번에)
  for (const id of turn) {
    if (w.out[id] || r.back.has(id)) continue;
    // 협동 스킬에 같이한 사람은 그때를 자기 차례로 세요 — 방금 걸린 효과가 이 라운드에 줄지 않게
    if (!joined.has(id)) marks.set(id, turnMarks(b.sheets.get(id)!));
    const n = nameOf(b, id);
    const a = w.acts[id];
    if (joined.has(id)) void 0;
    else if (!a) add(FT.line.late(n, set(kit).miss === "hit"));
    else if (stunned(b.sheets.get(id)!, "battle", kit)) add(FT.line.stun(n));
    else if (a.t === "flee") {
      if (flee(b, kit, dcOf(w, blk), id, r.full, add)) { w.out[id] = "fled"; continue; } // 빠져나가면 펫도 같이
    } else if (a.t === "item") item(r, kit0, w, id, a);
    else if (a.t === "skill") skill(r, kit0, w, id, a);
    else if (a.t === "coop") {
      for (const c of a.with) if (w.acts[c]?.t === "coop" && !joined.has(c) && !w.out[c] && b.sheets.get(c)?.alive) marks.set(c, turnMarks(b.sheets.get(c)!));
      coop(r, kit0, w, id, a, joined);
    } else if (a.t === "yield") void 0; // 대련에서만(낼 때 막아요)
    else if (a.t === "heal") {
      const got = b.sheets.get(a.to) && !w.out[a.to] ? heal(b.sheets, id, a.to, a.k, a.lv, kit) : null;
      if (!got?.ok) add(FT.line.healNo(n, got?.why === "heal_none"));
      else {
        put(b, a.to, got.to);
        if (a.to !== id) put(b, id, got.me);
        add(got.text, "ok");
        for (const t of bondLines(bondHeal(b.sheets, kit, id, got.changes), (x) => nameOf(b, x), kit)) add(t, "ok");
      }
    } else strike(r, id, a);
    backNow();
    petTurn(r, id, a?.t === "hit" || a?.t === "gun" ? a.foe : (a?.t === "skill" || a?.t === "item" || a?.t === "coop" ? (a.foes?.[0] ?? null) : null));
    fallNow();
  }
  // 적의 차례
  for (const id of turn) marks.set(id, [...marks.get(id)!.filter((m) => !b.sheets.get(id)!.fx.some((f) => f.id === m && GUARDS.has(f.k))), ...b.sheets.get(id)!.fx.flatMap((f) => (f.ends === "turn" && GUARDS.has(f.k) ? [f.id] : []))]);
  for (const f of w.foes) foeM.get(f.id)!.push(...foeMarks(f, kit, "turn"));
  for (const f of alive(w)) {
    if (f.ch) {
      // 변이한 캐릭터의 차례 — 맞을 때 쓰이는 것은 라운드의 처음부터, 내 행동에 쓰이는 것은 지금부터 세요(우리 편과 거꾸로)
      const s = b.sheets.get(f.ch)!;
      const guard = new Set(s.fx.flatMap((x) => (GUARDS.has(x.k) ? [x.id] : [])));
      marks.set(f.ch, [...marks.get(f.ch)!.filter((m) => guard.has(m)), ...turnMarks(s).filter((m) => !guard.has(m))]);
      if (mutTurn(r, kit0, w, dcOf(w, blk))) { w.mut!.out = "fled"; f.off = true; }
      backNow();
      fallNow();
      continue;
    }
    if (foeStunned(f, kit)) { add(FT.foe.stun(f.n)); continue; }
    const say = f.d.atkT.length ? f.d.atkT[kit.roll(1, f.d.atkT.length) - 1]! : "";
    for (let i = 0; i < foeTimes(f, kit); i++) {
      if (!foeHits(r, f, late, (id) => foeOn(b, kit, foeFx(f.d.hitE, kit), id, fighters(w), f.d.n), i === 0 ? say : "")) break;
      fallNow();
    }
    special(r, w, f);
    fallNow();
  }
  counters(r);
  if (mu && !w.mut!.out) counters({ ...r, foes: sideOf(b, kit, w).foes, as: w.foes[0]!.id, fighters: () => [mu] });
  if (mu) fallNow();
  // 라운드의 끝 — 적에게 걸린 것 → 우리 편의 한 턴(상태이상 → 게이지 → 펫의 배고픔 → 장소 "턴마다" → 남은 턴)
  for (const f of w.foes) {
    const was = f.hp;
    if (was > 0) for (const t of foeEnd(f, kit, foeM.get(f.id) ?? [])) add(t);
    if (was > 0 && f.hp === 0) add(FT.line.foeDead(f.n, f.d.dieT), "ok");
  }
  for (const id of [...turn, ...(mu ? [mu] : [])]) {
    if (w.out[id] === "dead" || r.back.has(id) || !b.sheets.get(id)!.alive) continue;
    const m = marks.get(id)!;
    let s = turnStart(b.sheets.get(id)!, kit, m);
    if (!falls(s, kit)) {
      put(b, id, s);
      const t = placeTurn(b, kit, id);
      if (t) add(t);
      s = passTurn(b.sheets.get(id)!, kit, m);
    }
    const said = takeAil(s);
    if (said.text) add(AT.line(nameOf(b, id), said.text), "wn");
    put(b, id, said.s);
  }
  fallNow();
  for (const id of syncPets(kit0, b.sheets)) b.out.faced.add(id);
  const last = !alive(w).length || !fighters(w).length;
  const fresh = pageDone(b, kit0, run, w, r.casts, last);
  if (last) return close(b, kit0, run, w, blk, L, fresh);
  nextRound(b, kit0, run, w, L);
}

/* ── 카드 넘기기(대련도 같이 써요 — spar.ts) ── */

/** 앞 카드는 끝난 모습으로 → 쓴 스킬(전투 밖과 같은 카드 · 쓴 차례로) → 결과가 든 새 카드. 마지막 라운드는 스킬을 썼을 때만 카드를 새로 띄워요(true — 결과가 스킬보다 위에 나오지 않게) */
function pageDone(b: Board, kit: Kit, run: Run, w: BattleWait, casts: readonly SkillCard[], last: boolean): boolean {
  w.acts = {};
  w.seq = [];
  const fresh = !last || casts.length > 0;
  if (fresh) fix(b, kit, run, w, "done");
  for (const c of casts) emit(b, kit, { room: b.room, kind: "skill", scope: "room", to: [], by: null, name: "", text: skillText(c), card: c });
  deadLines(b, kit);
  return fresh;
}
/** 이 라운드의 카드를 띄우고 시간을 재요 */
export function openRound(b: Board, kit: Kit, run: Run, w: BattleWait): void {
  w.ends = kit.now + set(kit).turn * 60_000;
  w.card = emit(b, kit, { room: b.room, kind: "battle", scope: "room", to: [], by: null, name: "", text: textOf(b, w), card: card(b, kit, run, w, "wait", w.prev, []) }).id;
  b.out.runChanged = true;
  run.bound = askers(w);
  b.out.notes.push({ kind: "w_battle", to: "room", chars: askers(w) });
}
function nextRound(b: Board, kit: Kit, run: Run, w: BattleWait, L: BLine[]): void {
  w.round++;
  w.prev = L;
  openRound(b, kit, run, w);
}
/** 끝난 카드 */
function overCard(b: Board, kit: Kit, run: Run, w: BattleWait, L: BLine[], end: BattleCard["end"], fresh: boolean): void {
  if (fresh) w.card = emit(b, kit, { room: b.room, kind: "battle", scope: "room", to: [], by: null, name: "", text: textOf(b, w), card: card(b, kit, run, w, "over", [], L, end) }).id;
  else fix(b, kit, run, w, "over", { res: L, end });
}
/** 한 라운드의 결과(L 줄 · casts 쓴 스킬의 카드) */
export type Page = { L: BLine[]; casts: SkillCard[] };
export function turnPage(b: Board, kit: Kit, run: Run, w: BattleWait, x: Page, last: boolean): void {
  const fresh = pageDone(b, kit, run, w, x.casts, last);
  if (!last) return nextRound(b, kit, run, w, x.L);
  w.ends = null;
  overCard(b, kit, run, w, x.L, "", fresh);
}

/** 도주 판정의 스탯 · 성공수치 — 추적자와의 전투면 그 추적자의 것으로(D11 10장) */
const dcOf = (w: BattleWait, blk: Blk | undefined) => (w.tk ? fleeOf(w.tk) : { stat: blk?.v.fstat ?? "", dc: blk?.v.fdc ?? 0 });
/** 도주 — 스탯 + 도주 주사위 + 보너스 ≥ 성공수치("주사위만"이면 스탯과 그 스탯의 판정 보너스는 빼요 · 28 문서 8-14). 성공한 사람만 빠져요(추적자의 도주 판정 카드도 이 함수로 — hunt.ts) */
export function flee(b: Board, kit: Kit, by: { stat: string; dc: number }, id: string, full: boolean, add: Add): boolean {
  const s = b.sheets.get(id)!;
  const st = fleePick(kit.rules, set(kit).flee, by.stat);
  const die = dieOf(b.roll, "flee", null);
  const sv = st ? scoreOf(s, kit, st.k, st.id) : 0;
  const plus = sumOf(s, kit, "roll_flee").n + (st ? sumOf(s, kit, "roll_stat", st.id).n : 0);
  const dc = by.dc;
  const rig = rigRoll(kit, { who: nameOf(b, id), label: RG.flee(st?.n ?? ""), dc, die, plus: sv + plus, crit: null }, [kit.roll(die.n, die.m)]);
  const d = rig.dice.reduce((a, x) => a + x, 0);
  const spent = spendNext(s, kit, "roll_flee");
  put(b, id, st ? spendNext(spent, kit, "roll_stat", st.id) : spent);
  const ok = rig.forced ? told(b, kit, rig.forced) === "ok" : sv + d + plus >= dc;
  add(FT.line.flee(nameOf(b, id), `${st ? `${st.n} ${sv} + ` : ""}${dieText(die)} (${d})${plus ? ` + ${plus}` : ""} = ${sv + d + plus}`, dc, ok, full), ok ? "ok" : undefined);
  return ok;
}
/* ── 끝 ── */

/** 이기면 / 지면 / 도주하면 — 남은 사람이 없을 때 도주에 성공한 사람이 하나라도 있으면 "도주하면"(확정 2026-12-25 · D11-W8-1 1장 ⑨) */
function close(b: Board, kit: Kit, run: Run, w: BattleWait, blk: Blk | undefined, L: BLine[], fresh = false): void {
  const k = w.mut?.out === "fled" ? "flee" : !alive(w).length ? "win" : Object.values(w.out).includes("fled") ? "flee" : "lose";
  w.ends = null;
  L.push(...rewards(b, kit, w, k));
  overCard(b, kit, run, w, L, k, fresh);
  over(b, w);
  run.wait = null;
  run.bound = [];
  // 누른 사람이 전투 중에 방을 떠났거나, 사망했는데 남은 사람이 있으면 — 남은 사람이 이어 가요(누른 캐릭터 없는 흐름). 모두 사망이면 그대로 두어 다음 기다림에서 저절로 끝나요
  const p = run.presser && b.chars.find((c) => c.id === run.presser);
  const revived = k === "lose" && !blk?.br.some((x) => x.k === "lose" && x.ch.length) && set(kit).wipe === "faint";
  if (run.presser && (!p || (!p.alive && !revived && actors(b).length > 0))) run.presser = null;
  b.out.runChanged = true;
  // "지면" 갈래가 비어 있으면 세계 설정 "전멸하면"(D11 2장 ①)
  // 추적자와의 전투면 방의 자리를 먼저(쉬는 굴림 · 따라붙음) — 되살아난 사람은 추적자의 "끌려감"이면 그곳에서 깨어나요
  if (w.tk) huntEnd(b, kit, w.tk, k);
  if (revived) wake(b, kit, run, w);
  enter(run, k);
  go(b, kit);
}
/**
 * 전투의 끝을 본 사람에게(W8-①-나 · D11-W8-1b 6장) — 이기거나 진 전투만(도주한 사람 · 결과 없이 끝난 전투는 없음).
 * 같이 싸운 사람끼리 유대 · 함께 싸운 펫의 성장 · 이긴 전투면 퀘스트 "처치"(막타와 상관없이 남은 사람 모두에게 그 수만큼)
 */
function rewards(b: Board, kit: Kit, w: BattleWait, k: "win" | "lose" | "flee"): BLine[] {
  if (k === "flee") return [];
  const who = w.who.filter((id) => b.sheets.has(id) && (k === "win" ? !w.out[id] : w.out[id] === "dead"));
  const out: BLine[] = [];
  // 유대: 같이 싸움(세계 설정) + 이긴 적의 "보상 유대"
  const up = kit.bond?.on ? kit.bond.set.upBat + (k === "win" ? w.foes.reduce((a, f) => a + (f.d.rewB ?? 0), 0) : 0) : 0;
  if (up && who.length > 1) for (const c of bondAll(b.sheets, kit, who, up)) if (c.stage || c.open.length) out.push({ t: bondLine(c, (id) => nameOf(b, id), kit), c: "ok" });
  if (k !== "win") return out;
  const kills = new Map<string, number>();
  for (const f of w.foes) if (!f.ch) kills.set(f.d.id, (kills.get(f.d.id) ?? 0) + 1);
  for (const id of who) {
    const s = b.sheets.get(id)!;
    const grew = set(kit).pet ? withPet(s, kit) : null;
    if (grew?.up) out.push({ t: LV.line.up(grew.n, grew.up), c: "ok" });
    let t = markKill(grew?.s ?? s, kit, kills);
    // 도감(W10-①-가) — 물리친 수(추적자와의 싸움이면 추적자를 한 번) · 적의 보상 정보(적 종류마다 · 이미 알면 그대로)
    for (const [k, x, n] of w.tk ? ([["tracker", w.tk.id, 1]] as const) : [...kills].map(([x, n]) => ["enemy", x, n] as const)) t = metFoe(t, kit, k, x, n);
    for (const x of new Set(w.foes.flatMap((f) => (f.d.rewInfo ? [f.d.rewInfo] : [])))) { const info = kit.dex?.info(x); t = (info && gainInfo(t, kit, info)) ?? t; }
    if (t !== s) put(b, id, t);
  }
  for (const id of who) out.push(...dropsFor(b, kit, w, id));
  return out;
}
/**
 * 적의 드롭(W8-②-가 · D11 2장 ④ · 8-4) — 끝까지 남은 산 사람마다, 처치한 적마다, 줄마다 따로 굴려요. 분류 전체 = 그 분류의 아이템 가운데 하나(희귀도 가중치 — 뽑기와 같은 셈).
 * 가방이 가득 차면 나머지는 〈받을 것〉에(그 사람에게만 한 줄).
 */
function dropsFor(b: Board, kit: Kit, w: BattleWait, id: string): BLine[] {
  const got = new Map<string, { it: ItemDef; n: number }>();
  let coin = 0;
  for (const f of w.foes)
    for (const d of f.d.drops ?? []) {
      if (d.pct < 100 && kit.roll(1, 100) > d.pct) continue;
      const it = d.kind === "coin" ? undefined : d.kind === "item" ? (kit.hides?.(d.ref) ? undefined : kit.item(d.ref)) : oneOfCat(kit, d.ref);
      if (d.kind !== "coin" && !it) continue; // 없는 · 숨긴 아이템 · 빈 분류
      const n = d.min === d.max ? d.min : d.min - 1 + kit.roll(1, d.max - d.min + 1);
      if (it) got.set(it.id, { it, n: (got.get(it.id)?.n ?? 0) + n });
      else coin += n;
    }
  const what: string[] = [];
  const kept: string[] = [];
  for (const { it, n } of got.values()) {
    const x = grant(b.sheets.get(id)!, it, n, kit, "drop");
    put(b, id, x.s);
    what.push(HT.line.item(it.n, n));
    if (x.kept) kept.push(HT.line.item(it.n, x.kept));
  }
  if (coin) {
    const s = b.sheets.get(id)!;
    put(b, id, { ...s, money: Math.min(BAG.moneyMax, s.money + coin) });
    what.push(HT.line.coin(coin, b.coin));
  }
  if (kept.length) sys1(b, kit, "chars", HT.line.kept(nameOf(b, id), kept.join(" · ")), [id]);
  return what.length ? [{ t: HT.line.drop(nameOf(b, id), what.join(" · ")), c: "ok" }] : [];
}
/** 정한 장소에서 깨어나요 — 이 전투에서 사망한 캐릭터를 되살리고 방째 옮겨요 */
function wake(b: Board, kit: Kit, run: Run, w: BattleWait): void {
  const ids = w.who.filter((id) => w.out[id] === "dead" && b.sheets.get(id) && b.chars.some((c) => c.id === id));
  if (!ids.length) return;
  const { wipeHp, wipeTo } = set(kit);
  for (const id of ids) {
    const s = b.sheets.get(id)!;
    put(b, id, rise(s, kit, wipeHp));
    wakeOne(b, id);
  }
  // 지역을 골랐으면 그 처음 장소로([이동]과 같게)
  const got = (w.tk?.fail === "drag" ? b.places.get(w.tk.fPl) : undefined) ?? b.places.get(wipeTo);
  const to = got?.isArea ? startOf(got, b.places) : got;
  if (!to) gmNote(b, kit, run, w.block, FT.gm.wipe);
  sys1(b, kit, "room", FT.wake(ids.map((id) => nameOf(b, id)).join(" · "), to?.name ?? "", wipeHp));
  // 변이 전투는 이 방의 몇 명만 싸운 것이라, 쓰러진 사람만 그곳으로 옮겨요(W8-②-나)
  if (to && b.place !== to.id) moveChars(b, kit, run, w.block, to, w.mut ? ids : b.chars.filter((c) => c.alive).map((c) => c.id));
  if (w.tk?.fail === "ail") punish(b, kit, run, w.block, w.tk, ids); // 피해는 이미 쓰러진 것으로 셈해요
}

/* ── 내 행동 줄(그 캐릭터의 주인에게만) ── */

/** 행동 줄에 보일 것 — 계산식의 재료 · 총과 탄환 · 전투에서 쓸 수 있는 물건 · 회복 · 도주. 고른 행동도 여기로만 가요 */
export function battleMine(b: Board, kit0: Kit, chars: readonly string[]): BattleView | null {
  const run = b.run;
  const w = run?.wait;
  if (!run || w?.t !== "battle") return null;
  const kit = inBattle(kit0, w);
  const c = combatStats(kit);
  const blk = blockOf(run, w.block) as Blk | undefined;
  const die = dieOf(b.roll, "battle", null);
  // 변이한 캐릭터의 행동 줄에는 상대편 캐릭터들이 적으로 나와요(W8-②-나)
  const side = w.mut && chars.includes(w.mut.id) ? sideOf(b, kit, w) : null;
  const eye = (id: string) => (w.spar ? sparSide(b, kit0, w, id) : null);
  const muts = w.spar ? [] : b.chars.filter((x) => x.owner !== null && aimFits(b.sheets.get(x.id), "mut")).map((x) => ({ id: x.id, n: x.name }));
  return {
    card: w.card, block: w.block, round: w.round, paused: w.left !== null, foes: alive(w).map((f) => ({ id: f.id, n: f.n })), who: fighters(w).map((id) => ({ id, n: nameOf(b, id) })), downs: w.spar ? [] : downs(b).map((c) => ({ id: c.id, n: c.name })), ...(muts.length ? { muts } : {}), ...(w.spar ? { spar: { real: !w.spar.v } } : {}),
    mine: [...w.who, ...(w.mut ? [w.mut.id] : [])].filter((id) => chars.includes(id)).flatMap((id): BattleMine[] => {
      // 대련이면 그 사람의 쪽에서 본 판으로 — 상대가 적 줄이에요(가상 체력이면 사본의 체력 · 효과 · W8-③-나)
      const sp = eye(id);
      const [B, K, W] = sp ? ([sp.b, inBattle(sp.kit, sp.w), sp.w] as const) : ([b, kit, w] as const);
      const s = B.sheets.get(id);
      if (!s) return [];
      const mu = id === W.mut?.id;
      const arm = weaponOf(s, K);
      const st = c.stat(arm?.a || set(K).atk);
      const atk = sumOf(s, K, "atk");
      const gun = gunOf(s, K);
      const fst = fleePick(K.rules, set(K).flee, dcOf(W, blk).stat);
      const pct = (set(K).crHow === "range" ? 0 : set(K).crPct) + sumOf(s, K, "crit_rate").p;
      const p = String(Math.round(pct * 10) / 10);
      const cr = set(K).crHow === "pct" ? FT.act.crit.pct(p) : pct > 0 ? FT.act.crit.both(p) : FT.act.crit.range;
      return [{
        id, n: s.name, act: W.acts[id] ?? null, out: (mu ? (W.mut!.out === "free" ? "gone" : W.mut!.out) : W.out[id]) ?? null, ...((mu && side) || sp ? { side: { foes: (sp ? W : side!).foes.map((f) => ({ id: f.id, n: f.n })), who: [{ id, n: s.name }] } } : {}), weapon: arm?.n ?? "",
        atk: `${st.n} ${scoreOf(s, K, st.k, st.id)} + ${dieText(die)}${atk.n ? ` ${atk.n > 0 ? "+" : "−"} ${Math.abs(atk.n)}` : ""}${atk.p ? ` (${atk.p > 0 ? "+" : "−"}${Math.abs(atk.p)}%)` : ""}`, crit: cr,
        gun: gun ? { n: gun.n, hit: gun.gun!.hit, ammo: ammoOf(s, gun, K).map((x) => ({ id: x.it.id, n: x.it.n, c: x.c, dmg: x.it.ammo!.dmg })) } : null,
        items: set(K).item ? s.bag.flatMap((r) => { const it = r.slot === null ? K.item(r.item) : undefined; return it && !flagItem(it, r.grade) && usableWhy(s, r.id, K) === null ? [{ row: r.id, n: it.n, c: r.n - (s.held[r.id] ?? 0), aim: needsTarget(it, r.grade), ...(aimsOf(effectsOf(it, r.grade)) > 1 ? { aims: aimsOf(effectsOf(it, r.grade)) } : {}), ...(revives(effectsOf(it, r.grade)) ? { back: true } : {}), ...(aimAt(effectsOf(it, r.grade)) === "mut" ? { mut: true as const } : {}), ...(foeAims(effectsOf(it, r.grade)) ? { foes: foeAims(effectsOf(it, r.grade)) } : {}) }] : []; }) : null,
        skills: (K.skills?.(id) ?? []).flatMap((d) => {
          const eff = effOf(d, K);
          // 늘 붙어 있는 것 · 효과를 아직 안 붙인 것은 누를 것이 없어서 빼요
          if (!eff.length || staysOn(eff)) return [];
          const used = usedOf(B, K, W, id, d);
          return [{ id: d.id, n: d.n, aims: skillAims(eff), back: revives(eff), ...(aimAt(eff) === "mut" ? { mut: true as const } : {}), foes: foeAims(eff), why: skillWhy(d, s, used, K), used, pic: d.pic }];
        }),
        heals: healsNow(K).map((h) => ({ k: h.k, n: h.n, statN: h.statN, sv: scoreOf(s, K, h.statK, h.stat), dice: h.dice, ...(h.pair ? { to: mu ? [] : fighters(W).filter((c) => healFits(h, id, c, K)) } : {}) })), healCnt: healCnt(s, K),
        coops: mu || W.out[id] ? [] : coopsFor(B, K, W, s), calls: mu ? [] : callsFor(B, K, W, id),
        flee: { stat: fst?.n ?? "", sv: sumOf(s, K, "roll_flee").n + (fst ? scoreOf(s, K, fst.k, fst.id) + sumOf(s, K, "roll_stat", fst.id).n : 0), die: dieText(dieOf(B.roll, "flee", null)), dc: dcOf(W, blk).dc },
      }];
    }),
  };
}
