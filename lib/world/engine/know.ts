/** 아는 레시피(W7-① · 기획서 F장 "레시피는 처음부터 / 배워야") — 효과 "레시피 배우기" · [얻기 · 레시피] · 제작창이 같이 써요 */
import type { RecipeDef } from "../crafts";
import type { Sheet } from "./types";

export const knows = (s: Pick<Sheet, "know">, r: Pick<RecipeDef, "id" | "know">): boolean => r.know === "start" || (s.know ?? []).includes(r.id);
/** 배워요 — 이미 알면 null(처음부터 아는 레시피도) */
export const learn = (s: Sheet, r: RecipeDef): Sheet | null => (knows(s, r) ? null : { ...s, know: [...(s.know ?? []), r.id] });
