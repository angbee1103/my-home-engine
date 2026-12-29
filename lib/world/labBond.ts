/**
 * 유대 · 스킬 · 뽑기의 연습 재료(W7-⑤ · D11-W7-4 10장 · D11-W7-5) — [장소 연습실 열기]가 다른 연습 것과 같이 놓아요(labPlaces.ts). 이름은 지어낸 것이에요.
 * - 유대가 오르는 진입 셋(같이 판정 · 효과 · 퀘스트 보상) · 단계 셋 · 협동 스킬 셋(두 명짜리 둘 · 세 명 이상 하나) · 유대가 있어야 열리는 진입
 * - 고른 여러 명에게 쓰는 스킬(둘러앉기 — W7-⑦) — 겹치는 스킬과 같은 사람에게
 * - 겹치는 스킬(기합 — W7-⑥) — 스킬 글을 안 적은 캐릭터에게(같은 이름이 있으면 그대로)
 * - 스킬 하나(응급처치) — 이 방의 캐릭터 가운데 스킬 글을 안 적은 사람에게만 붙여요. 글을 적은 캐릭터는 GM이 [스킬 효과 붙이기]로 직접 붙여 봐요
 * - 뽑기 표 셋: 보상으로 바로(천장 있음) · 화폐(천장 · 분류 전체 · 알 아이템) · 아이템(희귀도로 가중치 자동)
 */
type Raw = Record<string, unknown>;
export type LabBondItemKey = "ring" | "watch" | "bun" | "token" | "charm";
export const LAB_TABLE_KEYS = ["supply", "lucky", "machine"] as const;
export type LabTableKey = (typeof LAB_TABLE_KEYS)[number];

