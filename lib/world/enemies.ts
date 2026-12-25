/**
 * 적(목록 "적" — W8-① · 기획서 8장 · 시안 11-3 `KD.en` · D11-W8-1 4장). 서버(엔진 · 문) · 연습실이 같은 모양을 써요.
 *
 * - ★ 열쇠(배포 뒤 못 바꿔요) — 시안의 칸 이름 그대로: pic · hp · atk(수치 조각 — 숫자 · 주사위만) · atkN · inT(나타날 때) · atkT[{ t }](공격할 때 — 여러 줄 중 무작위) · dieT(쓰러질 때) ·
 *   hitE(맞을 때 추가 효과) · meetE(마주칠 때) · meet1(캐릭터마다 처음 볼 때만) · spE(특수 행동 — 라운드마다 확률) · weak[{ x, m }](x = 주스탯 번호 · `cat:분류` · m = 피해 배수)
 *   처치 보상 · 드롭(rewI · rewC · rewInfo · rewB · drops)은 W8-②가 읽어요.
 * - 틀린 줄은 버리고 범위를 넘는 수는 잘라요. 효과의 검사(세계의 상태가 있나)는 쓸 때 엔진이 해요(펫 · 시설과 같게).
 */
import type { Part } from "./engine/types";
import { BATTLE as B, EFFECT } from "./limits";
import { lineText } from "./text-clean";

export type EnemyDef = {
  id: string; n: string; pic: string | null; hp: number; atk: Part[]; atkN: number; inT: string; atkT: string[]; dieT: string;
  hitE: unknown[]; meetE: unknown[]; meet1: boolean; spE: unknown[]; weak: { x: string; m: number }[];
};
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

/** 공격 조각 — 숫자 · 주사위만(적에게는 스탯이 없어요) */
function parts(x: unknown): Part[] {
  return rows(x, EFFECT.parts).flatMap((p): Part[] => {
    const sign = p.sign === -1 ? -1 : 1;
    if (p.kind === "num" && typeof p.v === "number" && Number.isFinite(p.v)) return [{ sign, kind: "num", v: Math.min(EFFECT.num, Math.max(0, Math.round(p.v))) }];
    if (p.kind === "dice" && (EFFECT.sides as readonly unknown[]).includes(p.m)) return [{ sign, kind: "dice", v: num(p.v, EFFECT.dice, 1), m: p.m as number }];
    return [];
  });
}
/** 저장된 적 하나를 읽어요(목록 줄의 번호 · 이름 + data) */
export function readEnemy(id: string, name: string, raw: unknown): EnemyDef {
  const d = obj(raw);
  const weak: EnemyDef["weak"] = [];
  for (const w of rows(d.weak, B.weak)) {
    const m = typeof w.m === "number" && Number.isFinite(w.m) ? Math.min(B.weakM.max, Math.max(B.weakM.min, Math.round(w.m * 10) / 10)) : 1;
    if (typeof w.x === "string" && REF.test(w.x) && m > 1 && !weak.some((x) => x.x === w.x)) weak.push({ x: w.x, m });
  }
  return {
    id, n: text(name, B.name), pic: typeof d.pic === "string" && FILE.test(d.pic) ? d.pic : null, hp: num(d.hp, B.hp, B.hp0), atk: parts(d.atk), atkN: num(d.atkN, B.atkN, 1),
    inT: text(d.inT, B.text), atkT: rows(d.atkT, B.lines).map((x) => text(x.t, B.text)).filter((x) => x), dieT: text(d.dieT, B.text),
    hitE: effs(d.hitE), meetE: effs(d.meetE), meet1: d.meet1 !== false, spE: effs(d.spE), weak,
  };
}
/** "1D6 + 4" — 카드의 공격 한 줄 */
export const atkText = (list: readonly Part[]): string =>
  list.map((p, i) => `${p.sign < 0 ? (i ? " − " : "−") : i ? " + " : ""}${p.kind === "dice" ? `${p.v}D${p.m}` : p.v}`).join("") || "0";
