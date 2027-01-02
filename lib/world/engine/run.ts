/**
 * 블록 엔진(W4-① · D6b 8장 · D11-W0-4 4장 — 실험 엔진의 구조를 진짜로 옮긴 것).
 *
 * - **판(Board)만 읽고 고쳐요.** DB · 사람(계정) · 시계 · 주사위를 직접 몰라요 — 시계 · 주사위 · 새 번호는 Kit로 받아요.
 *   진짜 서버(lib/world/server/board.ts)는 잠근 방과 그 방의 캐릭터만 판에 싣고, 끝나면 바뀐 것만 적어요. 시험 플레이(W9-⑤)는 메모리 판에서 같은 함수를 불러요.
 * - 문의 차례(4-2): 번호표 → 방 잠금 → 캐릭터 잠금 → 권한 → **볼 때 계산(settle)** → (밀린 것이 있었으면 그것만 하고 끝) → 일 → 적기.
 * - 막히면 정해진 낱말로 돌려줘요(화면이 그 낱말로 글을 골라요). 막힌 요청은 흔적이 없어요(문이 거래를 통째로 없던 일로).
 */
import { josa } from "@/lib/text/josa";
import { ENTRY_SYS, ROLL_SYS, type RollKind } from "../keys";

export const josaOf = (pair: "이/가" | "을/를" | "으로/로", w: string) => josa(w, pair);
import { DAY_EDGE, LETTER } from "../limits";
import { DAY_RULES_0, type DayRules } from "../day";
import { faceShot } from "../mpcs";
import type { BaseCard, BoardCard, FlowCard, LetterCard, MpcCard, VoteCard, PuzzleCard } from "../flowCards";
import { GT, LT, timesOf } from "../textLetter";
import { ET } from "../textBase";
import { facLv, facName } from "./facLv";
import { QT } from "../textQuest";
import { questBlock } from "./questBlock";
import { markPlace, markRoll } from "./quest";
import { MT } from "../textMpc";
import { entryMpc, favorOn, mpcHere } from "./mpc";
import { castVote, gmVote, guess, passTime, pause, settleTimer, showEnding, startPuzzle, startTimer, startVote, tallyVote, type Timer } from "./flow";
import { dieOf, dieText, type RollRules, type SysRules } from "../rollRules";
import { shownCard, type ChoiceCard, type GmNote, type JudgeCard, type JudgeGm, type JudgeRoll, type RollRes, type ShownCard } from "../runCards";
import { BLOCKS_LATER, PROB_REST, richText, walk, type Block, type ChoiceV, type Entry, type Rich, type RollV, type Sees, type Shown, type Speak, type Tw } from "./blocks";
import { doFor, happen, isHappen, pickHead, type BgmOut, type GiveCard, type Hand, type HappenBlock, type LetterOut } from "./happen";
import { check, check1, condOpen, type CondCtx } from "./cond";
import { rigPick, rigRoll } from "./rig";
import { RG } from "../textRig";
import { dayKey } from "./dayKey";
import { bondAll, bondLine } from "./bond";
import { battleAct, settleBattle, startBattle, voidBattle, type BattleWait } from "./battle";
import { reap } from "./death";
import type { DexOut } from "./dex";
import { huntAct, huntRoll, settleHunt, voidHunt, type HuntWait } from "./hunt";
import { mutAskAct, settleMutAsk, voidMutAsk, type MutAsk } from "./mutBattle";
import { settleSparAsk, sparAskAct, voidSparAsk, type SparAsk } from "./sparAsk";
import type { SparWant } from "../spars";
import { HUNT_0, type Chase, type HuntMark } from "../trackers";
import type { BattleAct } from "../battleCard";
import { drawFor, drawOff } from "./drawBlock";
import type { PlaceDef } from "./places";
import { moveStep, resend, sent } from "./move";
export { mapMove, moveWhy, type MoveFail } from "./move";
import { turnOver, turnStart, withPet } from "./lively";
import { condOk, passTurn, scoreOf, stunned, sumOf, turnMarks, spendNext } from "./sheet";
import { LV as PT } from "../textPet";
import { ACT_SYS, actLeft, actMax, isAct, spendAct, type ActKind } from "./acts";
import { placeEffects, placeOn } from "./placeFx";
import { TT } from "../textTime";
import type { Kit, Sheet } from "./types";
import { type Shot } from "../fit";

/* ── 판 ── */

/** 방에 든 캐릭터 — busy = 다른 방의 흐름에 묶여 있으면 그 방 번호(D6b 8-3) */
export type BChar = { id: string; name: string; owner: string | null; alive: boolean; busy: string | null };
/** 흐름의 자리 — 뿌리 목록에서 내려가는 걸음들. who = 그 갈래에 들어올 때의 "판정 결과가 이 갈래인 사람" */
export type Step = { i: number; k?: string; who?: string[]; as?: string[] };
export type Wait =
  | { t: "choice"; block: string; card: string; who: "presser" | "major"; open: number[]; votes: Record<string, number>; ends: number | null; tdef: number }
  | { t: "roll"; block: string; card: string; mode: "picked" | "each" | "coop"; need: string[]; got: JRoll[]; joined: string[] }
  /** 받을 사람 정하기(얻기 · 잃기 · 효과의 "방에서 정한 사람" — W4-②) */
  | { t: "pick"; block: string; card: string }
  /**
   * 투표(W4-③) — ids · names = 후보(캐릭터 투표면 캐릭터 번호) · votes = 캐릭터 → 후보 번호(-1 = 기권 · 익명이어도 마감까지는 여기에만 — 마감하면 기다림째 사라져요 · P20)
   * gm = 동점이라 GM이 정할 때까지 · tied = 동점인 후보
   */
  | { t: "vote"; block: string; card: string; ids: string[]; names: string[]; votes: Record<string, number>; ends: number | null; round: number; gm: boolean; tied: number[] }
  /** 떼어 보낼 사람 정하기([이동 · 방에서 정한 사람들] — W5-① · D11-W5-1 6장 6번) */
  | { t: "send"; block: string; card: string }
  /** 퍼즐 입력(W4-③) — left = 남은 기회(무제한이면 null · 방이 같이) · last = 캐릭터마다 마지막으로 낸 때(연달아 내기 막기) */
  | { t: "puzzle"; block: string; card: string; left: number | null; wrong: number; last: Record<string, number> }
  /** 전투(W8-①) — 적 · 낸 행동 · 남은 시간이 모두 여기에(engine/battle.ts) */
  | BattleWait
  /** 추적자의 도주 판정(W8-②-가) — engine/hunt.ts */
  | HuntWait
  /** 변이 전투의 수락(W8-②-나) — engine/mutBattle.ts */
  | MutAsk
  /** 대련의 수락(W8-③-나) — engine/sparAsk.ts */
  | SparAsk;
/** 판정 한 사람의 굴림(안쪽 — 숫자 전부) */
export type JRoll = { id: string; n: string; dice: number[]; stat: number; bonus: number; total: number; res: RollRes };
/** 방에서 도는 진입 흐름(방마다 하나) — snap = 시작할 때의 블록 묶음 사본(D6b 8-2) · bound = 다른 방 행동을 묶은 캐릭터 · rollers = 바로 앞 판정을 굴린 사람 */
export type Run = {
  id: string; entry: string; name: string; presser: string | null; snap: Block[]; rev: number;
  pos: Step[]; wait: Wait | null; bound: string[]; rollers: string[]; since: number;
  /** 진입을 누를 때 화면이 보고 있던 일차(없으면 그때의 일차) — 일차 +1은 이것이 지금 일차일 때만(R7 · D11-W4-3 6장 9번) */
  day: number;
  /** 행동 횟수 "훈련"을 쓴 진입(W7-③) — 누른 캐릭터 · 쓴 횟수 · 그동안 영구히 오른 것(끝날 때 훈련 기록 한 줄) */
  grow?: { char: string; n: number; got: string[] };
  /** 탐색 진입인가 — "탐색 추가 재료"가 이 흐름에서 처음 받는 재료에 한 번(W8-①-나) */
  exp?: true;
  /** 이 흐름에서 방이 다른 장소로 옮겨졌나 — 끝난 뒤 "들어올 때" 나타나는 추적자를 굴려요(W8-②-가) */
  came?: true;
  /** 캐릭터가 눌러서 한 턴으로 센 흐름인가(GM이 누른 것 · 제한시간의 갈래 · 추적자가 연 것은 아님) */
  counted?: true;
  /** 누를 때 누른 캐릭터에게 있던 N턴 효과 · 턴제 장비의 번호 — 흐름이 끝날 때 이것들만 한 턴 줄어요(sheet.ts의 turnMarks) */
  turn?: string[];
};
/** 훈련 · 교육 기록 한 줄(W7-③ — 성장창의 "기록") */
export type GrowOut = { char: string; k: "train" | "edu"; /** 도감의 "배울 곳" 열쇠 — 진입 · MPC:교육(W10-①-가) */ ref: string; name: string; res: string; cost: string };
export type Board = {
  room: string;
  /** 시스템 계정 이름(말하는 이 = 시스템 계정) */
  sysName: string;
  chars: BChar[];
  /** 방에 든 캐릭터의 놀이 상태(조건 · 판정 · 턴) + 그 캐릭터와 퀘스트를 같이 하는, 이 방에 없는 캐릭터(away) */
  sheets: Map<string, Sheet>;
  /** 이 방에 없는데 같이 실은 캐릭터 → 지금 있는 방(그 방에 줄을 적을 수 있을 때만 · 없으면 null) — W6-② 같이 하는 퀘스트 */
  away?: Map<string, string | null>;
  /** 플래그 정의(범위 · 이름)와 켜진 값 — 열쇠: 세계 = 플래그 / 방 = 플래그@r / 캐릭터 = 플래그@캐릭터 */
  flags: { scope: Map<string, "world" | "room" | "char">; names: Map<string, string>; on: Set<string> };
  /** 화폐 이름(목록 설정) */
  coin: string;
  /** 횟수 기록(실은 열쇠만) — 바꾼 것은 bump에 "본 값"과 함께(문이 조건부로 적어요 · D6b 12장) */
  counts: Map<string, number>;
  bump: Map<string, number>;
  /** MPC 이름(말하는 이 = MPC — 목록이 생기는 W6 전에는 비어 있어요) */
  mpcs: Map<string, string>;
  run: Run | null;
  roll: RollRules;
  sys: SysRules;
  out: Out;
  /** 세계의 일차 · 표기(W4-③) */
  day: number;
  dayRules: DayRules;
  /** 이 방의 제한시간(w_timers — W4-③) */
  timer: Timer | null;
  /** 엔딩 목록(번호 → 이름 · 카드 글) · 본 엔딩("캐릭터:엔딩" — 방에 든 캐릭터 것만) */
  endings: Map<string, { n: string; card: string; pic?: string | null; fit?: Shot }>;
  seen: Set<string>;
  /**
   * 장소(W5-①) — place = 이 방이 있는 장소(없으면 장소 없는 방) · places = 판에 실은 장소(이 방의 장소 + 블록이 가리키는 곳)
   * visited = 이 방이 와 본 장소(첫 방문 지문) · meta = 이 방의 열람 · 숨김(새 방이 이어받아요) · roomsLeft = 이 세계에 더 열 수 있는 방 수
   */
  place: string | null;
  places: Map<string, PlaceDef>;
  visited: Set<string>;
  meta: { mode: "all" | "members"; hidden: boolean };
  roomsLeft: number;
  /** 이 방의 추적자 자리(W8-②-가) — 세계의 멈춤 스위치 · 쉬는 굴림 · 따라붙은 추적자. GM 쪽에게만 가는 값이에요(Y13) */
  hunt: HuntMark;
  /** 이 방의 지금 시간대 번호(W5-③-가 · w_rooms.tz — 시간대를 끈 세계에서도 번호는 있어요 · 규칙은 dayRules의 tzOn · tzN) */
  tz: number;
};
/**
 * 방 · 장소가 바뀐 것(W5-① — 문이 차례대로 적어요)
 * - room = 방째 옮김(그 방의 장소가 바뀜) · split = 일부만 떠나 도착 장소에 새 방(chars = 옮겨진 캐릭터 — 원래 방에서 빠지고 새 방에 들어가요)
 * - first = 그 방이 그 장소에 처음 옴(첫 방문 기록)
 */
