/**
 * 일어나는 일 블록 — 효과 · 얻기 · 잃기 · 플래그 · 브금 바꾸기(W4-② · 기획서 6장 · D6b 5-3 · 8-2 · D11-W4-2 3-1).
 *
 * - run.ts가 블록을 만나면 이 파일의 `happen`을 불러요. 판(Board)만 읽고 고쳐요(DB · 사람 · 시계를 몰라요).
 * - 받는 사람이 "방에서 정한 사람"이면 기다려요(run.ts가 〈받을 사람 정하기〉 카드를 내고, 고르면 `doFor`로 그 사람에게만).
 * - 줄: 얻기 = 카드 하나(방 전체) · 잃기 · 효과 = 시스템 줄(방 전체) · 플래그 · 브금 = GM에게만 한 줄(참여자 화면에는 아무것도 안 내요).
 *   화폐 잔액 · 가방 칸 수는 어느 줄에도 안 실어요(주인과 GM 쪽만 — 주인은 상태 칸의 돈에서 봐요 · D11-W4-2 6장 4번 · Y53).
 * - 가방이 가득 차면 엔진이 주는 아이템은 〈받을 것〉에(D6b 18장 ③) — 그 줄은 주인에게만.
 */
import { BAR, BAG, DAY_EDGE, EXPLORE } from "../limits";
import { applyEffects, bondAmt, effectLater } from "./apply";
import { bondAll, bondLines, bondOn, bondWith, type BondChange } from "./bond";
import { AT } from "../textAil";
import { BDT } from "../textBody";
import { UT } from "../textBond";
import { learn } from "./know";
import { givePet, petName } from "./lively";
import { favorOn, favorSay } from "./mpc";
import { KT } from "../textCraft";
import { MT } from "../textMpc";
import { LV } from "../textPet";
import { nextClock } from "../letters";
import { LT } from "../textLetter";
import { amtText, type Amt, type Block, type BgmV, type DrawV, type EffectBV, type FlagV, type GainV, type LetterV, type LoseV, type QuestV, type Target, type Tw } from "./blocks";
import { grant } from "./trade";
import { fxWorld } from "./fxWorld";
import { validEffect } from "./valid";
import { explore } from "./explore";
import { exploreRows } from "../explores";
import { HT } from "../textHappen";
import { effectNameOf, fxLine } from "./happenText";
import { ACT_NAME, TT } from "../textTime";
import { DT } from "../textDex";
import { gainHand, gainInfo, handLines, infoLine, type DexLine } from "./dex";
import { actMax, actLeft, backAct, isAct, loseAct, nextEdge, type ActKind } from "./acts";
import { ALL_GAUGES } from "./effects";
import type { Change, Effect, FxRow, Kit, Sheet } from "./types";
import type { GiveCard } from "../runCards";
import type { PetDef } from "../pets";

export type { GiveCard };

/** 이 파일이 돌리는 블록 */
export type HappenBlock = Extract<Block, { t: "effect" | "gain" | "lose" | "flag" | "bgm" | "quest" | "letter" | "draw" }>;
export const isHappen = (b: Block): b is HappenBlock => b.t === "effect" || b.t === "gain" || b.t === "lose" || b.t === "flag" || b.t === "bgm" || b.t === "quest" || b.t === "letter" || b.t === "draw";

/** 브금을 바꾼 것(문이 w_room_marks · w_world_state에 적어요) — v = null이면 세계 브금으로 돌아가기(바꾼 값을 지움) */
export type BgmSet = { yt: string; list: string; title: string; by: string } | { off: true; by: string };
/** room = 브금을 바꾼 방(흐름이 [이동]으로 옮겨 간 뒤에도 맞는 방에 — W5-①) */
export type BgmOut = { scope: "room" | "world"; v: BgmSet | null; fade: "now" | "slow"; room?: string };

/**
 * 엔진이 보내는 편지(W7-③) — kind: mpc 목록의 MPC / quest 퀘스트 이름으로 / sys 시스템 계정 이름으로(보내는 MPC가 목록에 없을 때)
 * item의 개수는 받는 사람이 정해진 순간 굴린 값 · arrive = 도착하는 때(밀리초)
 */
export type LetterOut = { id: string; kind: "mpc" | "quest" | "sys"; from: string; to: string; title: string; body: string; item: { item: string; n: number } | null; arrive: number };

