/** 목록 관리의 문이 주고받는 모양(W9-②) — 화면과 서버가 같이 써요 */
import type { ListKind } from "../keys";
import type { BondSet } from "../bonds";
import type { BoardDef, CatDef, RarDef } from "../items";
import type { MadSet } from "../minds";
import type { Raw } from "./spec";

export const LIST_FLT = ["all", "bad", "draft", "hidden"] as const;
export type ListFlt = (typeof LIST_FLT)[number];
export type ListAsk = { kind: ListKind; q: string; flt: ListFlt; cat: string; page: number; per: number };
export type ListRow = { id: string; n: string; sub: string; draft: boolean; hidden: boolean; bad: boolean; /** 아이템의 희귀도 번호(목록의 색 점) */ rar?: string };
/** all = 그 종류의 항목 수(거르기 전) · n = 거른 뒤 */
export type ListRows = { rows: ListRow[]; n: number; all: number; page: number; pages: number };
/** 고치려고 연 항목 하나 — rev = 고친 차례 번호(저장할 때 "내가 본 것"으로 같이 보내요) */
export type ListOpen = { id: string; kind: ListKind; n: string; d: Raw; rev: number; draft: boolean; hidden: boolean };
/** 저장할 항목 — rev 0 = 새 항목(번호는 `tmp-`로 시작하는 임시 번호 · 서버가 새로 매겨요) */
export type ListPut = ListOpen & { del?: true };
export type ListCfg = { cats: CatDef[]; rars: RarDef[]; madness: MadSet; /** 게시판(퀘스트) · 유대 설정(유대 단계) — W9-②-나 */ boards: BoardDef[]; bond: BondSet };
export type CfgKey = keyof ListCfg;
export const CFG_KEYS: readonly CfgKey[] = ["cats", "rars", "madness", "boards", "bond"];
export type ListSave = { items: ListPut[]; cfg: { [K in CfgKey]?: { from: ListCfg[K]; to: ListCfg[K] } } };
export type ListProblem = { id: string; k: string; why: string };
export type ListSaved =
  | { saved: true; ids: Record<string, string> }
  | { saved: false; /** 그사이 남이 바꾼 항목(now = null이면 남이 지움) */ clash: { id: string; now: ListOpen | null }[]; cfg: { key: CfgKey; now: unknown }[]; /** 고칠 것 */ problems: ListProblem[] };
export type ListUse = { at: "list" | "entry" | "place" | "set"; kind?: ListKind; id: string; n: string };
export type ListUses = { refs: ListUse[]; n: number; /** 가졌거나 진행하는 캐릭터 수(시설은 지어 둔 베이스캠프 수) */ held: number; /** 지금 이것을 쓰며 도는 흐름의 수 */ run: number };
