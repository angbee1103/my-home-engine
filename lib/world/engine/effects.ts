/**
 * 효과 종류 64(D6b 22장 C의 60 + D11 13-1의 셋 + D11-W7-4의 `gauge`) — 시안 World-Mgr의 `EFK` · `EFCLS` · `durIds` · `EFSYS`를 그대로 옮긴 표예요.
 * 아이템 · 스킬 · 특성 · 장소 · 시설 · 상태이상이 모두 이 표 하나를 써요. 열쇠 이름은 배포 뒤 바꾸지도 지우지도 않아요(화면 이름은 ../textEffect.ts).
 *
 * 이 폴더(engine)는 **DB도 시계도 주사위도 몰라요** — 값은 넘겨받고, 바뀐 값을 돌려줘요. 진짜 서버와 시험 플레이(W9-⑤)가 같은 함수를 불러요.
 */

/** 묶음 열둘(고르는 목록의 갈래) */
export const EFFECT_GROUPS = ["state", "stat", "roll", "atk", "def", "bat", "heal", "make", "live", "shop", "act", "unlock"] as const;
export type EffectGroup = (typeof EFFECT_GROUPS)[number];
/** 수치: n = 숫자(%도 됨) · N = 숫자만 · p = %만 · x = 수치 없음 */
export type EffectUnit = "n" | "N" | "p" | "x";
/** 갈래: one = 한 번 바뀌고 끝 · single = 다음 한 번만 · once = 이어지는 것(다음 한 번도 됨) · mod = 이어지는 것 · cap = 하루 횟수류 · state = 상태(행동 못 함) */
export type EffectClass = "one" | "single" | "once" | "mod" | "cap" | "state";
/** 고를 것: 주스탯 · 특성 · 상태이상 · 게이지 … */
export type EffectPick = "stat" | "trait" | "ail" | "gauge" | "mpc" | "act" | "block" | "recipe" | "flag" | "place" | "info" | "handout" | "pet";

