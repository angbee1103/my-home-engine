/** 규칙 엔진이 주고받는 모양(W3-①) — DB의 줄과 화면 사이의 가운데. 시험 플레이(W9-⑤)도 같은 모양을 메모리에 둬요 */
import type { BarEnd, BarKey, ItemUnit, ItemWhen, Method } from "../keys";
import type { MpcDef } from "../mpcs";
import type { QuestDef, TrainDef } from "../quests";
import type { BoardDef } from "../items";
import type { CraftSet, FarmDef, FarmKind, FarmSet, RecipeDef } from "../crafts";
import type { FacilityDef } from "../bases";
import type { GaugeDef, PetDef } from "../pets";
import type { AilDef } from "../ailments";
import type { MadDef, MadSet, ReachDef } from "../minds";
import type { PairSet } from "../pairs";
import type { SparSet } from "../spars";
import type { BondSet, BondStage } from "../bonds";
import type { CoopDef, SkillDef } from "../skills";
import type { ExploreDef } from "../explores";
import type { GachaDef } from "../gacha";
import type { RarDef } from "../items";
import type { EnemyDef } from "../enemies";
import type { TrackerDef } from "../trackers";
import type { CombatSet, HealSet } from "../battleSet";
import type { RollRules } from "../rollRules";
import type { DurKey, EffectCond, EffectCtx, EffectKey, PartKind, PartWho, TargetKey } from "./effects";
import { type Shot } from "../fit";

export type Scores = Record<string, number>;

/**
 * 수치 조각 하나. v = 숫자 · 주사위 개수 · 스탯이나 상태의 번호(열쇠) / m = 주사위 면 / mul = 배수(스탯) / who = 누구의 값(스탯 · 상태)
 * 조각 사이의 + − 는 sign이에요(1 · −1)
 */
export type Part = { sign: 1 | -1; kind: PartKind; v: number | string; m?: number; mul?: number; who?: PartWho };
/** 효과 한 줄(D6b 22장 C) — condP = 조건이 보는 상태(le · ge) · tgN = 고른 적 N마리 · 고른 여러 명의 N · pct = (적 효과) 걸릴 확률 */
export type Effect = {
  k: EffectKey;
  pick: string;
  tg: TargetKey;
  tgN?: number;
  parts: Part[];
  min: number | null;
  max: number | null;
  unit: "n" | "p";
  dur: DurKey;
  durN?: number;
  cond: EffectCond;
  condP?: BarKey;
  condV?: number | string;
  pct?: number;
};

/** 아이템 하나(GM이 만든 것) — 화면의 칸 그대로. effG = 등급마다 따로일 때 */
export type ItemDef = {
  id: string;
  n: string;
  cat: string;
  rar: string;
  pic: string | null;
  /** 장비칸 · 목록의 작은 그림에서 보일 자리(4:3) */
  pic_fit?: Shot;
  d: string;
  say: string;
  eff: Effect[];
  effG: Effect[][] | null;
  /** 적힌 효과 가운데 지금 세계에서 안 되는 것이 있어서 빠졌어요(꺼진 시스템 · 부활을 끈 세계 …) — 남은 것으로 바뀌는 것이 없으면 못 써요(W8-①-나 — 헛되이 사라지지 않게) */
  lost?: true;
  when: ItemWhen;
  slot: string;
  left: number;
  unit: ItemUnit;
  stack: number;
  noSell: boolean;
  buy: number | null;
  sell: number | null;
  give: boolean;
  /** 총(W8-① · 28 문서 8-4) — am = 맞는 탄환의 번호 · hit = 탄환이 없을 때 타격의 피해 / 탄환 — dmg = 피해(스탯과 상관없음). 그 분류가 아니면 칸이 없어요 */
  gun?: { am: string[]; hit: Amt };
  ammo?: { dmg: Amt };
};
/** 숫자 + 주사위(n개의 m면 · 끝 = n × m + add) */
export type Amt = { n: number; m: number; add: number };

/**
 * 가방의 한 칸(장착한 것도 이 줄 — slot이 있으면 장비칸에 있어요).
 * left = 반쯤 쓴 장비의 남은 횟수(턴 수 · 시간은 초) · null이면 새것 / until = 장착 중인 시간제 장비가 끝나는 때(밀리초)
 */
