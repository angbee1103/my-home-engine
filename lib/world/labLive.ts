/**
 * 펫 · 생존 게이지의 연습 재료(W7-④ · D11-W7-4 10장) — [장소 연습실 열기]가 다른 연습 것과 같이 놓아요(labPlaces.ts). 이름은 지어낸 것이에요.
 * - 게이지 넷: 턴마다(0이면 체력이 깎임) · 실제 1시간마다(0인 동안 힘 −2) · 세계 일차마다 · 잠자기마다
 * - 펫 셋: 버프만(단계마다 효과 따로 · 안 배고픔) · 직접 공격(소환 판정 · 실제 1시간마다 배고픔) · 턴마다 배고픈 것
 * - 물건이 펫 · 게이지를 가리키고(알 · 얼음물) 펫 · 게이지도 물건을 가리켜서(먹이 · 채우는 아이템), 물건의 효과는 번호가 정해진 뒤 이어요(doors/lab.ts의 tieLive)
 */
type Raw = Record<string, unknown>;
export const LAB_GAUGE_KEYS = ["hunger", "warm", "mood", "wood"] as const;
export type LabGaugeKey = (typeof LAB_GAUGE_KEYS)[number];
export const LAB_GAUGE_NAME: Record<LabGaugeKey, string> = { hunger: "배고픔", warm: "체온", mood: "기분", wood: "땔감" };
export const LAB_PET_KEYS = ["dog", "crow", "cat"] as const;
export type LabPetKey = (typeof LAB_PET_KEYS)[number];
export const LAB_PET_NAME: Record<LabPetKey, string> = { dog: "떠돌이 개", crow: "까마귀", cat: "길고양이" };
export type LabLiveItemKey = "can" | "warmer" | "ice" | "jerky" | "egg2";

