/**
 * 시스템 연습실의 재료 — 원본은 이 파일 하나(28 문서 8-2 · 묶음마다 자기 몫을 더해요). 이야기 · 그림은 없고 이름에 하는 일이 그대로 적혀 있어요.
 * W3-① = 수치 · 가방 · 장비 · 화폐 · 효과 / W3-② = 주고받을 수 없는 물건 · 가방 채우기 돌멩이 · 받을 것 연습(LAB_CLAIM).
 * 스탯 번호(s1 …)는 새 세계의 처음 값 것이라, 세계가 바꿨으면 첫 주스탯으로 바꿔 넣어요.
 */
import type { EffectKey } from "./engine/effects";
import type { Effect, Part } from "./engine/types";
import type { CharRules } from "./rules";
import type { LabOp } from "./types";

const num = (v: number): Part => ({ sign: v < 0 ? -1 : 1, kind: "num", v: Math.abs(v) });
const eff = (k: EffectKey, parts: Part[], o: Partial<Effect> = {}): Effect => ({ k, pick: "", tg: "me", parts, min: null, max: null, unit: "n", dur: "now", cond: "none", ...o });
export type LabItem = { n: string; give: number; data: Record<string, unknown> };
/** 연습 단추(서버 문 w_lab의 op) — 빠짐 검사가 이 목록을 봐요 */
export const LAB_OPS = ["give", "turn", "hour", "reset", "claim", "blocks", "flag", "places", "bigworld", "ripe", "mad"] as const satisfies readonly LabOp[];
/** 효과 "레시피 배우기"가 든 연습 책의 이름 — 장소 연습실의 레시피를 가리키게 이어요(W7-①) */
export const LAB_BOOK = "응급처치 교본";
/** 연습 화폐 · 연습용 그림형 장비칸의 이름 */
export const LAB_MONEY = 100;
export const LAB_SLOT = "장신구";
/** 연습 물건이 스물여섯 칸이라 가방이 이보다 좁으면 넓혀요(넘치면 해제가 막혀서 연습이 안 돼요) */
export const LAB_BAG = 40;
/**
 * [가방 채우고 보상 주기](W3-②) — 빈칸을 이 물건으로 채운 뒤 아래 보상을 엔진처럼 줘요(못 들어간 것은 〈받을 것〉으로).
 * 붕대 = 덜 찬 같은 물건 칸이 있으면 거기에 겹쳐 들어가요(들어가는 만큼만) · 돌멩이와 열쇠 = 새 칸이 필요해서 맡아 둬요
 */
export const LAB_FILL = "돌멩이";
export const LAB_CLAIM: readonly { n: string; c: number }[] = [
  { n: "붕대", c: 5 },
  { n: LAB_FILL, c: 3 },
  { n: "낡은 열쇠", c: 1 },
];

