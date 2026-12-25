/**
 * 전투(W8-① · D6b 9장 · D11 8-1 · D11-W0-4 5장 · 기획서 8장 · 28 문서 8-4) — run.ts의 판 위에서 도는 기다리는 블록이에요(투표 · 퍼즐과 같은 방식).
 *
 * - 전투의 모든 것은 흐름 줄의 "기다림" 안에 있어요(적의 남은 체력 · 낸 행동 · 남은 시간). 끝나면 사라져요. 캐릭터가 깎인 값은 진짜 값 하나에 바로.
 * - **마지막 사람이 내는 순간 바로 결과**(볼 때 계산으로 시간 끝도) — 라운드마다 한 번. 결과 줄은 다음 라운드 카드 맨 위에, 마지막 라운드만 자기 카드에.
 * - 결과가 나기 전에는 누가 냈나("냈어요")만 카드에 실어요. 무엇을 냈나는 그 사람에게만(GM에게도 안 가요 — P4).
 * - 총: 쏘기 · 타격은 스탯 · 크리티컬 · 공격 버프와 상관없이 정해진 피해값만. 탄환은 **결과가 날 때** 한 발 줄어요(빗나가도) — 확정 2026-12-25 · D11-W8-1 1장.
 */
import { combatStats, type BattleAct, type BattleCard, type BattleMine, type BattleView, type BLine } from "../battleCard";
import type { EnemyDef } from "../enemies";
import { atkText } from "../enemies";
import { BARS } from "../keys";
import { BATTLE } from "../limits";
import { dieOf, dieText } from "../rollRules";
import { FT, dmgMax, dmgText } from "../textBattle";
import { amountOf, applyEffects, effectLater, moveBar } from "./apply";
import { effectsOf, flagItem, needsTarget, useItem as spend, useWhy as usableWhy } from "./bag";
import type { Block } from "./blocks";
import { falls, reap } from "./death";
import { changeText, dayEnd, rollAmt } from "./happen";
import { heal, healsNow } from "./heal";
import { moveChars } from "./move";
import { startOf } from "./places";
import { ammoOf, gunOf } from "./gun";
import { takeOpen } from "./quest";
import { actors, blockOf, bump, countOf, emit, enter, gmNote, go, next, sys1, voidRun, type Board, type Run, type RunRes } from "./run";
import { endOf, passTurn, scoreOf, spendNext, stunned, sumOf, turnMarks } from "./sheet";
import type { Amt, Effect, Kit, Sheet } from "./types";
import { validEffect } from "./valid";

export type FoeRow = { id: string; n: string; hp: number; d: EnemyDef };
/** left = 일시정지한 동안의 남은 시간(밀리초 · 도는 중이면 null) · out = 이 전투에서 빠진 사람(도주 · 사망 · 방을 떠남) */
export type BattleWait = { t: "battle"; block: string; card: string; round: number; foes: FoeRow[]; who: string[]; acts: Record<string, BattleAct>; out: Record<string, "fled" | "dead" | "gone">; ends: number | null; left: number | null; /** 앞 라운드의 결과(이 카드 맨 위에 그대로 — 카드를 고칠 때 다시 실어요) */ prev: BLine[] };
type Blk = Extract<Block, { t: "battle" }>;

const nameOf = (b: Board, id: string) => b.chars.find((c) => c.id === id)?.name ?? b.sheets.get(id)?.name ?? "";
const set = (kit: Kit) => kit.fight!.set;
/** 아직 싸우는 사람 */
const fighters = (w: BattleWait): string[] => w.who.filter((c) => !w.out[c]);
const alive = (w: BattleWait): FoeRow[] => w.foes.filter((f) => f.hp > 0);
const inBattle = (kit: Kit): Kit => ({ ...kit, battle: true });

/* ── 카드 ── */

