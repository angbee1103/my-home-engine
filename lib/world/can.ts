/**
 * 세계 쪽 권한 함수(D6a 9장 · 10장) — 세계의 버튼을 그릴까 · 막을까 · 없는 것처럼 할까는 여기에만 물어요.
 *
 * - 세계를 볼 수 있나(seeWorld)는 DB의 app.w_visible_worlds와 같은 차례예요(시험이 두 답을 견줘요).
 * - 세계 안에서는 **세계 안의 자리**만 봐요. 홈의 역할은 문 앞(만들기 · 참여 · 구경 · 복제)에서만(D6a 2장 3번).
 * - 홈 주인의 예외는 없어요. 주인만 하는 일(모든 세계 줄 · 닫기 · 새 GM)은 world.owner 하나예요(D6a 15장 ①).
 */
import { memberish } from "@/lib/auth/can";
import type { Viewer } from "@/lib/auth/types";
import type { BoardView } from "@/lib/config/keys";
import type { BagWhy } from "./engine/types";
import { CHAR_LIMITS } from "./limits";
import { STATUS_NEXT, type CharBody, type CharState, type RoomMode, type Seat, type WorldJoin, type WorldMakers, type WorldSpec, type WorldStatus } from "./keys";

export type WorldReason =
  | "world_off" /** 세계형을 끈 홈 */
  | "full" /** 자리가 다 참 */
  | "char_full" /** 한 사람당 캐릭터 수가 다 참 */
  | "cogm_full" /** 공동 GM 자리 없음 */
  | "has_gm" /** GM이 있는 세계 */
  | "late" /** 방금 다른 사람이 먼저 했어요 */
  | "people_over" /** 지금 참여 인원보다 적게는 못 줄여요 */
  | "not_started" /** 준비 중인 세계 — 진행을 시작한 뒤에 초대해요(X1-20) */
  | "link_full" /** 초대 링크를 더 못 만들어요 */
  | "world_done" /** 완결한 세계 — 캐릭터를 승인하거나 고칠 수 없어요 */
  | "rules_locked" /** 캐릭터가 있어서 바꿀 수 없는 규칙(Y34) */
  | "per_char_over" /** 지금 한 사람이 가진 캐릭터 수보다 적게는 못 줄여요 */
  | "applied" /** 참여를 신청해 둔 사람 — 초대를 취소하거나 거절할 수 없어요 */
  | "room_done" /** 완료한 대화방 — 쓰기가 닫혀 있어요 */
  | "rooms_full" /** 진행 중인 방이 너무 많아요(ROOM_LIMITS.open) */
  | "not_in_room" /** 그 방에 없는 캐릭터예요 */
  | "char_dead" /** 사망한 캐릭터예요 */
  | "msg_gone" /** 그사이 지워진 글이에요 */
  | "edit_late" /** 고칠 수 있는 시간이 지났어요(MSG_EDIT_H) */
  | "bag_held" /** 지금 든 가방 칸보다 적게는 못 줄여요 */
  | "target_gone" /** 그사이 방에서 빠졌거나 사망한 대상이에요 */
  | "trade_gone" /** 이미 끝난 교환이에요 */
  | "trade_apart" /** 둘 중 하나가 그 방에 없어요 */
  | "trade_many" /** 걸어 둘 수 있는 교환이 다 찼어요(TRADE.wait) */
  | "trade_own" /** 내 캐릭터끼리는 교환 대신 주기예요 */
  | "entry_locked" /** 보이는 조건이 안 맞는 잠긴 진입(W4-① — 화면은 그 진입의 잠긴 문구를 써요) */
  | "count_end" /** 남은 횟수가 없어요 */
  | "room_busy" /** 이 방에 다른 진입이 진행 중이에요(방에 흐름 하나 — R9) */
  | "char_busy" /** 이 캐릭터가 다른 방의 진행에 묶여 있어요(P14 · R10) */
  | "run_gone" /** 기다리는 진행이 없어요(이미 끝났거나 GM이 끝냄) */
  | "not_yours" /** 내가 고르거나 굴릴 차례가 아니에요 */
  | "bad_pick" /** 고를 수 없는 것이에요(잠긴 선택지 · 방에 없는 캐릭터) */
  | "too_fast" /** 퍼즐 답을 너무 빨리 다시 냄(W4-③) */
  | "act_none" /** 행동 횟수가 모자라요(W5-③-가 · Y77 — 화면은 칩의 잠긴 문구로 종류를 보여요) */
  /* ── 장소 · 이동(W5-① · D11-W5-1 4장 — 화면 글은 시안 10-13 moveWhy) ── */
  | "place_q" /** 아직 알 수 없는 장소(해금 전) */
  | "same_place" /** 이미 그 장소예요 */
  | "no_link" /** 연결된 곳만 가요 */
  | "place_locked" /** 들어가는 조건이 안 맞음 — 화면은 그 장소의 막혔을 때 문구를 써요 */
  | "move_cost" /** 이동 비용이 모자란 캐릭터가 있음 */
  | "timer_lock" /** 제한시간이 도는 동안은 다른 장소로 못 가요 */
  | "char_stun" /** 행동 못 함(이동)에 걸린 캐릭터가 있음 */
  | "move_busy" /** 이 방의 캐릭터가 다른 방에서 진행 · 제한시간에 묶여 있음 */
  | "other_place" /** 다른 장소에 있는 남의 캐릭터 — 같은 장소로 와야 같은 방에 넣을 수 있어요(Y68) */
  | "no_place" /** 그 장소에는 새 방을 열 수 없어요(내 캐릭터가 거기 없음 · Y2) */
  | "room_running" /** 진행 중인 흐름 · 도는 제한시간이 있는 방은 못 지워요(D11-W5-1 11장) */
  | "area_exit" /** 지역 안에서 "나갈 수 있음"이 아닌 곳에서 바깥으로(P23 · W5-②) — 화면은 나갈 수 있는 곳 이름을 붙여요 */
  | "area_inside" /** 지역 밖에서 처음 장소가 아닌 안쪽 장소의 방으로(Y3 · W5-②) */
  | "area_empty" /** 보이는 지역인데 안에 들어갈 장소가 없음(확인 2026-12-31) */
  /* ── 상점 · 호감도 · 선물(W6-① · D11-W6-1) ── */
  | "mpc_gone" /** 이 방에서 열린 그 MPC의 창이 없음 · MPC가 이 장소에 없음 · 그 탭을 안 씀(Y87 — 없는 것과 같은 답의 막힘) */
  | "shop_off" /** 상점 시스템을 끈 세계 */
  | "no_money" /** 화폐가 모자라요 */
  | "sold_out" /** 방금 다 나갔어요(재고 — R13) */
  | "not_bought" /** 이 MPC가 안 사는 물건(사는 물건에 없음 · 팔 수 없음 · 중요 — Y88) */
  | "item_worn" /** 장착 중인 물건 — 먼저 벗어요 */
  | "bad_count" /** 개수가 틀림(0개 · 너무 많이 — Y89) */
  | "gift_no" /** 줄 수 없는 물건(중요 아이템 — Y88) */
  /* ── 퀘스트 · 게시판 · 교육(W6-② · D11-W6-2) ── */
  | "quest_off" /** 퀘스트 시스템을 끈 세계 */
  | "quest_gone" /** 지금 여기서 받을 수 없는 퀘스트(창이 없음 · 주는 곳이 아님 · 받는 조건이 안 맞음 — 모두 같은 답 · Y93 · Y94) */
  | "quest_have" /** 이미 받은 퀘스트 */
  | "quest_once" /** 한 번만 할 수 있는 퀘스트를 이미 끝냄 */
  | "quest_quit" /** 포기하면 다시 받을 수 없는 퀘스트 */
  | "quest_day" /** 하루마다 퀘스트를 오늘 이미 끝냄 */
  | "quest_none" /** 받지 않은 퀘스트 */
  | "quest_short" /** 완수 조건을 아직 다 못 채움(Y95) */
  | "quest_away" /** 주는 곳이 아님 — 거기서 완료해요 */
  | "invite_no" /** 초대할 수 없는 캐릭터(다른 방 · 이미 받음 · 이미 초대함 …) */
  | "invite_off" /** 초대할 수 없는 퀘스트(초대를 끔 · 초대받아 온 것) */
  | "invite_gone" /** 이미 답했거나 없어진 초대 */
  | "board_gone" /** 이 방에서 열린 그 게시판이 없음 */
  | "edu_off" /** 성장 시스템을 끈 세계 */
  | "edu_gone" /** 그 MPC가 안 여는 교육 */
  | "edu_stage" | "edu_cond" | "edu_max" | "edu_item" | "edu_day" /** 호감도 단계 · 기본 조건 · 더 못 올림 · 물건 모자람 · 하루 횟수(Y99) */
  /* ── 제작 · 키우기(W7-① · D11-W7-1) ── */
  | "craft_off" | "farm_off" /** 그 시스템을 끈 세계 */
  | "craft_gone" /** 만들 수 없는 레시피(없음 · 안 배움 · 숨김 — 모두 같은 답 · Y104) */
  | "craft_mats" /** 재료가 모자람(장착 중 · 교환 · 퀘스트가 잠근 것은 안 셈 — Y111) */
  | "craft_fac" | "farm_fac" /** 시설이 있는 베이스캠프에서만(W7-②) */
  | "craft_full" /** 만드는 중인 것이 너무 많음 */
  | "job_gone" | "job_wait" /** 받을 완성품이 없음 · 아직 덜 됨(Y107) */
  | "farm_gone" | "farm_slot" | "farm_full" | "farm_seed" /** 키울 수 없는 것 · 없는 칸 · 찬 칸 · 씨앗 없음(Y108) */
  | "farm_empty" | "farm_wait" | "farm_grown" | "farm_young" /** 빈 칸 · 돌볼 때가 아님 · 다 자라 돌볼 것이 없음 · 덜 자람(Y109) */
  /* ── 거점 · 공동 창고(W7-② · D11-W7-2) ── */
  | "farm_away" /** 다른 베이스캠프에 심은 칸(Y117) */
  | "base_off" | "store_off" /** 그 시스템을 끈 세계 */
  | "base_gone" /** 지을 수 없는 시설(없음 · 숨김 · 여기 못 지음 — 모두 같은 답 · Y114) */
  | "base_place" /** 베이스캠프가 아님 */
  | "base_max" | "base_cond" | "base_pay" | "base_cost" /** 최대 레벨 · 짓는 조건 · 못 내는 곳 · 비용 모자람(Y115) */
  | "ask_wait" | "ask_many" | "ask_gone" /** 이미 부탁이 걸려 있음 · 기다리는 부탁이 너무 많음 · 이미 끝난 부탁(Y121) */
  | "store_gone" | "store_full" | "store_camp" | "store_drop_gm" /** 창고에 그만큼 없음 · 창고에 자리 없음 · 베이스캠프에서만 쓰는 창고(Y119 · Y120) · 꺼내기에 승인을 받는 창고는 버리기도 GM만(Y197) */
  /* ── 편지 · 통신(W7-③ · D11-W7-3) ── */
  | "letter_off" | "comm_off" /** 그 시스템을 끈 세계 */
  | "letter_to" | "letter_when" | "letter_att" | "letter_many" /** 받을 수 없는 사람 · 고를 수 없는 때 · 물건을 못 넣는 세계 · 하루 끝(Y123 · Y124 · Y126) */
  | "letter_gone" /** 없는 편지 · 이미 받은 물건(Y125) */
  | "comm_item" | "comm_here" | "comm_day" | "comm_bat" /** 수단이 없음 · 여기서는 안 닿음 · 오늘 다 씀 · 쓸 아이템 없음(Y129) */
  | "comm_empty" | "comm_far" | "comm_noitem" /** 받는 방에 아무도 없음 · 안 닿는 곳 · 수단이 없는 방 */
  /* ── 펫(W7-④ · D11-W7-4) ── */
  | "pet_off" /** 그 시스템을 끈 세계 */
  | "pet_none" | "pet_feed" | "pet_full" | "pet_who" /** 함께하는 펫이 없음 · 줄 수 없는 먹이 · 배부르고 다 자람 · 이 방에 없는 사람(Y134 · Y135) */
  /* ── 유대 · 스킬 · 뽑기(W7-⑤ · D11-W7-5) ── */
  | "bond_off" | "gacha_off" /** 그 시스템을 끈 세계 */
  | "skill_none" /** 효과를 아직 안 붙인 스킬 · 없는 스킬 · 남의 스킬(모두 같은 답 — Y139) */
  | "skill_full" /** 한 캐릭터의 스킬이 안전 끝(SKILL.per)에 닿음 */
  | "skill_later" /** 아직 안 되는 효과(전투 · 회복 …)가 든 스킬 */
  | "target_many" /** 고른 사람이 그 스킬이 정한 수보다 많음(그사이 GM이 바꿈 · Y145) */
  | "skill_always" | "skill_bat" | "skill_cnt" | "skill_cost" /** 늘 붙어 있는 스킬 · 전투용 · 횟수 끝 · 비용 모자람(Y139 · R41) */
  | "skill_out" | "skill_no" | "pet_fight" /** 전투 밖에서만 쓰는 스킬 · 전투에서 지금 못 쓰는 스킬(남의 스킬까지 같은 답) · 싸우는 펫이 없음(W8-①-나) */
  | "skill_need" /** 스킬 효과를 붙여야 승인할 수 있어요(D11-W7-4 2장 ②) */
  | "pins_full" /** 더 고정할 수 없음 */
  | "draw_gone" /** 뽑을 수 없는 카드(없음 · 받는 사람이 아님 · 이미 닫힘 — 모두 같은 답 · Y143) */
  | "draw_away" | "draw_cost" /** 방이 그 장소를 떠남 · 비용 모자람 */
  /* ── 회복 · 전투(W8-① · D11-W8-1) ── */
  | "dex_off" | "hand_gone" | "hand_open" | "hand_self" /** 도감을 끈 세계 · 없는 핸드아웃 · 이미 공개됨 · 본인 공개가 꺼짐(W10-①-가) */
  | "heal_none" /** 회복 횟수를 다 씀(W10-①-가 · 확정 2027-01-02) */
  | "heal_off" /** 회복을 끈 세계 · 회복할 수 없는 상태 */
  | "heal_pair" /** 페어에게만 되는 회복(W8-③-가 · Y178) */
  /* ── 페어(W8-③-가 · D11-W8-3) ── */
  | "pair_off" /** 페어를 끈 세계 */
  | "pair_full" | "pair_full_to" /** 내 페어 칸 · 상대의 페어 칸이 다 참(Y176) */
  | "pair_gone" /** 그사이 사라진 신청 · 맺지 않은 페어(없는 것과 같은 답) */
  | "pair_busy" /** 둘 가운데 하나가 전투 중 */
  | "in_battle" /** 전투 중 — 물건 쓰기 · 장착 · 회복 · 스킬은 행동 줄에서만(Y155) */
  | "battle_paused" /** GM이 전투를 멈춤 */
  | "battle_on" /** 도는 전투 — 멈춰야 고칠 수 있어요(Y14 · W9-⑤) */
  | "item_no" /** 전투에서 못 쓰는 물건 */
  | "revive_off" | "revive_busy" /** 부활을 끈 세계 · 그 방이 전투 중(Y160 — W8-①-나) */
  | "spar_off" | "spar_real" | "spar_dare" | "spar_mut" | "spar_day" | "spar_who" | "spar_gone" /** 대련(Y181 · Y185 — W8-③-나): 끈 세계 · 실제 상태를 막음 · 걸기를 막음 · 변이한 캐릭터 · 하루 횟수를 다 씀 · 대련할 수 없는 상대 · 신청한 사람이 지금 못 함 */
  | "battle_off" | "mut_none" /** 전투(체력)를 끈 세계 · 이 방에 있는 변이한 캐릭터가 아님(Y171 — W8-②-나) */
  | BagWhy; /** 가방 · 장비 · 효과의 까닭(엔진이 정해요 — lib/world/engine/types.ts) */
