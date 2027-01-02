/**
 * 추적자(W8-②-가 · 기획서 8장 · D11 10장 · D11-W8-2) — 저절로 나타나기 · 도주 판정 카드 · 도주에 실패하면 · 쫓아오기.
 *
 * - **굴리는 때는 "턴을 센 행동의 흐름이 끝난 직후"뿐**이에요(진입 → run.ts의 finish · 지도 이동 → move.ts의 mapMove · 다른 장소에서 들어옴 → 서버의 huntLater). 방에 도는 것(흐름 · 제한시간)이 있으면 건너뛰고 몰아서 굴리지 않아요.
 * - 방 하나에 한 번 · **주사위 한 번**으로 후보 가운데 하나. 추적자와의 일이 끝난 방은 다음 굴림을 `TRACK.rest`번 쉬어요.
 * - 나타나면 [전투] 블록 하나짜리 흐름을 열어요 — 블록으로 부를 때와 같은 길. "싸울 수도"면 전투(battle.ts) · "도주만"이면 여기의 도주 판정 카드.
 * - 후보 · 확률 · 따라붙음은 GM에게만 보이는 줄로만(Y13).
 */
import { metFoe } from "./dex";
import type { BLine } from "../battleCard";
import type { HuntCard } from "../huntCard";
import { TRACK } from "../limits";
import { dieOf, dieText } from "../rollRules";
import { HT } from "../textHunt";
import type { Chase, TrackerDef } from "../trackers";
import { amountOf } from "./apply";
import { foeFx, foeOn, nameOf, set, type Blk } from "./battleCast";
import { flee } from "./battle";
import { check } from "./cond";
import { reap } from "./death";
import { moveChars } from "./move";
import { startOf } from "./places";
import { actors, blockOf, condCtx, emit, enter, gmNote, go, noRun, sys1, voidRun, type Act, type Board, type Run, type RunRes } from "./run";
import { fleePick } from "../battleSet";
import { RG } from "../textRig";
import { rigPick } from "./rig";
import type { Kit } from "./types";

/** 도주 판정을 기다려요 — tk = 나타난 때의 추적자 사본 · need = 굴릴 사람 · got = 굴린 사람 */
export type HuntWait = { t: "hunt"; block: string; card: string; tk: TrackerDef; need: string[]; got: { id: string; ok: boolean; t: string }[]; out: string[]; ends: number | null };
/** enter = 다른 장소에서 이 장소로 옴 · stay = 이 방에서 턴이 세어짐 · turn · move = 따라붙은 추적자가 세는 것(턴 / 장소 옮기기) */
export type HuntEv = { enter?: boolean; stay?: boolean; turn?: boolean; move?: boolean };

/* ── 방의 추적자 자리 ── */

function mark(b: Board, x: { rest?: number; chase?: Chase | null }): void {
  b.hunt = { ...b.hunt, ...x };
  b.out.hunts.set(b.room, { rest: b.hunt.rest, chase: b.hunt.chase });
}
const gmLine = (b: Board, kit: Kit, text: string) => sys1(b, kit, "gm", text);
export const trackerOf = (kit: Kit, id: string): TrackerDef | undefined => kit.trackers?.find((t) => t.id === id);

/** 지금 이 방에서 나타날 수 있는 추적자(위험 지역 · 고른 장소 · 조건) — GM의 창도 이 함수로 */
export function huntCands(b: Board, kit: Kit, ev: Pick<HuntEv, "enter" | "stay">): TrackerDef[] {
  const here = b.place ? b.places.get(b.place) : undefined;
  if (here?.kind !== "danger") return [];
  const x = condCtx(b, kit, null);
  return (kit.trackers ?? []).filter((t) => (t.when === "enter" ? ev.enter : ev.stay) && (!t.places.length || t.places.includes(here.id)) && check(t.conds, x));
}
/** 추적자가 나올 수 있는 세계인가 — 전투와 체력을 켠 세계에서만 */
export const huntOn = (b: Board, kit: Kit): boolean => b.sys.battle === true && !!kit.fight && kit.rules.bars.hp.on;

