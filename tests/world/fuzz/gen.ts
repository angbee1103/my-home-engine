import { BLOCKS_LATER, BLOCKS_ON, type BlockKind } from "@/lib/world/engine/blocks";

/**
 * 블록 무작위 조합 시험의 **만드는 쪽**(28 문서 8-3 · D11-review-4 2장) — 씨앗 하나 = 블록 흐름 하나.
 *
 * - 같은 씨앗이면 늘 같은 흐름이에요(주사위를 `Math.random`으로 굴리지 않아요). 떨어진 씨앗을 그대로 다시 돌려 볼 수 있어요.
 * - 만드는 블록은 엔진이 지금 돌리는 것(`BLOCKS_ON` — W5-①부터 [이동]도) 전부 + 아직 안 도는 것(`BLOCKS_LATER` — 그냥 지나가는 자리로 섞여요).
 *   새 블록이 `BLOCKS_ON`에 들어오면 `MAKERS`에 한 줄을 더해야 해요(시험 `world-fuzz`가 빠진 것을 잡아요 — 28 문서 8-3 "넓혀 가기").
 * - 장면에 없는 이어 붙이기를 일부러 만들어요: 갈래 안 갈래 · 기다리는 블록 뒤 블록 · 갈래 안 [끝] · 한 번만 실행 · 제한시간의 "끝나면" 갈래 안의 기다리는 블록.
 * - 나오는 것은 **저장되는 모양 그대로의 날것**이에요(읽는 문 `readEntry`를 지나 엔진에 들어가요 — 읽는 문도 같이 시험돼요).
 */

/* ── 씨앗으로 굴리는 주사위 ── */

export type Rng = {
  /** lo ~ hi(둘 다 포함) */
  int: (lo: number, hi: number) => number;
  pick: <T>(list: readonly T[]) => T;
  chance: (p: number) => boolean;
};
export function rngOf(seed: number): Rng {
  let a = (seed >>> 0) + 0x9e3779b9;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1));
  return { int, pick: (list) => list[int(0, list.length - 1)]!, chance: (p) => next() < p };
}
/** 엔진에 넘기는 주사위(n개의 m면 합) — 씨앗에서 */
export const diceOf = (r: Rng) => (n: number, m: number): number => Array.from({ length: n }, () => r.int(1, Math.max(1, m))).reduce((x, y) => x + y, 0);

/* ── 재료(그 세계에 있는 것의 번호) ── */