export type BagRow = { id: string; item: string; grade: number | null; n: number; left: number | null; until: number | null; slot: string | null; at: number; ord: number };
/**
 * 걸린 효과 한 줄 — amt = 걸린 순간에 정해진 값(주사위도 그때 굴려요 · 끝날 때까지 안 바뀜)
 * ends = 무엇으로 끝나나: turn(left) · time(until) · next(uses — 남은 번 · 없으면 1) · bat · move · story(day — 일차가 넘어가면) · perm · worn(그 장비를 벗거나 다 쓰면)
 * day = 걸릴 때의 "일차가 넘어간 수"(kit.live.dayN) — 세계의 수가 더 크면 끝난 것(볼 때 계산 — D11-W7-5 12-7 ③)
 */
export type FxEnd = "turn" | "time" | "next" | "bat" | "move" | "story" | "perm" | "worn";
export type FxRow = {
  id: string;
  k: EffectKey;
  pick: string;
  amt: number;
  unit: "n" | "p";
  cond: EffectCond;
  condP: BarKey | null;
  condV: number | string | null;
  /** 어디서 왔나(쓰는 아이템 · 장착 …) · 그 이름(모두가 봐요) · worn이면 가방 줄의 번호 */
  ctx: EffectCtx;
  from: string;
  ref: string | null;
  ends: FxEnd;
  left: number | null;
  until: number | null;
  uses?: number | null;
  day?: number | null;
  /** 걸린 차례 — 한 번 쓴 스킬이 그 사람에게 건 줄들은 같은 번호예요(겹 = 번호의 수 — skill.ts) */
  ord: number;
};
/**
 * 〈받을 것〉 한 줄(W3-② · D6b 18장 ③) — 가방이 가득 차서 못 들어간, 엔진이 준 아이템. src = 어디서 왔나(block · reward · craft · letter · harvest · drop · pet · lab)
 */
export type ClaimRow = { id: string; item: string; grade: number | null; n: number; src: string; ord: number; /** 펫(W7-④ — item = 펫 종류의 번호 · 이미 펫이 있어서 맡아 둔 것) */ pet?: true };
/**
 * 캐릭터 한 명의 놀이 상태 한 벌 — 엔진은 이것만 읽고 바꿔요.
 * held = 걸어 둔 교환 · 대련에 건 것이 잠근 개수(가방 줄의 번호 → 개수 · W3-② · W8-③-나). 엔진은 읽기만 해요(교환 표가 정해요 · 대련은 engine/sparAsk.ts가 걸고 풀 때만)
 */