type Row = readonly [g: EffectGroup, unit: EffectUnit, cls: EffectClass, pick?: EffectPick];
export const EFFECTS = {
  hp: ["state", "n", "one"],
  pol: ["state", "n", "one"],
  men: ["state", "n", "one"],
  ail_add: ["state", "x", "one", "ail"],
  ail_cure: ["state", "x", "one", "ail"],
  ail_resist: ["state", "p", "mod", "ail"],
  revive: ["state", "x", "one"],
  mut_cure: ["state", "x", "one"],
  mut_delay: ["state", "N", "one"],
  stat: ["stat", "n", "mod", "stat"],
  trait: ["stat", "n", "mod", "trait"],
  roll_stat: ["roll", "N", "once", "stat"],
  roll_search: ["roll", "N", "once"],
  roll_explore: ["roll", "N", "once"],
  roll_craft: ["roll", "N", "once"],
  roll_flee: ["roll", "N", "once"],
  roll_summon: ["roll", "N", "once"],
  roll_heal: ["roll", "N", "once"],
  dice_adv: ["roll", "x", "single"],
  reroll: ["roll", "x", "single"],
  atk: ["atk", "n", "once"],
  crit_rate: ["atk", "p", "once"],
  crit_mult: ["atk", "n", "once"],
  crit_dice: ["atk", "n", "once"],
  aoe: ["atk", "n", "one"],
  multi: ["atk", "n", "once"],
  counter: ["atk", "p", "once"],
  sure_crit: ["atk", "x", "single"],
  def: ["def", "n", "mod"],
  dodge: ["def", "p", "mod"],
  dmg_cut: ["def", "p", "mod"],
  taunt: ["def", "x", "mod"],
  cover: ["def", "x", "mod"],
  foe_atk_down: ["bat", "n", "mod"],
  foe_ail: ["bat", "x", "one", "ail"],
  pet_atk: ["bat", "n", "one"],
  heal_dice: ["heal", "n", "once"],
  heal_amt: ["heal", "p", "once"],
  craft_rate: ["make", "p", "once"],
  grade_prob: ["make", "p", "once"],
  grade_score: ["make", "N", "once"],
  mat_keep: ["make", "p", "once"],
  harvest_rate: ["make", "p", "once"],
  harvest_amt: ["make", "N", "once"],
  grow_fast: ["make", "p", "once"],
  farm_slots: ["make", "N", "cap"],
  explore_bonus: ["make", "N", "once"],
  gauge: ["live", "n", "one", "gauge"],
  gauge_slow: ["live", "p", "mod", "gauge"],
  pol_slow: ["live", "p", "mod"],
  men_slow: ["live", "p", "mod"],
  shop_price: ["shop", "p", "once"],
  favor: ["shop", "n", "one", "mpc"],
  gacha_luck: ["shop", "p", "once"],
  bond: ["shop", "n", "one"],
  act_max: ["act", "N", "cap", "act"],
  act_refill: ["act", "x", "one", "act"],
  stun: ["act", "x", "state", "block"],
  learn_recipe: ["unlock", "x", "one", "recipe"],
  flag_on: ["unlock", "x", "one", "flag"],
  place_open: ["unlock", "x", "one", "place"],
  info_get: ["unlock", "x", "one", "info"],
  handout_get: ["unlock", "x", "one", "handout"],
  pet_get: ["unlock", "x", "one", "pet"],
} as const satisfies Record<string, Row>;
export type EffectKey = keyof typeof EFFECTS;
export const EFFECT_KEYS = Object.keys(EFFECTS) as EffectKey[];
export const isEffect = (k: unknown): k is EffectKey => typeof k === "string" && Object.hasOwn(EFFECTS, k);
const row = (k: EffectKey): Row => EFFECTS[k];
export const groupOf = (k: EffectKey): EffectGroup => row(k)[0];
export const unitOf = (k: EffectKey): EffectUnit => row(k)[1];
export const classOf = (k: EffectKey): EffectClass => row(k)[2];
export const pickOf = (k: EffectKey): EffectPick | null => row(k)[3] ?? null;

/** "행동 못 함"의 고를 것: 모든 행동 / 전투 행동 / 이동 / 아이템 쓰기 / 말하기(열쇠만 남김 — 막는 곳이 없어서 이제 못 골라요 · BLOCK_PICKS) */
export const BLOCKS = ["all", "battle", "move", "item", "talk"] as const;
export type BlockKey = (typeof BLOCKS)[number];
/** 지금 고를 수 있는 것 — "말하기"는 뺐어요(역극 글은 턴이 아니라서 · 확정 2026-12-25 · D11-W7-5 12-8 ⓓ). 이미 걸린 줄은 표시만 남고 끝나면 사라져요 */
export const BLOCK_PICKS: readonly BlockKey[] = BLOCKS.filter((b) => b !== "talk");
/** 행동 횟수의 종류(세계 설정 › 행동 횟수 — W5-③) */
export const ACTS = ["search", "explore", "craft", "farm", "train", "heal"] as const;
/** "생존 게이지 덜 줄기"의 "모든 게이지" */
export const ALL_GAUGES = "all";

/** 대상: 나 / 고른 캐릭터 / 고른 여러 명(최대 tgN — 스킬에만 · D11-W7-5 12-7 ⑦) / 같은 방 전원 / 펫 / 적 1마리 / 고른 적 N마리(tgN) / 적 전체 */
export const TARGETS = ["me", "pick", "picks", "room", "pet", "foe1", "foeN", "foes"] as const;
export type TargetKey = (typeof TARGETS)[number];
export const isFoe = (t: TargetKey): boolean => t === "foe1" || t === "foeN" || t === "foes";
/**
 * 말이 안 되는 조합(D11-W7-5 12-7 ⑥) — 스킬 · 아이템 · 펫의 효과에만 봐요(적이 가진 효과는 뜻이 달라요). 적을 세게 만들거나 아군을 다치게 하는 것은 막지 않아요 — "아무 일도 안 일어나는 것"만이에요.
 * - foeOk = 적에게도 걸 수 있는 효과(체력 ± · 행동 못 함 · 공격값 · 연속 공격 · 반격 · 방어 셋 · 전투 기타 — 크리티컬 · 도발 · 대신 맞기는 적에게 뜻이 없어요 · D11-W8-1b 5장) · FOE_ONLY = 적에게만 되는 효과
 * - NO_MINUS = 빼기가 안 먹는 효과(0 밑이 없는 확률 · 성장). 게이지 · 오염도 · 정신력 "덜" 셋은 빼기 = 더 빨리라서 돼요
 */
