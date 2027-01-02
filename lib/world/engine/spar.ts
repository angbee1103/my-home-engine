/**
 * 대련의 라운드(W8-③-나 · 기획서 8장 · 시안 World-Battle "대련" · D11-W8-3 1-3 · 2장 ④ ⑤ · 3장 7 ~ 10번) — 기다림은 전투의 것(battleCast.ts의 BattleWait)에 `spar`가 붙은 것이에요.
 * 그래서 묶임 · 일시정지 · 끝나기 2분 전 알림 · 카드가 전투와 같은 길로 돌고, 다른 것은 라운드의 셈과 끝이에요.
 *
 * - **둘이 동시에**: 회복 · 아이템 · 스킬이 먼저, 그다음 공격. 한 갈래 안에서는 두 사람 다 **그 갈래가 시작할 때의 상대**를 보고 셈하고, 깎인 것은 다 낸 뒤에 한꺼번에 붙어요.
 *   그래서 먼저 맞고 쓰러져서 내 공격이 사라지는 일이 없어요. 행동 불가는 라운드가 시작할 때 걸려 있던 것만 봐요(이번 라운드의 스킬로 건 것은 다음 라운드부터).
 * - 맞는 쪽의 셈은 전투와 같아요(회피 → 방어값 → 받는 피해 줄이기). **총도 상대의 방어를 지나요**(확정 2026-12-25 — 적에게 쏠 때만 다 들어가요).
 * - 회복은 늘 나에게 · 펫 · 협동 스킬 · 드롭 · 처치 · 도주는 없어요.
 * - **가상 체력**: 체력 100 · 상태이상 없이 시작하는 사본(체력 · 걸린 효과 · 상태이상)으로 싸우고 끝나면 버려요. 장비 · 특성 · 걸려 있던 버프는 들고 가요.
 *   진짜에 남는 것은 쏜 탄환과 스킬의 비용 · 횟수뿐(확정 2026-12-27 — 체력을 쓰는 스킬은 가상 체력에서). 진짜 턴도 안 지나요.
 * - 실제 상태: 한 번 주고받을 때마다 1턴이 지나요(전투와 같게).
 */
import type { BattleCard, BLine } from "../battleCard";
import { SPAR } from "../limits";
import { AT } from "../textAil";
import { FT } from "../textBattle";
import { SPT, betText } from "../textSpar";
import { NO_BET, type SparBet } from "../spars";
import { ailTurn, takeAil } from "./ail";
import { groupOf, isEffect } from "./effects";
import { fix, over, turnPage, openRound, type Page } from "./battle";
import { fighters, inBattle, item, nameOf, put, set, skill, type BattleWait } from "./battleCast";
import { bodyStep, dies, endOfBar, mutName, turnsBy } from "./body";
import { moveBond } from "./bond";
import { deadLines, fallOne } from "./death";
import { heal } from "./heal";
import { syncPets, turnStart } from "./lively";
import { rowOf } from "./mutBattle";
import { enter, go, placeTurn, voidRun, type Board, type Run } from "./run";
import { fixAsk, handOver, unlock, type SparAsk } from "./sparAsk";
import { passTurn, stunned, turnMarks } from "./sheet";
import { counters, strike, type Add, type Round } from "./strike";
import type { AilRow, Effect, FxRow, Kit, Sheet } from "./types";

/**
 * 전투의 기다림에 붙는 대련의 몫 — ask = 신청(카드를 끝까지 고쳐요) · bets = 두 사람이 건 것 · dealt = 준 피해(상대의 체력이 실제로 줄어든 만큼) ·
 * v = 가상 체력의 사본(실제 상태면 없음) · win = 끝났을 때 이긴 사람(무승부면 빈 글)
 */
export type SparWait = { ask: SparAsk; bets: Record<string, SparBet>; dealt: Record<string, number>; v?: Record<string, SparBody>; win?: string };
export type SparBody = { hp: number; fx: FxRow[]; ails: readonly AilRow[] };

