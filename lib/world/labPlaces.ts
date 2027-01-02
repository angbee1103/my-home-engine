/**
 * 장소 연습실(W5-① · 28 문서 8-2 W5 몫 · D11-W5-1 7장) — 시험용 홈의 GM이 상태 칸 › 연습 › [장소 연습실 열기]를 누르면 그 세계에 놓이는 장소 · 연결 · 진입.
 * 기능 테스트 세계의 장면(tests/world/feature)도 이 재료를 그대로 써요 — "입김 검문"(10 문서 3장 G) + 실험 마당 + 해금 전 · 핀 없는 · 핀 조건 장소.
 *
 * - 열쇠(key)는 이 파일 안의 이름이에요. 세계에 놓을 때 번호(id)를 새로 받아요(다시 열면 같은 이름의 장소 · 플래그 · 아이템을 그대로 써요).
 * - 장소 이름 · 사람 이름은 지어낸 것이에요. 버튼 글에 하는 일이 그대로 적혀 있어요(대화에 "연습실" 꼬리표는 안 띄워요 — 몰입 규칙).
 */

import { LAB_TIMBER, LAB_TIMBER_COIN, type LabFacKey } from "./labBase";
import { labLetterEntries, labLetterQuest } from "./labLetter";
import { LAB_BOND_ITEMS, labBondEntries, labBondQuest, labExploreEntries, type LabBondItemKey, type LabExploreKey, type LabTableKey } from "./labBond";
import { LAB_LIVE_ITEMS, labLiveEntries, type LabGaugeKey, type LabLiveItemKey, type LabPetKey } from "./labLive";
import { LAB_CRAFT_ITEMS, LAB_PARCEL, type LabCraftItemKey, type LabRecipeKey } from "./labCraft";

type Raw = Record<string, unknown>;
export type LabPlaceKey = "gate" | "bunker" | "iso" | "alley" | "yard" | "secret" | "hall" | "ruin" | "f1" | "f2" | "b1" | "store" | "herb" | "swamp" | "rad" | "rest" | "market";
/** 놓는 차례(지역 줄이 안쪽 장소보다 먼저 — 바깥 열쇠) */
export const LAB_PLACE_KEYS: readonly LabPlaceKey[] = ["ruin", "gate", "bunker", "iso", "alley", "yard", "secret", "hall", "f1", "f2", "b1", "store", "herb", "swamp", "rad", "rest", "market"];
export type LabFlagKey = "pass" | "wanted" | "lab" | "tut" | "ruin" | "exiled";
export type LabItemKey = "permit" | "stamp" | "pill" | "bar" | "candy" | "rot" | "band" | "ledger" | LabCraftItemKey | LabLiveItemKey | LabBondItemKey;
export type LabMpcKey = "gran" | "guard" | "night" | "keeper" | "medic";
/** 퀘스트 · 교육 · 게시판 연습(W6-②) */
export type LabQuestKey = "band" | "rest" | "rumor" | "warm" | "sweet" | "ledger" | "secret" | "reply" | "pair";
export type LabTrainKey = "body" | "aid" | "herb";
export type LabBoardKey = "notice" | "gossip";
/** 플래그 — 통행 허가(그 대화방만) · 수배 중(그 캐릭터만) · 연구실 해금(세계) · 튜토리얼 끝(그 캐릭터만) */
export const LAB_PLACE_FLAGS: readonly { key: LabFlagKey; name: string; scope: "world" | "room" | "char" }[] = [
  { key: "pass", name: "통행 허가", scope: "room" },
  { key: "wanted", name: "수배 중", scope: "char" },
  { key: "lab", name: "연구실 해금", scope: "world" },
  { key: "tut", name: "튜토리얼 끝", scope: "char" },
  { key: "ruin", name: "폐건물 해금", scope: "world" },
  // 장면 10(W6-①): 벙커에서 추방(그 캐릭터만 — 벙커의 들어가는 조건이 "꺼져 있음"을 봐요 · 켜지면 벙커 안 모든 방에서 내보내져요)
  { key: "exiled", name: "벙커 추방", scope: "char" },
];
/** 아이템 — 거주증 · 입김 확인 도장(주고받을 수 없음) */
export const LAB_PLACE_ITEMS: readonly { key: LabItemKey; name: string; data: Raw }[] = [
  { key: "permit", name: "거주증", data: { cat: "c1", rar: "r1", d: "검문을 쉽게 지나는 증명서", say: "", eff: [], when: "any", stack: 10 } },
  { key: "stamp", name: "입김 확인 도장", data: { cat: "c1", rar: "r1", d: "감염 검사를 마친 표시", say: "", eff: [], when: "any", stack: 10, give: false } },
  // 시간 연습(W5-③-가) — 효과 "행동 횟수 채우기" · "행동 횟수 +1(오늘 하루)"
  { key: "pill", name: "각성제", data: { cat: "c1", rar: "r1", d: "탐색 횟수를 가득 채운다", say: "", eff: [{ k: "act_refill", pick: "explore", tg: "me", parts: [], min: null, max: null, unit: "n", dur: "now", cond: "none" }], when: "any", stack: 10, buy: 20, sell: 8 } },
  { key: "bar", name: "에너지 바", data: { cat: "c1", rar: "r1", d: "오늘 하루 탐색을 한 번 더 할 수 있다", say: "", eff: [{ k: "act_max", pick: "explore", tg: "me", parts: [{ sign: 1, kind: "num", v: 1 }], min: null, max: null, unit: "n", dur: "day", cond: "none" }], when: "any", stack: 10, buy: 12, sell: 4 } },
  // 상점 · 선물 연습(W6-①): 좋아하는 · 싫어하는 선물 · 파는 물건 · 중요 아이템(못 팔고 못 줌 — Y88)
  { key: "candy", name: "사탕", data: { cat: "c1", rar: "r1", d: "알록달록한 사탕", say: "", eff: [], when: "any", stack: 20, buy: 2, sell: 1 } },
  { key: "rot", name: "썩은 통조림", data: { cat: "c1", rar: "r1", d: "뚜껑이 부풀어 있다", say: "", eff: [], when: "any", stack: 10, sell: 1 } },
  { key: "band", name: "깨끗한 붕대", data: { cat: "c1", rar: "r1", d: "체력 +10", say: "", eff: [{ k: "hp", pick: "", tg: "me", parts: [{ sign: 1, kind: "num", v: 10 }], min: null, max: null, unit: "n", dur: "now", cond: "none" }], when: "any", stack: 10, buy: 15, sell: 5 } },
  { key: "ledger", name: "낡은 장부", data: { cat: "c4", rar: "r1", d: "누군가의 거래 기록", say: "", eff: [], when: "any", stack: 1 } },
  // 제작 · 키우기(W7-①)
  ...LAB_CRAFT_ITEMS,
  ...LAB_LIVE_ITEMS,
  ...LAB_BOND_ITEMS,
];