const FOE_OK: ReadonlySet<EffectKey> = new Set<EffectKey>(["hp", "stun", "atk", "aoe", "multi", "counter", "def", "dodge", "dmg_cut", "foe_atk_down", "foe_ail", "pet_atk"]);
export const foeOk = (k: EffectKey): boolean => FOE_OK.has(k);
export const FOE_ONLY: ReadonlySet<EffectKey> = new Set<EffectKey>(["foe_atk_down", "foe_ail", "aoe", "pet_atk"]);
export const NO_MINUS: ReadonlySet<EffectKey> = new Set<EffectKey>(["craft_rate", "harvest_rate", "mat_keep", "grade_prob", "gacha_luck", "grow_fast"]);
/** "덜 줄기" 셋 — 빼기면 그만큼 더 빨리(합은 −100 ~ 100% · −100% = 두 배) */
export const SLOWS: ReadonlySet<EffectKey> = new Set<EffectKey>(["gauge_slow", "pol_slow", "men_slow"]);
export const slowPct = (p: number): number => Math.min(100, Math.max(-100, p));
/** 스킬에서 그 효과의 대상으로 고를 수 있는 것 */
export const skillTargets = (k: EffectKey): TargetKey[] => [...(FOE_ONLY.has(k) ? [] : (["me", "pick", "picks", "room"] as const).filter((t) => t !== "me" || k !== "cover")), ...(foeOk(k) ? (["foe1", "foeN", "foes"] as const) : [])];

/** 지속: 즉시 / 다음 N번(durN — 없으면 한 번 · 실제로 쓰일 때만 줄어요) / N턴 / 이번 전투 / 오늘 하루 / 실제 N시간 / 장소 옮기기 전 / 다음 스토리 / 영구 / 켜져 있는 동안 / (장소) 들어올 때 · 턴마다 · 실제 N시간마다 */
export const DURS = ["now", "next", "turn", "bat", "day", "hour", "move", "story", "perm", "always", "enter", "pturn", "phour"] as const;
export type DurKey = (typeof DURS)[number];
/** 효과의 조건: 없음 / 상태가 N 이하 · 이상 / 시간대 / 장소 / 전투 중만 / 전투 밖만 */
export const EFFECT_CONDS = ["none", "le", "ge", "tz", "place", "inBat", "outBat"] as const;
export type EffectCond = (typeof EFFECT_CONDS)[number];
/** 수치 조각: 숫자 / 주사위 / 스탯 × 배수 / 상태의 지금 값 / 이번 전투 받은 피해 합 / 유대 / 적 수 */
export const PART_KINDS = ["num", "dice", "stat", "bar", "dmg", "bond", "foes"] as const;
export type PartKind = (typeof PART_KINDS)[number];
/** 누구의 값: 나 / 대상 / 협동 참여자 합 / 가장 높은 값 */
export const PART_WHO = ["me", "tg", "sum", "hi"] as const;
export type PartWho = (typeof PART_WHO)[number];

