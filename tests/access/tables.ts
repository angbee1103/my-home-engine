import type { TableEntry, TablePlan } from "./types";

/**
 * DB의 모든 표 — 정답지에 없는 표가 DB에 있으면 시험이 떨어져요(D7 L2 "이 문서에 없는 표 0").
 * 새 표를 만들 때는 변경 파일보다 여기에 먼저 적어요.
 *
 * - direct: 바깥 열쇠로 직접 읽는 길 — V1은 전부 false(D10 2장 ④).
 * - inner: 서버가 "그 사람으로 내려가서" 읽는 표(읽기 규칙이 있어요). false = 서버 그대로만(아무도 못 읽는 자리).
 */
export const TABLES: TableEntry[] = [
  { name: "app.schema_migrations", readers: "아무도(서버의 변경 실행기만) — D7 B9", direct: false, inner: false, since: "B0" },
  { name: "app.home_public", readers: "누구나(로그인 · 가입 화면이 써요) — 홈이 준비됐을 때만(X1-08)", direct: false, inner: true, since: "B1" },
  { name: "app.home_private", readers: "주인만. 공동 작성자는 '내가 맡은 것'만 서버가 알려 줘요(D7 B8)", direct: false, inner: true, since: "B1" },
  { name: "app.home_secrets", readers: "아무도(주인 포함 — 서버만: 세는 열쇠에 섞는 값 · 백업 도장 열쇠 · 푸시 열쇠) — D8 17장 S11", direct: false, inner: false, since: "B1" },
  { name: "app.members", readers: "본인은 자기 줄 · 주인은 전부 · '멤버 관리' = 승인된 사람 · '가입 승인' = 승인 대기 줄(D7 B1 · B3 · B4)", direct: false, inner: true, since: "B1" },
  { name: "app.invite_codes", readers: "주인 · '가입 방식'을 맡은 공동 작성자(D7 B4)", direct: false, inner: true, since: "B1" },
  { name: "app.reset_codes", readers: "아무도(주인 포함 — 서버만 견줘요) — D7 B9", direct: false, inner: false, since: "B1" },
  { name: "app.rate_counters", readers: "아무도(서버만) — D7 B9", direct: false, inner: false, since: "B1" },
  { name: "app.audit_log", readers: "주인만(D7 B8 · I5)", direct: false, inner: true, since: "B1" },
  { name: "app.member_secrets", readers: "아무도(주인 포함 — 계정 비밀번호의 지문 · 서버만 견줘요) — D7 B9 · B11", direct: false, inner: false, since: "B2" },
  { name: "app.sessions", readers: "아무도(주인 포함 — 로그인 표시의 지문 · 서버만) — D10 2장 ①", direct: false, inner: false, since: "B2" },
  { name: "app.boards", readers: "볼 수 있는 게시판 · 바깥 링크는 누구나(D3 5-1 · D7 C1 · C2). 못 보는 게시판은 '있다'만 정해진 칸 함수(board_gate)로", direct: false, inner: true, since: "B4" },
  { name: "app.posts", readers: "D3 8-2의 차례 1 ~ 6(통과표 포함). 잠금 줄 · 문 앞은 정해진 칸 함수(post_locks · post_gate)로만(D7 C · D)", direct: false, inner: true, since: "B4" },
  { name: "app.post_secrets", readers: "아무도(주인 포함 — 글 비밀번호의 지문 · 판 번호 · 서버만 견줘요) — D7 B9-d · C5", direct: false, inner: false, since: "B4" },
  { name: "app.post_passes", readers: "아무도(비밀번호를 푼 브라우저의 통과표 — 읽기 규칙 함수만 봐요) — X1-13 · D7 C6 · C16", direct: false, inner: false, since: "B4" },
  { name: "app.post_links", readers: "양쪽 글을 둘 다 읽을 수 있는 사람(D7 G7)", direct: false, inner: true, since: "B4" },
  { name: "app.comments", readers: "그 글을 읽을 수 있는 사람 · 지우지 않은 것(D7 C4 · C5) — 쓰는 문은 B6", direct: false, inner: true, since: "B4" },
  { name: "app.memo_entries", readers: "그 타래를 읽을 수 있는 사람 · 지우지 않은 것 — 쓰는 문은 B7", direct: false, inner: true, since: "B4" },
  { name: "app.files", readers: "글 사진 = 그 글을 읽을 수 있는 사람 · 안 붙은 것 · 쓰던 글의 것 = 올린 본인만(X1-15) · 꾸밈 = 누구나 · 디데이 = 멤버부터(손님에게 보이기를 켜면 누구나) · 얼굴 = 그 게시판에 쓸 수 있는 사람 · 올리는 중 = 아무도. 주소는 서버가 이 규칙으로 읽은 뒤에만(D7 G1 · S5)", direct: false, inner: true, since: "B5" },
  { name: "app.drafts", readers: "본인만(주인 포함 남의 것 0 — 쓰던 글 · 고치던 내용 · D7 E8). 손님 쪽 · 나간 사람은 0", direct: false, inner: true, since: "B6" },
  { name: "app.memo_seen", readers: "본인만(메모 타래를 어디까지 봤나 — '새 N' · 주인 포함 남의 줄 0 · Z22). 손님 쪽 · 나간 사람은 0", direct: false, inner: true, since: "B7" },
  { name: "app.log_heads", readers: "그 세션을 읽을 수 있는 사람(로그의 목차 · 나오는 화자 이름 · 판 — 글 표의 규칙을 그대로 · D7 G8-log)", direct: false, inner: true, since: "B9" },
  { name: "app.log_chunks", readers: "그 세션을 읽을 수 있는 사람(로그 줄의 묶음 — 글 표의 규칙을 그대로 · 못 읽는 · 안 푼 비밀번호 · 지운 세션은 0줄 · D7 G8-log)", direct: false, inner: true, since: "B9" },
  { name: "app.log_speakers", readers: "세션의 화자 = 그 세션을 읽을 수 있는 사람 · 기억한 화자 = 그 게시판에 쓸 수 있는 사람(D7 9장 1번 · G9)", direct: false, inner: true, since: "B9" },
  { name: "app.log_styles", readers: "본인만(기억한 로그 글 모양 — 주인 포함 남의 줄 0 · G20). 손님 쪽 · 나간 사람은 0", direct: false, inner: true, since: "B9" },
  { name: "app.book_presets", readers: "본인만(리플레이북 설정 묶음 — 주인 포함 남의 줄 0 · G11-book). 손님 쪽 · 나간 사람은 0", direct: false, inner: true, since: "B9" },
  { name: "app.log_imports", readers: "아무도(보내는 중인 가져오기 — 표시 글자의 지문만 · 서버만)", direct: false, inner: false, since: "B9" },
  { name: "app.log_import_parts", readers: "아무도(보내는 중인 가져오기의 줄 조각 · 서버만)", direct: false, inner: false, since: "B9" },
  { name: "app.themes", readers: "누구나(손님도 테마를 구경해요 — 숨길 칸을 두지 않아요 · 그림은 꾸밈 그림 번호뿐) — 홈이 준비됐을 때만", direct: false, inner: true, since: "B10" },
  { name: "app.widgets", readers: "표를 직접은 주인 · '테마 · 꾸미기'를 맡은 공동 작성자만(넣어 둔 것 · 지운 것 포함 · D7 G10 · G14). 그 밖의 사람은 서버가 꺼낸 위젯만 GUEST_CFG로 걸러 줘요(list_widgets — X1-07 · D9 5-1 3번)", direct: false, inner: true, since: "B10" },
  { name: "app.layout_history", readers: "주인 · '테마 · 꾸미기'를 맡은 공동 작성자(지난 배치 — D7 G10)", direct: false, inner: true, since: "B10" },
  { name: "app.color_sets", readers: "주인 · '테마 · 꾸미기'를 맡은 공동 작성자(컬러 세트 — D7 G10)", direct: false, inner: true, since: "B10" },
  { name: "app.calendar_events", readers: "멤버부터 · '손님에게 일정 보이기'를 켜면 누구나(D7 H1 ~ H5). 만든 사람 칸(made_by)은 어느 문도 안 내려 줘요(H12)", direct: false, inner: true, since: "B11" },
  { name: "app.calendar_colors", readers: "누구나(색 넷 — 손님도 달력의 색은 봐요). 색 이름은 일정을 볼 수 있는 사람에게만 문이 줘요(D10-B1 2-3)", direct: false, inner: true, since: "B11" },
  { name: "app.calendar_stickers", readers: "일정과 같음(멤버부터 · '손님에게 일정 보이기'를 켜면 누구나)", direct: false, inner: true, since: "B11" },
  { name: "app.calendar_memos", readers: "일정과 같음(플래너의 이달 메모 — D7 H7 · 10장 ②). 고친 사람 칸은 어느 문도 안 내려 줘요", direct: false, inner: true, since: "B11" },
  { name: "app.ddays", readers: "멤버부터 · '손님에게 D-day 보이기'를 켜면 누구나(D7 H1 ~ H5)", direct: false, inner: true, since: "B11" },
  { name: "app.stickers", readers: "누구나 — 단 앨범 글 사진으로 만든 스티커는 그 글을 읽을 수 있는 사람에게만(읽기 규칙 app.sticker_ok · D7 G21)", direct: false, inner: true, since: "B12" },
  { name: "app.placed_stickers", readers: "그 스티커를 읽을 수 있는 사람(테마마다 붙인 자리 · 보관함 표의 규칙이 같이 걸러요 · G21)", direct: false, inner: true, since: "B12" },
  { name: "app.link_banners", readers: "누구나(배너창의 배너 목록 — 그림은 직접 올린 꾸밈 그림만 받아요 · D3 8-3)", direct: false, inner: true, since: "B12" },
  { name: "app.notifications", readers: "받는 본인만(주인도 남의 것은 못 봐요 · 손님 쪽 0 — D7 G11). 제목 · 내용 · 닉네임은 적지 않고 볼 때마다 문이 그때의 권한으로 채워요(G12 · G15)", direct: false, inner: true, since: "B13" },
  { name: "app.notify_prefs", readers: "본인만(알림 종류 · 사이트 안 · 방해 금지 — G11). 방해 금지 동안 세어 둔 수(held)도 본인 줄에만", direct: false, inner: true, since: "B13" },
  { name: "app.push_devices", readers: "본인만(이 기기가 켜져 있나 · 켠 기기 수 — G11). 보낼 때는 서버 그대로 읽어요 · 로그인 줄에 매어 둬서 로그아웃 · 비밀번호 바꿈 · 내보내짐이면 같이 지워져요(S9)", direct: false, inner: true, since: "B13" },
  { name: "app.job_state", readers: "아무도(주인 포함 — 서버만: 날마다 도는 일이 어디까지 했나 · 잠금 · 읽어 둔 공지 파일 · 저장 공간 크기) — D8 6장 · S19", direct: false, inner: false, since: "B14" },
  { name: "app.notice_reads", readers: "본인만(주인 · 공동 작성자 — 공지를 보는 사람. 주인도 남의 줄 0) — D8 7-3", direct: false, inner: true, since: "B14" },
  { name: "app.backup_log", readers: "주인 · '백업 · 휴지통 비우기'를 맡은 공동 작성자(D2 3-3 backup.log) — 멤버 · 손님 쪽 0줄", direct: false, inner: true, since: "B15" },
  { name: "app.auto_backups", readers: "주인 · '백업 · 휴지통 비우기'(언제 · 왜 · 크기만 — 내용은 저장소의 비공개 통 · 어떤 문으로도 안 나감 · D7 S11)", direct: false, inner: true, since: "B15" },
  { name: "app.files_gone", readers: "아무도(주인 포함 — 서버만: '바꾸기 · 되돌리기'로 표에서 빠진 파일을 TRASH_DAYS까지 남겨 두는 목록 · D8 6-1 5번 · Z46)", direct: false, inner: false, since: "B15" },
];