const foeOf = (w: Pick<BattleWait, "who">, id: string): string => w.who.find((c) => c !== id)!;
/** 대련 속의 그 사람 — 가상 체력이면 사본의 체력 · 효과 · 상태이상을 입힌 한 벌 */
export function sparSheet(b: Board, w: BattleWait, id: string): Sheet | undefined {
  const s = b.sheets.get(id);
  const v = w.spar?.v?.[id];
  return s && v ? { ...s, bars: { ...s.bars, hp: v.hp }, fx: v.fx, ails: v.ails, asay: "", gsay: "" } : s;
}
/** 가상 체력이면 한 벌들을 사본으로 바꾼 판(횟수 · 내놓는 것은 진짜 판과 같은 것) */
const boardOf = (b: Board, w: BattleWait): Board => (w.spar!.v ? { ...b, sheets: new Map([...b.sheets, ...w.who.flatMap((id): [string, Sheet][] => { const s = sparSheet(b, w, id); return s ? [[id, s]] : []; })]) } : b);

/** 가상 체력에서 뜻이 있는 효과만 — 오염도 · 정신력 · 게이지 · 행동 횟수 · 유대처럼 진짜를 바꾸는 것은 빼요(그런 것뿐인 스킬은 못 써요) */
const VIRT: ReadonlySet<string> = new Set(["stat", "roll", "atk", "def", "bat", "heal"]);
const virtOk = (e: unknown): boolean => { const k = (e as { k?: unknown } | null)?.k; return isEffect(k) && (VIRT.has(groupOf(k)) || ["hp", "ail_add", "ail_cure", "ail_resist", "stun"].includes(k)) && !(e as Effect).k.startsWith("pet_"); };
/** 대련의 kit — 펫(버프도) · 페어만 회복이 없어요. 가상 체력이면 아이템 · 오염도와 정신력의 회복도 없고, 회복 횟수도 안 세요 */
function sparKit(kit: Kit, w: BattleWait): Kit {
  const f = kit.fight!;
  const virt = !!w.spar!.v;
  return {
    ...kit,
    ...(kit.live ? { live: { ...kit.live, petOn: false, far: [], petFx: new Map() } } : {}),
    ...(kit.pair ? { pair: { ...kit.pair, on: false } } : {}),
    fight: { ...f, ...(virt ? { free: true as const } : {}), set: { ...f.set, pet: false, item: f.set.item && !virt }, heal: virt ? { ...f.heal, pol: { ...f.heal.pol, who: "off" }, men: { ...f.heal.men, who: "off" } } : f.heal },
    ...(virt && kit.skills ? { skills: (id) => kit.skills!(id).map((d) => ({ ...d, eff: d.eff.filter(virtOk) })) } : {}),
  };
}
/** 한 사람의 쪽에서 본 대련 — 상대가 적 줄이에요(번호 = 캐릭터 번호). 행동 줄 · 낼 수 있나 · 라운드의 셈이 모두 이것으로 */
export function sparSide(b: Board, kit: Kit, w: BattleWait, id: string): { b: Board; kit: Kit; w: BattleWait } {
  const B = boardOf(b, w);
  const K = sparKit(kit, w);
  const foe = B.sheets.get(foeOf(w, id));
  return { b: B, kit: K, w: { ...w, side: true, who: [id], out: {}, foes: foe ? [{ ...rowOf(foe, inBattle(K)), hp: foe.alive ? foe.bars.hp : 0 }] : [] } };
}

/* ── 시작 ── */

export function openSpar(b: Board, kit: Kit, run: Run, ask: SparAsk, bet: SparBet): void {
  const who = [ask.me, ask.to];
  const v = ask.real ? undefined : Object.fromEntries(who.map((id): [string, SparBody] => [id, { hp: SPAR.hp, fx: b.sheets.get(id)!.fx, ails: [] }]));
  const w: BattleWait = {
    t: "battle", block: ask.block, card: "", round: 1, foes: [], who, acts: {}, out: {}, ends: null, left: null, prev: [{ t: SPT.begin(nameOf(b, ask.me), nameOf(b, ask.to), ask.real, ask.max) }],
    spar: { ask, bets: { [ask.me]: ask.bet, [ask.to]: bet }, dealt: { [ask.me]: 0, [ask.to]: 0 }, ...(v ? { v } : {}) },
  };
  run.wait = w;
  openRound(b, kit, run, w);
}
/** 카드에 붙는 것(결과 전에는 무엇을 냈나가 어디에도 없어요 — P4) */
export function sparFace(b: Board, w: BattleWait, over: boolean): NonNullable<BattleCard["spar"]> {
  const S = w.spar!;
  return { real: !S.v, max: S.ask.max, bets: w.who.map((id) => ({ n: nameOf(b, id), t: betText(S.bets[id] ?? NO_BET, b.coin) })), win: over ? (S.win ?? "") : null };
}
export const sparText = (b: Board, w: BattleWait): string => SPT.title(w.round, w.spar!.ask.max, nameOf(b, w.who[0]!), nameOf(b, w.who[1]!));

