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
import type { Frame } from "../fit";
import type { FlagRow, MpcInfo } from "../blockEdit/form";

export type Raw = Record<string, unknown>;
/** 목록 항목의 이름표(고르는 칸이 쓰는 것 전부) — f: 1 덜 채움 · 2 숨김 · 4 등급마다 효과가 다른 아이템 */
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
  /** [얻기 · 정보] 블록들 — 번호 · 제목(W10-①-가 — 정보는 목록이 아니라 블록에 적어요) */
  infos: { id: string; n: string }[];
  /** 장소 — k: a 지역 · c 베이스캠프 · d 위험 지역(그 밖은 빈 글) */
  places: { id: string; n: string; k?: "a" | "c" | "d" }[];
  /** 시간대 이름(끈 세계면 빈 목록) */
  tz: string[];
  /** 스킬의 주인이 될 수 있는 캐릭터 */
  chars: { id: string; n: string }[];
  /** 내가 방금 붙여넣은 것 — 아직 되돌릴 수 있을 때만(W9-②-다) */
  undo?: { kind: ListKind; /** 표의 이름 */ l: string; n: number; until: string };
};
export type ListCtx = Omit<ListBase, "names"> & {
  names: Record<ListKind, ReadonlyMap<string, { n: string; draft: boolean; hidden: boolean; cat: string; byG?: boolean }>>;
  fx: EffectWorld;
  method: (cat: unknown) => Method;
  /** 장소 · 지도 편집에서만(W9-③) — 지금 고치는 장소의 번호와 고치는 중까지 얹은 이 세계의 장소들 */
  pl?: { id: string; isArea: boolean; rows: readonly PlaceName[] };
  /** 블록 편집기에서만(W9-④) — 범위까지 든 플래그 · MPC가 켠 것과 표정 · 게시판에 걸린 퀘스트 */
  be?: { flags: readonly FlagRow[]; mpcs: Readonly<Record<string, MpcInfo>>; boards: Readonly<Record<string, readonly string[]>>; /** 대성공 · 대실패를 켠 세계인가 */ crit: boolean };
};
/** 장소의 이름표 — area = 어느 지역 안인지(바깥이면 빈 글) */
export type PlaceName = { id: string; n: string; area: string; isArea: boolean; draft: boolean };

/**
 * 고르는 목록의 자리 — `items+`는 아이템 또는 분류 전체(`cat:분류`) · `drops` = 거기에 화폐까지 · `weak` = 스탯 또는 분류 전체 · `statsT` = 스탯과 특성 · `flee` = 거기에 "스탯 없이 주사위만" · `places` = 지역을 뺀 장소 · `places+` = 지역까지 · `camps` = 베이스캠프 ·
 * `areas` = 지역 · `layer` = 지금 고치는 장소와 같은 겹의 다른 곳 · `inner` = 지금 고치는 지역의 안쪽 장소 · `kicks` = 같은 겹의 장소(지역 빼고) — 넷은 장소 편집에서만(W9-③) ·
 * `foes` = 적과 추적자 · `shops` · `edus` · `gifts` = 그 창을 켠 MPC · `tzs` = 시간대 번호(W9-④ 블록 편집기) ·
 * `handouts` = 핸드아웃 · `infos` = [얻기 · 정보] 블록에 적은 정보(W10-①-가) ·
 * `stages` · `when` · `faces` = 지금 고치는 MPC의 호감도 단계 · 대사를 하는 때 · 표정(그 항목의 내용에서)
 */
export type Src =
  | "items" | "items+" | "drops" | "ammo" | "stats" | "statsT" | "flee" | "weak" | "bars" | "cats" | "rars" | "slots" | "chars" | "acts" | "places" | "places+" | "camps" | "flags" | "boards" | "stages" | "when" | "faces"
  | "enemies" | "ails" | "mpcs" | "facs" | "trains" | "gauges" | "areas" | "layer" | "inner" | "kicks"
  | "tables" | "draws" | "recipes" | "quests" | "endings" | "pets" | "traits" | "foes" | "shops" | "edus" | "gifts" | "tzs" | "handouts" | "infos";
/** 목록 하나를 통째로 고르는 자리 → 그 목록의 종류(그 자리에서 이름만 만들 수도 있어요) */
export const SRC_KIND: Partial<Record<Src, ListKind>> = { items: "item", "items+": "item", drops: "item", ammo: "item", enemies: "enemy", ails: "ailment", mpcs: "mpc", facs: "facility", trains: "training", gauges: "gauge", tables: "explore", draws: "gacha", recipes: "recipe", quests: "quest", endings: "ending", pets: "pet", handouts: "handout" };
type Show = (d: Raw, c: ListCtx) => boolean;
/** need = 비워 두면 〈고칠 것〉(덜 채운 항목은 비워 둬도 저장돼요) · keep = 안 보이는 동안에도 적은 값을 그대로 둬요(기능을 잠깐 껐다고 줄이 사라지지 않게) */
type Of<T extends string, X> = { t: T; k: string; l: string; /** 세계에 따라 달라지는 이름(제작 등급의 이름 …) */ lc?: (c: ListCtx, d: Raw) => string; show?: Show; hint?: string; keep?: true | Show } & X;
export type Field =
  | Of<"txt" | "area", { max: number; need?: true; ph?: string }>
  | Of<"num", { min: number; max: number; d: number | null; u?: string | "coin"; /** 비울 수 있음(null) */ opt?: true }>
  | Of<"seg", { opts: readonly (readonly [string, string])[]; d: string }>
  | Of<"dd", { src: Src; need?: true; /** 비웠을 때의 이름(없으면 못 비움) */ none?: string }>
  | Of<"tgl", { d: boolean; sub?: string | ((d: Raw, c: ListCtx) => string); /** 못 바꾸는 때와 까닭 */ off?: (d: Raw, c: ListCtx) => string; /** 켤 때 같이 바뀌는 것(기본 값을 단계마다 복사 …) */ fill?: (d: Raw, c: ListCtx) => Raw }>
  | Of<"eff", { ctx: (d: Raw, c: ListCtx) => EffectCtx; when?: (d: Raw) => ItemWhen; max: number; need?: true; /** 등급마다 따로 둘 수 있는 자리 — 그때의 열쇠 */ byG?: string }>
  | Of<"rows", RowsOf>
  | Of<"parts", object>
  | Of<"conds", { max: number; /** 캐릭터를 보는 조건도 되나 */ char: boolean }>
  | Of<"amt", object>
  | Of<"ids", { src: Src; max: number; none: string }>
  /** frame = 보이는 자리의 모양(없으면 GM이 고름) — 맞춘 값은 옆 열쇠 `<k>_fit`에 */
  | Of<"pic", { need?: true; frame?: Frame }>
  /** 배경 그림(PC · 폰을 따로 맞춤 — 맞춘 값은 `<k>_at`) · 시간대마다의 배경 그림(시간대 번호 → 그림) · 색(없으면 none의 뜻 — base가 그때의 색) — 장소 편집(W9-③) */
  | Of<"back", { /** 맞출 것이 없는 그림(지역 지도 — 원본 비율 그대로) */ plain?: true }>
  | Of<"backs", object>
  | Of<"col", { none: string; base: (d: Raw, c: ListCtx) => string }>
  | { t: "note"; text: string | ((d: Raw, c: ListCtx) => string); show?: Show };