/** run.ts가 넘겨주는 손잡이 — 엔진의 안쪽(판 · 흐름 · 줄 내기)을 이 파일이 직접 안 만지게 */
export type Hand = {
  /** 방에 든 살아 있는 캐릭터(받는 전원) */
  room: () => { id: string; name: string }[];
  presser: string | null;
  /** "누른 사람"을 대신하는 캐릭터 — [투표 · 이 방의 캐릭터]의 "뽑힌 캐릭터에게" 갈래 안(동점이면 여럿 · W4-③) */
  as: string[] | null;
  branch: () => string[];
  flagOn: (flag: string, char: string | null) => boolean;
  sheet: (id: string) => Sheet | undefined;
  setSheet: (id: string, s: Sheet) => void;
  /** 방 전체 시스템 줄 · 고른 캐릭터에게만 · GM에게만 */
  say: (text: string, to?: string[]) => void;
  note: (text: string) => void;
  card: (c: GiveCard, text: string) => void;
  flags: { scope: Map<string, "world" | "room" | "char">; names: Map<string, string>; on: Set<string>; out: Map<string, boolean> };
  bgm: (b: BgmOut) => void;
  runId: string;
  runName: string;
  coin: string;
  /** 효과 "장소 열기"(W5-②): 그 장소의 해금 플래그(해금이 "플래그가 켜지면"인 장소만 — 처음부터 열린 곳 · 없는 곳은 null) */
  placeFlag?: (place: string) => string | null;
  /** [퀘스트](W6-② — 셈은 questBlock.ts): 정해진 사람들에게 주거나 완료해요 · 카드의 머리 */
  quest?: (v: QuestV, who: readonly string[], card: GiveCard | null) => void;
  questName?: (id: string) => string;
  /** [뽑기](W7-⑤ — 셈은 drawBlock.ts): 보상이면 바로 결과 · 비용이 있으면 열린 카드 */
  draw?: (v: DrawV, who: readonly string[], card: GiveCard | null) => void;
  /** 탐색 추가 재료(W8-①-나) — 이 사람이 지금 더 받을 수(한 번 부르면 쓴 것) */
  explore?: (id: string) => number;
  /** 이 방의 시간대(탐색 표의 "시간대마다" — 끈 세계면 null · W9-②-나) */
  tz?: number | null;
  /** 제작 시스템이 켜져 있나([얻기 · 레시피] — W7-①) */
  craftOn?: boolean;
  /** 그 행동 횟수를 세는 시스템이 켜져 있나([얻기 · 잃기 · 행동 횟수]) */
  actOn?: (k: ActKind) => boolean;
  /** 소환 판정(W7-④) — 그 캐릭터가 굴려요(판정 줄까지) · 성공했나 */
  summon?: (def: PetDef, char: string) => boolean;
  /** 편지 시스템이 켜져 있나 · 시스템 계정 이름 · 편지 한 통(바로 도착이면 그 방에 카드까지 — W7-③) */
  letterOn?: boolean;
  sysName?: string;
  letter?: (x: Omit<LetterOut, "id">) => void;
  /** 정보 · 핸드아웃 카드(W10-①-가) — to가 비면 방 전체 */
  dexCard?: (l: DexLine) => void;
  /** 그 캐릭터의 점수가 영구히 올랐어요 — "힘 +1"(훈련 기록에 모아요 · W7-③) */
  scored?: (id: string, text: string) => void;
};

const name = (h: Hand, id: string) => h.room().find((c) => c.id === id)?.name ?? h.sheet(id)?.name ?? "";
/** 행동 횟수를 채우는 때(새벽 5시)까지 — "오늘 하루" 효과가 끝나는 때(lib/world/server/doors/bag.ts의 dayEnd와 같은 셈) */
export function dayEnd(now: number, h: number = DAY_EDGE.hour): number {
  return nextEdge(now, h, DAY_EDGE.tz);
}
/** 개수 칸을 굴려요(사람마다 따로 — 시안 World-Cards "얻기") */
export const rollAmt = (a: Amt, kit: Pick<Kit, "roll">): number => Math.max(0, (a.m ? kit.roll(a.n, a.m) : a.n) + a.add);

/** 받는 사람 · 대상 → 캐릭터 번호(살아 있고 한 벌이 있는 사람만). "pick" = 방에서 정한 사람(기다려요) */
export function targetsOf(h: Hand, t: Pick<Target, "who" | "tw" | "twn">): string[] | "pick" {
  const room = h.room();
  const live = (ids: readonly string[]) => [...new Set(ids)].filter((id) => room.some((c) => c.id === id) && h.sheet(id)?.alive);
  switch (t.who) {
    case "presser":
      return live(h.as ?? (h.presser ? [h.presser] : []));
    case "room":
      return live(room.map((c) => c.id));
    case "picked":
      return "pick";
    case "branch":
      return live(h.branch());
    case "cond":
      return live(room.filter((c) => matches(h, c.id, t.tw, t.twn)).map((c) => c.id));
  }
}
/** 조건에 맞는 사람(플래그 · 아이템 · 특성 — 시안 `TWF` · run.ts의 보이는 대상과 같은 셈) */
function matches(h: Hand, id: string, tw: Tw, twn: string): boolean {
  if (tw === "flag") return h.flagOn(twn, id);
  const s = h.sheet(id);
  if (!s) return false;
  if (tw === "item") return s.bag.some((x) => x.item === twn && x.n > 0);
  return (s.traits[twn] ?? 1) > 1;
}

/**
 * 블록 하나를 돌려요. "pick" = 받을 사람을 정해야 해요(run.ts가 기다리는 카드를 내요) · "next" = 다음 블록으로.
 * 받을 캐릭터가 아무도 없으면 건너뛰고 GM에게만 한 줄(D11-W4-2 6장 5번).
 */
export function happen(h: Hand, kit: Kit, blk: HappenBlock): "pick" | "next" {
  switch (blk.t) {
    case "flag":
      flagBlock(h, blk.v);
      return "next";
    case "bgm":
      bgmBlock(h, blk.v);
      return "next";
    default: {
      const who = targetsOf(h, blk.v);
      if (who === "pick") {
        if (!h.room().length) {
          h.note("받을 캐릭터 없음 — 건너뜀");
          return "next";
        }
        return "pick";
      }
      doFor(h, kit, blk, who, null);
      return "next";
    }
  }
}