/** 굴려요 — 걸리면 그 방에 바로 나타나요 */
export function huntRoll(b: Board, kit: Kit, ev: HuntEv): void {
  if (!kit.trackers?.length || !huntOn(b, kit) || b.hunt.off || b.run || b.timer) return;
  if (!actors(b).some((c) => b.sheets.get(c.id)?.alive)) return;
  if (b.hunt.rest > 0) return mark(b, { rest: b.hunt.rest - 1 });
  const here = b.place ? b.places.get(b.place) : undefined;
  // 따라붙은 추적자를 먼저 따로 — 어느 장소든(베이스캠프는 못 따라와요 · 남은 수는 그래도 줄어요)
  const c = b.hunt.chase;
  if (c && (c.unit === "turn" ? ev.turn : ev.move)) {
    const t = trackerOf(kit, c.id);
    mark(b, { chase: t && c.n > 1 ? { ...c, n: c.n - 1 } : null });
    if (t && here?.kind !== "camp") {
      const r = rigPick(kit, "hunt", RG.chase, [{ t: t.n, w: t.pct }, { t: RG.none, w: 100 - t.pct }], kit.roll(1, 100));
      if (r <= t.pct) return come(b, kit, t, HT.gm.rolled(r, t.n, t.pct, true));
    }
    if (!b.hunt.chase) gmLine(b, kit, HT.gm.lost(t?.n ?? ""));
  }
  const list = huntCands(b, kit, ev);
  if (!list.length) return;
  // 합이 100 이하면 0 ~ 100을 후보마다의 몫으로(남는 몫 = 안 나타남) · 넘으면 저마다 "확률 × 100 ÷ 합"(= 합까지 굴린 것과 같아요)
  const sum = list.reduce((a, t) => a + t.pct, 0);
  const r = rigPick(kit, "hunt", RG.hunt, [...list.map((t) => ({ t: t.n, w: t.pct })), { t: RG.none, w: Math.max(0, 100 - sum) }], kit.roll(1, Math.max(100, sum)));
  let acc = 0;
  const t = list.find((x) => (acc += x.pct) >= r);
  if (t) come(b, kit, t, HT.gm.rolled(r, t.n, sum > 100 ? Math.round((t.pct * 1000) / sum) / 10 : t.pct, false));
}
/** 나타나요 — 누른 사람이 없는 흐름 하나(블록 하나짜리) */
function come(b: Board, kit: Kit, t: TrackerDef, note: string): void {
  mark(b, { chase: null });
  gmLine(b, kit, note);
  const blk: Blk = { id: kit.id(), t: "battle", v: { memo: "", once: "no", foes: [{ n: t.id, c: { n: 1, m: 0, add: 0 } }], fstat: "", fdc: 0, intro: "" }, br: [] };
  b.run = { ...noRun(HT.run(t.n), null, kit.now), id: kit.id(), entry: t.id, snap: [blk], day: b.day };
  b.out.runChanged = true;
  go(b, kit);
}
/** 추적자와의 일이 끝났어요 — 다음 굴림을 쉬고, 도주에 성공했고 쫓아오는 추적자면 이 방에 따라붙어요 */
export function huntEnd(b: Board, kit: Kit, t: TrackerDef, k: "win" | "lose" | "flee" | "void"): void {
  const chase: Chase | null = k === "flee" && t.chase.on ? { id: t.id, n: t.chase.n, unit: t.chase.unit } : null;
  mark(b, { rest: TRACK.rest, ...(chase ? { chase } : {}) });
  if (chase) gmLine(b, kit, HT.gm.chase(t.n, chase.n, chase.unit));
}

/* ── 도주만: 도주 판정 카드 ── */

