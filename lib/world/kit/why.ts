/** 엔진이 막은 까닭(RunWhy · MoveFail) → 화면이 글을 고르는 낱말(WorldReason). 서버의 문과 시험 플레이가 같이 써요. 없는 진입 · 장소는 부르는 쪽이 따로 답해요 */
import type { WorldReason } from "../can";
import type { MoveFail, RunWhy } from "../engine/run";

export const RUN_WHY: Record<Exclude<RunWhy, "entry_gone">, WorldReason> = {
  locked: "entry_locked", count_end: "count_end", room_busy: "room_busy", char_busy: "char_busy", not_in_room: "not_in_room", char_dead: "char_dead",
  no_run: "run_gone", late: "late", not_yours: "not_yours", bad_pick: "bad_pick", too_fast: "too_fast", act_none: "act_none", heal_none: "heal_none", paused: "battle_paused", running: "battle_on", item_gone: "item_gone", item_no: "item_no", skill_no: "skill_no",
  spar_off: "spar_off", spar_real: "spar_real", spar_dare: "spar_dare", spar_mut: "spar_mut", spar_day: "spar_day", spar_who: "spar_who", spar_gone: "spar_gone",
  item_nogive: "item_nogive", item_held: "item_held", item_quest: "item_quest", no_money: "no_money", no_room: "no_room", to_full: "to_full",
};
export const MOVE_WHY: Record<Exclude<MoveFail["why"], "place_gone">, WorldReason> = {
  room_busy: "room_busy", move_busy: "move_busy", timer_lock: "timer_lock", char_stun: "char_stun", not_in_room: "not_in_room",
  place_q: "place_q", same_place: "same_place", no_link: "no_link", place_locked: "place_locked", cost: "move_cost",
  area_exit: "area_exit", area_inside: "area_inside", area_empty: "area_empty",
};
