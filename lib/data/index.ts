/**
 * 자료의 문 — 화면은 자료를 이 파일의 함수로만 받아요(CLAUDE.md 2장 · 23 문서 2장 2번).
 *
 * - 지금(프론트엔드 V1)은 문 안쪽이 가짜 자료(lib/data/fake)예요. 백엔드 때는 안쪽만 lib/data/server로 바뀌고
 *   화면은 고치지 않아요. 이름과 답의 모양이 서버 길과 같아요(D3 16장 C).
 * - 안쪽은 필요할 때 불러와요. 진짜 자료로 바꾼 빌드(NEXT_PUBLIC_DATA_SOURCE=server)에는
 *   가짜 자료(이름 · 글 · 표식 낱말)가 들어가지 않아요 — 시험(scripts/check-prod-strip.mjs)이 확인해요.
 * - 문이 돌려주는 답은 Result<T>예요: { ok: true, data } 또는 { ok: false, error }.
 */

import type * as Door from "./fake";
import { dropLink } from "@/lib/world/linkCarry";
import { notifySessionChanged } from "./session";
import { deviceEndpoint } from "@/lib/notify/device";

/** 문 이름들(가짜 쪽의 "문 앞 한 걸음" _beforeDoor는 문이 아니라 빼요 — 서버 쪽에는 없어도 돼요) */
type Impl = Omit<typeof Door, "_beforeDoor">;

let loaded: Promise<Impl> | null = null;
function impl(): Promise<Impl> {
  // 조건을 이 자리에 바로 써야 빌드가 쓰지 않는 쪽을 통째로 빼요(값은 빌드할 때 박혀요)
  loaded ??= process.env.NEXT_PUBLIC_DATA_SOURCE === "server" ? import("./server") : import("./fake");
  return loaded;
}

type Fn = { [K in keyof Impl]: Impl[K] extends (...a: never[]) => unknown ? K : never }[keyof Impl];
type Before = (name: string) => unknown;
const call =
  <K extends Fn>(name: K) =>
  async (...args: Parameters<Impl[K]>): Promise<Awaited<ReturnType<Impl[K]>>> => {
    const m = await impl();
    // 문 앞의 한 걸음(가짜: 고장 흉내 · 설치 전이면 "없음" / 서버: 없음) — 오류를 던지면 화면이 "못 닿음"으로 받아요
    const before = (m as { _beforeDoor?: Before })._beforeDoor;
    const stop = before ? before(name) : null;
    if (stop) return stop as Awaited<ReturnType<Impl[K]>>;
    return (m[name] as (...a: Parameters<Impl[K]>) => Promise<Awaited<ReturnType<Impl[K]>>>)(...args);
  };

/* ── 읽기 ───────────────────────────────────────────────── */
export const get_viewer = call("get_viewer");
export const get_home = call("get_home");
export const list_boards = call("list_boards");
export const get_board = call("get_board");
export const list_posts = call("list_posts");
export const get_post = call("get_post");
export const list_comments = call("list_comments");
export const trash_list = call("trash_list");
export const calendar_list = call("calendar_list");
export const dday_list = call("dday_list");
export const file_url = call("file_url");
export const file_original = call("file_original");
export const list_album_photos = call("list_album_photos");
/** 테마 목록(누구나 · F5) */
export const list_themes = call("list_themes");