export type Moved =
  | { t: "room"; room: string; place: string; first: boolean }
  | { t: "split"; from: string; room: string; place: string; name: string; mode: "all" | "members"; hidden: boolean; madeBy: string | null; chars: string[]; first: boolean };
/**
 * 판이 내놓는 것 — lines = 새 줄 · fixes = 있던 카드의 새 겉 · turned = 턴이 지난 캐릭터 · runChanged = 흐름이 바뀜
 * flags = 블록이 켜고 끈 플래그(열쇠 → 켜짐) · bgm = 블록이 바꾼 브금(W4-②)
 */
export type Out = {
  lines: Emit[]; fixes: Fix[]; turned: Set<string>; runChanged: boolean; flags: Map<string, boolean>; bgm: BgmOut[];
  /** W4-③: 새 일차 · 제한시간이 바뀜 · 본 엔딩(받는 캐릭터 또는 세계 전체) · 알림(투표 · 스토리 진행 — 받는 범위) */
  day: number | null; timerChanged: boolean; endings: { ending: string; chars: string[] | "world"; at: { p: string; d: number } }[]; notes: { kind: "w_vote" | "w_story" | "w_ask" | "w_battle" | "w_tracker" | "w_hand"; to: "room" | "world" | "gm"; /** 이 캐릭터들의 주인에게만(전투 — 도주한 사람에게는 안 가요) */ chars?: string[] }[];
  /** 이 요청에서 돌린 블록의 발자국(흐름 번호 · 블록 번호 · 차례대로) — 저장하지 않아요. 무작위 조합 시험이 "길이 맞나"를 봐요(D11-review-4 2장 ⑤) */
  trace: { run: string; block: string }[];
  /** W5-①: 방 · 장소가 바뀐 것 · 캐릭터의 지금 있는 방(마지막으로 행동한 방 — D11 6장) · 흐름이 다른 방으로 옮겨 가기 전 방의 제한시간 */
  moves: Moved[]; at: Map<string, string>; stash: { room: string; timer: Timer | null }[];
  /** W5-③-가: 방의 시간대가 바뀜(방 → 번호 — [시간 넘기기]) */
  tzs: Map<string, number>;
  /** W7-③: 보낸 편지 · 훈련과 교육의 기록 */
  letters: LetterOut[]; grow: GrowOut[];
  /** W8-①: 이 요청에서 사망한 캐릭터(다른 방에서 기다리던 것 · 걸어 둔 교환은 문이 정리해요) · 그 가운데 방에 줄을 적은 사람 */
  died: string[]; told: Set<string>;
  /** W8-①-나: 한 벌은 그대로인데 겉이 달라진 캐릭터(전투에서 떠난 펫의 버프를 받던 사람) */
  faced: Set<string>;
  /** W8-②-가: 방마다 추적자 자리가 바뀐 것(방 → 쉬는 굴림 · 따라붙음) */
  hunts: Map<string, { rest: number; chase: Chase | null }>;
  /** W10-①-가: 도감에 적을 것(정보 · 핸드아웃 · 만난 적과 물리친 수 — 적기 직전에 한 벌들에서 꺼내요 · kit/board.ts lastLines) */
  dex: DexOut[];
};
export type Card = ChoiceCard | JudgeCard | GiveCard | FlowCard;
/** 새 줄 — room "*" = 세계의 열린 방 모두(공지) · scope: room 방 전체 / chars 고른 캐릭터에게만 / gm GM만 */
export type Emit = {
  id: string; room: string; kind: "sys" | "acct" | "choice" | "judge" | "item" | "vote" | "puzzle" | "timer" | "ending" | "day" | "pause" | "send" | "mpc" | "quest" | "board" | "base" | "ask" | "letter" | "gacha" | "skill" | "battle" | "hunt" | "mutask" | "sparask" | "info" | "handout"; scope: "room" | "chars" | "gm"; to: string[];
  by: "acct" | "mpc" | "name" | null; name: string; text: string; /** 말하는 MPC의 그림 · 시스템 계정의 줄이면 같이 나가는 그림(들어갈 때 지문의 그림 — W9-③) */ pic?: string; fit?: Shot; rich?: Rich[]; notice?: boolean; /** 블록이 덧붙인 그림 · 영상(W9-④) */ shot?: ShownCard["shot"]; sfit?: Shot; clip?: ShownCard["clip"]; card?: Card; gm?: GmNote;
};
/** 고친 카드 — room = 그 카드가 있는 방(흐름이 [이동]으로 다른 방에 옮겨 간 뒤에도 맞는 방에 적게 · 없으면 잠근 방) */
export type Fix = { room?: string; id: string; card: Card; gm?: GmNote; text: string };
/** 판의 W4-③ 칸 처음 값(1일차 · 제한시간 없음 · 엔딩 없음) — 메모리 판 · 시험이 같이 써요 */
export const boardBase = (): Pick<Board, "day" | "dayRules" | "timer" | "endings" | "seen" | "place" | "places" | "visited" | "meta" | "roomsLeft" | "tz" | "hunt"> => ({
  day: 1, dayRules: DAY_RULES_0, timer: null, endings: new Map(), seen: new Set(), place: null, places: new Map(), visited: new Set(), meta: { mode: "all", hidden: false }, roomsLeft: 0, tz: 0, hunt: HUNT_0,
});
export const newOut = (): Out => ({ lines: [], fixes: [], turned: new Set(), runChanged: false, flags: new Map(), bgm: [], day: null, timerChanged: false, endings: [], notes: [], trace: [], moves: [], at: new Map(), stash: [], tzs: new Map(), letters: [], grow: [], died: [], told: new Set(), hunts: new Map(), faced: new Set(), dex: [] });

/** 막힌 까닭(★ 화면은 이 낱말로 글을 골라요 — D6b 22장 D) */
export type RunWhy =
  | "entry_gone" /** 없는 진입(숨김 진입도 같은 답) */
  | "locked" /** 보이는 조건이 안 맞는 잠긴 진입 — msg = 잠긴 문구 */
  | "count_end" /** 남은 횟수 없음 */
  | "room_busy" /** 그 방에 다른 진입이 도는 중 — msg = 그 진입의 버튼 글 */
  | "char_busy" /** 그 캐릭터가 다른 방의 흐름에 묶여 있음 */
  | "not_in_room" | "char_dead"
  | "no_run" /** 기다리는 흐름이 없음 */
  | "late" /** 보고 있던 블록이 이미 지나감 */
  | "not_yours" /** 내가 고르거나 굴릴 차례가 아님 */
  | "bad_pick" /** 없는 · 잠긴 선택지 / 고를 수 없는 캐릭터 */
  | "too_fast" /** 퍼즐 답을 너무 빨리 다시 냄(W4-③) */
  | "paused" /** GM이 전투를 멈춤(W8-①) */
  | "running" /** 도는 전투 — 멈춰야 고칠 수 있음(W9-⑤ · Y14) */
  | "item_gone" | "item_no" /** 전투에서 낼 아이템이 그사이 없어짐 / 전투에서 못 쓰는 것(W8-①) */
  | "skill_no" /** 지금 이 전투에서 못 쓰는 스킬(W8-①-나 — 남의 스킬 · 횟수 · 비용까지 같은 답) */
  | "spar_off" | "spar_real" | "spar_dare" | "spar_mut" | "spar_day" | "spar_who" | "spar_gone" /** 대련을 할 수 없음(W8-③-나) — 끈 세계 · 실제 상태를 막음 · 걸기를 막음 · 변이한 캐릭터 · 하루 횟수 · 없는 상대 · 상대가 지금 못 함 */
  | "item_nogive" | "item_held" | "item_quest" | "no_money" | "no_room" | "to_full" /** 걸 수 없는 것 · 이긴 쪽이 받을 자리가 없음(내 가방 · 상대 가방) */
  | "heal_none" /** 회복 횟수를 다 씀(W10-①-가) */
  | "act_none"; /** 행동 횟수가 모자람(W5-③-가) — msg = 그 종류(★ ACTS) */
export type RunRes<T = unknown> = ({ ok: true } & T) | { ok: false; why: RunWhy; msg?: string };


/* ── 횟수 · 하루 ── */

/** 오늘(하루가 바뀌는 시각 · 한국 시각 — 세계 설정 › 채우는 시각 · 처음 값 새벽 5시 · W5-③-가) — "하루 N번"의 열쇠에 붙어요 */
export { dayKey };
/** 진입 횟수의 열쇠(없으면 무제한) */
export function entryKey(e: Entry, char: string, room: string, now: number, day: number, h: number = DAY_EDGE.hour): string | null {
  if (e.cnt === "none") return null;
  const by = e.cntBy === "char" ? `c:${char}` : e.cntBy === "room" ? `r:${room}` : "w";
  // 하루의 기준: 실제 하루(채우는 시각) / 세계 일차(W4-③ — 일차가 바뀔 때만 다시 채워져요)
  return `e:${e.id}:${by}${e.cnt === "daily" ? (e.dayBase === "day" ? `:dd:${day}` : `:d:${dayKey(now, h)}`) : ""}`;
}
/** "한 번만 실행"의 열쇠 */
export function onceKey(b: Block, presser: string | null, room: string): string | null {
  const o = b.v.once;
  if (o === "no") return null;
  if (o === "char") return presser ? `o:${b.id}:c:${presser}` : null;
  return o === "room" ? `o:${b.id}:r:${room}` : `o:${b.id}:w`;
}
/** 판에 실을 횟수 열쇠 — 그 진입 · 그 블록 묶음이 볼 수 있는 것 전부(문이 미리 읽어요) */
export function keysFor(entries: readonly Entry[], blocks: readonly Block[], chars: readonly string[], room: string, now: number, day: number, h: number = DAY_EDGE.hour): string[] {
  const out = new Set<string>();
  for (const e of entries) for (const c of chars.length ? chars : ["-"]) { const k = entryKey(e, c, room, now, day, h); if (k) out.add(k); }
  const walk = (list: readonly Block[]) => {
    for (const b of list) {
      for (const c of [...chars, null]) { const k = onceKey(b, c, room); if (k) out.add(k); }
      for (const br of b.br) walk(br.ch);
    }
  };
  walk(blocks);
  return [...out];
}
export const countOf = (b: Board, k: string) => b.counts.get(k) ?? 0;
export function bump(b: Board, k: string): void {
  if (!b.bump.has(k)) b.bump.set(k, countOf(b, k));
  b.counts.set(k, countOf(b, k) + 1);
}

/* ── 조건 ── */

export function flagOn(b: Board, flag: string, char: string | null): boolean {
  const sc = b.flags.scope.get(flag);
  if (sc === "world") return b.flags.on.has(flag);
  if (sc === "room") return b.flags.on.has(`${flag}@r`);
  if (sc === "char") return char !== null && b.flags.on.has(`${flag}@${char}`);
  return false;
}
export const alive = (b: Board) => b.chars.filter((c) => c.alive && c.owner !== null);
/** 행동하는 전원 = 그 순간 그 방에 든 살아 있는, 다른 방에 안 묶인 캐릭터(D11 6장) */
export const actors = (b: Board) => alive(b).filter((c) => c.busy === null);
export function condCtx(b: Board, kit: Kit, char: string | null): CondCtx {
  return {
    char: char ? (b.sheets.get(char) ?? null) : null, flagOn: (f, c) => flagOn(b, f, c), roomN: b.chars.length, sysOn: (k) => b.sys[k], kit, day: b.day, seen: (e, c) => b.seen.has(`${c}:${e}`),
    place: b.place, area: (b.place ? b.places.get(b.place)?.area : null) ?? null, tz: b.dayRules.tzOn ? b.tz : null, mates: alive(b).map((c) => c.id),
  };
}

