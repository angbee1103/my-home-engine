/**
 * 가짜 문의 안쪽 — lib/data/index.ts가 이 이름들을 그대로 내보내요.
 * 백엔드 때는 같은 이름 · 같은 모양의 lib/data/server/로 바뀌어요.
 */

import type { Fail } from "../types";
import { installStateOf } from "./install";
import { NOT_FOUND } from "./read";
import { simGuard } from "./simulate";
import { dropDevice } from "./notify";
import { clearPasses, getDb, getSession, mutate, setSession } from "./store";

export { get_viewer, get_home, list_boards, get_board, list_posts, get_post, post_unlock, trash_list, calendar_list, dday_list } from "./read";
export { post_create, post_update, post_trash, trash_restore, trash_purge } from "./write";
export { list_comments, comment_create, comment_update, comment_delete } from "./comments";
export { find_posts } from "./posting";
export { album_upload, album_update, album_tag_add } from "./album";
export { list_memo_entries, memo_create, memo_update, memo_append, memo_entry_update, memo_entry_delete, memo_seen } from "./memo";
export { todo_add, todo_update, todo_check } from "./todo";
export { card_create, card_update, card_tags, card_move, card_list_font, find_cards } from "./card";
export { board_look } from "./boardLook";
export { board_admin_list, board_create, link_create, board_update, board_order, board_delete, link_delete } from "./boardAdmin";
export { pair_create, pair_update } from "./pair";
export { session_create, session_update } from "./trpg";
export { get_log, get_log_parts, log_speakers_known, log_style_mine, log_import_begin, log_import_part, log_import_finish } from "./log";
export { book_presets_mine, book_preset_save, book_preset_delete } from "./book";
export { draft_get, draft_save, draft_discard } from "./draft";
export { sign_in, join_apply, my_application, join_cancel, reset_check, reset_set, my_account, account_nickname, account_password, account_leave } from "./account";
export { member_list, member_role, member_kick, member_reset_code, join_pending_list, join_decide, join_config_get, join_config_set, invite_create, invite_delete, delegate_get, delegate_set } from "./members";
export { audit_list } from "./audit";
export { install_state, setup_unlock, setup_create } from "./install";
export { upload_begin, put_file, upload_finish, upload_cancel, file_url, file_original, list_album_photos } from "./files";
export { list_themes, theme_set_main, theme_update, home_update } from "./theme";
export { theme_copy, theme_delete } from "./themeManage";
export { theme_export, theme_import } from "./themePack";
export { list_widgets, layout_history_list, list_other_widgets, widget_create, widget_copy, widget_update, widget_colors_all, widget_layout_save, widget_trash, color_sets_list, color_set_save, color_set_delete, board_icon } from "./widgets";
export { widget_cfg, dday_create, dday_update, dday_delete, guest_show_set } from "./widgetContent";
export { link_banner_create, link_banner_update, link_banner_move, link_banner_delete, my_banner_set } from "./links";
export { placed_sticker_list, placed_sticker_add, placed_sticker_update, placed_sticker_order, placed_sticker_remove, placed_sticker_clear } from "./stickers";
export { backup_status, backup_remind_set, backup_make, backup_preview, backup_import, backup_restore_preview, backup_restore, trash_empty } from "./backup";
export { version_info, notice_list, notice_band, notice_read, health_check } from "./notice";
export { notify_list, notify_count, notify_read, notify_prefs_get, notify_prefs_set, push_device_add, push_device_remove, push_test } from "./notify";
export { calendar_month, calendar_sticker_days, calendar_event_create, calendar_event_update, calendar_event_delete, calendar_color_set, calendar_sticker_set, calendar_sticker_look, calendar_memo_set, sticker_list, sticker_add, sticker_delete } from "./calendar";

/** 로그아웃 — 로그인 표시와 비밀번호 통과표를 지워요 · 이 기기(endpoint)의 기기 알림 줄도 — 로그아웃하는 사람 것만(D8 4-5 · F23 다-01) */
export async function sign_out(endpoint?: string | null): Promise<void> {
  const me = getSession().id;
  if (typeof endpoint === "string" && endpoint) mutate((db) => dropDevice(db, endpoint, me));
  setSession({ id: null, keepLogin: false });
  clearPasses();
}

/** 설치를 안 마쳤거나 주인 줄이 없는 홈에서도 열리는 문(D8 7-1 · X1-08) */
const OPEN_WHEN_NOT_READY = new Set(["install_state", "setup_unlock", "setup_create", "sign_out"]);

/**
 * 모든 문 앞에서 한 번(lib/data/index.ts가 불러요 · 이름이 `door_`로 시작하지 않는 문 이름과 겹치지 않게 `_`로 시작).
 * - 고장 흉내가 켜져 있으면 오류를 던져요(simulate.ts).
 * - 홈이 준비되지 않았으면(설치 전 · 주인 줄 없음) 설치 문 말고는 "없음"으로 답해요 — 홈 내용 0(D7 S3 · S15).
 */
export function _beforeDoor(name: string): Fail | null {
  simGuard(name);
  if (OPEN_WHEN_NOT_READY.has(name)) return null;
  return installStateOf(getDb()) === "ready" ? null : NOT_FOUND;
}