/* ── 쓰기 · 확인 ────────────────────────────────────────── */
export const post_unlock = call("post_unlock");
export const post_create = call("post_create");
export const post_update = call("post_update");
export const post_trash = call("post_trash");
export const trash_restore = call("trash_restore");
export const trash_purge = call("trash_purge");
export const comment_create = call("comment_create");
export const comment_delete = call("comment_delete");
/** 내 댓글 고치기(F7) */
export const comment_update = call("comment_update");
/** 연관 포스트 찾는 창 — 내가 읽을 수 있는 포스팅 글을 제목으로(F7) */
export const find_posts = call("find_posts");
/** 앨범(F8): 사진 여러 장 올리기(한 묶음으로 · 하나라도 안 되면 통째로 안 올림) · 쓴 사람의 태그 · 설명 · 공개 범위 · 미리보기 영역 고치기 · 편집 모드의 태그 붙이기(내 사진에만) */
export const album_upload = call("album_upload");
export const album_update = call("album_update");
export const album_tag_add = call("album_tag_add");
/** 메모(F9): 타래의 낱장들 · 새 메모(첫 메모와 같이) · 타래 고치기(시작한 사람만 — 제목 · 태그 · 공개 범위 · 고정 · 상태) · 잇기 · 낱장 고치기(쓴 사람만) · 낱장 지우기(휴지통으로) */
export const list_memo_entries = call("list_memo_entries");
export const memo_create = call("memo_create");
export const memo_update = call("memo_update");
export const memo_append = call("memo_append");
export const memo_entry_update = call("memo_entry_update");
export const memo_entry_delete = call("memo_entry_delete");
/** 메모 타래를 여기까지 봤어요(백엔드 B7 — "새 N"을 사람마다 · 승인된 사람만) */
export const memo_seen = call("memo_seen");
/** 투두 / 위시(F9): 새 항목 · 고치기(쓸 수 있는 사람이면 남의 항목도) · 체크 / 체크 풀기(여러 개 한 번에) — 지우기는 post_trash */
export const todo_add = call("todo_add");
export const todo_update = call("todo_update");
export const todo_check = call("todo_check");
/**
 * 프로필(F10): 올리기 · 고치기(쓴 사람만 — 쓰기 화면과 보기 화면의 바로 고치기) · [태그 바꾸기](내 카드에만) ·
 * [앞으로 / 뒤로 옮기기] · 목록 글꼴(주인 · [게시판 설정]만) · 다른 버전 고르는 창(내 카드만 — D7 10장 ①)
 */
export const card_create = call("card_create");
export const card_update = call("card_update");
export const card_tags = call("card_tags");
export const card_move = call("card_move");
export const card_list_font = call("card_list_font");
export const board_look = call("board_look");
export const board_admin_list = call("board_admin_list");
export const board_create = call("board_create");
export const link_create = call("link_create");
export const board_update = call("board_update");
export const board_order = call("board_order");
export const board_delete = call("board_delete");
export const link_delete = call("link_delete");
export const find_cards = call("find_cards");
/** 페어(F11): [새 페어](이름 + 페어틀 테마 → 바로 목록에) · 바로 편집 · 페어틀 편집의 저절로 저장(쓴 사람만) */
export const pair_create = call("pair_create");
export const pair_update = call("pair_update");
/** TRPG 세션(F13) — 등록 · 편집 창 */
export const session_create = call("session_create");
export const session_update = call("session_update");
/**
 * TRPG 백업 로그(F14): 로그 보기(그 세션을 읽을 수 있는 사람 · 나오는 화자만) · 기억해 둔 화자(그 게시판에 쓸 수 있는 사람) ·
 * 가져오기 · 로그 편집(쓴 사람만 — 시작 → 줄 나눠 보내기 → 끝내기에서 통째로 바꿈 · D8 7-5)
 */
export const get_log = call("get_log");
/** 로그 묶음 나눠 받기(백엔드 B9 · 24 문서 8장 ⑤) — get_log이 준 판 · 묶음 이름으로 */
export const get_log_parts = call("get_log_parts");
export const log_speakers_known = call("log_speakers_known");
export const log_style_mine = call("log_style_mine");
export const log_import_begin = call("log_import_begin");
export const log_import_part = call("log_import_part");
export const log_import_finish = call("log_import_finish");
/** 리플레이북 설정 묶음(F15 · D3 5-4) — 본인만 읽고 써요(이름 붙여 저장 · 같은 이름이면 덮어씀 · 지우기) */
export const book_presets_mine = call("book_presets_mine");
export const book_preset_save = call("book_preset_save");
export const book_preset_delete = call("book_preset_delete");
export const draft_get = call("draft_get");
export const draft_save = call("draft_save");
export const draft_discard = call("draft_discard");
/** 사진 올리기 세 걸음(D8 3-2): 자리 받기 → 저장소에 바로 올리기 → 서버가 확인 */
export const upload_begin = call("upload_begin");
export const put_file = call("put_file");
export const upload_finish = call("upload_finish");
export const upload_cancel = call("upload_cancel");
/** 대표 테마 바꾸기 · 테마 고치기(주인 · "테마 · 꾸미기"를 맡은 공동 작성자) · 홈 설정 고치기(주인 · "홈 정보"를 맡은 공동 작성자) */
export const theme_set_main = call("theme_set_main");
export const theme_update = call("theme_update");
export const theme_copy = call("theme_copy");
export const theme_export = call("theme_export");
export const theme_import = call("theme_import");
export const theme_delete = call("theme_delete");
/** 배너창의 배너 목록 · 내 배너(F18 ② — 주인 · "테마 · 꾸미기"를 맡은 공동 작성자 · 모든 테마가 같이) */
export const link_banner_create = call("link_banner_create");
export const link_banner_update = call("link_banner_update");
export const link_banner_move = call("link_banner_move");
export const link_banner_delete = call("link_banner_delete");
export const my_banner_set = call("my_banner_set");
/* 붙인 스티커(F19 · 테마마다) */
export const placed_sticker_list = call("placed_sticker_list");
export const placed_sticker_add = call("placed_sticker_add");
export const placed_sticker_update = call("placed_sticker_update");
export const placed_sticker_order = call("placed_sticker_order");
export const placed_sticker_remove = call("placed_sticker_remove");
export const placed_sticker_clear = call("placed_sticker_clear");
export const home_update = call("home_update");

