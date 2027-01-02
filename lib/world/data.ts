"use client";

/**
 * 세계형 화면이 부르는 문(브라우저 쪽) — 코어의 자료의 문(lib/data/index.ts)과 같은 길(POST /api/door/…)이고, 세계 문만 따로 모아 둬요(떼어 낼 수 있게).
 * 쓰는 문은 부를 때마다 **요청 번호표**를 새로 만들어 맨 뒤에 붙여요 — 끊겨서 같은 요청이 두 번 닿아도 서버가 한 번만 해요(lib/world/server/once.ts).
 */
import type { TryBase, TryChar } from "./try/form";
import type { PasteAsk, PasteLook } from "./lists/pasteRun";
import type { PA } from "./textPaste";
import type { SparAskIn } from "./spars";
import type { PairAct } from "./pairs";
import type { ListBase } from "./lists/spec";
import type { BlockBase, BlockSave, BlockSaved, EntryOpen, FlagUses } from "./blockEdit/form";
import type { LogFlt, RecentRow, ToolBase, ToolChar, ToolCheck, ToolFix, ToolLine, ToolLogs, ToolSave, ToolSaved, ToolWorld } from "./tool/form";
import type { PlaceBase, PlaceSave, PlaceSaved, PlaceUses } from "./placeEdit/form";
import type { ListAsk, ListOpen, ListRows, ListSave, ListSaved, ListUses } from "./lists/types";
import { remote } from "@/lib/data/server/remote";
import type { Result } from "@/lib/data/types";
import type { ImageRef } from "@/lib/media/refs";
import type { QuestBoardView, QuestDone, QuestsView, BagDone, CharBag, MpcDone, MpcView, CharDesk, CharDraft, CharMade, CharSaved, CharView, InvitePerson, ItemPick, LabOp, LinkLook, LinkUsed, LivePass, LiveProbe, MsgPage, MsgSent, MyWorld, NewRoom, PlacesView, PlayPrefs, PlayView, PrefPatch, SendMore, SpeakAs, WorldLink, OwnerWorld, PickMember, WorldDetail, WorldHome, WorldList, WorldPatch, WorldSaved } from "./types";
import type { DiceAsk } from "./dice";
import type { Act } from "./engine/run";
import type { AskDone, BaseView, CraftView, FarmView, MakeDone, PairDone, StoreView } from "./types";
import type { CombatSet } from "./battleSet";
import type { BondView, DrawLook, SkillRaw } from "./types";
import type { DexView, HandWho } from "./types";
import type { GrowthView, PetView, LetterSent, LettersView, RadioView, WakeLook } from "./types";
import type { ActFillPick, ActFillView, TrackView, EntryView, RoomTrashItem, RunDone } from "./types";
import type { BarKey, CharState, WorldStatus } from "./keys";
import type { Shot } from "./fit";

/** 새 번호표(한 번의 누름 = 번호표 하나) */
export function ticket(): string {
  const b = crypto.getRandomValues(new Uint8Array(18));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_");
}
/** 번호표를 들고 보내기 — 네트워크에서 끊기면 같은 번호표로 한 번 더 보내 봐요(됐는데 답만 못 받은 경우도 안전) */
const sendWith =
  <A extends unknown[], T>(name: string) =>
  async (key: string, ...args: A): Promise<Result<T>> => {
    const send = remote<(...a: unknown[]) => Promise<Result<T>>>(name);
    try {
      return await send(...args, key);
    } catch (e) {
      if (e instanceof TypeError) return send(...args, key); // 답을 못 받음(연결이 끊김) — 서버 오류(5xx)는 다시 안 보내요
      throw e;
    }
  };
/** 쓰는 문 — 부를 때마다 새 번호표 */
const write =
  <A extends unknown[], T>(name: string) =>
  (...args: A): Promise<Result<T>> =>
    sendWith<A, T>(name)(ticket(), ...args);

