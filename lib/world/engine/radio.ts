/**
 * 무전의 셈(W7-③ · 시안 World-Play `radioRule` · D11-W7-3 4장) — 지금 보낼 수 있나 · 그 방에 닿나 · 보내면 무엇이 드나 · 지지직.
 * DB를 몰라요: 두 방의 장소 · 보내는 캐릭터의 한 벌 · 받는 방 캐릭터의 한 벌만 봐요.
 */
import type { CommSet } from "../comms";
import { COMM } from "../limits";
import { realDay } from "./acts";
import { payable, takeOpen } from "./quest";
import type { Kit, Sheet } from "./types";

export type RadioWhy = "comm_item" | "comm_here" | "comm_day" | "no_money" | "comm_bat";
export type RadioFar = "comm_empty" | "comm_far" | "comm_noitem";

/** 하루 횟수의 열쇠(w_counters) — 실제 날짜 · 0시에 다시 채워져요(시안) */
export const radioKey = (char: string, now: number): string => `r:comm:c:${char}:${realDay(now, 0)}`;
const holds = (s: Pick<Sheet, "bag">, item: string): boolean => s.bag.some((b) => b.item === item && b.n > 0);

/** 보내는 쪽 — 막히면 까닭(used = 오늘 보낸 수) */
export function radioWhy(set: CommSet, s: Sheet, place: string | null, used: number, kit: Kit): RadioWhy | null {
  if (set.use === "item" && !holds(s, set.item)) return "comm_item";
  if (set.use === "place" && !(place && set.pl.includes(place))) return "comm_here";
  if (set.lim === "day" && used >= set.day) return "comm_day";
  if (set.lim === "coin" && s.money < set.coin) return "no_money";
  if (set.lim === "bat" && payable(s, set.bat, kit) < 1) return "comm_bat";
  return null;
}
/** 받는 쪽 — others = 그 방에 든 살아 있는 캐릭터(보내는 캐릭터 빼고) 가운데 수단을 가진 수 · 모두의 수 */
export function radioFar(set: CommSet, place: string | null, others: { n: number; have: number }): RadioFar | null {
  if (others.n < 1) return "comm_empty";
  if (set.use === "place" && !(place && set.pl.includes(place))) return "comm_far";
  return set.use === "item" && others.have < 1 ? "comm_noitem" : null;
}
/** 보낸 값을 치러요(막힘은 부르는 쪽이 radioWhy로 먼저) */
export function radioPay(set: CommSet, s: Sheet): Sheet {
  if (set.lim === "coin") return { ...s, money: s.money - set.coin };
  return set.lim === "bat" ? takeOpen(s, set.bat, 1) : s;
}
/**
 * 지지직 — 낱말의 넷 중 하나쯤에서 글자 하나를 "▒"로(두 글자 이상 낱말만 · 하나도 안 걸리면 아무 낱말 하나). 보낼 때 한 번 정해서 저장해요(새로 고쳐도 같은 자리).
 * 서버에서만 불러요 — 받는 방에는 가린 글만 가요(Y130)
 */
export function garble(text: string, roll: (n: number, m: number) => number): string {
  const parts = text.split(/(\s+)/);
  const can = parts.flatMap((p, i) => ([...p].filter((ch) => /[\p{L}\p{N}]/u.test(ch)).length >= 2 ? [i] : []));
  if (!can.length) return text.replace(/[\p{L}\p{N}]/gu, COMM.hole);
  const hit = new Set(can.filter(() => roll(1, COMM.hide) === 1));
  if (!hit.size) hit.add(can[roll(1, can.length) - 1]!);
  return parts
    .map((p, i) => {
      if (!hit.has(i)) return p;
      const chars = [...p];
      const at = chars.flatMap((ch, j) => (/[\p{L}\p{N}]/u.test(ch) ? [j] : []));
      chars[at[roll(1, at.length) - 1]!] = COMM.hole;
      return chars.join("");
    })
    .join("");
}
