/**
 * 대련의 신청 · 대답 · 걸기(W8-③-나 · 시안 World-Battle "대련 신청" · D11-W8-3 1-3 · 2장 ⑤ · 3장 6번 · 9번). 대련의 라운드는 spar.ts예요.
 *
 * - 신청한 사람만 묶이고(다른 방 행동), 신청받은 사람은 수락한 뒤에 묶여요. 대답이 없으면 전투의 턴 제한시간 뒤 거절로 봐요(변이 전투 신청과 같게).
 * - **걸린 것은 빼지 않고 잠가요** — 물건은 held · 돈은 dareC. 어느 길로 끝나도(거절 · 취소 · 강제로 끝내기 · 방을 떠남) 풀려요.
 * - 할 수 있나는 신청할 때와 수락할 때 두 번 다 봐요. 신청할 때는 **내 것만**(상대의 횟수 · 돈은 남에게 안 보이는 값이라) — 상대 가방의 자리는 교환과 같게 봐요.
 * - 하루 횟수 · 행동 횟수는 수락해서 시작하는 순간 두 사람 모두에게서. 거절 · 취소면 안 세요.
 */
import { BAG } from "../limits";
import { SPT, betText } from "../textSpar";
import type { SparAskCard } from "../sparCard";
import { NO_BET, type SparAskIn, type SparBet, type SparSet, type SparWant } from "../spars";
import { ACT_SYS, spendAct } from "./acts";
import { take } from "./bag";
import { nameOf, put, set, type Blk } from "./battleCast";
import { todayOf } from "./questBlock";
import { actors, bump, countOf, emit, enter, go, noRun, voidRun, type Act, type Board, type Run, type RunRes, type RunWhy } from "./run";
import { openSpar } from "./spar";
import { grant, pick, put as putIn, type Parcel } from "./trade";
import type { BagRow, ItemDef, Kit, Sheet } from "./types";

/** 수락을 기다려요 — me = 신청한 사람 · to = 신청받은 사람 · bet = 신청한 사람이 건 것 */
export type SparAsk = { t: "sparask"; block: string; card: string; me: string; to: string; real: boolean; max: number; memo: string; bet: SparBet; ends: number };
export type SparWhy = Extract<RunWhy, "spar_off" | "spar_real" | "spar_dare" | "spar_mut" | "spar_day" | "spar_who" | "spar_gone" | "act_none" | "item_gone" | "item_nogive" | "item_held" | "item_quest" | "no_money" | "no_room" | "to_full" | "room_busy" | "char_busy" | "char_dead" | "not_in_room">;
type No = { ok: false; why: SparWhy; msg?: string };
const no = (why: SparWhy, msg?: string): No => ({ ok: false, why, ...(msg ? { msg } : {}) });
const setOf = (kit: Kit): SparSet => kit.spar!;
/** 대련을 할 수 있는 세계인가 — 대련 · 전투를 켰고 체력이 있어야(변이 전투와 같게) */
export const sparOn = (b: Pick<Board, "sys">, kit: Kit): boolean => b.sys.spar && b.sys.battle && !!kit.fight && !!kit.spar && kit.rules.bars.hp.on;

/** 하루 횟수의 열쇠 — 네 번째 칸이 캐릭터라 세계를 나가면 같이 지워져요(board.ts ownerOf). 하루 = 행동 횟수를 채우는 기준 */
export const sparKey = (char: string, today: string): string => `s:spar:c:${char}:${today}`;

/* ── 걸기 · 풀기 ── */

