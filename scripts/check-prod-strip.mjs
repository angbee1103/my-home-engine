/**
 * 진짜 자료 빌드에 "만드는 동안만 쓰는 것"이 안 들어가는지 확인해요(23 문서 6장 ① · 10장 F).
 *
 * NEXT_PUBLIC_DATA_SOURCE=server로 다른 폴더(.next-server-check)에 빌드한 뒤,
 * 브라우저로 내려가는 파일(static) 안에서 아래 낱말을 찾아요. 하나라도 나오면 실패예요.
 *  - 보는 사람 바꾸기 도구의 글
 *  - 가짜 자료의 표식 낱말 · 가짜 사람 이름
 *  - 서버만 읽는 파일의 표식 낱말 · 서버 환경 값의 이름(백엔드 B0 — 서버 코드가 브라우저 파일에 섞이지 않았는지 · D7 L4)
 *  - 서버 안쪽의 이름(B1 — 안쪽 읽기 역할 · "지금 보는 사람" 값 · 서버만 읽는 자리의 이름 · B4 — 글 비밀 · 통과표 · 읽기 규칙의 알맹이 ·
 *    B5 — 저장소 열쇠 이름 · 서명 계산 · 파일 표 · 사진 다루기 · B6 — 쓰던 글 표 · 글과 댓글 넣기 · B7 — 메모의 본 곳 표 · 낱장 넣기)
 */
import { execSync } from "node:child_process";
import { readdirSync, readFileSync, statSync, rmSync } from "node:fs";
import { join } from "node:path";

const OUT = ".next-server-check";
const MARKERS = ["보는 사람 바꾸기", "가짜 자료 처음으로", "가짜 자료 들여다보기", "공통 부품 눌러 보기", "예시 처음으로", "목록 틀 눌러 보기", "그림과 글 눌러 보기", "이름표만 사진인 파일", "앱 틀 눌러 보기", "로그인과 문 눌러 보기", "포스팅 게시판 눌러 보기", "페어 게시판 눌러 보기", "세션 게시판 눌러 보기", "practice1234", "practice-setup-secret", "practice-backup-seal", "무료 DB 조건이 바뀌었어요", "화면 오류 흉내", "날마다 도는 일 지금 돌리기", "CANARY-", "밤송이", "솔방울", "v2-server-only-7c1e-b0", "POSTGRES_URL", "app_reader", "app.viewer_id", "rate_pepper", "SETUP_SECRET", "code_pepper", "vapid_private", "app.member_secrets", "app.sessions", "insert into app.audit_log", "pwchange", "app.post_secrets", "app.post_passes", "app.pass_key", "post_rule(", "post_locks(", "R2_SECRET_ACCESS_KEY", "R2_ACCESS_KEY_ID", "aws4_request", "app.files", "limitInputPixels", "upload_ip", "app.drafts", "drafts_spot", "insert into app.posts", "insert into app.comments", "app.memo_seen", "insert into app.memo_entries", "app.log_chunks", "app.log_imports", "app.log_import_parts", "app.book_presets", "app.widgets", "app.layout_history", "app.color_sets", "themes_rev", "themes_bump", "app.calendar_events", "app.calendar_memos", "app.ddays", "made_by", "app.stickers", "app.placed_stickers", "app.link_banners", "sticker_ok(", "set link_banner_id", "app.notifications", "app.notify_prefs", "app.push_devices", "aes128gcm", "app.job_state", "app.notice_reads", "CRON_SECRET", "NOTICE_FILE_URL_TEST", "app.backup_log", "app.auto_backups", "auto-backup/", "backup_key", "app.files_gone", "bk/in-", "jsonb_populate_recordset", "app.w_requests", "app.w_rooms", "app.w_characters", "app.w_char_drafts", "w_face_chars", "w_char_rules", "app.w_invites", "app.w_invite_claims", "w_claim_notes", "app.w_room_chars", "app.w_messages", "app.w_message_targets", "w_room_slots", "w_room_makers", "app.w_trades", "app.w_claims", "app.w_entries", "app.w_flag_defs", "app.w_flag_values", "app.w_counters", "app.w_runs", "app.w_message_gm", "app.w_world_state", "app.w_room_marks", "w_bgm_now", "app.w_timers", "app.w_endings", "w_day_now", "app.w_places", "app.w_place_links", "app.w_seen", "w_seen_rooms", "at_room", "app.w_favor", "app.w_shop_stock", "app.w_quests", "app.w_recipes", "app.w_crafting", "app.w_farm_slots", "app.w_facility_levels", "app.w_storage", "app.w_asks", "app.w_letters", "app.w_growth_log", "app.w_wake", "wake_key", "app.w_pets", "app.w_pairs", "app.w_spar_offers"];

rmSync(OUT, { recursive: true, force: true });
execSync("npx next build", {
  stdio: "inherit",
  env: { ...process.env, NEXT_PUBLIC_DATA_SOURCE: "server", NEXT_DIST_DIR: OUT },
});

function* files(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* files(p);
    else yield p;
  }
}

const found = [];
for (const f of files(join(OUT, "static"))) {
  const text = readFileSync(f, "utf8");
  for (const m of MARKERS) if (text.includes(m)) found.push(`${f} ← "${m}"`);
}
rmSync(OUT, { recursive: true, force: true });

if (found.length) {
  console.error("진짜 자료 빌드에 만드는 동안만 쓰는 것이 들어 있어요:\n" + found.join("\n"));
  process.exit(1);
}
console.log(`좋아요 — 진짜 자료 빌드의 브라우저 파일에 ${MARKERS.length}개 낱말이 하나도 없어요.`);