/* ── 라운드 ── */

type Hurt = { hp: number; fx: FxRow[]; ails: AilRow[] };
/** 상대에게 간 것만 — 줄어든 체력 · 새로 걸린 효과 · 새로 걸리거나 바뀐 상태이상 */
const hurtOf = (was: Sheet, now: Sheet): Hurt => ({
  hp: was.bars.hp - now.bars.hp, fx: now.fx.filter((f) => !was.fx.some((x) => x.id === f.id)),
  ails: (now.ails ?? []).filter((r) => { const x = was.ails?.find((y) => y.ail === r.ail); return !x || x.n !== r.n || x.left !== r.left || x.until !== r.until; }),
});
const wear = (s: Sheet, h: Hurt): Sheet => ({
  ...s, bars: { ...s.bars, hp: Math.min(100, Math.max(0, s.bars.hp - h.hp)) }, ...(h.fx.length ? { fx: [...s.fx, ...h.fx] } : {}),
  ...(h.ails.length ? { ails: [...(s.ails ?? []).filter((r) => !h.ails.some((x) => x.ail === r.ail)), ...h.ails] } : {}),
});
const GUARDS: ReadonlySet<string> = new Set(["def", "dodge", "dmg_cut", "taunt", "cover", "counter"]);

export function resolveSpar(b: Board, kit0: Kit, run: Run, timeout: boolean): void {
  const w = run.wait as BattleWait;
  const S = w.spar!;
  const virt = !!S.v;
  const L: BLine[] = [];
  const add: Add = (t, c) => void L.push({ t, ...(c ? { c } : {}) });
  const n = (id: string) => nameOf(b, id);
  const [one, two] = w.who as [string, string];
  // 항복 — 이번 라운드의 다른 행동은 안 나가요
  const quit = w.who.filter((id) => w.acts[id]?.t === "yield");
  if (quit.length) {
    for (const id of quit) add(SPT.line.yield(n(id)), "wn");
    return finish(b, kit0, run, w, { L, casts: [] }, quit.length === 2 ? { win: "", why: SPT.line.why.bothYield } : { win: foeOf(w, quit[0]!), why: SPT.line.why.yield(n(quit[0]!)) });
  }
  // 둘 다 시간 안에 안 냈으면 무승부로 끝나요(아무도 없는 방에 라운드 카드가 끝없이 쌓이지 않게)
  if (w.who.every((id) => !w.acts[id])) {
    add(SPT.line.none);
    return finish(b, kit0, run, w, { L, casts: [] }, { win: "", why: SPT.line.why.none });
  }
  const B = boardOf(b, w);
  const K = inBattle(sparKit(kit0, w), w);
  const at = new Map(w.who.map((id) => [id, b.sheets.get(id)!.bars]));
  const casts: Page["casts"] = [];
  const got: Round["got"] = new Map();
  w.taken ??= {};
  const late = new Set(timeout ? w.who.filter((id) => !w.acts[id]) : []);
  const seq = [...(w.seq ?? []).filter((id) => w.who.includes(id)), ...w.who.filter((id) => !(w.seq ?? []).includes(id))];
  const stun = new Set(w.who.filter((id) => stunned(B.sheets.get(id)!, "battle", K)));
  const marks = new Map(w.who.map((id) => [id, turnMarks(B.sheets.get(id)!)]));
  const roundOf = (id: string, foes: Round["foes"]): Round => ({
    b: B, kit: K, foes, full: set(kit0).log === "full", add, hits: new Map(), got, back: new Set(), casts, taken: w.taken!, put: (c, s) => put(B, c, s), name: n, fighters: () => [id], late, as: id, duel: true,
  });
  /** 한 갈래 — 저마다 갈래가 시작할 때의 두 사람으로 셈하고, 다 낸 뒤에 상대에게 간 것을 붙여요 */
  const phase = (ids: readonly string[], work: (id: string, side: ReturnType<typeof sparSide>) => void) => {
    const was = new Map(w.who.map((id) => [id, B.sheets.get(id)!]));
    const mine = new Map(was);
    const hurt = new Map<string, Hurt>();
    for (const id of ids) {
      for (const [c, s] of was) B.sheets.set(c, s);
      const foe = foeOf(w, id);
      const side = { b: B, kit: sparKit(kit0, w), w: { ...w, side: true as const, who: [id], out: {}, foes: [{ ...rowOf(was.get(foe)!, K), hp: Math.max(1, was.get(foe)!.bars.hp) }] } };
      work(id, side);
      if (side.w.used !== w.used) w.used = side.w.used;
      mine.set(id, B.sheets.get(id)!);
      hurt.set(foe, hurtOf(was.get(foe)!, B.sheets.get(foe)!));
    }
    for (const id of w.who) {
      const h = hurt.get(id);
      const s = h ? wear(mine.get(id)!, h) : mine.get(id)!;
      if (h) S.dealt[foeOf(w, id)] = (S.dealt[foeOf(w, id)] ?? 0) + Math.max(0, mine.get(id)!.bars.hp - s.bars.hp);
      B.sheets.set(id, s);
      if (s !== was.get(id)) b.out.turned.add(id);
    }
  };
  for (const id of seq) {
    if (late.has(id) || !w.acts[id]) add(FT.line.late(n(id), set(kit0).miss === "hit"));
    else if (stun.has(id)) add(FT.line.stun(n(id)));
  }
  const able = seq.filter((id) => w.acts[id] && !stun.has(id));
  const hits = able.filter((id) => w.acts[id]!.t === "hit" || w.acts[id]!.t === "gun");
  // ① 회복 · 아이템 · 스킬
  phase(able.filter((id) => !hits.includes(id)), (id, side) => {
    const a = w.acts[id]!;
    const r = roundOf(id, side.w.foes);
    if (a.t === "item") return item(r, side.kit, side.w, id, a);
    if (a.t === "skill") return skill(r, side.kit, side.w, id, a);
    if (a.t !== "heal") return;
    const x = heal(B.sheets, id, id, a.k, a.lv, inBattle(side.kit, side.w));
    if (!x.ok) return add(FT.line.healNo(n(id), x.why === "heal_none"));
    put(B, id, x.to);
    add(x.text, "ok");
  });
  // 이번 라운드의 공격에 쓰이는 것(맞을 때 쓰는 것 · 때리는 사람의 것)은 방금 걸렸어도 한 번 쓴 것으로 세요 — 전투의 "N턴"과 같게(D11-W8-1b 12장). 행동 못 함은 다음 라운드부터라 안 세요
  for (const id of w.who) marks.get(id)!.push(...B.sheets.get(id)!.fx.flatMap((f) => (f.ends === "turn" && f.k !== "stun" && (GUARDS.has(f.k) || hits.includes(id)) && !marks.get(id)!.includes(f.id) ? [f.id] : [])));
  // ② 공격
  phase(hits, (id, side) => {
    const a = w.acts[id]!;
    if (a.t === "hit" || a.t === "gun") strike(roundOf(id, side.w.foes), id, { ...a, foe: foeOf(w, id) });
  });
  // 받은 피해 반격 — 쓰러진 사람은 못 해요
  for (const id of seq) {
    const foe = foeOf(w, id);
    const was = B.sheets.get(foe)!.bars.hp;
    if (B.sheets.get(id)!.bars.hp > 0 && was > 0) counters(roundOf(id, [rowOf(B.sheets.get(foe)!, K)]));
    S.dealt[id]! += was - B.sheets.get(foe)!.bars.hp;
  }
  // 가상 체력: 진짜에 남는 것 — 쏜 탄환과 스킬의 비용(가방 · 행동 횟수 · 오염도 · 정신력). 여기까지에 가상 체력 대련에서 이것들을 바꾸는 다른 길은 없어요(virtOk)
  if (virt)
    for (const id of w.who) {
      const [real, c] = [b.sheets.get(id)!, B.sheets.get(id)!];
      if (real.bag !== c.bag || real.acts !== c.acts || real.bars.pol !== c.bars.pol || real.bars.men !== c.bars.men) put(b, id, { ...real, bag: c.bag, ...(c.acts ? { acts: c.acts } : {}), bars: { ...c.bars, hp: real.bars.hp } });
    }
  const fell = virt ? turnVirt(b, B, kit0, w, marks, add) : turnReal(b, kit0, w, marks, at, add);
  const max = S.ask.max;
  const page = { L, casts };
  if (fell.length === 2) return finish(b, kit0, run, w, page, { win: "", why: SPT.line.why.both });
  if (fell.length) return finish(b, kit0, run, w, page, { win: foeOf(w, fell[0]!), why: SPT.line.why.fell(n(fell[0]!)) });
  if (max && w.round >= max) {
    const [x, y] = [S.dealt[one]!, S.dealt[two]!];
    return finish(b, kit0, run, w, page, { win: x === y ? "" : x > y ? one : two, why: SPT.line.why.turns(n(one), x, n(two), y) });
  }
  turnPage(b, kit0, run, w, page, false);
}
/** 가상 체력의 턴 끝 — 사본에 걸린 것만 지나가요(걸린 효과의 N턴 · 상태이상). 돌려주는 것 = 쓰러진 사람 */
function turnVirt(b: Board, B: Board, kit0: Kit, w: BattleWait, marks: Map<string, string[]>, add: Add): string[] {
  const K = inBattle(sparKit(kit0, w), w);
  const fell: string[] = [];
  for (const id of w.who) {
    let s = B.sheets.get(id)!;
    // 장비의 남은 턴 · 광기 증상은 진짜의 것이라 안 줄어요
    const m = marks.get(id)!.filter((x) => s.fx.some((f) => f.id === x) || x.startsWith("ail:"));
    if (s.bars.hp > 0) s = ailTurn(s, K, m);
    if (s.bars.hp > 0) s = passTurn(s, K, m);
    const said = takeAil(s);
    if (said.text) add(AT.line(nameOf(b, id), said.text), "wn");
    s = said.s;
    w.spar!.v![id] = { hp: s.bars.hp, fx: s.fx, ails: s.ails ?? [] };
    if (s.bars.hp > 0) continue;
    fell.push(id);
    add(SPT.line.fell(nameOf(b, id)), "wn");
  }
  return fell;
}
/** 실제 상태의 턴 끝 — 전투의 라운드 끝과 같은 차례. 쓰러지면 세계 설정대로: 기절(체력 1 · 사망도 변이도 없음) / 사망 · 변이 규칙대로 */
function turnReal(b: Board, kit0: Kit, w: BattleWait, marks: Map<string, string[]>, at: ReadonlyMap<string, Sheet["bars"]>, add: Add): string[] {
  const kit = inBattle(kit0, w);
  const fell: string[] = [];
  for (const id of w.who) {
    let s = b.sheets.get(id)!;
    const down = () => b.sheets.get(id)!.bars.hp <= 0;
    // 쓰러진 사람에게는 매 턴 효과가 안 나요(저절로 회복으로 일어나지 않게) · 남은 턴은 누구나 하나 줄어요
    if (!down()) {
      s = turnStart(s, kit, marks.get(id)!);
      put(b, id, s);
      const t = down() ? "" : placeTurn(b, kit, id);
      if (t) add(t);
    }
    s = passTurn(b.sheets.get(id)!, kit, marks.get(id)!);
    const said = takeAil(s);
    if (said.text) add(AT.line(nameOf(b, id), said.text), "wn");
    put(b, id, said.s);
  }
  for (const id of w.who) {
    const got = kit0.spar?.down === "rule" ? byRule(b, kit0, id) : faint(b, kit0, id, at.get(id)!);
    for (const t of got.lines) add(t, "wn");
    if (got.fell) fell.push(id);
  }
  for (const id of syncPets(kit0, b.sheets)) b.out.faced.add(id);
  return fell;
}
function byRule(b: Board, kit: Kit, id: string): { fell: boolean; lines: string[] } {
  const was = b.sheets.get(id)!.mut;
  const got = fallOne(b, kit, id);
  const fell = got.died || (!was && !!b.sheets.get(id)!.mut);
  return { fell, lines: got.died ? [...got.lines, FT.line.dead(nameOf(b, id))] : got.lines };
}
/** 기절하고 끝 — 체력은 1 · 끝에 닿은 오염도와 정신력은 이 라운드가 시작할 때의 값으로(대련으로는 사망도 변이도 안 해요). 도달 문구와 광기 증상은 그대로 나와요 */
function faint(b: Board, kit: Kit, id: string, at: Sheet["bars"]): { fell: boolean; lines: string[] } {
  const s = b.sheets.get(id)!;
  const falls = (x: Sheet) => dies(x, kit) || turnsBy(x, kit) !== null;
  const safe = (x: Sheet): Sheet => {
    const bars = { ...x.bars, hp: Math.max(1, x.bars.hp) };
    for (const k of ["pol", "men"] as const) if (endOfBar(kit.rules, k) !== "none" && bars[k] === (k === "pol" ? 100 : 0)) bars[k] = at[k];
    return { ...x, bars, mut: s.mut ?? null };
  };
  let fell = falls(s);
  const t = fell ? safe(s) : s;
  const got = bodyStep(t, kit);
  let end = got.s;
  // 도달 문구나 증상의 효과가 또 쓰러뜨렸으면 거기서도 기절로
  if (got.died || (end.mut && !s.mut)) {
    fell = true;
    end = safe(end);
    end = { ...end, chk: end.bars };
  }
  if (end !== s) put(b, id, end);
  const lines = got.lines.filter((x) => !(!s.mut && got.s.mut && x.includes(mutName(kit, got.s.mut.bar))));
  return { fell, lines: fell ? [...lines, SPT.line.faint(nameOf(b, id))] : lines };
}