const isBet = (x: SparWant | SparBet): boolean => x.i !== null || x.coin > 0;
/** 걸 수 있나 — 물건은 교환과 같은 검사(주고받기를 끈 것 · 장착 중 · 이미 잠긴 것 · 퀘스트 물건) · 돈은 가진 만큼 */
function readBet(s: Sheet, x: SparWant, kit: Kit): No | { ok: true; bet: SparBet; p: { p: Parcel; it: ItemDef } | null } {
  if (isBet(x) && !setOf(kit).dare) return no("spar_dare");
  if (x.coin > s.money) return no("no_money");
  if (!x.i) return { ok: true, bet: { i: null, coin: x.coin }, p: null };
  const got = pick(s, x.i.row, x.i.c, kit);
  if (!got.ok) return no(got.why as SparWhy);
  return { ok: true, bet: { i: { row: x.i.row, n: got.it.n, c: x.i.c }, coin: x.coin }, p: got };
}
/** 잠가요 — 가방과 지갑에는 그대로 있어요 */
function lock(b: Board, id: string, x: SparBet): void {
  if (!isBet(x)) return;
  const s = b.sheets.get(id)!;
  put(b, id, { ...s, money: s.money - x.coin, dareC: (s.dareC ?? 0) + x.coin, ...(x.i ? { held: { ...s.held, [x.i.row]: (s.held[x.i.row] ?? 0) + x.i.c } } : {}) });
}
/** 풀어요(그대로 각자에게) */
export function unlock(b: Board, id: string, x: SparBet): void {
  const s = b.sheets.get(id);
  if (!s || !isBet(x)) return;
  const coin = Math.min(x.coin, s.dareC ?? 0);
  const held = { ...s.held };
  if (x.i) {
    const left = (held[x.i.row] ?? 0) - x.i.c;
    if (left > 0) held[x.i.row] = left;
    else delete held[x.i.row];
  }
  put(b, id, { ...s, money: s.money + coin, dareC: (s.dareC ?? 0) - coin, held });
}
/** 진 사람(from)이 건 것을 이긴 사람(to)에게 — 둘 다 푼 뒤에 불러요. 그사이 없어진 물건은 건너뛰어요 · 가방이 찼으면 〈받을 것〉으로 */
export function handOver(b: Board, kit: Kit, from: string, to: string, x: SparBet): { got: string; kept: string } {
  const out = { got: "", kept: "" };
  let [f, t] = [b.sheets.get(from)!, b.sheets.get(to)!];
  const coin = Math.min(x.coin, f.money);
  f = { ...f, money: f.money - coin };
  t = { ...t, money: Math.min(BAG.moneyMax, t.money + coin) };
  const row = x.i ? f.bag.find((r) => r.id === x.i!.row && r.slot === null) : undefined;
  const it = row && kit.item(row.item);
  let had: SparBet["i"] = null;
  if (x.i && row && it) {
    const n = Math.min(x.i.c, row.n);
    f = { ...f, bag: take(f, row.id, n).bag };
    had = { ...x.i, c: n };
    const whole = putIn(t, { item: it.id, grade: row.grade, n, left: row.left }, it, kit);
    if (whole) t = whole;
    else if (row.left === null) {
      const g = grant(t, it, n, kit, "spar", row.grade);
      t = g.s;
      if (g.kept) out.kept = betText({ i: { ...x.i, c: g.kept }, coin: 0 }, b.coin);
    } else t = { ...t, bag: [...t.bag, { id: kit.id(), item: it.id, grade: row.grade, n, left: row.left, until: null, slot: null, at: 0, ord: t.bag.reduce((a, r) => Math.max(a, r.ord), 0) + 1 } satisfies BagRow] }; // 반쯤 쓴 장비는 〈받을 것〉이 남은 횟수를 몰라서, 자리가 없어도 가방에
  }
  put(b, from, f);
  put(b, to, t);
  if (had || coin) out.got = betText({ i: had, coin }, b.coin);
  return out;
}

/* ── 할 수 있나 ── */

