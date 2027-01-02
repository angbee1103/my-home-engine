/**
 * 변이한 캐릭터와 멤버의 전투(W8-②-나 · 시안 World-Cards "멤버끼리 전투" · D11-W8-2 2장 ②) — 신청 · 수락 · 거절과, 변이한 캐릭터가 적 자리에서 행동하는 몫.
 *
 * - 변이한 캐릭터의 주인이 신청 → 저마다 수락 · 거절 → **거절한 캐릭터만 빼고** 시작해요(대답이 없으면 거절 · 끝은 전투의 턴 제한시간). GM은 바로 열어요.
 * - 전투는 battle.ts의 그 전투예요(같은 라운드 카드 · 같은 갈래). 다른 것은 적 자리에 캐릭터가 선다는 것뿐 — 적 줄(FoeRow)의 `ch`가 그 캐릭터고, 체력 · 걸린 것은 **진짜 한 벌 하나**에 있어요(적 줄의 체력은 거울).
 * - 변이한 캐릭터도 라운드마다 행동을 내요. 셈은 우리 편과 같은 함수예요 — 상대편 캐릭터들을 적 줄로 바꿔 놓고(sideOf) 부르는 것뿐. 맞을 때도 캐릭터의 셈(회피 → 방어값)이에요.
 * - 전투 중에 변이가 풀리면 그 자리에서 적이 아니게 되고, 남은 적이 없어서 "이기면"으로 끝나요. 처치 · 드롭은 없어요(적이 아니라 캐릭터라서).
 */
import type { MutAskCard } from "../mutCard";
import { MUT } from "../limits";
import { AT } from "../textAil";
import { FT } from "../textBattle";
import { BDT } from "../textBody";
import { combatStats } from "../battleCard";
import type { EnemyDef } from "../enemies";
import { dieOf } from "../rollRules";
import { afflict } from "./ail";
import { amountOf, moveBar } from "./apply";
import { fighters, inBattle, item, nameOf, put, set, skill, type BattleWait, type Blk } from "./battleCast";
import { flee, openBattle } from "./battle";
import { mutName } from "./body";
import type { FoeRow } from "./foe";
import { fxLine } from "./happenText";
import { bondHeal, bondLines } from "./bond";
import { heal } from "./heal";
import { huntOn } from "./hunt";
import { alivePet, petAtk, petName } from "./lively";
import { actors, emit, go, enter, noRun, voidRun, type Act, type Board, type Run, type RunRes } from "./run";
import { scoreOf, stunned } from "./sheet";
import { petIn, petTurn, strike, takeBlow, type Round } from "./strike";
import type { Effect, FxRow, Kit, Sheet } from "./types";

/** 수락을 기다려요 — me = 신청한 변이 캐릭터 · need = 대답할 사람 · got = 대답(수락이면 true) */
export type MutAsk = { t: "mutask"; block: string; card: string; me: string; need: string[]; got: Record<string, boolean>; out: string[]; ends: number };

/* ── 신청과 대답 ── */

