/**
 * 진짜 서버 쪽 문 — 백엔드 묶음(B2 ~ B15)마다 채워요(25 문서 5장).
 * 이름과 모양은 가짜 문(lib/data/fake)과 똑같아야 해요. 형 검사가 그것을 확인해요(아래 typeof).
 *
 * - 만든 문은 `remote<typeof Door.이름>("이름")`으로 바꿔요(→ POST /api/door/이름 · lib/server의 문이 받아요).
 * - B15 ②로 가짜 문의 문이 모두 서버 문으로 이어졌어요. 앞으로 새 문을 만들 때 아직 서버 쪽이 없으면 `notReady`(./remote)를 써요
 *   (부르면 "아직 없음" 오류 — 시험용 홈은 그 화면을 "준비 중"으로 그려요).
 */

import type * as Door from "../fake";
import { remote } from "./remote";

export { file_url, put_file } from "./files"; // B5 — 저장소에 바로 올리기 · 그림 주소 모아 받기
export { list_themes } from "./themes"; // B10 — 바뀌지 않은 테마는 다시 안 받기(24 문서 R10)
export { backup_import, backup_make, backup_preview, backup_restore, backup_restore_preview } from "./backup"; // B15 — 만들기: 주소로 받아 묶기 · 가져오기: 임시 자리에 올려 요약 → 사진 한 장씩 → 가져오기