/** 흐름이 가리킬 수 있는 것 — 메모리 판과 진짜 DB가 같은 번호를 써요 */
export type Palette = {
  /** 플래그: 세계 전체 · 이 대화방 · 그 캐릭터만 · never = 정의는 있지만 아무 블록도 안 켜는 것(늘 숨는 선택지에) · ghost = 목록에 없는 번호 */
  flags: { world: string; room: string; char: string; never: string; ghost: string };
  /** 있는 아이템 · 없는 아이템 */
  item: string;
  itemGhost: string;
  /** 있는 엔딩 · 없는 엔딩 */
  ending: string;
  endingGhost: string;
  /** 첫 주스탯 */
  stat: string;
  /** 유튜브 영상 번호(모양만 맞는 지어낸 글자) */
  yt: string;
  /**
   * 장소(W5-①) — here = 판의 방이 있는 장소 · other = 다른 장소 · hidden = 핀 없는 장소 · ghost = 목록에 없는 번호.
   * 없으면(진짜 DB와 견주는 시험) [이동]은 늘 없는 장소를 가리켜요(그 블록은 GM에게 한 줄 남기고 지나가요 — 방을 가르는 것은 메모리 시험이 봐요)
   */
  places?: { here: string; other: string; hidden: string; ghost: string; /** 지역 줄 · 그 처음 장소(W5-② — 지역을 고르면 처음 장소로) */ area?: string; inner?: string };
  /** MPC(W6-①) — on = 호감도 · 상점 · 선물을 켠 MPC · off = 호감도를 끈 MPC · ghost = 목록에 없는 번호. 없으면 [상점 열기] · [선물 받기]는 늘 없는 MPC */
  mpc?: { on: string; off: string; ghost: string };
  /** 퀘스트(W6-②) — on = 건네기 하나짜리(여러 번) · hard = 판정과 장소 · 받는 조건이 있는 것 · ghost = 목록에 없는 번호 / board = 있는 게시판. 없으면 [퀘스트] · [게시판 열기]는 늘 없는 것 */
  quest?: { on: string; hard: string; ghost: string; board: string };
  /** 레시피(W7-①) — on = 배워야 아는 것 · start = 처음부터 아는 것(배우면 바뀐 것 없음) · ghost = 목록에 없는 번호. 없으면 [얻기 · 레시피]는 늘 없는 레시피 */
  recipe?: { on: string; start: string; ghost: string };
  /** 핸드아웃(W10-①-가) — all = 비밀 아님 · self = 비밀(본인 공개) · flag = 플래그가 켜지면 공개 · ghost = 목록에 없는 번호. 없으면 안 나와요 */
  hand?: { all: string; self: string; flag: string; ghost: string };
  /** 생존 게이지 · 펫(W7-④) — turn = 턴마다 줄고 0이면 체력이 깎이는 게이지 · day = 일차마다 · pet = 그냥 얻는 펫(턴마다 배고픔 · 버프) · summon = 소환 판정으로 얻는 펫 · ghost = 목록에 없는 번호 */
  live?: { turn: string; day: string; pet: string; summon: string; ghost: string };
  /** 유대 · 뽑기(W7-⑤) — free = 보상으로 바로 나오는 표(천장 있음) · coin = 화폐가 드는 표(열린 카드) · hidden = 숨긴 표 · ghost = 목록에 없는 번호 / rare = 표에 든 귀한 아이템. 없으면 [뽑기]는 늘 없는 표 · 효과와 조건 "유대"도 안 만들어요 */
  bond?: { free: string; coin: string; hidden: string; ghost: string; rare: string };
  /** 탐색 표(W9-②-나) — on = 물건 · 분류 · 귀한 것 · tz = 시간대마다 다른 표 · hidden = 숨긴 표 · empty = 나올 것이 없는 표 · ghost = 목록에 없는 번호. 없으면 [얻기 · 탐색 표]는 늘 없는 표 */
  explore?: { on: string; tz: string; hidden: string; empty: string; ghost: string };
  /** 전투(W8-①) — weak = 한 방에 쓰러지는 적 · hard = 잘 안 쓰러지고 세게 때리는 적(맞으면 · 마주치면 · 특수 행동) · ghost = 목록에 없는 번호 / gun = 총 · ammo = 맞는 탄환 · other = 안 맞는 탄환. 없으면 [전투]는 늘 없는 적 */
  fight?: { weak: string; hard: string; ghost: string; gun: string; ammo: string; other: string };
  /** 추적자(W8-②-가) — run = 도주만(핀 없는 위험 지역에 들어올 때 · 쫓아옴) · fight = 싸울 수도(턴마다 · 싸울 적 = weak) · drag = 블록으로만 부르는 것(끌려감) */
  hunt?: { run: string; fight: string; drag: string };
  /** 상태이상 · 부활(W8-①-나) — bleed = 턴마다 깎이고 겹치는 것 · bone = 풀 때까지 스탯이 내려가는 것 · daze = 행동 못 함 · ghost = 목록에 없는 번호 / shot = 부활약 · bomb = 적 전체에게 던지는 것. 없으면 상태이상을 안 걸어요 */
  body?: { bleed: string; bone: string; daze: string; ghost: string; shot: string; bomb: string };
  /** 광기 · 도달 문구 · 변이 약(W8-②-나) — echo = 실제 1시간 · wake = 풀 때까지 스탯이 내려감 · fear = 2턴 · 나올 때 체력이 깎임 / pol50 · men50 · hp30 = 도달 문구 / cure · delay = 변이를 푸는 · 늦추는 약. 없으면 오염도 · 정신력을 안 건드려요 */
  mind?: { echo: string; wake: string; fear: string; pol50: string; men50: string; hp30: string; cure: string; delay: string };
  /** 시설(W7-②) — on = 판의 방(베이스캠프)에 2레벨 · far = 다른 베이스캠프에만 지은 것 · off = 안 지은 것 · hidden = 지었지만 숨긴 것 · ghost = 목록에 없는 번호. 없으면 조건 "시설 레벨"과 시설 진입을 안 만들어요 */
  fac?: { on: string; far: string; off: string; hidden: string; ghost: string };
};
export const PALETTE_MEM: Palette = {
  flags: { world: "fw", room: "fr", char: "fc", never: "fz", ghost: "f-none" }, item: "it1", itemGhost: "it-none", ending: "en1", endingGhost: "en-none", stat: "s1", yt: "fuzzFUZZ_01",
  places: { here: "pl-here", other: "pl-other", hidden: "pl-hidden", ghost: "pl-none", area: "pl-area", inner: "pl-in" },
  mpc: { on: "mp-on", off: "mp-off", ghost: "mp-none" },
  quest: { on: "qs-on", hard: "qs-hard", ghost: "qs-none", board: "bd1" },
  recipe: { on: "rc-on", start: "rc-start", ghost: "rc-none" },
  hand: { all: "ho-all", self: "ho-self", flag: "ho-flag", ghost: "ho-none" },
  live: { turn: "gg-turn", day: "gg-day", pet: "pt-dog", summon: "pt-crow", ghost: "gp-none" },
  bond: { free: "gc-free", coin: "gc-coin", hidden: "gc-hid", ghost: "gc-none", rare: "it-rare" },
  explore: { on: "ex-on", tz: "ex-tz", hidden: "ex-hid", empty: "ex-empty", ghost: "ex-none" },
  hunt: { run: "tk-run", fight: "tk-fight", drag: "tk-drag" },
  fight: { weak: "en-weak", hard: "en-hard", ghost: "en-none", gun: "it-gun", ammo: "it-ammo", other: "it-ammo2" },
  body: { bleed: "ai-bleed", bone: "ai-bone", daze: "ai-daze", ghost: "ai-none", shot: "it-shot", bomb: "it-bomb" },
  mind: { echo: "md-echo", wake: "md-wake", fear: "md-fear", pol50: "th-pol", men50: "th-men", hp30: "th-hp", cure: "it-cure", delay: "it-delay" },
  fac: { on: "fc-on", far: "fc-far", off: "fc-off", hidden: "fc-hid", ghost: "fc-none" },
};