/* ── 계정 · 설치(F6) — 보는 사람이 바뀌는 문은 이 기기에 저장해 둔 화면 · 자료를 지워요(X1-80) ── */
export const my_application = call("my_application");
export const install_state = call("install_state");
export const setup_unlock = call("setup_unlock");
export const reset_check = call("reset_check");

/** 로그인 — 되면 그 사람으로 바뀌어요(앞 사람의 자료 캐시 · 이 기기의 사람마다의 것을 지움) */
export async function sign_in(...a: Parameters<Impl["sign_in"]>) {
  const res = await call("sign_in")(...a);
  if (res.ok) notifySessionChanged(true);
  return res;
}

/** 가입 신청 — 되면 승인 대기로 로그인돼요 */
export async function join_apply(...a: Parameters<Impl["join_apply"]>) {
  const res = await call("join_apply")(...a);
  if (res.ok) notifySessionChanged(true);
  return res;
}

/** 다시 정하기 ② — 바꾸면 그 사람의 모든 기기가 로그아웃돼요(이 기기가 그 사람이었으면 이 기기도) */
export async function reset_set(...a: Parameters<Impl["reset_set"]>) {
  const res = await call("reset_set")(...a);
  if (res.ok) notifySessionChanged(true);
  return res;
}

/** 설치 ③ 주인 계정 만들기 — 되면 주인으로 로그인돼요 */
export async function setup_create(...a: Parameters<Impl["setup_create"]>) {
  const res = await call("setup_create")(...a);
  if (res.ok) notifySessionChanged(true);
  return res;
}

/** 로그아웃 — 문에 알린 뒤(이 기기의 기기 알림 줄도 지워요 — D8 4-5) 이 기기에 저장해 둔 화면 · 자료를 지워요(X1-80) */
export async function sign_out(): Promise<void> {
  await call("sign_out")(deviceEndpoint());
  dropLink();
  notifySessionChanged(true);
}

/** 가입 신청 취소(승인 대기) — 계정이 지워지고 로그아웃돼요. 이 기기에 저장해 둔 것도 지워요(X1-80) */
export async function join_cancel() {
  const res = await call("join_cancel")();
  if (res.ok) dropLink();
  if (res.ok) notifySessionChanged(true);
  return res;
}

/* ── 위젯 · 위젯 서랍(F16) ───────────────────────────────── */
/** 그 테마의 위젯 — 누구나(꺼낸 것만 · 가리키는 칸은 뺌) · 주인 쪽은 넣어 둔 것까지(X1-07) */
export const list_widgets = call("list_widgets");
/** 서랍(주인 · "테마 · 꾸미기"를 맡은 공동 작성자): 지난 배치 · 다른 테마의 위젯 · 새 위젯 · 복제 · 이름 · 레이아웃 · 색 · 배치 저장 · 지우기 */
export const layout_history_list = call("layout_history_list");
export const list_other_widgets = call("list_other_widgets");
export const widget_create = call("widget_create");
export const widget_copy = call("widget_copy");
export const widget_update = call("widget_update");
export const widget_colors_all = call("widget_colors_all");
export const widget_layout_save = call("widget_layout_save");
export const widget_trash = call("widget_trash");
/** 컬러 세트(모든 위젯 · 모든 테마가 같이 씀) */
export const color_sets_list = call("color_sets_list");
export const color_set_save = call("color_set_save");
export const color_set_delete = call("color_set_delete");
/** 폴더 아이콘(아이콘 꾸미기) */
export const board_icon = call("board_icon");
/* 위젯 안의 내용 · 디데이 · 손님에게 보이기(F17) */
export const widget_cfg = call("widget_cfg");
export const dday_create = call("dday_create");
export const dday_update = call("dday_update");
export const dday_delete = call("dday_delete");
export const guest_show_set = call("guest_show_set");
/* 캘린더 · 스티커 보관함(F17 ②) */
export const calendar_month = call("calendar_month");
export const calendar_sticker_days = call("calendar_sticker_days");
export const calendar_event_create = call("calendar_event_create");
export const calendar_event_update = call("calendar_event_update");
export const calendar_event_delete = call("calendar_event_delete");
export const calendar_color_set = call("calendar_color_set");
export const calendar_sticker_set = call("calendar_sticker_set");
export const calendar_sticker_look = call("calendar_sticker_look");
export const calendar_memo_set = call("calendar_memo_set");
export const sticker_list = call("sticker_list");
export const sticker_add = call("sticker_add");
export const sticker_delete = call("sticker_delete");