export type WorldAnswer = { result: "ok" } | { result: "hidden" } | { result: "blocked"; reason: WorldReason };
const OK: WorldAnswer = { result: "ok" };
const HIDDEN: WorldAnswer = { result: "hidden" };
const stop = (reason: WorldReason): WorldAnswer => ({ result: "blocked", reason });
const when = (ok: boolean): WorldAnswer => (ok ? OK : HIDDEN);

/** 세계 하나 — 권한 함수가 보는 칸만 */
export type WorldTarget = {
  status: WorldStatus;
  seat: Seat;
  spec: WorldSpec;
  join: WorldJoin;
  board_view: BoardView;
  max?: number;
  /** 참여 인원 */
  n?: number;
  per_char?: number;
  /** 내 캐릭터 수(기다림 · 거절된 것도) */
  mine?: number;
  /** 이미 참여 중인가(승인된 내 캐릭터가 있음 — GM · 공동 GM의 자리와 따로). 안 적으면 자리로 봐요 */
  joined?: boolean;
  allow_copy?: boolean;
};

const boardOk = (v: Viewer, view: BoardView) => view === "all" || (view === "member" ? memberish(v) : v.role === "co" || v.role === "owner");
export const gmSide = (s: Seat) => s === "gm" || s === "cogm";

/** 세계를 보는 일곱 차례(D6a 9-1 — 1번 "세계형을 쓰나 · 지워지지 않았나"는 문이 먼저 봐요) */
export function seeWorld(v: Viewer, w: WorldTarget): boolean {
  if (gmSide(w.seat) && memberish(v)) return true;
  if (w.status === "prep") return false;
  if ((w.seat === "in" || w.seat === "invited") && (memberish(v) || v.role === "world_only")) return true;
  if (!boardOk(v, w.board_view)) return false;
  return memberish(v) || w.spec === "guest";
}