/* ── 시간대 · 행동 횟수(W5-③-가) ── */

/** 진입의 "시간대" 칸이 이 방의 시간대와 맞나 — 비우면 모두 · 시간대를 끈 세계는 안 봐요 · 없는 시간대를 가리키면 안 맞음(D11-W5-3 9장 2 · 3번) */
export const todOk = (b: Board, e: Entry): boolean => !b.dayRules.tzOn || !e.tod || (/^[0-9]$/.test(e.tod) && Number(e.tod) < b.dayRules.tzN.length && Number(e.tod) === b.tz);
/** 진입이 쓰는 행동 횟수 — 그 종류의 시스템이 꺼져 있거나 칸이 비었으면 없음 */
export function actOf(b: Board, e: Entry): { k: ActKind; n: number } | null {
  return isAct(e.act) && b.sys[ACT_SYS[e.act]] ? { k: e.act, n: e.actN } : null;
}
/**
 * 진입 종류 "시설"(W7-② · 확정 2026-11-27) — 조건을 안 적어도 그 시설을 **이 방의 장소에** 안 지었으면 안 맞아요(숨김 / 잠김은 진입의 칸대로).
 * 돌려주는 값 = 잠긴 글이 비었을 때 쓸 글(안 막히면 null) · 숨긴 시설의 이름은 안 적어요(Y114 · Y118)
 */
function facShut(b: Board, kit: Kit, e: Entry): string | null {
  if (e.kind !== "facility" || !e.open || facLv(kit, e.open, b.place) >= 1) return null;
  const n = facName(kit, e.open, "");
  return n ? ET.entry.none(n) : ET.entry.off;
}
/** 그 캐릭터의 턴이 지났어요 — 이 방 장소의 "턴마다" 효과를 그 캐릭터에게(D11-W5-3 9장 12번). 줄은 방 전체에 */
export function turnPlace(b: Board, kit: Kit, char: string): void {
  const t = placeTurn(b, kit, char);
  if (t) sys1(b, kit, "room", t);
}
/** 장소의 "턴마다"를 걸고 줄의 글만 돌려줘요(전투는 라운드 결과에 적어요) */
export function placeTurn(b: Board, kit: Kit, char: string): string {
  const p = b.place ? b.places.get(b.place) : undefined;
  const s = b.sheets.get(char);
  if (!p || !s) return "";
  const { list, later } = placeEffects(p, kit, "pturn");
  if (later) b.out.lines.push({ id: kit.id(), room: b.room, kind: "sys", scope: "gm", to: [], by: null, name: "", text: `아직 지원하지 않는 장소 효과 — 건너뜀(${p.name} · 턴마다)` });
  if (!list.length) return "";
  const got = placeOn(p, list, s, kit);
  if (got.s !== s) b.sheets.set(char, got.s);
  return got.text ? TT.fxLine(p.name, got.text) : "";
}

/* ── 진입 버튼 줄(겉) ── */

/**
 * 참여자에게 가는 버튼 하나 — 조건의 내용 · 숨김 진입은 없어요(P2). left = 남은 횟수(null = 무제한) · lock = 잠긴 문구
 * act = 쓰는 행동 횟수(종류 · 몇 번 — W5-③-가 · 남은 행동 횟수는 그 캐릭터의 주인에게만 가는 값이라 여기엔 "모자람"만 lock으로)
 */
export type Chip = { id: string; name: string; kind: Entry["kind"]; left: number | null; daily: boolean; lock: string | null; act?: { k: ActKind; n: number } | null };
/** GM에게 가는 버튼 — 조건이 붙었나 · 안 맞으면 어떻게 하나만(조건의 내용은 GM이 편집기에서 봐요) */
export type GmChip = Chip & { cond: boolean; hide: "hide" | "lock" };
export function chipsFor(b: Board, kit: Kit, entries: readonly Entry[], char: string | null): Chip[] {
  const out: Chip[] = [];
  for (const e of entries) {
    const sys = ENTRY_SYS[e.kind];
    if (sys && !b.sys[sys]) continue;
    // 시간대가 안 맞는 진입은 숨겨요(잠긴 문구가 없는 칸이라 — D11-W5-3 3장 · Y78)
    if (!todOk(b, e)) continue;
    // MPC가 안 나타나 있는 장소의 MPC · 상점 진입은 숨겨요(Y92 · GM의 진입 칩은 그대로)
    if (!mpcEntryHere(b, kit, e)) continue;
    const shut = facShut(b, kit, e);
    const ok = shut === null && check(e.conds, condCtx(b, kit, char));
    if (!ok && e.hide === "hide") continue;
    const k = char ? entryKey(e, char, b.room, kit.now, b.day, kit.dayH) : null;
    const act = actOf(b, e);
    const s = char ? b.sheets.get(char) : undefined;
    const left = act && s ? actLeft(s, kit, act.k) : null;
    const lock = !ok ? e.lock || shut : act && left !== null && left < act.n ? TT.actNone(act.k) : null;
    out.push({ id: e.id, name: e.name, kind: e.kind, left: k ? Math.max(0, e.cntN - countOf(b, k)) : null, daily: e.cnt === "daily", lock, ...(act ? { act } : {}) });
  }
  return out;
}
export function gmChipsFor(b: Board, entries: readonly Entry[]): GmChip[] {
  return entries.filter((e) => { const s = ENTRY_SYS[e.kind]; return (!s || b.sys[s]) && todOk(b, e); }).map((e) => ({ id: e.id, name: e.name, kind: e.kind, left: null, daily: false, lock: null, cond: e.conds.length > 0, hide: e.hide, ...(actOf(b, e) ? { act: actOf(b, e) } : {}) }));
}

/* ── 누르기 ── */

/**
 * 진입 누르기(D6b 8-1). char = 누른 캐릭터(말하는 캐릭터) · null = GM(시스템 계정 — 조건 · 횟수 · 턴을 안 써요 · D11-W4-1 12장 2번).
 * 캐릭터가 그 방에 든 살아 있는 내 캐릭터인지는 문이 먼저 봐요.
 */
export function press(b: Board, kit: Kit, e: Entry | undefined, char: string | null, seenDay: number | null = null): RunRes<{ run: string | null; stuck?: true }> {
  if (!e) return { ok: false, why: "entry_gone" };
  const sys = ENTRY_SYS[e.kind];
  if (sys && !b.sys[sys]) return { ok: false, why: "entry_gone" };
  // 시간대가 안 맞는 진입 = 숨긴 진입과 같은 답(Y78 · GM도 — 그 시간대가 되면 눌러요)
  if (!todOk(b, e)) return { ok: false, why: "entry_gone" };
  // MPC가 안 나타나 있으면 없는 진입과 같은 답(Y92 — 캐릭터로 누를 때만 · GM 모드는 그대로)
  if (char && !mpcEntryHere(b, kit, e)) return { ok: false, why: "entry_gone" };
  let key: string | null = null;
  const act = actOf(b, e);
  if (char) {
    const c = b.chars.find((x) => x.id === char);
    if (!c) return { ok: false, why: "not_in_room" };
    if (!c.alive) return { ok: false, why: "char_dead" };
    const shut = facShut(b, kit, e);
    if (shut !== null || !check(e.conds, condCtx(b, kit, char))) return e.hide === "hide" ? { ok: false, why: "entry_gone" } : { ok: false, why: "locked", msg: e.lock || (shut ?? "") };
    key = entryKey(e, char, b.room, kit.now, b.day, kit.dayH);
    if (key && countOf(b, key) >= e.cntN) return { ok: false, why: "count_end" };
    // 행동 횟수(W5-③-가 · Y77) — 모자라면 막힘(횟수 · 턴 · 줄 0)
    const sh = b.sheets.get(char);
    if (act && sh) {
      const left = actLeft(sh, kit, act.k);
      if (left !== null && left < act.n) return { ok: false, why: "act_none", msg: act.k };
    }
    if (b.run) return { ok: false, why: "room_busy", msg: b.run.name };
    if (c.busy) return { ok: false, why: "char_busy" };
    // "행동 못 함"(모든 행동)에 걸려 있으면 못 누르지만 한 턴은 지나요(그래야 풀려요 — D6b 9장)
    const s = b.sheets.get(char);
    if (s && stunned(s, "all", kit)) {
      // 흐름이 없어서 턴의 시작과 끝을 여기서 한꺼번에
      b.sheets.set(char, turnOver(s, kit));
      b.out.turned.add(char);
      huntRoll(b, kit, { stay: true, turn: true });
      return { ok: true, run: null, stuck: true };
    }
  } else if (b.run) return { ok: false, why: "room_busy", msg: b.run.name };
  if (key) bump(b, key);
  let turn: string[] = [];
  if (char) {
    const s = b.sheets.get(char);
    let used: { k: ActKind; n: number; left: number; max: number } | null = null;
    if (s) {
      // 턴의 시작만 — 걸린 효과와 장비의 남은 턴은 이 흐름이 끝날 때 줄어요(그래야 "1턴"이 이 진입의 판정에 붙어요 — B1)
      turn = turnMarks(s);
      let t = turnStart(s, kit);
      // 행동 횟수를 써요(위에서 남은 수를 봤어요 — 무제한이면 그대로)
      if (act) {
        const u = spendAct(t, kit, act.k, act.n);
        if (u && u !== t) {
          t = u;
          used = { ...act, left: actLeft(t, kit, act.k) ?? 0, max: actMax(t, kit, act.k) ?? 0 };
        }
      }
      b.sheets.set(char, t);
      b.out.turned.add(char);
    }
    const n = b.chars.find((x) => x.id === char)!.name;
    // 진입을 누른 방이 그 캐릭터의 "지금 있는 방"(D11 6장)
    b.out.at.set(char, b.room);
    placeSeen(b, kit, char);
    sys1(b, kit, "room", `${n} — "${e.name}" 선택`);
    // 남은 행동 횟수는 주인 · GM 쪽만 보는 값이라 누른 캐릭터에게만(D11-W5-3 9장 5번 · P5)
    if (used) b.out.lines.push({ id: kit.id(), room: b.room, kind: "sys", scope: "chars", to: [char], by: null, name: "", text: TT.actUsed(used.k, used.n, used.left, used.max) });
    // 이 장소의 "턴마다" 효과(W5-③-가)
    turnPlace(b, kit, char);
    // 펫과 함께 조사 · 탐색(W7-④) — 자랐으면 방에 한 줄
    const s2 = e.kind === "search" || e.kind === "explore" ? b.sheets.get(char) : undefined;
    const grew = s2 && withPet(s2, kit);
    if (grew) {
      b.sheets.set(char, grew.s);
      if (grew.up) sys1(b, kit, "room", PT.line.up(grew.n, grew.up));
    }
  }
  // 진입 종류 "상점"(W6-①) — 블록이 끝나면 그 상점 창(D6b 5-2 "블록이 끝나면 그 창이 열려요"): 흐름 끝에 [상점 열기 · 사기]를 하나 이어 붙여요
  const snap: Block[] = e.kind === "shop" && e.open ? [...e.blocks, { id: `${e.id}~open`, t: "shop", v: { memo: "", once: "no", shop: e.open, tab: "buy" }, br: [] }] : facTail(e) ?? questTail(b, kit, e) ?? e.blocks;
  const run: Run = { id: kit.id(), entry: e.id, name: e.name, presser: char, snap, rev: e.rev, pos: [{ i: 0 }], wait: null, bound: [], rollers: [], since: kit.now, day: seenDay ?? b.day, ...(char ? { counted: true as const } : {}), ...(char && e.kind === "explore" ? { exp: true as const } : {}), ...(turn.length ? { turn } : {}), ...(char && act?.k === "train" ? { grow: { char, n: act.n, got: [] } } : {}) };
  b.run = run;
  b.out.runChanged = true;
  go(b, kit);
  return { ok: true, run: b.run ? b.run.id : null };
}