export const get_viewer: typeof Door.get_viewer = remote("get_viewer"); // B2
export const get_home: typeof Door.get_home = remote("get_home"); // B2
export const list_boards: typeof Door.list_boards = remote("list_boards"); // B4
export const get_board: typeof Door.get_board = remote("get_board"); // B4
export const list_posts: typeof Door.list_posts = remote("list_posts"); // B4
export const get_post: typeof Door.get_post = remote("get_post"); // B4
export const post_unlock: typeof Door.post_unlock = remote("post_unlock"); // B4
export const list_comments: typeof Door.list_comments = remote("list_comments"); // B6
export const trash_list: typeof Door.trash_list = remote("trash_list"); // B6
export const calendar_list: typeof Door.calendar_list = remote("calendar_list"); // B11
export const dday_list: typeof Door.dday_list = remote("dday_list"); // B11
export const post_create: typeof Door.post_create = remote("post_create"); // B6
export const post_update: typeof Door.post_update = remote("post_update"); // B6
export const post_trash: typeof Door.post_trash = remote("post_trash"); // B6
export const trash_restore: typeof Door.trash_restore = remote("trash_restore"); // B6
export const trash_purge: typeof Door.trash_purge = remote("trash_purge"); // B6
export const comment_create: typeof Door.comment_create = remote("comment_create"); // B6
export const comment_delete: typeof Door.comment_delete = remote("comment_delete"); // B6
export const comment_update: typeof Door.comment_update = remote("comment_update"); // B6
export const find_posts: typeof Door.find_posts = remote("find_posts"); // B4
export const album_upload: typeof Door.album_upload = remote("album_upload"); // B7
export const album_update: typeof Door.album_update = remote("album_update"); // B7
export const album_tag_add: typeof Door.album_tag_add = remote("album_tag_add"); // B7
export const list_memo_entries: typeof Door.list_memo_entries = remote("list_memo_entries"); // B7
export const memo_create: typeof Door.memo_create = remote("memo_create"); // B7
export const memo_update: typeof Door.memo_update = remote("memo_update"); // B7
export const memo_append: typeof Door.memo_append = remote("memo_append"); // B7
export const memo_entry_update: typeof Door.memo_entry_update = remote("memo_entry_update"); // B7
export const memo_entry_delete: typeof Door.memo_entry_delete = remote("memo_entry_delete"); // B7
export const memo_seen: typeof Door.memo_seen = remote("memo_seen"); // B7
export const todo_add: typeof Door.todo_add = remote("todo_add"); // B7
export const todo_update: typeof Door.todo_update = remote("todo_update"); // B7
export const todo_check: typeof Door.todo_check = remote("todo_check"); // B7
export const card_create: typeof Door.card_create = remote("card_create"); // B8
export const card_update: typeof Door.card_update = remote("card_update"); // B8
export const card_tags: typeof Door.card_tags = remote("card_tags"); // B8
export const card_move: typeof Door.card_move = remote("card_move"); // B8
export const card_list_font: typeof Door.card_list_font = remote("card_list_font"); // B8
export const board_look: typeof Door.board_look = remote("board_look"); // B4
export const board_admin_list: typeof Door.board_admin_list = remote("board_admin_list"); // B4
export const board_create: typeof Door.board_create = remote("board_create"); // B4
export const link_create: typeof Door.link_create = remote("link_create"); // B4
export const board_update: typeof Door.board_update = remote("board_update"); // B4
export const board_order: typeof Door.board_order = remote("board_order"); // B4
export const board_delete: typeof Door.board_delete = remote("board_delete"); // B4
export const link_delete: typeof Door.link_delete = remote("link_delete"); // B4
export const find_cards: typeof Door.find_cards = remote("find_cards"); // B8
export const pair_create: typeof Door.pair_create = remote("pair_create"); // B8
export const pair_update: typeof Door.pair_update = remote("pair_update"); // B8
export const session_create: typeof Door.session_create = remote("session_create"); // B9
export const session_update: typeof Door.session_update = remote("session_update"); // B9
export const get_log: typeof Door.get_log = remote("get_log"); // B9
export const get_log_parts: typeof Door.get_log_parts = remote("get_log_parts"); // B9
export const log_speakers_known: typeof Door.log_speakers_known = remote("log_speakers_known"); // B9
export const log_style_mine: typeof Door.log_style_mine = remote("log_style_mine"); // B9
export const book_presets_mine: typeof Door.book_presets_mine = remote("book_presets_mine"); // B9
export const book_preset_save: typeof Door.book_preset_save = remote("book_preset_save"); // B9
export const book_preset_delete: typeof Door.book_preset_delete = remote("book_preset_delete"); // B9
export const log_import_begin: typeof Door.log_import_begin = remote("log_import_begin"); // B9
export const log_import_part: typeof Door.log_import_part = remote("log_import_part"); // B9
export const log_import_finish: typeof Door.log_import_finish = remote("log_import_finish"); // B9
export const draft_get: typeof Door.draft_get = remote("draft_get"); // B6
export const draft_save: typeof Door.draft_save = remote("draft_save"); // B6
export const draft_discard: typeof Door.draft_discard = remote("draft_discard"); // B6
export const join_cancel: typeof Door.join_cancel = remote("join_cancel"); // B2
export const sign_in: typeof Door.sign_in = remote("sign_in"); // B2
export const join_apply: typeof Door.join_apply = remote("join_apply"); // B2
export const my_application: typeof Door.my_application = remote("my_application"); // B2
export const reset_check: typeof Door.reset_check = remote("reset_check"); // B2
export const reset_set: typeof Door.reset_set = remote("reset_set"); // B2
export const install_state: typeof Door.install_state = remote("install_state"); // B2
export const setup_unlock: typeof Door.setup_unlock = remote("setup_unlock"); // B2
export const setup_create: typeof Door.setup_create = remote("setup_create"); // B2
export const upload_begin: typeof Door.upload_begin = remote("upload_begin"); // B5
export const upload_finish: typeof Door.upload_finish = remote("upload_finish"); // B5
export const upload_cancel: typeof Door.upload_cancel = remote("upload_cancel"); // B5
export const file_original: typeof Door.file_original = remote("file_original"); // B5
export const list_album_photos: typeof Door.list_album_photos = remote("list_album_photos"); // B5
export const theme_set_main: typeof Door.theme_set_main = remote("theme_set_main"); // B10
export const theme_update: typeof Door.theme_update = remote("theme_update"); // B10
export const theme_copy: typeof Door.theme_copy = remote("theme_copy"); // B10
export const theme_export: typeof Door.theme_export = remote("theme_export"); // B15
export const theme_import: typeof Door.theme_import = remote("theme_import"); // B15
export const theme_delete: typeof Door.theme_delete = remote("theme_delete"); // B10
/* 배너창의 배너 목록 · 내 배너(F18 ②) */
export const link_banner_create: typeof Door.link_banner_create = remote("link_banner_create"); // B12
export const link_banner_update: typeof Door.link_banner_update = remote("link_banner_update"); // B12
export const link_banner_move: typeof Door.link_banner_move = remote("link_banner_move"); // B12
export const link_banner_delete: typeof Door.link_banner_delete = remote("link_banner_delete"); // B12
export const my_banner_set: typeof Door.my_banner_set = remote("my_banner_set"); // B12
// F19: 붙인 스티커
export const placed_sticker_list: typeof Door.placed_sticker_list = remote("placed_sticker_list"); // B12
export const placed_sticker_add: typeof Door.placed_sticker_add = remote("placed_sticker_add"); // B12
export const placed_sticker_update: typeof Door.placed_sticker_update = remote("placed_sticker_update"); // B12
export const placed_sticker_order: typeof Door.placed_sticker_order = remote("placed_sticker_order"); // B12
export const placed_sticker_remove: typeof Door.placed_sticker_remove = remote("placed_sticker_remove"); // B12
export const placed_sticker_clear: typeof Door.placed_sticker_clear = remote("placed_sticker_clear"); // B12
export const home_update: typeof Door.home_update = remote("home_update"); // B10
/** 로그아웃(B2) — 서버가 로그인 표시 쿠키를 지워요. 가짜 문처럼 답은 없어요(못 닿으면 오류를 던져 화면이 알림을 그려요) */
export const sign_out: typeof Door.sign_out = async (endpoint) => {
  const res = await remote<(e: string | null) => Promise<{ ok: boolean }>>("sign_out")(typeof endpoint === "string" ? endpoint : null);
  if (!res.ok) throw new Error("sign_out failed");
};