/** 구경(세계 안을 읽기만 — D6a 9-2의 구경꾼 줄) */
export function watchWorld(v: Viewer, w: WorldTarget): boolean {
  if (w.status === "prep" || !boardOk(v, w.board_view)) return false;
  return w.spec === "guest" || (w.spec === "member" && memberish(v));
}

/** 세계 안을 읽는 자격(D6a 9-2 위 표) — DB의 app.w_inside_worlds와 같은 차례예요(시험이 두 답을 견줘요) */
export function insideWorld(v: Viewer, w: WorldTarget): boolean {
  if (gmSide(w.seat) && memberish(v)) return true;
  if (w.status === "prep") return false;
  if ((w.joined ?? w.seat === "in") && (memberish(v) || v.role === "world_only")) return true;
  return watchWorld(v, w);
}
/** 방 하나 — in = 그 방에 든 내 캐릭터가 있나(사망했어도) */
export type RoomTarget = WorldTarget & { mode: RoomMode; in: boolean };
/** 방을 읽는 차례(D6a 9-2) — DB의 app.w_readable_rooms와 같은 차례예요 */
export const readRoom = (v: Viewer, r: RoomTarget): boolean => insideWorld(v, r) && ((gmSide(r.seat) && memberish(v)) || r.mode === "all" || r.in);