/** 시설 진입(W7-② · D11-W7-2 7장 1번) — 블록이 끝나면 그 시설의 창: 흐름 끝에 시설 카드를 하나 이어 붙여요(상점 진입과 같은 방식) */
const facTail = (e: Entry): Block[] | null => (e.kind === "facility" && e.open ? [...e.blocks, { id: `${e.id}~fac`, t: "board", v: { memo: "", once: "no", board: "", fac: e.open }, br: [] }] : null);
/**
 * MPC 진입(W6-② · D11-W6-2 6장 11번) — 퀘스트를 주는 MPC인데 블록에 그 MPC의 창을 여는 것이 하나도 없으면, 끝에 MPC 카드(퀘스트 탭)를 하나 이어 붙여요.
 * 퀘스트 탭만 켠 MPC는 창을 열 블록이 없어서예요(상점 진입의 끝에 상점 창이 열리는 것과 같은 방식)
 */
function questTail(b: Board, kit: Kit, e: Entry): Block[] | null {
  const m = e.kind === "mpc" && b.sys.quest ? kit.mpc?.(entryMpc(e, kit.mpcs ?? [])) : undefined;
  if (!m?.cQuest) return null;
  let opens = false;
  walk(e.blocks, (x) => void (opens ||= (x.t === "shop" && x.v.shop === m.id) || ((x.t === "gift" || x.t === "edu") && x.v.mpc === m.id)));
  return opens ? null : [...e.blocks, { id: `${e.id}~quest`, t: "edu", v: { memo: "", once: "no", mpc: m.id, quest: true }, br: [] }];
}

/* ── 사슬 ── */

function here(run: Run): { list: Block[]; i: number } {
  let list = run.snap;
  for (const s of run.pos.slice(0, -1)) list = list[s.i]?.br.find((x) => x.k === s.k)?.ch ?? [];
  return { list, i: run.pos[run.pos.length - 1]!.i };
}
/** 한 걸음 앞으로 — 갈래가 끝났으면 한 걸음 올라가 다음 블록으로(합류) */
export function next(run: Run): void {
  run.pos[run.pos.length - 1]!.i++;
  for (;;) {
    const { list, i } = here(run);
    if (i < list.length || run.pos.length === 1) return;
    run.pos.pop();
    const up = run.pos[run.pos.length - 1]!;
    up.i++;
    delete up.k;
    delete up.who;
    delete up.as;
  }
}
export function enter(run: Run, k: string, who?: string[], as?: string[]): void {
  const cur = run.pos[run.pos.length - 1]!;
  cur.k = k;
  if (who) cur.who = who;
  else delete cur.who;
  if (as) cur.as = as;
  else delete cur.as;
  run.pos.push({ i: -1 });
  next(run); // 빈 갈래면 바로 합류
}
export const branchWho = (run: Run): string[] => [...run.pos].reverse().find((s) => s.who)?.who ?? [];
/** "누른 사람"을 대신하는 캐릭터(투표의 "뽑힌 캐릭터에게" 갈래 안) — 없으면 null */
export const asOf = (run: Run): string[] | null => [...run.pos].reverse().find((s) => s.as)?.as ?? null;
export const presserOf = (run: Run): string | null => asOf(run)?.[0] ?? run.presser;

/** 흐름을 기다리는 블록이나 끝까지 돌려요 */
export function go(b: Board, kit: Kit): void {
  for (let guard = 0; b.run && !b.run.wait && guard < 2000; guard++) {
    const run = b.run;
    const { list, i } = here(run);
    if (i >= list.length) return finish(b, kit);
    const blk = list[i]!;
    const ok = onceKey(blk, run.presser, b.room);
    if (ok && countOf(b, ok) > 0) {
      next(run);
      continue;
    }
    if (ok) bump(b, ok);
    b.out.trace.push({ run: run.id, block: blk.id });
    step(b, kit, run, blk);
    // 블록의 효과로 체력이 0이 된 사람은 그 자리에서 사망(W8-①)
    reap(b, kit);
  }
}
/** cut = 결과 없이 끊긴 끝. 흐름의 끝은 여기 하나 — 누른 사람의 턴도 여기서 끝나요. 그사이 방을 떠나 판에 없으면 건너뛰어요. 배포 때 돌던 흐름 · 제한시간의 갈래에는 turn이 없어요 */
function finish(b: Board, kit: Kit, cut = false): void {
  const { presser, turn, came, counted } = b.run ?? {};
  const s = presser && turn?.length ? b.sheets.get(presser) : undefined;
  if (s) {
    b.sheets.set(presser!, passTurn(s, kit, turn));
    b.out.turned.add(presser!);
  }
  const g = b.run?.grow;
  if (g) b.out.grow.push({ char: g.char, k: "train", ref: b.run!.entry, name: b.run!.name, res: g.got.join(" · ") || GT.none, cost: GT.cost(g.n) });
  b.run = null;
  b.out.runChanged = true;
  // 턴을 센 행동이 끝났어요 — 추적자를 굴려요(결과 없이 끊긴 흐름 · GM이 누른 흐름은 안 굴려요 · D11 10장)
  if (counted && !cut) huntRoll(b, kit, { stay: true, turn: true, enter: came === true, move: came === true });
}

/** 블록 하나 */
function step(b: Board, kit: Kit, run: Run, blk: Block): void {
  switch (blk.t) {
    case "text":
      say(b, kit, run, blk.v, richText(blk.v.body), blk.v.body, blk.v.dest === "all");
      return next(run);
    case "rand": {
      const lines = blk.v.list;
      if (lines.length) {
        let r = rigPick(kit, "rand", RG.rand, lines, kit.roll(1, lines.reduce((a, x) => a + x.w, 0)));
        const got = lines.find((x) => (r -= x.w) <= 0) ?? lines[0]!;
        say(b, kit, run, blk.v, got.t, [{ t: got.t }], false);
      }
      return next(run);
    }
    case "choice":
      return choose(b, kit, run, blk.id, blk.v);
    case "roll":
      return rollBlock(b, kit, run, blk.id, blk.v);
    case "prob": {
      const sum = blk.v.rows.reduce((a, x) => a + x.p, 0);
      const r = rigPick(kit, "prob", RG.prob, [...blk.v.rows.map((x, i) => ({ t: RG.row(i + 1), w: x.p })), { t: RG.rest, w: Math.max(0, 100 - sum) }], kit.roll(1, 100));
      let acc = 0;
      const idx = blk.v.rows.findIndex((x) => (acc += x.p) >= r);
      const k = idx >= 0 ? String(idx) : PROB_REST;
      gmNote(b, kit, run, blk.id, `확률 ${r} → ${idx >= 0 ? `${idx + 1}번째 갈래(${blk.v.rows[idx]!.p}%)` : "나머지 갈래"}`);
      return enter(run, k);
    }
    case "cond": {
      const yes = !condOpen(blk.v) && check1(blk.v, condCtx(b, kit, presserOf(run)));
      gmNote(b, kit, run, blk.id, `조건 → ${yes ? "맞으면" : "아니면"}`);
      return enter(run, yes ? "yes" : "no");
    }
    case "end":
      return finish(b, kit);
    case "effect":
    case "gain":
    case "lose":
    case "flag":
    case "bgm":
      return happenStep(b, kit, run, blk);
    case "quest":
      if (!questOk(b, kit, run, blk)) return next(run);
      return happenStep(b, kit, run, blk);
    case "letter":
      // 꺼진 시스템 · 빈 편지면 받을 사람을 묻지 않고 지나가요
      if (!b.sys.letter || !blk.v.body.trim()) return gmNote(b, kit, run, blk.id, b.sys.letter ? LT.gm.empty : LT.gm.off), next(run);
      return happenStep(b, kit, run, blk);
    case "draw":
      // 꺼진 시스템 · 없는 표 · 나올 것이 없는 표면 받을 사람을 묻지 않고 지나가요
      { const no = drawOff(b, kit, blk.v.table); if (no) return gmNote(b, kit, run, blk.id, no), next(run); }
      return happenStep(b, kit, run, blk);
    case "board":
      if (blk.v.fac) openFac(b, kit, run, blk.id, blk.v.fac);
      else openBoard(b, kit, run, blk.id, blk.v.board);
      return next(run);
    case "edu":
      openMpc(b, kit, run, blk.id, blk.v.mpc, blk.v.quest ? "quest" : "edu", blk.v.quest ? "quest" : "edu");
      return next(run);
    case "battle":
      return startBattle(b, kit, run, blk);
    case "vote":
      return startVote(b, kit, run, blk);
    case "puzzle":
      return startPuzzle(b, kit, run, blk);
    case "timer":
      return startTimer(b, kit, run, blk);
    case "time":
      return passTime(b, kit, run, blk);
    case "ending":
      return showEnding(b, kit, run, blk);
    case "pause":
      return pause(b, kit, run, blk);
    case "move":
      return moveStep(b, kit, run, blk);
    case "shop":
    case "gift":
      openMpc(b, kit, run, blk.id, blk.t === "shop" ? blk.v.shop : blk.v.mpc, blk.t, blk.t === "shop" ? blk.v.tab : "gift");
      return next(run);
    default:
      // 아직 이 엔진이 돌리지 않는 블록 — 아무 일도 안 하고 지나가요(흐름은 안 멈춤 · GM에게만 한 줄 — D6b 8-2)
      gmNote(b, kit, run, (blk as Block).id, BLOCKS_LATER.includes((blk as Block).t) ? `아직 지원하지 않는 블록 — 건너뜀(${(blk as Block).t})` : `아직 지원하지 않는 블록 — 지나감(${(blk as Block).t})`);
      return next(run);
  }
}

/* ── MPC 창(W6-① — [상점 열기] · [선물 받기] · 진입 종류 "상점") ── */

/** 그 진입과 이어진 MPC가 이 방에 나타나 있나 — 잇는 MPC가 없거나 목록에 없는 MPC면 늘 보여요(편집기 "확인할 것"이 잡아요 — W9-④) */
export function mpcEntryHere(b: Board, kit: Kit, e: Entry): boolean {
  if (e.kind !== "mpc" && e.kind !== "shop") return true;
  const m = kit.mpc?.(entryMpc(e, kit.mpcs ?? []));
  return !m || mpcHere(m, condCtx(b, kit, null));
}
/**
 * 대화방에 MPC 카드를 남겨요(〈[상점] ○○의 상점〉 + [상점 열기]) — 누른 캐릭터의 화면에서는 창이 바로 열려요. 흐름은 안 멈춰요(기다리는 블록 아님).
 * 못 여는 때(목록에 없음 · 상점 · 선물을 끔 · 그 장소에 없음)는 GM에게만 한 줄 남기고 지나가요(D6b 8-2)
 */
function openMpc(b: Board, kit: Kit, run: Run, block: string, id: string, what: MpcCard["what"], tab: MpcCard["tab"]): void {
  const m = kit.mpc?.(id);
  if (!m) return gmNote(b, kit, run, block, MT.gm.gone);
  if (what === "shop" && (!b.sys.shop || !m.cShop)) return gmNote(b, kit, run, block, MT.gm.shopOff(m.n));
  if (what === "gift" && (!m.cGift || !favorOn(m, kit.loveW))) return gmNote(b, kit, run, block, MT.gm.giftOff(m.n));
  if (what === "edu" && (!b.sys.growth || !m.cEdu)) return gmNote(b, kit, run, block, QT.gm.eduOff(m.n));
  if (what === "quest" && (!b.sys.quest || !m.cQuest)) return;
  if (!mpcHere(m, condCtx(b, kit, null))) return gmNote(b, kit, run, block, MT.gm.away(m.n));
  const card: MpcCard = { v: 1, t: "mpc", mpc: m.id, name: m.n, what, tab, by: presserOf(run) };
  emit(b, kit, { room: b.room, kind: "mpc", scope: "room", to: [], by: null, name: "", text: MT.card.head(what, m.n), card });
}