/** 정해진 사람들에게 — card = 받을 사람 정하기 카드(있으면 그 자리에 결과 · 없으면 얻기는 새 카드) */
export function doFor(h: Hand, kit: Kit, blk: HappenBlock, who: readonly string[], card: GiveCard | null): void {
  if (blk.t === "flag" || blk.t === "bgm") return;
  if (!who.length) {
    // 세계 · 방 범위 플래그를 켜는 효과(장소 열기 · 플래그 켜기)는 받을 캐릭터가 없어도 돌아요(GM이 캐릭터 없이 눌러도 — W5-② 큰 세계 재기에서 찾음)
    const fl = blk.t === "effect" ? blk.v.list.filter((e) => e.k === "place_open" || e.k === "flag_on") : [];
    if (blk.t === "effect" && fl.length) effectBlock(h, kit, { ...blk.v, list: fl }, [], null);
    if (blk.t !== "effect" || fl.length < blk.v.list.length) h.note("받을 캐릭터 없음 — 건너뜀");
    if (card) h.card({ ...card, st: "done", cands: [] }, card.head);
    return;
  }
  if (blk.t === "quest") return h.quest?.(blk.v, who, card);
  if (blk.t === "draw") return h.draw?.(blk.v, who, card);
  if (blk.t === "letter") return letterBlock(h, kit, blk.v, who, card);
  if (blk.t === "gain") return gainBlock(h, kit, blk.v, who, card);
  if (blk.t === "lose") return loseBlock(h, kit, blk.v, who, card);
  return effectBlock(h, kit, blk.v, who, card);
}

/** 받을 사람을 정하는 카드의 머리 */
export function pickHead(h: Hand, kit: Kit, blk: HappenBlock): { act: GiveCard["act"]; head: string } {
  if (blk.t === "gain") return { act: "gain", head: `[얻기] ${gainLabel(h, kit, blk.v)}` };
  if (blk.t === "lose") return { act: "lose", head: `[잃기] ${loseLabel(h, kit, blk.v)}` };
  if (blk.t === "quest") return { act: "quest", head: `[퀘스트] ${h.questName?.(blk.v.quest) ?? ""}` };
  if (blk.t === "draw") return { act: "draw", head: UT.draw.head(kit.gacha?.(blk.v.table)?.n ?? "", blk.v.n) };
  if (blk.t === "letter") return { act: "letter", head: `[편지] ${kit.mpc?.(blk.v.from)?.n ?? h.sysName ?? ""}` };
  return { act: "fx", head: "[효과]" };
}

/* ── 얻기 ── */

function gainLabel(h: Hand, kit: Kit, v: GainV): string {
  if (v.kind === "coin") return `${amtText(v.cnt)}${h.coin}`;
  if (v.kind === "recipe") return KT.gain(kit.recipe?.(v.name)?.n ?? "");
  if (v.kind === "info") return DT.gm.info(v.title);
  // 비밀 핸드아웃의 제목은 고르는 카드에도 안 적어요(방 전체가 봐요 — Y216)
  if (v.kind === "handout") { const d = kit.dex?.hand(v.name); return d && d.open === "all" ? DT.gm.hand(d.n) : DT.title_hand; }
  if (v.kind === "pet") return LV.gain(kit.live?.pet(v.name)?.n ?? "");
  if (v.kind === "act") return actLabel(v);
  if (v.kind === "explore") return HT.explore.head; // 표의 이름은 GM의 것이라 방에 안 적어요(Y195)
  // 아이템이 아닌 종류(아직 지원하지 않는 것)의 번호로 아이템을 찾지 않아요 — 판에 실린 것에 따라 이름이 달라졌어요
  const it = v.kind === "item" ? kit.item(v.name) : undefined;
  return `${it?.n ?? ""} ×${amtText(v.cnt)}`;
}
function gainBlock(h: Hand, kit: Kit, v: GainV, who: readonly string[], card: GiveCard | null): void {
  if (v.kind === "recipe") return recipeGain(h, kit, v, who, card);
  if (v.kind === "pet") return petGain(h, kit, v, who, card);
  if (v.kind === "explore") return exploreGain(h, kit, v, who, card);
  if (v.kind === "act") return actMove(h, kit, v, who, card, false);
  if (v.kind === "info" || v.kind === "handout") return dexGain(h, kit, v, who, card);
  const it = v.kind === "item" ? kit.item(v.name) : null;
  if (v.kind === "item" && !it) {
    h.note("목록에 없는 아이템 — 건너뜀");
    if (card) h.card({ ...card, st: "done", cands: [] }, card.head);
    return;
  }
  const rows: GiveCard["rows"] = [];
  for (const id of who) {
    const s = h.sheet(id);
    if (!s) continue;
    const n0 = rollAmt(v.cnt, kit);
    const n = it && n0 > 0 ? n0 + (h.explore?.(id) ?? 0) : n0;
    if (n <= 0) {
      rows.push({ id, n: s.name, t: v.kind === "coin" ? `0${h.coin}` : "0개" });
      continue;
    }
    if (it) {
      const got = grant(h.sheet(id)!, it, n, kit, "block");
      h.setSheet(id, got.s);
      rows.push({ id, n: s.name, t: `${n.toLocaleString("ko-KR")}개` });
      if (got.kept) h.say(`${s.name} — 가방 가득 참, ${it.n} ${got.kept.toLocaleString("ko-KR")}개 받을 것에 보관`, [id]);
    } else {
      const to = Math.min(BAG.moneyMax, s.money + n);
      h.setSheet(id, { ...s, money: to });
      rows.push({ id, n: s.name, t: `${n.toLocaleString("ko-KR")}${h.coin}` });
    }
  }
  const head = card?.head ?? `[얻기] ${gainLabel(h, kit, v)}`;
  const text = rows.length === 1 ? `${rows[0]!.n} — ${v.kind === "coin" ? rows[0]!.t : `${it!.n} ${rows[0]!.t}`} 획득` : `${head} — ${rows.map((r) => `${r.n} ${r.t}`).join(" · ")}`;
  h.card({ v: 1, run: h.runId, block: card?.block ?? "", act: "gain", head, rows, cands: [], st: "done" }, text);
}