export type Sheet = {
  id: string; name: string; alive: boolean; stats: Scores; traits: Scores; bars: Record<BarKey, number>; money: number; bag: BagRow[]; fx: FxRow[];
  held: Readonly<Record<string, number>>; claims: ClaimRow[];
  /** 대련에 건 돈(W8-③-나) — money는 이만큼을 **뺀** 값이라 다른 데 쓸 수 없어요. 적을 때는 더해서 적어요(없으면 0) */
  dareC?: number;
  /**
   * 행동 횟수(W5-③-가 · ./acts.ts) — used = 종류마다 쓴 수(없으면 0 · 남은 수 = 가득 − 쓴 수) · at = 마지막으로 채운 기준("r:2026-12-20" 실제 하루 / "d:5" 세계 일차).
   * 없으면 한 번도 안 쓴 것(가득)
   */
  acts?: { used: Partial<Record<string, number>>; at: string };
  /**
   * 장소 효과 "실제 N시간마다"(W5-③-가) — p = 그 장소 · t = 세기 시작한 때(밀리초 · 쉬는 중이었던 만큼 뒤로 밀려요) · l = 마지막으로 본 때 ·
   * c = 효과마다 지금까지 건 횟수. 다른 장소에 오면 그때부터 다시 세요
   */
  pat?: { p: string; t: number; l: number; c: number[] } | null;
  /** 호감도(W6-① — MPC 번호 → 0 ~ 999 · 없으면 0 · 그 캐릭터의 주인 · GM 쪽만 봐요 — P5 · Y86) */
  favor?: Readonly<Record<string, number>>;
  /** 퀘스트(W6-② — 퀘스트 번호 → 한 줄 · 없으면 안 받음 · 그 캐릭터의 주인 · GM 쪽만 봐요 — P5) */
  quests?: Readonly<Record<string, QRow>>;
  /** 배운 레시피(W7-① — 처음부터 아는 것은 안 적어요) · 만드는 중(완성돼도 [받기] 전까지) · 심은 칸(그 캐릭터의 주인 · GM 쪽만 봐요 — P5) */
  know?: readonly string[];
  jobs?: readonly JobRow[];
  farm?: readonly PlotRow[];
  /** 생존 게이지(W7-④ — 게이지 번호 → 값 · 어디까지 셈했나. 모두가 봐요) · 아직 대화방에 못 적은 줄(주인 · GM 쪽에게만) */
  gauges?: Readonly<Record<string, GaugeRow>>;
  gsay?: string;
  /** 펫(W7-④ — hp 0이면 떠난 펫 · 그 캐릭터의 주인 · GM 쪽만 봐요 — P5-pet) */
  pet?: PetRow | null;
  /** 걸린 상태이상(W8-①-나 — 한 가지에 한 줄 · 세계 안을 읽는 사람 모두가 봐요) · 아직 대화방에 못 적은 줄(방 전체에) */
  ails?: readonly AilRow[];
  asay?: string;
  /** 변이(W8-②-나 — 없으면 null · 모두가 봐요) · 나온 광기 증상(모두가 봐요) · 이미 닿은 수치 도달 문구의 번호(아무에게도 안 가요) */
  mut?: MutRow | null;
  mads?: readonly MadRow[];
  met?: readonly string[];
  /** 마지막으로 선(끝 · 뽑는 때 · 도달 수치)을 본 때의 막대 — 지금 막대와 견줘 "지나 내려갔나"를 알아요(engine/body.ts). 없으면 지금과 같은 것 */
  chk?: Readonly<Record<BarKey, number>>;
  /** 유대(W7-⑤ — 상대 → 값 · 두 사람의 값은 늘 같아요 · 세계 안을 읽는 사람 모두가 봐요) */
  bonds?: Readonly<Record<string, number>>;
  /** 뽑기 천장(W7-⑤ — 뽑기 표 → 고른 희귀도 이상이 안 나온 채로 뽑은 수 · 그 캐릭터의 주인 · GM 쪽만) */
  pity?: Readonly<Record<string, number>>;
  /** 아는 정보 · 받은 핸드아웃의 열쇠("info:제목" · "handout:번호" — W10-①-가 · 그 캐릭터의 주인 · GM 쪽만) · 이번에 일어난, 아직 도감에 안 적은 일(engine/dex.ts — 적기 직전에 비워져요) */
  hands?: readonly string[];
  dex?: readonly DexNew[];
};
/** 정보 하나 — t = 제목 · b = 내용([얻기 · 정보] 블록에 적은 글) */
export type InfoDef = { t: string; b: string };
/** 얻은 곳 — p = 장소 이름 · d = 일차(모르면 빈 글 · 0) */
export type DexSpot = { p: string; d: number };
/** 도감에 적힐 일(W10-①-가) — told = 카드를 이미 보여 줌 · n = 물리친 수(0 = 만나기만) */
export type DexNew =
  | { k: "info"; id: string; t: string; b: string; at: DexSpot; told: boolean }
  | { k: "handout"; id: string; at: DexSpot; told: boolean }
  | { k: "enemy" | "tracker"; id: string; n: number; at: DexSpot };
/** 도감 · 핸드아웃(W10-①-가) — on = 도감을 켰나 · handOn = 핸드아웃을 켰나 · hand = 핸드아웃(실은 것만 · 숨긴 것 빼고) · info = [얻기 · 정보] 블록의 번호 → 그 정보(실은 것만) · spot = 지금 이 판의 장소와 일차 */
export type DexKit = { on: boolean; handOn: boolean; hand: (id: string) => import("../handouts").HandoutDef | undefined; info: (block: string) => InfoDef | undefined; spot?: () => DexSpot };
/**
 * 걸린 상태이상 하나 — ail = 종류 · n = 겹 · left = 남은 턴 · until = 끝나는 때 · t = 효과를 어디까지 셈했나(실제 N분마다) · a = 저절로 풀릴지를 어디까지 굴렸나(실제 N시간짜리) — 때는 모두 세계의 흐르는 시계(쉬는 중이면 멈춤).
 * 이어지는 효과의 값은 적지 않아요 — 셀 때마다 그 상태이상의 지금 설정으로(D11-W8-1b 4장)
 */