/** [게시판 열기](W6-②) — 대화방에 게시판 카드를 남겨요. 어느 퀘스트가 걸리는지는 퀘스트의 "주는 곳"이 정해요 */
function openBoard(b: Board, kit: Kit, run: Run, block: string, id: string): void {
  if (!b.sys.quest) return gmNote(b, kit, run, block, QT.gm.boardOff);
  const d = kit.board?.(id);
  if (!d) return gmNote(b, kit, run, block, QT.gm.boardGone);
  const card: BoardCard = { v: 1, t: "board", board: d.id, name: d.n, place: b.place ?? "", by: presserOf(run) };
  emit(b, kit, { room: b.room, kind: "board", scope: "room", to: [], by: null, name: "", text: QT.card.board(d.n), card });
}
/**
 * 시설 카드(W7-②) — 〈[시설] 부엌 · 2레벨〉. what = 누르면 열리는 창: 그 시설에서 만드는 레시피가 있으면 제작 · 거기서만 키우는 것이 있으면 키우기 · 둘 다 아니면 거점(D11-W7-2 7장 1번).
 * 안 지은 시설(GM이 눌렀을 때)이면 GM에게만 한 줄
 */
function openFac(b: Board, kit: Kit, run: Run, block: string, id: string): void {
  if (!b.sys.base) return gmNote(b, kit, run, block, ET.gm.off);
  const lv = facLv(kit, id, b.place);
  const n = facName(kit, id, "");
  if (!n || lv < 1) return gmNote(b, kit, run, block, n ? ET.gm.none(n) : ET.gm.gone);
  const what = b.sys.craft && kit.base!.craftFacs.has(id) ? "craft" : b.sys.farm && kit.base!.farmFacs.has(id) ? "farm" : "base";
  const card: BaseCard = { v: 1, t: "base", fac: id, name: n, lv, what, by: presserOf(run) };
  emit(b, kit, { room: b.room, kind: "base", scope: "room", to: [], by: null, name: "", text: ET.card.head(n, lv), card });
}
/** [퀘스트]가 돌 수 있나 — 꺼진 시스템 · 목록에 없는 퀘스트면 GM에게만 한 줄(받을 사람을 묻기 전에 봐요) */
function questOk(b: Board, kit: Kit, run: Run, blk: Extract<Block, { t: "quest" }>): boolean {
  if (!b.sys.quest) return gmNote(b, kit, run, blk.id, QT.gm.off), false;
  if (!kit.quest?.(blk.v.quest)) return gmNote(b, kit, run, blk.id, QT.gm.gone), false;
  return true;
}
/** 그 캐릭터가 이 방의 장소에 있어요 — 퀘스트의 "장소 가기"를 채워요(W6-②) */
export function placeSeen(b: Board, kit: Kit, char: string): void {
  const s = b.sheets.get(char);
  const t = s && markPlace(s, kit, b.place, (b.place ? b.places.get(b.place)?.area : null) ?? null);
  if (t && t !== s) b.sheets.set(char, t);
}

/* ── 일어나는 일(W4-② — 블록의 일은 happen.ts) ── */

/** 흐름 없이 일어나는 일(퀘스트 창의 [완료하기])의 자리 — name = 줄에 적히는 "어디서"(효과의 출처 이름) */
export const noRun = (name: string, presser: string | null, now: number): Run => ({ id: "", entry: "", name, presser, snap: [], rev: 0, pos: [{ i: 0 }], wait: null, bound: [], rollers: [], since: now, day: 0 });
export function hand(b: Board, kit: Kit, run: Run, block: string): Hand {
  return {
    room: () => alive(b).map((c) => ({ id: c.id, name: c.name })),
    presser: run.presser,
    as: asOf(run),
    branch: () => branchWho(run),
    flagOn: (f, c) => flagOn(b, f, c),
    sheet: (id) => b.sheets.get(id),
    setSheet: (id, s) => {
      b.sheets.set(id, s);
      b.out.turned.add(id);
    },
    say: (text, to) => (to?.length ? sys1(b, kit, "chars", text, to) : sys1(b, kit, "room", text)),
    note: (text) => gmNote(b, kit, run, block, text),
    card: (c, text) => {
      const card = { ...c, run: run.id, block };
      const w = run.wait;
      if (w && w.t === "pick" && w.block === block) b.out.fixes.push({ room: b.room, id: w.card, card, text });
      else emit(b, kit, { room: b.room, kind: "item", scope: "room", to: [], by: null, name: "", text, card });
    },
    craftOn: b.sys.craft,
    actOn: (k) => b.sys[ACT_SYS[k]] === true,
    tz: b.dayRules.tzOn ? b.tz : null,
    // 탐색 추가 재료(W8-①-나) — 탐색 진입에서 누른 사람이 처음 받는 물건에 한 번
    explore: (id) => {
      const s = run.exp && id === run.presser ? b.sheets.get(id) : undefined;
      const n = s ? Math.max(0, Math.round(sumOf(s, kit, "explore_bonus").n)) : 0;
      if (!s || !n) return 0;
      delete run.exp;
      b.out.runChanged = true;
      const t = spendNext(s, kit, "explore_bonus");
      if (t !== s) b.sheets.set(id, t);
      return n;
    },
    summon: (def, char) => {
      const v: RollV = { ...SUMMON, stat: def.ss, dc: def.sv };
      const r = rollOne(b, kit, v, char, b.chars.find((c) => c.id === char)?.name ?? "");
      const { card, gm } = judgeCard(b, kit, run, block, v, null, [r], r.res, "done");
      emit(b, kit, { room: b.room, kind: "judge", scope: "room", to: [], by: null, name: "", text: cardText(b, kit, v, [r], r.res, "done"), card, gm });
      return passed(r.res);
    },
    flags: { ...b.flags, out: b.out.flags },
    bgm: (x) => b.out.bgm.push({ ...x, room: b.room }),
    runId: run.id,
    runName: run.name,
    coin: b.coin,
    placeFlag: (id) => {
      const p = b.places.get(id);
      return p && p.unlock === "flag" ? p.unlockFlag : null;
    },
    quest: (v, who, card) => questBlock(b, kit, run, block, v, who, card),
    questName: (id) => kit.quest?.(id)?.n ?? "",
    draw: (v, who, card) => drawFor(b, kit, run, block, v, who, card),
    letterOn: b.sys.letter,
    sysName: b.sysName,
    letter: (x) => sendLetter(b, kit, x),
    dexCard: (l) => void emit(b, kit, { room: b.room, kind: l.kind, scope: l.to.length ? "chars" : "room", to: l.to, by: null, name: "", text: l.text, card: l.card }),
    scored: (id, text) => {
      if (run.grow?.char === id) run.grow.got.push(text);
    },
  };
}
/** 소환 판정(펫의 "얻는 법" — W7-④)의 칸 — 스탯 · 성공수치는 펫의 것 */
const SUMMON: RollV = { memo: "", once: "no", kind: "summon", stat: "", dc: 0, dice: null, who: "presser", rule: "any", coop: 2, hide: false, hmsg: "", crit: false };
/** 편지 한 통(W7-③) — 바로 도착이면 지금 흐름이 있는 방에 카드도(받은 캐릭터 · GM 쪽에게만). 표에 적는 것은 서버가(board.ts) */
export function sendLetter(b: Board, kit: Kit, x: Omit<LetterOut, "id">): void {
  b.out.letters.push({ ...x, id: kit.id() });
  if (x.arrive > kit.now) return;
  const n = b.sheets.get(x.to)?.name ?? b.chars.find((c) => c.id === x.to)?.name ?? "";
  const it = x.item ? kit.item(x.item.item) : undefined;
  const cut = [...x.body];
  const card: LetterCard = { v: 1, t: "letter", from: x.from, to: { id: x.to, n }, body: cut.slice(0, LETTER.card).join(""), more: cut.length > LETTER.card, att: it ? timesOf(it.n, x.item!.n) : "" };
  emit(b, kit, { room: b.room, kind: "letter", scope: "chars", to: [x.to], by: null, name: "", text: LT.card.text(x.from, n), card });
}
function happenStep(b: Board, kit: Kit, run: Run, blk: HappenBlock): void {
  const h = hand(b, kit, run, blk.id);
  if (happen(h, kit, blk) === "next") return next(run);
  // 방에서 정한 사람 — 방에 든 누구든(GM도) 이름 단추로 정해요(시안 World-Cards "받을 사람을 정해요")
  const { act, head } = pickHead(h, kit, blk);
  const card: GiveCard = { v: 1, run: run.id, block: blk.id, act, head, rows: [], cands: alive(b).map((c) => ({ id: c.id, n: c.name })), st: "wait" };
  const line = emit(b, kit, { room: b.room, kind: "item", scope: "room", to: [], by: null, name: "", text: `${head} — 받을 사람 선택`, card });
  run.wait = { t: "pick", block: blk.id, card: line.id };
  if (run.presser) run.bound = [run.presser];
  b.out.runChanged = true;
}
/** 받을 사람이 정해졌어요 — 그 사람에게만 하고 다음으로 */
function picked(b: Board, kit: Kit, run: Run, char: string): void {
  const w = run.wait as Extract<Wait, { t: "pick" }>;
  const blk = blockOf(run, w.block);
  if (!blk || !isHappen(blk)) return;
  const h = hand(b, kit, run, blk.id);
  const { act, head } = pickHead(h, kit, blk);
  doFor(h, kit, blk, [char], { v: 1, run: run.id, block: blk.id, act, head, rows: [], cands: [], st: "done" });
  run.wait = null;
  run.bound = [];
  b.out.runChanged = true;
  next(run);
  go(b, kit);
}

/* ── 줄 ── */

export function emit(b: Board, kit: Kit, e: Omit<Emit, "id">): Emit {
  const x: Emit = { ...e, id: kit.id() };
  b.out.lines.push(x);
  return x;
}
export function sys1(b: Board, kit: Kit, scope: Emit["scope"], text: string, to: string[] = []): void {
  emit(b, kit, { room: b.room, kind: "sys", scope, to, by: null, name: "", text });
}
export function gmNote(b: Board, kit: Kit, run: Run, block: string, text: string): void {
  b.out.lines.push({ id: kit.id(), room: b.room, kind: "sys", scope: "gm", to: [], by: null, name: "", text, gm: { t: "note", entry: run.name, block, text } });
}
function speaker(b: Board, kit: Kit, s: Speak): { by: Emit["by"]; name: string; pic?: string; fit?: Shot } {
  if (s.who === "name" && s.wname) return { by: "name", name: s.wname };
  if (s.who === "mpc") {
    const n = b.mpcs.get(s.mpc);
    // 그림(W9-②-나) — 블록에서 고른 표정 · 없으면 기본 그림
    const m = n ? kit.mpc?.(s.mpc) : undefined;
    const f = m ? faceShot(m, s.face) : { pic: null, fit: undefined };
    if (n) return { by: "mpc", name: n, ...(f.pic ? { pic: f.pic, ...(f.fit ? { fit: f.fit } : {}) } : {}) };
  }
  return { by: "acct", name: b.sysName };
}
/** 그 가운데 지금 이 방에 든 캐릭터만 */
const inRoom = (b: Board, ids: readonly string[]): string[] => ids.filter((id) => b.chars.some((c) => c.id === id));
/** 보이는 대상 → 그 줄을 받는 캐릭터(null = 방 전체). 아무도 없으면 GM만 */
function aimed(b: Board, run: Run, to: Sees, tw: Tw, twn: string): string[] | null {
  if (to === "all") return null;
  // 기다리는 사이에 방에서 빠진 캐릭터에게는 안 가요(무작위 조합 시험이 찾음 — D11-review-4 3장 ②)
  if (to === "presser") return inRoom(b, asOf(run) ?? (run.presser ? [run.presser] : []));
  if (to === "roller") return inRoom(b, run.rollers);
  if (to === "branch") return inRoom(b, branchWho(run));
  return alive(b).filter((c) => {
    const s = b.sheets.get(c.id);
    if (tw === "flag") return flagOn(b, twn, c.id);
    if (!s) return false;
    if (tw === "item") return s.bag.some((x) => x.item === twn && x.n > 0);
    return (s.traits[twn] ?? 1) > 1; // 특성이 있는 사람 = 그 특성을 1보다 올린 사람(모두 1에서 시작해서)
  }).map((c) => c.id);
}
function say(b: Board, kit: Kit, run: Run, v: Speak & { to: Sees; tw: Tw; twn: string } & Partial<Shown>, text: string, rich: Rich[], notice: boolean): void {
  const add = shownCard(v);
  if (!text.trim() && !add) return;
  const sp = speaker(b, kit, v);
  if (v.who === "mpc" && v.mpc && sp.by !== "mpc") gmNote(b, kit, run, "", "말하는 MPC가 목록에 없음 — 시스템 계정으로 전송");
  if (notice) {
    emit(b, kit, { room: "*", kind: "acct", scope: "room", to: [], ...sp, text, rich, notice: true, ...add });
    // 모든 대화방 공지도 "스토리 진행" 알림(확정 2026-12-19 · D11-W4-3 2장 ④ — W4-③에서 일차 · 엔딩만 넣고 빠뜨린 것 · D11-review-4 3장 ⑧)
    b.out.notes.push({ kind: "w_story", to: "world" });
    return;
  }
  const to = aimed(b, run, v.to, v.tw, v.twn);
  emit(b, kit, { room: b.room, kind: "acct", scope: to === null ? "room" : to.length ? "chars" : "gm", to: to ?? [], ...sp, text, rich, ...add });
}

