/**
 * 제작 · 키우기의 연습 재료(W7-① · D11-W7-1 8장) — [장소 연습실 열기]가 다른 연습 것과 같이 놓아요(labPlaces.ts).
 * 칸은 시안 KD.rc · KD.fm 그대로(lib/world/crafts.ts). 이름은 지어낸 것이에요.
 */
type Raw = Record<string, unknown>;
export type LabCraftItemKey = "flour" | "mush" | "cloth" | "leaf" | "dumpling" | "soup" | "torch" | "dry" | "burnt" | "scrap" | "seed" | "potato" | "sprout" | "rare" | "chick" | "egg" | "tonic" | "plank" | "sprig" | "lettuce" | "tag" | "handy" | "cell";
export type LabRecipeKey = "dump" | "soup" | "wrap" | "torch" | "dry" | "door" | "blade";
export type LabFarmKey = "potato" | "leaf" | "hen" | "lettuce";

const mat = (name: string, d: string, o: Raw = {}): { name: string; data: Raw } => ({ name, data: { cat: "c3", rar: "r1", d, say: "", stack: 20, sell: 1, ...o } });
const fx = (k: string, v: number, o: Raw = {}) => ({ k, pick: "", tg: "me", parts: [{ sign: 1, kind: "num", v }], min: null, max: null, unit: "n", dur: "now", cond: "none", ...o });
export const LAB_CRAFT_ITEMS: readonly { key: LabCraftItemKey; name: string; data: Raw }[] = [
  { key: "flour", ...mat("밀가루", "반죽을 만들 때 쓴다.") },
  { key: "mush", ...mat("버섯", "요리 재료. 말려도 좋다.") },
  { key: "cloth", ...mat("천 조각", "깨끗이 빨아 둔 천.") },
  { key: "leaf", ...mat("약초 잎", "으깨서 바른다.") },
  { key: "scrap", ...mat("고철", "녹슬었지만 단단하다.") },
  // 등급마다 효과가 다른 아이템(세계 등급 셋)
  { key: "dumpling", name: "만두", data: { cat: "c1", rar: "r1", d: "잘 빚을수록 든든하다.", say: "만두를 베어 물었다", effG: [[fx("hp", 5)], [fx("hp", 15)], [fx("hp", 30)]], when: "any", stack: 10, sell: 5 } },
  { key: "soup", name: "버섯 수프", data: { cat: "c1", rar: "r1", d: "체력 +8", say: "", eff: [fx("hp", 8)], when: "any", stack: 10, sell: 4 } },
  { key: "torch", name: "횃불", data: { cat: "c1", rar: "r1", d: "잠깐 주위를 밝힌다.", say: "횃불에 불을 붙였다", eff: [], when: "any", stack: 10 } },
  { key: "dry", ...mat("말린 버섯", "오래 두고 먹는다.") },
  { key: "burnt", ...mat("탄 반죽", "먹을 수는 없겠다.") },
  { key: "seed", ...mat("씨감자", "흙에 묻으면 싹이 난다.") },
  { key: "potato", ...mat("감자", "갓 캔 감자.") },
  { key: "sprout", ...mat("약초 모종", "까다롭게 자란다.") },
  { key: "rare", ...mat("붉은 약초", "드물게 섞여 자란다.", { rar: "r3" }) },
  { key: "chick", ...mat("병아리", "삐약삐약 운다.") },
  { key: "egg", ...mat("달걀", "아직 따뜻하다.") },
  // 제작 · 키우기의 효과(다음 제작의 성공률 · 가장 좋은 등급 · 키우기 칸 +1 · 성장 시간)
  { key: "tonic", name: "장인의 차", data: { cat: "c1", rar: "r2", d: "다음 제작이 꼭 성공하고 좋은 등급이 잘 나온다. 하루 동안 작물 칸 +1, 한 시간 동안 심는 것은 절반 만에 자란다.", say: "차를 천천히 마셨다", eff: [fx("craft_rate", 100, { unit: "p", dur: "next" }), fx("grade_prob", 50, { unit: "p", dur: "next" }), fx("farm_slots", 1, { dur: "day" }), fx("grow_fast", 50, { unit: "p", dur: "hour", durN: 1 })], when: "any", stack: 10 } },
  // 거점 · 공동 창고(W7-②): 짓는 재료 · 텃밭에서만 키우는 것 · 주고받을 수 없는 물건
  { key: "plank", ...mat("나무판자", "못 자국이 남아 있다.") },
  { key: "sprig", ...mat("상추 모종", "텃밭에 심어야 자란다.") },
  { key: "lettuce", ...mat("상추", "아삭하다.") },
  { key: "tag", ...mat("이름표", "내 이름이 적혀 있다.", { give: false, stack: 1 }) },
  // 통신(W7-③): 무전기(가지고만 있으면 돼요) · 배터리(보낼 때마다 하나씩)
  { key: "handy", ...mat("무전기", "버튼을 누르면 지직거린다.", { stack: 1 }) },
  { key: "cell", ...mat("배터리", "무전기에 넣는다.") },
];