export const w_home_get = remote<() => Promise<Result<WorldHome>>>("w_home_get");
export const w_home_set = remote<(patch: Partial<WorldHome>) => Promise<Result<WorldHome>>>("w_home_set");
export const w_list = remote<(board: string) => Promise<Result<WorldList>>>("w_list");
export const w_get = remote<(id: string) => Promise<Result<WorldDetail>>>("w_get");
export const w_member_pick = remote<(id: string) => Promise<Result<PickMember[]>>>("w_member_pick");
export const w_invite_people = remote<(id: string) => Promise<Result<InvitePerson[]>>>("w_invite_people");
export const w_link_list = remote<(id: string) => Promise<Result<WorldLink[]>>>("w_link_list");
export const w_link_look = remote<(token: string) => Promise<Result<LinkLook>>>("w_link_look");
export const w_mine = remote<() => Promise<Result<MyWorld[]>>>("w_mine");
export const w_owner_list = remote<() => Promise<Result<OwnerWorld[]>>>("w_owner_list");

export const w_create = write<[{ board: string; name: string; one?: string; how?: "blank" | "base" }], { id: string }>("w_create");
export const w_save = write<[string, WorldPatch], WorldSaved>("w_save");
/* ── 목록 관리(W9-②) ── */
export const w_list_base = remote<(world: string) => Promise<Result<ListBase>>>("w_list_base");
export const w_list_rows = remote<(world: string, ask: ListAsk) => Promise<Result<ListRows>>>("w_list_rows");
export const w_list_open = remote<(world: string, item: string) => Promise<Result<ListOpen | null>>>("w_list_open");
export const w_list_uses = remote<(world: string, item: string) => Promise<Result<ListUses>>>("w_list_uses");
export const w_place_base = remote<(world: string) => Promise<Result<PlaceBase>>>("w_place_base");
export const w_place_uses = remote<(world: string, place: string) => Promise<Result<PlaceUses>>>("w_place_uses");
export const w_place_save = write<[string, PlaceSave], PlaceSaved>("w_place_save");
/* ── 블록 편집기(W9-④) ── */
export const w_block_base = remote<(world: string) => Promise<Result<BlockBase>>>("w_block_base");
export const w_block_open = remote<(world: string, entry: string) => Promise<Result<EntryOpen | null>>>("w_block_open");
export const w_flag_uses = remote<(world: string, flag: string) => Promise<Result<FlagUses>>>("w_flag_uses");
export const w_block_save = write<[string, BlockSave], BlockSaved>("w_block_save");
/* ── GM 도구(W9-⑤) ── */
/** 시험 플레이의 자료(W9-⑤-나 — GM 쪽만 · 읽기만) */
export const w_try_base = remote<(world: string, entries?: boolean) => Promise<Result<TryBase>>>("w_try_base");
export const w_try_more = remote<(world: string, from: number) => Promise<Result<Pick<TryBase, "list" | "next">>>>("w_try_more");
export const w_try_char = remote<(world: string, char: string) => Promise<Result<TryChar>>>("w_try_char");
export const w_tool_base = remote<(world: string) => Promise<Result<ToolBase>>>("w_tool_base");
export const w_tool_char = remote<(world: string, char: string) => Promise<Result<ToolChar>>>("w_tool_char");
export const w_tool_lines = remote<(world: string) => Promise<Result<ToolLine[]>>>("w_tool_lines");
export const w_tool_world = remote<(world: string) => Promise<Result<ToolWorld>>>("w_tool_world");
export const w_tool_log = remote<(world: string, ask: { flt: LogFlt; q: string; page: number; per: number }) => Promise<Result<ToolLogs>>>("w_tool_log");
export const w_tool_recent = remote<(world: string) => Promise<Result<RecentRow[]>>>("w_tool_recent");
export const w_tool_check = remote<(world: string) => Promise<Result<ToolCheck>>>("w_tool_check");
/** 바꿀 것을 한 번에 — 전부 되거나 전부 안 돼요 */
export const w_tool_save = write<[string, ToolSave], ToolSaved>("w_tool_save");
/** 바로 되는 것 — 멈춘 전투 · 도는 제한시간(방 번호) */
export const w_tool_fix = write<[string, ToolFix], RunDone>("w_tool_fix");
export const w_list_save = write<[string, ListSave], ListSaved>("w_list_save");
/** 표 붙여넣기(W9-②-다) — 확인 · 넣기 · 방금 넣은 것 되돌리기 */
export const w_paste_look = remote<(world: string, ask: PasteAsk) => Promise<Result<PasteLook>>>("w_paste_look");
export const w_paste_put = write<[string, PasteAsk], { saved: true; n: number; until: string } | { saved: false; look: PasteLook }>("w_paste_put");
export const w_paste_undo = write<[string], { n: number; kept: { n: string; why: keyof typeof PA.undo.why }[]; keptN: number } | null>("w_paste_undo");
export const w_status = write<[string, WorldStatus, WorldStatus], { status: WorldStatus }>("w_status");
export const w_delete = write<[string, string], { done: true }>("w_delete");
export const w_gm_offer = write<[string, string | null], { done: true }>("w_gm_offer");
export const w_gm_answer = write<[string, boolean], { done: true }>("w_gm_answer");
export const w_cogm_set = write<[string, string, boolean], { done: true }>("w_cogm_set");
export const w_invite_send = write<[string, string[]], { n: number }>("w_invite_send");
export const w_invite_cancel = write<[string, string], { done: true }>("w_invite_cancel");
export const w_invite_decline = write<[string], { done: true }>("w_invite_decline");
export const w_link_make = write<[string, { days: number | null; uses: number | null }], { done: true }>("w_link_make");
export const w_link_delete = write<[string, string], { done: true }>("w_link_delete");
export const w_link_use = write<[string], LinkUsed>("w_link_use");
export const w_owner_close = write<[string], { done: true }>("w_owner_close");
export const w_owner_set_gm = write<[string, string], { done: true }>("w_owner_set_gm");