const fx = (k: string, v: number, o: Raw = {}) => ({ k, pick: "", tg: "me", parts: v ? [{ sign: v < 0 ? -1 : 1, kind: "num", v: Math.abs(v) }] : [], min: null, max: null, unit: "n", dur: "now", cond: "none", ...o });
const thing = (name: string, d: string, o: Raw = {}): { name: string; data: Raw } => ({ name, data: { cat: "c1", rar: "r1", d, say: "", eff: [], when: "any", stack: 10, sell: 1, ...o } });
export const LAB_BOND_ITEMS: readonly { key: LabBondItemKey; name: string; data: Raw }[] = [
  { key: "ring", ...thing("은빛 열쇠고리", "별 모양 장식이 달려 있다.", { cat: "c3", rar: "r2", sell: 10 }) },
  { key: "watch", ...thing("낡은 회중시계", "아직 째깍거린다.", { cat: "c3", rar: "r3", sell: 40 }) },
  { key: "bun", ...thing("황금 만두", "눈부시게 빛나는 만두. 체력 +50", { rar: "r4", sell: 100, eff: [fx("hp", 50)] }) },
  { key: "token", ...thing("뽑기 토큰", "뽑기 기계에 넣는 동전.") },
  // 효과 "뽑기 좋은 결과 +%" — 다음 한 번만
  { key: "charm", ...thing("행운 부적", "다음 뽑기에서 좋은 것이 더 잘 나온다.", { say: "부적을 문질렀다", eff: [fx("gacha_luck", 200, { unit: "p", dur: "next" })] }) },
];
/** 유대 단계 셋 · 협동 스킬 셋(쓰는 것은 전투의 행동 줄에서 — W8-③-가) */
export const LAB_STAGES: readonly { name: string; data: Raw }[] = [
  { name: "낯섦", data: { at: 0, d: "아직 서로를 잘 몰라요" } },
  { name: "믿음", data: { at: 30, d: "등을 맡길 수 있어요" } },
  { name: "공명", data: { at: 50, d: "말하지 않아도 통해요" } },
];
/** 연습 협동 스킬의 스탯 자리 — 놓을 때 그 세계의 첫 주스탯으로(새 세계의 처음 값) */
export const LAB_COOP_STAT = "s1";
export const LAB_COOPS: readonly { name: string; data: Raw }[] = [
  { name: "등 맞대기", data: { d: "서로의 뒤를 지켜요", ppl: "2", bond: 30, eff: [fx("def", 3, { tg: "room", dur: "turn", durN: 2 })], cnt: "bat", cost: "none" } },
  { name: "겹친 숨", data: { d: "숨을 맞춰 한 번에 몰아쳐요", ppl: "2", bond: 50, eff: [{ ...fx("aoe", 5, { tg: "foes" }), parts: [{ sign: 1, kind: "dice", v: 2, m: 6 }, { sign: 1, kind: "bond", v: 0 }] }], cnt: "bat", cost: "bar", costB: "hp", costN: 10 } },
  // 세 명 이상(W8-③-가) — 한 줄로 이어져 있으면 · 참여한 사람의 스탯 합 · 대상 "나" = 참여한 사람 모두 · 하루 2번.
  { name: "둥글게 모여", data: { d: "어깨를 맞대고 숨을 골라요", ppl: "3", bond: 10, eff: [{ ...fx("hp", 0), parts: [{ sign: 1, kind: "stat", v: LAB_COOP_STAT, who: "sum" }] }], cnt: "day", cntN: 2, cost: "none" } },
];
/** 스킬 글을 안 적은 캐릭터에게 붙이는 연습 스킬 — 고른 한 명 · 하루 2번 · 체력 5(정신력은 안 쓰는 세계가 있어서 체력으로) */
export const LAB_SKILL: { name: string; data: Raw } = {
  name: "응급처치", data: { eff: [{ ...fx("hp", 5, { tg: "pick" }), parts: [{ sign: 1, kind: "dice", v: 1, m: 6 }, { sign: 1, kind: "num", v: 5 }] }], cnt: "day", cntN: 2, cost: "bar", costB: "hp", costN: 5 },
};
/** 겹치는 연습 스킬(W7-⑥) — 숫자와 주사위 두 줄 · 무제한 · 세 겹까지(네 번째부터는 가장 오래된 겹이 새것으로). stat = 첫 주스탯 */
export const labStackSkill = (stat: string): { name: string; data: Raw } => ({
  name: "기합", data: { eff: [fx("stat", 2, { pick: stat, dur: "turn", durN: 3 }), { ...fx("stat", 1, { pick: stat, dur: "turn", durN: 3 }), parts: [{ sign: 1, kind: "dice", v: 1, m: 4 }] }], cnt: "inf", cntN: 1, cost: "none", stack: 3 },
});
/** 고른 여러 명 연습 스킬(W7-⑦) — 세 명까지 · 체력과 첫 주스탯 · 무제한(덜 골라도 돼요) */
export const labManySkill = (stat: string): { name: string; data: Raw } => ({
  name: "둘러앉기", data: { eff: [fx("hp", 3, { tg: "picks", tgN: 3 }), fx("stat", 1, { pick: stat, tg: "picks", tgN: 3, dur: "turn", durN: 3 })], cnt: "inf", cntN: 1, cost: "none", stack: 5 },
});
type Item = (k: LabBondItemKey | "band" | "candy" | "egg2") => string;
export function labTables(x: { item: Item }): { key: LabTableKey; name: string; data: Raw }[] {
  const I = x.item;
  return [
    { key: "supply", name: "보급 상자", data: { autoW: false, rows: [{ i: I("band"), c: 1, w: 60 }, { i: I("candy"), c: 2, w: 30 }, { i: I("ring"), c: 1, w: 10 }], cost: "reward", ceil: true, ceilN: 10, ceilR: "r2", fx: true } },
    { key: "lucky", name: "행운 상자", data: { autoW: false, rows: [{ i: "cat:c1", c: 1, w: 70 }, { i: I("ring"), c: 1, w: 20 }, { i: I("egg2"), c: 1, w: 5 }, { i: I("watch"), c: 1, w: 5 }], cost: "coin", costN: 10, ceil: true, ceilN: 5, ceilR: "r3", fx: true } },
    { key: "machine", name: "뽑기 기계", data: { autoW: true, rows: [{ i: I("candy"), c: 1, w: 1 }, { i: "cat:c3", c: 1, w: 1 }, { i: I("bun"), c: 1, w: 1 }], cost: "item", costI: I("token"), costIN: 1, ceil: false, fx: false } },
  ];
}
/** 연습 탐색 표(W9-②-나) — 낮과 밤이 다른 표 · 귀한 것이 섞인 표 */
export type LabExploreKey = "bush" | "rubble";
export function labExplores(x: { item: Item }): { key: LabExploreKey; name: string; data: Raw }[] {
  const it = (ref: string, w: number, min = 1, max = min) => ({ kind: "item", ref, min, max, w });
  const cat = (ref: string, w: number, min = 1, max = min) => ({ kind: "cat", ref, min, max, w });
  const day = [it(x.item("candy"), 5, 1, 3), cat("c3", 3, 1, 2), it(x.item("band"), 2)];
  return [
    { key: "bush", name: "우거진 수풀", data: { byTz: true, rows: day, rowsT: [day, [it(x.item("band"), 4), it(x.item("ring"), 1)]] } },
    { key: "rubble", name: "무너진 창고", data: { byTz: false, rows: [it(x.item("band"), 60, 1, 2), cat("c1", 30), it(x.item("ring"), 10)], rowsT: [] } },
  ];
}
/** 탐색 표를 쓰는 진입 둘 — 한 번 뒤지면 두 번 뽑기 / 판정이 좋을수록 많이 · 대성공이면 귀한 것이 더 잘 나오게(시안의 "이렇게 써요" ④) */
export function labExploreEntries(table: (k: LabExploreKey) => string, p: string, stat: string): { key: string; place: "yard"; name: string; kind: "explore"; data: Raw }[] {
  const find = (k: string, t: LabExploreKey, cnt: unknown, rare = false) => ({ id: `${p}${k}`, t: "gain", v: { kind: "explore", name: table(t), cnt, rare, to: "presser" } });
  return [
    { key: "bush", place: "yard", name: "수풀을 헤집는다", kind: "explore", data: { blocks: [find("xf1", "bush", 2)] } },
    { key: "rubble", place: "yard", name: "무너진 창고를 뒤진다", kind: "explore", data: { blocks: [{ id: `${p}xf2`, t: "roll", v: { kind: "explore", stat, dc: 8, who: "presser", rule: "any", crit: true }, br: [{ k: "ok", ch: [find("xf3", "rubble", "1d4+1")] }, { k: "great", ch: [find("xf4", "rubble", 5, true)] }, { k: "fail", ch: [find("xf5", "rubble", 1)] }] }] } },
  ];
}
/** p = 블록 번호 앞에 붙는 글 · stat = 같이 판정하는 스탯 */
export function labBondEntries(x: { item: Item; table: (k: LabTableKey) => string; quest: string }, p: string, stat: string): { key: string; place: "market" | "rest"; name: string; kind: "act" | "search"; data: Raw }[] {
  const b = (k: string) => `${p}${k}`;
  const gain = (k: string, i: LabBondItemKey, cnt: number) => ({ id: b(k), t: "gain", v: { kind: "item", name: x.item(i), cnt, to: "presser" } });
  const say = (k: string, t: string, to = "all") => ({ id: b(k), t: "text", v: { body: [{ t }], to } });
  const draw = (k: string, t: LabTableKey, n: number, to: string) => ({ id: b(k), t: "draw", v: { table: x.table(t), n, to } });
  return [
    // 유대 — 같이 판정하면 · [효과] · 퀘스트 보상 · 조건
    { key: "cart", place: "market", name: "수레를 함께 민다", kind: "search", data: { blocks: [{ id: b("ub1"), t: "roll", v: { kind: "search", stat, dc: 8, who: "each", rule: "any" }, br: [{ k: "ok", ch: [say("ub2", "수레가 덜컹이며 언덕을 넘었다.")] }, { k: "fail", ch: [say("ub3", "수레가 제자리로 미끄러졌다.")] }] }] } },
    { key: "talk", place: "rest", name: "모닥불 앞에서 이야기한다", kind: "act", data: { blocks: [say("ub4", "불씨가 튀는 소리 사이로 이야기가 이어졌다."), { id: b("ub5"), t: "effect", v: { list: [fx("bond", 10)], who: "room" } }] } },
    { key: "quarrel", place: "rest", name: "말다툼을 벌인다", kind: "act", data: { blocks: [say("ub6", "목소리가 높아졌다."), { id: b("ub7"), t: "effect", v: { list: [fx("bond", -15)], who: "presser" } }] } },
    { key: "trust", place: "rest", name: "서로의 비밀을 털어놓는다", kind: "act", data: { hide: "lock", lock: "아직 그럴 만한 사이가 아니다.", conds: [{ what: "bond", name: "room", st: "", cmp: "ge", val: 30 }], blocks: [say("ub8", "아무에게도 하지 않은 이야기를 나눴다.")] } },
    { key: "clean", place: "market", name: "함께 하는 청소를 맡는다", kind: "act", data: { blocks: [{ id: b("ub9"), t: "quest", v: { quest: x.quest, mode: "give", to: "room" } }] } },
    // 뽑기 — 보상(바로) · 화폐(본인이 눌러요) · 아이템
    { key: "supply", place: "market", name: "보급 상자를 뜯는다", kind: "act", data: { blocks: [draw("ug1", "supply", 3, "presser")] } },
    { key: "lucky", place: "market", name: "행운 상자 앞에 선다", kind: "act", data: { blocks: [say("ug2", "상자 옆에 동전 구멍이 나 있다."), draw("ug3", "lucky", 1, "room")] } },
    { key: "machine", place: "market", name: "뽑기 기계를 찾아간다", kind: "act", data: { blocks: [draw("ug4", "machine", 2, "presser")] } },
    { key: "token", place: "market", name: "뽑기 토큰을 줍는다", kind: "act", data: { blocks: [gain("ug5", "token", 4), gain("ug6", "charm", 1), { id: b("ug7"), t: "gain", v: { kind: "coin", cnt: 30, to: "presser" } }] } },
  ];
}
export const labBondQuest = (rest: string): { name: string; data: Raw } => ({ name: "함께 하는 청소", data: { d: "쉼터를 같이 치우자.", from: "block", goals: [{ k: "place", x: rest }], rewC: 5, rewB: 5, rep: "again" } });