function card(b: Board, kit: Kit, run: Run, w: BattleWait, st: BattleCard["st"], prev: BLine[], res: BLine[], end: BattleCard["end"] = ""): BattleCard {
  return {
    v: 1, t: "battle", run: run.id, block: w.block, round: w.round, st, ends: w.ends === null ? null : new Date(w.ends).toISOString(), left: w.left,
    foes: w.foes.map((f) => ({ id: f.id, n: f.n, pic: f.d.pic, hp: f.hp, max: f.d.hp, atk: atkText(f.d.atk), atkN: f.d.atkN })),
    party: w.who.map((id) => {
      const s = b.sheets.get(id);
      return { id, n: nameOf(b, id), st: w.out[id] ?? (w.acts[id] ? "in" : "think"), bars: s ? BARS.filter((k) => kit.rules.bars[k].on).map((k) => ({ k, n: kit.rules.bars[k].n, v: s.bars[k] })) : [] };
    }),
    prev, res, end,
  };
}
/** 줄의 글 — 적의 이름과 수("좀비 ×2 · 거인" · 쓰러진 것도 그대로) */
const textOf = (w: BattleWait) => FT.text(w.round, FT.foes([...new Set(w.foes.map((f) => f.d.n))].map((n) => ({ n, c: w.foes.filter((f) => f.d.n === n).length }))));
function fix(b: Board, kit: Kit, run: Run, w: BattleWait, st: BattleCard["st"], o: { res?: BLine[]; end?: BattleCard["end"] } = {}): void {
  // 도주 · 사망한 사람은 다른 방에서 움직일 수 있게 풀려요(D6b 8-3)
  run.bound = fighters(w);
  b.out.fixes.push({ room: b.room, id: w.card, card: card(b, kit, run, w, st, w.prev, o.res ?? [], o.end), text: textOf(w) });
  b.out.runChanged = true;
}

/* ── 시작 ── */