/**
 * [얻기 · 탐색 표](W9-②-나 · 09-3) — 받는 사람마다 따로 "뽑는 횟수"를 굴려 그만큼 뽑아요. 카드에는 나온 것만(표 이름 · 줄 · 비율은 안 실어요 — Y195).
 * 없는 표 · 숨긴 표 · 나올 것이 없는 표는 GM에게만 한 줄(D6b 8-2)
 */
function exploreGain(h: Hand, kit: Kit, v: GainV, who: readonly string[], card: GiveCard | null): void {
  const X = HT.explore;
  const end = () => (card ? h.card({ ...card, st: "done", cands: [] }, card.head) : undefined);
  const t = kit.explore?.(v.name);
  if (!t || t.hidden) return h.note(X.gone), end();
  const list = exploreRows(t, h.tz ?? null);
  const rows: GiveCard["rows"] = [];
  const kept: [string, string, number][] = [];
  for (const id of who) {
    const s = h.sheet(id);
    if (!s) continue;
    const got = explore(list, Math.min(EXPLORE.many, rollAmt(v.cnt, kit)), v.rare, kit);
    if (!got) return h.note(X.empty(t.n)), end();
    // 탐색 추가 재료 — 처음 나온 것에 더해요([얻기 · 아이템]과 같은 규칙)
    if (got[0]) got[0].n += h.explore?.(id) ?? 0;
    for (const x of got) {
      const put = grant(h.sheet(id)!, x.it, x.n, kit, "block");
      h.setSheet(id, put.s);
      if (put.kept) kept.push([id, x.it.n, put.kept]);
    }
    rows.push({ id, n: s.name, t: got.length ? X.list(got.slice(0, EXPLORE.say).map((x) => X.one(x.it.n, x.n)), got.length - EXPLORE.say) : X.none });
  }
  if (!rows.length) return end();
  const head = card?.head ?? `[얻기] ${X.head}`;
  h.card({ v: 1, run: h.runId, block: card?.block ?? "", act: "gain", head, rows, cands: [], st: "done" }, rows.map((r) => X.line(r.n, r.t)).join(" / "));
  for (const [id, n, k] of kept) h.say(X.kept(name(h, id), n, k), [id]);
}

/**
 * [얻기 · 레시피](W7-① — 시안 World-Cards "[얻기 · 레시피] 버섯 수프를 배웠어요") — 배운 사람이 제작창에서 바로 만들 수 있어요.
 * 제작을 끈 세계 · 없는 레시피는 GM에게만 한 줄 · 이미 아는 사람은 건너뛰어요(D6b 8-2)
 */
function recipeGain(h: Hand, kit: Kit, v: GainV, who: readonly string[], card: GiveCard | null): void {
  const r = kit.recipe?.(v.name);
  const end = () => (card ? h.card({ ...card, st: "done", cands: [] }, card.head) : undefined);
  if (h.craftOn === false || !r) return h.note(h.craftOn === false ? KT.gm.off : KT.gm.gone), end();
  const rows: GiveCard["rows"] = [];
  for (const id of who) {
    const s = h.sheet(id);
    const next = s && learn(s, r);
    if (!s) continue;
    if (!next) {
      h.note(KT.gm.had(s.name, r.n));
      continue;
    }
    h.setSheet(id, next);
    rows.push({ id, n: s.name, t: KT.gain(r.n) });
  }
  if (!rows.length) return end();
  const head = card?.head ?? `[얻기] ${KT.gain(r.n)}`;
  h.card({ v: 1, run: h.runId, block: card?.block ?? "", act: "gain", head, rows, cands: [], st: "done" }, `${rows.map((x) => x.n).join(" · ")} — 레시피 ${KT.learn(`"${r.n}"`)}`);
}

/**
 * [얻기 · 정보] · [얻기 · 핸드아웃](W10-①-가 · D11-W10-1) — 카드는 그 자리에서 바로. 비밀 핸드아웃은 받은 사람 · GM 쪽에게만 가고, 남에게는 줄도 없어요(Y216).
 * "방에서 정한 사람"으로 비밀 핸드아웃을 주면, 사람을 고른 카드에는 누가 받았는지를 안 적어요(고른 사람만 알아요).
 * 끈 시스템 · 없는 것 · 빈 정보는 GM에게만 한 줄 · 이미 가진 사람은 건너뛰어요
 */
function dexGain(h: Hand, kit: Kit, v: GainV, who: readonly string[], card: GiveCard | null): void {
  const def = v.kind === "handout" ? kit.dex?.hand(v.name) : undefined;
  const info = v.kind === "info" ? { t: v.title.trim(), b: v.body } : undefined;
  const end = () => (card ? h.card({ ...card, st: "done", cands: [] }, card.head) : undefined);
  if (info ? !info.t : !def || !kit.dex?.handOn) return h.note(info ? DT.gm.infoGone : kit.dex?.handOn ? DT.gm.handGone : DT.gm.handOff), end();
  const got: { id: string; n: string }[] = [];
  for (const id of who) {
    const s = h.sheet(id);
    if (!s) continue;
    const next = info ? gainInfo(s, kit, info, true) : gainHand(s, kit, def!, true);
    if (!next) {
      h.note(info ? DT.gm.infoHad(s.name, info.t) : DT.gm.handHad(s.name, def!.n));
      continue;
    }
    h.setSheet(id, next);
    got.push({ id, n: s.name });
  }
  end();
  if (got.length) for (const l of info ? [infoLine(info, got)] : handLines(def!, got)) h.dexCard?.(l);
}

/**
 * [얻기 · 펫](W7-④ · D11 8-5) — 펫의 "얻는 법"이 소환 판정이면 받는 사람이 굴려요(실패하면 못 얻음). 이미 펫이 있으면 〈받을 것〉에 맡아 두고 그 사람에게만 한 줄.
 * 끈 시스템 · 없는 펫은 GM에게만 한 줄
 */
