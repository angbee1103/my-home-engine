/**
 * 통신(무전)의 설정(W7-③ · 기획서 10장 "통신" · 시안 World-Set "통신 설정" · D11-W7-3 4장). 화면 · 서버가 같은 함수를 써요.
 *
 * - ★ 열쇠(배포 뒤 못 바꿔요): 세계 규칙 `rules.comm` = n(수단 이름) · use(any 언제나 · item 아이템이 있을 때 · place 정해 둔 장소끼리) · item · pl(장소 번호들) ·
 *   lim(none 없음 · day 하루 N번 · coin 보낼 때마다 화폐 · bat 보낼 때마다 아이템 1개) · day · coin · bat(아이템 번호) · fx(bubble 말풍선 · static 지지직)
 */
import { COMM } from "./limits";
import { lineText } from "./text-clean";

export const COMM_USE = ["any", "item", "place"] as const;
export const COMM_LIM = ["none", "day", "coin", "bat"] as const;
export const COMM_FX = ["bubble", "static"] as const;
export type CommSet = {
  n: string; use: (typeof COMM_USE)[number]; item: string; pl: string[]; lim: (typeof COMM_LIM)[number]; day: number; coin: number; bat: string; fx: (typeof COMM_FX)[number];
};
/** 새 세계의 처음 값(시안) — 무전기 · 언제나 · 제한 없음 · 말풍선 */
export const COMM_SET_0: CommSet = { n: "무전기", use: "any", item: "", pl: [], lim: "none", day: COMM.day0, coin: COMM.coin0, bat: "", fx: "bubble" };
/** 저장을 막는 까닭 — 이름이 비었음 · 고른 것이 없음(아이템 · 장소 둘 · 쓸 아이템) */
export type CommFault = "name" | "item" | "place" | "bat";

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const obj = (x: unknown): Record<string, unknown> => (x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : {});
const idOr = (x: unknown): x is string => x === "" || (typeof x === "string" && ID.test(x));
const int = (x: unknown, r: { min: number; max: number }): x is number => typeof x === "number" && Number.isInteger(x) && x >= r.min && x <= r.max;
const has = (list: readonly unknown[], x: unknown) => list.includes(x);
/** 저장 검사(화면 · 서버가 같은 함수) — why = 화면이 글로 알려 줄 까닭(없으면 모양이 틀림) */
export function checkCommSet(raw: unknown): { ok: true; value: CommSet } | { ok: false; why?: CommFault } {
  const r = obj(raw);
  if (Object.keys(r).length !== 9 || typeof r.n !== "string") return { ok: false };
  if (!has(COMM_USE, r.use) || !has(COMM_LIM, r.lim) || !has(COMM_FX, r.fx) || !idOr(r.item) || !idOr(r.bat) || !int(r.day, COMM.day) || !int(r.coin, COMM.coin)) return { ok: false };
  const pl = r.pl;
  if (!Array.isArray(pl) || pl.length > COMM.places || !pl.every((x) => typeof x === "string" && ID.test(x)) || new Set(pl).size !== pl.length) return { ok: false };
  const n = lineText(r.n, COMM.name);
  if (!n) return r.n.trim() ? { ok: false } : { ok: false, why: "name" };
  if (r.use === "item" && !r.item) return { ok: false, why: "item" };
  if (r.use === "place" && pl.length < 2) return { ok: false, why: "place" };
  if (r.lim === "bat" && !r.bat) return { ok: false, why: "bat" };
  return { ok: true, value: { n, use: r.use as CommSet["use"], item: r.item, pl: [...(pl as string[])], lim: r.lim as CommSet["lim"], day: r.day, coin: r.coin, bat: r.bat, fx: r.fx as CommSet["fx"] } };
}
/** 저장된 값 — 모양이 틀리면 처음 값. 고른 아이템 · 장소가 목록에서 지워졌으면 엔진이 "안 닿음"으로 봐요 */
export function commSetOf(rules: unknown): CommSet {
  const got = checkCommSet(obj(rules).comm);
  return got.ok ? got.value : COMM_SET_0;
}
