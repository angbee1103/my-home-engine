import "server-only";
import { WORLD_DOORS } from "@/lib/world/server/doors";
import type { DoorList } from "../door";
import { join_apply, join_cancel, my_application, reset_check, reset_set, sign_in, sign_out } from "./account";
import { board_create, board_delete, board_look, board_order, board_update, link_create, link_delete } from "./boardAdmin";
import { board_admin_list, find_posts, get_board, get_post, list_boards, list_posts, post_unlock } from "./boards";
import { comment_create, comment_delete, comment_update, list_comments } from "./comments";
import { draft_discard, draft_get, draft_save } from "./drafts";
import { file_original, file_url, file_urls, list_album_photos, upload_begin, upload_cancel, upload_finish } from "./files";
import { get_home, get_viewer } from "./home";
import { install_state, setup_create, setup_unlock } from "./install";
import { album_tag_add, album_update, album_upload } from "./album";
import { list_memo_entries, memo_append, memo_create, memo_entry_delete, memo_entry_update, memo_seen, memo_update } from "./memo";
import { todo_add, todo_check, todo_update } from "./todo";
import { card_create, card_list_font, card_move, card_tags, card_update, find_cards } from "./cards";
import { pair_create, pair_update } from "./pairs";
import { session_create, session_update } from "./sessions";
import { get_log, get_log_parts, log_import_begin, log_import_finish, log_import_part, log_speakers_known, log_style_mine } from "./logs";
import { book_preset_delete, book_preset_save, book_presets_mine } from "./books";
import { post_create, post_trash, post_update } from "./posts";
import { home_update, list_themes, theme_copy, theme_delete, theme_set_main, theme_update } from "./themes";
import {
  board_icon,
  color_set_delete,
  color_set_save,
  color_sets_list,
  layout_history_list,
  list_other_widgets,
  list_widgets,
  widget_colors_all,
  widget_copy,
  widget_create,
  widget_layout_save,
  widget_trash,
  widget_cfg,
  widget_update,
} from "./widgets";
import { calendar_color_set, calendar_event_create, calendar_event_delete, calendar_event_update, calendar_list, calendar_memo_set, calendar_month, calendar_sticker_days, calendar_sticker_look, calendar_sticker_set } from "./calendar";
import { dday_create, dday_delete, dday_list, dday_update, guest_show_set } from "./ddays";
import { placed_sticker_add, placed_sticker_clear, placed_sticker_list, placed_sticker_order, placed_sticker_remove, placed_sticker_update, sticker_add, sticker_delete, sticker_list } from "./stickers";
import { link_banner_create, link_banner_delete, link_banner_move, link_banner_update, my_banner_set } from "./links";
import { trash_empty, trash_list, trash_purge, trash_restore } from "./trash";
import { account_leave, account_nickname, account_password, my_account } from "./me";
import { notify_count, notify_list, notify_prefs_get, notify_prefs_set, notify_read, push_device_add, push_device_remove, push_test } from "./notify";
import { health_check, notice_band, notice_list, notice_read, version_info } from "./ops";
import { backup_make, backup_remind_set, backup_status } from "./backup";
import { backup_import, backup_preview, backup_restore, backup_restore_preview, backup_stage } from "./backupImport";
import { theme_export, theme_import } from "./themePack";
import {
  audit_list,
  delegate_get,
  delegate_set,
  invite_create,
  invite_delete,
  join_config_get,
  join_config_set,
  join_decide,
  join_pending_list,
  member_kick,
  member_list,
  member_reset_code,
  member_role,
} from "./members";

/**
 * 만든 서버 문의 목록 — 묶음(B2 ~ B15)마다 여기에 한 줄씩 더해요.
 * 여기에 없는 이름으로 부르면 "없는 문"(404)이에요. 정답지(tests/access/sheet)와 이 목록이 다르면 시험이 떨어져요(D7 L3).
 *
 * B2: 설치 · 가입 · 로그인 · 다시 정하기(문 12개).
 * B3: 제어판 멤버 · 내 정보(문 16개) + 관리 기록을 보는 문 하나(audit_list — 25 문서 9장 ①).
 * B4: 게시판과 글 읽기 · 비밀번호 글 · 연관 포스트 찾기 · 제어판 › 게시판(문 14개).
 * B5: 사진 · 파일(문 6개 — put_file은 브라우저가 저장소에 바로 올리는 길이라 서버 문이 없어요) + 그림 주소를 묶어 받는 문 하나(file_urls).
 * B6: 글 쓰기 ① 포스팅 · 댓글 · 쓰던 글 · 휴지통(문 14개).
 * B7: 글 쓰기 ② 앨범 · 메모 · 투두/위시(문 12개) + 메모 "새 N"의 본 곳을 사람마다 적는 문 하나(memo_seen — 25 문서 3장 B7 조각).
 * B8: 글 쓰기 ③ 프로필 · 페어(문 8개).
 * B9: TRPG 세션 · 로그(묶음 저장) · 책 설정 묶음(문 11개) + 로그 묶음을 나눠 받는 문 하나(get_log_parts — 24 문서 8장 ⑤ · D10-B9).
 * B10: 테마 · 홈 정보 · 위젯 틀과 서랍 · 컬러 세트 · 폴더 아이콘(문 19개).
 * B11: 위젯 안 설정 · 디데이 · 손님에게 보이기 · 캘린더(문 15개) + 위젯 목록에 보는 사람마다의 안 내용(view).
 * B12: 스티커 보관함 · 붙인 스티커 · 배너창의 배너 목록 · 내 배너(문 14개) + 배너창의 view.
 * B13: 알림 · 알림 설정 · 기기 알림 기기(문 7개) + 앞 묶음의 쓰기 문에 알림 만들기(댓글 · 메모 잇기 · 가입 신청 · 공동 작성자의 코드) ·
 *      로그아웃의 기기 줄 · 실제로 기기에 보내기(lib/server/push).
 * B14: 버전 · 공지 · 공지 띠 · 공지 읽음 · 연결 점검(문 5개) + 날마다 도는 일(lib/server/daily — 예약 길 app/api/cron/daily ·
 *      예비 길은 get_home의 답을 보낸 뒤) · 홈 정보의 검색 로봇 스위치(home_update).
 * B15 ①: 테마 팩 내보내기 · 가져오기 · 백업 탭 보기 · 알림 스위치 · 백업 만들기(문 5개) + 주마다 자동 백업(날마다 도는 일) ·
 *      업데이트 직전 자동 백업(빌드 — scripts/db/autoBackup.mjs). 가져오기 · 되돌리기 문 넷은 B15 ②.
 */