/** 도주 판정의 스탯 · 성공수치(전투 안의 도주도 추적자면 이것으로) */
export const fleeOf = (t: TrackerDef) => ({ stat: t.rs, dc: t.rv });

function card(b: Board, kit: Kit, run: Run, w: HuntWait, st: HuntCard["st"], end: HuntCard["end"]): HuntCard {
  return {
    v: 1, t: "hunt", run: run.id, block: w.block, st, n: w.tk.n, pic: w.tk.pic, ...(w.tk.fit ? { fit: w.tk.fit } : {}), bad: w.tk.fail, ends: st === "wait" && w.ends !== null ? new Date(w.ends).toISOString() : null,
    how: HT.card.how(fleePick(kit.rules, set(kit).flee, w.tk.rs)?.n ?? "", dieText(dieOf(b.roll, "flee", null)), set(kit).log === "full" ? w.tk.rv : null),
    party: [...w.need, ...w.out].map((id) => { const g = w.got.find((x) => x.id === id); return { id, n: nameOf(b, id), st: g ? (g.ok ? "ok" as const : "fail" as const) : w.out.includes(id) ? "gone" as const : "think" as const }; }),
    res: w.got.map((g): BLine => ({ t: g.t, c: g.ok ? "ok" : "wn" })), end,
  };
}
const fix = (b: Board, kit: Kit, run: Run, w: HuntWait, st: HuntCard["st"], end: HuntCard["end"] = "") => {
  b.out.fixes.push({ room: b.room, id: w.card, card: card(b, kit, run, w, st, end), text: HT.text(w.tk.n) });
  b.out.runChanged = true;
};
const waiting = (w: HuntWait): string[] => w.need.filter((id) => !w.got.some((g) => g.id === id));