/* ── 캐릭터(W1-③) ── redo = 거절된 캐릭터를 고쳐서 다시 신청할 때 그 번호(새로 만들면 null) */
export const w_char_desk = remote<(world: string, redo: string | null) => Promise<Result<CharDesk>>>("w_char_desk");
export const w_char_get = remote<(id: string) => Promise<Result<CharView>>>("w_char_get");
/** 저절로 임시 저장 · 지우기 — 늘 통째로 덮어써서 번호표가 없어요(두 번 닿아도 같은 결과) */
export const w_char_draft_save = remote<(world: string, redo: string | null, draft: CharDraft) => Promise<Result<CharSaved>>>("w_char_draft_save");
export const w_char_draft_drop = remote<(world: string, redo: string | null) => Promise<Result<{ done: true }>>>("w_char_draft_drop");
export const w_char_make = write<[string, string | null, Omit<CharDraft, "step">], CharMade>("w_char_make");
export const w_char_cancel = write<[string], { done: true }>("w_char_cancel");
export const w_char_edit = write<[string, { profile?: Record<string, string>; pic?: ImageRef | null }], { done: true }>("w_char_edit");
export const w_char_decide = write<[string, string, boolean, string | null], { state: CharState }>("w_char_decide");
export const w_leave = write<[string], { done: true }>("w_leave");