/* ── 선택지 ── */

function choiceCard(b: Board, run: Run, id: string, v: ChoiceV, open: number[], w: Extract<Wait, { t: "choice" }> | null, st: ChoiceCard["st"], pick: number | null, tie = false): ChoiceCard {
  const name = (c: string) => b.chars.find((x) => x.id === c)?.name ?? "";
  const presser = run.presser ? { id: run.presser, n: name(run.presser) } : null;
  const opts = v.opts.flatMap((o, n) => (open.includes(n) ? [{ n, t: o.t }] : v.hideMode === "lock" && o.c ? [{ n, t: o.t, lock: v.lockMsg || "" }] : []));
  return {
    v: 1, run: run.id, block: id, q: v.q, opts, who: v.who, by: v.who === "presser" ? presser : null,
    votes: w && v.who === "major" ? Object.entries(w.votes).map(([c, p]) => ({ id: c, n: name(c), pick: p })) : [],
    voters: v.who === "major" ? actors(b).map((c) => ({ id: c.id, n: c.name })) : [],
    pick, st, ends: w?.ends ? new Date(w.ends).toISOString() : null, tie,
  };
}
function choose(b: Board, kit: Kit, run: Run, id: string, v: ChoiceV): void {
  const x = condCtx(b, kit, presserOf(run));
  const open = v.opts.flatMap((o, n) => (!o.c || check1(o.c, x) ? [n] : []));
  // 고를 수 있는 것이 하나도 없으면 멈추지 않고 넘어가요(D11-W0-4 4-6 ②)
  if (!open.length || (v.who === "major" && !actors(b).length && v.lim === 0)) return next(run);
  const ends = v.lim > 0 ? kit.now + v.lim * (v.limU === "s" ? 1000 : 60_000) : null;
  const w: Extract<Wait, { t: "choice" }> = { t: "choice", block: id, card: "", who: v.who, open, votes: {}, ends, tdef: open.includes(v.tdef) ? v.tdef : open[0]! };
  const line = emit(b, kit, { room: b.room, kind: "choice", scope: "room", to: [], by: null, name: "", text: v.q || "선택지", card: choiceCard(b, run, id, v, open, w, "wait", null) });
  w.card = line.id;
  run.wait = w;
  if (run.presser) run.bound = [run.presser];
  b.out.runChanged = true;
}
export function blockOf(run: Run, id: string): Block | undefined {
  let found: Block | undefined;
  const walk = (list: readonly Block[]) => list.forEach((x) => (x.id === id ? (found = x) : x.br.forEach((y) => walk(y.ch))));
  walk(run.snap);
  return found;
}
/** 선택지가 정해졌어요 — 카드를 고치고 그 갈래로 */
function chose(b: Board, kit: Kit, run: Run, n: number, st: ChoiceCard["st"]): void {
  const w = run.wait as Extract<Wait, { t: "choice" }>;
  const blk = blockOf(run, w.block) as Extract<Block, { t: "choice" }>;
  b.out.fixes.push({ room: b.room, id: w.card, card: choiceCard(b, run, blk.id, blk.v, w.open, w, st, n), text: blk.v.q || "선택지" });
  run.wait = null;
  run.bound = [];
  b.out.runChanged = true;
  enter(run, String(n));
  go(b, kit);
}

/* ── 판정 ── */

const BONUS: Partial<Record<RollKind, "roll_search" | "roll_explore" | "roll_craft" | "roll_flee" | "roll_summon" | "roll_heal">> = {
  search: "roll_search", explore: "roll_explore", craft: "roll_craft", flee: "roll_flee", summon: "roll_summon", heal: "roll_heal",
};
function statOf(kit: Kit, s: Sheet | null, stat: string): { label: string; v: number } {
  if (!stat) return { label: "", v: 0 };
  const st = kit.rules.stats.find((x) => x.id === stat);
  if (st) return { label: st.n, v: s ? scoreOf(s, kit, "stat", stat) : 0 };
  const tr = kit.rules.traits.find((x) => x.id === stat);
  if (tr) return { label: tr.n, v: s ? scoreOf(s, kit, "trait", stat) : 0 };
  return { label: "", v: 0 };
}
/** 한 사람이 굴려요 — 보정은 그 판정 종류의 보너스 + 그 스탯의 보너스(D11 7장). "다음 N번"은 여기서 쓰인 것만 하나씩 줄어요 */
export function rollOne(b: Board, kit: Kit, v: RollV, char: string | null, name: string): JRoll {
  const s = char ? (b.sheets.get(char) ?? null) : null;
  const die = dieOf(b.roll, v.kind, v.dice);
  const throwIt = () => Array.from({ length: die.n }, () => kit.roll(1, die.m));
  let dice = throwIt();
  const sum = (d: number[]) => d.reduce((a, x) => a + x, 0);
  const st = statOf(kit, s, v.stat);
  let bonus = 0;
  if (s && char) {
    let t = s;
    const keys: [Parameters<typeof sumOf>[2], string?][] = [];
    const k = BONUS[v.kind];
    if (k) { bonus += sumOf(t, kit, k).n; keys.push([k]); }
    if (v.stat) { bonus += sumOf(t, kit, "roll_stat", v.stat).n; keys.push(["roll_stat", v.stat]); }
    // 유리하게(두 번 굴려 좋은 쪽) · 다시 굴리기(실패하면 한 번 더) — "다음 N번"도 됨
    const has = (x: "dice_adv" | "reroll") => t.fx.some((f) => f.k === x && condOk(f, t, kit));
    if (has("dice_adv")) { const d2 = throwIt(); if (sum(d2) > sum(dice)) dice = d2; keys.push(["dice_adv"]); }
    if (has("reroll") && sum(dice) + st.v + bonus < v.dc) { dice = throwIt(); keys.push(["reroll"]); }
    for (const [x, pick] of keys) t = spendNext(t, kit, x, pick);
    if (t !== s) { b.sheets.set(char, t); b.out.turned.add(char); }
  }
  const rig = rigRoll(kit, { who: name, label: st.label, dc: v.dc, die, plus: st.v + bonus, crit: b.roll }, dice);
  dice = rig.dice;
  const total = sum(dice) + st.v + bonus;
  return { id: char ?? "", n: name, dice, stat: st.v, bonus, total, res: rig.forced ? told(b, kit, rig.forced) : resOf(b.roll, sum(dice), total >= v.dc) };
}
/** 시험 플레이에서 주사위로는 안 나오는 결과를 정했어요 — GM에게 한 줄 */
export function told(b: Board, kit: Kit, res: "ok" | "fail"): "ok" | "fail" {
  sys1(b, kit, "gm", RG.forced(res));
  return res;
}
function resOf(r: RollRules, dice: number, pass: boolean): RollRes {
  if (r.critOn && dice >= r.critHi) return "great";
  if (r.critOn && dice <= r.fumLo) return "fumble";
  return pass ? "ok" : "fail";
}
export const passed = (r: RollRes) => r === "great" || r === "ok";

export function judgeCard(b: Board, kit: Kit, run: Run, id: string, v: RollV, w: Extract<Wait, { t: "roll" }> | null, rolls: JRoll[], res: RollRes | null, st: JudgeCard["st"]): { card: JudgeCard; gm: GmNote } {
  const calc = b.roll.show === "calc" && !v.hide;
  const die = dieText(dieOf(b.roll, v.kind, v.dice));
  const name = (c: string) => ({ id: c, n: b.chars.find((x) => x.id === c)?.name ?? "" });
  const face: JudgeRoll[] = rolls.map((r) => ({
    id: r.id, n: r.n, dice: calc ? r.dice : null, stat: calc ? r.stat : null, bonus: calc ? r.bonus : null, total: calc ? r.total : null, res: v.hide ? null : r.res,
  }));
  const card: JudgeCard = {
    v: 1, run: run.id, block: id, mode: v.who, kind: v.kind, label: statOf(kit, null, v.stat).label, dc: calc ? v.dc : null, die: calc ? die : null, rolls: face,
    need: w && w.mode === "each" ? w.need.filter((c) => !w.got.some((g) => g.id === c)).map(name) : [], joined: w && w.mode === "coop" ? w.joined.map(name) : [],
    coop: v.who === "coop" ? v.coop : 0, rule: v.rule, res: v.hide ? null : res, hidden: v.hide, st,
  };
  const gm: GmNote = { t: "judge", entry: run.name, block: id, judge: { entry: run.name, block: id, dc: v.dc, die, rolls: rolls.map((r) => ({ ...r })), res } satisfies JudgeGm };
  return { card, gm };
}
export function cardText(b: Board, kit: Kit, v: RollV, rolls: JRoll[], res: RollRes | null, st: JudgeCard["st"]): string {
  const label = statOf(kit, null, v.stat).label;
  const who = rolls.map((r) => r.n).join(" · ") || (st === "wait" ? "" : "");
  const kind = `${label ? `${label} ` : ""}판정`;
  if (v.hide && st === "done") return `${who ? `${who} — ` : ""}판정 (결과 숨김)`;
  if (st !== "done" || res === null) return kind;
  return `${who ? `${who}의 ` : ""}${kind} — ${RES_WORD[res]}`;
}
export const RES_WORD: Record<RollRes, string> = { great: "대성공", ok: "성공", fail: "실패", fumble: "대실패" };