export type AilRow = { ail: string; n: number; left: number | null; until: number | null; t: number; a: number; at: number };
/** 변이 하나 — bar = 어느 상태의 끝에 닿아서 · from = 변이한 때 · until = 유예가 끝나는 때(지나면 사망). 때는 세계의 흐르는 시계(쉬는 중이면 멈춤). 이름과 효과는 그 상태의 지금 설정으로 */
export type MutRow = { bar: BarKey; from: number; until: number };
/** 나온 광기 증상 하나 — mad = 목록 번호 · left = 남은 턴 · from · until = 나타난 때와 끝나는 때(실제 N시간짜리만) · 둘 다 없으면 풀 때까지 · at = 나타난 차례 */
export type MadRow = { mad: string; left: number | null; from: number; until: number | null; at: number };
/** 게이지 하나 — v = 값(0 ~ 100) · t = 실제 시간으로 어디까지 셈했나(세계의 흐르는 시계) · d = 어느 일차 수까지 셈했나 */
export type GaugeRow = { v: number; t: number; d: number };
/**
 * 펫 한 마리 — pet = 종류 · name = 지어 준 이름(비면 종류 이름) · grow = 성장 · buff = 버프 줄 사람(null = 주인) · t · d = 배고픔을 어디까지 셈했나 ·
 * low = 배고픔 알림을 이미 냈나 · note = 아직 안 알린 일 · alertT · alertD = 다음에 알릴 일이 생기는 때(1분 예약이 봐요)
 */
export type PetRow = { id: string; pet: string; name: string; hp: number; grow: number; buff: string | null; at: number; t: number; d: number; low: boolean; note: "low" | "dead" | null; alertT: number | null; alertD: number | null };
/** 만드는 중 한 줄 — 결과 · 등급은 시작할 때 정해졌어요. rn = 레시피 이름(그때의) · gn = 등급 이름 · ends = 완성되는 때(밀리초) */
export type JobRow = { id: string; recipe: string | null; rn: string; item: string; grade: number | null; gn: string; n: number; at: number; ends: number };
/**
 * 심은 칸 하나 — place = 그 칸이 붙은 베이스캠프("" = 캐릭터가 데리고 다니는 칸 — D11-W7-1 2장 ①) · k · at = 작물 / 가축의 몇 번째 칸.
 * from ~ ends = 이번에 자라는(생산하는) 동안 · fast = 심을 때 정해진 "성장 시간 줄이기" % · care · careAt = 이번에 돌본 수와 마지막 때 · got = 지금까지 거둔 수
 */
export type PlotRow = { id: string; farm: string; place: string; k: FarmKind; at: number; from: number; ends: number; fast: number; care: number; careAt: number | null; got: number };
/**
 * 캐릭터의 퀘스트 한 줄 — st: none(초대만 받음) · got 진행 중 · done 완료 · quit 포기.
 * prog = 받은 뒤에 채운 완수 조건(장소 가기 · 판정 성공 — "종류:무엇") · n = 지금까지 완료한 수 · day = 마지막으로 완료한 날("하루마다"의 열쇠) ·
 * via = 어떻게 받았나(give 받음 · invite 초대받음 — 초대받아 온 퀘스트는 다시 초대 못 함) · inv = 받은 초대(누가)
 */
export type QRow = { st: "none" | "got" | "done" | "quit"; prog: readonly string[]; n: number; day: string; via: "give" | "invite"; inv: { from: string; n: string; /** 수락하면 들어갈 팀(0037 앞에 보낸 초대에는 없어요) */ team?: string } | null; at: number; /** 같이 하는 사람들의 표시 — 같은 퀘스트를 진행 중이고 표시가 같으면 한 팀 · 혼자면 빈 글(D11-W6-2 11장) */ team: string };