/** 겉(참여자가 받는 줄 · 카드)에 절대 실리면 안 되는 표식 낱말 */
export const CANARY = { ans: "CANARY-ANS", hide: "CANARY-HIDE", memo: "CANARY-MEMO", flag: "CANARY-FLAG" } as const;

type Raw = Record<string, unknown>;
export type RawBlock = { id: string; t: BlockKind; v: Raw; br?: { k: string; ch: RawBlock[] }[] };
export type Flow = {
  seed: number;
  /** 진입의 칸 묶음(w_entries.data) */
  data: Raw & { blocks: RawBlock[] };
  /** 블록 수 */
  n: number;
};

type Ctx = { r: Rng; p: Palette; left: number; seq: number; noDay: boolean; minSecs: number; time?: boolean };
/** 초 · 분 칸 — 끝나는 때가 minSecs보다 가깝지 않게 */
const span = (c: Ctx, lo: number, hi: number): { n: number; u: "s" | "m" } => {
  const u = c.r.pick(["s", "m"] as const);
  const n = c.r.int(lo, hi);
  return { n: u === "s" ? Math.max(n, c.minSecs) : n, u };
};
const WHO5 = ["presser", "room", "picked", "branch", "cond"] as const;
const SEES = ["all", "presser", "roller", "branch", "cond"] as const;