function rollBlock(b: Board, kit: Kit, run: Run, id: string, v: RollV): void {
  // 그 판정의 시스템이 꺼져 있으면 아무 일도 안 하고 지나가요(P15)
  if (!b.sys[ROLL_SYS[v.kind]]) {
    gmNote(b, kit, run, id, "시스템 꺼짐 — 판정 건너뜀");
    return next(run);
  }
  if (v.who === "presser") {
    const c = run.presser ? b.chars.find((x) => x.id === run.presser) : null;
    // GM이 누른 흐름의 "누른 사람" 판정은 스탯 없이 주사위만(D11-W4-1 12장 2번)
    const r = rollOne(b, kit, c ? v : { ...v, stat: "" }, c?.id ?? null, c?.name ?? "GM");
    return judged(b, kit, run, id, v, null, [r]);
  }
  const need = v.who === "each" ? actors(b).map((c) => c.id) : [];
  // 굴릴 수 있는 사람이 아무도 없으면(GM이 누른 흐름 · 모두 사망 · 다른 방에 묶임) 기다리지 않고 실패 쪽으로 지나가요 — 전원 각자 · 방에서 정한 사람 · 협동 모두
  if (!actors(b).length) return judged(b, kit, run, id, v, null, []);
  const w: Extract<Wait, { t: "roll" }> = { t: "roll", block: id, card: "", mode: v.who, need, got: [], joined: [] };
  const { card, gm } = judgeCard(b, kit, run, id, v, w, [], null, "wait");
  const line = emit(b, kit, { room: b.room, kind: "judge", scope: "room", to: [], by: null, name: "", text: cardText(b, kit, v, [], null, "wait"), card, gm });
  w.card = line.id;
  run.wait = w;
  if (run.presser) run.bound = [run.presser];
  b.out.runChanged = true;
}
/** 판정이 끝났어요 — 카드(새로 또는 고침) · 숨긴 판정의 문구 · 그 갈래로 */
function judged(b: Board, kit: Kit, run: Run, id: string, v: RollV, w: Extract<Wait, { t: "roll" }> | null, rolls: JRoll[]): void {
  let res: RollRes;
  let who: string[] | undefined;
  if (v.who === "each") {
    const ok = rolls.filter((r) => passed(r.res)).length;
    const pass = v.rule === "any" ? ok > 0 : v.rule === "all" ? ok === rolls.length && rolls.length > 0 : ok * 2 > rolls.length;
    res = pass ? "ok" : "fail";
  } else res = rolls[0]?.res ?? "fail";
  const { card, gm } = judgeCard(b, kit, run, id, v, w, rolls, res, "done");
  const text = cardText(b, kit, v, rolls, res, "done");
  if (w) b.out.fixes.push({ room: b.room, id: w.card, card, gm, text });
  else emit(b, kit, { room: b.room, kind: "judge", scope: "room", to: [], by: null, name: "", text, card, gm });
  const rollers = inRoom(b, rolls.flatMap((r) => r.id.split(",")).filter((x) => x));
  if (v.hide && v.hmsg && rollers.length) emit(b, kit, { room: b.room, kind: "acct", scope: "chars", to: rollers, by: "acct", name: b.sysName, text: v.hmsg, rich: [{ t: v.hmsg }] });
  // 퀘스트의 "판정 성공"(W6-②) — 숨긴 판정은 안 세요(진행도로 결과가 새지 않게)
  if (!v.hide)
    for (const r of rolls)
      if (passed(r.res))
        for (const c of r.id.split(",")) {
          const s = b.sheets.get(c);
          const t = s && markRoll(s, kit, v.stat);
          if (t && t !== s) b.sheets.set(c, t);
        }
  // 같이 판정하면 유대가 올라요(W7-⑤ — 둘 이상이 굴린 [판정] · 성공했나는 안 봐요 · 숨긴 판정도). 줄은 단계가 바뀌거나 협동 스킬이 열릴 때만
  const up = kit.bond?.on ? kit.bond.set.upChk : 0;
  if (up && rollers.length > 1)
    for (const c of bondAll(b.sheets, kit, rollers, up)) if (c.stage || c.open.length) sys1(b, kit, "room", bondLine(c, (id) => b.sheets.get(id)?.name ?? "", kit));
  run.rollers = rollers;
  run.wait = null;
  run.bound = [];
  b.out.runChanged = true;
  // 갈래: 대성공 · 대실패 갈래를 만들었으면 그쪽, 아니면 성공 · 실패 쪽(시안). 전원 각자면 갈래 안의 "판정 결과가 이 갈래인 사람"을 나눠 둬요
  const blk = blockOf(run, id);
  const has = (k: string) => !!blk?.br.some((x) => x.k === k && x.ch.length);
  const k = (res === "great" && v.crit && has("great")) ? "great" : res === "fumble" && v.crit && has("fumble") ? "fumble" : passed(res) ? "ok" : "fail";
  if (v.who === "each") who = rolls.filter((r) => passed(r.res) === (k === "ok" || k === "great")).map((r) => r.id);
  else who = rollers;
  enter(run, k, who);
  go(b, kit);
}

/* ── 답하기 ── */

/** 기다리는 블록에 답하기 — block = 보고 있던 블록(다르면 늦었어요 · D11-W0-4 4-3) · char = 답하는 내 캐릭터(GM이면 null) */
export type Act = { t: "pick"; n: number } | { t: "roll" } | { t: "choose"; char: string } | { t: "join" } | { t: "vote"; n: number } | { t: "tie"; n: number } | { t: "guess"; a: string } | { t: "send"; chars: string[] } | { t: "battle"; round: number; a: BattleAct } | { t: "pause"; on: boolean } | { t: "yes"; on: boolean; /** 대련의 수락에 거는 것(W8-③-나) */ dare?: SparWant } | { t: "drop" };
export function answer(b: Board, kit: Kit, block: string, char: string | null, gm: boolean, act: Act): RunRes {
  const run = b.run;
  if (!run?.wait) return { ok: false, why: "no_run" };
  const w = run.wait;
  if (w.block !== block) return { ok: false, why: "late" };
  const me = char ? b.chars.find((c) => c.id === char) : null;
  if (char && (!me || !me.alive)) return { ok: false, why: me ? "char_dead" : "not_in_room" };
  if (w.t === "battle") return act.t === "battle" ? battleAct(b, kit, run, char, gm, act.round, act.a) : act.t === "pause" ? battleAct(b, kit, run, char, gm && char === null, w.round, act) : { ok: false, why: "bad_pick" };
  if (w.t === "hunt") return huntAct(b, kit, run, char, act);
  if (w.t === "mutask") return mutAskAct(b, kit, run, char, act);
  if (w.t === "sparask") return sparAskAct(b, kit, run, char, act);
  if (w.t === "vote") {
    if (act.t === "tie") return gm ? gmVote(b, kit, run, act.n) : { ok: false, why: "not_yours" };
    return act.t === "vote" ? castVote(b, kit, run, char, act.n) : { ok: false, why: "bad_pick" };
  }
  if (w.t === "puzzle") return act.t === "guess" ? guess(b, kit, run, char, act.a) : { ok: false, why: "bad_pick" };
  if (w.t === "send") {
    // 방에 든 누구든(GM도) 정해요 · 한 명 이상 · 방에 든 살아 있는 사람만(D11-W5-1 6장 6번)
    if (act.t !== "send") return { ok: false, why: "bad_pick" };
    if (!gm && (!char || !actors(b).some((c) => c.id === char))) return { ok: false, why: "not_yours" };
    const pick = [...new Set(act.chars)];
    if (!pick.length || !pick.every((id) => alive(b).some((c) => c.id === id))) return { ok: false, why: "bad_pick" };
    sent(b, kit, run, pick);
    return { ok: true };
  }
  if (w.t === "pick") {
    if (act.t !== "choose") return { ok: false, why: "bad_pick" };
    if (!gm && (!char || !actors(b).some((c) => c.id === char))) return { ok: false, why: "not_yours" };
    if (!alive(b).some((c) => c.id === act.char) || !b.sheets.get(act.char)?.alive) return { ok: false, why: "bad_pick" };
    picked(b, kit, run, act.char);
    return { ok: true };
  }
  if (w.t === "choice") {
    if (act.t !== "pick") return { ok: false, why: "bad_pick" };
    if (!w.open.includes(act.n)) return { ok: false, why: "bad_pick" };
    if (w.who === "presser") {
      if (run.presser ? char !== run.presser : !gm) return { ok: false, why: "not_yours" };
      chose(b, kit, run, act.n, "done");
      return { ok: true };
    }
    if (!char || !actors(b).some((c) => c.id === char)) return { ok: false, why: "not_yours" };
    w.votes[char] = act.n;
    b.out.runChanged = true;
    tally(b, kit, run, false);
    return { ok: true };
  }
  const blk = blockOf(run, w.block) as Extract<Block, { t: "roll" }>;
  const v = blk.v;
  if (w.mode === "each") {
    if (act.t !== "roll" || !char || !w.need.includes(char) || w.got.some((g) => g.id === char)) return { ok: false, why: "not_yours" };
    w.got.push(rollOne(b, kit, v, char, me!.name));
    b.out.runChanged = true;
    eachDone(b, kit, run);
    return { ok: true };
  }
  if (w.mode === "picked") {
    if (act.t !== "choose") return { ok: false, why: "bad_pick" };
    if (!gm && (!char || !actors(b).some((c) => c.id === char))) return { ok: false, why: "not_yours" };
    const t = actors(b).find((c) => c.id === act.char);
    if (!t) return { ok: false, why: "bad_pick" };
    judged(b, kit, run, w.block, v, w, [rollOne(b, kit, v, t.id, t.name)]);
    return { ok: true };
  }
  // 협동: 모이면 굴려요. 모인 뒤에 방에서 빠졌거나 사망했거나 다른 방에 묶인 사람은 모인 수에서 빠져요(그 사람의 굴림을 찾다가 멈추던 것 — 무작위 조합 시험이 찾음).
  if (act.t !== "join" || !char || !actors(b).some((c) => c.id === char) || w.joined.includes(char)) return { ok: false, why: "not_yours" };
  w.joined.push(char);
  b.out.runChanged = true;
  if (!coopDone(b, kit, run)) {
    const { card, gm: g } = judgeCard(b, kit, run, w.block, v, w, [], null, "wait");
    b.out.fixes.push({ room: b.room, id: w.card, card, gm: g, text: cardText(b, kit, v, [], null, "wait") });
  }
  return { ok: true };
}
/**
 * 협동: 다 모였으면 굴려요(true). 모인 사람 = 지금도 행동할 수 있는 사람만 세요.
 * 지금 행동할 수 있는 사람이 정한 수보다 적으면 그 사람들이 다 모였을 때 굴려요(혼자 든 방에서 영영 기다리지 않게 — D11-review-4 3장 ① · D11-W0-4 4-6 ② ③과 같은 생각)
 */
function coopDone(b: Board, kit: Kit, run: Run): boolean {
  const w = run.wait as Extract<Wait, { t: "roll" }>;
  const v = (blockOf(run, w.block) as Extract<Block, { t: "roll" }>).v;
  const can = actors(b).map((c) => c.id);
  w.joined = w.joined.filter((c) => can.includes(c));
  if (!w.joined.length || w.joined.length < Math.min(v.coop, can.length)) return false;
  // 시험 플레이의 "늘 성공"은 모은 합에 한 번만 걸어요(한 사람씩은 그대로 굴려요)
  const rolls = w.joined.map((c) => rollOne(b, kit.rig ? { ...kit, rig: undefined } : kit, { ...v, dc: 0 }, c, b.chars.find((x) => x.id === c)!.name));
  const plus = rolls.reduce((a, r) => a + r.stat + r.bonus, 0);
  const die = dieOf(b.roll, v.kind, v.dice);
  const rig = rigRoll(kit, { who: rolls.map((r) => r.n).join(" · "), label: statOf(kit, null, v.stat).label, dc: v.dc, plus, die: b.roll.coop === "a" ? die : { n: die.n * rolls.length, m: die.m }, crit: b.roll.coop === "a" ? b.roll : null }, b.roll.coop === "a" ? rolls[0]!.dice : rolls.flatMap((r) => r.dice));
  const dice = rig.dice;
  const total = plus + dice.reduce((a, x) => a + x, 0);
  const sum = dice.reduce((a, x) => a + x, 0);
  const one: JRoll = { id: w.joined.join(","), n: rolls.map((r) => r.n).join(" · "), dice, stat: rolls.reduce((a, r) => a + r.stat, 0), bonus: rolls.reduce((a, r) => a + r.bonus, 0), total, res: rig.forced ? told(b, kit, rig.forced) : b.roll.coop === "a" ? resOf(b.roll, sum, total >= v.dc) : total >= v.dc ? "ok" : "fail" };
  judged(b, kit, run, w.block, v, w, [one]);
  return true;
}
/** 전원 각자: 굴려야 하는 사람(아직 방에 살아 있고 안 묶인)이 다 굴렸으면 결과 */
function eachDone(b: Board, kit: Kit, run: Run): boolean {
  const w = run.wait as Extract<Wait, { t: "roll" }>;
  const live = new Set(actors(b).map((c) => c.id));
  w.need = w.need.filter((c) => live.has(c) || w.got.some((g) => g.id === c));
  const blk = blockOf(run, w.block) as Extract<Block, { t: "roll" }>;
  if (w.need.every((c) => w.got.some((g) => g.id === c))) {
    judged(b, kit, run, w.block, blk.v, w, w.got);
    return true;
  }
  const { card, gm } = judgeCard(b, kit, run, w.block, blk.v, w, w.got, null, "wait");
  b.out.fixes.push({ room: b.room, id: w.card, card, gm, text: cardText(b, kit, blk.v, w.got, null, "wait") });
  return false;
}
/** 다수결 — 고를 수 있는 사람이 다 골랐거나(force = 시간이 끝남) 정해요. 동점이면 다시 */
function tally(b: Board, kit: Kit, run: Run, force: boolean): boolean {
  const w = run.wait as Extract<Wait, { t: "choice" }>;
  const blk = blockOf(run, w.block) as Extract<Block, { t: "choice" }>;
  const who = new Set(actors(b).map((c) => c.id));
  for (const c of Object.keys(w.votes)) if (!who.has(c)) delete w.votes[c];
  const all = who.size > 0 && [...who].every((c) => c in w.votes);
  if (!all && !force) {
    b.out.fixes.push({ room: b.room, id: w.card, card: choiceCard(b, run, blk.id, blk.v, w.open, w, "wait", null), text: blk.v.q || "선택지" });
    return false;
  }
  const n = new Map<number, number>();
  for (const p of Object.values(w.votes)) n.set(p, (n.get(p) ?? 0) + 1);
  const top = Math.max(0, ...n.values());
  const best = [...n].filter(([, c]) => c === top).map(([p]) => p);
  if (best.length === 1) {
    chose(b, kit, run, best[0]!, force ? "time" : "done");
    return true;
  }
  if (force) {
    chose(b, kit, run, w.tdef, "time");
    return true;
  }
  // 동점 — 다시 골라요(시안)
  w.votes = {};
  b.out.fixes.push({ room: b.room, id: w.card, card: choiceCard(b, run, blk.id, blk.v, w.open, w, "wait", null, true), text: blk.v.q || "선택지" });
  return false;
}