/** 엔진에 넘기는 바깥 — 시계 · 주사위 · 번호 만들기는 부르는 쪽 것이에요 */
export type Kit = {
  /** 시험 플레이만(W9-⑤-나) — 판정과 뽑기를 GM이 정하는 자리. **서버는 절대 안 넣어요**(engine/rig.ts) */
  rig?: import("./rig").Rig;
  rules: EngineRules;
  item: (id: string) => ItemDef | undefined;
  method: (cat: string) => Method;
  now: number;
  /** n개의 m면 주사위 합 */
  roll: (n: number, m: number) => number;
  id: () => string;
  /** 지금 전투 중인가(전투의 라운드를 푸는 동안만 true — engine/battle.ts) */
  battle: boolean;
  /** 하루가 바뀌는 시각(한국 시각 — 세계 설정 › 행동 횟수 › 채우는 시각 · 없으면 새벽 5시 · W5-③-가) — "하루 N번" · "오늘 하루" 효과가 같이 써요 */
  dayH?: number;
  /** 지금 행동 횟수를 채운 기준(W5-③-가 — 쓸 때 캐릭터에 적어요 · null = GM이 채우는 세계) */
  actAt?: string | null;
  /**
   * 캐릭터마다 지금 있는 방의 시간대 번호(시간대를 끈 세계 = null) · 장소 — 효과의 조건 "시간대 · 장소"가 봐요(W5-③-가 · D11-W5-3 3장 "그 효과가 걸린 캐릭터의 지금 있는 방").
   * 모르는 캐릭터는 "안 맞음"
   */
  where?: ReadonlyMap<string, { tz: number | null; place: string | null }>;
  /** 장소 효과 "머무는 동안"(W5-③-가) — 캐릭터마다 지금 걸려 있는 줄(저장하지 않고 셀 때만 더해요 · D11-W5-3 9장 14번) */
  stay?: ReadonlyMap<string, readonly FxRow[]>;
  /** MPC(W6-① — 숨기지 않은 목록 줄 · 모르는 번호는 undefined) · 이 세계가 호감도를 쓰나(목록 설정 `loveW` · 없으면 켬) */
  mpc?: (id: string) => MpcDef | undefined;
  mpcs?: readonly MpcDef[];
  loveW?: boolean;
  /**
   * 퀘스트 · 교육 · 게시판(W6-②) — 실은 것만 알아요(받은 것 · 블록과 창이 가리키는 것). questOn = 퀘스트 시스템을 켰나(끄면 물건 잠금도 없어요)
   * today = 오늘의 열쇠("하루마다" 퀘스트 · 교육의 하루 횟수 — 세계 설정의 채우는 기준: "r:2026-12-22" / "d:3")
   */
  quest?: (id: string) => QuestDef | undefined;
  train?: (id: string) => TrainDef | undefined;
  board?: (id: string) => BoardDef | undefined;
  questOn?: boolean;
  today?: string;
  /** 레시피 · 키울 것(W7-① — 실은 것만 알아요: 효과 · 블록 · 창이 가리키는 것) · 세계의 제작 등급 · 키우기 칸 수(없으면 등급 없음 · 처음 값) */
  recipe?: (id: string) => RecipeDef | undefined;
  farm?: (id: string) => FarmDef | undefined;
  craft?: CraftSet;
  plots?: FarmSet;
  /** 거점(W7-② — 없으면 모두 레벨 0) */
  base?: BaseKit;
  /** 생존 게이지 · 펫(W7-④ — 없으면 둘 다 없는 것) */
  live?: LiveKit;
  /** 유대 · 협동 스킬(W7-⑤ — 없거나 on이 아니면 시스템을 끈 것) · 캐릭터의 스킬(실은 캐릭터 것만) · 늘 붙어 있는 스킬의 줄(셀 때만 더해요) */
  bond?: BondKit;
  /** 페어(W8-③-가 — 없거나 on이 아니면 시스템을 끈 것 · of = 캐릭터 → 맺은 페어들) */
  pair?: PairKit;
  /** 도감 · 핸드아웃(W10-①-가 — 없으면 둘 다 없는 것) */
  dex?: DexKit;
  /** 대련의 설정(W8-③-나 — 켰나는 판의 sys.spar) */
  spar?: SparSet;
  /** 협동 스킬을 쓰는 동안만 — 참여한 사람들의 스탯 합 · 가장 높은 값 · 참여한 사람 사이의 유대(이어진 것 가운데 가장 낮은 값 — D11-W8-3) */
  team?: { sum: (k: "stat" | "trait", id: string) => number; hi: (k: "stat" | "trait", id: string) => number; link: number };
  /** 상태이상(W8-①-나 — 없으면 이 세계를 모르는 것 · on이 아니면 시스템을 끈 것). get은 숨긴 것도 알아요(이미 걸린 사람은 끝까지) */
  ails?: AilKit;
  /** 변이 · 광기 · 수치 도달(W8-②-나 — 없으면 이 세계를 모르는 것) */
  mind?: MindKit;
  skills?: (char: string) => readonly SkillDef[];
  skillFx?: ReadonlyMap<string, readonly FxRow[]>;
  /** 뽑기 표(W7-⑤ — 실은 것만) · 분류의 아이템(숨긴 것 빼고 · 실은 분류만) · 숨긴 아이템인가 · 희귀도(낮은 것부터) · 분류의 이름 */
  gacha?: (id: string) => GachaDef | undefined;
  /** 탐색 표(W9-②-나 — 실은 것만 · 블록 [얻기 · 탐색 표]가 가리키는 것) */
  explore?: (id: string) => ExploreDef | undefined;
  itemsOf?: (cat: string) => readonly ItemDef[];
  hides?: (item: string) => boolean;
  rars?: readonly RarDef[];
  catName?: (cat: string) => string;
  /** 전투(W8-①) — 적(실은 것만) · 전투와 회복의 설정 · 회복을 켰나 · 분류의 공격 스탯(없으면 빈 글) · 이 세계의 총(숨긴 것 빼고 — 하나라도 있으면 총기 칸이 나타나요) */
  enemy?: (id: string) => EnemyDef | undefined;
  fight?: FightKit;
  /** 추적자(W8-②-가) — 이 세계의 것(숨긴 것 빼고 · 목록 차례대로). 전투를 끈 세계는 빈 목록 */
  trackers?: readonly TrackerDef[];
  catA?: (cat: string) => string;
  guns?: readonly ItemDef[];
  /**
   * 전투의 라운드를 푸는 동안만(engine/battle.ts) — dmg = 이번 전투에서 받은 피해 합 · foes = 남은 적 수 · foe = 적이 대상인 효과 하나를 적에게(아군에게는 절대 안 가요 — Y164).
   * foe가 돌려주는 것: 바뀐 것의 글(없으면 아무 일도 없던 것) · 쓴 사람의 새 한 벌(반격을 적 하나에게 몰 때)
   */
  bat?: { dmg: (char: string) => number; foes: number; foe: (e: Effect, me: Sheet, now: ReadonlyMap<string, Sheet>) => { texts: string[]; s?: Sheet; /** 적이 캐릭터일 때(변이 전투 — W8-②-나) 바뀐 한 벌들 */ put?: [string, Sheet][] } };
};
/** 상태이상 하나의 쓰임 — now = 효과 나는 때마다 · stay = 걸려 있는 동안 */
export type AilUse = AilDef & { now: readonly Effect[]; stay: readonly Effect[] };
/** curer = 무엇이든 푸는 아이템인가(걸린 것이 없으면 "바뀔 것이 없음"으로 — 헛되이 안 없어지게) */
export type AilKit = { on: boolean; get: (id: string) => AilUse | undefined; curer?: (it: { id: string; cat: string }) => boolean };
/** 광기 증상 하나의 쓰임 — now = 나타날 때 한 번 · stay = 증상이 있는 동안 */
export type MadUse = MadDef & { now: readonly Effect[]; stay: readonly Effect[] };
/** 수치 도달 문구 하나 — now = 닿을 때 한 번 · stay = 닿은 뒤로 수치가 넘어 있는 동안 */
export type ReachUse = ReachDef & { now: readonly Effect[]; stay: readonly Effect[] };
/** 그 세계의 광기 표(on = 시스템을 켰나 · mads = 뽑는 것(숨긴 것 빼고) · get은 숨긴 것도 — 이미 나온 사람은 끝까지) · 뽑는 때 · 수치 도달 문구 · 상태마다 변이한 동안 효과 */
export type MindKit = { on: boolean; set: MadSet; mads: readonly MadUse[]; get: (id: string) => MadUse | undefined; reach: readonly ReachUse[]; mut: Readonly<Partial<Record<BarKey, readonly Effect[]>>> };
export type FightKit = { set: CombatSet; heal: HealSet; healOn: boolean; roll: RollRules; /** 가상 체력 대련 — 회복 횟수를 안 세요(진짜 상태가 안 바뀌어서 · 확정 2027-01-02) */ free?: true };
export type PairKit = { on: boolean; set: PairSet; of: Map<string, ReadonlySet<string>> };
/** 그 세계의 유대 — stages = 단계(기준이 낮은 것부터) · coops = 협동 스킬(기준이 낮은 것부터) */
export type BondKit = { on: boolean; set: BondSet; stages: readonly BondStage[]; coops: readonly CoopDef[] };
/** 게이지의 0이 되면 효과 — now = 한 번 바뀌는 것(0이 되는 순간 · 0인 동안 줄어들 차례마다) · stay = 이어지는 것(0인 동안) */
export type GaugeUse = GaugeDef & { now: readonly Effect[]; stay: readonly Effect[] };
/**
 * 그 세계의 생존 게이지 · 펫 — gauges = 게이지(시스템을 끄면 빈 목록) · pet = 실은 펫 종류 · flow = 세계의 흐르는 시계(쉬는 중이면 멈춰 있어요) · dayN = 일차가 넘어간 수 ·
 * from = 이 앞은 안 세요 · mates = 주인 → 버프 줄 사람이 지금 같은 방에 있나 · far = 실은 캐릭터에게 버프를 주는, 안 실은 주인의 펫 · petFx = 캐릭터마다 지금 받는 펫 버프(셀 때만 더해요)
 */