const fx = (k: string, v: number, o: Raw = {}) => ({ k, pick: "", tg: "me", parts: v ? [{ sign: v < 0 ? -1 : 1, kind: "num", v: Math.abs(v) }] : [], min: null, max: null, unit: "n", dur: "now", cond: "none", ...o });
const thing = (name: string, d: string, o: Raw = {}): { name: string; data: Raw } => ({ name, data: { cat: "c1", rar: "r1", d, say: "", eff: [], when: "any", stack: 10, sell: 1, ...o } });
export const LAB_LIVE_ITEMS: readonly { key: LabLiveItemKey; name: string; data: Raw }[] = [
  { key: "can", ...thing("통조림", "뚜껑을 따면 바로 먹을 수 있다.", { say: "통조림을 비웠다" }) },
  { key: "warmer", ...thing("핫팩", "흔들면 따뜻해진다.", { say: "핫팩을 품에 넣었다" }) },
  // 효과 "생존 게이지 ±" — 채우기만 되는 게이지 쪽 칸과 달리 뺄 수도 있어요
  { key: "ice", ...thing("얼음물", "시원하지만 몸이 식는다.", { say: "얼음물을 들이켰다" }) },
  { key: "jerky", ...thing("육포", "짭짤하다. 동물이 좋아한다.") },
  { key: "egg2", ...thing("이불에 싼 바구니", "안에서 가르랑거리는 소리가 난다.", { say: "바구니를 열었다", stack: 1 }) },
];
/** 물건의 효과(번호가 정해진 뒤) */
export const labLiveEff = (x: { gauge: (k: LabGaugeKey) => string; pet: (k: LabPetKey) => string }): { name: string; eff: Raw[] }[] => [
  { name: "얼음물", eff: [fx("gauge", 20, { pick: x.gauge("hunger") }), fx("gauge", -45, { pick: x.gauge("warm") })] },
  { name: "이불에 싼 바구니", eff: [fx("pet_get", 0, { pick: x.pet("cat") })] },
];
type Ids = { item: (k: LabLiveItemKey) => string; stat: string; look: string };
export function labGauges(x: Ids): { key: LabGaugeKey; data: Raw }[] {
  return [
    { key: "hunger", data: { start: 100, when: "turn", amt: 5, zeroE: [fx("hp", -5)], fill: [{ i: x.item("can"), v: 40 }] } },
    { key: "warm", data: { start: 80, when: "hour", hours: 1, amt: 10, zeroE: [fx("stat", -2, { pick: x.stat, dur: "always" })], fill: [{ i: x.item("warmer"), v: 60 }] } },
    { key: "mood", data: { start: 60, when: "day", amt: 20, zeroE: [], fill: [{ i: x.item("warmer"), v: 10 }] } },
    { key: "wood", data: { start: 50, when: "sleep", amt: 25, zeroE: [fx("hp", -10)], fill: [] } },
  ];
}
export function labPets(x: Ids): { key: LabPetKey; data: Raw }[] {
  const up = (v: number) => [fx("roll_search", v, { dur: "always" })];
  return [
    {
      key: "dog",
      data: {
        hp: 30, role: "buff", buff: up(1), byS: true, withN: 5, get: "reward", hunger: { when: "none" }, feeds: [{ item: x.item("jerky"), hp: 10, grow: 10 }, { item: x.item("can"), hp: 5, grow: 0 }],
        stages: [{ n: "강아지", a: 0, h: "낯선 냄새에 짖는다", buff: up(1) }, { n: "어린 개", a: 10, h: "숨은 것을 곧잘 찾는다", buff: up(2) }, { n: "다 자란 개", a: 30, h: "냄새만으로 길을 찾는다", buff: [...up(3), fx("stat", 1, { pick: x.look, dur: "always" })] }],
      },
    },
    { key: "crow", data: { hp: 10, role: "atk", atk: [{ sign: 1, kind: "dice", v: 1, m: 6 }], buff: [fx("roll_explore", 1, { dur: "always" })], get: "summon", ss: x.look, sv: 9, hunger: { when: "hour", every: 1, amt: 4 }, feeds: [{ item: x.item("jerky"), hp: 6, grow: 0 }] } },
    { key: "cat", data: { hp: 12, role: "buff", buff: [fx("stat", 1, { pick: x.look, dur: "always" })], withN: 2, hunger: { when: "turn", amt: 3 }, feeds: [{ item: "cat:c1", hp: 6, grow: 3 }], stages: [{ n: "새끼", a: 0, h: "무릎에서 잔다" }, { n: "어른", a: 6, h: "밤눈이 밝다" }] } },
  ];
}
/** p = 블록 번호 앞에 붙는 글 */
export function labLiveEntries(x: { item: (k: LabLiveItemKey) => string; gauge: (k: LabGaugeKey) => string; pet: (k: LabPetKey) => string }, p: string): { key: string; place: "market" | "rest" | "yard"; name: string; kind: "act" | "search"; data: Raw }[] {
  const b = (k: string) => `${p}${k}`;
  const gain = (k: string, i: LabLiveItemKey, cnt: number) => ({ id: b(k), t: "gain", v: { kind: "item", name: x.item(i), cnt, to: "presser" } });
  const say = (k: string, t: string, to = "all") => ({ id: b(k), t: "text", v: { body: [{ t }], to } });
  return [
    { key: "box", place: "market", name: "구호 상자를 연다", kind: "act", data: { blocks: [gain("lx1", "can", 3), gain("lx2", "warmer", 2), gain("lx3", "ice", 2), gain("lx4", "jerky", 5), gain("lx5", "egg2", 1)] } },
    { key: "dog", place: "market", name: "떠돌이 개에게 손을 내민다", kind: "act", data: { blocks: [say("ld1", "젖은 코가 손바닥에 닿았다."), { id: b("ld2"), t: "gain", v: { kind: "pet", name: x.pet("dog"), to: "presser" } }] } },
    { key: "crow", place: "market", name: "까마귀를 부른다", kind: "act", data: { blocks: [{ id: b("lc1"), t: "gain", v: { kind: "pet", name: x.pet("crow"), to: "presser" } }] } },
    // 펫이 있는 캐릭터에게만 보여요(조건 "펫") · 조사라서 함께하면 자라요
    { key: "walk", place: "market", name: "펫과 골목을 뒤진다", kind: "search", data: { hide: "hide", conds: [{ what: "pet", name: "", st: "has", cmp: "eq", val: 0 }], blocks: [{ id: b("lw1"), t: "roll", v: { kind: "search", dc: 5, who: "presser" }, br: [{ k: "ok", ch: [say("lw2", "킁킁거리더니 종이 뭉치를 물어 왔다.")] }, { k: "fail", ch: [say("lw3", "나비만 쫓다 돌아왔다.")] }] }] } },
    { key: "wind", place: "market", name: "찬바람을 맞는다", kind: "act", data: { blocks: [say("lv1", "이가 딱딱 부딪친다."), { id: b("lv2"), t: "effect", v: { list: [fx("gauge", -60, { pick: x.gauge("warm") })], who: "presser" } }] } },
    { key: "stove", place: "rest", name: "모닥불을 쬔다", kind: "act", data: { blocks: [say("ls1", "손끝부터 녹는다."), { id: b("ls2"), t: "effect", v: { list: [fx("gauge", 30, { pick: x.gauge("warm") })], who: "room" } }] } },
    { key: "nap", place: "rest", name: "한숨 잔다", kind: "act", data: { blocks: [{ id: b("ln1"), t: "time", v: { mode: "next", sleep: true, msg: "자고 일어나니 {시간대}이다." } }] } },
  ];
}