/**
 * 연습 MPC(W6-① · D11-W6-1 7장) — 상인 할머니(상점 · 선물 · 단계 셋 · 단계 가격) · 경비원(선물만 · 밤에만) · 밤 손님(상점만 · 밤에만) · 벙커 관리인(장면 10 — 호감도로 떠나는 방식이 갈림).
 * 칸은 시안 KD.mp 그대로(lib/world/mpcs.ts). 단계 번호는 MPC 안에서만 쓰는 열쇠예요
 */
export const LAB_MPC_KEYS: readonly LabMpcKey[] = ["gran", "guard", "night", "keeper", "medic"];
/** 게시판 둘(목록 설정 `boards` — W6-②): 건 것 모두 / 한 시간마다 하나씩 바뀜 */
export const LAB_BOARDS: readonly { key: LabBoardKey; id: string; n: string; m: "gm" | "rand"; c: number; h: number }[] = [
  { key: "notice", id: "labnotice", n: "장터 게시판", m: "gm", c: 3, h: 24 },
  { key: "gossip", id: "labgossip", n: "소문 게시판", m: "rand", c: 1, h: 1 },
];
/** 하루에 받는 훈련(행동 횟수 — 이미 정해 둔 값이 있으면 그대로) */
export const LAB_TRAIN_DAY = 5;
/** 교육 셋(W6-② · D11-W6-2 7장): 값만 · 호감도 단골부터(물건 값) · 판정 있음 */
export function labTrains(x: LabIds): { key: LabTrainKey; name: string; data: Raw }[] {
  const s = x.stat ?? "s1";
  // 약초 감별은 "관찰"로(없는 세계면 둘째 주스탯) — 체력 단련으로 첫 주스탯이 끝까지 올라도 막히지 않게(D11-W6-2 11장)
  const look = x.look ?? s;
  return [
    { key: "body", name: "체력 단련", data: { say: "숨이 턱까지 차오를 때까지.", stat: s, amt: 1, coin: 10, chk: "no", day: 2 } },
    { key: "aid", name: "응급 처치 요령", data: { say: "붕대 감는 법부터 다시 배우자고.", stat: s, amt: 2, item: x.item("band"), itemN: 1, chk: "no", day: 1 } },
    { key: "herb", name: "약초 감별", data: { say: "냄새만으로 맞혀 보게.", stat: look, amt: 1, coin: 5, chk: "yes", cs: look, cv: 8, day: 3 } },
  ];
}
/** 퀘스트 여덟(W6-② · 나중에 편지는 W7-③): 건네기 · 장소 가기 · 플래그 · 판정 성공 · 하루마다 · 블록이 주는 것(중요 아이템 잠금) · 받는 조건이 있는 것(단골만) */
export function labQuests(x: LabIds): { key: LabQuestKey; name: string; data: Raw }[] {
  const M = (k: LabMpcKey) => x.mpc?.(k) ?? "";
  const bd = (k: LabBoardKey) => LAB_BOARDS.find((b) => b.key === k)!.id;
  return [
    { key: "band", name: "붕대 배달", data: { d: "의사가 깨끗한 붕대를 급하게 찾는다.", from: "mpc", mpc: M("medic"), goals: [{ k: "give", x: x.item("band"), c: 2 }], rewC: 30, rewL: [{ m: M("medic"), v: 20 }], rep: "again" } },
    { key: "rest", name: "쉼터 둘러보기", data: { d: "쉼터가 아직 쓸 만한지 보고 와 달라는 쪽지.", from: "board", board: bd("notice"), goals: [{ k: "place", x: x.place("rest") }], rewI: [{ i: x.item("candy"), c: 3 }], rep: "once" } },
    { key: "rumor", name: "연구실 소문", data: { d: "마당 어딘가에 숨은 문이 있다고 한다.", from: "board", board: bd("notice"), goals: [{ k: "flag", x: x.flag("lab"), t: "숨은 문을 여는 방법 찾기" }], rewE: [{ k: "hp", pick: "", tg: "me", parts: [{ sign: 1, kind: "num", v: 10 }], min: null, max: null, unit: "n", dur: "now", cond: "none" }], rep: "once" } },
    { key: "warm", name: "몸풀기", data: { d: "가볍게 몸을 풀어 보자.", from: "board", board: bd("gossip"), goals: [{ k: "roll", x: x.stat ?? "s1" }], rewC: 10, rep: "again" } },
    { key: "sweet", name: "오늘의 단것", data: { d: "누군가 매일 사탕을 하나씩 찾는다.", from: "board", board: bd("gossip"), goals: [{ k: "give", x: x.item("candy"), c: 1 }], rewC: 5, rep: "daily" } },
    { key: "ledger", name: "할머니의 장부", data: { d: "잃어버린 장부를 찾아 돌려주자.", from: "block", goals: [{ k: "give", x: x.item("ledger"), c: 1 }], rewI: [{ i: x.item("bar"), c: 1 }], rewL: [{ m: M("gran"), v: 5 }], rep: "once", retake: false } },
    { key: "secret", name: "단골만 아는 일", data: { d: "할머니가 믿는 사람에게만 맡기는 일.", from: "board", board: bd("notice"), conds: [bond(M("gran"), "ge", 20)], goals: [{ k: "place", x: x.place("store") }, { k: "roll", x: x.stat ?? "s1" }], rewC: 50, rep: "once", invite: false } },
    // 나중에 편지(W7-③) — 게시판 퀘스트라 보낸 MPC를 따로 골라요
    { key: "reply", ...labLetterQuest({ item: x.item, mpc: M, board: bd("notice") }) },
    // 보상에 유대(W7-⑤) — 같이 완료한 사람들끼리 올라요
    { key: "pair", ...labBondQuest(x.place("rest")) },
  ];
}
/** 장면 10의 기준 — 보통(거절 · 몰래 떠나기)부터 · 높음(허락 · 보급품)부터 */
export const LAB_KEEP = { mid: 10, high: 30 } as const;
export function labMpcs(x: LabIds): { key: LabMpcKey; name: string; data: Raw }[] {
  const I = x.item;
  const night = [{ what: "tz", name: "1", st: "", cmp: "eq", val: 0 }];
  return [
    {
      key: "gran", name: "상인 할머니",
      data: {
        d: "장터 모퉁이에서 물건을 파는 할머니.", place: x.place("market"), cShop: true, cGift: true, loveOn: true,
        stages: [{ id: "s1", n: "낯섦", a: 0 }, { id: "s2", n: "단골", a: 20 }, { id: "s3", n: "손주 같음", a: 60 }],
        adj: [{ s: "s2", v: -10 }, { s: "s3", v: -20 }],
        likes: [{ i: I("candy"), v: 10 }], hates: [{ i: I("rot"), v: 5 }], other: 1,
        lines: [{ w: "always", t: "어서 와. 필요한 거 있으면 골라 봐." }, { w: "always", t: "요즘은 붕대가 잘 팔려." }, { w: "st:s2", t: "단골 왔네! 오늘은 뭘 줄까?" }, { w: "st:s3", t: "우리 손주 왔구나." }, { w: "tz:1", t: "밤엔 위험하니 일찍 들어가." }],
        sell: [{ i: I("band"), p: null, k: "inf", n: 1 }, { i: I("candy"), p: 3, k: "n", n: 3 }, { i: I("pill"), p: null, k: "day", n: 2 }, { i: "cat:c1", p: null, k: "inf", n: 1 }],
        buy: [{ i: I("band"), p: null }, { i: I("candy"), p: null }, { i: I("rot"), p: null }, { i: I("ledger"), p: 5 }],
      },
    },
    {
      key: "guard", name: "경비원",
      data: { d: "밤에만 장터를 지키는 사람.", place: x.place("market"), conds: night, cGift: true, loveOn: true, stages: [{ id: "a", n: "낯섦", a: 0 }, { id: "b", n: "말동무", a: 40 }], other: 2, lines: [{ w: "always", t: "…늦었어. 조심해." }] },
    },
    {
      key: "night", name: "밤 손님",
      data: { d: "밤에만 보따리를 푸는 떠돌이 상인.", place: x.place("market"), conds: night, cShop: true, lines: [{ w: "always", t: "밤에만 문을 열지." }], sell: [{ i: I("bar"), p: 8, k: "inf", n: 1 }], buy: [{ i: I("candy"), p: 2 }] },
    },
    {
      key: "keeper", name: "벙커 관리인",
      data: {
        d: "벙커의 출입을 맡은 사람.", place: x.place("bunker"), cGift: true, loveOn: true,
        stages: [{ id: "k1", n: "의심", a: 0 }, { id: "k2", n: "보통", a: LAB_KEEP.mid }, { id: "k3", n: "신뢰", a: LAB_KEEP.high }],
        likes: [{ i: I("candy"), v: 5 }], other: 1, lines: [{ w: "always", t: "규칙은 규칙이야." }, { w: "st:k3", t: "자네라면 믿을 수 있지." }],
      },
    },
    // 교육 · 퀘스트를 여는 MPC(W6-②) — 단골이 되면 "응급 처치 요령"이 열려요
    {
      key: "medic", name: "떠돌이 의사",
      data: {
        d: "낡은 왕진 가방을 든 의사.", place: x.place("market"), cGift: true, cEdu: true, cQuest: true, loveOn: true,
        stages: [{ id: "m1", n: "낯섦", a: 0 }, { id: "m2", n: "단골", a: 20 }], likes: [{ i: I("band"), v: 5 }], other: 1,
        lines: [{ w: "always", t: "어디가 아픈가?" }, { w: "st:m2", t: "자네 왔군. 오늘은 뭘 배우고 싶나?" }],
        edu: [{ t: x.train?.("body") ?? "", s: "" }, { t: x.train?.("aid") ?? "", s: "m2" }, { t: x.train?.("herb") ?? "", s: "" }],
      },
    },
  ];
}
/** 시간 연습(W5-③-가) — 시간대 둘 · 탐색 하루 2번(연습실을 열면 세계 설정에 놓여요 — 세계 설정에서 바꿀 수 있어요) */
export const LAB_TZ = ["낮", "밤"] as const;
export const LAB_EXPLORE = 2;
/** 감염 기준(오염도 — 이하면 도장) · 통행료(화폐) · 비밀 연구실의 이동 비용(화폐) */
export const LAB_INFECT = 30;
export const LAB_FEE = 5;
export const LAB_SECRET_COST = 2;
/** 처음 장소 */
export const LAB_START: LabPlaceKey = "yard";