export type RowsOf = {
  cols: readonly Col[]; max: number; add: string;
  /** 하나는 꼭(비면 〈고칠 것〉 · 덜 채운 항목은 비워 둬도 돼요) */
  min?: number;
  /** 이 칸(들)의 값이 같은 줄은 하나만 */
  uniq?: readonly string[];
  /** 줄의 차례에 뜻이 있어요(등급 · 단계) — 위아래 단추가 붙어요 */
  order?: true;
  /** 최소 ≤ 최대여야 하는 두 칸 */
  span?: readonly [string, string];
  /** 줄 수가 정해진 표(시설의 레벨 · 시간대마다) — 더하기 · 빼기가 없어요 */
  fix?: (d: Raw, c: ListCtx) => number;
  /** 줄 하나를 골라 그 줄만의 칸들을 고쳐요(시설의 레벨 · 펫의 단계) · l = 고르는 칸의 이름 · name = 줄의 이름 */
  sub?: { l: string; name: (i: number, r: Raw, d: Raw, c: ListCtx) => string; fields: readonly Field[]; show?: Show };
  /** 이 줄들이 바뀔 때 같이 바꿀 것(표정의 이름을 바꾸면 그 표정을 쓰는 대사도) */
  follow?: (was: Raw, now: Raw) => Raw;
  /** 줄이 그 자체로 표인 것(`[[줄…]…]`) — 화면에서는 { rows } 한 칸으로 */
  wrap?: true;
};
/** show = 그 줄에서 이 칸을 쓰나(안 쓰면 처음 값으로) */
export type Col = { k: string; l: string; lc?: (c: ListCtx, d: Raw) => string; show?: (r: Raw, d: Raw, c: ListCtx) => boolean } & (
  | { t: "dd"; src: Src | ((r: Raw) => Src); none?: string; /** 처음 값(없으면 비움) */ d?: string; /** 두 열쇠(kind · ref)로 나눠 적는 칸 */ pair?: true }
  | { t: "num"; min: number; max: number | ((r: Raw) => number); d: number | null; /** 비울 수 있음(null) */ opt?: true; /** 소수로 적는 칸의 눈금 */ step?: number }
  | { t: "opt"; opts: readonly (readonly [string, string])[]; d: string; /** 이 칸을 바꾸면 비울 칸 */ resets?: readonly string[] }
  | { t: "txt"; max: number; need?: true; ph?: string }
  | { t: "pic"; need?: true; frame?: Frame }
  | { t: "id"; p: string }
);
export type Tab = { id: string; l: string; fields: readonly Field[] };
export type KindSpec = {
  tabs: readonly Tab[];
  /** 이름의 글자 수(0 = 이름이 없는 목록 — 이름은 내용에서 만들어요) */
  name: number;
  ph: string;
  /** 켜야 보이나 */
  on: (b: Pick<ListBase, "rules" | "sys">) => boolean;
  /** 칸 하나로는 못 보는 고칠 것(레시피의 등급 합 …) */
  also?: (d: Raw, c: ListCtx) => { tab: string; k: string; why: string; soft?: true } | null;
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
/** 칸 · 줄의 칸의 이름 */
export const labelOf = (f: { l: string; lc?: (c: ListCtx, d: Raw) => string }, c: ListCtx, d: Raw): string => f.lc?.(c, d) ?? f.l;
export const shown = (f: Field, d: Raw, c: ListCtx): boolean => !f.show || f.show(d, c);
/** 화면에 그 칸이 하나도 없는 탭은 안 보여요 */
export const tabShown = (t: Tab, d: Raw, c: ListCtx): boolean => t.fields.some((f) => shown(f, d, c));
/** 나눠 적는 칸(kind · ref) ↔ 고르는 칸의 값 하나 */
export const pairOf = (r: Raw): string => (r.kind === "coin" ? "coin" : typeof r.ref === "string" && r.ref ? (r.kind === "cat" ? `cat:${r.ref}` : r.ref) : "");
export const pairTo = (v: string): Raw => (v === "coin" ? { kind: "coin", ref: "" } : v.startsWith("cat:") ? { kind: "cat", ref: v.slice(4) } : { kind: "item", ref: v });