export const DOORS: DoorList = {
  install_state,
  setup_unlock,
  setup_create,
  sign_in,
  sign_out,
  join_apply,
  my_application,
  join_cancel,
  reset_check,
  reset_set,
  get_viewer,
  get_home,
  // B3
  member_list,
  member_role,
  member_kick,
  member_reset_code,
  join_pending_list,
  join_decide,
  join_config_get,
  join_config_set,
  invite_create,
  invite_delete,
  delegate_get,
  delegate_set,
  my_account,
  account_nickname,
  account_password,
  account_leave,
  audit_list,
  // B4
  list_boards,
  get_board,
  list_posts,
  get_post,
  post_unlock,
  find_posts,
  board_admin_list,
  board_create,
  link_create,
  board_update,
  board_order,
  board_delete,
  link_delete,
  board_look,
  // B5
  upload_begin,
  upload_finish,
  upload_cancel,
  file_url,
  file_original,
  file_urls,
  list_album_photos,
  // B6
  post_create,
  post_update,
  post_trash,
  trash_list,
  trash_restore,
  trash_purge,
  trash_empty,
  list_comments,
  comment_create,
  comment_update,
  comment_delete,
  draft_get,
  draft_save,
  draft_discard,
  // B7
  album_upload,
  album_update,
  album_tag_add,
  list_memo_entries,
  memo_create,
  memo_update,
  memo_append,
  memo_entry_update,
  memo_entry_delete,
  memo_seen,
  todo_add,
  todo_update,
  todo_check,
  // B8
  card_create,
  card_update,
  card_tags,
  card_move,
  card_list_font,
  find_cards,
  pair_create,
  pair_update,
  // B9
  session_create,
  session_update,
  get_log,
  get_log_parts,
  log_speakers_known,
  log_style_mine,
  log_import_begin,
  log_import_part,
  log_import_finish,
  book_presets_mine,
  book_preset_save,
  book_preset_delete,
  // B10
  list_themes,
  theme_set_main,
  theme_update,
  theme_copy,
  theme_delete,
  home_update,
  list_widgets,
  layout_history_list,
  list_other_widgets,
  widget_create,
  widget_copy,
  widget_update,
  widget_colors_all,
  widget_layout_save,
  widget_trash,
  color_sets_list,
  color_set_save,
  color_set_delete,
  board_icon,
  // B11
  widget_cfg,
  dday_list,
  dday_create,
  dday_update,
  dday_delete,
  guest_show_set,
  calendar_list,
  calendar_month,
  calendar_sticker_days,
  calendar_event_create,
  calendar_event_update,
  calendar_event_delete,
  calendar_color_set,
  calendar_sticker_set,
  calendar_sticker_look,
  calendar_memo_set,
  // B12
  sticker_list,
  sticker_add,
  sticker_delete,
  placed_sticker_list,
  placed_sticker_add,
  placed_sticker_update,
  placed_sticker_order,
  placed_sticker_remove,
  placed_sticker_clear,
  link_banner_create,
  link_banner_update,
  link_banner_move,
  link_banner_delete,
  my_banner_set,
  // B13
  notify_list,
  notify_count,
  notify_read,
  notify_prefs_get,
  notify_prefs_set,
  push_device_add,
  push_device_remove,
  push_test,
  version_info,
  notice_list,
  notice_band,
  notice_read,
  health_check,
  // B15 ①
  theme_export,
  theme_import,
  backup_status,
  backup_remind_set,
  backup_make,
  backup_stage,
  backup_preview,
  backup_import,
  backup_restore_preview,
  backup_restore,
  // 세계형(V2) — 문 이름은 모두 w_로 시작(목록은 lib/world/server/doors/index.ts)
  ...WORLD_DOORS,
};