/** w3 = 첫 주스탯 · 무기칸 · 방어구칸 · 장신구칸의 번호 */
export function labItems(r: Pick<CharRules, "stats" | "traits">, slots: { arm: string; body: string; ring: string }): LabItem[] {
  const s = r.stats[0]!.id;
  const s2 = (r.stats[1] ?? r.stats[0]!).id;
  const plain = (n: string, d: string, e: Effect[], o: Record<string, unknown> = {}, give = 2): LabItem => ({ n, give, data: { cat: "c1", rar: "r1", d, say: "", eff: e, when: "any", stack: 10, buy: 20, sell: 8, ...o } });
  const gear = (n: string, d: string, e: Effect[], o: Record<string, unknown>): LabItem => ({ n, give: 1, data: { cat: "c2", rar: "r2", d, say: "", eff: e, when: "any", stack: 1, left: 3, unit: "turn", sell: 10, ...o } });
  const on = { dur: "always" as const };
  return [
    plain("붕대", "체력 +10. 쓰면 1개 줄어요.", [eff("hp", [num(10)])], { say: "붕대를 단단히 감았다" }, 12),
    plain("썩은 만두", "체력 −30, 오염도 +20.", [eff("hp", [num(-30)]), eff("pol", [num(20)])], { say: "억지로 삼켰다", noSell: true }, 5),
    plain("주사위 물약", "체력 +(1D6 + 2).", [eff("hp", [{ sign: 1, kind: "dice", v: 1, m: 6 }, num(2)])], { rar: "r2" }),
    plain("맑은 물", "오염도 −15.", [eff("pol", [num(-15)])]),
    plain("구급상자", "고른 캐릭터의 체력 +20.", [eff("hp", [num(20)], { tg: "pick" })], { say: "서둘러 처치했다", rar: "r2" }),
    plain("따뜻한 차", "같은 방 전원의 정신력 +10, 체력 +5.", [eff("men", [num(10)], { tg: "room" }), eff("hp", [num(5)], { tg: "room" })]),
    plain("힘의 물약", "첫 번째 주스탯 +2, 3턴 동안.", [eff("stat", [num(2)], { pick: s, dur: "turn", durN: 3 })], { rar: "r2" }),
    plain("무거운 사슬", "첫 번째 주스탯 −1, 1시간 동안.", [eff("stat", [num(-1)], { pick: s, dur: "hour", durN: 1 })]),
    plain("학습지", "두 번째 주스탯이 영구히 1 올라요.", [eff("stat", [num(1)], { pick: s2, dur: "perm" })], { rar: "r3" }),
    plain("마지막 힘", "체력이 30 이하일 때만 첫 번째 주스탯 +3, 5턴 동안.", [eff("stat", [num(3)], { pick: s, dur: "turn", durN: 5, cond: "le", condP: "hp", condV: 30 })], { rar: "r3" }),
    plain("수면제", "2턴 동안 아이템을 못 써요.", [eff("stun", [], { pick: "item", dur: "turn", durN: 2 })]),
    // W7-⑥ 효과 규칙 — 1턴이 그 진입의 판정에 붙나 · "다음 N번"은 쓰일 때만 줄어드나 · 일차가 넘어가면 끝나나
    plain("집중 사탕", "조사 판정 +5, 1턴 동안.", [eff("roll_search", [num(5)], { dur: "turn", durN: 1 })], { rar: "r2" }),
    plain("감각 연고", "두 번째 주스탯 판정 +3, 다음 2번.", [eff("roll_stat", [num(3)], { pick: s2, dur: "next", durN: 2 })], { rar: "r2" }),
    plain("솜씨 시럽", "판정에 실패해도 제작이 성공해요, 다음 2번(실패했을 때만 줄어요).", [eff("craft_rate", [num(100)], { unit: "p", dur: "next", durN: 2 })], { rar: "r2" }),
    plain("이야기 책갈피", "첫 번째 주스탯 +1, 일차가 넘어갈 때까지.", [eff("stat", [num(1)], { pick: s, dur: "story" })], { rar: "r2" }),
    plain("할머니의 사탕", "달콤해요. 먹어도 효과는 없어요.", [], { say: "사탕을 굴려 먹었다", noSell: true }),
    plain("섬광탄", "전투 중에만 써요.", [eff("hp", [num(1)])], { when: "bat" }, 1),
    gear("쇠파이프", "무기 · 첫 번째 주스탯 +2 · 3턴.", [eff("stat", [num(2)], { pick: s, ...on })], { slot: slots.arm }),
    gear("식칼", "무기 · 첫 번째 주스탯 +1 · 5턴.", [eff("stat", [num(1)], { pick: s, ...on })], { slot: slots.arm, left: 5 }),
    gear("방독면", "방어구 · 오염도가 절반만 올라요 · 2시간.", [eff("pol_slow", [num(50)], { unit: "p", ...on })], { slot: slots.body, left: 2, unit: "hour" }),
    gear("은반지", "장신구 · 두 번째 주스탯 +10% · 9턴.", [eff("stat", [num(10)], { pick: s2, unit: "p", ...on })], { slot: slots.ring, left: 9, rar: "r4" }),
    { n: "약초", give: 15, data: { cat: "c3", rar: "r1", d: "재료예요. 직접 쓸 수 없어요.", sell: 4 } },
    { n: "낡은 열쇠", give: 1, data: { cat: "c4", rar: "r3", d: "중요 아이템이에요. 버릴 수 없어요.", stack: 1 } },
    { n: LAB_BOOK, give: 1, data: { cat: "c5", rar: "r2", d: "읽으면 레시피 \"붕대 감기\"를 배워요(장소 연습실을 열어 둔 세계에서).", eff: [eff("learn_recipe", [], { pick: "lab" })], stack: 1 } },
    // W3-② — 주고받기를 끈 물건(재료라 쓸 수도 없어요) · 가방 채우기용(한 칸에 하나 · 처음에는 안 줘요)
    { n: "입김 확인 도장", give: 1, data: { cat: "c3", rar: "r3", d: "주고받을 수 없어요. 갖고 있으면 검문을 지나요.", stack: 1, noSell: true, give: false } },
    { n: LAB_FILL, give: 0, data: { cat: "c3", rar: "r1", d: "가방을 채우는 연습용 재료예요.", stack: 1, sell: 1 } },
  ];
}