const names = (b: Board, ids: readonly string[]) => ids.map((id) => nameOf(b, id)).join(" · ");
const waiting = (w: MutAsk): string[] => w.need.filter((id) => !(id in w.got));
function card(b: Board, kit: Kit, run: Run, w: MutAsk, st: MutAskCard["st"]): MutAskCard {
  const m = b.sheets.get(w.me)?.mut;
  return {
    v: 1, t: "mutask", run: run.id, block: w.block, st, me: { id: w.me, n: nameOf(b, w.me) }, mut: m ? mutName(kit, m.bar) : "", ends: st === "wait" ? new Date(w.ends).toISOString() : null,
    party: [...w.need, ...w.out].map((id) => ({ id, n: nameOf(b, id), st: w.out.includes(id) ? "gone" : id in w.got ? (w.got[id] ? "yes" : "no") : "think" })),
  };
}
const text = (b: Board, w: MutAsk) => BDT.fight.text(nameOf(b, w.me), names(b, [...w.need, ...w.out]));
function fix(b: Board, kit: Kit, run: Run, w: MutAsk, st: MutAskCard["st"]): void {
  b.out.fixes.push({ room: b.room, id: w.card, card: card(b, kit, run, w, st), text: text(b, w) });
  b.out.runChanged = true;
}
export type MutWhy = "battle_off" | "mut_none" | "room_busy" | "bad_pick";
/** 변이 전투를 열어요 — gm이면 바로 시작. me는 이 방의 살아 있는 변이한 캐릭터 · to는 이 방에서 행동할 수 있는 다른 캐릭터(한 명 이상 · 같은 사람 두 번 없음) */
export function askMut(b: Board, kit: Kit, me: string, to: readonly string[], gm: boolean): { ok: true } | { ok: false; why: MutWhy } {
  if (!huntOn(b, kit)) return { ok: false, why: "battle_off" };
  if (b.run) return { ok: false, why: "room_busy" };
  const here = actors(b).filter((c) => b.sheets.get(c.id)?.alive).map((c) => c.id);
  if (!here.includes(me) || !b.sheets.get(me)?.mut) return { ok: false, why: "mut_none" };
  if (!to.length || new Set(to).size !== to.length || to.some((id) => id === me || !here.includes(id))) return { ok: false, why: "bad_pick" };
  const blk: Blk = { id: kit.id(), t: "battle", v: { memo: "", once: "no", foes: [], fstat: "", fdc: MUT.flee, intro: "" }, br: [] };
  const run: Run = { ...noRun(BDT.fight.run, null, kit.now), id: kit.id(), entry: "mut", snap: [blk], day: b.day };
  b.run = run;
  b.out.runChanged = true;
  if (gm) return begin(b, kit, run, blk, me, to), { ok: true };
  const w: MutAsk = { t: "mutask", block: blk.id, card: "", me, need: [...to], got: {}, out: [], ends: kit.now + set(kit).turn * 60_000 };
  run.wait = w;
  run.bound = [me]; // 신청받은 사람은 수락한 뒤에 묶여요(신청만으로 다른 방의 일을 막지 않게)
  w.card = emit(b, kit, { room: b.room, kind: "mutask", scope: "room", to: [], by: null, name: "", text: text(b, w), card: card(b, kit, run, w, "wait") }).id;
  b.out.notes.push({ kind: "w_battle", to: "room", chars: [...to] });
  return { ok: true };
}
/** [수락] · [거절] — 신청받은 캐릭터의 주인만 · 한 번만 / [신청 취소] — 신청한 캐릭터의 주인만 */
export function mutAskAct(b: Board, kit: Kit, run: Run, char: string | null, act: Act): RunRes {
  const w = run.wait as MutAsk;
  if (act.t === "drop") {
    if (char !== w.me) return { ok: false, why: "not_yours" };
    close(b, kit, run, "cancel");
    return { ok: true };
  }
  if (act.t !== "yes") return { ok: false, why: "bad_pick" };
  if (!char || !waiting(w).includes(char)) return { ok: false, why: "not_yours" };
  if (act.on && b.chars.find((c) => c.id === char)?.busy) return { ok: false, why: "char_busy" };
  w.got[char] = act.on;
  if (waiting(w).length) next(b, kit, run);
  else done(b, kit, run);
  return { ok: true };
}
/** 아직 기다려요 — 신청한 사람과 수락한 사람만 묶여요 */
function next(b: Board, kit: Kit, run: Run): void {
  const w = run.wait as MutAsk;
  run.bound = [w.me, ...w.need.filter((id) => w.got[id])];
  fix(b, kit, run, w, "wait");
}
/** 볼 때 계산 — 빠진 사람 · 시간 끝(대답 없으면 거절) · 신청한 사람이 떠났거나 사망했거나 변이가 풀림. 바뀐 것이 있으면 true */
export function settleMutAsk(b: Board, kit: Kit, run: Run): boolean {
  const w = run.wait as MutAsk;
  const live = (id: string) => b.chars.some((c) => c.id === id && c.alive) && b.sheets.get(id)?.alive === true;
  if (!live(w.me) || !b.sheets.get(w.me)!.mut) return void voidRun(b, kit), true;
  const gone = w.need.filter((id) => !live(id));
  if (gone.length) {
    w.need = w.need.filter((id) => !gone.includes(id));
    w.out.push(...gone);
    for (const id of gone) delete w.got[id];
  }
  if (!waiting(w).length || w.ends <= kit.now) return done(b, kit, run), true;
  if (gone.length) next(b, kit, run);
  return gone.length > 0;
}
export function voidMutAsk(b: Board, kit: Kit, run: Run): void {
  fix(b, kit, run, run.wait as MutAsk, "void");
}
/** 전투 없이 끝나요 */
function close(b: Board, kit: Kit, run: Run, st: "none" | "cancel"): void {
  fix(b, kit, run, run.wait as MutAsk, st);
  run.wait = null;
  run.bound = [];
  enter(run, "flee"); // 갈래가 비어 있어서 그대로 흐름의 끝
  go(b, kit);
}
function done(b: Board, kit: Kit, run: Run): void {
  const w = run.wait as MutAsk;
  for (const id of waiting(w)) w.got[id] = false;
  const yes = w.need.filter((id) => w.got[id]);
  if (!yes.length) return close(b, kit, run, "none");
  fix(b, kit, run, w, "done");
  begin(b, kit, run, run.snap[0] as Blk, w.me, yes);
}

