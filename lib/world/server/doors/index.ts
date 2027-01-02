import "server-only";
import { w_home_get, w_home_set } from "./home";
import { w_get, w_list } from "./list";
import { w_char_cancel, w_char_decide, w_char_desk, w_char_draft_drop, w_char_draft_save, w_char_edit, w_char_make, w_leave } from "./char";
import { w_char_get } from "./charView";
import { w_msg_send, w_msgs, w_play } from "./play";
import { w_bag, w_item_drop, w_item_equip, w_item_unequip, w_item_use, w_items } from "./bag";
import { w_lab, w_lab_bgm } from "./lab";
import { w_answer, w_entries, w_press, w_run_end, w_tick, w_timer_stop } from "./run";
import { w_claim_drop, w_claim_take, w_give, w_trade_answer, w_trade_offer } from "./trade";
import { w_dice, w_dice_open, w_msg_delete, w_msg_edit } from "./lines";
import { w_notice_ok, w_pref_set, w_seen } from "./prefs";
import { w_rt_ping, w_rt_probe, w_rt_token } from "./live";
import { w_room_chars, w_room_done, w_room_make, w_room_name } from "./room";
import { w_move, w_places } from "./place";
import { w_room_delete, w_room_restore, w_room_trash } from "./roomTrash";
import { w_act_fill, w_act_view } from "./acts";
import { w_track, w_track_stop } from "./hunt";
import { w_mut_fight } from "./mut";
import { w_spar } from "./spar";
import { w_edu, w_gift, w_mpc, w_shop_buy, w_shop_sell } from "./mpc";
import { w_craft, w_craft_make, w_craft_take, w_farm, w_farm_care, w_farm_clear, w_farm_plant, w_farm_reap } from "./craft";
import { w_due, w_wake_look } from "./due";
import { w_letter_read, w_letter_send, w_letter_take, w_letters } from "./letter";
import { w_radio, w_radio_send } from "./comm";
import { w_growth } from "./growth";
import { w_bond, w_bond_pin, w_skill_use } from "./bond";
import { w_dex, w_hand_give, w_hand_open, w_hand_who, w_learn_seen } from "./dex";
import { w_heal } from "./heal";
import { w_revive } from "./revive";
import { w_pair } from "./pair";
import { w_draw, w_draw_look } from "./gacha";
import { w_skill_del, w_skill_pic, w_skill_set, w_skill_text } from "./skill";
import { w_pet, w_pet_buff, w_pet_feed, w_pet_free, w_pet_name } from "./pet";
import { w_ask_answer, w_base, w_base_build, w_store, w_store_drop, w_store_put, w_store_take } from "./base";
import { w_board, w_quest_answer, w_quest_done, w_quest_invite, w_quest_quit, w_quest_take, w_quests } from "./quest";
import { w_place_base, w_place_save, w_place_uses } from "./placeEdit";
import { w_block_base, w_block_open, w_block_save, w_flag_uses } from "./blockEdit";
import { w_try_base, w_try_char, w_try_more } from "./tryPlay";
import { w_tool_base, w_tool_char, w_tool_fix, w_tool_lines, w_tool_save, w_tool_world } from "./tool";
import { w_tool_check, w_tool_log, w_tool_recent } from "./toolLog";
import { w_list_base, w_list_open, w_list_rows, w_list_save, w_list_uses } from "./lists";
import { w_paste_look, w_paste_put, w_paste_undo } from "./paste";
import { w_create, w_delete, w_save, w_status } from "./edit";
import { w_cogm_set, w_gm_answer, w_gm_offer, w_member_pick, w_owner_close, w_owner_list, w_owner_set_gm } from "./people";

import { w_invite_cancel, w_invite_decline, w_invite_people, w_invite_send, w_link_delete, w_link_list, w_link_look, w_link_make, w_link_use, w_mine } from "./invite";

/** 세계형의 서버 문 전부 — 코어의 문 목록(lib/server/doors/index.ts)은 이 목록 하나만 펼쳐 넣어요(떼어 낼 수 있게). 이름은 모두 w_로 시작 */
export const WORLD_DOORS = {
  w_home_get, w_home_set,
  w_list, w_get, w_create, w_save, w_status, w_delete,
  w_gm_offer, w_gm_answer, w_cogm_set, w_member_pick,
  w_owner_list, w_owner_close, w_owner_set_gm,
  w_invite_people, w_invite_send, w_invite_cancel, w_invite_decline,
  w_link_list, w_link_make, w_link_delete, w_link_look, w_link_use,
  w_mine,
  w_char_desk, w_char_draft_save, w_char_draft_drop, w_char_make, w_char_cancel, w_char_get, w_char_edit, w_char_decide,
  w_leave,
  w_play, w_msgs, w_msg_send, w_room_make, w_room_name, w_room_chars, w_room_done,
  w_msg_edit, w_msg_delete, w_dice, w_dice_open, w_seen, w_pref_set, w_notice_ok,
  w_bag, w_items, w_item_use, w_item_equip, w_item_unequip, w_item_drop, w_lab, w_lab_bgm,
  w_give, w_trade_offer, w_trade_answer, w_claim_take, w_claim_drop,
  w_entries, w_press, w_answer, w_tick, w_run_end, w_timer_stop,
  w_places, w_move, w_room_delete, w_room_trash, w_room_restore,
  w_act_fill, w_act_view, w_track, w_track_stop, w_mut_fight, w_spar,
  w_list_base, w_list_rows, w_list_open, w_list_uses, w_list_save, w_place_base, w_place_uses, w_place_save, w_block_base, w_block_open, w_block_save, w_flag_uses, w_tool_base, w_tool_char, w_tool_lines, w_tool_world, w_tool_save, w_tool_fix, w_tool_log, w_tool_recent, w_tool_check, w_try_base, w_try_more, w_try_char, w_paste_look, w_paste_put, w_paste_undo,
  w_mpc, w_shop_buy, w_shop_sell, w_gift, w_edu,
  w_craft, w_craft_make, w_craft_take, w_farm, w_farm_plant, w_farm_care, w_farm_reap, w_farm_clear, w_due,
  w_base, w_base_build, w_store, w_store_put, w_store_take, w_store_drop, w_ask_answer,
  w_letters, w_letter_send, w_letter_read, w_letter_take, w_radio, w_radio_send, w_growth, w_wake_look,
  w_pet, w_pet_feed, w_pet_name, w_pet_buff, w_pet_free,
  w_bond, w_bond_pin, w_skill_use, w_heal, w_revive, w_pair, w_skill_set, w_skill_del, w_skill_pic, w_skill_text, w_draw_look, w_draw,
  w_quests, w_board, w_quest_take, w_quest_done, w_quest_quit, w_quest_invite, w_quest_answer,
  w_dex, w_hand_open, w_hand_who, w_hand_give, w_learn_seen,
  w_rt_token, w_rt_probe, w_rt_ping,
};
