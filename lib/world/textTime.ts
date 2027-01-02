/**
 * 시간대 · 행동 횟수 · 장소 효과의 글(W5-③-가 — 시안 World-Set "시간 · 행동 횟수" · World-Play 진입 줄 · World-Cards "이동 · 장소 · 시간" 그대로).
 * 시안에 없어 이 묶음이 정한 글은 〈 〉로 D11-W5-3에 적었어요. 조사는 lib/text/josa.ts 하나로만.
 */
import type { ActKind } from "./engine/acts";
import type { CharRules, REFILLS, REFILL_BASES } from "./rules";
import type { DurKey } from "./engine/effects";
import type { Effect } from "./engine/types";
import { ACT_NAME, fxText } from "./textEffect";

/** 행동 횟수 종류의 이름 — 효과의 글도 써서 거기에 있어요 */
export { ACT_NAME };
export const REFILL_NAME: Record<(typeof REFILLS)[number], string> = { day: "실제 하루마다", gm: "GM이 채움", both: "둘 다" };
export const REFILL_BASE_NAME: Record<(typeof REFILL_BASES)[number], string> = { real: "실제 하루", day: "세계 일차" };
/** 채우는 시각(시안 "새벽 N시 / 아침 N시") */
export const hourName = (h: number): string => `${h < 6 ? "새벽" : "아침"} ${h}시`;

export const TT = {
  /* 세계 설정 › 시간 › 시간대 */
  set: {
    tzTgl: "시간대 쓰기",
    tzSub: "잠자기 · 쉬기 같은 진입으로 다음 시간대로 넘어가요. 시간대는 대화방마다 따로예요(한 바퀴 돌아도 일차는 그대로).",
    tzCount: "시간대 개수",
    tzName: (i: number) => `${i}번 시간대 이름`,
    tzPh: "이름",
    tzNote: "예: 낮 · 밤 / 새벽 · 낮 · 저녁 · 밤. 시간대마다 열리는 블록은 블록의 진입 조건에서 골라요.",
    tzErr: "이름이 빈 시간대가 있어요",
    tzLock: "진행 중에는 시간대를 켜고 끄거나 개수를 바꿀 수 없어요. 이름은 고칠 수 있어요.",

    /* 세계 설정 › 캐릭터 규칙 › 행동 횟수 */
    actHead: "행동 횟수 (하루 · 0 = 무제한)",
    actNone: "횟수를 셀 시스템(조사 · 탐색 · 제작 · 키우기 · 훈련 · 회복)이 꺼져 있어요.",
    actRow: (v: number) => (v === 0 ? "무제한" : `하루 ${v}번`),
    actUnit: "번",
    refill: "횟수 채우기",
    refillH: "채우는 시각",
    refillBase: "채우는 기준",
    refillBaseSub: "세계 일차로 고르면 일차가 넘어갈 때 채워져요. 바꾸는 순간에는 안 채우고 다음 기준 때부터요.",
    actErr: "행동 횟수 값이 맞지 않아요",
  },

  /* 방 · 진입 */
  tzChip: (name: string) => `· ${name}`,
  /** 진입 줄의 작은 글(시안 "하루 3번 · 행동 횟수(탐색) 1 소모") */
  actTag: (k: ActKind, n: number) => `행동 횟수(${ACT_NAME[k]}) ${n}`,
  /** 막힘(시안 "행동 횟수(탐색)가 없어요" — 조사는 늘 "행동 횟수"에 붙어서 받침이 정해져 있어요) */
  actNone: (k: ActKind) => `행동 횟수(${ACT_NAME[k]}) 없음`,
  /** 쓴 뒤 — 누른 사람 · GM 쪽에만(D11-W5-3 9장 5번) */
  actUsed: (k: ActKind, n: number, left: number, max: number) => `행동 횟수(${ACT_NAME[k]}) ${n} 사용 · 남은 횟수 ${left} / ${max}`,
  /** [잃기] · [얻기]의 행동 횟수(그 캐릭터의 주인 · GM 쪽에게만) · GM에게만 가는 줄 */
  actLost: (k: ActKind, n: number, left: number, max: number) => `행동 횟수(${ACT_NAME[k]}) ${n} 잃음 · 남은 횟수 ${left} / ${max}`,
  actBack: (k: ActKind, n: number, left: number, max: number) => `행동 횟수(${ACT_NAME[k]}) ${n} 회복 · 남은 횟수 ${left} / ${max}`,
  actSkip: (k: ActKind | null) => (k ? `행동 횟수(${ACT_NAME[k]}) — 하루 횟수를 정하지 않았거나 시스템이 꺼져 있어 건너뜀` : "행동 횟수의 종류 미선택 — 건너뜀"),
  actSame: (lose: boolean, k: ActKind, who: string) => `${who} — 행동 횟수(${ACT_NAME[k]}) ${lose ? "남은 것 없음" : "이미 가득"}, 그대로`,
  /** 이동 비용(시안 "행동 횟수(탐색) 1") */
  actCost: (k: ActKind) => `행동 횟수(${ACT_NAME[k]})`,

  /* 상태 칸 */
  stHead: "행동 횟수",
  stRow: (k: ActKind, left: number, max: number) => `${ACT_NAME[k]} ${left} / ${max}`,

  /* GM 채우기 — GM 모드의 대화창 + 메뉴(D11-W5-3 2장 ④ · 14장) */
  fillMenu: "행동 횟수 채우기",
  fillMenuSub: "캐릭터를 골라 행동 횟수 충전",
  fillWho: "누구를",
  fillAll: (n: number) => `세계의 모든 캐릭터 (${n}명)`,
  fillPickAll: "이 방 모두 고르기",
  fillHow: "얼마나",
  fillHowSub: "하루 최대치는 넘지 않음. 0이면 그 종류는 충전 안 함.",
  fillFull: "가득",
  fillGo: "채우기",
  fillNoKinds: "이 세계에는 셀 행동 횟수 없음(모두 무제한이거나 시스템 꺼짐).",
  fillNoOne: "충전할 캐릭터 선택 필요",
  fillNoAmount: "충전할 종류를 하나 이상 지정",
  fillNoChars: "이 방에 충전할 캐릭터 없음",
  fillDone: (n: number) => `${n}명의 행동 횟수 충전 완료.`,
  fillNone: "충전할 캐릭터 없음(모두 최대치이거나 무제한).",
  fillLine: "GM — 모든 캐릭터의 행동 횟수 충전",
  fillLineSome: (names: string[]) => `GM — ${names.join(" · ")}의 행동 횟수 충전`,

  /* 장소 효과(장소 카드 · 줄) */
  fxHead: "장소 효과",
  fxWhen: { enter: "들어올 때 한 번", pturn: "턴마다", phour: (n: number) => `실제 ${n}시간마다`, always: "머무는 동안" },
  fxLine: (place: string, what: string) => `${place}: ${what}`,
  fxMany: (place: string, n: number, what: string) => `${place}에 머무는 동안 ${n}번 — ${what}`,
} as const;