/** 하루 횟수 · 행동 횟수가 남았나(Y185) */
function countWhy(b: Board, kit: Kit, id: string): No | null {
  const S = setOf(kit);
  if (S.day && countOf(b, sparKey(id, todayOf(b, kit))) >= S.day) return no("spar_day");
  if (S.act && b.sys[ACT_SYS[S.act]] && !spendAct(b.sheets.get(id)!, kit, S.act, S.actN)) return no("act_none", S.act);
  return null;
}
/** 시작하는 순간 — 두 사람 모두에게서 세요 */
function countUp(b: Board, kit: Kit, id: string): void {
  const S = setOf(kit);
  if (S.day) bump(b, sparKey(id, todayOf(b, kit)));
  if (S.act && b.sys[ACT_SYS[S.act]]) put(b, id, spendAct(b.sheets.get(id)!, kit, S.act, S.actN)!);
}
const live = (b: Board, id: string): boolean => b.chars.some((c) => c.id === id && c.alive) && b.sheets.get(id)?.alive === true;
/** 대련할 수 있는 상대 — 이 방에서 지금 행동할 수 있는, **다른 사람의** 변이하지 않은 캐릭터 */
export function sparFoes(b: Board, me: string): string[] {
  const own = b.chars.find((c) => c.id === me)?.owner;
  return actors(b).filter((c) => c.id !== me && c.owner !== own && live(b, c.id) && !b.sheets.get(c.id)!.mut).map((c) => c.id);
}

/* ── 카드 ── */

function card(b: Board, run: Run, w: SparAsk, st: SparAskCard["st"], bet: SparBet | null, win: string | null): SparAskCard {
  return {
    v: 1, t: "sparask", run: run.id, block: w.block, st, me: { id: w.me, n: nameOf(b, w.me) }, to: { id: w.to, n: nameOf(b, w.to) }, real: w.real, max: w.max, memo: w.memo,
    bets: { me: betText(w.bet, b.coin), to: bet ? betText(bet, b.coin) : null }, ends: st === "wait" ? new Date(w.ends).toISOString() : null, win,
  };
}
const textOf = (b: Board, w: Pick<SparAsk, "me" | "to">) => SPT.text(nameOf(b, w.me), nameOf(b, w.to));
/** 신청 카드를 고쳐요 — bet = 상대가 건 것(수락한 뒤) · win = 끝났을 때 이긴 사람의 이름(무승부면 빈 글) */
export function fixAsk(b: Board, run: Run, w: SparAsk, st: SparAskCard["st"], bet: SparBet | null = null, win: string | null = null): void {
  b.out.fixes.push({ room: b.room, id: w.card, card: card(b, run, w, st, bet, win), text: textOf(b, w) });
  b.out.runChanged = true;
}

/* ── 신청 · 대답 ── */