type Ids = { item: (k: LabCraftItemKey | "band") => string; stat: string; look: string; /** 시설 번호(작업대 · 텃밭 — W7-②) */ fac: string; garden: string };
/** 레시피 일곱: 세계 등급(등급마다 효과 · 실패하면 나오는 것) · 이 레시피만 따로(배워야 앎) · 성공/실패만(책으로 배움) · 처음부터 아는 것 · 1분 걸리는 것 · 시설이 있어야 되는 것 둘(작업대 1레벨 · 2레벨) */
export function labRecipes(x: Ids): { key: LabRecipeKey; name: string; data: Raw }[] {
  const I = x.item;
  return [
    { key: "dump", name: "만두 빚기", data: { gm: "world", g0: I("dumpling"), g1: I("dumpling"), g2: I("dumpling"), gN: 2, fail: I("burnt"), mats: [{ i: I("flour"), c: 2 }, { i: I("mush"), c: 1 }], stat: x.look, succ: 8, okT: "김이 모락모락 난다.", ngT: "반죽이 다 터졌다." } },
    { key: "soup", name: "버섯 수프 끓이기", data: { gm: "own", own: [{ n: "묽음", p: 50, i: I("soup") }, { n: "진함", p: 40, i: I("soup") }, { n: "특별한 맛", p: 10, i: I("dumpling") }], gN: 1, mats: [{ i: I("mush"), c: 2 }], know: "learn", stat: x.look, succ: 6, okT: "보글보글 끓는다.", ngT: "바닥이 다 탔다." } },
    { key: "wrap", name: "붕대 감기", data: { gm: "none", res: I("band"), resN: 1, mats: [{ i: I("cloth"), c: 1 }, { i: I("leaf"), c: 1 }], know: "learn", stat: x.look, succ: 6, okT: "단단하게 감았다.", ngT: "붕대가 풀려 버렸다." } },
    { key: "torch", name: "횃불 묶기", data: { gm: "none", res: I("torch"), resN: 2, mats: [{ i: I("cloth"), c: 1 }], stat: x.stat, succ: 1, okT: "불이 잘 붙겠다.", ngT: "천이 미끄러졌다." } },
    { key: "dry", name: "버섯 말리기", data: { gm: "none", res: I("dry"), resN: 3, mats: [{ i: I("mush"), c: 2 }], stat: x.look, succ: 1, time: "min", mins: 1, okT: "바람이 잘 든다.", ngT: "" } },
    { key: "door", name: "철판 두드리기", data: { gm: "none", res: I("scrap"), resN: 1, mats: [{ i: I("scrap"), c: 1 }], where: "fac", fac: x.fac, facLv: 1, stat: x.stat, succ: 10 } },
    { key: "blade", name: "칼날 갈기", data: { gm: "none", res: I("scrap"), resN: 2, mats: [{ i: I("scrap"), c: 1 }], where: "fac", fac: x.fac, facLv: 2, stat: x.stat, succ: 1, okT: "날이 선다.", ngT: "이가 나갔다." } },
  ];
}
/** 키울 것 넷: 다시 자라는 작물(돌보면 수확량 +) · 판정이 있는 작물(돌보면 판정 + · 실패하면 절반 · 하나만 나옴) · 생산하는 가축 · 텃밭에서만 키우는 작물(W7-②) */
export function labFarms(x: Ids): { key: LabFarmKey; name: string; data: Raw }[] {
  const I = x.item;
  return [
    { key: "potato", name: "감자", data: { fk: "crop", seed: I("seed"), stages: [{ n: "싹", h: 0.5, t: "흙이 살짝 들렸다." }, { n: "줄기", h: 1, t: "잎이 무성하다." }], care: true, careN: "물 주기", careH: 1, careB: "amt", careV: 1, yield: [{ i: I("potato"), a: 2, b: 4, w: 1 }], after: "regrow", regN: 2 } },
    { key: "leaf", name: "약초", data: { fk: "crop", seed: I("sprout"), stages: [{ n: "모종", h: 1, t: "축 처져 있다." }], care: true, careN: "잎 닦기", careH: 1, careB: "chk", careV: 3, hchk: true, hs: x.look, hv: 10, ymode: "one", yield: [{ i: I("leaf"), a: 2, b: 3, w: 9 }, { i: I("rare"), a: 1, b: 1, w: 1 }], failY: "half", after: "gone" } },
    { key: "hen", name: "닭", data: { fk: "ani", seed: I("chick"), stages: [{ n: "병아리", h: 0.5, t: "발밑을 졸졸 따라다닌다." }, { n: "중닭", h: 0.5, t: "깃털이 바뀌고 있다." }], care: true, careN: "모이 주기", careH: 1, careB: "amt", careV: 1, yield: [{ i: I("egg"), a: 1, b: 2, w: 1 }], after: "prod", prodH: 1 } },
    { key: "lettuce", name: "상추", data: { fk: "crop", seed: I("sprig"), where: "fac", fac: x.garden, stages: [{ n: "떡잎", h: 0.5, t: "작은 잎이 돋았다." }], care: true, careN: "물 주기", careH: 1, careB: "amt", careV: 1, yield: [{ i: I("lettuce"), a: 2, b: 3, w: 1 }], after: "gone" } },
  ];
}
/** [재료 꾸러미를 챙긴다]가 주는 것 */
export const LAB_PARCEL: readonly (readonly [LabCraftItemKey, number])[] = [["flour", 6], ["mush", 10], ["cloth", 4], ["leaf", 2], ["seed", 2], ["sprout", 1], ["chick", 1], ["tonic", 1]];