export function startBattle(b: Board, kit: Kit, run: Run, blk: Blk): void {
  const skip = (t: string) => { gmNote(b, kit, run, blk.id, t); next(run); };
  if (!b.sys.battle || !kit.fight) return skip(FT.gm.off);
  if (!kit.rules.bars.hp.on) return skip(FT.gm.hp);
  const foes: FoeRow[] = [];
  let gone = false;
  for (const x of blk.v.foes) {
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
  if (!foes.length) return skip(FT.gm.none);
  if (gone) gmNote(b, kit, run, blk.id, FT.gm.gone);
  // 싸우는 사람 = 그 순간 이 방에 든, 다른 방에 안 묶인 살아 있는 캐릭터 모두(D6b 8-3 "참가자")
  const who = actors(b).filter((c) => b.sheets.get(c.id)?.alive).map((c) => c.id);
  if (!who.length) return skip(FT.gm.alone);
  const say = (t: string) => { if (t) emit(b, kit, { room: b.room, kind: "acct", scope: "room", to: [], by: "acct", name: b.sysName, text: t, rich: [{ t }] }); };
  say(blk.v.intro);
  for (const d of new Map(foes.map((f) => [f.d.id, f.d])).values()) say(d.inT);
  const w: BattleWait = { t: "battle", block: blk.id, card: "", round: 1, foes, who, acts: {}, out: {}, ends: kit.now + set(kit).turn * 60_000, left: null, prev: [] };
  const prev = meet(b, kit, w);
  run.wait = w;
  run.bound = [...who];
  b.out.runChanged = true;
  if (reap(b, kit)) mark(b, w);
  if (!fighters(w).length) {
    w.card = emit(b, kit, { room: b.room, kind: "battle", scope: "room", to: [], by: null, name: "", text: textOf(w), card: card(b, kit, run, w, "wait", prev, []) }).id;
    return close(b, kit, run, w, blk, prev);
  }
  w.prev = prev;
  w.card = emit(b, kit, { room: b.room, kind: "battle", scope: "room", to: [], by: null, name: "", text: textOf(w), card: card(b, kit, run, w, "wait", prev, []) }).id;
  run.bound = fighters(w);
  b.out.notes.push({ kind: "w_battle", to: "room", chars: fighters(w) });
}
/** 적이 가진 효과 가운데 지금 걸 수 있는 것(상태이상 걸기는 상태이상이 생기는 W8-①-나부터) */
function foeFx(list: readonly unknown[], kit: Kit): Effect[] {
  const w = { stats: kit.rules.stats, traits: kit.rules.traits, bars: kit.rules.bars };
  return list.flatMap((e) => { const got = validEffect(e, { ctx: "enemy" }, w); return got.ok && !effectLater({ ...got.value, tg: "me" }) ? [got.value] : []; });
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
export const meetKey = (enemy: string, char: string): string => `m:${enemy}:c:${char}`;
/** 적의 효과를 우리 편에게 — 줄마다 확률. 돌려주는 것 = 바뀐 것의 글 */
function foeOn(b: Board, kit: Kit, list: readonly Effect[], to: string, all: readonly string[], from: string): string {
  const texts: string[] = [];
  for (const e of list) {
    if ((e.pct ?? 100) < 100 && kit.roll(1, 100) > (e.pct ?? 100)) continue;
    const who = e.tg === "room" ? all : [to];
    for (const id of who) {
      if (!b.sheets.get(id)?.alive) continue;
      const got = applyEffects([{ ...e, tg: "me" }], b.sheets, { me: id, pick: null, room: [id] }, { ctx: "enemy", from, ref: null }, kit, dayEnd(kit.now, kit.dayH));
      if (!got.changes.length) continue;
      put(b, id, got.all.get(id)!);
      const t = changeText(got.changes, kit);
      if (t) texts.push(who.length > 1 ? `${nameOf(b, id)} ${t}` : t);
    }
  }
  return texts.join(" · ");
}
function put(b: Board, id: string, s: Sheet): void {
  b.sheets.set(id, s);
  b.out.turned.add(id);
}
/** 판의 사람과 전투의 사람을 맞춰요 — 바뀌었으면 true */
function mark(b: Board, w: BattleWait): boolean {
  let any = false;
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
  if (!char || !fighters(w).includes(char)) return { ok: false, why: "not_yours" };
  if (w.round !== round) return { ok: false, why: "late" };
  if (w.left !== null) return { ok: false, why: "paused" };
  const why = actWhy(b, inBattle(kit), w, b.sheets.get(char)!, act);
  if (why) return { ok: false, why };
  w.acts[char] = act;
  b.out.runChanged = true;
  if (fighters(w).every((c) => w.acts[c])) resolve(b, kit, run, false);
  else fix(b, kit, run, w, "wait");
  return { ok: true };
}
/** 그 행동을 낼 수 없는 까닭 — 결과가 날 때 다시 봐요(그사이 물건이 없어졌을 수 있어서) */
function actWhy(b: Board, kit: Kit, w: BattleWait, s: Sheet, a: BattleAct): "bad_pick" | "item_gone" | "item_no" | null {
  if ((a.t === "hit" || a.t === "gun") && a.foe !== null && !alive(w).some((f) => f.id === a.foe)) return "bad_pick";
  const here = (id: string) => fighters(w).includes(id);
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
      return needsTarget(it, row.grade) ? (a.to !== null && here(a.to) ? null : "bad_pick") : null;
    }
    case "heal":
      return healsNow(kit).some((h) => h.k === a.k && a.lv >= 0 && a.lv < h.dice.length) && here(a.to) ? null : "bad_pick";
    case "flee":
      return null;
  }
}
/** GM의 일시정지 — 남은 시간을 들고 멈춰요. 다시 시작하면 그 자리에서(낸 행동은 그대로 · 다 내 둔 채였으면 바로 결과) */
function pauseBattle(b: Board, kit: Kit, run: Run, on: boolean): RunRes {
  const w = run.wait as BattleWait;
  if ((w.left !== null) === on) return { ok: false, why: "late" };
  if (on) {
    w.left = Math.max(0, (w.ends ?? kit.now) - kit.now);
    w.ends = null;
    sys1(b, kit, "room", FT.pause.on(w.round, w.left / 1000));
  } else {
    w.ends = kit.now + w.left!;
    w.left = null;
    sys1(b, kit, "room", FT.pause.off);
    // 멈춘 사이 안 낸 사람이 빠져서 다 낸 셈이면 바로 결과
    if (fighters(w).every((c) => w.acts[c])) return resolve(b, kit, run, false), { ok: true };
  }
  fix(b, kit, run, w, on ? "pause" : "wait");
  return { ok: true };
}
/** 볼 때 계산 — 빠진 사람 · 시간 끝 · 다 낸 셈이 됨. 바뀐 것이 있으면 true */
export function settleBattle(b: Board, kit: Kit, run: Run): boolean {
  const w = run.wait as BattleWait;
  const moved = mark(b, w);
  if (!fighters(w).length) {
    // 모두 방을 떠났으면(도주 · 사망 없이) 결과 없이 끝나요
    if (Object.values(w.out).every((x) => x === "gone")) return void voidRun(b, kit), true;
    close(b, kit, run, w, blockOf(run, w.block) as Blk | undefined, []);
    return true;
  }
  if (w.left === null) {
    if (w.ends !== null && w.ends <= kit.now) return resolve(b, kit, run, true), true;
    if (fighters(w).every((c) => w.acts[c])) return resolve(b, kit, run, false), true;
  }
  if (moved) fix(b, kit, run, w, w.left === null ? "wait" : "pause");
  return moved;
}
/** 결과 없이 끝날 때의 카드 — "이번 전투" 효과도 끝나요 */
export function voidBattle(b: Board, kit: Kit, run: Run): void {
  const w = run.wait as BattleWait;
  fix(b, kit, run, w, "void");
  over(b, w);
}
const over = (b: Board, w: BattleWait): void => { for (const id of w.who) { const s = b.sheets.get(id); const t = s && endOf(s, "bat"); if (t && t !== s) put(b, id, t); } };