/** 놓이는 곳: 쓰는 아이템 / 퀘스트 보상 / 스킬 / 펫 / 적 / 특성 / 장착 아이템 / 시설 / 상태이상 / 광기 / 게이지 0 / 수치 도달 / 장소 / 변이한 동안(W8-②-나) */
export const EFFECT_CTX = ["item", "reward", "skill", "pet", "enemy", "trait", "equip", "fac", "ail", "mad", "gauge", "reach", "place", "mut"] as const;
export type EffectCtx = (typeof EFFECT_CTX)[number];

/**
 * 턴으로 안 세는 일(제작 · 수확 · 심기 · 사기 · 뽑기)에 쓰이는 효과 — "N턴"을 못 골라요(그 일을 아무리 해도 안 줄어서 · 확정 2026-12-25 · D11-W7-5 12-7 ④).
 * 전에 저장된 "N턴"은 읽을 때 "다음 N번"으로 바꿔 읽어요(valid.ts)
 */
export const NO_TURN: ReadonlySet<EffectKey> = new Set<EffectKey>(["roll_craft", "craft_rate", "grade_prob", "grade_score", "mat_keep", "harvest_rate", "harvest_amt", "grow_fast", "shop_price", "gacha_luck"]);

/** 그 자리에서 고를 수 있는 지속(빈 목록 = 그 자리에는 못 넣는 효과) — 시안 `durIds` 그대로. 특성은 늘 켜져 있는 것이라 장착과 같은 규칙이에요 */
export function durationsOf(ctx: EffectCtx, k: EffectKey): DurKey[] {
  // 대신 맞기는 남에게 거는 것이라 스킬과 쓰는 아이템에만 · 늘 붙어 있을 수 없어요(W8-①-나)
  if (k === "cover" && ctx !== "skill" && ctx !== "item") return [];
  const cls = classOf(k);
  const stay = cls === "single" ? [] : (["always"] as DurKey[]);
  if (ctx === "place") return cls === "one" ? ["enter", "pturn", "phour"] : stay;
  if (ctx === "equip" || ctx === "fac" || ctx === "trait" || ctx === "mut") return cls === "one" || cls === "single" || cls === "state" ? [] : ["always"];
  if (ctx === "ail" || ctx === "mad" || ctx === "gauge" || ctx === "reach") return cls === "one" ? ["now"] : stay;
  if (cls === "one") return ["now"];
  if (cls === "single") return ["next"];
  const battle = ["atk", "def", "bat", "roll", "stat"].includes(groupOf(k)) || k === "ail_resist" || k === "stun";
  const all: DurKey[] =
    cls === "cap" ? ["day", "hour", "story", "perm"] : cls === "state" ? ["turn", "bat", "hour"] : [...(cls === "once" ? (["next"] as const) : []), "turn", "bat", "hour", "move", "story", "perm"];
  const skill = ctx === "skill";
  // 스킬의 스탯 · 특성에는 "계속"이 없어요 — 쓸 때마다 원래 점수가 영구로 올라서(학습지 · 교육의 일 — S2)
  const out = all.filter((d) => (d !== "bat" || (battle && ctx !== "reward")) && (d !== "turn" || !NO_TURN.has(k)) && (d !== "perm" || !skill || (k !== "stat" && k !== "trait")));
  // 늘 붙는 스킬은 본인에게만이라, 적에게만 되는 효과에는 없어요
  return (skill || ctx === "pet") && cls !== "state" && k !== "cover" && !(skill && FOE_ONLY.has(k)) ? [...out, "always"] : out;
}

/**
 * 특성에 붙일 수 있는 효과(시안 World-Set `EFFS`) — 늘 켜져 있고 · 수치가 있고 · 따로 고를 것이 없는 것.
 * 상태이상 저항 · 게이지 덜 줄기 · 행동 횟수는 "모두"에 걸려요. 키우기 칸 · 연속 공격은 시안 목록에 없어요
 */
export const TRAIT_EFFECTS: readonly EffectKey[] = EFFECT_KEYS.filter(
  (k) => durationsOf("trait", k).length > 0 && unitOf(k) !== "x" && !["stat", "trait", "roll_stat", "multi", "farm_slots"].includes(k),
);