/* ── 볼 때 계산 · 강제로 끝내기 ── */

/**
 * 볼 때 계산(D11-W0-4 4-5) — 모든 문이 맨 먼저 불러요. 밀린 것이 하나라도 계산됐으면 true(그 요청은 거기서 끝 — `settled`).
 * ① 누른 사람이 방에서 빠졌거나 사망 → 결과 없이 끝(D11-W4-1 12장 5번) ② 선택지의 제한시간이 지남 ③ 전원 각자 판정에서 빠진 사람 때문에 다 굴린 셈이 됨
 */
export function settle(b: Board, kit: Kit): boolean {
  // 실을 때 밀린 것(게이지 · 장소 효과)으로 체력이 0이 된 사람(W8-①)
  const d = reap(b, kit);
  const a = settleRun(b, kit);
  // 제한시간(W4-③) — 흐름 다음에(D11-W0-4 4-5 1번의 차례)
  const t = settleTimer(b, kit);
  return d || a || t;
}
/** 이 방에서 지금 싸우는 캐릭터(도주 · 사망한 사람은 빠져요) */
export const fighting = (run: Run | null): readonly string[] => (run?.wait?.t === "battle" ? run.bound : []);
function settleRun(b: Board, kit: Kit): boolean {
  const run = b.run;
  if (!run?.wait) return false;
  // 전투는 누른 사람이 사망해도 남은 사람으로 이어져요(W8-①)
  if (run.wait.t === "battle") return settleBattle(b, kit, run);
  if (run.wait.t === "hunt") return settleHunt(b, kit, run);
  if (run.wait.t === "mutask") return settleMutAsk(b, kit, run);
  if (run.wait.t === "sparask") return settleSparAsk(b, kit, run);
  if (run.presser) {
    const c = b.chars.find((x) => x.id === run.presser);
    if (!c || !c.alive) {
      voidRun(b, kit);
      return true;
    }
  }
  const w = run.wait;
  // 낼 수 있는 사람(한 명은 있어야)이 모두 냈나 — 안 낸 사람이 방에서 빠지거나 사망하면 남은 사람이 다 낸 셈이 돼요(전원 각자 판정의 ③과 같은 생각 · D11-review-4 3장 ③)
  const who = actors(b).map((c) => c.id);
  const allIn = (votes: Record<string, number>) => who.length > 0 && who.every((c) => c in votes);
  if (w.t === "vote") {
    if (w.gm) return false;
    if (w.ends !== null && w.ends <= kit.now) return tallyVote(b, kit, run, true) || true;
    const blk = blockOf(run, w.block);
    return blk?.t === "vote" && blk.v.closeBy !== "time" && allIn(w.votes) ? tallyVote(b, kit, run, false) || true : false;
  }
  if (w.t === "choice") {
    if (w.ends === null || w.ends > kit.now) {
      if (w.who !== "major" || !allIn(w.votes)) return false;
      tally(b, kit, run, false);
      return true;
    }
    if (w.who === "presser") chose(b, kit, run, w.tdef, "time");
    else tally(b, kit, run, true);
    return true;
  }
  if (w.t === "roll" && w.mode === "each") {
    const live = new Set(actors(b).map((c) => c.id));
    if (!w.need.some((c) => !live.has(c) && !w.got.some((g) => g.id === c))) return false;
    eachDone(b, kit, run);
    return true;
  }
  // 협동: 아직 안 모인 사람이 빠져서, 모인 사람이 지금 행동할 수 있는 사람 전부가 됐으면 굴려요
  if (w.t === "roll" && w.mode === "coop" && w.joined.length) return coopDone(b, kit, run);
  return false;
}
/**
 * 방의 사람이 바뀐 뒤(빠짐 · 들어옴) — 볼 때 계산을 하고, 그래도 기다리면 카드의 사람(아직 안 낸 사람 · 고를 사람 · 받을 사람)을 지금 방에 맞춰요.
 * 안 그러면 다음에 누가 누를 때까지 나간 사람을 기다려요(남은 사람이 다 낸 뒤면 누를 사람이 없어서 그대로 멈춤 — 고침 2026-12-24). 적을 것이 있으면 true.
 */
export function regroup(b: Board, kit: Kit): boolean {
  if (settle(b, kit)) return true;
  const run = b.run;
  const w = run?.wait;
  // 행동할 사람이 아무도 없으면 그대로 둬요(GM이 먼저 누르고 사람을 넣는 쓰임 — D11-review-4 5장 ①)
  if (!run || !w || !actors(b).length) return false;
  const blk = blockOf(run, w.block);
  const cands = alive(b).map((c) => ({ id: c.id, n: c.name }));
  if (w.t === "vote" && !w.gm) tallyVote(b, kit, run, false);
  else if (w.t === "choice" && w.who === "major") tally(b, kit, run, false);
  else if (w.t === "roll" && w.mode === "coop" && blk?.t === "roll") {
    const { card, gm } = judgeCard(b, kit, run, blk.id, blk.v, w, [], null, "wait");
    b.out.fixes.push({ room: b.room, id: w.card, card, gm, text: cardText(b, kit, blk.v, [], null, "wait") });
  } else if (w.t === "pick" && blk && isHappen(blk)) {
    const { act, head } = pickHead(hand(b, kit, run, blk.id), kit, blk);
    b.out.fixes.push({ room: b.room, id: w.card, card: { v: 1, run: run.id, block: blk.id, act, head, rows: [], cands, st: "wait" }, text: `${head} — 받을 사람 선택` });
  } else if (w.t === "send" && blk?.t === "move") resend(b, run, blk, w.card);
  else return false;
  b.out.runChanged = true;
  return true;
}
/** 결과 없이 끝내요(GM의 [강제로 끝내기] · 누른 사람이 빠짐) — 어느 갈래도 안 돌고 카드는 "끝남" */
export function voidRun(b: Board, kit: Kit, by?: { gm: true }): RunRes {
  const run = b.run;
  if (!run) return { ok: false, why: "no_run" };
  const w = run.wait;
  if (w) {
    const blk = blockOf(run, w.block);
    if (w.t === "choice" && blk?.t === "choice") b.out.fixes.push({ room: b.room, id: w.card, card: choiceCard(b, run, blk.id, blk.v, w.open, w, "void", null), text: blk.v.q || "선택지" });
    if (w.t === "roll" && blk?.t === "roll") {
      const { card, gm } = judgeCard(b, kit, run, blk.id, blk.v, w, w.got, null, "void");
      b.out.fixes.push({ room: b.room, id: w.card, card, gm, text: cardText(b, kit, blk.v, w.got, null, "void") });
    }
    if (w.t === "battle") voidBattle(b, kit, run);
    if (w.t === "hunt") voidHunt(b, kit, run);
    if (w.t === "mutask") voidMutAsk(b, kit, run);
    if (w.t === "sparask") voidSparAsk(b, run);
    if (w.t === "vote" || w.t === "puzzle") {
      const [fix] = voidFlowCard(b, run, w);
      if (fix) b.out.fixes.push({ ...fix, room: b.room });
    }
    if (w.t === "send") b.out.fixes.push({ room: b.room, id: w.card, card: { v: 1, t: "send", run: run.id, block: w.block, place: blk?.t === "move" ? (b.places.get(blk.v.place)?.name ?? "") : "", cands: [], sent: [], st: "void" }, text: "" });
    if (w.t === "pick" && blk && isHappen(blk)) {
      const { act, head } = pickHead(hand(b, kit, run, blk.id), kit, blk);
      b.out.fixes.push({ room: b.room, id: w.card, card: { v: 1, run: run.id, block: blk.id, act, head, rows: [], cands: [], st: "void" }, text: head });
    }
  }
  if (by?.gm) sys1(b, kit, "room", `GM — 진행 중이던 "${run.name}" 종료`);
  finish(b, kit, true);
  return { ok: true };
}

/** 흐름의 겉(GM에게만 — "진행 중 · ○○"): 이름 · 누른 캐릭터 · 기다리는 것 · self = 아무도 안 누르고 저절로 나타난 추적자(W8-②-가) */
export type RunFace = { entry: string; name: string; by: string | null; wait: Wait["t"] | null; since: string; self?: true };
export function runFace(b: Board): RunFace | null {
  const r = b.run;
  if (!r) return null;
  return { entry: r.entry, name: r.name, by: r.presser ? (b.chars.find((c) => c.id === r.presser)?.name ?? null) : null, wait: r.wait?.t ?? null, since: new Date(r.since).toISOString(), ...((r.wait?.t === "hunt" || r.wait?.t === "battle") && r.wait.tk?.id === r.entry ? { self: true as const } : {}) };
}

/** 투표 · 퍼즐 카드를 "끝난 진행"으로(결과 없이 끝날 때) — 카드의 마지막 겉은 고친 줄 목록에서 찾지 않고 다시 만들어요 */
function voidFlowCard(b: Board, run: Run, w: Extract<Wait, { t: "vote" | "puzzle" }>): Fix[] {
  const blk = blockOf(run, w.block);
  if (w.t === "vote" && blk?.t === "vote") {
    const card: VoteCard = {
      v: 1, t: "vote", run: run.id, block: blk.id, q: blk.v.q, cand: blk.v.cand, opts: w.names.map((t, n) => (blk.v.cand === "chars" ? { n, t, id: w.ids[n]! } : { n, t })),
      open: blk.v.open, abst: blk.v.abst, closeBy: blk.v.closeBy, tally: w.names.map(() => 0), abstN: 0, voted: 0, voters: [], picks: [], ends: null, round: w.round, st: "void", win: [], how: "",
    };
    return [{ id: w.card, card, text: blk.v.q || "투표" }];
  }
  if (w.t === "puzzle" && blk?.t === "puzzle") {
    const card: PuzzleCard = { v: 1, t: "puzzle", run: run.id, block: blk.id, q: blk.v.q, tries: blk.v.tries, left: w.left, wrong: w.wrong, hint: null, hintIn: 0, st: "void", by: null };
    return [{ id: w.card, card, text: blk.v.q || "퍼즐" }];
  }
  void b;
  return [];
}