/* ── 적 자리에 서요 ── */

/** 공격값의 글 — "8 + 1D10"(총이 있어도 맨 공격의 값) */
const atkOf = (s: Sheet, kit: Kit): EnemyDef["atk"] => {
  const st = combatStats(kit).stat(set(kit).atk);
  const die = dieOf(kit.fight!.roll, "battle", null);
  return [{ sign: 1, kind: "num", v: scoreOf(s, kit, st.k, st.id) }, { sign: 1, kind: "dice", v: die.n, m: die.m }];
};
/** 캐릭터 한 명을 적 줄로 — 약점 · 드롭 · 지문이 없는 적 */
export const rowOf = (s: Sheet, kit: Kit, id = s.id): FoeRow => ({
  id, ch: s.id, n: s.name, hp: s.alive ? s.bars.hp : 0,
  d: { id: "", n: s.name, pic: null, hp: 100, atk: atkOf(s, kit), atkN: 1, inT: "", atkT: [], dieT: "", hitE: [], meetE: [], meet1: true, spE: [], weak: [], drops: [], rewB: 0 },
});
function begin(b: Board, kit: Kit, run: Run, blk: Blk, me: string, who: readonly string[]): void {
  const s = b.sheets.get(me)!;
  const w: BattleWait = { t: "battle", block: blk.id, card: "", round: 1, foes: [rowOf(s, kit, "f1")], who: [...who], acts: {}, out: {}, ends: kit.now + set(kit).turn * 60_000, left: null, prev: [{ t: BDT.fight.come(s.name, mutName(kit, s.mut!.bar), names(b, who)) }], mut: { id: me } };
  openBattle(b, kit, run, w);
}
/** 적 줄의 체력을 그 캐릭터의 지금 체력으로 · 사망 · 이탈 · 변이 풀림도 — 바뀌었으면 true(freed = 이번에 풀림) */
export function mirror(b: Board, w: BattleWait): { moved: boolean; freed: boolean } {
  const f = w.foes[0];
  if (!w.mut || !f?.ch || w.mut.out) return { moved: false, freed: false };
  const c = b.chars.find((x) => x.id === f.ch);
  const s = b.sheets.get(f.ch);
  const was = f.hp;
  f.hp = s?.alive ? s.bars.hp : 0;
  if (!c) w.mut.out = "gone";
  else if (!s?.alive) w.mut.out = "dead";
  else if (!s.mut) w.mut.out = "free";
  if (!w.mut.out) return { moved: was !== f.hp, freed: false };
  delete w.acts[f.ch];
  if (w.mut.out !== "dead") f.off = true;
  return { moved: true, freed: w.mut.out === "free" };
}
/** 변이한 캐릭터의 쪽에서 본 전투 — 상대편 캐릭터들이 적 줄이에요(번호 = 캐릭터 번호) */
export const sideOf = (b: Board, kit: Kit, w: BattleWait): BattleWait => ({
  ...w, mut: undefined, side: true, who: [w.mut!.id], out: {}, foes: fighters(w).flatMap((id) => { const s = b.sheets.get(id); return s?.alive ? [rowOf(s, kit)] : []; }),
});
/** 변이한 캐릭터의 차례(적의 차례에) — 돌려주는 것: 도주에 성공했나 */
export function mutTurn(r: Round, kit0: Kit, w: BattleWait, dc: { stat: string; dc: number }): boolean {
  const { b, add } = r;
  const id = w.mut!.id;
  const n = nameOf(b, id);
  const a = w.acts[id];
  const side = sideOf(b, r.kit, w);
  const kit = inBattle(kit0, side);
  if (!a) return add(FT.line.late(n, set(kit).miss === "hit")), false;
  if (stunned(b.sheets.get(id)!, "battle", kit)) return add(FT.line.stun(n)), false;
  if (a.t === "flee") return flee(b, kit, dc, id, r.full, add);
  const x: Round = { ...r, kit, foes: side.foes, as: w.foes[0]!.id, fighters: () => [id] };
  if (a.t === "item") item(x, kit0, side, id, a);
  else if (a.t === "skill") skill(x, kit0, side, id, a);
  else if (a.t === "heal") {
    const got = heal(b.sheets, id, id, a.k, a.lv, kit);
    if (!got.ok) add(FT.line.healNo(n, got.why === "heal_none"));
    else {
      put(b, id, got.to);
      add(got.text, "ok");
      for (const t of bondLines(bondHeal(b.sheets, kit, id, got.changes), (c) => nameOf(b, c), kit)) add(t, "ok");
    }
  } else if (a.t === "hit" || a.t === "gun") strike(x, id, a); // 협동 스킬은 혼자라 낼 수 없어요(coop.ts가 막아요)
  // 쓴 "전투당 1회" 스킬은 진짜 기다림에
  if (side.used !== w.used) w.used = side.used;
  petTurn(x, id, a.t === "hit" || a.t === "gun" ? a.foe : a.t === "skill" || a.t === "item" ? (a.foes?.[0] ?? null) : null);
  return false;
}