/** stat = 그 세계의 첫 주스탯(쉼터의 "머무는 동안 +1") */
export type LabIds = { place: (k: LabPlaceKey) => string; flag: (k: LabFlagKey) => string; item: (k: LabItemKey) => string; stat?: string; /** "관찰" 스탯(약초 감별) */ look?: string; /** 연습 MPC(W6-① — 없으면 빈 번호) */ mpc?: (k: LabMpcKey) => string; /** 연습 퀘스트 · 교육(W6-②) */ quest?: (k: LabQuestKey) => string; train?: (k: LabTrainKey) => string; /** 연습 레시피(W7-①) */ recipe?: (k: LabRecipeKey) => string; /** 연습 시설(W7-②) */ fac?: (k: LabFacKey) => string; /** 연습 게이지 · 펫(W7-④) */ gauge?: (k: LabGaugeKey) => string; pet?: (k: LabPetKey) => string; /** 뽑기 표(W7-⑤) */ table?: (k: LabTableKey) => string; /** 탐색 표(W9-②-나) */ explore?: (k: LabExploreKey) => string };
/** isArea = 지역 줄 · area = 안쪽 장소가 속한 지역(W5-② — 표의 칸 is_area · area_id) */
export type LabPlace = { key: LabPlaceKey; name: string; kind: "normal" | "camp" | "danger"; data: Raw; isArea?: boolean; area?: LabPlaceKey };
/** 지역의 들어가는 조건(오염도) — 이 값 이하만 · 방 전원(P25) */
export const LAB_RUIN_POL = 50;
export type LabPlaceEntry = { key: string; place: LabPlaceKey; name: string; kind: "act" | "search" | "explore" | "mpc" | "shop" | "board" | "facility"; data: Raw };