function petGain(h: Hand, kit: Kit, v: GainV, who: readonly string[], card: GiveCard | null): void {
  const def = kit.live?.petOn ? kit.live.pet(v.name) : undefined;
  const end = () => (card ? h.card({ ...card, st: "done", cands: [] }, card.head) : undefined);
  if (!def || def.hidden) return h.note(kit.live?.petOn ? LV.gm.petGone : LV.gm.petOff), end();
  const rows: GiveCard["rows"] = [];
  for (const id of who) {
    if (!h.sheet(id)) continue;
    if (def.get === "summon" && h.summon && !h.summon(def, id)) {
      h.say(LV.line.miss(name(h, id), def.n));
      continue;
    }
    const s = h.sheet(id)!;
    const got = givePet(s, kit, def, "block");
    h.setSheet(id, got.s);
    if (got.kept) h.say(LV.line.kept(s.name, def.n), [id]);
    else rows.push({ id, n: s.name, t: petName(got.s.pet!, def) });
  }
  if (!rows.length) return end();
  const head = card?.head ?? `[얻기] ${LV.gain(def.n)}`;
  h.card({ v: 1, run: h.runId, block: card?.block ?? "", act: "gain", head, rows, cands: [], st: "done" }, rows.map((r) => LV.line.got(r.n, def.n)).join(" "));
}

/* ── 편지(W7-③) ── */

/**
 * [편지] — 받는 사람마다 한 통씩(물건 개수도 사람마다 따로 굴려요). 바로 도착이면 그 방에 카드(받은 사람 · GM 쪽에게만), 나중이면 GM에게만 한 줄.
 * 편지를 끈 세계 · 내용이 빈 편지는 GM에게만 한 줄 남기고 지나가요(D6b 8-2)
 */
function letterBlock(h: Hand, kit: Kit, v: LetterV, who: readonly string[], card: GiveCard | null): void {
  const end = (rows: GiveCard["rows"] = []) => (card ? h.card({ ...card, st: "done", cands: [], rows }, card.head) : undefined);
  if (!h.letterOn || !v.body.trim()) return h.note(h.letterOn ? LT.gm.empty : LT.gm.off), end();
  const m = kit.mpc?.(v.from);
  const from = m?.n ?? h.sysName ?? "";
  if (!m) h.note(LT.gm.noFrom);
  const it = v.item ? kit.item(v.item) : undefined;
  if (v.item && !it) h.note(LT.gm.noItem);
  const arrive = v.by === "at" ? nextClock(kit.now, v.at) : kit.now + v.wait * 3_600_000;
  const rows: GiveCard["rows"] = [];
  for (const id of who) {
    const n = it ? rollAmt(v.icnt, kit) : 0;
    h.letter?.({ kind: m ? "mpc" : "sys", from, to: id, title: LT.of(from), body: v.body, item: it && n > 0 ? { item: it.id, n } : null, arrive });
    rows.push({ id, n: name(h, id), t: "" });
    if (arrive > kit.now) h.note(LT.gm.sent(from, name(h, id), new Date(arrive).toISOString()));
  }
  end(rows);
}

/* ── 행동 횟수(W9-⑤-나 확인 고침 · D11-W9-5 16장) ── */

const actLabel = (v: GainV | LoseV): string => `${TT.actCost(v.name as ActKind)} ${amtText(v.cnt)}`;
/**
 * [잃기 · 행동 횟수] 3/3 → 2/3 · [얻기 · 행동 횟수] 2/3 → 3/3 — 하루 가득은 안 바꿔요(그건 효과 "행동 횟수 최대").
 * 남은 수는 그 캐릭터의 주인과 GM 쪽만 아는 것이라(P5) 숫자는 그 사람에게만 가는 줄로 · 모두가 보는 카드에는 이름만.
 * 무제한 · 끈 시스템 · 바뀔 것이 없는 사람은 GM에게만 한 줄
 */
function actMove(h: Hand, kit: Kit, v: GainV | LoseV, who: readonly string[], card: GiveCard | null, lose: boolean): void {
  const k = v.name;
  const rows: GiveCard["rows"] = [];
  const end = () => (card ? h.card({ ...card, st: "done", cands: [], rows }, card.head) : undefined);
  if (!isAct(k) || h.actOn?.(k) === false || !(kit.rules.acts?.[k] ?? 0)) return h.note(TT.actSkip(isAct(k) ? k : null)), end();
  const same: string[] = [];
  for (const id of who) {
    const s = h.sheet(id);
    if (!s) continue;
    const want = rollAmt(v.cnt, kit);
    const x = lose ? loseAct(s, kit, k, want) : backAct(s, kit, k, want);
    const n = "took" in x ? x.took : x.got;
    if (!n) {
      same.push(s.name);
      continue;
    }
    h.setSheet(id, x.s);
    rows.push({ id, n: s.name, t: TT.actCost(k) });
    h.say(`${s.name} — ${(lose ? TT.actLost : TT.actBack)(k, n, actLeft(x.s, kit, k) ?? 0, actMax(x.s, kit, k) ?? 0)}`, [id]);
  }
  end();
  if (same.length) h.note(TT.actSame(lose, k, same.join(" · ")));
}

/* ── 잃기 ── */

