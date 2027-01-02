/** 효과의 화면 이름(W3-① · 시안 World-Mgr `EFK` · `DURS`) — 열쇠 이름은 lib/world/engine/effects.ts. 화면 이름만 바꿀 수 있어요 */
import { ACTS, ALL_GAUGES, pickOf, unitOf, type BlockKey, type EffectGroup, type EffectKey } from "./engine/effects";
import type { BarKey } from "./keys";
import type { CharRules } from "./rules";
import type { FxView } from "./types";

/** 행동 횟수 종류의 이름(시안 World-Set — 훈련은 "성장" 시스템) */
export const ACT_NAME: Record<(typeof ACTS)[number], string> = { search: "조사", explore: "탐색", craft: "제작", farm: "키우기", train: "훈련", heal: "회복" };
export const GROUP_NAME: Record<EffectGroup, string> = {
  state: "상태", stat: "스탯", roll: "판정 보너스", atk: "전투 공격", def: "전투 방어", bat: "전투 기타", heal: "회복 행동", make: "제작·키우기·탐색", live: "생존", shop: "경제·관계", act: "행동", unlock: "해금",
};
/** 상태 셋의 이름은 세계 설정을 따라서 여기에는 {hp} {pol} {men}으로 적어요(nameOf가 바꿔요) */
export const EFFECT_NAME: Record<EffectKey, string> = {
  hp: "{hp} ±", pol: "{pol} ±", men: "{men} ±", ail_add: "상태이상 걸기", ail_cure: "상태이상 풀기", ail_resist: "상태이상 저항", revive: "부활", mut_cure: "변이 풀기", mut_delay: "변이 유예 늘리기",
  stat: "주스탯 ±", trait: "특성 ±",
  roll_stat: "스탯 판정", roll_search: "조사 판정", roll_explore: "탐색 판정", roll_craft: "제작 판정", roll_flee: "도주 판정", roll_summon: "소환 판정", roll_heal: "회복 판정", dice_adv: "주사위 하나 더 (높은 쪽)", reroll: "다시 굴리기 1회",
  atk: "공격값", crit_rate: "크리티컬 확률", crit_mult: "크리티컬 배율", crit_dice: "크리티컬 추가 주사위", aoe: "여러 적에게 피해", multi: "연속 공격 (횟수)", counter: "받은 피해 반격", sure_crit: "다음 공격 확정 크리티컬",
  def: "방어값", dodge: "회피 확률", dmg_cut: "받는 피해 줄이기", taunt: "도발", cover: "동료 대신 맞기",
  foe_atk_down: "적 공격력 낮추기", foe_ail: "적에게 상태이상", pet_atk: "펫 공격",
  heal_dice: "회복 단계 주사위", heal_amt: "회복량",
  craft_rate: "제작 성공률", grade_prob: "등급 확률", grade_score: "등급 점수", mat_keep: "재료 보존 확률", harvest_rate: "수확 성공률", harvest_amt: "수확량", grow_fast: "성장 시간 줄이기", farm_slots: "키우기 칸", explore_bonus: "탐색 추가 재료",
  gauge: "생존 게이지 ±", gauge_slow: "생존 게이지 덜 줄기", pol_slow: "{pol} 덜 오르기", men_slow: "{men} 덜 깎이기",
  shop_price: "상점 가격", favor: "호감도", gacha_luck: "뽑기 좋은 결과", bond: "유대",
  act_max: "행동 횟수 최대", act_refill: "행동 횟수 채우기", stun: "행동 못 함",
  learn_recipe: "레시피 배우기", flag_on: "플래그 켜기", place_open: "장소 열기", info_get: "정보 얻기", handout_get: "핸드아웃 받기", pet_get: "펫 얻기",
};
export const BLOCK_NAME: Record<BlockKey, string> = { all: "모든 행동", battle: "전투 행동", move: "이동", item: "아이템 쓰기", talk: "말하기" };

export const effectName = (k: EffectKey, r: Pick<CharRules, "bars">): string => EFFECT_NAME[k].replace(/\{(hp|pol|men)\}/, (_, b: BarKey) => r.bars[b].n);
/** 부호 붙은 수 — "+2" · "−1" · 소수는 둘째 자리까지 */
export const signed = (n: number, unit: "n" | "p" = "n"): string => `${n < 0 ? "−" : "+"}${Math.abs(n).toLocaleString("ko-KR", { maximumFractionDigits: 2 })}${unit === "p" ? "%" : ""}`;

/** 걸린 효과 한 줄의 글: "힘 +2" · "행동 못 함 (아이템 쓰기)" · "오염도 덜 오르기 50%" */
export function fxText(f: Pick<FxView, "k" | "pick" | "amt" | "unit">, r: CharRules): string {
  const kind = pickOf(f.k);
  const name = effectName(f.k, r).replace(" ±", "");
  if (kind === "block") return `${name} (${BLOCK_NAME[f.pick as BlockKey] ?? f.pick})`;
  // 어느 행동 횟수인지 — "탐색 행동 횟수 최대 −1"
  if (kind === "act") return `${ACT_NAME[f.pick as keyof typeof ACT_NAME] ?? "모두"} ${name}${unitOf(f.k) === "x" ? "" : ` ${signed(f.amt, f.unit)}`}`;
  const of = kind === "stat" ? r.stats.find((s) => s.id === f.pick)?.n : kind === "trait" ? r.traits.find((s) => s.id === f.pick)?.n : undefined;
  const head = f.k === "stat" || f.k === "trait" ? (of ?? name) : of && f.pick !== ALL_GAUGES ? `${of} ${name.replace("스탯 ", "")}` : name;
  return unitOf(f.k) === "x" ? head : `${head} ${signed(f.amt, f.unit)}`;
}