const aim = (c: Ctx): Raw => {
  const tw = c.r.pick(["flag", "item", "trait"] as const);
  return { tw, twn: tw === "flag" ? c.p.flags.char : tw === "item" ? c.p.item : c.p.stat };
};
const anyFlag = (c: Ctx) => c.r.pick([c.p.flags.world, c.p.flags.room, c.p.flags.char, c.p.flags.world, c.p.flags.char, c.p.flags.ghost]);
const flagCond = (c: Ctx, f = anyFlag(c)): Raw => ({ what: "flag", name: f, st: c.r.pick(["on", "off"]), cmp: "eq", val: 0 });
const anyMpc = (c: Ctx): string => (c.p.mpc ? c.r.pick([c.p.mpc.on, c.p.mpc.on, c.p.mpc.off, c.p.mpc.ghost]) : "mp1");
const anyRecipe = (c: Ctx): string => (c.p.recipe ? c.r.pick([c.p.recipe.on, c.p.recipe.on, c.p.recipe.start, c.p.recipe.ghost]) : "rc1");
const anyPet = (c: Ctx): string => { const l = c.p.live!; return [l.pet, l.summon, l.pet, l.ghost, l.summon][c.seq % 5]!; };
/** 탐색 표 — 차례로 골라서 옛 씨앗의 다른 자리는 그대로 */
const anyExplore = (c: Ctx): string => { const e = c.p.explore!; return [e.on, e.tz, e.on, e.hidden, e.tz, e.empty, e.on, e.ghost][c.seq % 8]!; };
const anyQuest = (c: Ctx): string => (c.p.quest ? c.r.pick([c.p.quest.on, c.p.quest.on, c.p.quest.hard, c.p.quest.ghost]) : "q1");
const anyFac = (c: Ctx): string => { const f = c.p.fac!; return c.r.pick([f.on, f.on, f.far, f.off, f.hidden, f.ghost]); };
function cond(c: Ctx): Raw {
  // 조건 "시설 레벨"(W7-② — 시설이 있는 재료만 · 차례로 골라서 옛 씨앗의 다른 자리는 그대로)
  if (c.p.fac && c.seq % 13 === 7) return { what: "fac", name: anyFac(c), st: "", cmp: c.r.pick(["ge", "ge", "eq", "le"]), val: c.r.int(0, 3), at: c.p.places ? c.r.pick(["here", "here", c.p.places.here, c.p.places.other]) : "here" };
  // 조건 "유대"(W7-⑤ — 같은 방 누구와든)
  if (c.p.bond && c.seq % 19 === 6) return { what: "bond", name: "room", st: "", cmp: c.r.pick(["ge", "ge", "le"]), val: c.r.int(0, 40) };
  // 조건 "펫"(W7-④)
  if (c.p.live && c.seq % 17 === 3) return { what: "pet", name: "", st: c.seq % 2 ? "has" : "none", cmp: "eq", val: 0 };
  // 조건 "퀘스트 상태"(W6-② — 퀘스트가 있는 재료만)
  if (c.p.quest && c.seq % 11 === 5) return { what: "quest", name: anyQuest(c), st: c.r.pick(["none", "got", "done"]), cmp: "eq", val: 0 };
  // 조건 "호감도"(W6-① — MPC가 있는 재료만 · 옛 씨앗의 흐름은 그대로 두려고 따로 굴려요)
  if (c.p.mpc && c.seq % 7 === 3) return { what: "bond", name: anyMpc(c), st: "", cmp: c.r.pick(["ge", "le"]), val: c.r.int(0, 30) };
  switch (c.r.int(0, 7)) {
    case 0: return { what: "coin", name: "", st: "", cmp: c.r.pick(["ge", "le"]), val: c.r.int(0, 40) };
    case 1: return { what: "item", name: c.p.item, st: "", cmp: "ge", val: c.r.int(1, 3) };
    case 2: return { what: "day", name: "", st: "", cmp: c.r.pick(["ge", "eq"]), val: c.r.int(1, 3) };
    case 3: return { what: "room", name: "", st: "", cmp: c.r.pick(["ge", "le"]), val: c.r.int(1, 3) };
    case 4: return { what: "end", name: c.p.ending, st: "", cmp: "eq", val: 0 };
    case 5: return { what: "bar", name: "hp", st: "", cmp: c.r.pick(["ge", "le"]), val: c.r.int(20, 100) };
    default: return flagCond(c);
  }
}
const fx = (c: Ctx): Raw => {
  const base = { pick: "", tg: "me", min: null, max: null, unit: "n", dur: "now", cond: "none" };
  const pickOne = c.r.int(0, 4);
  // 하루 최대 ±(time 흐름만) — 아래의 차례로는 한 번도 안 나와서 먼저 골라요. 빼기는 0까지 깎이게(확인 고침 2027-01-02)
  if (c.time && c.seq % 9 === 5) return { ...base, k: "act_max", pick: "explore", parts: [c.seq % 2 ? { sign: 1, kind: "num", v: 1 } : { sign: -1, kind: "num", v: c.seq % 4 ? 9 : 1 }], dur: "day" };
  // 생존 게이지 ± · 펫 얻기(W7-④ — 차례로 골라서 옛 씨앗의 다른 자리는 그대로)
  if (c.p.live && c.seq % 6 === 1) return { ...base, k: "gauge", pick: [c.p.live.turn, c.p.live.day, "all", c.p.live.ghost, c.p.live.turn][c.seq % 5], parts: [{ sign: c.seq % 4 ? -1 : 1, kind: "num", v: [10, 45, 100][c.seq % 3] }] };
  // 유대 · 뽑기 좋은 결과(W7-⑤)
  if (c.p.bond && c.seq % 6 === 4) return { ...base, k: "bond", tg: c.r.pick(["me", "room", "pick"]), parts: [{ sign: c.seq % 4 ? 1 : -1, kind: "num", v: [5, 30, 100][c.seq % 3] }], unit: c.seq % 5 === 0 ? "p" : "n" };
  if (c.p.bond && c.seq % 29 === 9) return { ...base, k: "gacha_luck", parts: [{ sign: 1, kind: "num", v: 100 }], unit: "p", dur: "next" };
  if (c.p.live && c.seq % 11 === 4) return { ...base, k: "pet_get", pick: anyPet(c), parts: [] };
  // 상태이상 걸기 · 풀기 · 저항(W8-①-나 — 차례로 골라서 옛 씨앗의 다른 자리는 그대로)
  if (c.p.body && c.seq % 10 === 2) return { ...base, k: "ail_add", pick: [c.p.body.bleed, c.p.body.bone, c.p.body.bleed, c.p.body.daze, c.p.body.ghost][(c.seq / 10 | 0) % 5], tg: c.seq % 4 ? "me" : "room", parts: [] };
  if (c.p.body && c.seq % 23 === 7) return { ...base, k: "ail_cure", pick: c.seq % 2 ? c.p.body.bleed : c.p.body.bone, parts: [] };
  // 오염도 · 정신력(W8-②-나) — 끝(변이 · 사망)과 광기 · 도달 문구의 수치를 지나게 크게 · 가끔 되돌리고 · 변이를 풀거나 늦춰요
  if (c.p.mind && c.seq % 7 === 3) return { ...base, k: "pol", tg: c.seq % 3 ? "me" : "room", parts: [{ sign: c.seq % 5 ? 1 : -1, kind: "num", v: [60, 100, 35][c.seq % 3] }] };
  if (c.p.mind && c.seq % 7 === 5) return { ...base, k: "men", tg: c.seq % 3 ? "me" : "room", parts: [{ sign: c.seq % 6 ? -1 : 1, kind: "num", v: [45, 80, 100][c.seq % 3] }] };
  if (c.p.mind && c.seq % 17 === 11) return c.seq % 2 ? { ...base, k: "mut_cure", parts: [] } : { ...base, k: "mut_delay", parts: [{ sign: 1, kind: "num", v: 3 }] };
  // 효과 규칙(W7-⑥) — 1턴 판정 보너스 · "다음 2번" 스탯 판정 · "다음 스토리까지"
  if (c.seq % 13 === 2) return { ...base, k: "roll_search", parts: [{ sign: 1, kind: "num", v: 3 }], dur: "turn", durN: 1 + (c.seq % 2) };
  if (c.seq % 13 === 6) return { ...base, k: "roll_stat", pick: c.p.stat, parts: [{ sign: 1, kind: "num", v: 2 }], dur: "next", durN: 2 };
  if (c.seq % 13 === 8 || c.seq % 13 === 3) return { ...base, k: "stat", pick: c.p.stat, parts: [{ sign: 1, kind: "num", v: 1 }], dur: "story" };
  switch (pickOne) {
    case 0: return { ...base, k: "hp", parts: [{ sign: -1, kind: "num", v: c.r.int(1, 30) }] };
    case 1: return { ...base, k: "hp", parts: [{ sign: 1, kind: "dice", v: 1, m: 6 }] };
    // 레시피 배우기(W7-①) — 넷에 하나
    case 2: return c.p.recipe && c.seq % 4 === 0 ? { ...base, k: "learn_recipe", pick: anyRecipe(c), parts: [] } : { ...base, k: "stat", pick: c.p.stat, parts: [{ sign: 1, kind: "num", v: 2 }], dur: "turn", durN: c.r.int(1, 3) };
    // 행동 횟수 효과(W5-③-가 — time 흐름만 · 주사위를 더 굴리지 않게 차례로 골라요)
    case 3: return c.time && c.seq % 5 === 0 ? { ...base, k: "act_refill", pick: "explore", parts: [] } : { ...base, k: "dice_adv", parts: [], dur: "next" };
    // 호감도(W6-① — MPC가 있는 재료만) · 이 세계에 안 맞는 효과(꺼진 상태 막대) — 그 줄만 건너뛰어야 해요
    default: return c.p.mpc && c.seq % 2 === 0 ? { ...base, k: "favor", pick: anyMpc(c), parts: [{ sign: c.r.pick([1, 1, -1]), kind: "num", v: c.r.pick([5, 20, 400, 999]) }] } : { ...base, k: "men", parts: [{ sign: -1, kind: "num", v: 5 }] };
  }
};
const amt = (c: Ctx) => c.r.pick(["1", "2", "1d3", "2d6+1", "50", "0", "999"]);
const once = (c: Ctx): Raw => (c.r.chance(0.15) ? { once: c.r.pick(["char", "room", "world"]) } : {});

