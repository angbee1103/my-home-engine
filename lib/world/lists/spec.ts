/**
 * 목록 관리의 칸 정의(W9-② · 시안 11-3 `KD` · D6b 5-5 · 22장 E "종류마다 스키마 하나") — 화면이 그리는 칸 · 새 항목의 처음 값 · 저장 검사가 이 표 하나를 같이 봐요.
 * 종류마다의 표는 ./kinds.ts, 검사는 ./check.ts. **스키마에 없는 열쇠는 저장할 때 떨어져 나가요.**
 */
import type { EffectCtx } from "../engine/effects";
import type { EffectWorld } from "../engine/valid";
import type { ItemWhen, ListKind, Method } from "../keys";
import type { Lists } from "../items";
import type { SysRules } from "../rollRules";
import type { CharRules } from "../rules";

export type Raw = Record<string, unknown>;
/** 목록 항목의 이름표(고르는 칸이 쓰는 것 전부) — f: 1 덜 채움 · 2 숨김 */
export type NameRow = readonly [id: string, n: string, f: number, /** 아이템의 분류 번호 */ cat?: string];
/** 목록 화면이 한 번 받아 두는 세계의 바탕(GM 쪽에게만) — 칸의 고르는 목록 · 검사가 이것만으로 돼요 */
export type ListBase = {
  rules: CharRules;
  lists: Lists;
  sys: SysRules;
  crit: "x2" | "add";
  craft: "prob" | "score";
  /** 제작 등급의 이름(등급을 끈 세계면 빈 목록) */
  grades: string[];
  names: Partial<Record<ListKind, NameRow[]>>;
  /** 스킬의 수(이름표에는 스킬이 없어요 — 주인이 캐릭터라서) */
  skills: number;
  flags: { id: string; n: string }[];
  places: { id: string; n: string }[];
  /** 시간대 이름(끈 세계면 빈 목록) */
  tz: string[];
  /** 스킬의 주인이 될 수 있는 캐릭터 */
  chars: { id: string; n: string }[];
};
export type ListCtx = Omit<ListBase, "names"> & {
  names: Record<ListKind, ReadonlyMap<string, { n: string; draft: boolean; hidden: boolean; cat: string }>>;
  fx: EffectWorld;
  method: (cat: unknown) => Method;
};

/** 고르는 목록의 자리 — `items+`는 아이템 또는 분류 전체(`cat:분류`) */
export type Src = "items" | "items+" | "ammo" | "stats" | "bars" | "cats" | "rars" | "slots" | "chars" | "acts";
type Show = (d: Raw, c: ListCtx) => boolean;
/** need = 비워 두면 〈고칠 것〉(덜 채운 항목은 비워 둬도 저장돼요) */
type Of<T extends string, X> = { t: T; k: string; l: string; show?: Show; hint?: string } & X;
export type Field =
  | Of<"txt" | "area", { max: number; need?: true; ph?: string }>
  | Of<"num", { min: number; max: number; d: number | null; u?: string | "coin"; /** 비울 수 있음(null) */ opt?: true }>
  | Of<"seg", { opts: readonly (readonly [string, string])[]; d: string }>
  | Of<"dd", { src: Src; need?: true; /** 비웠을 때의 이름(없으면 못 비움) */ none?: string }>
  | Of<"tgl", { d: boolean; sub?: string; /** 못 바꾸는 때와 까닭 */ off?: (d: Raw, c: ListCtx) => string }>
  | Of<"eff", { ctx: (d: Raw, c: ListCtx) => EffectCtx; when?: (d: Raw) => ItemWhen; max: number; need?: true; /** 등급마다 따로 둘 수 있는 자리 — 그때의 열쇠 */ byG?: string }>
  | Of<"rows", { cols: readonly Col[]; max: number; add: string }>
  | Of<"amt", object>
  | Of<"ids", { src: Src; max: number; none: string }>
  | Of<"pic", object>
  | { t: "note"; text: string | ((d: Raw, c: ListCtx) => string); show?: Show };
export type Col = { k: string; l: string } & ({ t: "dd"; src: Src } | { t: "num"; min: number; max: number; d: number });
export type Tab = { id: string; l: string; fields: readonly Field[] };
export type KindSpec = {
  tabs: readonly Tab[];
  /** 이름의 글자 수(0 = 이름이 없는 목록 — 이름은 내용에서 만들어요) */
  name: number;
  ph: string;
  /** 켜야 보이나 */
  on: (b: Pick<ListBase, "rules" | "sys">) => boolean;
};

/** "gun.hit"처럼 한 겹 안의 칸까지 */
export function at(d: Raw, k: string): unknown {
  const [a, b] = k.split(".") as [string, string | undefined];
  const x = d[a];
  return b === undefined ? x : x && typeof x === "object" && !Array.isArray(x) ? (x as Raw)[b] : undefined;
}
export function put(d: Raw, k: string, v: unknown): Raw {
  const [a, b] = k.split(".") as [string, string | undefined];
  if (b === undefined) return { ...d, [a]: v };
  const x = d[a];
  return { ...d, [a]: { ...(x && typeof x === "object" && !Array.isArray(x) ? (x as Raw) : {}), [b]: v } };
}
export const shown = (f: Field, d: Raw, c: ListCtx): boolean => !f.show || f.show(d, c);