/* ── 라운드의 결과 ── */

function resolve(b: Board, kit0: Kit, run: Run, timeout: boolean): void {
  const w = run.wait as BattleWait;
  const kit = inBattle(kit0);
  const full = set(kit).log === "full";
  const L: BLine[] = [];
  const add = (t: string, c?: BLine["c"]) => void L.push(c ? { t, c } : { t });
  const turn = fighters(w);
  // 이 라운드의 턴에 줄어들 것 — 라운드 중에 새로 걸린 것은 안 줄어요(진입의 턴과 같게)
  const marks = new Map(turn.map((id) => [id, turnMarks(b.sheets.get(id)!)]));
  const late = new Set(timeout ? turn.filter((c) => !w.acts[c]) : []);
  const fallNow = (id: string) => {
    const s = b.sheets.get(id)!;
    if (!falls(s, kit)) return;
    w.out[id] = "dead";
    add(FT.line.dead(nameOf(b, id)), "wn");
  };
  for (const id of turn) {
    if (w.out[id]) continue;
    const n = nameOf(b, id);
    const a = w.acts[id];
    if (!a) { add(FT.line.late(n, set(kit).miss === "hit")); continue; }
    if (stunned(b.sheets.get(id)!, "battle")) { add(FT.line.stun(n)); continue; }
    if (a.t === "flee") {
      if (flee(b, kit, blockOf(run, w.block) as Blk | undefined, id, full, add)) w.out[id] = "fled";
      continue;
    }
    if (a.t === "item") item(b, kit, w, id, a, add);
    else if (a.t === "heal") {
      const got = b.sheets.get(a.to) && !w.out[a.to] ? heal(b.sheets, id, a.to, a.k, a.lv, kit) : null;
      if (!got?.ok) add(FT.line.healNo(n));
      else { put(b, a.to, got.to); if (a.to !== id) put(b, id, got.me); add(got.text, "ok"); }
    } else strike(b, kit, w, id, a, full, add);
    for (const c of turn) if (!w.out[c]) fallNow(c);
  }
  // 적의 차례
  const hits = new Map<string, number>();
  for (const f of alive(w)) {
    const say = f.d.atkT.length ? f.d.atkT[kit.roll(1, f.d.atkT.length) - 1]! : "";
    for (let i = 0; i < f.d.atkN; i++) {
      const pool = fighters(w).filter((c) => (hits.get(c) ?? 0) < BATTLE.hits);
      if (!pool.length) break;
      const id = pool[kit.roll(1, pool.length) - 1]!;
      hits.set(id, (hits.get(id) ?? 0) + 1);
      if (i === 0 && say) add(`${f.n} — ${say}`);
      const s = b.sheets.get(id)!;
      const atk = Math.max(0, Math.round(amountOf({ parts: f.d.atk, min: null, max: null }, s, s, kit)));
      const bare = late.has(id) && set(kit).miss === "hit";
      const def = bare ? { v: 0, t: FT.line.noDef } : guard(b, kit, id);
      const dmg = Math.max(0, atk - def.v);
      let more = "";
      if (dmg) {
        put(b, id, moveBar(b.sheets.get(id)!, kit, "hp", -dmg).s);
        if (b.sheets.get(id)!.bars.hp > 0) more = foeOn(b, kit, foeFx(f.d.hitE, kit), id, fighters(w), f.d.n);
      }
      add(FT.line.foeHit(f.n, nameOf(b, id), atk, def.t, dmg, b.sheets.get(id)!.bars.hp, more, full), dmg ? "wn" : undefined);
      for (const c of fighters(w)) fallNow(c);
    }
    special(b, kit, w, f, add);
    for (const c of fighters(w)) fallNow(c);
  }
  // 라운드 한 번 = 한 턴
  for (const id of turn) { const s = b.sheets.get(id)!; if (!falls(s, kit)) put(b, id, passTurn(s, kit.item, marks.get(id))); }
  w.acts = {};
  if (!alive(w).length || !fighters(w).length) {
    reap(b, kit0);
    return close(b, kit0, run, w, blockOf(run, w.block) as Blk | undefined, L);
  }
  // 앞 카드는 끝난 모습으로(결과 줄은 다음 카드 맨 위에) → 새 카드
  fix(b, kit0, run, w, "done");
  reap(b, kit0);
  w.round++;
  w.ends = kit.now + set(kit).turn * 60_000;
  w.prev = L;
  w.card = emit(b, kit0, { room: b.room, kind: "battle", scope: "room", to: [], by: null, name: "", text: textOf(w), card: card(b, kit0, run, w, "wait", L, []) }).id;
  b.out.runChanged = true;
  run.bound = fighters(w);
  b.out.notes.push({ kind: "w_battle", to: "room", chars: fighters(w) });
}
type Add = (t: string, c?: BLine["c"]) => void;
const target = (w: BattleWait, kit: Kit, id: string | null): FoeRow => { const l = alive(w); return l.find((f) => f.id === id) ?? l[kit.roll(1, l.length) - 1]!; };