/* ── 대화방 · 글(W2-①) ── */
export const w_play = remote<(world: string) => Promise<Result<PlayView>>>("w_play");
/** 방의 글 — 아무것도 안 적으면 마지막 쪽 · before = 이 때보다 앞 · after = 이 때보다 뒤(놓친 글) */
export const w_msgs = remote<(room: string, at: { before: string } | { after: string; touch: string | null } | null) => Promise<Result<MsgPage>>>("w_msgs");
/** 글 보내기 — 번호표를 화면이 들고 있어요(못 보낸 글을 그대로 다시 보낼 때 같은 번호표라서, 실은 닿았던 글이 두 번 남지 않아요) */
export const w_msg_send = sendWith<[string, SpeakAs, string, SendMore], MsgSent>("w_msg_send");
/* 고치기 · 지우기 · 주사위(W2-③) — 주사위는 무엇을 굴릴지만 보내요(값은 서버가) */
export const w_msg_edit = write<[string, string], { done: true }>("w_msg_edit");
export const w_msg_delete = write<[string], { done: true }>("w_msg_delete");
export const w_dice = write<[string, SpeakAs, DiceAsk, boolean], MsgSent>("w_dice");
export const w_dice_open = write<[string], { done: true }>("w_dice_open");
/** 여기까지 읽었어요 · 이 방을 보고 있어요 — 두 번 닿아도 같은 결과라 번호표가 없어요 */
export const w_seen = remote<(room: string, at: string | null, here: boolean) => Promise<Result<{ n: number }>>>("w_seen", true); // 떠날 때도 보내요 — 끊기면 닫은 뒤 PRESENCE.keepSec 동안 "보고 있는 사람"으로 남아 알림이 안 가요
export const w_pref_set = remote<(world: string, patch: PrefPatch) => Promise<Result<PlayPrefs>>>("w_pref_set");
export const w_notice_ok = remote<(world: string) => Promise<Result<{ done: true }>>>("w_notice_ok");
export const w_room_make = write<[string, NewRoom], { id: string }>("w_room_make");
export const w_room_name = write<[string, string], { done: true }>("w_room_name");
export const w_room_chars = write<[string, { add: string[]; remove: string[] }], { n: number }>("w_room_chars");
export const w_room_done = write<[string, boolean], { done: true }>("w_room_done");

/* ── 가방 · 장비(W3-①) ── 무엇을 · 누구에게만 보내요(효과의 값 · 주사위 · 남은 개수는 서버가) */
export const w_bag = remote<(char: string) => Promise<Result<CharBag>>>("w_bag");
export const w_items = remote<(world: string) => Promise<Result<{ items: ItemPick[]; coin: string; gauges: { id: string; n: string }[]; ails: { id: string; n: string }[] | null; revive: boolean; mut: boolean; crit: CombatSet["crEff"] }>>>("w_items");
export const w_item_use = write<[string, string, string, string | string[] | null, number], BagDone | null>("w_item_use");
export const w_item_equip = write<[string, string, string, number | null], BagDone | null>("w_item_equip");
export const w_item_unequip = write<[string, string, string], BagDone | null>("w_item_unequip");
export const w_item_drop = write<[string, string, string | { id: string; n: number }[], number], BagDone | null>("w_item_drop");
/* ── 주기 · 교환 · 받을 것(W3-②) ── 무엇을 · 몇 개 · 누구에게만 보내요(이름 · 자리 · 잠김은 서버가) */
/** 주기: 방 · 내 캐릭터 · 가방 줄 · 받는 캐릭터 · 개수 */
export const w_give = write<[string, string, string, string, number], BagDone | null>("w_give");
/** 교환 신청: 방 · 내 캐릭터 · 가방 줄 · 받는 캐릭터 · 개수 · 받고 싶은 것 */
export const w_trade_offer = write<[string, string, string, string, number, string], BagDone | null>("w_trade_offer");
/** 교환에 답하기: 교환 카드의 줄 번호 · ok(back = 돌려줄 가방 줄과 개수 · 없으면 null) / no / cancel */
export const w_trade_answer = write<[string, "ok" | "no" | "cancel", { row: string; n: number } | null], BagDone | null>("w_trade_answer");
/** 받을 것: 캐릭터 · 받을 것의 번호 */
export const w_claim_take = write<[string, string], BagDone | null>("w_claim_take");
export const w_claim_drop = write<[string, string | string[]], BagDone | null>("w_claim_drop");
/** 시스템 연습실(시험용 홈의 GM만) */
export const w_lab = write<[string, LabOp, string | null], { n: number }>("w_lab");
export const w_lab_bgm = write<[string, string], { n: number }>("w_lab_bgm");
/* 진입 · 블록(W4-①) */
export const w_entries = remote<(room: string) => Promise<Result<EntryView>>>("w_entries");
export const w_press = write<[string, string, string | null, number | null], RunDone>("w_press");
export const w_answer = write<[string, string, Act, string | null], RunDone>("w_answer");
export const w_tick = write<[string], RunDone>("w_tick");
export const w_run_end = write<[string], RunDone>("w_run_end");
export const w_timer_stop = write<[string], RunDone>("w_timer_stop");
/* 장소 · 지도 이동(W5-①) — 지도 탭 · 새 방 창(room = null) / 이동: 방 · 갈 장소 · 보고 있던 이 방의 장소 */
export const w_places = remote<(world: string, room: string | null, layer?: string | null, mode?: "gm" | "char") => Promise<Result<PlacesView>>>("w_places");
/** 지도 이동 — mode "char" = GM 쪽이 자기 캐릭터로(참여자와 같은 검사 · 비용 · 턴 — D11-W5-3 14장). 번호표는 늘 맨 끝 */
export const w_move = (room: string, to: string, from: string | null, mode: "gm" | "char" = "gm"): Promise<Result<{ done: true }>> =>
  write<[string, string, string | null, "gm" | "char"], { done: true }>("w_move")(room, to, from, mode);