type WorldTargets = {
  "world.see": WorldTarget;
  "world.watch": WorldTarget;
  /** 설정 저장 · 시험 플레이 … GM 쪽의 일 */
  "world.config": WorldTarget;
  /** 초대 보내기 · 취소 · 초대 링크(D6a 10-3 · X1-20) */
  "world.invite": WorldTarget;
  "world.status": WorldTarget & { to?: WorldStatus };
  "world.delete": WorldTarget;
  "gm.transfer": WorldTarget;
  "cogm.manage": WorldTarget;
  "world.join": WorldTarget;
  "world.copy": WorldTarget & { makers: WorldMakers };
  "world.create": { makers: WorldMakers };
  "world.owner": null;
  /** 세계에서 나가기(D6a 10-3 — GM · 공동 GM은 없음) */
  "world.leave": WorldTarget;
  /** 승인 · 거절(D6a 10-2) */
  "char.decide": WorldTarget;
  /** 내 캐릭터의 사진 · 프로필 고치기 · 신청 취소 · 고쳐서 다시 신청(D6a 5-1) — 본인만 */
  "char.edit": CharTarget;
  "char.cancel": CharTarget;
  "char.redo": CharTarget;
  /** 세계에 들어가기(들어가기 · 구경하기 · 읽기 — 준비 중에는 GM도 아직 방이 없어요: D6a 10-5) */
  "world.enter": WorldTarget;
  /** 대화방 만들기 — alive = 살아 있는 승인된 내 캐릭터 수(D6a 10-2) */
  "room.create": WorldTarget & { alive: number };
  /** 방 이름 · 참여자 넣고 빼기 · 완료 · 다시 열기 — made = 내가 만든 방인가(GM이 만든 방은 GM 쪽만) */
  "room.manage": WorldTarget & { made: boolean; by_gm: boolean };
  /** 그 방에 글 쓰기 — as "char" = 내 캐릭터로 / "gm" = 시스템 계정 · 직접 쓴 이름으로(GM 쪽만) */
  "msg.send": WorldTarget & { done: boolean } & ({ as: "gm" } | { as: "char"; own: boolean; in_room: boolean; body: CharBody });
  /** 내 글 고치기(D6a 6-3) — 대화 줄만 · 그 줄을 말한 캐릭터의 주인만. 못 보는 줄인가는 부르는 쪽이 먼저 봐요 */
  "msg.edit": MsgTarget;
  /** 지우기 — 내 대화 줄(시간 제한 없음) · GM 쪽은 남의 줄도(시스템 줄 빼고) */
  "msg.delete": MsgTarget;
  /** 비밀 주사위 공개 — 굴린 사람만 */
  "dice.open": MsgTarget;
  /** 가방 속 · 화폐 · 효과의 수치 보기(D6b 11장 — 주인 · GM 쪽만). 홈 주인의 예외는 없어요 */
  "bag.see": WorldTarget & { own: boolean };
  /** 아이템 쓰기 · 장착과 해제 · 버리기(D6b 10장) — 그 방에 든 살아 있는 내 캐릭터로. GM도 자기 캐릭터로만 */
  "item.use": ItemTarget;
  "item.equip": ItemTarget;
  "item.drop": ItemTarget;
  /** 주기 · 교환 신청(W3-② · D6b 10장) — 그 방에 든 살아 있는 내 캐릭터로. GM도 자기 캐릭터로만 */
  "item.give": ItemTarget;
  "trade.offer": ItemTarget;
  /** 상점 사고팔기 · MPC에게 선물(W6-① · D6b 10장 — 그 방에 든 살아 있는 내 캐릭터로 · GM도 자기 캐릭터로만 · 카드 · MPC가 있는지는 문이 봐요) */
  "shop.trade": ItemTarget;
  "mpc.gift": ItemTarget;
  /** 퀘스트(받기 · 완료 · 포기 · 초대 · 답하기) · 교육(W6-② — 그 방에 든 살아 있는 내 캐릭터로 · GM도 자기 캐릭터로만 · 창과 주는 곳은 문이 봐요) */
  "quest.act": ItemTarget;
  "edu.take": ItemTarget;
  /** 제작(만들기 · 받기) · 키우기(심기 · 돌보기 · 거두기 · 비우기) — W7-① · 그 방에 든 살아 있는 내 캐릭터로 · GM도 자기 캐릭터로만 */
  "craft.act": ItemTarget;
  "pet.act": ItemTarget;
  /** 스킬 쓰기 · 비용이 있는 뽑기(W7-⑤) — 위와 같은 자격 */
  "bond.act": ItemTarget;
  "gacha.act": ItemTarget;
  /** 전투 밖 회복(+ 메뉴 — W8-①) */
  "heal.act": ItemTarget;
  /** 부활 버튼(W8-①-나) — how = GM 쪽이 / 본인이 · mode = 세계 설정 "부활 버튼" */
  "char.revive": ItemTarget & { how: "gm" | "self"; mode: "off" | "gm" | "self" };
  /** 스킬 효과 붙이기 · 고치기(GM 쪽 — 기다리는 캐릭터와 승인된 캐릭터 · D6a 5-1) */
  "skill.set": WorldTarget & { state: CharState };
  /** 페어 신청 · 대답 · 취소 · 풀기(W8-③-가) — 그 캐릭터의 주인만 · 어느 방에 있든 */
  "pair.act": ClaimTarget;
  "farm.act": ItemTarget;
  /** 거점(짓기 · 올리기) · 공동 창고(넣기 · 꺼내기) — W7-② · 위와 같은 자격(창은 "bag.see"로 봐요 — 구경꾼 0 · Y113) */
  "base.act": ItemTarget;
  "store.act": ItemTarget;
  /** 편지 쓰기 · 무전 보내기 — W7-③ · 위와 같은 자격(다른 방에 묶여 있어도 글 · 무전은 돼요 — P14) */
  "letter.act": ItemTarget;
  "comm.act": ItemTarget;
  /** 편지 읽음 표시 · 같이 온 것 받기 — 받는 캐릭터의 주인만 · 어느 방에 있든. 읽기는 사망했어도 · 완결한 세계에서도(기획서 "죽은 내 캐릭터가 받은 편지는 계속 봐요") */
  "letter.read": ClaimTarget;
  "letter.take": ClaimTarget;
  /** 승인 부탁에 답하기 — 승인 · 거절 = GM 쪽 / 취소 = 부탁한 캐릭터의 주인 */
  "ask.answer": WorldTarget & { act: "ok" | "no" | "cancel"; own: boolean; done: boolean };
  /** 교환 수락 · 거절(받는 쪽) / 취소(보낸 쪽) — side = 이 사람이 그 교환의 어느 쪽 캐릭터의 주인인가(GM 쪽은 봐도 못 눌러요) */
  "trade.answer": ItemTarget & { side: "from" | "to" | null; act: "ok" | "no" | "cancel" };
  /** 〈받을 것〉 받기 · 버리기 — 그 캐릭터의 주인만 · 어느 방에 있든(다른 방 잠금에 안 걸림 — D6b 10장) */
  "claim.take": ClaimTarget;
  "claim.drop": ClaimTarget;
  /** 진입 누르기(W4-① · D6b 8-1) — 그 방에 든 살아 있는 내 캐릭터로, 또는 GM 쪽이 시스템으로(조건 · 횟수 · 턴 없음) */
  "entry.press": WorldTarget & { done: boolean } & ({ as: "gm" } | { as: "char"; own: boolean; in_room: boolean; body: CharBody });
  /** 도는 진행에 답하기(선택지 고르기 · 판정 굴리기 · 협동 모이기) — 고를 차례인지는 엔진이 봐요 */
  "run.answer": WorldTarget & { done: boolean } & ({ as: "gm" } | { as: "char"; own: boolean; in_room: boolean; body: CharBody });
  /** 진행 중인 흐름을 결과 없이 끝내기 · 진입 버튼 줄의 GM 겉 — GM 쪽만 */
  "run.force_end": WorldTarget;
  /** GM 쪽의 [모든 캐릭터 행동 횟수 채우기](W5-③-가 · D11-W5-3 2장 ④ — 손댄 기록) */
  "act.fill": WorldTarget;
  /** GM 쪽의 〈추적자 잠깐 멈추기〉와 그 창(W8-②-가 · D11 10장 · Y168 — 손댄 기록) */
  "hunt.stop": WorldTarget;
  /** GM 도구로 캐릭터 · 세계를 고치기(W9-⑤ · Y208 · Y209 — 손댄 기록). 준비 중 = 막힘 + 까닭 */
  "gm.tool": WorldTarget;
  /** 지도 이동(W5-① · 시안 10-13 "이동은 그 방을 만든 사람과 GM만") — made = 내가 만든 방 · by_gm = GM이 만든 방(GM 쪽만) */
  "room.move": WorldTarget & { made: boolean; by_gm: boolean; done: boolean };
};
export type ClaimTarget = WorldTarget & { own: boolean; body: CharBody };
/** 줄 하나 — own = 내가 말한(굴린) 줄인가 · in_room · body = 그 캐릭터가 지금 방에 있나 · 몸 상태(캐릭터 없이 쓴 줄이면 true · ok) · late = MSG_EDIT_H가 지났나 · gone = 이미 지워졌나 */
export type MsgTarget = WorldTarget & { done: boolean; kind: string; own: boolean; in_room: boolean; body: CharBody; late: boolean; gone: boolean };
export type ItemTarget = WorldTarget & { done: boolean; own: boolean; in_room: boolean; body: CharBody };
export type CharTarget = WorldTarget & { own: boolean; state: CharState };
export type WorldAction = keyof WorldTargets;