/** 도주 — 스탯 + 도주 주사위 + 보너스 ≥ 성공수치. 성공한 사람만 빠져요 */
function flee(b: Board, kit: Kit, blk: Blk | undefined, id: string, full: boolean, add: Add): boolean {
  const s = b.sheets.get(id)!;
  const st = combatStats(kit).stat(blk?.v.fstat ?? "");
  const die = dieOf(b.roll, "flee", null);
  const sv = scoreOf(s, kit, st.k, st.id);
  const plus = sumOf(s, kit, "roll_flee").n + sumOf(s, kit, "roll_stat", st.id).n;
  const d = kit.roll(die.n, die.m);
  put(b, id, spendNext(spendNext(s, kit, "roll_flee"), kit, "roll_stat", st.id));
  const dc = blk?.v.fdc ?? 0;
  const ok = sv + d + plus >= dc;
  add(FT.line.flee(nameOf(b, id), `${st.n} ${sv} + ${dieText(die)} (${d})${plus ? ` + ${plus}` : ""} = ${sv + d + plus}`, dc, ok, full), ok ? "ok" : undefined);
  return ok;
}
function item(b: Board, kit: Kit, w: BattleWait, id: string, a: Extract<BattleAct, { t: "item" }>, add: Add): void {
  const s = b.sheets.get(id)!;
  const row = s.bag.find((x) => x.id === a.row);
  const it = row && kit.item(row.item);
  const pick = it && effectsOf(it, row.grade).some((e) => e.tg === "pick") ? a.to : null;
  if (!it || (pick !== null && w.out[pick])) return add(FT.line.itemNo(nameOf(b, id), it?.n ?? ""));
  const got = spend(b.sheets, { me: id, pick, room: fighters(w) }, a.row, kit, dayEnd(kit.now, kit.dayH));
  if (!got.ok) return add(FT.line.itemNo(nameOf(b, id), it.n));
  for (const [k, t] of got.all) if (b.sheets.get(k) !== t) put(b, k, t);
  const whos = [...new Set(got.changes.map((c) => c.who))];
  const what = whos.map((c) => { const t = changeText(got.changes.filter((x) => x.who === c), kit); return whos.length > 1 ? `${nameOf(b, c)} ${t}` : t; }).filter((t) => t).join(" · ");
  add(FT.line.item(nameOf(b, id), it.n, pick !== null && pick !== id ? nameOf(b, pick) : null, what), "ok");
}
/** 공격 · 쏘기 · 타격 — 적은 방어하지 않아요 */
function strike(b: Board, kit: Kit, w: BattleWait, id: string, a: Extract<BattleAct, { t: "hit" | "gun" }>, full: boolean, add: Add): void {
  if (!alive(w).length) return;
  const f = target(w, kit, a.foe);
  const n = nameOf(b, id);
  const down = (dmg: number) => { f.hp = Math.max(0, f.hp - dmg); };
  const end = () => { if (f.hp === 0) add(FT.line.foeDead(f.n, f.d.dieT), "ok"); };
  const s = b.sheets.get(id)!;
  const gun = a.t === "gun" ? gunOf(s, kit) : null;
  if (gun) {
    const list = ammoOf(s, gun, kit);
    const got = a.t === "gun" && a.ammo ? list.find((x) => x.it.id === a.ammo) : undefined;
    if (!got) {
      // 탄환이 없음(그사이 없어진 것도) — 총 자체의 피해로 타격
      const dmg = rollAmt(gun.gun!.hit, kit);
      down(dmg);
      add(FT.line.strike(n, f.n, gun.n, calcOf(gun.gun!.hit, dmg), dmg, f.hp, f.d.hp, full));
      return end();
    }
    put(b, id, takeOpen(s, got.it.id, 1));
    const left = got.c - 1;
    // 따로 도는 판정 — 대성공 · 대실패를 켠 세계에서만(끈 세계는 늘 탄환 피해 그대로 · D11-W8-1 1장 ①)
    const R = b.roll;
    const die = dieOf(R, "battle", null);
    const aim = R.critOn ? kit.roll(die.n, die.m) : null;
    if (aim !== null && aim <= R.fumLo) return add(FT.line.miss(n, f.n, gun.n, got.it.n, left), "wn");
    const best = aim !== null && aim >= R.critHi;
    const dmg = best ? dmgMax(got.it.ammo!.dmg) : rollAmt(got.it.ammo!.dmg, kit);
    down(dmg);
    add(FT.line.shot(n, f.n, gun.n, best ? FT.line.best : full ? calcOf(got.it.ammo!.dmg, dmg) : dmgText(got.it.ammo!.dmg), dmg, f.hp, f.d.hp, got.it.n, left), best ? "ok" : undefined);
    return end();
  }
  const hit = blow(b, kit, id, f.d);
  down(hit.v);
  add(`${FT.line.hit(n, f.n, hit.t, hit.v, f.hp, f.d.hp, full)}${hit.tags.length ? ` · ${hit.tags.join(" · ")}` : ""}`, hit.crit ? "ok" : undefined);
  end();
}
const calcOf = (a: Amt, dmg: number): string => (a.m ? `${dmgText(a)} (${dmg - a.add})` : dmgText(a));
/** 공격값 = 공격 스탯(무기의 분류가 정했으면 그 스탯) + 전투 주사위 + 공격 보너스 · 크리티컬 · 약점 */
function blow(b: Board, kit: Kit, id: string, foe: EnemyDef): { v: number; t: string; crit: boolean; tags: string[] } {
  const s = b.sheets.get(id)!;
  const c = combatStats(kit);
  const arm = weaponOf(s, kit);
  const st = c.stat(arm?.a || set(kit).atk);
  const die = dieOf(b.roll, "battle", null);
  const sv = scoreOf(s, kit, st.k, st.id);
  const d = kit.roll(die.n, die.m);
  const atk = sumOf(s, kit, "atk");
  let v = sv + d + atk.n;
  v = Math.max(0, Math.round((v * (100 + atk.p)) / 100));
  const { crHow, crPct, crEff } = set(kit);
  const chance = (crHow === "range" ? 0 : crPct) + sumOf(s, kit, "crit_rate").p;
  const crit = (crHow !== "pct" && d === die.n * die.m) || (chance > 0 && kit.roll(1, 10_000) <= chance * 100);
  let t = `${st.n} ${sv} + ${dieText(die)} (${d})${atk.n ? ` ${atk.n > 0 ? "+" : "−"} ${arm?.n ? `${arm.n} ` : ""}${Math.abs(atk.n)}` : ""}${atk.p ? ` (${atk.p > 0 ? "+" : "−"}${Math.abs(atk.p)}%)` : ""}`;
  const tags: string[] = [];
  if (crit) {
    tags.push(FT.line.crit);
    if (crEff === "x2") { v *= 2; t += " ×2"; }
    else { const x = kit.roll(1, die.m); v += x; t += ` + 1D${die.m} (${x})`; }
  }
  const weak = foe.weak.filter((x) => x.x === st.id || (arm?.cat && x.x === `cat:${arm.cat}`)).reduce((m, x) => Math.max(m, x.m), 1);
  if (weak > 1) { v = Math.round(v * weak); tags.push(FT.line.weak(weak)); t += ` ×${weak}`; }
  put(b, id, spendNext(spendNext(s, kit, "atk"), kit, "crit_rate"));
  return { v, t, crit, tags };
}
/** 방어값 = 방어 스탯 + 전투 주사위 + 방어 보너스 */
function guard(b: Board, kit: Kit, id: string): { v: number; t: string } {
  const s = b.sheets.get(id)!;
  const st = combatStats(kit).stat(set(kit).def);
  const die = dieOf(b.roll, "battle", null);
  const sv = scoreOf(s, kit, st.k, st.id);
  const d = kit.roll(die.n, die.m);
  const def = sumOf(s, kit, "def");
  const v = Math.max(0, Math.round(((sv + d + def.n) * (100 + def.p)) / 100));
  return { v, t: `${st.n} ${sv} + ${dieText(die)} (${d})${def.n ? ` ${def.n > 0 ? "+" : "−"} ${Math.abs(def.n)}` : ""}${def.p ? ` (${def.p > 0 ? "+" : "−"}${Math.abs(def.p)}%)` : ""} = ${v}` };
}
/** 끼고 있는 무기 — 공격 보너스를 주거나 분류가 공격 스탯을 정한 장비(장비칸의 차례대로 첫 것) */
export function weaponOf(s: Sheet, kit: Kit): { n: string; a: string; cat: string } | null {
  const worn = kit.rules.eq.flatMap((e) => s.bag.filter((x) => x.slot === e.id).sort((x, y) => x.at - y.at));
  for (const r of worn) {
    const it = kit.item(r.item);
    if (!it || it.gun) continue;
    const a = kit.catA?.(it.cat) ?? "";
    if (a || effectsOf(it, r.grade).some((e) => e.k === "atk")) return { n: it.n, a, cat: it.cat };
  }
  return null;
}
/** 특수 행동 — 라운드마다 확률. 적에게 가는 것은 체력 회복만, 나머지는 우리 편에게 */
function special(b: Board, kit: Kit, w: BattleWait, f: FoeRow, add: Add): void {
  for (const e of foeFx(f.d.spE, kit)) {
    if (kit.roll(1, 100) > (e.pct ?? 100)) continue;
    const mine = e.tg === "me" || e.tg === "foe1" || e.tg === "foeN" || e.tg === "foes";
    if (mine) {
      if (e.k !== "hp") continue;
      const s = b.sheets.get(w.who[0]!)!;
      const list = e.tg === "foes" ? alive(w) : [f];
      for (const x of list) {
        const was = x.hp;
        x.hp = Math.min(x.d.hp, Math.max(0, x.hp + Math.round(amountOf(e, s, s, kit))));
        if (x.hp > was) add(FT.line.foeDo(x.n, FT.line.foeHeal(x.hp - was, x.hp, x.d.hp)));
      }
      continue;
    }
    const pool = fighters(w);
    if (!pool.length) return;
    const to = pool[kit.roll(1, pool.length) - 1]!;
    const t = foeOn(b, kit, [{ ...e, pct: 100 }], to, pool, f.d.n);
    if (t) add(FT.line.foeDo(f.n, e.tg === "room" ? t : `${nameOf(b, to)} ${t}`), "wn");
  }
}