/** 대화방 지우기 · 지운 방 목록 · 되살리기(D11-W5-1 11장) */
export const w_room_delete = write<[string], { done: true }>("w_room_delete");
export const w_room_trash = remote<(world: string) => Promise<Result<RoomTrashItem[]>>>("w_room_trash");
export const w_room_restore = write<[string], { done: true }>("w_room_restore");
/** (GM 쪽) 행동 횟수 채우기(W5-③-가 · D11-W5-3 2장 ④ · 14장) — 세계 · 누구를 · 얼마나 / 채우기 창 */
export const w_act_fill = write<[string, ActFillPick], { n: number }>("w_act_fill");
export const w_act_view = remote<(room: string) => Promise<Result<ActFillView>>>("w_act_view");
export const w_track = remote<(room: string) => Promise<Result<TrackView>>>("w_track");
/** 변이 전투 열기(W8-②-나) — char = 변이한 내 캐릭터 · 비우면 GM 쪽이 who를 골라 바로 시작 */
export const w_mut_fight = write<[string, string | null, string | null, string[]], RunDone>("w_mut_fight");
/** 대련 신청(W8-③-나) — 방 · 내 캐릭터 · 상대 · 어떻게(가상 체력 / 실제 상태 · 턴 수 · 거는 것) */
export const w_spar = write<[string, string, string, SparAskIn], RunDone>("w_spar");
export const w_track_stop = write<[string, boolean], { off: boolean }>("w_track_stop");
/** MPC 창 · 상점 · 선물(W6-①) — 방 · MPC · 내 캐릭터. 사기 = 아이템 번호 · 개수 / 팔기 · 선물 = 가방 줄 번호 */
export const w_mpc = remote<(room: string, mpc: string, char: string | null) => Promise<Result<MpcView>>>("w_mpc");
export const w_shop_buy = write<[string, string, string, string, number], MpcDone>("w_shop_buy");
export const w_shop_sell = write<[string, string, string, string], MpcDone>("w_shop_sell");
export const w_gift = write<[string, string, string, string], MpcDone>("w_gift");
/** 교육(W6-②) — 방 · MPC · 내 캐릭터 · 교육 */
export const w_edu = write<[string, string, string, string], MpcDone>("w_edu");
/** 퀘스트 · 게시판(W6-②) — 창: 캐릭터 · 지금 보는 방 / 방 · 게시판 · 캐릭터. 하기: 방 · 내 캐릭터 · 퀘스트(진행도는 안 보내요 — 서버가 셈해요) */
export const w_quests = remote<(char: string, room: string | null) => Promise<Result<QuestsView>>>("w_quests");
export const w_board = remote<(room: string, board: string, char: string | null) => Promise<Result<QuestBoardView>>>("w_board");
export const w_quest_take = write<[string, string, string], QuestDone>("w_quest_take");
export const w_quest_done = write<[string, string, string], QuestDone>("w_quest_done");
export const w_quest_quit = write<[string, string, string], QuestDone>("w_quest_quit");
export const w_quest_invite = write<[string, string, string, string[]], QuestDone>("w_quest_invite");
export const w_quest_answer = write<[string, string, string, boolean], QuestDone>("w_quest_answer");