function loseLabel(h: Hand, kit: Kit, v: LoseV): string {
  if (v.kind === "act") return actLabel(v);
  return v.kind === "coin" ? `${amtText(v.cnt)}${h.coin}` : `${kit.item(v.name)?.n ?? ""} ×${amtText(v.cnt)}`;
}
/**
 * 가져가요 — 가진 것보다 많으면 가진 만큼(시안). 차례: 장착 안 한 것부터(남은 횟수가 적은 것부터) → 모자라면 장착한 것도(벗기고).
 * 교환에 걸려 있는 것도 가져가요 — 그 교환은 수락할 때 "그사이 물건이 줄었으면 통째로 취소"(D6b 12장 · D11-W4-2 6장 3번)
 */
export function takeItem(s: Sheet, item: string, want: number): { s: Sheet; took: number } {
  let left = want;
  const order = [...s.bag].filter((b) => b.item === item).sort((a, b) => (a.slot === null) === (b.slot === null) ? (a.left ?? Infinity) - (b.left ?? Infinity) || a.ord - b.ord : a.slot === null ? -1 : 1);
  const gone = new Set<string>();
  const less = new Map<string, number>();
  for (const b of order) {
    if (left <= 0) break;
    const n = Math.min(b.n, left);
    left -= n;
    if (n >= b.n) gone.add(b.id);
    else less.set(b.id, b.n - n);
  }
  const bag = s.bag.flatMap((b) => (gone.has(b.id) ? [] : less.has(b.id) ? [{ ...b, n: less.get(b.id)! }] : [b]));
  // 벗겨진 장비의 "장착한 동안" 효과는 같이 끝나요
  const fx = s.fx.filter((f) => !(f.ends === "worn" && f.ref !== null && gone.has(f.ref)));
  return { s: { ...s, bag, fx }, took: want - left };
}
function loseBlock(h: Hand, kit: Kit, v: LoseV, who: readonly string[], card: GiveCard | null): void {
  if (v.kind === "act") return actMove(h, kit, v, who, card, true);
  const it = v.kind === "item" ? kit.item(v.name) : null;
  if (v.kind === "item" && !it) {
    h.note("목록에 없는 아이템 — 건너뜀");
    if (card) h.card({ ...card, st: "done", cands: [] }, card.head);
    return;
  }
  const rows: GiveCard["rows"] = [];
  for (const id of who) {
    const s = h.sheet(id);
    if (!s) continue;
    const want = rollAmt(v.cnt, kit);
    let took = 0;
    if (it) {
      const got = takeItem(s, it.id, want);
      took = got.took;
      if (took) h.setSheet(id, got.s);
    } else {
      took = Math.min(s.money, want);
      if (took) h.setSheet(id, { ...s, money: s.money - took });
    }
    if (took) rows.push({ id, n: s.name, t: it ? `${it.n} ${took.toLocaleString("ko-KR")}개` : `${took.toLocaleString("ko-KR")}${h.coin}` });
  }
  if (card) h.card({ ...card, st: "done", cands: [], rows }, card.head);
  if (!rows.length) return h.note("가진 것 없음 — 잃은 것 없음");
  for (const r of rows) h.say(`${r.n} — ${r.t} ${it ? "잃음" : "지불"}`);
}

/* ── 효과 ── */