const mayCreate = (v: Viewer, makers: WorldMakers) => memberish(v) && (v.role === "owner" || (makers !== "owner" && (v.role === "co" || makers === "member")));

function join(v: Viewer, w: WorldTarget): WorldAnswer {
  if (!memberish(v) && v.role !== "world_only") return HIDDEN;
  if (w.status === "prep" || w.status === "done") return HIDDEN;
  // 세계 전용 멤버는 "누구나 참여"인 세계에서도 초대가 있어야 해요(D6a 10-1)
  const invited = w.seat !== null;
  if (!invited && (w.join === "invite" || v.role === "world_only" || !seeWorld(v, w))) return HIDDEN;
  // 0 = 제한 없음 — 그래도 안전 끝은 있어요(D11-W1-3 3장)
  if ((w.mine ?? 0) >= (w.per_char || CHAR_LIMITS.safe)) return stop("char_full");
  return room(w);
}
/** 자리가 남았나 — 이미 참여 중인 사람은 자리를 더 안 써요 */
const room = (w: WorldTarget): WorldAnswer => (!(w.joined ?? w.seat === "in") && w.max !== undefined && (w.n ?? 0) >= w.max ? stop("full") : OK);
/** 참여 중인 사람(승인된 내 캐릭터가 있음) */
const player = (v: Viewer, w: WorldTarget) => (w.joined ?? w.seat === "in") && (memberish(v) || v.role === "world_only");
const playing = (w: WorldTarget) => w.status === "live" || w.status === "rest";