/* ── 실시간(W2-②) ── */
/** 방의 출입증(5분) — 들을 채널과 서명한 표시 */
export const w_rt_token = remote<(room: string) => Promise<Result<LivePass>>>("w_rt_token");
/** [실시간 확인] — 확인용 출입증 · 확인용 글 보내기(send) · 지우기(sweep — 지운 줄 수) */
export const w_rt_probe = remote<() => Promise<Result<LiveProbe>>>("w_rt_probe");
export const w_rt_ping = remote<(what: "send" | "sweep") => Promise<Result<{ n: number }>>>("w_rt_ping");

/* ── 제작 · 키우기(W7-①) ── */
export const w_craft = remote<(char: string, room: string | null) => Promise<Result<CraftView>>>("w_craft");
export const w_farm = remote<(char: string, room: string | null) => Promise<Result<FarmView>>>("w_farm");
export const w_craft_make = write<[string, string, string], MakeDone>("w_craft_make");
export const w_craft_take = write<[string, string, string], MakeDone>("w_craft_take");
/** 넷째 = 몇 번째 칸 · 다섯째 = 지금 있는 베이스캠프의 칸에(W7-②) */
export const w_farm_plant = write<[string, string, string, number, boolean], MakeDone>("w_farm_plant");
export const w_farm_care = write<[string, string, string], MakeDone>("w_farm_care");
export const w_farm_reap = write<[string, string, string], MakeDone>("w_farm_reap");
export const w_farm_clear = write<[string, string, string], MakeDone>("w_farm_clear");
/** 세계를 열 때 한 번 — 끝난 제작 · 수확의 알림(두 번 닿아도 한 번만이라 번호표가 없어요) */
export const w_due = remote<(world: string) => Promise<Result<{ done: true }>>>("w_due");

/* ── 거점 · 공동 창고(W7-②) ── */
export const w_base = remote<(char: string, room: string | null) => Promise<Result<BaseView>>>("w_base");
export const w_store = remote<(char: string, room: string | null) => Promise<Result<StoreView>>>("w_store");
export const w_base_build = write<[string, string, string, "inv" | "box"], MakeDone>("w_base_build");
export const w_store_put = write<[string, string, string, number], MakeDone>("w_store_put");
export const w_store_take = write<[string, string, string, number], MakeDone>("w_store_take");
export const w_store_drop = write<[string, string, { id: string; n: number }[]], MakeDone>("w_store_drop");
export const w_ask_answer = write<[string, "ok" | "no" | "cancel"], AskDone>("w_ask_answer");