/* ── 끝 ── */

/** 끝까지 한 대련 — 걸린 것을 이긴 쪽에게(무승부면 각자) · 유대(세계 설정) · 신청 카드도 "종료"로 */
function finish(b: Board, kit: Kit, run: Run, w: BattleWait, page: Page, res: { win: string; why: string }): void {
  const S = w.spar!;
  const L = page.L;
  const n = (id: string) => nameOf(b, id);
  S.win = res.win ? n(res.win) : "";
  L.push({ t: SPT.line.end(res.why, S.win), c: "ok" });
  const any = w.who.some((id) => S.bets[id]?.i || S.bets[id]?.coin);
  free(b, w);
  if (any && !res.win) L.push({ t: SPT.line.back });
  if (any && res.win) {
    const lost = foeOf(w, res.win);
    const x = handOver(b, kit, lost, res.win, S.bets[lost] ?? NO_BET);
    if (x.got) L.push({ t: SPT.line.take(S.win, x.got), c: "ok" });
    if (x.kept) L.push({ t: SPT.line.kept(S.win, x.kept) });
  }
  const up = kit.bond?.on ? (kit.spar?.bond ?? 0) : 0;
  const c = up ? moveBond(b.sheets, kit, w.who[0]!, w.who[1]!, up) : null;
  if (c) {
    for (const id of w.who) b.out.turned.add(id);
    L.push({ t: SPT.line.bond(n(c.who), n(c.mate), kit.bond!.set.name, c.by, c.to), c: "ok" });
  }
  const last = S.bets[S.ask.to] ?? NO_BET;
  turnPage(b, kit, run, w, page, true);
  fixAsk(b, run, S.ask, "end", last, S.win);
  leave(b, w);
  run.wait = null;
  run.bound = [];
  deadLines(b, kit);
  enter(run, "flee"); // 갈래가 비어 있어서 그대로 흐름의 끝
  go(b, kit);
}
/** 걸린 것을 풀어요 */
const free = (b: Board, w: BattleWait): void => { for (const id of w.who) unlock(b, id, w.spar!.bets[id] ?? NO_BET); };
/** "이번 전투" 효과의 끝 — 실제 상태로 한 대련만(가상 체력은 진짜가 안 바뀌어요) */
const leave = (b: Board, w: BattleWait): void => { if (!w.spar!.v) over(b, w); };
/** 결과 없이 끝날 때(GM의 강제로 끝내기 · 방을 떠남 · 대련 밖의 까닭으로 사망) — 걸린 것은 각자 · 유대도 안 올라요 */
export function voidSpar(b: Board, kit: Kit, run: Run): void {
  const w = run.wait as BattleWait;
  free(b, w);
  fix(b, kit, run, w, "void");
  fixAsk(b, run, w.spar!.ask, "void", w.spar!.bets[w.spar!.ask.to] ?? NO_BET);
  leave(b, w);
}
/** 볼 때 계산 — 빠진 사람이 있으면 결과 없이 · 시간 끝 · 둘 다 냄. 바뀐 것이 있으면 true */
export function settleSpar(b: Board, kit: Kit, run: Run): boolean {
  const w = run.wait as BattleWait;
  if (w.who.some((id) => !b.chars.some((c) => c.id === id && c.alive) || !b.sheets.get(id)?.alive || !!b.sheets.get(id)!.mut)) return void voidRun(b, kit), true;
  if (w.left !== null) return false;
  if (w.ends !== null && w.ends <= kit.now) return resolveSpar(b, kit, run, true), true;
  if (fighters(w).every((c) => w.acts[c])) return resolveSpar(b, kit, run, false), true;
  return false;
}