export function askSpar(b: Board, kit: Kit, me: string, to: string, x: SparAskIn): { ok: true } | No {
  if (!sparOn(b, kit)) return no("spar_off");
  const c = b.chars.find((q) => q.id === me);
  if (!c) return no("not_in_room");
  if (!live(b, me)) return no("char_dead");
  if (b.run || b.timer) return no("room_busy");
  if (c.busy) return no("char_busy");
  const s = b.sheets.get(me)!;
  if (s.mut) return no("spar_mut");
  if (!sparFoes(b, me).includes(to)) return no("spar_who");
  if (x.real && !setOf(kit).real) return no("spar_real");
  const cnt = countWhy(b, kit, me);
  if (cnt) return cnt;
  const got = readBet(s, x.bet, kit);
  if (!got.ok) return got;
  if (got.p && !putIn(b.sheets.get(to)!, got.p.p, got.p.it, kit)) return no("to_full");
  const blk: Blk = { id: kit.id(), t: "battle", v: { memo: "", once: "no", foes: [], fstat: "", fdc: 0, intro: "" }, br: [] };
  const run: Run = { ...noRun(SPT.run, me, kit.now), id: kit.id(), entry: "spar", snap: [blk], day: b.day };
  const w: SparAsk = { t: "sparask", block: blk.id, card: "", me, to, real: x.real, max: x.max, memo: x.memo, bet: got.bet, ends: kit.now + set(kit).turn * 60_000 };
  b.run = run;
  run.wait = w;
  run.bound = [me]; // 신청받은 사람은 수락한 뒤에 묶여요(신청만으로 다른 방의 일을 막지 않게)
  lock(b, me, got.bet);
  b.out.runChanged = true;
  w.card = emit(b, kit, { room: b.room, kind: "sparask", scope: "room", to: [], by: null, name: "", text: textOf(b, w), card: card(b, run, w, "wait", null, null) }).id;
  b.out.notes.push({ kind: "w_battle", to: "room", chars: [to] });
  return { ok: true };
}
/** [수락하고 시작] · [거절] — 신청받은 캐릭터의 주인만 / [신청 취소] — 신청한 캐릭터의 주인만 */
export function sparAskAct(b: Board, kit: Kit, run: Run, char: string | null, act: Act): RunRes {
  const w = run.wait as SparAsk;
  if (act.t === "drop") {
    if (char !== w.me) return { ok: false, why: "not_yours" };
    close(b, kit, run, "cancel");
    return { ok: true };
  }
  if (act.t !== "yes") return { ok: false, why: "bad_pick" };
  if (char !== w.to) return { ok: false, why: "not_yours" };
  if (!act.on) return close(b, kit, run, "no"), { ok: true };
  return accept(b, kit, run, w, act.dare ?? { i: null, coin: 0 });
}
function accept(b: Board, kit: Kit, run: Run, w: SparAsk, want: SparWant): RunRes {
  if (!sparOn(b, kit)) return no("spar_off");
  if (w.real && !setOf(kit).real) return no("spar_real");
  if (b.chars.find((c) => c.id === w.to)?.busy) return no("char_busy");
  const [me, to] = [b.sheets.get(w.me)!, b.sheets.get(w.to)!];
  if (to.mut) return no("spar_mut");
  const cnt = countWhy(b, kit, w.to);
  if (cnt) return cnt;
  // 신청한 사람이 그사이 모자라졌으면 까닭은 안 알려요(남의 횟수라)
  if (countWhy(b, kit, w.me)) return no("spar_gone");
  const got = readBet(to, want, kit);
  if (!got.ok) return got;
  // 이긴 쪽이 다 받을 자리가 있나 — 양쪽 다 다시 봐요
  if (got.p && !putIn(me, got.p.p, got.p.it, kit)) return no("to_full");
  const mine = w.bet.i ? me.bag.find((r) => r.id === w.bet.i!.row) : undefined;
  const it = mine && kit.item(mine.item);
  if (w.bet.i && mine && it && !putIn(to, { item: it.id, grade: mine.grade, n: w.bet.i.c, left: mine.left }, it, kit)) return no("no_room");
  for (const id of [w.me, w.to]) countUp(b, kit, id);
  lock(b, w.to, got.bet);
  fixAsk(b, run, w, "on", got.bet);
  openSpar(b, kit, run, w, got.bet);
  return { ok: true };
}
/** 볼 때 계산 — 둘 가운데 하나라도 방을 떠났거나 사망했거나 변이하면 결과 없이 · 시간이 끝나면 거절. 바뀐 것이 있으면 true */
export function settleSparAsk(b: Board, kit: Kit, run: Run): boolean {
  const w = run.wait as SparAsk;
  if ([w.me, w.to].some((id) => !live(b, id) || b.sheets.get(id)!.mut)) return void voidRun(b, kit), true;
  if (w.ends > kit.now) return false;
  close(b, kit, run, "no");
  return true;
}
export function voidSparAsk(b: Board, run: Run): void {
  const w = run.wait as SparAsk;
  unlock(b, w.me, w.bet);
  fixAsk(b, run, w, "void");
}
/** 대련 없이 끝나요 — 걸린 것이 풀려요 */
function close(b: Board, kit: Kit, run: Run, st: "no" | "cancel"): void {
  const w = run.wait as SparAsk;
  unlock(b, w.me, w.bet);
  fixAsk(b, run, w, st);
  run.wait = null;
  run.bound = [];
  enter(run, "flee"); // 갈래가 비어 있어서 그대로 흐름의 끝
  go(b, kit);
}
/** 이 흐름이 지금 잠그고 있는 것(서버가 잠금 표에 적어요 — server/board.ts) */
export function betsOf(run: Run | null): { char: string; bet: SparBet }[] {
  const w = run?.wait;
  if (w?.t === "sparask") return isBet(w.bet) ? [{ char: w.me, bet: w.bet }] : [];
  if (w?.t !== "battle" || !w.spar) return [];
  return w.who.flatMap((char) => { const bet = w.spar!.bets[char] ?? NO_BET; return isBet(bet) ? [{ char, bet }] : []; });
}
