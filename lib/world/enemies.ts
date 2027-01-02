/**
 * 적(목록 "적" — W8-① · 기획서 8장 · 시안 11-3 `KD.en` · D11-W8-1 4장). 서버(엔진 · 문) · 연습실이 같은 모양을 써요.
 *
 * - ★ 열쇠(배포 뒤 못 바꿔요) — 시안의 칸 이름 그대로: pic · hp · atk(수치 조각 — 숫자 · 주사위만) · atkN · inT(나타날 때) · atkT[{ t }](공격할 때 — 여러 줄 중 무작위) · dieT(쓰러질 때) ·
 *   hitE(맞을 때 추가 효과) · meetE(마주칠 때) · meet1(캐릭터마다 처음 볼 때만) · spE(특수 행동 — 라운드마다 확률) · weak[{ x, m }](x = 주스탯 번호 · `cat:분류` · m = 피해 배수)
 *   drops[{ kind(item 아이템 · cat 분류 전체 · coin 화폐), ref(번호 — 화폐면 빈 글), min, max, pct }](처치하면 — 줄마다 따로 굴려요 · D11 8-4) · rewB(보상 유대 — 같이 싸운 캐릭터끼리).
 *   시안의 rewI · rewC(보상 아이템 · 화폐)는 drops가 대신해요 · rewInfo(보상 정보 — 그 정보를 적은 [얻기 · 정보] 블록의 번호) · dex(도감에 보일 글)는 W10-①-가.
 * - 틀린 줄은 버리고 범위를 넘는 수는 잘라요. 효과의 검사(세계의 상태가 있나)는 쓸 때 엔진이 해요(펫 · 시설과 같게).
 */
import type { Part } from "./engine/types";
import { BATTLE as B } from "./limits";
import { atkParts } from "./pets";
import { dexNote } from "./handouts";
import { lineText } from "./text-clean";
import { fitPut, type Shot } from "./fit";

export type EnemyDef = {
  id: string; n: string; pic: string | null; fit?: Shot; hp: number; atk: Part[]; atkN: number; inT: string; atkT: string[]; dieT: string;
  hitE: unknown[]; meetE: unknown[]; meet1: boolean; spE: unknown[]; weak: { x: string; m: number }[];
  drops: Drop[]; rewB: number;
  /** 이기면 얻는 정보 · 도감 글(W10-①-가) — 전에 시작한 전투의 사본에는 없어요 */
  rewInfo?: string; dex?: string;
};
export const DROP_KINDS = ["item", "cat", "coin"] as const;
/** 드롭 한 줄(D11 8-4 — 탐색 표의 줄과 같은 모양) */
export type Drop = { kind: (typeof DROP_KINDS)[number]; ref: string; min: number; max: number; pct: number };
const REF = /^(cat:)?[A-Za-z0-9_-]{1,64}$/;
const FILE = /^[A-Za-z0-9_-]{1,120}$/;
type Raw = Record<string, unknown>;
const obj = (x: unknown): Raw => (x && typeof x === "object" && !Array.isArray(x) ? (x as Raw) : {});
const rows = (x: unknown, max: number): Raw[] => (Array.isArray(x) ? x.slice(0, max).map(obj) : []);
const num = (x: unknown, r: { min: number; max: number }, d: number): number => {
  const n = typeof x === "string" && x.trim() !== "" ? Number(x) : x;
  return typeof n === "number" && Number.isFinite(n) ? Math.min(r.max, Math.max(r.min, Math.round(n))) : d;
};
const text = (x: unknown, max: number): string => (typeof x === "string" ? (lineText(x, max) ?? lineText([...x].slice(0, max).join(""), max) ?? "") : "");
const effs = (x: unknown): unknown[] => (Array.isArray(x) ? x.slice(0, B.eff) : []);

/** 드롭 줄 — 가리키는 것이 없는 줄은 버리고, 최소 > 최대면 바꿔 읽어요 */
function dropsOf(raw: unknown): Drop[] {
  return rows(raw, B.drops).flatMap((r): Drop[] => {
    const kind = DROP_KINDS.find((k) => k === r.kind);
    const ref = typeof r.ref === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(r.ref) ? r.ref : "";
    if (!kind || (kind !== "coin" && !ref)) return [];
    const range = kind === "coin" ? B.dropCoin : B.dropN;
    const [a, b] = [num(r.min, range, 1), num(r.max, range, num(r.min, range, 1))];
    return [{ kind, ref: kind === "coin" ? "" : ref, min: Math.min(a, b), max: Math.max(a, b), pct: num(r.pct, B.dropPct, 100) }];
  });
}
/** 드롭이 가리키는 아이템과 분류(그 정의를 같이 실으려고) */
export const dropRefs = (foes: Iterable<EnemyDef>): { items: string[]; cats: string[] } => {
  const all = [...foes].flatMap((f) => f.drops);
  return { items: all.filter((d) => d.kind === "item").map((d) => d.ref), cats: all.filter((d) => d.kind === "cat").map((d) => d.ref) };
};

/** 저장된 적 하나를 읽어요(목록 줄의 번호 · 이름 + data) */
export function readEnemy(id: string, name: string, raw: unknown): EnemyDef {
  const d = obj(raw);
  const weak: EnemyDef["weak"] = [];
  for (const w of rows(d.weak, B.weak)) {
    const m = typeof w.m === "number" && Number.isFinite(w.m) ? Math.min(B.weakM.max, Math.max(B.weakM.min, Math.round(w.m * 10) / 10)) : 1;
    if (typeof w.x === "string" && REF.test(w.x) && m > 1 && !weak.some((x) => x.x === w.x)) weak.push({ x: w.x, m });
  }
  return {
    id, n: text(name, B.name), pic: typeof d.pic === "string" && FILE.test(d.pic) ? d.pic : null, ...fitPut(d.pic_fit), hp: num(d.hp, B.hp, B.hp0), atk: atkParts(d.atk), atkN: num(d.atkN, B.atkN, 1),
    inT: text(d.inT, B.text), atkT: rows(d.atkT, B.lines).map((x) => text(x.t, B.text)).filter((x) => x), dieT: text(d.dieT, B.text),
    hitE: effs(d.hitE), meetE: effs(d.meetE), meet1: d.meet1 !== false, spE: effs(d.spE), weak, drops: dropsOf(d.drops), rewB: num(d.rewB, B.rewB, 0),
    rewInfo: typeof d.rewInfo === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(d.rewInfo) ? d.rewInfo : "", dex: dexNote(d.dex),
  };
}
/** "1D6 + 4" — 카드의 공격 한 줄 */
export const atkText = (list: readonly Part[]): string =>
  list.map((p, i) => `${p.sign < 0 ? (i ? " − " : "−") : i ? " + " : ""}${p.kind === "dice" ? `${p.v}D${p.m}` : p.v}`).join("") || "0";
