/**
 * 퀘스트가 판에서 하는 일(W6-② · D11-W6-2 4장 · 6장) — [퀘스트] 블록 · 창의 [받기] · [완료하기]가 같은 함수를 써요.
 *
 * - 방 모두가 보는 카드에는 이름 · 받은 캐릭터 · 완수 조건의 글 · 보상(물건 · 화폐 · 효과)만. 호감도는 그 캐릭터의 주인 · GM 쪽에게만 가는 줄로(Y100).
 * - 보상 물건이 가방에 다 안 들어가면 나머지는 〈받을 것〉에(엔진이 주는 것 — D6b 18장 ③).
 * - "나중에 편지"(W7-③)는 실제 다음 날 아침에 도착해요 — 보낸 사람은 퀘스트에 고른 MPC · 없으면 그 퀘스트를 준 MPC · 그것도 없으면 퀘스트 이름(D11-W7-3 2장 ② · ③).
 * - 유대(W7-⑤)는 같이 완료한 사람들끼리 모두 · 혼자 완료하면 같은 방 사람들과. 유대는 모두가 보는 값이라 줄도 방 전체에.
 */
import type { QuestCard } from "../flowCards";
import { BAG } from "../limits";
import type { QuestDef } from "../quests";
import { questLetterAt } from "../letters";
import { LT } from "../textLetter";
import { MT } from "../textMpc";
import { goalText, QT, type NameOf } from "../textQuest";
import { TT } from "../textTrade";
import { rewFx } from "./questText";
import type { QuestV } from "./blocks";
import { bondLines, bondOn } from "./bond";
import { UT } from "../textBond";
import { bondMove, effectBlock, type GiveCard, type Hand } from "./happen";
import { favorOn, favorSay, moveFavor } from "./mpc";
import { closeRow, markPlace, payGoals, rowOf, startQuest, takeWhy, teamOf } from "./quest";
import { condCtx, emit, gmNote, hand, sendLetter, type Board, type Run } from "./run";
import { grant } from "./trade";
import type { Kit } from "./types";

/** 오늘의 열쇠 — 세계 일차 기준이면 이 흐름이 막 넘긴 일차로 */
export const todayOf = (b: Pick<Board, "day">, kit: Pick<Kit, "today">): string => ((kit.today ?? "").startsWith("d:") ? `d:${b.day}` : (kit.today ?? ""));
export const areaOf = (b: Board): string | null => (b.place ? b.places.get(b.place)?.area : null) ?? null;

/** 이름 찾기 — 판에 실은 물건 · 장소 · 세계의 스탯 */
export const namesOf = (places: Pick<Board["places"], "get">, kit: Kit): NameOf => ({
  item: (id) => kit.item(id)?.n ?? "",
  place: (id) => places.get(id)?.name ?? "",
  stat: (id) => (kit.rules.stats.find((s) => s.id === id) ?? kit.rules.traits.find((s) => s.id === id))?.n ?? "",
});
/** 방 모두가 보는 보상(물건 · 화폐 · 효과 — 호감도 빼고) */
export function openRewards(coin: string, kit: Kit, q: QuestDef): string[] {
  return [
    ...q.rewI.flatMap((r) => { const it = kit.item(r.i); return it ? [QT.pane.item(it.n, r.c)] : []; }),
    ...(q.rewC ? [QT.pane.coin(q.rewC, coin)] : []),
    ...(q.rewB && bondOn(kit) ? [UT.reward(kit.bond!.set.name, q.rewB)] : []),
    ...rewFx(q.rewE, kit),
  ];
}
/** 주인 · GM 쪽이 보는 보상(호감도까지 — 호감도를 끈 세계 · MPC면 빼요) */
export function allRewards(coin: string, kit: Kit, q: QuestDef): string[] {
  return [...openRewards(coin, kit, q), ...q.rewL.flatMap((r) => { const m = kit.mpc?.(r.m); return m && favorOn(m, kit.loveW) ? [QT.pane.love(m.n, r.v)] : []; })];
}
const nameOf = (b: Board, id: string): string => b.sheets.get(id)?.name ?? b.chars.find((c) => c.id === id)?.name ?? "";
function card(b: Board, kit: Kit, q: QuestDef, st: QuestCard["st"], who: readonly string[]): void {
  const c: QuestCard = {
    v: 1, t: "quest", st, name: q.n, who: who.map((id) => ({ id, n: nameOf(b, id) })), goals: st === "got" ? q.goals.map((g) => goalText(g, namesOf(b.places, kit))) : [], rew: openRewards(b.coin, kit, q),
  };
  const put = (room: string) => emit(b, kit, { room, kind: "quest", scope: "room", to: [], by: null, name: "", text: st === "got" ? QT.card.got(q.n) : QT.card.done(q.n), card: c });
  put(b.room);
  // 다른 방에 있는 같이 하는 사람에게도 완료가 뜨게 — 그 사람이 지금 있는 방에 같은 카드를
  for (const room of new Set(who.flatMap((id) => b.away?.get(id) ?? []))) if (room !== b.room) put(room);
}
/** 그 캐릭터에게만 가는 줄 — 다른 방에 있으면 그 방에 */
const tell = (b: Board, kit: Kit, id: string, text: string): void =>
  void emit(b, kit, { room: b.away?.get(id) ?? b.room, kind: "sys", scope: "chars", to: [id], by: null, name: "", text });