/* ── 편지 · 통신 · 성장(W7-③) ── */
export const w_letters = remote<(char: string, room: string | null) => Promise<Result<LettersView>>>("w_letters");
/** at = 도착할 때(ISO 글 · "보내는 사람이 정함"인 세계에서만 — 없으면 바로) */
export const w_letter_send = write<[string, string, { to: string; title: string; body: string; row: string | null; n: number; at: string | null }], LetterSent>("w_letter_send");
export const w_letter_read = remote<(id: string) => Promise<Result<{ done: true }>>>("w_letter_read");
export const w_letter_take = write<[string], BagDone>("w_letter_take");
export const w_radio = remote<(char: string, room: string | null) => Promise<Result<RadioView>>>("w_radio");
export const w_radio_send = write<[string, string, string, string], { done: true }>("w_radio_send");
export const w_growth = remote<(char: string, room: string | null) => Promise<Result<GrowthView>>>("w_growth");
/* ── 펫(W7-④) ── */
export const w_pet = remote<(char: string, room: string | null) => Promise<Result<PetView>>>("w_pet");
/** 셋째 = 줄 아이템 / 이름 / 버프 줄 캐릭터 */
export const w_pet_feed = write<[string, string, string], MakeDone>("w_pet_feed");
export const w_pet_name = write<[string, string, string], MakeDone>("w_pet_name");
export const w_pet_buff = write<[string, string, string], MakeDone>("w_pet_buff");
export const w_pet_free = write<[string, string], MakeDone>("w_pet_free");
/* ── 유대 · 스킬 · 뽑기(W7-⑤) ── */
export const w_bond = remote<(char: string, room: string | null) => Promise<Result<BondView>>>("w_bond");
export const w_bond_pin = remote<(char: string, who: string, on: boolean) => Promise<Result<{ pins: string[] }>>>("w_bond_pin");
/** 셋째 = 스킬 번호 · 넷째 = 고른 캐릭터(그럴 스킬일 때만) */
/** 전투 밖 회복(W8-①) — [방, 내 캐릭터, 무엇을, 누구를, 단계(0부터)] */
/* 도감 · 핸드아웃(W10-①-가) */
export const w_dex = remote<(world: string, char: string | null, gm: boolean) => Promise<Result<DexView>>>("w_dex");
export const w_hand_open = write<[string, string | null, string], { done: true }>("w_hand_open");
export const w_hand_who = remote<(world: string, hand: string) => Promise<Result<HandWho>>>("w_hand_who");
export const w_hand_give = write<[string, string, string[]], { n: number }>("w_hand_give");
export const w_learn_seen = remote<(room: string, char: string, mpc: string | null) => Promise<Result<{ done: true }>>>("w_learn_seen");
export const w_heal = write<[string, string, BarKey, string, number], MakeDone>("w_heal");
/** 페어(W8-③-가) — [내 캐릭터, 상대, 무엇을(ask 신청 · yes 수락 · no 거절 · cancel 신청 취소 · end 풀기)] */
export const w_pair = write<[string, string, PairAct], PairDone>("w_pair");
/** 부활 버튼(W8-①-나) — [방, 누구를, gm = GM 쪽이 / self = 본인이] */
export const w_revive = write<[string, string, "gm" | "self"], MakeDone>("w_revive");
export const w_skill_use = write<[string, string, string, string | string[] | null], MakeDone>("w_skill_use");
/** (GM 쪽) 스킬 효과 붙이기 · 고치기 / (주인) 스킬 그림 */
export const w_skill_set = write<[string, string | null, SkillRaw], { id: string }>("w_skill_set");
export const w_skill_del = write<[string, string], { done: true }>("w_skill_del");
export const w_skill_pic = write<[string, string, { file: string; fit?: Shot } | null], { done: true }>("w_skill_pic");
export const w_skill_text = write<[string, string, { say: string; desc: string }], { done: true }>("w_skill_text");
/** 뽑기 카드 — 둘째(셋째) = 카드 줄의 번호 */
export const w_draw_look = remote<(room: string, line: string) => Promise<Result<DrawLook>>>("w_draw_look");
export const w_draw = write<[string, string, string], MakeDone>("w_draw");
/** (제어판) 제때 오는 알림이 켜져 있나 */
export const w_wake_look = remote<() => Promise<Result<WakeLook>>>("w_wake_look");
