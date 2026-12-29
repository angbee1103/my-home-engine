/**
 * 시설(목록 "시설" — W7-② · 기획서 10장 "거점" · 시안 11-3 `KD.fc` · D11 8-6 · D11-W7-2 3장)과 세계 설정 › 시스템 › 공동 창고.
 * 서버(엔진 · 문) · 연습실 · 설정 화면이 같은 모양을 써요.
 *
 * - ★ 열쇠는 시안의 칸 이름 그대로예요(배포 뒤 못 바꿔요).
 *   시설(`facility`): pic · maxLv · conds(조건 줄) · who(all 누구나 · gm GM 승인) · pay(inv 내 가방 · box 공동 창고 · both 둘 다) ·
 *     camps(지을 수 있는 베이스캠프의 장소 번호 — 비우면 모두 · 시안에 없는 칸 · 12-10 결정) · levels[{ coin, items[{ i, c }], eff }](1레벨부터 차례로)
 *   세계 규칙(`rules.box`): n(칸 수) · where(any 어디서나 · camp 베이스캠프에서만) · take(all 누구나 · gm GM 승인)
 * - 레벨은 시설에 안 적어요 — (시설, 베이스캠프)마다 따로예요(표 w_facility_levels).
 * - 틀린 줄은 버리고 범위를 넘는 수는 잘라요. 효과의 검사(세계의 스탯이 있나)는 쓸 때 엔진이 해요(장소 효과와 같게).
 */
import { readConds, type Cond } from "./engine/cond";
import { BASE as B, STORE as S } from "./limits";
import { lineText } from "./text-clean";
import { fitPut, type Shot } from "./fit";

export const FAC_WHO = ["all", "gm"] as const;
export type FacWho = (typeof FAC_WHO)[number];
export const FAC_PAY = ["inv", "box", "both"] as const;
export type FacPay = (typeof FAC_PAY)[number];
/** 이번에 비용을 어디서 내나 */
export type PayFrom = "inv" | "box";
export type FacLevel = { coin: number; items: { i: string; c: number }[]; /** 적힌 그대로(쓸 때 검사 — engine/base.ts) */ eff: unknown[] };
export type FacilityDef = { id: string; n: string; pic: string | null; fit?: Shot; maxLv: number; conds: Cond[]; who: FacWho; pay: FacPay; camps: string[]; levels: FacLevel[]; hidden: boolean };

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const FILE = /^[A-Za-z0-9_-]{1,120}$/;
type Raw = Record<string, unknown>;
const obj = (x: unknown): Raw => (x && typeof x === "object" && !Array.isArray(x) ? (x as Raw) : {});
const id = (x: unknown): string => (typeof x === "string" && ID.test(x) ? x : "");
const one = <T extends string>(x: unknown, list: readonly T[], d: T): T => ((list as readonly unknown[]).includes(x) ? (x as T) : d);
const num = (x: unknown, r: { min: number; max: number }, d: number): number => {
  const n = typeof x === "string" && x.trim() !== "" ? Number(x) : x;
  return typeof n === "number" && Number.isFinite(n) ? Math.min(r.max, Math.max(r.min, Math.round(n))) : d;
};

function readLevel(raw: unknown): FacLevel {
  const r = obj(raw);
  const items: FacLevel["items"] = [];
  for (const m of (Array.isArray(r.items) ? r.items.slice(0, B.items) : []).map(obj)) {
    const i = id(m.i);
    // 같은 물건을 두 번 적은 줄은 처음 것만(레시피의 재료와 같게)
    if (i && !items.some((x) => x.i === i)) items.push({ i, c: num(m.c, B.itemN, 1) });
  }
  return { coin: num(r.coin, B.coin, 0), items, eff: Array.isArray(r.eff) ? r.eff.slice(0, B.eff) : [] };
}
/** 저장된 시설 하나를 읽어요(목록 줄의 번호 · 이름 + data) — levels는 늘 최대 레벨 수만큼(덜 적은 레벨은 비용 · 효과 없음) */
export function readFacility(fid: string, name: string, raw: unknown, hidden = false): FacilityDef {
  const d = obj(raw);
  const maxLv = num(d.maxLv, B.lv, 1);
  const list = Array.isArray(d.levels) ? d.levels : [];
  return {
    id: fid, n: typeof name === "string" ? (lineText(name, B.name) ?? lineText([...name].slice(0, B.name).join(""), B.name) ?? "") : "",
    pic: typeof d.pic === "string" && FILE.test(d.pic) ? d.pic : null, ...fitPut(d.pic_fit), maxLv, conds: readConds(d.conds, B.conds), who: one(d.who, FAC_WHO, "all"), pay: one(d.pay, FAC_PAY, "inv"),
    camps: [...new Set((Array.isArray(d.camps) ? d.camps.slice(0, B.camps) : []).map(id).filter((x) => x))],
    levels: Array.from({ length: maxLv }, (_, i) => readLevel(list[i])), hidden,
  };
}
/** 비용으로 드는 물건들(판에 실을 것) */
export const facItems = (f: FacilityDef): string[] => f.levels.flatMap((l) => l.items.map((x) => x.i));
/** 그 베이스캠프에 지을 수 있는 시설인가(고른 곳이 없으면 모든 베이스캠프) */
export const facAt = (f: Pick<FacilityDef, "camps">, place: string): boolean => !f.camps.length || f.camps.includes(place);
/** 비용을 낼 수 있는 곳 — 공동 창고를 끈 세계면 내 가방만(D11-W7-2 3장) */
export const paysOf = (f: Pick<FacilityDef, "pay">, storeOn: boolean): PayFrom[] => (!storeOn || f.pay === "inv" ? ["inv"] : f.pay === "box" ? ["box"] : ["inv", "box"]);

/* ── 세계 설정 › 시스템 › 공동 창고 ── */

export const BOX_WHERE = ["any", "camp"] as const;
export const BOX_TAKE = ["all", "gm"] as const;
export type BoxSet = { n: number; where: (typeof BOX_WHERE)[number]; take: (typeof BOX_TAKE)[number] };
/** 새 세계의 처음 값 — 50칸 · 어디서나(확정 2026-12-10) · 누구나 */
export const BOX_SET_0: BoxSet = { n: S.slots0, where: "any", take: "all" };
/** 저장 검사(화면 · 서버가 같은 함수) — 칸 수는 열 칸씩 */
export function checkBoxSet(raw: unknown): BoxSet | null {
  const r = obj(raw);
  const n = r.n;
  if (Object.keys(r).length !== 3 || typeof n !== "number" || !Number.isInteger(n) || n < S.slots.min || n > S.slots.max || n % S.slots.step !== 0) return null;
  if (!(BOX_WHERE as readonly unknown[]).includes(r.where) || !(BOX_TAKE as readonly unknown[]).includes(r.take)) return null;
  return { n, where: r.where as BoxSet["where"], take: r.take as BoxSet["take"] };
}
export const boxSetOf = (rules: unknown): BoxSet => checkBoxSet(obj(rules).box) ?? BOX_SET_0;