export function worldCan<A extends WorldAction>(v: Viewer, action: A, target: WorldTargets[A]): WorldAnswer {
  const w = target as WorldTarget;
  switch (action as WorldAction) {
    case "world.see":
      return when(seeWorld(v, w));
    case "world.watch":
      return when(watchWorld(v, w));
    case "world.config":
      return when(memberish(v) && gmSide(w.seat));
    case "world.invite":
      // 완결한 세계에는 새로 참여할 수 없어서 초대도 없어요(D6a 10-5 · 시안 10-5) · 준비 중에는 보이되 막혀요(X1-20)
      if (!memberish(v) || !gmSide(w.seat) || w.status === "done") return HIDDEN;
      return w.status === "prep" ? stop("not_started") : OK;
    case "world.status": {
      const to = (target as WorldTargets["world.status"]).to;
      return when(memberish(v) && gmSide(w.seat) && (to === undefined || STATUS_NEXT[w.status].includes(to)));
    }
    case "world.delete":
    case "gm.transfer":
    case "cogm.manage":
      return when(memberish(v) && w.seat === "gm");
    case "world.join":
      return join(v, w);
    case "world.copy": {
      const t = target as WorldTargets["world.copy"];
      if (!mayCreate(v, t.makers)) return HIDDEN;
      return when(gmSide(w.seat) || (w.seat === "in" && t.allow_copy === true));
    }
    case "world.create":
      return when(mayCreate(v, (target as WorldTargets["world.create"]).makers));
    case "world.owner":
      return when(v.role === "owner");
    case "world.leave":
      return when(w.seat === "in" && playing(w) && (memberish(v) || v.role === "world_only"));
    case "char.decide":
      if (!memberish(v) || !gmSide(w.seat)) return HIDDEN;
      return playing(w) ? OK : stop("world_done");
    case "skill.set":
      if (!memberish(v) || !gmSide(w.seat) || (target as WorldTargets["skill.set"]).state === "rejected") return HIDDEN;
      return playing(w) ? OK : stop("world_done");
    case "char.revive": {
      const m = target as WorldTargets["char.revive"];
      const gm = gmSide(w.seat) && memberish(v);
      if (w.status === "prep" || !(m.how === "gm" ? gm : m.own && (gm || player(v, w)))) return HIDDEN;
      if (!playing(w)) return stop("world_done");
      if (m.done) return stop("room_done");
      if (m.mode === "off" || (m.how === "self" && m.mode !== "self")) return stop("revive_off");
      return !m.in_room ? stop("not_in_room") : m.body !== "dead" ? stop("late") : OK;
    }
    case "char.edit":
    case "char.cancel":
    case "char.redo": {
      const c = target as CharTarget;
      if (!c.own || (!memberish(v) && v.role !== "world_only")) return HIDDEN;
      if (action === "char.cancel") return when(c.state !== "ok");
      if (c.state !== (action === "char.edit" ? "ok" : "rejected")) return HIDDEN;
      if (!playing(w)) return stop("world_done");
      return action === "char.redo" ? room(w) : OK;
    }
    case "world.enter":
      return when(w.status !== "prep" && insideWorld(v, w));
    case "room.create":
      return when(playing(w) && ((gmSide(w.seat) && memberish(v)) || (player(v, w) && (target as WorldTargets["room.create"]).alive > 0)));
    case "room.manage": {
      const r = target as WorldTargets["room.manage"];
      if (w.status === "prep" || !((gmSide(w.seat) && memberish(v)) || (player(v, w) && r.made && !r.by_gm))) return HIDDEN;
      return playing(w) ? OK : stop("world_done");
    }
    case "entry.press":
    case "run.answer":
    case "msg.send": {
      const m = target as WorldTargets["msg.send"];
      const gm = gmSide(w.seat) && memberish(v);
      if (w.status === "prep" || (m.as === "gm" ? !gm : !m.own || !(gm || player(v, w)))) return HIDDEN;
      if (!playing(w)) return stop("world_done");
      if (m.done) return stop("room_done");
      if (m.as === "gm") return OK;
      // 그 방에 든 캐릭터만 그 방에 써요("모두" 방이어도 · GM의 캐릭터도 — D6a 14장 3번)
      return !m.in_room ? stop("not_in_room") : m.body === "dead" ? stop("char_dead") : OK;
    }
    case "msg.edit":
    case "msg.delete":
    case "dice.open": {
      const m = target as MsgTarget;
      const gm = gmSide(w.seat) && memberish(v);
      const kind = action === "dice.open" ? "dice" : "chat";
      const mine = m.own && m.kind === kind && (gm || player(v, w));
      // 교환 카드는 GM도 못 지워요(걸려 있는 교환이 카드 없이 남지 않게 — W3-②)
      const byGm = action === "msg.delete" && gm && m.kind !== "sys" && m.kind !== "trade";
      if (w.status === "prep" || !(mine || byGm)) return HIDDEN;
      if (!playing(w)) return stop("world_done");
      if (m.done) return stop("room_done");
      if (m.gone) return stop("msg_gone");
      if (byGm) return OK;
      if (!m.in_room) return stop("not_in_room");
      if (m.body === "dead") return stop("char_dead");
      return action === "msg.edit" && m.late && !gm ? stop("edit_late") : OK;
    }
    case "run.force_end":
    case "act.fill":
    case "hunt.stop":
      return w.status === "prep" || !(gmSide(w.seat) && memberish(v)) ? HIDDEN : playing(w) ? OK : stop("world_done");
    case "gm.tool":
      return !(gmSide(w.seat) && memberish(v)) ? HIDDEN : w.status === "prep" ? stop("not_started") : playing(w) ? OK : stop("world_done");
    case "room.move": {
      const r = target as WorldTargets["room.move"];
      if (w.status === "prep" || !((gmSide(w.seat) && memberish(v)) || (player(v, w) && r.made && !r.by_gm))) return HIDDEN;
      if (!playing(w)) return stop("world_done");
      return r.done ? stop("room_done") : OK;
    }
    case "bag.see":
      return when(w.status !== "prep" && ((gmSide(w.seat) && memberish(v)) || ((target as WorldTargets["bag.see"]).own && player(v, w))));
    case "trade.answer": {
      const m = target as WorldTargets["trade.answer"];
      if (w.status === "prep" || !m.own || !((gmSide(w.seat) && memberish(v)) || player(v, w))) return HIDDEN;
      if (m.side !== (m.act === "cancel" ? "from" : "to")) return HIDDEN;
      if (!playing(w)) return stop("world_done");
      if (m.done) return stop("room_done");
      // 취소는 보낸 캐릭터가 그 방에서 빠졌거나 사망했어도 돼요(잠긴 물건을 풀 길) · 수락 · 거절은 받는 캐릭터가 그 방에 살아 있어야
      if (m.act === "cancel") return OK;
      return !m.in_room ? stop("not_in_room") : m.body === "dead" ? stop("char_dead") : OK;
    }
    case "ask.answer": {
      const m = target as WorldTargets["ask.answer"];
      const gm = gmSide(w.seat) && memberish(v);
      if (w.status === "prep" || !(m.act === "cancel" ? m.own && (gm || player(v, w)) : gm)) return HIDDEN;
      return !playing(w) ? stop("world_done") : m.done ? stop("room_done") : OK;
    }
    case "letter.read": {
      const m = target as ClaimTarget;
      return w.status === "prep" || !m.own || !((gmSide(w.seat) && memberish(v)) || player(v, w)) ? HIDDEN : OK;
    }
    case "pair.act":
    case "letter.take":
    case "claim.take":
    case "claim.drop": {
      const m = target as ClaimTarget;
      if (w.status === "prep" || !m.own || !((gmSide(w.seat) && memberish(v)) || player(v, w))) return HIDDEN;
      if (!playing(w)) return stop("world_done");
      return m.body === "dead" ? stop("char_dead") : OK;
    }
    case "item.use":
    case "item.equip":
    case "item.drop":
    case "item.give":
    case "trade.offer":
    case "shop.trade":
    case "mpc.gift":
    case "quest.act":
    case "edu.take":
    case "craft.act":
    case "farm.act":
    case "base.act":
    case "store.act":
    case "letter.act":
    case "comm.act":
    case "pet.act":
    case "bond.act":
    case "gacha.act":
    case "heal.act": {
      const m = target as ItemTarget;
      if (w.status === "prep" || !m.own || !((gmSide(w.seat) && memberish(v)) || player(v, w))) return HIDDEN;
      if (!playing(w)) return stop("world_done");
      if (m.done) return stop("room_done");
      return !m.in_room ? stop("not_in_room") : m.body === "dead" ? stop("char_dead") : OK;
    }
    default:
      return HIDDEN;
  }
}