/* ── 끝 ── */

/** 이기면 / 지면 / 도주하면 — 남은 사람이 없을 때 도주에 성공한 사람이 하나라도 있으면 "도주하면"(확정 2026-12-25 · D11-W8-1 1장 ⑨) */
function close(b: Board, kit: Kit, run: Run, w: BattleWait, blk: Blk | undefined, L: BLine[]): void {
  const k = !alive(w).length ? "win" : Object.values(w.out).includes("fled") ? "flee" : "lose";
  w.ends = null;
  fix(b, kit, run, w, "over", { res: L, end: k });
  over(b, w);
  run.wait = null;
  run.bound = [];
  // 누른 사람이 전투 중에 방을 떠났거나, 사망했는데 남은 사람이 있으면 — 남은 사람이 이어 가요(누른 캐릭터 없는 흐름). 모두 사망이면 그대로 두어 다음 기다림에서 저절로 끝나요
  const p = run.presser && b.chars.find((c) => c.id === run.presser);
  const revived = k === "lose" && !blk?.br.some((x) => x.k === "lose" && x.ch.length) && set(kit).wipe === "faint";
  if (run.presser && (!p || (!p.alive && !revived && actors(b).length > 0))) run.presser = null;
  b.out.runChanged = true;
  // "지면" 갈래가 비어 있으면 세계 설정 "전멸하면"(D11 2장 ①)
  if (revived) wake(b, kit, run, w);
  enter(run, k);
  go(b, kit);
}
/** 정한 장소에서 깨어나요 — 이 전투에서 사망한 캐릭터를 되살리고 방째 옮겨요 */
function wake(b: Board, kit: Kit, run: Run, w: BattleWait): void {
  const ids = w.who.filter((id) => w.out[id] === "dead" && b.sheets.get(id) && b.chars.some((c) => c.id === id));
  if (!ids.length) return;
  const { wipeHp, wipeTo } = set(kit);
  for (const id of ids) {
    const s = b.sheets.get(id)!;
    put(b, id, { ...s, alive: true, bars: { ...s.bars, hp: wipeHp } });
    b.chars.find((c) => c.id === id)!.alive = true;
  }
  b.out.died = b.out.died.filter((id) => !ids.includes(id));
  // 지역을 골랐으면 그 처음 장소로([이동]과 같게)
  const got = b.places.get(wipeTo);
  const to = got?.isArea ? startOf(got, b.places) : got;
  if (!to) gmNote(b, kit, run, w.block, FT.gm.wipe);
  sys1(b, kit, "room", FT.wake(ids.map((id) => nameOf(b, id)).join(" · "), to?.name ?? "", wipeHp));
  if (to && b.place !== to.id) moveChars(b, kit, run, w.block, to, b.chars.filter((c) => c.alive).map((c) => c.id));
}

