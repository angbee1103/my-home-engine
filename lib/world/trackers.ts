/**
 * 추적자(목록 "추적자" — W8-②-가 · 기획서 8장 · D11 10장 · 시안 11-3 `KD.tk` · D11-W8-2 1-2). 서버(엔진 · 문) · 연습실이 같은 모양을 써요.
 *
 * - ★ 열쇠(배포 뒤 못 바꿔요): pic · inT(나타날 때 문구) · when(enter 그 장소에 들어올 때 · pturn 머무는 동안 턴마다) · pct(확률 %) · places[장소 번호](비우면 모든 위험 지역) · conds[조건 줄](세계 · 방을 보는 것만) ·
 *   deal(run 도주만 · fight 싸울 수도) · foe(싸울 때 쓰는 적) · rs(도주 판정 스탯 — 비움 세계 설정대로 · `_dice` 주사위만) · rv(도주 성공수치) · fail(dmg 피해 · ail 상태이상 · drag 끌려감) · fDmg(수치 조각 — 숫자 · 주사위만) · fAil · fPl ·
 *   chase{ on, n, unit(turn 턴 · move 장소 옮기기) } · dex(도감에 보일 글 — W10-①-가)
 * - 시안의 "제한시간 끝 · 특정 장소 · 블록에서" · "확률 더하기" · 실패 "블록"은 없어요(D11 10장이 새것 · 블록으로 부르는 길은 [전투] 블록의 적 자리).
 * - 틀린 줄은 버리고 범위를 넘는 수는 잘라요. 상태이상 · 장소가 있는지는 쓸 때 엔진이 봐요.
 */
import { CHAR_CONDS, readConds, type Cond } from "./engine/cond";
import type { Part } from "./engine/types";
import { TRACK as T } from "./limits";
import { atkParts } from "./pets";
import { dexNote } from "./handouts";
import { lineText } from "./text-clean";
import { fitPut, type Shot } from "./fit";

export const TRACK_WHEN = ["enter", "pturn"] as const;
export const TRACK_DEAL = ["run", "fight"] as const;
export const TRACK_FAIL = ["dmg", "ail", "drag"] as const;
export const CHASE_UNIT = ["turn", "move"] as const;
export type ChaseUnit = (typeof CHASE_UNIT)[number];
export type TrackerDef = {
  id: string; n: string; pic: string | null; fit?: Shot; inT: string; when: (typeof TRACK_WHEN)[number]; pct: number; places: string[]; conds: Cond[];
  deal: (typeof TRACK_DEAL)[number]; foe: string; rs: string; rv: number; fail: (typeof TRACK_FAIL)[number]; fDmg: Part[]; fAil: string; fPl: string;
  chase: { on: boolean; n: number; unit: ChaseUnit };
  /** 도감 글(W10-①-가) — 전에 시작한 전투의 사본에는 없어요 */ dex?: string;
};
/** 방에 따라붙은 추적자 — n = 남은 수(그만큼 더 굴려요) */
export type Chase = { id: string; n: number; unit: ChaseUnit };
/** 방의 추적자 자리 — off = GM이 이 세계의 추적자를 멈춤 · rest = 쉬는 굴림이 몇 번 남았나 */
export type HuntMark = { off: boolean; rest: number; chase: Chase | null };
export const HUNT_0: HuntMark = { off: false, rest: 0, chase: null };

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const FILE = /^[A-Za-z0-9_-]{1,120}$/;
type Raw = Record<string, unknown>;
const obj = (x: unknown): Raw => (x && typeof x === "object" && !Array.isArray(x) ? (x as Raw) : {});
const num = (x: unknown, r: { min: number; max: number }, d: number): number => {
  const n = typeof x === "string" && x.trim() !== "" ? Number(x) : x;
  return typeof n === "number" && Number.isFinite(n) ? Math.min(r.max, Math.max(r.min, Math.round(n))) : d;
};
const text = (x: unknown, max: number): string => (typeof x === "string" ? (lineText(x, max) ?? lineText([...x].slice(0, max).join(""), max) ?? "") : "");
const id = (x: unknown): string => (typeof x === "string" && ID.test(x) ? x : "");
const one = <V extends string>(x: unknown, l: readonly V[], d: V): V => ((l as readonly unknown[]).includes(x) ? (x as V) : d);

/** 저장된 추적자 하나를 읽어요(목록 줄의 번호 · 이름 + data) */
export function readTracker(tid: string, name: string, raw: unknown): TrackerDef {
  const d = obj(raw);
  const c = obj(d.chase);
  return {
    id: tid, n: text(name, T.name), pic: typeof d.pic === "string" && FILE.test(d.pic) ? d.pic : null, ...fitPut(d.pic_fit), inT: text(d.inT, T.text), when: one(d.when, TRACK_WHEN, "enter"), pct: num(d.pct, T.pct, T.pct0),
    places: [...new Set((Array.isArray(d.places) ? d.places : []).map(id).filter((x) => x))].slice(0, T.places), conds: readConds(d.conds, T.conds).filter((x) => !CHAR_CONDS.includes(x.what)),
    deal: one(d.deal, TRACK_DEAL, "run"), foe: id(d.foe), rs: id(d.rs), rv: num(d.rv, T.rv, T.rv0), fail: one(d.fail, TRACK_FAIL, "dmg"), fDmg: atkParts(d.fDmg), fAil: id(d.fAil), fPl: id(d.fPl),
    chase: { on: c.on === true, n: num(c.n, T.chase, T.chase0), unit: one(c.unit, CHASE_UNIT, "turn") },
    dex: dexNote(d.dex),
  };
}
/** 방에 적어 둔 따라붙음 — 모르는 모양이면 없음 */
export function readChase(raw: unknown): Chase | null {
  const r = obj(raw);
  const who = id(r.id);
  return who && typeof r.n === "number" && Number.isInteger(r.n) && r.n >= 1 && r.n <= T.chase.max && (CHASE_UNIT as readonly unknown[]).includes(r.u) ? { id: who, n: r.n, unit: r.u as ChaseUnit } : null;
}
export const chaseData = (c: Chase) => ({ id: c.id, n: c.n, u: c.unit });