export function effectBlock(h: Hand, kit: Kit, v: Pick<EffectBV, "list">, who: readonly string[], card: GiveCard | null): void {
  const world = fxWorld(kit);
  const list: Effect[] = [];
  const bonds: Effect[] = [];
  for (const raw of v.list) {
    const got = validEffect(raw, { ctx: "reward" }, world);
    if (!got.ok) {
      h.note(`이 세계에 맞지 않는 효과 — 건너뜀(${effectNameOf(raw.k, kit)})`);
      continue;
    }
    // 장소 열기 · 플래그 켜기(W5-② · D11-W5-2 6장 5번) — 플래그를 켜는 일이라 캐릭터의 한 벌이 아니라 플래그로(범위대로)
    if (got.value.k === "place_open" || got.value.k === "flag_on") {
      const flag = got.value.k === "flag_on" ? got.value.pick : (h.placeFlag?.(got.value.pick) ?? null);
      if (!flag) h.note(`해금할 것이 없는 장소 — 건너뜀(${effectNameOf(raw.k, kit)})`);
      else setFlag(h, flag, true, who);
      continue;
    }
    if (effectLater(got.value)) {
      h.note(`아직 지원하지 않는 효과 — 건너뜀(${effectNameOf(raw.k, kit)})`);
      continue;
    }
    // 호감도(W6-①) — 목록에 없는 MPC · 호감도를 끈 세계 · MPC면 안 바뀜(GM 한 줄 — Y91)
    if (got.value.k === "favor") {
      const m = kit.mpc?.(got.value.pick);
      if (!m || !favorOn(m, kit.loveW)) {
        h.note(m ? MT.gm.favorOff(m.n) : MT.gm.favorGone);
        continue;
      }
    }
    // 유대(W7-⑤) — 사람마다가 아니라 사람들 사이의 일이라 따로 해요
    if (got.value.k === "bond") {
      if (bondOn(kit)) bonds.push(got.value);
      else h.note(UT.gm.off);
      continue;
    }
    // 생존 게이지 ± · 펫 얻기(W7-④) — 끈 시스템 · 목록에 없는 것은 GM에게만 한 줄
    if (got.value.k === "gauge" && !(kit.live?.gauges ?? []).some((g) => !got.value.pick || got.value.pick === ALL_GAUGES || g.id === got.value.pick)) {
      h.note(LV.gm.off);
      continue;
    }
    // 정보 · 핸드아웃(W10-①-가) — 없는 것 · 숨긴 것 · 끈 시스템이면 GM에게만 한 줄
    if ((got.value.k === "info_get" && !kit.dex?.info(got.value.pick)) || (got.value.k === "handout_get" && (!kit.dex?.handOn || !kit.dex.hand(got.value.pick)))) {
      h.note(got.value.k === "handout_get" && !kit.dex?.handOn ? DT.gm.handOff : DT.gm.fxGone);
      continue;
    }
    if (got.value.k === "pet_get" && (!kit.live?.petOn || !kit.live.pet(got.value.pick))) {
      h.note(kit.live?.petOn ? LV.gm.petGone : LV.gm.petOff);
      continue;
    }
    list.push(got.value);
  }
  const rows: GiveCard["rows"] = [];
  const lines: string[] = [];
  let fav = false;
  if (list.length) {
    const all = new Map<string, Sheet>();
    for (const id of who) {
      const s = h.sheet(id);
      if (s) all.set(id, s);
    }
    for (const id of who) {
      if (!all.has(id)) continue;
      const got = applyEffects(list, all, { me: id, pick: null, room: [id] }, { ctx: "reward", from: h.runName, ref: null }, kit, dayEnd(kit.now, kit.dayH));
      const mine = got.changes.filter((c) => c.who === id);
      const s = got.all.get(id)!;
      all.set(id, s);
      h.setSheet(id, s);
      const t = changeText(mine, kit);
      if (t) {
        rows.push({ id, n: s.name, t });
        lines.push(`${s.name} ${t}`);
      }
      // 호감도는 그 캐릭터의 주인 · GM 쪽에게만 한 줄씩(Y86 — 방 전체 줄 · 카드에는 안 실어요)
      for (const c of mine)
        if (c.t === "dex") fav ||= c.sec; // 비밀 핸드아웃은 그 사람의 카드로만 — "변화 없음"이 아니에요
        else if (c.t === "score") h.scored?.(id, changeText([c], kit));
        else if (c.t === "favor") {
          fav = true;
          h.say(favorSay(c, kit.mpc?.(c.mpc)?.n ?? "", s.name), [id]);
        }
    }
  }
  if (card) h.card({ ...card, st: "done", cands: [], rows }, card.head);
  for (const e of bonds) bondEffect(h, kit, e, who);
  if (!lines.length) return list.length && !fav ? h.note("변화 없음(효과)") : undefined;
  h.say(rows.length === 1 ? `${rows[0]!.n} — ${rows[0]!.t}` : lines.join(" · "));
}
/** 여러 캐릭터의 한 벌을 한꺼번에 고쳐요(유대는 두 사람의 것이 같이 바뀌어서) — 바뀐 사람만 돌려놔요 */
function withSheets<T>(h: Hand, ids: readonly string[], work: (m: Map<string, Sheet>) => T): T {
  const m = new Map(ids.flatMap((id): [string, Sheet][] => { const s = h.sheet(id); return s ? [[id, s]] : []; }));
  const was = new Map(m);
  const out = work(m);
  for (const [id, s] of m) if (was.get(id) !== s) h.setSheet(id, s);
  return out;
}
/**
 * [효과: 유대] · 퀘스트 보상의 유대(W7-⑤ · D11-W7-4 5장) — 대상이 둘 이상이면 그 사람들끼리 모두, 한 명이면 그 사람과 같은 방 사람들.
 * 값은 첫 사람으로 한 번만 정해요(주사위도 한 번). 줄은 방 전체에(유대는 세계 안 사람 모두가 봐요)
 */
export function bondMove(h: Hand, kit: Kit, who: readonly string[], amt: (me: Sheet) => number): BondChange[] {
  const ids = [...new Set(who)].filter((id) => h.sheet(id)?.alive);
  const first = ids[0] ? h.sheet(ids[0]) : undefined;
  if (!first) return [];
  const room = h.room().map((c) => c.id).filter((id) => h.sheet(id)?.alive);
  if (ids.length === 1 && !room.some((id) => id !== ids[0])) return h.note(UT.gm.alone), [];
  const by = amt(first);
  return withSheets(h, [...new Set([...ids, ...room])], (m) => (ids.length > 1 ? bondAll(m, kit, ids, by) : bondWith(m, kit, ids[0]!, room, by)));
}
function bondEffect(h: Hand, kit: Kit, e: Effect, who: readonly string[]): void {
  const got = bondMove(h, kit, who, (me) => bondAmt(e, me, kit));
  for (const t of bondLines(got, (id) => h.sheet(id)?.name ?? "", kit)) h.say(t);
  if (!got.length && h.room().length > 1) h.note(UT.gm.same);
}
/** 바뀐 것을 한 줄로(효과 블록 · 장소 효과 — W5-③-가가 내보냄) */
export function changeText(cs: readonly Change[], kit: Kit): string {
  return cs
    .map((c) => {
      if (c.t === "favor") return ""; // 호감도는 그 캐릭터의 주인 · GM 쪽에게만(favorText — Y86)
      if (c.t === "bond") return ""; // 두 사람의 일이라 따로 한 줄(bondLine — W7-⑤)
      if (c.t === "ail") return AT.change(c.n, c.how, c.lv);
      if (c.t === "revive") return AT.revived(c.to);
      if (c.t === "mut") return c.how === "cure" ? BDT.cured(c.n) : BDT.delayed(c.left);
      if (c.t === "foe") return c.text;
      if (c.t === "dex") return c.sec ? "" : c.k === "info" ? DT.line.infoFx(c.n) : DT.line.handFx(c.n); // 비밀 핸드아웃은 그 사람의 카드로만(Y216)
      if (c.t === "recipe") return KT.learn(c.n);
      if (c.t === "gauge") return `${c.n} ${c.by < 0 ? "−" : "+"}${Math.abs(c.by)} (${c.to} / ${BAR.max})`;
      if (c.t === "pet") return LV.take(c.n, c.kept);
      if (c.t === "bar") return `${kit.rules.bars[c.k].n} ${c.by < 0 ? "−" : "+"}${Math.abs(c.by)} (${c.to} / ${BAR.max})`;
      if (c.t === "act") return `${effectNameOf("act_refill", kit)} (${ACT_NAME[c.k as ActKind] ?? c.k} ${c.to} / ${c.max})`;
      if (c.t === "score") {
        const n = (c.k === "stat" ? kit.rules.stats : kit.rules.traits).find((x) => x.id === c.id)?.n ?? "";
        return `${n} ${c.by < 0 ? "−" : "+"}${Math.abs(c.by)}`;
      }
      return fxLine(c.row, kit); // 걸린 그 줄로 — 같은 종류가 둘이어도(힘 +2 · 힘 +1) 저마다 제 값이 나와요
    })
    .filter((t) => t)
    .join(" · ");
}