/* ── 내 행동 줄(그 캐릭터의 주인에게만) ── */

/** 행동 줄에 보일 것 — 계산식의 재료 · 총과 탄환 · 전투에서 쓸 수 있는 물건 · 회복 · 도주. 고른 행동도 여기로만 가요 */
export function battleMine(b: Board, kit0: Kit, chars: readonly string[]): BattleView | null {
  const run = b.run;
  const w = run?.wait;
  if (!run || w?.t !== "battle") return null;
  const kit = inBattle(kit0);
  const c = combatStats(kit);
  const blk = blockOf(run, w.block) as Blk | undefined;
  const die = dieOf(b.roll, "battle", null);
  return {
    card: w.card, block: w.block, round: w.round, paused: w.left !== null, foes: alive(w).map((f) => ({ id: f.id, n: f.n })), who: fighters(w).map((id) => ({ id, n: nameOf(b, id) })),
    mine: w.who.filter((id) => chars.includes(id)).flatMap((id): BattleMine[] => {
      const s = b.sheets.get(id);
      if (!s) return [];
      const arm = weaponOf(s, kit);
      const st = c.stat(arm?.a || set(kit).atk);
      const atk = sumOf(s, kit, "atk");
      const gun = gunOf(s, kit);
      const fst = c.stat(blk?.v.fstat ?? "");
      const pct = (set(kit).crHow === "range" ? 0 : set(kit).crPct) + sumOf(s, kit, "crit_rate").p;
      const p = String(Math.round(pct * 10) / 10);
      const cr = set(kit).crHow === "pct" ? FT.act.crit.pct(p) : pct > 0 ? FT.act.crit.both(p) : FT.act.crit.range;
      return [{
        id, n: s.name, act: w.acts[id] ?? null, out: w.out[id] ?? null, weapon: arm?.n ?? "",
        atk: `${st.n} ${scoreOf(s, kit, st.k, st.id)} + ${dieText(die)}${atk.n ? ` ${atk.n > 0 ? "+" : "−"} ${Math.abs(atk.n)}` : ""}${atk.p ? ` (${atk.p > 0 ? "+" : "−"}${Math.abs(atk.p)}%)` : ""}`, crit: cr,
        gun: gun ? { n: gun.n, hit: gun.gun!.hit, ammo: ammoOf(s, gun, kit).map((x) => ({ id: x.it.id, n: x.it.n, c: x.c, dmg: x.it.ammo!.dmg })) } : null,
        items: set(kit).item ? s.bag.flatMap((r) => { const it = r.slot === null ? kit.item(r.item) : undefined; return it && !flagItem(it, r.grade) && usableWhy(s, r.id, kit) === null ? [{ row: r.id, n: it.n, c: r.n - (s.held[r.id] ?? 0), aim: needsTarget(it, r.grade) }] : []; }) : null,
        heals: healsNow(kit).map((h) => ({ k: h.k, n: h.n, statN: h.statN, sv: scoreOf(s, kit, h.statK, h.stat), dice: h.dice })),
        flee: { stat: fst.n, sv: scoreOf(s, kit, fst.k, fst.id) + sumOf(s, kit, "roll_flee").n + sumOf(s, kit, "roll_stat", fst.id).n, die: dieText(dieOf(b.roll, "flee", null)), dc: blk?.v.fdc ?? 0 },
      }];
    }),
  };
}