const T = (id: string, body: string, v: Raw = {}) => ({ id, t: "text", v: { body: [{ t: body }], ...v } });
/** MPC가 말하는 글(W6-①) · 효과 "호감도" · 조건 "호감도" */
const say = (id: string, mpc: string, body: string, v: Raw = {}) => T(id, body, { who: "mpc", mpc, ...v });
const favor = (mpc: string, v: number) => ({ k: "favor", pick: mpc, tg: "me", parts: [{ sign: v < 0 ? -1 : 1, kind: "num", v: Math.abs(v) }], min: null, max: null, unit: "n", dur: "now", cond: "none" });
const bond = (mpc: string, cmp: "ge" | "le", val: number) => ({ what: "bond", name: mpc, st: "", cmp, val });
const on = (flag: string, st: "on" | "off" = "on") => ({ what: "flag", name: flag, st, cmp: "eq", val: 0 });
/** 지도 핀 자리(W5-③-나 — 장소 · 지도 편집(W9-③) 전이라 연습실 장소에 미리 적어 둬요 · 그림 안의 %) */
const at = (x: number, y: number) => ({ m: "always", x, y });
/** 장소 효과 한 줄(대상은 늘 그 장소에 있는 사람 — room) */
const fx = (k: string, v: number, dur: string, o: Raw = {}) => ({ k, pick: "", tg: "room", parts: [{ sign: v < 0 ? -1 : 1, kind: "num", v: Math.abs(v) }], min: null, max: null, unit: "n", dur, cond: "none", ...o });

/** 장소 일곱 · 연결 둘(검문소 → 벙커 내부는 "여기서 가기만" · 실험 마당 ↔ 검문소 · 실험 마당 ↔ 비밀 연구실) */
export function labPlaces(x: LabIds): { places: LabPlace[]; links: { a: string; b: string; dir: "both" | "one" }[] } {
  const P = x.place;
  return {
    places: [
      { key: "gate", name: "검문소", kind: "normal", data: { text: "철조망 너머로 검문관이 손짓한다.", when: "first", pin: at(26, 42) } },
      {
        key: "bunker", name: "벙커 내부", kind: "camp",
        // 장소 조건이 문이에요(통행 허가 켜짐 + 도장 보유 · 방 전원) — 진입의 보이는 조건은 누른 사람만 보기 때문
        // 내보내기(W5-② · D11 9-3): 도장을 잃으면 검문소로
        data: { text: "두꺼운 문이 닫히고 공기가 따뜻해진다.", when: "every", conds: [on(x.flag("pass")), { what: "item", name: x.item("stamp"), st: "", cmp: "ge", val: 1 }, on(x.flag("exiled"), "off")], who: "all", lock: "검문을 마친 사람만 들어갈 수 있다.", kick: true, kick_to: P("gate"), pin: { ...at(11, 20), z: 130 } },
      },
      { key: "iso", name: "격리실", kind: "normal", data: { text: "하얀 방. 문은 밖에서 잠긴다.", when: "first", pin: at(14, 72) } },
      { key: "alley", name: "뒷골목", kind: "danger", data: { text: "젖은 골목에 발소리가 울린다.", pin: { m: "none" } } },
      { key: "yard", name: "실험 마당", kind: "normal", data: { text: "넓은 마당. 이것저것 시험해 볼 수 있다.", pin: at(48, 52) } },
      { key: "secret", name: "비밀 연구실", kind: "danger", data: { text: "먼지 쌓인 기계가 낮게 웅웅거린다.", unlock: "flag", unlock_flag: x.flag("lab"), cost: { on: true, rows: [{ k: "coin", n: LAB_SECRET_COST }] }, pin: at(46, 14) } },
      // 핀 등장 조건 — 튜토리얼을 마친 캐릭터가 방에 한 명이라도 있으면 그 방 지도에(장면 8)
      { key: "hall", name: "안내소", kind: "normal", data: { text: "게시판에 오늘의 공지가 붙어 있다.", pin: { ...at(32, 84), m: "cond", conds: [on(x.flag("tut"))] } } },
      // 지역(W5-② · D6c): 폐건물 — 해금 전 · 들어갈 때만 보는 오염도 조건(방 전원) · 연결된 곳만 지도에. 안쪽 1층(처음 · 나갈 수 있음) · 2층 · 지하(나갈 수 있음)
      {
        key: "ruin", name: "폐건물", kind: "danger", isArea: true,
        data: { unlock: "flag", unlock_flag: x.flag("ruin"), conds: [{ what: "bar", name: "pol", st: "", cmp: "le", val: LAB_RUIN_POL }], who: "all", lock: "오염된 사람은 들어갈 수 없다.", area_start: P("f1"), near_only: true, pin: at(82, 16) },
      },
      { key: "f1", name: "1층", kind: "danger", area: "ruin", data: { text: "깨진 유리문 너머로 로비가 보인다.", can_exit: true, pin: at(30, 66) } },
      { key: "f2", name: "2층", kind: "danger", area: "ruin", data: { text: "복도 끝까지 형광등이 깜빡인다.", pin: at(30, 24) } },
      { key: "b1", name: "지하", kind: "danger", area: "ruin", data: { text: "물 떨어지는 소리가 울린다. 비상구 표시가 희미하다.", when: "every", can_exit: true, pin: at(72, 70) } },
      // ── 시간 연습(W5-③-가): 이동 비용 "행동 횟수" · 장소 효과 넷(들어올 때 · 턴마다 · 실제 N시간마다 · 머무는 동안) ──
      { key: "store", name: "창고 뒤편", kind: "normal", data: { text: "무너진 선반 사이로 좁은 길이 나 있다.", cost: { on: true, rows: [{ k: "act", x: "explore", n: 1 }, ...(x.gauge ? [{ k: "gauge", x: x.gauge("hunger"), n: 10 }] : [])] }, pin: at(72, 60) } },
      { key: "herb", name: "약초밭", kind: "camp", data: { text: "쌉싸름한 풀냄새가 난다.", eff: { on: true, list: [fx("hp", 5, "enter")] }, pin: at(58, 86) } },
      { key: "swamp", name: "유독 늪", kind: "danger", data: { text: "발밑에서 거품이 올라온다.", eff: { on: true, list: [fx("hp", -3, "pturn")] }, pin: at(88, 80) } },
      { key: "rad", name: "방사능 구역", kind: "danger", data: { text: "계측기 바늘이 끝까지 넘어가 있다.", eff: { on: true, list: [fx("hp", -1, "phour", { durN: 1 })] }, pin: { ...at(90, 46), z: 70 } } },
      { key: "rest", name: "쉼터", kind: "camp", data: { text: "낡은 소파와 꺼진 난로가 있다.", eff: { on: true, list: [fx("stat", 1, "always", { pick: x.stat ?? "s1" })] }, pin: { ...at(68, 30), c: "#d0569a", s: "heart" } } },
      // ── 상점 · 호감도 · 선물 연습(W6-①) ──
      { key: "market", name: "장터", kind: "camp", data: { text: "천막 사이로 흥정하는 소리가 들린다.", pin: { ...at(36, 26), s: "diamond" } } },
    ],
    links: [
      { a: P("gate"), b: P("bunker"), dir: "one" },
      { a: P("yard"), b: P("gate"), dir: "both" },
      { a: P("yard"), b: P("secret"), dir: "both" },
      { a: P("yard"), b: P("hall"), dir: "both" },
      { a: P("yard"), b: P("ruin"), dir: "both" },
      { a: P("f1"), b: P("f2"), dir: "both" },
      { a: P("f1"), b: P("b1"), dir: "both" },
      { a: P("yard"), b: P("store"), dir: "both" },
      { a: P("yard"), b: P("herb"), dir: "both" },
      { a: P("yard"), b: P("swamp"), dir: "both" },
      { a: P("yard"), b: P("rad"), dir: "both" },
      { a: P("yard"), b: P("rest"), dir: "both" },
      { a: P("yard"), b: P("market"), dir: "both" },
    ],
  };
}