/** 갈래 하나의 아래 블록들 */
function kids(c: Ctx, depth: number, max = 3): RawBlock[] {
  if (depth >= 5 || c.left <= 0) return [];
  const n = c.r.pick([0, 1, 1, 2, 2, max]);
  const out: RawBlock[] = [];
  for (let i = 0; i < n && c.left > 0; i++) out.push(block(c, depth, i === n - 1));
  return out;
}
const br = (c: Ctx, depth: number, keys: readonly string[], p = 0.7) => keys.filter(() => c.r.chance(p)).map((k) => ({ k, ch: kids(c, depth + 1) }));

/** 블록 종류마다 만드는 법 — 열쇠는 저장되는 모양(★ lib/world/engine/blocks.ts) */
export const MAKERS: Record<BlockKind, (c: Ctx, id: string, depth: number) => Omit<RawBlock, "id" | "t">> = {
  text: (c) => ({ v: { body: [{ t: `글 ${c.seq}` }, ...(c.r.chance(0.3) ? [{ t: " 굵게", b: true, c: "point" }] : [])], who: c.r.pick(["acct", "name", "mpc"]), wname: "낯선 이", to: c.r.pick(SEES), ...aim(c), dest: !c.noDay && c.r.chance(0.08) ? "all" : "room" } }),
  rand: (c) => ({ v: { who: "name", wname: "고양이", to: c.r.pick(SEES), ...aim(c), list: Array.from({ length: c.r.int(1, 3) }, (_, i) => ({ t: `대사 ${c.seq}-${i}`, w: c.r.int(1, 5) })) } }),
  choice: (c, id, d) => {
    const n = c.r.int(2, 4);
    const hideMode = c.r.pick(["hide", "lock"]);
    const opts = Array.from({ length: n }, (_, i): Raw => {
      if (c.r.chance(0.15)) return hideMode === "hide" ? { t: `${CANARY.hide}-${id}-${i}`, c: { what: "flag", name: c.p.flags.never, st: "on", cmp: "eq", val: 0 } } : { t: `잠긴 ${i}`, c: { what: "flag", name: c.p.flags.never, st: "on", cmp: "eq", val: 0 } };
      return c.r.chance(0.2) ? { t: `고르기 ${i}`, c: flagCond(c, c.r.pick([c.p.flags.world, c.p.flags.room, c.p.flags.char])) } : { t: `고르기 ${i}` };
    });
    const lim = span(c, 5, 60);
    return {
      v: { q: `물음 ${c.seq}`, opts, who: c.r.pick(["presser", "major"]), hideMode, lockMsg: "아직 못 골라요", lim: c.r.chance(0.4) ? lim.n : 0, limU: lim.u, tdef: c.r.int(0, n - 1) },
      br: br(c, d, opts.map((_, i) => String(i))),
    };
  },
  roll: (c, _id, d) => ({
    v: {
      kind: c.r.pick(["search", "search", "search", "explore", "heal", "battle"]), stat: c.r.pick([c.p.stat, c.p.stat, ""]), dc: c.r.pick([0, 5, 8, 12, 999]), dice: c.r.pick([null, "2d6", "1d20"]),
      who: c.r.pick(["presser", "presser", "picked", "each", "coop"]), coop: c.r.int(2, 3), rule: c.r.pick(["any", "half", "all"]), hide: c.r.chance(0.25), hmsg: "어딘가 이상한 기분이 들어요.", crit: c.r.chance(0.3),
    },
    br: br(c, d, ["ok", "fail", "great", "fumble"], 0.6),
  }),
  prob: (c, _id, d) => {
    const rows = Array.from({ length: c.r.int(1, 3) }, () => ({ p: c.r.pick([0, 10, 30, 50, 100]) }));
    return { v: { rows }, br: br(c, d, [...rows.map((_, i) => String(i)), "rest"]) };
  },
  cond: (c, _id, d) => ({ v: cond(c), br: br(c, d, ["yes", "no"], 0.8) }),
  end: () => ({ v: {} }),
  effect: (c) => ({ v: { list: Array.from({ length: c.r.int(1, 2) }, () => fx(c)), who: c.r.pick(WHO5), ...aim(c) } }),
  gain: (c) => {
    const kind = c.r.pick(["item", "item", "coin", "coin", "explore", "info", "pet", "pet", "pet", "recipe", "recipe"]);
    const name = kind === "recipe" ? anyRecipe(c) : c.r.chance(0.85) ? c.p.item : c.p.itemGhost;
    if (c.time && c.seq % 3 === 1) return { v: { kind: "act", name: c.seq % 5 ? "explore" : "craft", cnt: amt(c), to: c.r.pick(WHO5), ...aim(c) } };
    // 핸드아웃(W10-①-가) — 차례로 골라서 옛 씨앗의 다른 자리는 그대로
    if (c.p.hand && kind === "item" && c.seq % 3 === 2) { const h = c.p.hand; return { v: { kind: "handout", name: [h.self, h.all, h.flag, h.self, h.ghost][c.seq % 5]!, to: c.r.pick(WHO5), ...aim(c) } }; }
    return { v: { kind, name: kind === "pet" && c.p.live ? anyPet(c) : kind === "explore" && c.p.explore ? anyExplore(c) : name, ...(kind === "explore" ? { rare: c.seq % 3 === 0 } : {}), title: "소문", body: "들은 것", cnt: amt(c), to: c.r.pick(WHO5), ...aim(c) } };
  },
  // 행동 횟수(time 흐름만 — 차례로 골라서 옛 씨앗의 다른 자리는 그대로)
  lose: (c) => { const v = { kind: c.r.pick(["item", "coin"]) as string, name: c.r.chance(0.85) ? c.p.item : c.p.itemGhost, cnt: amt(c), who: c.r.pick(WHO5), ...aim(c) }; return { v: c.time && c.seq % 3 === 0 ? { ...v, kind: "act", name: c.seq % 5 ? "explore" : "craft" } : v }; },
  flag: (c) => ({ v: { name: anyFlag(c), on: c.r.chance(0.7), to: c.r.pick(["presser", "room", "branch", "cond"]), ...aim(c) } }),
  bgm: (c) => ({ v: { mode: c.r.pick(["set", "world", "off"]), yt: c.r.chance(0.8) ? c.p.yt : "", title: "무작위 브금", scope: c.r.pick(["room", "world"]), fade: c.r.pick(["now", "slow"]) } }),
  vote: (c, _id, d) => {
    const cand = c.r.pick(["list", "list", "chars"]);
    const n = c.r.int(2, 4);
    return {
      v: {
        q: `투표 ${c.seq}`, cand, opts: Array.from({ length: n }, (_, i) => `후보 ${i}`), tie: c.r.pick(["rand", "again", "gm"]), open: c.r.chance(0.5), abst: c.r.chance(0.5),
        closeBy: c.r.pick(["time", "all", "first"]), close: c.r.int(1, 30),
      },
      br: cand === "chars" ? br(c, d, ["picked"], 0.85) : br(c, d, Array.from({ length: n }, (_, i) => String(i))),
    };
  },
  puzzle: (c, id, d) => ({
    v: { q: `퍼즐 ${c.seq}`, ans: [`${CANARY.ans}-${id}`, ...(c.r.chance(0.3) ? [`${CANARY.ans}-${id}-b`] : [])], tries: c.r.pick([0, 1, 2, 3]), hint: c.r.chance(0.5) ? "힌트예요" : "", hintWhen: c.r.pick(["start", "after"]), hintN: c.r.int(1, 2) },
    br: br(c, d, ["ok", "fail"], 0.8),
  }),
  timer: (c, _id, d) => ({
    v: { label: c.r.chance(0.7) ? `시계 ${c.seq}` : "", ...((t) => ({ min: t.n, minU: t.u }))(span(c, 1, 90)), show: c.r.chance(0.5), lock: c.r.chance(0.5), ...(c.r.chance(0.4) ? { stop: "flag", stopFlag: c.r.pick([c.p.flags.world, c.p.flags.room, c.p.flags.char, c.p.flags.ghost]) } : { stop: "run" }) },
    br: br(c, d, ["after"], 0.75),
  }),
  // 시간대 번호(W5-③-가): 있는 것 · 없는 것(5)
  time: (c) => ({ v: c.noDay || c.r.chance(0.3) ? { mode: c.r.pick(["next", "set"]), tod: c.r.pick(["0", "1", "1", "5"]), sleep: c.r.chance(0.5), msg: c.r.chance(0.3) ? "{시간대}이 되었다." : "" } : { mode: "day", msg: c.r.chance(0.5) ? "{일차}의 아침" : "" } }),
  ending: (c) => ({ v: { name: c.r.chance(0.85) ? c.p.ending : c.p.endingGhost, body: "덧붙이는 글", to: c.r.pick(c.noDay ? ["room", "presser"] : ["room", "presser", "world"]) } }),
  pause: (c) => ({ v: { sec: c.r.int(1, 5), dots: c.r.chance(0.7) } }),
  // [전투](W8-①) — 약한 적 · 센 적 · 섞임 · 없는 적(그 줄만 빼고 · 다 없으면 지나가요) / 쉬운 도주 · 어려운 도주
  battle: (c, _id, d) => {
    const F = c.p.fight;
    const H = c.p.hunt;
    // 추적자(W8-②-가) — 도주만 · 끌려감 · 싸울 수도(다른 적과 섞으면 추적자만)
    const tk = H && c.seq % 4 === 3 ? [[{ n: H.run, c: "1" }], [{ n: H.drag, c: "1" }, ...(F ? [{ n: F.weak, c: "1" }] : [])], [{ n: H.fight, c: "2" }]][Math.floor(c.seq / 4) % 3]! : null;
    const foes = tk ?? (F ? [[{ n: F.weak, c: "1d3" }], [{ n: F.hard, c: "1" }], [{ n: F.weak, c: "2" }, { n: F.ghost, c: "1" }], [{ n: F.hard, c: "2" }, { n: F.weak, c: "1" }], [{ n: F.ghost, c: "1" }]][c.seq % 5]! : [{ n: "foe1", c: "1d3" }]);
    return { v: { foes, fstat: [c.p.stat, "", "_dice"][c.seq % 3]!, fdc: c.r.pick([5, 9, 99]), intro: c.seq % 2 ? "적이 나타났어요" : "" }, br: br(c, d, ["win", "lose", "flee"], 0.5) };
  },
  // [이동](W5-①) — 대상 넷 · 장소: 같은 장소 · 다른 장소 · 핀 없는 장소 · 없는 장소
  move: (c) => {
    const pl = c.p.places;
    const place = pl ? c.r.pick([pl.here, pl.other, pl.other, pl.hidden, pl.ghost, ...(pl.area ? [pl.area, pl.inner ?? pl.area] : [])]) : "pl-none";
    return { v: { place, who: c.r.pick(["room", "split", "presser", "presser", "branch"]) } };
  },
  // [퀘스트] · [게시판 열기] · [교육 열기](W6-②)
  quest: (c) => ({ v: { mode: c.r.pick(["give", "give", "done"]), quest: anyQuest(c), to: c.r.pick(WHO5), ...aim(c) } }),
  // [상점 열기] · [선물 받기](W6-①) — 켠 MPC · 끈 MPC · 없는 MPC
  shop: (c) => ({ v: { shop: anyMpc(c), tab: c.r.pick(["buy", "sell"]) } }),
  board: (c) => ({ v: { board: c.p.quest && c.r.chance(0.8) ? c.p.quest.board : "bd-none" } }),
  edu: (c) => ({ v: { mpc: anyMpc(c) } }),
  gift: (c) => ({ v: { mpc: anyMpc(c) } }),
  // [편지](W7-③) — 바로 · N시간 뒤 · 정한 시각에 / 물건: 있음 · 없음 · 목록에 없는 것 / 보낸 이: MPC · 없는 번호 / 내용이 빔(차례로 골라서 옛 씨앗의 다른 자리는 그대로)
  letter: (c) => {
    const at = c.seq % 4 === 2;
    return {
      v: {
        from: c.p.mpc ? (c.seq % 5 === 0 ? c.p.mpc.ghost : c.p.mpc.on) : "mp1", body: c.seq % 9 === 4 ? "" : `편지 ${c.seq}`, item: [c.p.item, "", c.p.item, c.p.itemGhost][c.seq % 7 === 3 ? 3 : c.seq % 3]!, icnt: c.seq % 2 ? "1d3" : "2",
        ...(at ? { by: "at", at: "09:00" } : { wait: c.seq % 4 === 1 ? 3 : 0 }), to: c.r.pick(WHO5), ...aim(c),
      },
    };
  },
  // [뽑기](W7-⑤) — 보상으로 바로 · 화폐(열린 카드) · 숨긴 표 · 없는 표 / 한 번 · 세 번 · 묶여 보이는 열두 번
  draw: (c) => ({ v: { table: c.p.bond ? [c.p.bond.free, c.p.bond.coin, c.p.bond.free, c.p.bond.hidden, c.p.bond.free, c.p.bond.ghost][c.seq % 6] : "g1", n: [1, 3, 12][c.seq % 3], to: c.r.pick(WHO5), ...aim(c) } }),
};