export type LiveKit = {
  gauges: readonly GaugeUse[]; petOn: boolean; pet: (id: string) => PetDef | undefined; flow: number; dayN: number; from: number;
  mates: Map<string, boolean>; far: readonly { owner: string; pet: PetRow }[]; petFx: Map<string, FxRow[]>; /** 0이 되면 효과가 또 다른 게이지를 0으로 만들어도 거기서 멈춰요 */ deep?: true;
};
/**
 * 그 세계의 거점 — on = 거점 시스템을 켰나 · facs = 시설 목록(숨긴 것까지 — 겉에 낼 때 걸러요) · lv = "시설@베이스캠프" → 레벨 · camps = 종류가 베이스캠프인 장소 번호 ·
 * farmFacs = 그 시설에서만 키우는 것이 있는 시설 → 키우는 종류(작물 · 가축)
 */
export type BaseKit = { on: boolean; facs: readonly FacilityDef[]; lv: ReadonlyMap<string, number>; camps: ReadonlySet<string>; farmFacs: ReadonlyMap<string, ReadonlySet<FarmKind>>; /** 그 시설이 있어야 되는 레시피가 있는 시설 */ craftFacs: ReadonlySet<string> };
/** 엔진이 보는 세계 설정(CharRules의 일부) */
export type EngineRules = {
  /** 스킬을 쓸 때 세계의 대사(전투의 스킬 카드도 — W8-①-나) */
  skillSay?: string;
  /** 스킬 공개(28 문서 8-9) — 켜져 있을 때만 늘 붙어 있는 스킬의 이름을 걸린 효과에 적어요 */
  skillOpen?: boolean;
  stats: readonly { id: string; n: string }[];
  traits: readonly { id: string; n: string; e: EffectKey | ""; u: "n" | "p"; v: number }[];
  bars: Record<BarKey, { on: boolean; n: string; start: number; regen?: number; /** 끝에 닿으면(없으면 체력은 사망 · 나머지는 아무 일 없음) · 변이 이름 · 유예 시간 — W8-②-나 */ end?: BarEnd; mut?: string; grace?: number }>;
  /** 부활(W8-①-나) — 켰나 · 부활하면 체력 */
  revive?: "off" | "gm" | "self";
  reviveV?: number;
  bag: number;
  eq: readonly { id: string; n: string; c: number }[];
  items: readonly { item: string; n: number }[];
  money: number;
  /** 행동 횟수 — 종류마다 하루 몇 번(0 = 무제한 · 없으면 모두 무제한 — W5-③-가) */
  acts?: Readonly<Record<string, number>>;
};