/** 장소에 달린 진입(블록 번호는 앞 글자 p를 붙여 세계 안에서 안 겹치게) */
export function labPlaceEntries(x: LabIds, p: string, stat = "s1"): LabPlaceEntry[] {
  const b = (s: string) => `${p}${s}`;
  const F = x.flag;
  const I = x.item;
  const P = x.place;
  const M = (k: LabMpcKey) => x.mpc?.(k) ?? "";
  return [
    // ── 입김 검문(검문소) ──
    {
      key: "pass", place: "gate", name: "통행 허가를 받는다", kind: "act",
      data: {
        conds: [on(F("pass"), "off")], hide: "hide",
        blocks: [{
          id: b("pa"), t: "cond", v: { what: "item", name: I("permit"), st: "", cmp: "ge", val: 1 },
          br: [
            { k: "yes", ch: [{ id: b("pa-f"), t: "flag", v: { name: F("pass"), on: true } }, T(b("pa-t"), "검문관이 거주증을 훑어보고 고개를 끄덕인다.")] },
            {
              k: "no", ch: [{
                id: b("pb"), t: "cond", v: { what: "coin", name: "", st: "", cmp: "ge", val: LAB_FEE },
                br: [
                  { k: "yes", ch: [{ id: b("pb-l"), t: "lose", v: { kind: "coin", cnt: LAB_FEE, who: "presser" } }, { id: b("pb-f"), t: "flag", v: { name: F("pass"), on: true } }, T(b("pb-t"), "통행료를 내고 허가를 받았다.")] },
                  { k: "no", ch: [T(b("pb-n"), "통행료가 모자라다.", { to: "presser" })] },
                ],
              }],
            },
          ],
        }],
      },
    },
    {
      key: "breath", place: "gate", name: "입김을 보인다", kind: "act",
      data: {
        blocks: [
          { id: b("ba"), t: "cond", v: { what: "bar", name: "pol", st: "", cmp: "le", val: LAB_INFECT }, br: [{ k: "yes", ch: [{ id: b("ba-g"), t: "gain", v: { kind: "item", name: I("stamp"), cnt: 1, to: "presser" } }, { id: b("ba-e"), t: "end", v: {} }] }] },
          {
            id: b("bc"), t: "choice", v: { q: "검문관이 앞을 막아선다.", who: "presser", opts: [{ t: "따른다" }, { t: "달아난다" }] },
            br: [
              { k: "0", ch: [{ id: b("bc-0"), t: "move", v: { place: P("iso"), who: "presser" } }] },
              {
                k: "1", ch: [{
                  id: b("bd"), t: "roll", v: { kind: "search", stat, dc: 12, who: "presser" },
                  br: [
                    { k: "ok", ch: [{ id: b("bd-f"), t: "flag", v: { name: F("wanted"), on: true, to: "presser" } }, { id: b("bd-m"), t: "move", v: { place: P("alley"), who: "presser" } }] },
                    { k: "fail", ch: [{ id: b("bd-h"), t: "effect", v: { list: [{ k: "hp", pick: "", tg: "me", parts: [{ sign: -1, kind: "num", v: 3 }], min: null, max: null, unit: "n", dur: "now", cond: "none" }], who: "presser" } }, { id: b("bd-x"), t: "move", v: { place: P("iso"), who: "presser" } }] },
                  ],
                }],
              },
            ],
          },
        ],
      },
    },
    // 장면 7: 나가면 도장 회수 · 허가 꺼짐 · 실험 마당으로(다시 오면 처음부터 검문)
    {
      key: "out", place: "gate", name: "출입구를 나선다", kind: "act",
      data: { blocks: [{ id: b("oa"), t: "lose", v: { kind: "item", name: I("stamp"), cnt: 9, who: "room" } }, { id: b("ob"), t: "flag", v: { name: F("pass"), on: false } }, { id: b("oc"), t: "move", v: { place: P("yard"), who: "room" } }] },
    },
    // 장면 9: 구출 — 숨어들기(판정 성공한 사람만 격리실로) · 함께 빠져나가기(인원 2 이상 · 협동)
    {
      key: "sneak", place: "gate", name: "격리 구역에 숨어든다", kind: "act",
      data: { blocks: [{ id: b("sa"), t: "roll", v: { kind: "search", stat, dc: 0, who: "presser" }, br: [{ k: "ok", ch: [{ id: b("sa-m"), t: "move", v: { place: P("iso"), who: "branch" } }] }, { k: "fail", ch: [T(b("sa-f"), "경비에게 들킬 뻔했다.", { to: "presser" })] }] }] },
    },
    {
      key: "escape", place: "iso", name: "함께 빠져나간다", kind: "act",
      data: { conds: [{ what: "room", name: "", st: "", cmp: "ge", val: 2 }], hide: "lock", lock: "혼자서는 문을 열 수 없다.", blocks: [{ id: b("ea"), t: "roll", v: { kind: "search", stat, dc: 0, who: "coop", coop: 2 }, br: [{ k: "ok", ch: [{ id: b("ea-m"), t: "move", v: { place: P("gate"), who: "room" } }] }] }] },
    },
    // ── 실험 마당: [이동]의 대상 넷 · 해금 ──
    { key: "m-room", place: "yard", name: "모두 검문소로 · 방째", kind: "act", data: { blocks: [{ id: b("ma"), t: "move", v: { place: P("gate"), who: "room" } }, T(b("ma-t"), "모두 검문소에 왔다.")] } },
    { key: "m-me", place: "yard", name: "나만 격리실로 · 새 방", kind: "act", data: { blocks: [{ id: b("mb"), t: "move", v: { place: P("iso"), who: "presser" } }, T(b("mb-t"), "혼자 격리실에 들어왔다.")] } },
    { key: "m-split", place: "yard", name: "골라서 뒷골목으로", kind: "act", data: { blocks: [{ id: b("mc"), t: "move", v: { place: P("alley"), who: "split" } }, T(b("mc-t"), "골목으로 갈 사람이 정해졌다.")] } },
    {
      key: "m-branch", place: "yard", name: "판정 성공만 격리실로", kind: "search",
      data: { blocks: [{ id: b("md"), t: "roll", v: { kind: "search", stat, dc: 8, who: "each", rule: "any" }, br: [{ k: "ok", ch: [{ id: b("md-m"), t: "move", v: { place: P("iso"), who: "branch" } }] }, { k: "fail", ch: [T(b("md-f"), "실패한 사람은 남았다.", { to: "branch" })] }] }] },
    },
    { key: "unlock", place: "yard", name: "비밀 연구실 열기", kind: "act", data: { blocks: [{ id: b("ua"), t: "flag", v: { name: F("lab"), on: true } }, T(b("ua-t"), "어딘가에서 철컥, 문이 풀리는 소리가 났다.")] } },
    { key: "lock", place: "yard", name: "비밀 연구실 잠그기", kind: "act", data: { blocks: [{ id: b("la"), t: "flag", v: { name: F("lab"), on: false } }] } },
    // 탐색(진입 종류 · 판정 종류 "탐색" — 세계 설정 › 시스템의 탐색을 끄면 안 보여요)
    { key: "explore", place: "yard", name: "마당을 탐색한다", kind: "explore", data: { blocks: [{ id: b("xa"), t: "roll", v: { kind: "explore", stat, dc: 8, who: "presser" }, br: [{ k: "ok", ch: [T(b("xa-o"), "흙 속에서 녹슨 동전을 찾았다.", { to: "presser" })] }, { k: "fail", ch: [T(b("xa-f"), "아무것도 없었다.", { to: "presser" })] }] }] } },
    // ── 지역 · 내보내기 · 장소 열기(W5-②) ──
    { key: "ruin-open", place: "yard", name: "폐건물 열기", kind: "act", data: { blocks: [{ id: b("ra"), t: "effect", v: { list: [{ k: "place_open", pick: P("ruin"), tg: "me", parts: [], min: null, max: null, unit: "n", dur: "now", cond: "none" }], who: "presser" } }, T(b("ra-t"), "녹슨 사슬이 끊어졌다.")] } },
    { key: "ruin-lock", place: "yard", name: "폐건물 잠그기", kind: "act", data: { blocks: [{ id: b("rb"), t: "flag", v: { name: F("ruin"), on: false } }] } },
    { key: "ruin-sneak", place: "yard", name: "지하 비상구로 숨어든다", kind: "act", data: { blocks: [{ id: b("rc"), t: "move", v: { place: P("b1"), who: "room" } }, T(b("rc-t"), "비상구 틈으로 몸을 밀어 넣었다.")] } },
    { key: "drop-stamp", place: "bunker", name: "도장을 버린다", kind: "act", data: { blocks: [{ id: b("da"), t: "lose", v: { kind: "item", name: I("stamp"), cnt: 9, who: "presser" } }, T(b("da-t"), "도장을 문틈에 던져 버렸다.", { to: "presser" })] } },
    {
      key: "smear", place: "f2", name: "오염을 뒤집어쓴다", kind: "act",
      data: { blocks: [{ id: b("sm"), t: "effect", v: { list: [{ k: "pol", pick: "", tg: "me", parts: [{ sign: 1, kind: "num", v: 60 }], min: null, max: null, unit: "n", dur: "now", cond: "none" }], who: "presser" } }, T(b("sm-t"), "검은 물이 쏟아졌다.", { to: "presser" })] },
    },
    { key: "tut", place: "yard", name: "튜토리얼 마치기", kind: "act", data: { blocks: [{ id: b("ta"), t: "flag", v: { name: F("tut"), on: true, to: "presser" } }, T(b("ta-t"), "튜토리얼을 마쳤다.", { to: "presser" })] } },
    // ── 시간 연습(W5-③-가): [시간 넘기기] 다음 · 정한 시간대 · 시간대 칸 · 행동 횟수 소모 ──
    { key: "rest", place: "yard", name: "쉬기", kind: "act", data: { blocks: [{ id: b("ti"), t: "time", v: { mode: "next", msg: "{시간대}이 되었다." } }] } },
    { key: "wait", place: "yard", name: "밤까지 기다린다", kind: "act", data: { blocks: [{ id: b("tw"), t: "time", v: { mode: "set", tod: "1" } }] } },
    { key: "stars", place: "yard", name: "별자리를 본다", kind: "act", data: { tod: "1", blocks: [T(b("ts"), "낯선 별자리가 머리 위에 걸려 있다.")] } },
    { key: "breathe", place: "swamp", name: "숨을 고른다", kind: "act", data: { blocks: [T(b("tb"), "늪의 냄새가 코를 찌른다.", { to: "presser" })] } },
    { key: "gauge", place: "rad", name: "계측기를 본다", kind: "act", data: { blocks: [T(b("tg"), "바늘이 떨리고 있다.", { to: "presser" })] } },
    { key: "dig", place: "yard", name: "잔해 뒤지기", kind: "explore", data: { act: "explore", actN: 1, blocks: [T(b("td"), "잔해 밑에서 찌그러진 깡통을 찾았다.", { to: "presser" })] } },
    // [잃기 · 행동 횟수] 3/3 → 2/3 · [얻기 · 행동 횟수] 2/3 → 3/3(확인 고침 2027-01-02 · D11-W9-5 16장) — 최대는 그대로
    {
      key: "slope", place: "yard", name: "가파른 비탈 앞에 선다", kind: "act",
      data: { blocks: [{ id: b("sl"), t: "choice", v: { q: "어떻게 할까?", opts: [{ t: "단숨에 오른다" }, { t: "잠깐 쉰다" }] }, br: [
        { k: "0", ch: [{ id: b("sl-l"), t: "lose", v: { kind: "act", name: "explore", cnt: 1, who: "presser" } }, T(b("sl-a"), "숨이 턱까지 찼다.", { to: "presser" })] },
        { k: "1", ch: [{ id: b("sl-g"), t: "gain", v: { kind: "act", name: "explore", cnt: 1, to: "presser" } }, T(b("sl-b"), "다리에 힘이 돌아왔다.", { to: "presser" })] },
      ] }] },
    },
    // ── 상점 · 호감도 · 선물(W6-① · D11-W6-1 7장): MPC 진입(이름이 MPC 이름) · 진입 종류 "상점" · [상점 열기] 사기 / 팔기 · [선물 받기] · 효과 · 조건 "호감도" ──
    { key: "gran", place: "market", name: "상인 할머니", kind: "mpc", data: { blocks: [say(b("ga"), M("gran"), "어서 와. 필요한 거 있으면 골라 봐."), { id: b("gb"), t: "shop", v: { shop: M("gran"), tab: "buy" } }] } },
    { key: "gran-sell", place: "market", name: "할머니께 물건 팔기", kind: "act", data: { blocks: [{ id: b("gs"), t: "shop", v: { shop: M("gran"), tab: "sell" } }] } },
    { key: "gran-gift", place: "market", name: "할머니께 선물하기", kind: "act", data: { blocks: [{ id: b("gg"), t: "gift", v: { mpc: M("gran") } }] } },
    { key: "errand", place: "market", name: "할머니 심부름", kind: "act", data: { blocks: [{ id: b("ge"), t: "effect", v: { list: [favor(M("gran"), 15)], who: "presser" } }, T(b("ge-t"), "할머니가 고맙다며 웃었다.", { to: "presser" })] } },
    {
      key: "regular", place: "market", name: "할머니와 이야기한다", kind: "act",
      data: { blocks: [{ id: b("gr"), t: "cond", v: bond(M("gran"), "ge", 20), br: [{ k: "yes", ch: [say(b("gr-y"), M("gran"), "단골 왔네! 오늘은 뭘 줄까?")] }, { k: "no", ch: [say(b("gr-n"), M("gran"), "처음 보는 얼굴이구먼.")] }] }] },
    },
    { key: "ledger", place: "market", name: "낡은 장부를 줍는다", kind: "act", data: { blocks: [{ id: b("gl"), t: "gain", v: { kind: "item", name: I("ledger"), cnt: 1, to: "presser" } }] } },
    { key: "guard", place: "market", name: "경비원", kind: "mpc", data: { blocks: [say(b("wa"), M("guard"), "…늦었어. 조심해."), { id: b("wb"), t: "gift", v: { mpc: M("guard") } }] } },
    { key: "night", place: "market", name: "보따리 상인", kind: "shop", data: { open: M("night"), blocks: [say(b("na"), M("night"), "밤에만 문을 열지.")] } },
    // ── 퀘스트 · 게시판 · 교육(W6-② · D11-W6-2 7장): [게시판 열기] 둘 · MPC 진입(끝에 퀘스트 창이 저절로) · [교육 열기] · [퀘스트] 주기 / 완료 처리 · 조건 "퀘스트 상태" ──
    { key: "board", place: "market", name: "장터 게시판", kind: "board", data: { blocks: [{ id: b("qa"), t: "board", v: { board: LAB_BOARDS[0]!.id } }] } },
    { key: "gossip", place: "market", name: "소문 게시판", kind: "board", data: { blocks: [{ id: b("qb"), t: "board", v: { board: LAB_BOARDS[1]!.id } }] } },
    { key: "medic", place: "market", name: "떠돌이 의사", kind: "mpc", data: { blocks: [say(b("qc"), M("medic"), "어디가 아픈가? 아니면… 일을 좀 도와주겠나?")] } },
    { key: "edu", place: "market", name: "의사에게 배운다", kind: "act", data: { blocks: [{ id: b("qd"), t: "edu", v: { mpc: M("medic") } }] } },
    { key: "warm", place: "market", name: "몸을 푼다", kind: "act", data: { blocks: [{ id: b("qe"), t: "roll", v: { kind: "search", stat, dc: 6, who: "presser" }, br: [{ k: "ok", ch: [T(b("qe-o"), "몸이 한결 가벼워졌다.", { to: "presser" })] }, { k: "fail", ch: [T(b("qe-f"), "발목이 뻐근하다.", { to: "presser" })] }] }] } },
    { key: "ask", place: "market", name: "할머니의 부탁을 듣는다", kind: "act", data: { conds: [{ what: "quest", name: x.quest?.("ledger") ?? "", st: "none", cmp: "eq", val: 0 }], blocks: [say(b("qf"), M("gran"), "내 장부 못 봤나? 어디 뒀는지…"), { id: b("qf-q"), t: "quest", v: { mode: "give", quest: x.quest?.("ledger") ?? "", to: "presser" } }] } },
    { key: "back", place: "market", name: "할머니께 장부 이야기를 한다", kind: "act", data: { conds: [{ what: "quest", name: x.quest?.("ledger") ?? "", st: "got", cmp: "eq", val: 0 }], blocks: [say(b("qg"), M("gran"), "아이고, 고맙구먼."), { id: b("qg-q"), t: "quest", v: { mode: "done", quest: x.quest?.("ledger") ?? "", to: "presser" } }] } },
    // ── 제작 · 키우기(W7-① · D11-W7-1 8장): 재료 꾸러미 · [얻기 · 레시피] ──
    { key: "parcel", place: "market", name: "재료 꾸러미를 챙긴다", kind: "act", data: { blocks: [...LAB_PARCEL.map(([k, n], i) => ({ id: b(`pc-${i}`), t: "gain", v: { kind: "item", name: I(k), cnt: n, to: "presser" } }))] } },
    { key: "cookbook", place: "market", name: "낡은 요리책을 펼친다", kind: "act", data: { blocks: [T(b("cb-t"), "얼룩진 쪽에 수프 만드는 법이 적혀 있다."), { id: b("cb"), t: "gain", v: { kind: "recipe", name: x.recipe?.("soup") ?? "", to: "presser" } }] } },
    // ── 거점 · 공동 창고(W7-② · D11-W7-2 8장): 짓는 재료 · 시설 진입 둘(잠김 / 숨김) · 조건 "시설 레벨"(새 진입 안내는 "잠김"만) ──
    { key: "timber", place: "market", name: "건축 자재를 챙긴다", kind: "act", data: { blocks: [...LAB_TIMBER.map(([k, n], i) => ({ id: b(`tm-${i}`), t: "gain", v: { kind: "item", name: I(k), cnt: n, to: "presser" } })), { id: b("tm-c"), t: "gain", v: { kind: "coin", cnt: LAB_TIMBER_COIN, to: "presser" } }] } },
    { key: "bench", place: "market", name: "작업대 앞에 앉는다", kind: "facility", data: { open: x.fac?.("bench") ?? "", hide: "lock", blocks: [T(b("fb"), "공구가 가지런히 걸려 있다.", { to: "presser" })] } },
    { key: "bench2", place: "rest", name: "쉼터 작업대 앞에 앉는다", kind: "facility", data: { open: x.fac?.("bench") ?? "", hide: "lock", lock: "먼지 쌓인 빈자리뿐이다.", blocks: [] } },
    { key: "clinic", place: "market", name: "의무실에서 쉰다", kind: "facility", data: { open: x.fac?.("clinic") ?? "", hide: "hide", blocks: [{ id: b("fc"), t: "effect", v: { list: [{ k: "hp", pick: "", tg: "me", parts: [{ sign: 1, kind: "num", v: 10 }], min: null, max: null, unit: "n", dur: "now", cond: "none" }], who: "presser" } }] } },
    { key: "weapon", place: "market", name: "무기를 손질한다", kind: "act", data: { conds: [{ what: "fac", name: x.fac?.("bench") ?? "", st: "", cmp: "ge", val: 2, at: "here" }], hide: "lock", lock: "제대로 된 작업대가 필요하다.", blocks: [T(b("fw"), "날이 매끈해졌다.", { to: "presser" })] } },
    { key: "stash", place: "market", name: "작업대 밑을 살핀다", kind: "act", data: { conds: [{ what: "fac", name: x.fac?.("bench") ?? "", st: "", cmp: "ge", val: 2, at: "here" }], hide: "hide", blocks: [T(b("fs"), "누군가 숨겨 둔 쪽지가 있다.", { to: "presser" })] } },
    { key: "smoke", place: "yard", name: "장터 쪽 연기를 본다", kind: "act", data: { conds: [{ what: "fac", name: x.fac?.("bench") ?? "", st: "", cmp: "ge", val: 1, at: P("market") }], hide: "hide", blocks: [T(b("fk"), "장터에서 쇠 두드리는 소리가 난다.", { to: "presser" })] } },
    // ── 편지 · 통신 · 성장(W7-③ · D11-W7-3 7장) ──
    ...labLetterEntries({ item: I, mpc: M, board: "", stat: x.stat ?? "s1", look: x.look ?? x.stat ?? "s1" }, p),
    // ── 펫 · 생존 게이지(W7-④ · D11-W7-4 10장) ──
    // 유대 · 뽑기(W7-⑤)
    ...labExploreEntries(x.explore ?? (() => "ex1"), p, stat),
    ...labBondEntries({ item: I, table: x.table ?? (() => "gc1"), quest: x.quest?.("pair") ?? "" }, p, stat),
    ...labLiveEntries({ item: I, gauge: x.gauge ?? (() => "gz1"), pet: x.pet ?? (() => "pt1") }, p),
    // ── 장면 10(10 문서 3장 G 16번): 벙커를 떠나는 방식 — 호감도 높음(허락 · 보급품) · 보통(거절 / 몰래 떠나면 거주증을 잃음) · 낮음(추방) ──
    { key: "keeper-help", place: "bunker", name: "관리인을 돕는다", kind: "act", data: { blocks: [{ id: b("kh"), t: "effect", v: { list: [favor(M("keeper"), 10)], who: "presser" } }, say(b("kh-t"), M("keeper"), "고맙네.", { to: "presser" })] } },
    { key: "keeper-fight", place: "bunker", name: "관리인과 다툰다", kind: "act", data: { blocks: [{ id: b("kf"), t: "effect", v: { list: [favor(M("keeper"), -10)], who: "presser" } }, say(b("kf-t"), M("keeper"), "말조심해.", { to: "presser" })] } },
    {
      key: "leave-ask", place: "bunker", name: "허락받고 떠난다", kind: "act",
      data: {
        blocks: [{
          id: b("ka"), t: "cond", v: bond(M("keeper"), "ge", LAB_KEEP.high),
          br: [
            { k: "yes", ch: [say(b("ka-y"), M("keeper"), "몸 조심해. 이거 가져가."), { id: b("ka-g"), t: "gain", v: { kind: "item", name: I("pill"), cnt: 2, to: "presser" } }, { id: b("ka-m"), t: "move", v: { place: P("gate"), who: "presser" } }] },
            {
              k: "no", ch: [{
                id: b("kb"), t: "cond", v: bond(M("keeper"), "ge", LAB_KEEP.mid),
                br: [
                  { k: "yes", ch: [say(b("kb-y"), M("keeper"), "아직은 안 돼.", { to: "presser" })] },
                  { k: "no", ch: [say(b("kb-n"), M("keeper"), "다시는 돌아오지 마."), { id: b("kb-f"), t: "flag", v: { name: F("exiled"), on: true, to: "presser" } }] },
                ],
              }],
            },
          ],
        }],
      },
    },
    {
      key: "leave-sneak", place: "bunker", name: "몰래 떠난다", kind: "act",
      data: {
        blocks: [{
          id: b("ks"), t: "cond", v: bond(M("keeper"), "ge", LAB_KEEP.mid),
          br: [
            { k: "yes", ch: [{ id: b("ks-l"), t: "lose", v: { kind: "item", name: I("permit"), cnt: 9, who: "presser" } }, T(b("ks-t"), "거주증을 두고 몰래 빠져나왔다.", { to: "presser" }), { id: b("ks-m"), t: "move", v: { place: P("gate"), who: "presser" } }] },
            { k: "no", ch: [T(b("ks-n"), "들켰다. 관리인이 문을 가리켰다."), { id: b("ks-f"), t: "flag", v: { name: F("exiled"), on: true, to: "presser" } }] },
          ],
        }],
      },
    },
    { key: "pardon", place: "yard", name: "추방 풀기", kind: "act", data: { blocks: [{ id: b("kp"), t: "flag", v: { name: F("exiled"), on: false, to: "presser" } }, T(b("kp-t"), "벙커 추방이 풀렸다.", { to: "presser" })] } },
  ];
}