/** 종류를 고르는 무게 — 기다리는 블록 · 갈림길을 넉넉히(이어 붙이기에서만 나오는 버그를 찾으려고) */
const WEIGHT: Partial<Record<BlockKind, number>> = {
  text: 7, rand: 2, choice: 6, roll: 6, prob: 3, cond: 4, end: 2, effect: 4, gain: 4, lose: 3, flag: 5, bgm: 1, vote: 5, puzzle: 4, timer: 5, time: 2, ending: 2, pause: 1, move: 4, battle: 4, quest: 3, board: 1, edu: 1,
};
const POOL: BlockKind[] = [...BLOCKS_ON.flatMap((k) => Array.from({ length: WEIGHT[k] ?? 2 }, () => k)), ...BLOCKS_LATER];

function block(c: Ctx, depth: number, last: boolean): RawBlock {
  let t = c.r.pick(POOL);
  // [끝]은 갈래 안의 마지막이나 맨 끝에만(편집기가 그렇게 놓아요) — 그 밖의 자리에서 나오면 글로
  if (t === "end" && !(last && (depth > 0 || c.r.chance(0.3)))) t = "text";
  c.left--;
  const id = `b${++c.seq}`;
  const made = MAKERS[t](c, id, depth);
  return { id, t, ...made, v: { ...made.v, ...once(c), ...(c.r.chance(0.1) ? { memo: `${CANARY.memo}-${id}` } : {}) } };
}