/** 한 번에 바뀐 것(대화방 줄 · 안내에) */
export type Change =
  | { t: "bar"; who: string; k: BarKey; by: number; to: number }
  /** 행동 횟수 채우기(W5-③-가) — to = 채운 뒤 남은 수 · max = 가득 */
  | { t: "act"; who: string; k: string; to: number; max: number }
  | { t: "score"; who: string; k: "stat" | "trait"; id: string; by: number; to: number }
  | { t: "fx"; who: string; k: EffectKey; row: FxRow }
  /** 레시피를 배움(W7-①) — n = 이름 */
  | { t: "recipe"; who: string; id: string; n: string }
  /** 정보 얻음 · 핸드아웃 받음(W10-①-가) — n = 제목 · sec = 비밀(방 전체 줄에는 안 실어요) */
  | { t: "dex"; who: string; k: "info" | "handout"; n: string; sec: boolean }
  /** 생존 게이지 ±(W7-④) — n = 이름 */
  | { t: "gauge"; who: string; id: string; n: string; by: number; to: number }
  /** 펫 얻기(W7-④) — kept = 이미 펫이 있어서 〈받을 것〉에 맡아 둠 */
  | { t: "pet"; who: string; id: string; n: string; kept: boolean }
  /** 유대(W7-⑤) — who · mate 두 사람 · stage = 단계가 바뀌었으면 새 단계(첫 기준 밑으로 내려갔으면 빈 이름) · open = 이번에 열린 협동 스킬의 이름 */
  | { t: "bond"; who: string; mate: string; by: number; to: number; stage: { n: string; up: boolean } | null; open: string[]; /** 회복해 줘서 오른 것 — 줄은 단계가 바뀔 때만 */ quiet?: true }
  /** 상태이상(W8-①-나) — how: add 걸림 · up 세짐 · time 늘어남 · resist 저항 · cure 풀림 · lv = 겹 */
  | { t: "ail"; who: string; id: string; n: string; how: "add" | "up" | "time" | "resist" | "cure"; lv: number }
  /** 부활(W8-①-나) */
  | { t: "revive"; who: string; to: number }
  /** 변이 풀림 · 유예 늘어남(W8-②-나) — n = 변이 이름 · left = 남은 유예(밀리초) */
  | { t: "mut"; who: string; how: "cure" | "delay"; n: string; left: number }
  /** 적에게 한 일(W8-①-나 — 전투의 라운드 안에서만) */
  | { t: "foe"; who: string; text: string }
  /** 호감도(W6-①) — 그 캐릭터의 주인 · GM 쪽에게만 가는 줄로(Y86). stage = 단계가 바뀌었으면 { 전 이름 · 새 이름 · 올랐나 } */
  | { t: "favor"; who: string; mpc: string; by: number; to: number; stage: { from: string; to: string; up: boolean } | null };