/* ── 적이 대상인 효과를 캐릭터에게(kit.bat.foe) ── */

/** 적에게 이어지는 것으로 걸 수 있는 효과(foe.ts의 STAY와 같은 목록 — 공격력 낮추기는 공격값 빼기로) */
const STAY: ReadonlySet<string> = new Set(["atk", "def", "dodge", "dmg_cut", "multi", "stun", "foe_atk_down"]);
/**
 * now = 지금까지의 한 벌들(applyEffects가 들고 있는 것 — 판에는 부르는 쪽이 한꺼번에 적어요). list = 맞을 사람들의 적 줄.
 * 이어지는 것은 적에게 걸 때와 같이 N턴이거나 이번 전투까지예요
 */
export function onChars(e: Effect, me: Sheet, list: readonly FoeRow[], from: string, kit: Kit, now: ReadonlyMap<string, Sheet>): { texts: string[]; s?: Sheet; put?: [string, Sheet][] } {
  const texts: string[] = [];
  const out = new Map<string, Sheet>();
  let caster = me;
  for (const f of list) {
    const t = now.get(f.ch!);
    if (!t?.alive || t.bars.hp <= 0) continue;
    const amt = e.parts.length ? amountOf(e, caster, t, kit) : 0;
    const save = (s: Sheet) => { out.set(s.id, s); f.hp = s.bars.hp; };
    const left = e.dur === "turn" || e.dur === "next" ? (e.durN ?? 1) : null;
    const row = (k: FxRow["k"], pick: string, v: number, x: Pick<FxRow, "ends" | "left">, on: Sheet, uses?: number): FxRow => ({ id: kit.id(), k, pick, amt: v, unit: e.unit, cond: "none", condP: null, condV: null, ctx: "skill", from, ref: null, ...x, until: null, ...(uses && uses > 1 ? { uses } : {}), ord: on.fx.reduce((a, y) => Math.max(a, y.ord), 0) + 1 });
    if (e.k === "hp" || e.k === "aoe") {
      const got = moveBar(t, kit, "hp", e.k === "aoe" ? -Math.abs(amt) : amt);
      if (got.by) { save(got.s); texts.push(FT.foe.hp(t.name, got.by, got.s.bars.hp, 100)); }
    } else if (e.k === "foe_ail") {
      const got = afflict(t, kit, e.pick);
      if (got?.ch.t === "ail") { save(got.s); texts.push(`${t.name} ${AT.change(got.ch.n, got.ch.how, got.ch.lv)}`); }
    } else if (e.k === "pet_atk") {
      const pet = petIn(caster, kit);
      const v = pet ? Math.max(0, Math.round(amountOf({ parts: petAtk(kit.live!.pet(alivePet(caster, kit)!.pet)!, alivePet(caster, kit)!.grow), min: null, max: null }, caster, caster, kit)) + Math.round(amt)) : 0;
      if (!pet || !v) continue;
      const got = takeBlow(t, v, kit, false);
      if (got.miss) texts.push(FT.foe.dodge(t.name, petName(alivePet(caster, kit)!, kit.live!.pet(alivePet(caster, kit)!.pet))));
      else { save(got.s); texts.push(FT.line.petHit(pet.n, caster.name, t.name, got.dmg, got.s.bars.hp, 100)); }
    } else if (e.k === "counter") {
      if (!amt) continue;
      const next = e.dur === "next";
      const x = row("counter", f.id, amt, { ends: e.dur === "turn" ? "turn" : next ? "next" : "bat", left: e.dur === "turn" ? (e.durN ?? 1) : null }, caster, next ? (e.durN ?? 1) : undefined);
      caster = { ...caster, fx: [...caster.fx, x] };
      texts.push(FT.foe.back(t.name, amt));
    } else if (STAY.has(e.k) && !(e.parts.length && amt === 0)) {
      const downAtk = e.k === "foe_atk_down";
      const x = row(downAtk ? "atk" : e.k, e.pick, downAtk ? -amt : amt, { ends: left === null ? "bat" : "turn", left }, t);
      save({ ...t, fx: [...t.fx, x] });
      texts.push(`${t.name} ${fxLine(x, kit)}`);
    }
  }
  return { texts, ...(caster === me ? {} : { s: caster }), ...(out.size ? { put: [...out] } : {}) };
}