export type FlowOpt = {
  palette?: Palette;
  /** 블록 수의 끝 */
  max?: number;
  /** 세계의 열린 방 모두에 닿는 블록(공지 · 일차 +1 · 세계 전체 엔딩)을 안 만들어요 */
  noDay?: boolean;
  /** 진입의 시간대 칸 · 행동 횟수 소모를 가끔 붙여요(W5-③-가 — 메모리 판만. 진짜 DB와 견주는 시험은 그 세계에 행동 횟수가 없어서 안 붙여요) */
  time?: boolean;
  /** 초 단위 제한시간 · 선택지 시간의 가장 짧은 값 — 진짜 DB와 견줄 때(진짜 시계가 도는 동안 저절로 끝나 버리지 않게) */
  minSecs?: number;
};
export function makeFlow(seed: number, o: FlowOpt = {}): Flow {
  const r = rngOf(seed);
  const c: Ctx = { r, p: o.palette ?? PALETTE_MEM, left: r.int(2, o.max ?? 28), seq: 0, noDay: o.noDay === true, minSecs: o.minSecs ?? 1, time: o.time === true };
  const blocks: RawBlock[] = [];
  while (c.left > 0) blocks.push(block(c, 0, c.left === 1));
  // 진입의 횟수 · 보이는 조건(가끔)
  const cnt = r.chance(0.2) ? { cnt: r.pick(["n", "daily"]), cntN: r.int(1, 2), cntBy: r.pick(["char", "room", "world"]), dayBase: "day" } : {};
  const conds = r.chance(0.12) ? { conds: [flagCond(c, c.p.flags.world)], hide: r.pick(["hide", "lock"]), lock: "잠긴 진입이에요" } : {};
  // 맨 뒤에서 굴려요(time을 끈 흐름은 옛 결과 그대로)
  const time = o.time ? { ...(r.chance(0.1) ? { tod: r.pick(["0", "0", "1", "5"]) } : {}), ...(r.chance(0.2) ? { act: "explore", actN: r.int(1, 2) } : {}) } : {};
  // 진입 종류 "시설"(W7-②) — kind는 줄의 칸이라 판을 만드는 쪽이 옮겨 적어요
  const fac = o.time && c.p.fac && r.chance(0.15) ? { kind: "facility", open: anyFac(c), ...("hide" in conds ? {} : { hide: r.pick(["hide", "lock"]), lock: "" }) } : {};
  return { seed, data: { ...cnt, ...conds, ...time, ...fac, blocks }, n: c.seq };
}

/* ── 줄이기(떨어진 흐름을 가장 짧게) ── */

/** 블록을 하나 뺀 흐름들(위에서부터 · 갈래 안도) — 갈래를 통째로 뺀 것도 */
export function smaller(blocks: readonly RawBlock[]): RawBlock[][] {
  const out: RawBlock[][] = [];
  blocks.forEach((b, i) => {
    out.push([...blocks.slice(0, i), ...blocks.slice(i + 1)]);
    (b.br ?? []).forEach((x, j) => {
      if (x.ch.length) out.push(blocks.map((y, k) => (k === i ? { ...b, br: b.br!.map((z, m) => (m === j ? { ...z, ch: [] } : z)) } : y)));
      for (const ch of smaller(x.ch)) out.push(blocks.map((y, k) => (k === i ? { ...b, br: b.br!.map((z, m) => (m === j ? { ...z, ch } : z)) } : y)));
    });
  });
  return out;
}
export const countBlocks = (blocks: readonly RawBlock[]): number => blocks.reduce((a, b) => a + 1 + (b.br ?? []).reduce((x, y) => x + countBlocks(y.ch), 0), 0);