/** 못 하는 까닭 */
export type BagWhy =
  | "item_gone" /** 그사이 없어진 물건 */
  | "item_kind" /** 그렇게 쓰는 물건이 아님(재료 · 중요) */
  | "item_key" /** 중요 아이템은 못 버림 */
  | "item_bat" /** 전투 중에만 */
  | "item_out" /** 전투 밖에서만 */
  | "no_change" /** 바뀔 것이 없음 */
  | "pet_have" /** 이미 함께하는 펫이 있음(알 · 〈받을 것〉의 펫 — Y11) */
  | "effect_later" /** 아직 이 엔진이 못 하는 효과 */
  | "need_target" /** 누구에게 쓸지 안 정함 */
  | "bag_full" /** 가방이 가득 */
  | "no_slot" /** 맞는 장비칸이 없음 */
  | "item_held" /** 교환을 기다리는 물건(그 개수만큼 잠김 — W3-②) */
  | "item_quest" /** 진행 중인 퀘스트에 건네야 하는 물건(그 개수만큼 잠김 — W6-② · Y96) */
  | "item_nogive" /** 주고받을 수 없는 물건(아이템의 "주고받기" 칸 — D11 8-7) */
  | "to_full" /** 받는 쪽 가방에 다 안 들어가요 */
  | "no_room"; /** 내 가방에 자리가 없어요(받을 것 · 교환에서 되돌려 받는 것) */