/**
 * 만들 표 전부의 계획(B1 "표 전체 대조표"의 코드 판 — 글은 프로젝트 문서 design/D10-B1-tables.md).
 * D3의 서른 개 + 프론트엔드가 더한 표(D9 4장) + 백엔드에서 생긴 자리(D8 · D10). 세계형(V2) 표는 여기에 없어요.
 *
 * 묶음이 표를 만들 때: 이 줄의 이름 · 읽는 사람 · 읽는 길을 따르고, 달라지면 이 줄부터 고쳐요(까닭은 D10에).
 */
export const TABLE_PLAN: TablePlan[] = [
  // ── 사람과 홈 ──
  { name: "schema_migrations", bundle: "B0", readers: "아무도", read: "server", backup: "out", trash: false },
  { name: "home_public", bundle: "B1", readers: "누구나", read: "inner", backup: "part", trash: false },
  { name: "home_private", bundle: "B1", readers: "주인", read: "inner", backup: "out", trash: false },
  { name: "home_secrets", bundle: "B1", readers: "아무도", read: "server", backup: "out", trash: false },
  { name: "members", bundle: "B1", readers: "본인 줄 · 주인 · 맡은 공동 작성자(정해진 줄)", read: "inner", backup: "part", trash: false },
  { name: "invite_codes", bundle: "B1", readers: "주인 · '가입 방식'", read: "inner", backup: "out", trash: false },
  { name: "reset_codes", bundle: "B1", readers: "아무도", read: "server", backup: "out", trash: false },
  { name: "rate_counters", bundle: "B1", readers: "아무도", read: "server", backup: "out", trash: false },
  { name: "audit_log", bundle: "B1", readers: "주인", read: "inner", backup: "out", trash: false },
  { name: "member_secrets", bundle: "B2", readers: "아무도(계정 비밀번호 — 되돌려 읽을 수 없는 모양)", read: "server", backup: "out", trash: false },
  { name: "sessions", bundle: "B2", readers: "아무도(로그인 표시의 지문 — 서버만)", read: "server", backup: "out", trash: false },
  // ── 게시판과 글 ──
  { name: "boards", bundle: "B4", readers: "그 게시판을 볼 수 있는 사람 · 바깥 링크 줄은 누구나. 휴지통 줄은 서버 그대로(휴지통 문이 can()으로)", read: "mixed", backup: "in", trash: true },
  { name: "posts", bundle: "B4", readers: "D3 8-2의 차례 1 ~ 6(비밀번호를 푼 글도 통과표로 규칙 안에서). 잠금 줄 · 문 앞은 정해진 칸 함수 · 휴지통은 서버 그대로", read: "mixed", backup: "in", trash: true },
  { name: "post_secrets", bundle: "B4", readers: "아무도(글 비밀번호의 지문 · 판 번호)", read: "server", backup: "in", trash: false },
  { name: "post_links", bundle: "B4", readers: "양쪽 글을 둘 다 읽을 수 있는 사람(D7 G7)", read: "inner", backup: "in", trash: false },
  { name: "post_passes", bundle: "B4", readers: "아무도(비밀번호를 푼 브라우저의 통과표 — 쿠키 글자의 지문 · 판 번호 · 끝나는 때. 서버 자리 — D10-B4)", read: "server", backup: "out", trash: false },
  { name: "files", bundle: "B5", readers: "붙은 것을 볼 수 있는 사람 · 안 붙은 것 · 쓰던 글의 것은 올린 본인만(X1-15). 주소는 서버가 권한을 본 뒤에만 — B5에서 '서버 그대로 + can()' 대신 '그 사람으로 내려가서'로 정함(D10-B5 66: 붙은 곳마다의 규칙을 DB에도 한 벌 — 문이 조건을 빠뜨려도 못 볼 사진 줄은 안 나와요)", read: "inner", backup: "in", trash: false },
  { name: "comments", bundle: "B4", readers: "그 글을 읽을 수 있는 사람(안 푼 비밀번호 글 · 잠금 줄만 보는 사람은 0) — 표는 B4(목록의 댓글 수) · 쓰는 문 · 휴지통은 B6", read: "mixed", backup: "in", trash: true },
  { name: "drafts", bundle: "B6", readers: "본인만(주인도 못 봄)", read: "inner", backup: "out", trash: false },
  { name: "memo_entries", bundle: "B4", readers: "그 타래를 읽을 수 있는 사람 — 표는 B4(목록의 낱장 수) · 쓰는 문은 B7", read: "mixed", backup: "in", trash: true },
  { name: "memo_seen", bundle: "B7", readers: "본인만(메모 타래를 어디까지 봤나 — 25 문서 3장 · B7에서 이름 확정 · 처음 값 = 승인한 때)", read: "inner", backup: "out", trash: false },
  { name: "log_lines", bundle: "B9", readers: "그 세션을 읽을 수 있는 사람(가짜 자료의 줄마다 표 — 서버는 묶음으로 저장: log_heads · log_chunks · 24 문서 8장 ⑤ · D10-B9)", read: "inner", backup: "in", trash: false, as: ["log_heads", "log_chunks"] },
  { name: "log_heads", bundle: "B9", readers: "그 세션을 읽을 수 있는 사람(목차 · 나오는 화자 이름 · 판 · 줄 수 — 글 표의 규칙을 그대로 물어요)", read: "inner", backup: "in", trash: false },
  { name: "log_chunks", bundle: "B9", readers: "그 세션을 읽을 수 있는 사람(줄 LOG_CHUNK.lines개 안팎의 묶음 · 메인과 잡담 따로 — 글 표의 규칙을 그대로 물어요)", read: "inner", backup: "in", trash: false },
  { name: "log_imports", bundle: "B9", readers: "아무도(보내는 중인 가져오기 — 표시 글자의 지문 · 쓴 사람 · 세션 · 줄 수 · 끝나는 때. 서버 자리)", read: "server", backup: "out", trash: false },
  { name: "log_import_parts", bundle: "B9", readers: "아무도(보내는 중인 가져오기의 줄 조각 — 끝내기에서 묶음으로 바뀌고 지워져요. 서버 자리)", read: "server", backup: "out", trash: false },
  { name: "log_speakers", bundle: "B9", readers: "세션의 화자 = 그 로그를 읽는 사람 · 기억한 화자 = 그 게시판에 쓸 수 있는 사람(D7 9장 1번)", read: "inner", backup: "in", trash: false },
  { name: "log_styles", bundle: "B9", readers: "본인만", read: "inner", backup: "out", trash: false },
  { name: "book_presets", bundle: "B9", readers: "본인만", read: "inner", backup: "out", trash: false },
  // ── 꾸미기 ──
  { name: "themes", bundle: "B10", readers: "누구나", read: "inner", backup: "in", trash: false },
  { name: "widgets", bundle: "B10", readers: "주인 · '테마 · 꾸미기'만 표를 읽고, 그 밖은 서버가 걸러 준 것만(X1-07 · GUEST_CFG)", read: "mixed", backup: "in", trash: true },
  { name: "layout_history", bundle: "B10", readers: "주인 · '테마 · 꾸미기'", read: "inner", backup: "out", trash: false },
  { name: "color_sets", bundle: "B10", readers: "주인 · '테마 · 꾸미기'", read: "inner", backup: "in", trash: false },
  { name: "calendar_events", bundle: "B11", readers: "멤버부터 · '손님에게 캘린더 보이기'를 켜면 누구나(만든 사람 칸은 안 내려 줌)", read: "inner", backup: "in", trash: false },
  { name: "calendar_colors", bundle: "B11", readers: "색은 누구나 · 이름은 일정과 같음", read: "inner", backup: "in", trash: false },
  { name: "calendar_stickers", bundle: "B11", readers: "일정과 같음", read: "inner", backup: "in", trash: false },
  { name: "calendar_memos", bundle: "B11", readers: "일정과 같음(D7 10장 ②)", read: "inner", backup: "in", trash: false },
  { name: "ddays", bundle: "B11", readers: "멤버부터 · '손님에게 D-day 보이기'를 켜면 누구나", read: "inner", backup: "in", trash: false },
  // B12: 계획은 "mixed(문이 거름)"였는데, 앨범 글 스티커를 거르는 조건을 읽기 규칙에 넣어서(app.sticker_ok) 표를 직접 읽어도 같은 답이에요 → inner(D10-B12)
  { name: "stickers", bundle: "B12", readers: "누구나(앨범 글 사진으로 만든 스티커는 그 글을 읽을 수 있는 사람만 — 읽기 규칙 app.sticker_ok가 거름)", read: "inner", backup: "in", trash: false },
  { name: "placed_stickers", bundle: "B12", readers: "그 스티커를 읽을 수 있는 사람(보관함 표의 규칙이 같이 거름)", read: "inner", backup: "in", trash: false },
  { name: "link_banners", bundle: "B12", readers: "누구나", read: "inner", backup: "in", trash: false },
  // ── 알림 · 운영 ──
  { name: "notifications", bundle: "B13", readers: "받는 본인만(주인도 남의 것은 못 봄)", read: "inner", backup: "out", trash: false },
  { name: "notify_prefs", bundle: "B13", readers: "본인만", read: "inner", backup: "out", trash: false },
  { name: "push_devices", bundle: "B13", readers: "본인만(보낼 때는 서버 그대로)", read: "inner", backup: "out", trash: false },
  { name: "job_state", bundle: "B14", readers: "아무도(날마다 도는 일이 어디까지 했나)", read: "server", backup: "out", trash: false },
  { name: "notice_reads", bundle: "B14", readers: "본인만", read: "inner", backup: "out", trash: false },
  { name: "backup_log", bundle: "B15", readers: "주인 · '백업 · 휴지통 비우기'", read: "inner", backup: "out", trash: false },
  { name: "auto_backups", bundle: "B15", readers: "주인 · '백업 · 휴지통 비우기'(언제 · 왜 · 크기만 — 내용은 아무도 못 받음)", read: "inner", backup: "out", trash: false },
  { name: "files_gone", bundle: "B15", readers: "아무도(바꾸기 · 되돌리기로 표에서 빠진 파일의 자리 — TRASH_DAYS 뒤 지움)", read: "server", backup: "out", trash: false },
];
