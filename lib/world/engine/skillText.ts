/** 스킬 효과의 글(W7-⑤ — 유대 · 스킬창 · 캐릭터 보기 · GM의 붙이기 창) — "체력 +1D6 · 고른 한 명" · "힘 +2 · 3턴 동안 · 나" */
import type { CharRules } from "../rules";
import { BT } from "../textBag";
import { UT } from "../textBond";
import { ACT_NAME, placeFxFace } from "../textTime";
import type { ActKind } from "./acts";
import { ALL_GAUGES, pickOf } from "./effects";
import type { Effect } from "./types";

/** "다음 한 번" · "다음 3번" */
export const nextText = (n?: number | null): string => BT.nextN(n ?? 1);
const DUR = (e: Effect): string => {
  const n = Math.max(1, e.durN ?? 1);
  switch (e.dur) {
    case "next": return nextText(e.durN);
    case "turn": return `${n}턴 동안`;
    case "bat": return "이번 전투 동안";
    case "day": return "오늘 하루";
    case "hour": return `실제 ${n}시간 동안`;
    case "move": return "장소 옮기기 전까지";
    case "story": return "다음 일차까지";
    case "perm": return "계속";
    default: return ""; // 즉시 · 늘 붙어 있음은 따로 안 적어요
  }
};
export const durText = DUR;
/** 상태이상을 고르는 효과 — "출혈 걸기" · "적에게 출혈 걸기" · "출혈 저항 +20%"(없어진 상태이상이면 효과 이름 그대로) */
function ailText(e: Effect, base: string, ail?: (id: string) => string): string {
  const n = pickOf(e.k) === "ail" ? (ail?.(e.pick) ?? "") : "";
  return !n ? base : e.k === "foe_ail" ? `적에게 ${n} 걸기` : base.replace("상태이상", n);
}
export function effectText(e: Effect, r: CharRules, gauge: (id: string) => string, ail?: (id: string) => string, /** 협동 스킬이면 대상 "나" = 참여한 사람 모두(W8-③-가) */ coop = false): string {
  const base = ailText(e, placeFxFace(e, r).text, ail);
  const head = e.k === "gauge" || e.k === "gauge_slow" ? `${!e.pick || e.pick === ALL_GAUGES ? "모든 게이지" : gauge(e.pick)} · ${base}` : e.k === "act_refill" || e.k === "act_max" ? base.replace("행동 횟수", `행동 횟수 "${e.pick && e.pick in ACT_NAME ? ACT_NAME[e.pick as ActKind] : "모두"}"`) : base;
  const tg = e.tg === "me" ? (e.dur === "always" ? "" : coop ? UT.coopAll : UT.set.tgs.me) : e.tg === "pick" ? UT.set.tgs.pick : e.tg === "picks" ? UT.set.picks(e.tgN ?? 2) : e.tg === "room" ? UT.set.tgs.room : e.tg === "foe1" ? UT.set.tgs.foe1 : e.tg === "foeN" ? UT.set.foeN(e.tgN ?? 1) : e.tg === "foes" ? UT.set.tgs.foes : "";
  return [head, DUR(e), tg].filter(Boolean).join(" · ");
}