/** 받아요(받을 수 있는지는 부르는 쪽이 먼저) — 이미 그 장소에 있으면 "장소 가기"는 바로 채워져요 · 카드 하나에 받은 사람 모두 · 한 번에 여러 명이 받으면 그 사람들이 같이 해요 */
export function giveQuest(b: Board, kit: Kit, q: QuestDef, who: readonly string[]): void {
  const team = who.length > 1 ? kit.id() : "";
  for (const id of who) {
    const s = b.sheets.get(id);
    if (s) b.sheets.set(id, markPlace(startQuest(s, q, "give", kit.now, team), kit, b.place, areaOf(b)));
  }
  if (who.length) card(b, kit, q, "got", who);
}

/**
 * 완료해요 — 건네기 물건을 빼고(모자라면 가진 만큼) 보상을 줘요. 완수 조건은 부르는 쪽이 먼저 봐요(완료 처리 블록은 안 봐요).
 * 같이 하는 사람은 어느 방에 있든 같이 끝나고, 물건은 모두의 것에서 합쳐 필요한 만큼만 · 보상은 한 명 한 명 다 받아요(D11-W6-2 11장)
 */
export function finishQuest(b: Board, kit: Kit, run: Run, block: string, q: QuestDef, pressed: readonly string[]): void {
  const today = todayOf(b, kit);
  const who: string[] = [];
  for (const id of pressed) {
    const s = b.sheets.get(id);
    if (!s || who.includes(id)) continue;
    for (const t of payGoals(teamOf(b.sheets.values(), q.id, s), q)) {
      b.sheets.set(t.id, closeRow(t, q.id, today));
      who.push(t.id);
    }
  }
  if (!who.length) return;
  card(b, kit, q, "done", who);
  // 효과 줄의 "어디서"는 퀘스트 이름
  const h: Hand = { ...hand(b, kit, run, block), runName: q.n };
  let gone = false;
  for (const id of who) {
    let s = b.sheets.get(id)!;
    if (q.rewC) s = { ...s, money: Math.min(BAG.moneyMax, s.money + q.rewC) };
    for (const r of q.rewI) {
      const it = kit.item(r.i);
      if (!it) continue;
      const got = grant(s, it, r.c, kit, "reward");
      s = got.s;
      if (got.kept) tell(b, kit, id, TT.line.kept(s.name, it.n, got.kept));
    }
    for (const r of q.rewL) {
      const m = kit.mpc?.(r.m);
      const got = m ? moveFavor(s, m, r.v, kit.loveW) : null;
      if (got) {
        s = got.s;
        tell(b, kit, id, favorSay(got.ch, m!.n, s.name));
      } else if (!m) gone = true;
    }
    b.sheets.set(id, s);
  }
  if (gone) gmNote(b, kit, run, block, MT.gm.favorGone);
  // 효과 — 바뀐 것을 알리는 줄은 그 사람이 있는 방에(방마다 한 번)
  if (q.rewE.length)
    for (const room of new Set(who.map((id) => b.away?.get(id) ?? b.room))) {
      const say: Hand["say"] = (text, to) => void emit(b, kit, { room, kind: "sys", scope: to?.length ? "chars" : "room", to: to ?? [], by: null, name: "", text });
      effectBlock(room === b.room ? h : { ...h, say }, kit, { list: q.rewE }, who.filter((id) => (b.away?.get(id) ?? b.room) === room), null);
    }
  if (q.letter && q.letT.trim()) {
    const m = kit.mpc?.(q.lfrom) ?? (q.from === "mpc" ? kit.mpc?.(q.mpc) : undefined);
    if (!b.sys.letter) gmNote(b, kit, run, block, LT.gm.off);
    else for (const id of who) sendLetter(b, kit, { kind: m ? "mpc" : "quest", from: m?.n ?? q.n, to: id, title: m ? LT.of(m.n) : LT.fromQuest(q.n), body: q.letT, item: null, arrive: questLetterAt(kit.now) });
  }
  if (q.rewB) {
    if (!bondOn(kit)) gmNote(b, kit, run, block, UT.gm.off);
    else for (const t of bondLines(bondMove(h, kit, who, () => q.rewB), (id) => nameOf(b, id), kit)) h.say(t);
  }
}

/** [퀘스트] 블록 — 주기 / 완료 처리. 안 되는 사람은 건너뛰고 까닭은 GM에게만(D11-W6-2 6장 5번) */
export function questBlock(b: Board, kit: Kit, run: Run, block: string, v: QuestV, who: readonly string[], pick: GiveCard | null): void {
  const q = kit.quest?.(v.quest);
  const done = (rows: string[]) => {
    if (pick) hand(b, kit, run, block).card({ ...pick, st: "done", cands: [], rows: rows.map((id) => ({ id, n: nameOf(b, id), t: "" })) }, pick.head);
  };
  if (!q) return done([]), gmNote(b, kit, run, block, QT.gm.gone);
  const note = (t: string) => gmNote(b, kit, run, block, t);
  if (v.mode === "give" && !q.goals.length) return done([]), note(QT.gm.noGoal(q.n));
  const ok = who.filter((id) => {
    const s = b.sheets.get(id);
    if (!s?.alive) return false;
    if (v.mode === "done") {
      if (rowOf(s, q.id).st === "got") return true;
      note(QT.gm.notGot(s.name, q.n));
      return false;
    }
    const why = takeWhy(q, s, condCtx(b, kit, id), todayOf(b, kit));
    if (why) note(QT.gm.no[why](s.name, q.n));
    return !why;
  });
  done(ok);
  if (v.mode === "give") giveQuest(b, kit, q, ok);
  else finishQuest(b, kit, run, block, q, ok);
}