/** 값 조각을 글로 — "+3" · "+1d6" · "+힘" · 참여한 사람의 합은 "+힘 합" · 유대는 "+유대"(W8-③-가) · 셈이 복잡한 조각(피해 · 적 수 · 상태 값)은 "…"(장소 카드의 장소 효과 줄 · W5-③-가 · 스킬 창의 "이 창에 없는 조각" · W7-⑦) */
export function partsText(e: Pick<Effect, "parts" | "unit">, r: Pick<CharRules, "stats" | "traits">): string {
  if (!e.parts.length) return "";
  const one = e.parts.map((p, i) => {
    const sign = p.sign < 0 ? "−" : i === 0 ? "+" : " + ";
    const of = (n: string) => (p.who === "sum" ? `${n} 합` : p.who === "hi" ? `가장 높은 ${n}` : n);
    const body = p.kind === "num" ? String(p.v) : p.kind === "dice" ? `${p.v}d${p.m ?? 6}` : p.kind === "stat" ? of(r.stats.find((s) => s.id === p.v)?.n ?? r.traits.find((s) => s.id === p.v)?.n ?? "…") : p.kind === "bond" ? "유대" : "…";
    return `${p.sign < 0 && i > 0 ? " − " : sign}${body}${p.mul && p.mul !== 1 ? `×${p.mul}` : ""}`;
  });
  return one.join("") + (e.unit === "p" ? "%" : "");
}
/** 장소 효과 한 줄의 겉 — 언제 · 무엇(장소 카드 — 보이는 장소만) */
export function placeFxFace(e: Effect, r: CharRules): { when: string; text: string } {
  const when = e.dur === "phour" ? TT.fxWhen.phour(Math.max(1, e.durN ?? 1)) : TT.fxWhen[e.dur as Exclude<DurKey, "phour"> & keyof typeof TT.fxWhen] ?? "";
  const head = fxText({ k: e.k, pick: e.pick, amt: 0, unit: e.unit }, r).replace(/ [+−]0%?$/, "");
  const amt = partsText(e, r);
  return { when, text: amt ? `${head} ${amt}` : head };
}
