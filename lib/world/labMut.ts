/**
 * 변이 · 광기 · 수치 도달 문구 연습실의 재료(W8-②-나 · D11-W8-2) — [블록 연습실 열기]를 누르면 그 세계에 같이 놓여요.
 * 광기 표와 도달 문구를 넣고 고치는 화면(목록 관리)은 W9-②라서, 그 전까지는 여기 것으로 눌러 봐요. "끝에 닿으면"은 세계 설정 › 캐릭터 규칙 › 상태에서 바로 고쳐요.
 */
import type { LabEntry } from "./labBlocks";
import type { BarKey } from "./keys";

type Raw = Record<string, unknown>;
const num = (v: number) => [{ sign: v < 0 ? -1 : 1, kind: "num", v: Math.abs(v) }];
const fx = (k: string, v: number | null, o: Raw = {}) => ({ k, pick: "", tg: "me", parts: v === null ? [] : num(v), min: null, max: null, unit: "n", dur: "now", cond: "none", ...o });

/** 오염도의 끝 — 끝을 아직 "아무 일 없음"으로 둔 세계에만 넣어요 */
export const labMutEnd = (stat: string) => ({ end: "mut" as const, mut: "그림자 환자", grace: 24, mutE: [fx("atk", 3, { dur: "always" }), fx("stat", -2, { pick: stat, dur: "always" })] });
/** 광기를 뽑는 때 — 안 정한 세계에만 넣어요 */
export const LAB_MAD_SET = { when: "both", n: 30 } as const;
/** 광기 넷 — 실제 시간 · 풀 때까지 · 턴 · 효과 없는 글만 */
export function labMads(stat: string): { key: string; name: string; data: Raw }[] {
  return [
    { key: "echo", name: "환청", data: { t: "아무도 없는 복도에서 이름을 부르는 소리가 나요.", dur: "hour", durN: 2, eff: [fx("roll_search", -2, { dur: "always" })] } },
    { key: "wake", name: "불면", data: { t: "눈을 감으면 심장 소리가 귀에 닿아요.", dur: "cure", durN: 3, eff: [fx("stat", -1, { pick: stat, dur: "always" })] } },
    { key: "fear", name: "공포", data: { t: "손끝이 떨려서 아무것도 쥘 수 없어요.", dur: "turn", durN: 3, eff: [fx("hp", -2)] } },
    { key: "haze", name: "기억 흐림", data: { t: "방금 지나온 길이 떠오르지 않아요.", dur: "hour", durN: 1, eff: [] } },
  ];
}
/** [광기 고르기](확인에서 더함 2026-12-27) — 넷 가운데 하나만 나오게 · any = 다시 무작위. w_lab의 셋째 칸에 그대로 실어요 */
export const LAB_MAD_PICKS = ["any", "echo", "haze", "fear", "wake"] as const;
export type LabMadPick = (typeof LAB_MAD_PICKS)[number];
export const isMadPick = (x: unknown): x is LabMadPick => (LAB_MAD_PICKS as readonly unknown[]).includes(x);
/** 〈광기 · 정신력 40 깎기〉 한 번에 증상이 딱 하나 나오는 정신력 — 뽑는 수치 바로 위로(0에는 안 닿게 · "0이 될 때"만인 세계는 한 번에 0) */
export const madReady = (set: { when: string; n: number }): number => (set.when === "zero" ? 40 : Math.min(100, set.n + 30));
/** 도달 문구 셋 — 이어지는 효과 · 글만 · 한 번 바뀌는 효과 */
export function labReaches(stat: string): { key: string; name: string; data: Raw & { bar: BarKey } }[] {
  return [
    { key: "pol50", name: "오염도 50", data: { bar: "pol", at: 50, dir: "up", t: "손등의 핏줄이 검게 비쳐요.", eff: [fx("stat", -1, { pick: stat, dur: "always" })] } },
    { key: "hp30", name: "체력 30", data: { bar: "hp", at: 30, dir: "down", t: "숨을 쉴 때마다 옆구리가 결려요.", eff: [] } },
    { key: "men50", name: "정신력 50", data: { bar: "men", at: 50, dir: "down", t: "벽의 무늬가 천천히 움직이는 것 같아요.", eff: [fx("pol", 5)] } },
  ];
}
export type LabMutMed = "serum" | "calm";
export const labMutMeds = (): { key: LabMutMed; name: string; data: Raw }[] => {
  const base = { cat: "c1", when: "any", rar: "r3", stack: 10 };
  return [
    { key: "serum", name: "변이 치료제", data: { ...base, d: "이 방의 변이한 캐릭터 한 명의 변이를 풀어요.", eff: [fx("mut_cure", null, { tg: "pick" })], say: "투명한 약이 혈관을 타고 번졌다" } },
    { key: "calm", name: "변이 억제제", data: { ...base, d: "이 방의 변이한 캐릭터 한 명의 유예를 6시간 늘려요.", eff: [fx("mut_delay", 6, { tg: "pick" })], say: "검은 핏줄이 잠깐 옅어졌다" } },
  ];
};
/** 연습 진입 다섯 */
export function labMutEntries(item: (k: LabMutMed) => string, p: string): LabEntry[] {
  const b = (s: string) => `${p}${s}`;
  const T = (id: string, t: string) => ({ id: b(id), t: "text", v: { body: [{ t }] } });
  const gain = (id: string, k: LabMutMed) => ({ id: b(id), t: "gain", v: { kind: "item", name: item(k), cnt: "2", to: "room" } });
  const eff = (id: string, list: Raw[]) => ({ id: b(id), t: "effect", v: { list, who: "presser" } });
  return [
    { name: "변이 · 오염도 100으로", kind: "act", data: { blocks: [T("m1", "검은 물에 목까지 잠겼어요. 누른 캐릭터의 오염도가 100이 돼요."), eff("m2", [fx("pol", 100)])] } },
    { name: "변이 · 치료제와 억제제 받기", kind: "act", data: { blocks: [gain("m3", "serum"), gain("m4", "calm")] } },
    { name: "광기 · 정신력 40 깎기", kind: "act", data: { blocks: [T("m5", "벽 너머에서 누가 웃어요. 정신력이 30 이하로 내려갈 때와 0이 될 때 증상이 나와요."), eff("m6", [fx("men", -40)])] } },
    { name: "수치 도달 · 오염도 25 올리기", kind: "act", data: { blocks: [T("m7", "축축한 공기를 들이마셨어요. 오염도가 처음 50에 닿을 때 한 번 문구가 나와요."), eff("m8", [fx("pol", 25)])] } },
    { name: "수치 되돌리기 · 오염도와 정신력", kind: "act", data: { blocks: [eff("m9", [fx("pol", -100), fx("men", 100)])] } },
  ];
}
