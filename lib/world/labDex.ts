/**
 * 정보 · 핸드아웃 연습실의 재료(W10-①-가 · D11-W10-1) — [블록 연습실 열기]를 누르면 그 세계에 같이 놓여요. 이름에 하는 일이 그대로 적혀 있어요.
 * 핸드아웃 셋 = 비밀 아님(방 전체) · 비밀(본인이 공개할 수 있음) · 비밀(〈연습 공개〉 플래그가 켜지면 공개).
 */
import type { LabEntry } from "./labBlocks";
import type { HandOpen } from "./handouts";

type Raw = Record<string, unknown>;
/** 비밀 핸드아웃을 공개하는 플래그 — 세계 전체 */
export const LAB_HAND_FLAG = { name: "연습 공개", scope: "world" } as const;
export type LabHandKey = "all" | "self" | "flag";
export const labHands = (flag: string): { key: LabHandKey; name: string; open: HandOpen; data: Raw }[] => [
  { key: "all", name: "연습 안내문", open: "all", data: { open: "all", body: "비밀이 아닌 핸드아웃이에요.\n방의 모두가 카드를 봐요." } },
  { key: "self", name: "연습 쪽지(본인 공개)", open: "never", data: { open: "never", self: true, body: "받은 사람과 GM만 보는 카드예요.\n[공개하기]를 누르면 모두가 봐요." } },
  { key: "flag", name: "연습 쪽지(플래그 공개)", open: "flag", data: { open: "flag", flag, body: "받은 사람과 GM만 보는 카드예요.\n〈연습 공개〉 플래그가 켜지면 모두가 봐요." } },
];
/** 정보 · 핸드아웃 연습 진입 — 정보 하나 · 핸드아웃 셋 · 플래그로 공개 */
export function labDexEntries(x: { hand: (k: LabHandKey) => string; flag: string }, p: string): LabEntry[] {
  const gain = (id: string, v: Raw) => ({ id: `${p}${id}`, t: "gain", v: { to: "presser", ...v } });
  return [
    { name: "정보 얻기", kind: "act", data: { blocks: [gain("d1", { kind: "info", title: "연습 정보", body: "정보 카드가 나오고 도감에 남아요. 다시 눌러도 도감에는 하나예요." })] } },
    { name: "핸드아웃 · 비밀 아님", kind: "act", data: { blocks: [gain("d2", { kind: "handout", name: x.hand("all") })] } },
    { name: "핸드아웃 · 비밀(본인 공개)", kind: "act", data: { blocks: [gain("d3", { kind: "handout", name: x.hand("self") })] } },
    { name: "핸드아웃 · 비밀(플래그 공개)", kind: "act", data: { blocks: [{ id: `${p}d5`, t: "flag", v: { name: x.flag, on: false } }, gain("d4", { kind: "handout", name: x.hand("flag") })] } },
    { name: "플래그 켜서 공개하기", kind: "act", data: { blocks: [{ id: `${p}d6`, t: "flag", v: { name: x.flag, on: true } }] } },
  ];
}