/* ── 제어판 › 멤버(F21 ①) — 멤버 관리 · 가입 승인 · 가입 방식 · 맡기기(주인만) ── */
export const member_list = call("member_list");
export const member_role = call("member_role");
export const member_kick = call("member_kick");
export const member_reset_code = call("member_reset_code");
export const join_pending_list = call("join_pending_list");
export const join_decide = call("join_decide");
export const join_config_get = call("join_config_get");
export const join_config_set = call("join_config_set");
export const invite_create = call("invite_create");
export const invite_delete = call("invite_delete");
export const delegate_get = call("delegate_get");
export const delegate_set = call("delegate_set");
/** 관리 기록(주인만 · 백엔드 B3) — 제어판 › 휴지통 · 백업 › [백업] 탭 */
export const audit_list = call("audit_list");
/** 내 정보(본인만) · 닉네임 · 비밀번호 바꾸기 */
export const my_account = call("my_account");
export const account_nickname = call("account_nickname");
export const account_password = call("account_password");

/** 탈퇴 — 계정이 지워지고 로그아웃돼요. 이 기기에 저장해 둔 것도 지워요(X1-80) */
export async function account_leave(...a: Parameters<Impl["account_leave"]>) {
  const res = await call("account_leave")(...a);
  if (res.ok) dropLink();
  if (res.ok) notifySessionChanged(true);
  return res;
}

export type * from "./types";

/**
 * 제어판 › 휴지통 · 백업 · 버전 · 공지(F21 ②): 휴지통 비우기(trash.empty — 보이는 것만 · 공동 작성자에게 게시판 줄은 남음) ·
 * 백업 탭(backup.*) — 상태 · 알림 스위치 · 파일 만들기 · 가져오기 전 요약 · 가져오기(더하기 / 바꾸기) · 직전 백업 요약 · 되돌리기 ·
 * 버전 · 공지 · 연결 점검(admin.misc) · 홈 첫 화면의 보안 공지 띠(주인에게만)
 */
export const trash_empty = call("trash_empty");
export const backup_status = call("backup_status");
export const backup_remind_set = call("backup_remind_set");
export const backup_make = call("backup_make");
export const backup_preview = call("backup_preview");
export const backup_import = call("backup_import");
export const backup_restore_preview = call("backup_restore_preview");
export const backup_restore = call("backup_restore");
export const version_info = call("version_info");
export const notice_list = call("notice_list");
export const notice_band = call("notice_band");
export const notice_read = call("notice_read");
export const health_check = call("health_check");

/**
 * 알림(F22 · D4 9장 · D8 4장): 알림 창(내 것만 · 새 것이 위 · 쪽마다) · 종 모양의 숫자 · [읽음] · [모두 읽음] ·
 * 알림 설정(종류 · 받는 방법 · 방해 금지 — 본인만) · 이 기기에서 기기 알림 받기 / 끄기(로그인 유지로 들어온 사람만 — X1-14)
 */
export const notify_list = call("notify_list");
export const notify_count = call("notify_count");
export const notify_read = call("notify_read");
export const notify_prefs_get = call("notify_prefs_get");
export const notify_prefs_set = call("notify_prefs_set");
export const push_device_add = call("push_device_add");
export const push_device_remove = call("push_device_remove");
/** 시험 알림 보내기(제어판 › 버전 · 공지 › 연결 점검 · 주인만 — 2026-12-27) */
export const push_test = call("push_test");