export function startHunt(b: Board, kit: Kit, run: Run, block: string, tk: TrackerDef, who: string[]): void {
  const w: HuntWait = { t: "hunt", block, card: "", tk, need: who, got: [], out: [], ends: kit.now + set(kit).turn * 60_000 };
  run.wait = w;
  run.bound = [...who];
  for (const id of who) b.sheets.set(id, metFoe(b.sheets.get(id)!, kit, "tracker", tk.id)); // 도감의 "만난 추적자"(W10-①-가)
  b.out.runChanged = true;
  w.card = emit(b, kit, { room: b.room, kind: "hunt", scope: "room", to: [], by: null, name: "", text: HT.text(tk.n), card: card(b, kit, run, w, "wait", "") }).id;
  b.out.notes.push({ kind: "w_tracker", to: "room", chars: [...who] });
}
function rollFor(b: Board, kit: Kit, w: HuntWait, id: string, auto: boolean): void {
  let t = "";
  const ok = flee(b, kit, fleeOf(w.tk), id, set(kit).log === "full", (x) => void (t = x));
  w.got.push({ id, ok, t: auto ? `${HT.line.auto(nameOf(b, id))} · ${t}` : t });
}
/** [도주 판정] — 굴릴 사람의 주인만 · 한 번만 */
export function huntAct(b: Board, kit: Kit, run: Run, char: string | null, act: Act): RunRes {
  const w = run.wait as HuntWait;
  if (act.t !== "roll") return { ok: false, why: "bad_pick" };
  if (!char || !waiting(w).includes(char)) return { ok: false, why: "not_yours" };
  rollFor(b, kit, w, char, false);
  b.out.runChanged = true;
  run.bound = waiting(w);
  if (waiting(w).length) fix(b, kit, run, w, "wait");
  else done(b, kit, run);
  return { ok: true };
}
/** 방을 떠났거나 사망한 사람은 빠져요 — 바뀌었으면 true */
function drop(b: Board, w: HuntWait): boolean {
  const gone = waiting(w).filter((id) => !b.chars.some((c) => c.id === id && c.alive) || !b.sheets.get(id)?.alive);
  if (!gone.length) return false;
  w.need = w.need.filter((id) => !gone.includes(id));
  w.out.push(...gone);
  return true;
}
/** 볼 때 계산 — 빠진 사람 · 시간 끝(안 굴린 사람은 저절로 굴려요). 바뀐 것이 있으면 true */
export function settleHunt(b: Board, kit: Kit, run: Run): boolean {
  const w = run.wait as HuntWait;
  const moved = drop(b, w);
  if (!w.need.length) return void voidRun(b, kit), true;
  const late = w.ends !== null && w.ends <= kit.now;
  if (late) for (const id of waiting(w)) rollFor(b, kit, w, id, true);
  if (!waiting(w).length) return done(b, kit, run), true;
  if (moved) {
    run.bound = waiting(w);
    fix(b, kit, run, w, "wait");
  }
  return moved;
}
export function voidHunt(b: Board, kit: Kit, run: Run): void {
  const w = run.wait as HuntWait;
  fix(b, kit, run, w, "void");
  huntEnd(b, kit, w.tk, "void");
}
/** 모두 굴렸어요 — 실패한 사람에게만 벌 · 한 명이라도 빠져나갔으면 "도주하면" 아니면 "지면"(전투의 끝과 같은 규칙) */
function done(b: Board, kit: Kit, run: Run): void {
  const w = run.wait as HuntWait;
  const k = w.got.some((g) => g.ok) ? "flee" : "lose";
  w.ends = null;
  fix(b, kit, run, w, "done", k);
  run.wait = null;
  run.bound = [];
  huntEnd(b, kit, w.tk, k);
  punish(b, kit, run, w.block, w.tk, w.got.filter((g) => !g.ok).map((g) => g.id));
  reap(b, kit);
  // 누른 사람이 그사이 떠났거나 사망했고 남은 사람이 있으면 남은 사람으로 이어져요(전투의 끝과 같게)
  if (run.presser && !b.chars.some((c) => c.id === run.presser && c.alive) && actors(b).length > 0) run.presser = null;
  const on = blockOf(run, w.block);
  if (on) enter(run, k, w.got.filter((g) => g.ok === (k === "flee")).map((g) => g.id));
  go(b, kit);
}
/**
 * 도주에 실패하면 — 피해 · 상태이상 · 끌려감. 살아서 이 방에 있는 사람에게만.
 * drag = 끌려가는 곳만(전멸 뒤 되살아난 사람 — battle.ts의 close)
 */
export function punish(b: Board, kit: Kit, run: Run, block: string, t: TrackerDef, ids: readonly string[]): void {
  const who = ids.filter((id) => b.sheets.get(id)?.alive && b.chars.some((c) => c.id === id && c.alive));
  if (!who.length) return;
  if (t.fail === "drag") {
    const raw = b.places.get(t.fPl);
    const to = raw?.isArea ? startOf(raw, b.places) : raw;
    return to ? moveChars(b, kit, run, block, to, who) : gmNote(b, kit, run, block, HT.gm.noPlace);
  }
  const base = { tg: "pick", min: null, max: null, unit: "n", dur: "now", cond: "none", pct: 100 };
  const texts: string[] = [];
  for (const id of who) {
    const s = b.sheets.get(id)!;
    const eff = t.fail === "ail" ? { ...base, k: "ail_add", pick: t.fAil, parts: [] }
      : { ...base, k: "hp", pick: "", parts: [{ sign: -1, kind: "num", v: Math.max(0, Math.round(amountOf({ parts: t.fDmg, min: null, max: null }, s, s, kit))) }] };
    const list = foeFx([eff], kit);
    if (!list.length) return t.fail === "ail" ? gmNote(b, kit, run, block, HT.gm.noAil) : undefined;
    const got = foeOn(b, kit, list, id, [id], t.n);
    if (got) texts.push(`${nameOf(b, id)} ${got}`);
  }
  if (texts.length) sys1(b, kit, "room", HT.line.hurt(t.n, texts.join(" · ")));
}