/**
 * 아이템을 쓴 결과를 사람마다 한 덩어리로 — "의술 +10 (+3, +5, +2) · 3턴 동안"(2026-12-30 확인 고침: 걸린 버프 · 너프도 누가 얼마를 받았는지 보이게).
 * 여러 개를 써서 같은 효과가 여러 줄 걸렸으면 더한 값과 하나하나의 값을 한 번에. 쓴 사람만 바뀌었으면 이름을 안 적어요.
 */
export function gotTexts(changes: readonly Change[], me: string, name: (id: string) => string, kit: Kit): string[] {
  const seen = changes.filter((c) => c.t !== "bond" && c.t !== "favor" && c.t !== "foe" && !(c.t === "dex" && c.sec));
  const whos = [...new Set(seen.map((c) => c.who))];
  return whos.flatMap((id) => {
    const fx = new Map<string, FxRow[]>();
    const parts: (Change | string)[] = [];
    for (const c of seen) {
      if (c.who !== id) continue;
      if (c.t !== "fx") {
        parts.push(c);
        continue;
      }
      const f = c.row;
      const key = [f.k, f.pick, f.unit, f.ends, f.left, f.until, f.uses].join(" ");
      if (!fx.has(key)) parts.push(key);
      fx.set(key, [...(fx.get(key) ?? []), f]);
    }
    const t = parts.map((p) => {
      if (typeof p !== "string") return changeText([p], kit);
      const rows = fx.get(p)!;
      return fxLine({ ...rows[0]!, amt: Math.round(rows.reduce((a, f) => a + f.amt, 0) * 100) / 100 }, kit, rows.map((f) => f.amt));
    }).filter((x) => x).join(" · ");
    return t ? [whos.length === 1 && id === me ? t : `${name(id)} ${t}`] : [];
  });
}

/* ── 플래그 ── */

function flagBlock(h: Hand, v: FlagV): void {
  const sc = h.flags.scope.get(v.name);
  if (!sc) return h.note("목록에 없는 플래그 — 건너뜀");
  if (sc === "char") {
    // 그 캐릭터만 — 방 잠금 아래에서 그 순간 방에 든 캐릭터로 정해져요(R28)
    const who = targetsOf(h, { who: v.to, tw: v.tw, twn: v.twn });
    const ids = who === "pick" ? [] : who;
    if (!ids.length) return h.note(`플래그 "${h.flags.names.get(v.name) ?? ""}" — 받을 캐릭터 없음, 건너뜀`);
    return setFlag(h, v.name, v.on, ids);
  }
  setFlag(h, v.name, v.on, []);
}
/** 플래그를 켜고 꺼요 — 범위대로(세계 · 이 방 · 그 캐릭터들). [플래그] 블록 · 효과 "플래그 켜기" · "장소 열기"가 같이 써요 */
function setFlag(h: Hand, flag: string, on: boolean, chars: readonly string[]): void {
  const sc = h.flags.scope.get(flag);
  const fname = h.flags.names.get(flag) ?? "";
  if (!sc) return h.note("목록에 없는 플래그 — 건너뜀");
  const keys: string[] = [];
  let whom = "";
  if (sc === "world") {
    keys.push(flag);
    whom = "세계 전체";
  } else if (sc === "room") {
    keys.push(`${flag}@r`);
    whom = "이 대화방";
  } else {
    if (!chars.length) return h.note(`플래그 "${fname}" — 받을 캐릭터 없음, 건너뜀`);
    for (const id of chars) keys.push(`${flag}@${id}`);
    whom = chars.map((id) => name(h, id)).join(" · ");
  }
  const was = keys.filter((k) => h.flags.on.has(k)).length;
  for (const k of keys) {
    if (on) h.flags.on.add(k);
    else h.flags.on.delete(k);
    h.flags.out.set(k, on);
  }
  const same = on ? was === keys.length : was === 0;
  h.note(`플래그 "${fname}" ${on ? "켜짐" : "꺼짐"} (${whom})${same ? ` · 이미 ${on ? "켜진" : "꺼진"} 상태` : ""}`);
}

/* ── 브금 ── */

function bgmBlock(h: Hand, v: BgmV): void {
  const where = v.scope === "world" ? "세계 전체" : "이 대화방";
  if (v.mode === "set" && !v.yt && !v.list) return h.note("브금 주소가 비어 있음 — 건너뜀");
  const set: BgmSet | null = v.mode === "off" ? { off: true, by: h.runName } : v.mode === "world" ? null : { yt: v.yt, list: v.list, title: v.title, by: h.runName };
  h.bgm({ scope: v.scope, v: set, fade: v.fade });
  h.note(v.mode === "off" ? `브금 꺼짐 (${where})` : v.mode === "world" ? `세계 브금으로 복귀 (${where})` : `브금 변경${v.title ? ` — ${v.title}` : ""} (${where})`);
}
