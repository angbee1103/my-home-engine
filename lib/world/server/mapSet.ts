import "server-only";
import type { WorldFields } from "../types";
import type { Raw } from "./common";

const obj = (x: unknown): Raw => (x && typeof x === "object" && !Array.isArray(x) ? (x as Raw) : {});
/** 규칙 묶음의 지도 칸(★ rules.map) — 아는 칸만 바꾸고 나머지는 그대로. 세계 설정 저장과 장소 · 지도 편집이 같이 써요 */
export const mapRule = (rules: unknown, m: WorldFields["map"]): Raw => ({
  ...obj(obj(rules).map), link_only: m.linkOnly, start: m.start, near_only: m.nearOnly === true, ...(m.pic !== undefined ? { pic: m.pic } : {}), ...(m.pins ? { pins: m.pins } : {}),
});