/* 위젯 · 서랍 · 컬러 세트 · 폴더 아이콘(F16) */
export const list_widgets: typeof Door.list_widgets = remote("list_widgets"); // B10
export const layout_history_list: typeof Door.layout_history_list = remote("layout_history_list"); // B10
export const list_other_widgets: typeof Door.list_other_widgets = remote("list_other_widgets"); // B10
export const widget_create: typeof Door.widget_create = remote("widget_create"); // B10
export const widget_copy: typeof Door.widget_copy = remote("widget_copy"); // B10
export const widget_update: typeof Door.widget_update = remote("widget_update"); // B10
export const widget_colors_all: typeof Door.widget_colors_all = remote("widget_colors_all"); // B10
export const widget_layout_save: typeof Door.widget_layout_save = remote("widget_layout_save"); // B10
export const widget_trash: typeof Door.widget_trash = remote("widget_trash"); // B10
export const color_sets_list: typeof Door.color_sets_list = remote("color_sets_list"); // B10
export const color_set_save: typeof Door.color_set_save = remote("color_set_save"); // B10
export const color_set_delete: typeof Door.color_set_delete = remote("color_set_delete"); // B10
export const board_icon: typeof Door.board_icon = remote("board_icon"); // B10
export const widget_cfg: typeof Door.widget_cfg = remote("widget_cfg"); // B11
export const dday_create: typeof Door.dday_create = remote("dday_create"); // B11
export const dday_update: typeof Door.dday_update = remote("dday_update"); // B11
export const dday_delete: typeof Door.dday_delete = remote("dday_delete"); // B11
export const guest_show_set: typeof Door.guest_show_set = remote("guest_show_set"); // B11
export const calendar_month: typeof Door.calendar_month = remote("calendar_month"); // B11
export const calendar_sticker_days: typeof Door.calendar_sticker_days = remote("calendar_sticker_days"); // 2026-12-16
export const calendar_event_create: typeof Door.calendar_event_create = remote("calendar_event_create"); // B11
export const calendar_event_update: typeof Door.calendar_event_update = remote("calendar_event_update"); // B11
export const calendar_event_delete: typeof Door.calendar_event_delete = remote("calendar_event_delete"); // B11
export const calendar_color_set: typeof Door.calendar_color_set = remote("calendar_color_set"); // B11
export const calendar_sticker_set: typeof Door.calendar_sticker_set = remote("calendar_sticker_set"); // B11
export const calendar_sticker_look: typeof Door.calendar_sticker_look = remote("calendar_sticker_look"); // B11
export const calendar_memo_set: typeof Door.calendar_memo_set = remote("calendar_memo_set"); // B11
export const sticker_list: typeof Door.sticker_list = remote("sticker_list"); // B12
export const sticker_add: typeof Door.sticker_add = remote("sticker_add"); // B12
export const sticker_delete: typeof Door.sticker_delete = remote("sticker_delete"); // B12
export const my_account: typeof Door.my_account = remote("my_account"); // B3
export const account_nickname: typeof Door.account_nickname = remote("account_nickname"); // B3
export const account_password: typeof Door.account_password = remote("account_password"); // B3
export const account_leave: typeof Door.account_leave = remote("account_leave"); // B3
export const member_list: typeof Door.member_list = remote("member_list"); // B3
export const member_role: typeof Door.member_role = remote("member_role"); // B3
export const member_kick: typeof Door.member_kick = remote("member_kick"); // B3
export const member_reset_code: typeof Door.member_reset_code = remote("member_reset_code"); // B3
export const join_pending_list: typeof Door.join_pending_list = remote("join_pending_list"); // B3
export const join_decide: typeof Door.join_decide = remote("join_decide"); // B3
export const join_config_get: typeof Door.join_config_get = remote("join_config_get"); // B3
export const join_config_set: typeof Door.join_config_set = remote("join_config_set"); // B3
export const invite_create: typeof Door.invite_create = remote("invite_create"); // B3
export const invite_delete: typeof Door.invite_delete = remote("invite_delete"); // B3
export const delegate_get: typeof Door.delegate_get = remote("delegate_get"); // B3
export const delegate_set: typeof Door.delegate_set = remote("delegate_set"); // B3
export const audit_list: typeof Door.audit_list = remote("audit_list"); // B3 — 관리 기록(주인만)
/* F21 ② 휴지통 · 백업 · 버전 · 공지 */
export const backup_status: typeof Door.backup_status = remote("backup_status"); // B15
export const backup_remind_set: typeof Door.backup_remind_set = remote("backup_remind_set"); // B15
export const trash_empty: typeof Door.trash_empty = remote("trash_empty"); // B6
export const version_info: typeof Door.version_info = remote("version_info"); // B14
export const notice_list: typeof Door.notice_list = remote("notice_list"); // B14
export const notice_band: typeof Door.notice_band = remote("notice_band"); // B14
export const notice_read: typeof Door.notice_read = remote("notice_read"); // B14
export const health_check: typeof Door.health_check = remote("health_check"); // B14

/* 알림(F22) */
export const notify_list: typeof Door.notify_list = remote("notify_list"); // B13
export const notify_count: typeof Door.notify_count = remote("notify_count"); // B13
export const notify_read: typeof Door.notify_read = remote("notify_read"); // B13
export const notify_prefs_get: typeof Door.notify_prefs_get = remote("notify_prefs_get"); // B13
export const notify_prefs_set: typeof Door.notify_prefs_set = remote("notify_prefs_set"); // B13
export const push_device_add: typeof Door.push_device_add = remote("push_device_add"); // B13
export const push_device_remove: typeof Door.push_device_remove = remote("push_device_remove"); // B13
export const push_test: typeof Door.push_test = remote("push_test"); // 시험 알림(주인만 · 2026-12-27)
