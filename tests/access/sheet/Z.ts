import { CANARY_B1 } from "../../seed/people";
import type { Line } from "../types";

/** D10에서 더한 줄(백엔드에서 새로 생긴 자리 · 길) — 번호는 "Z"로 시작해요(D7 A ~ R · S · X와 안 겹치게) */
export const Z: Line[] = [
  {
    id: "Z1",
    who: "outside",
    action: "table.select",
    target: "table:*",
    via: ["rls"],
    expect: "rows0",
    say: "자료 길의 서버 열쇠(secret key · service_role)로도 안쪽 방의 표는 못 읽고 못 고침 — 서버는 그 열쇠를 쓰지 않아요",
    since: "B0",
  },
  {
    id: "Z2",
    who: "everyone",
    action: "route.app_icon",
    target: "route:/app-icon/*",
    via: ["meta"],
    expect: "ok",
    say: "홈 화면 앱 아이콘(/app-icon/…)은 누구나 받아요 — 빌드 때 그린 엔진 그림뿐이라 홈의 내용 · 사람 정보 0 · 정해 둔 셋 말고는 없음",
    since: "B0",
  },
  { id: "Z3", who: "everyone", action: "table.select", target: "table:*", via: ["rls"], expect: "rows0", say: "주인을 포함해 누구든, 바깥 열쇠로는 어느 표도 못 읽어요 — V1에는 표를 직접 읽는 길이 없어요(D10 2장 ④)", since: "B1" },
  { id: "Z4", who: "everyone", action: "table.write", target: "table:*", via: ["inner"], expect: "denied", say: "안쪽 읽기 역할로 내려간 거래에서는 어느 표에도 넣기 · 고치기 · 지우기를 못 해요(주인으로 내려가도)", since: "B1" },
  { id: "Z5", who: "everyone", action: "table.select", target: "table:app.home_secrets", via: ["rls", "inner"], expect: "rows0", leak: [CANARY_B1.secret], say: "주인을 포함해 누구든, 서버만 읽는 자리(비밀 값)는 0줄 — 안쪽 읽기 역할로도 못 읽어요", since: "B1" },
  { id: "Z6", who: "outside", action: "role.become", target: "role:app_reader", via: ["meta"], expect: "denied", say: "바깥 열쇠의 역할(브라우저 · 로그인한 사람 · 서버 열쇠)은 안쪽 읽기 역할로 갈아입을 수 없어요", since: "B1" },
  { id: "Z7", who: "left", action: "table.select", target: "table:*", via: ["inner"], expect: "rows0", say: "나간 사람 · 모르는 번호로 내려가면 손님만큼만(멤버 표 0줄 · 자기 줄도 없음 — 옛 로그인이 남아 있어도)", since: "B1" },
  { id: "Z8", who: "outside", action: "audit.tamper", target: "table:app.audit_log", via: ["meta"], expect: "denied", say: "관리 기록은 서버(DB 주인)도 고치거나 지우거나 비우지 못해요 — 오래된 줄을 정리하는 일만 표시를 켜고 지워요", since: "B1" },
  { id: "Z9", who: "everyone", action: "rule.same", target: "rule:board_view · post_vis", via: ["inner", "can"], expect: "ok", say: "역할 여섯 × 게시판 '볼 수 있는 사람' 셋 × 공개 범위 넷 × (내 글 / 남의 글): DB의 공통 잠금 함수와 화면의 can()이 같은 답", since: "B1" },
  { id: "Z10", who: ["co", "owner", "member1", "guest"], action: "rule.delegate", target: "rule:has_delegate", via: ["inner"], expect: "ok", say: "맡기기 스위치를 하나씩 켠 열 가지 경우: DB의 '맡았나' 함수가 공동 작성자에게 그 스위치만 · 주인은 늘 · 멤버와 손님은 아님", since: "B1" },
  { id: "Z11", who: ["member1", "guest"], action: "door.read_scope", target: "door:*", via: ["api"], expect: "own", say: "읽기 문은 '그 사람으로 내려가서' 돌아요 — 문이 조건 없이 표를 통째로 읽어도 자기 몫만 나오고, 그 거래에서는 쓸 수 없어요", since: "B1" },
  // ── B2: 로그인 표시 · 계정의 문 ──
  { id: "Z12", who: "member1", action: "sign_out", target: "cookie:로그인 표시", via: ["api"], expect: "denied", say: "로그아웃한 표시 · 시간이 지난 표시 · 지어낸 표시 · 다른 홈 쿠키 이름으로 부르면 손님의 답이고, 표시 그대로는 DB 어디에도 없어요(지문만)", since: "B2" },
  { id: "Z13", who: ["guest", "pending", "rejected", "member1", "co", "owner"], action: "get_viewer", target: "door:get_viewer", via: ["api", "fake"], expect: "own", say: "'지금 보는 사람'은 로그인 표시로만 정해져요 — 인자 · 머리말로 남의 번호를 보내도 무시 · 공동 작성자는 자기 맡기기만 · 거절됨은 승인 대기와 같은 권한", since: "B2" },
  { id: "Z14", who: ["guest", "pending", "rejected", "member1", "owner"], action: "my_application", target: "door:my_application", via: ["api", "fake"], expect: "own", say: "내 가입 신청은 승인 대기 · 거절된 본인만 받아요(손님 · 멤버 · 주인은 거절) — 남의 신청 · 가입 질문 답 0", since: "B2" },
  { id: "Z15", who: ["guest", "member1", "rejected", "pending"], action: "join_cancel", target: "door:join_cancel", via: ["api", "fake"], expect: "own", say: "신청 취소는 승인 대기 본인만(거절됨은 권한이 승인 대기와 같아서 자기 신청을 지울 수 있어요) — 손님 · 멤버는 거절 · 취소하면 그 계정 · 비밀번호 지문 · 로그인 표시가 다 지워지고 아이디 · 닉네임이 풀려요", since: "B2" },
  // ── B3: 관리 기록을 보는 문 ──
  { id: "Z16", who: ["guest", "pending", "member1", "world_only", "co", "owner"], action: "audit_list", target: "door:audit_list", via: ["api", "fake"], expect: "own", leak: [CANARY_B1.audit], say: "관리 기록을 보는 문(audit_list)은 주인만 — 공동 작성자(스위치를 다 맡아도) · 멤버 · 손님은 거절 · 받은 줄에 코드 · 비밀번호 · 접속한 곳 0", since: "B3" },
  // ── B5: 사진 · 파일(D10-B5) — 해 보는 일은 tests/db/files.test.ts ──
  { id: "Z17", who: ["guest", "pending", "rejected", "world_only", "member1"], action: "upload_begin", target: "door:upload_begin · upload_cancel", via: ["api", "fake"], expect: "denied", say: "올릴 자리 받기는 멤버부터(손님 · 승인 대기 · 거절됨 · 세계 전용 멤버는 거절) · 형식 · 크기를 먼저 봄 · 한 사람의 올리는 중 · 하루 개수 · 하루 양의 한도(X1-74) / 그만두기는 내 올리기만", since: "B5" },
  { id: "Z17-cancel", who: ["guest", "member2"], action: "upload_cancel", target: "upload:멤버 1의 올리기", via: ["api", "fake"], expect: "notfound", say: "남의 올리기 · 이미 마친 올리기를 그만두기 — 없음(지워지는 것 0)", since: "B5" },
  { id: "Z18", who: ["guest", "member1", "member2", "co", "owner"], action: "file_urls", target: "file:시험 자료의 그림 전부", via: ["api"], expect: "own", say: "그림 주소를 묶어 받는 문(file_urls — 서버에만 있는 문 · 화면은 file_url을 부르면 브라우저 쪽 문이 묶어 보내요): 칸마다 file_url 하나와 같은 답(못 읽는 칸은 빈칸) · 한 번에 FILE_URL_BATCH개까지", since: "B5" },
  { id: "Z19", who: "everyone", action: "file_url", target: "file:번호 모양이 아닌 것 · 올리는 중 · 임시 자리", via: ["api"], expect: "notfound", say: "주소를 내주는 자리는 서버가 파일 번호로 다시 조립한 사진 자리뿐(X1-02) — 번호 모양이 아니거나 올리는 중인 파일 · 임시 자리 · 그 밖의 자리는 서명 0", since: "B5" },
  // ── B7: 메모 "새 N"의 본 곳(사람마다 · 서버 칸 — 25 문서 3장 B7 조각) — 해 보는 일은 tests/db/writes2.test.ts · inner.test.ts ──
  { id: "Z21", who: ["guest", "pending", "rejected", "member1", "member2", "owner"], action: "memo_seen", target: "post:메모 타래의 본 곳", via: ["api", "fake"], expect: "own", say: "메모 타래를 어디까지 봤나(본 곳)는 승인된 사람마다 하나 — 손님 · 승인 대기 · 거절됨은 거절 · 못 읽는 타래는 없음 · 앞으로만 감(옛 때로 되돌릴 수 없고 마지막 낱장보다 앞서지 않음) · 처음 값은 승인한 때 · 남의 본 곳은 목록에 안 실림", since: "B7" },
  { id: "Z22", who: ["guest", "pending", "member2", "co", "owner"], action: "table.select", target: "table:app.memo_seen#member1", via: ["inner"], expect: "own", say: "표를 직접(그 사람으로 내려가서): 메모의 본 곳은 본인 줄만 — 주인도 남의 줄 0줄 · 손님 쪽은 0줄", since: "B7" },
  { id: "Z20", who: ["member1", "member2", "co", "owner"], action: "board_look", target: "board:꾸밈 뒷배경 사진", via: ["api", "fake"], expect: "own", say: "게시판 꾸밈의 새 사진(B4 문 · B5에서 열림): 내가 올린 떠도는 그림만 이 게시판의 꾸밈 그림으로 · 남이 올린 것 · 글 사진 · 다른 게시판의 꾸밈 · 영상 · 글꼴 거절 · 붙이면 공개 통으로 옮기고 바뀐 옛 그림은 지움", since: "B5" },
  // ── B8: 프로필 · 페어의 문을 누가 부를 수 있나(지난 기록 10장 S · T) — 해 보는 일은 tests/db/writes3.test.ts ──
  { id: "Z23", who: ["guest", "pending", "rejected", "world_only", "left"], action: "card_create", target: "door:card_create · card_update · card_tags · card_move · card_list_font", via: ["api", "fake"], expect: "denied", say: "손님 쪽 · 나간 사람: 새 카드 · 카드 고치기 · 태그 바꾸기 · 순서 옮기기 · 목록 글꼴 — 거절(아무것도 안 바뀜)", since: "B8" },
  { id: "Z23-edit", who: ["member2", "co", "owner"], action: "card_update", target: "post:멤버 1이 쓴 카드", via: ["api", "fake"], expect: "denied", say: "남이 쓴 카드의 이름 · 묶음 · 태그 · 공개 범위 · 로그 · 다른 버전 고치기 — 거절(주인 · 공동 작성자도) · 못 읽는 카드는 없음", since: "B8" },
  { id: "Z23-kind", who: "member1", action: "card_create", target: "post:카드의 그림 칸에 영상 · 글꼴 파일 · 남이 올린 그림", via: ["api", "fake"], expect: "denied", say: "카드의 그림 칸에는 그림 파일만(영상 · 글꼴 · 소리 파일은 거절) · 내가 올린 것 또는 이 카드의 것만(남이 올린 그림 번호를 끼우면 거절) — 쓰던 글 저장도 같음", since: "B8" },
  { id: "Z24", who: ["guest", "pending", "rejected", "world_only", "member1", "co", "owner"], action: "find_cards", target: "door:find_cards", via: ["api", "fake"], expect: "own", say: "다른 버전 고르는 창(find_cards)은 승인된 사람만 · 내가 쓴 카드만(휴지통 · 지금 카드 빼고) — 남의 카드 · 손님 쪽은 0", since: "B8" },
  { id: "Z25", who: ["guest", "pending", "rejected", "world_only", "left"], action: "pair_create", target: "door:pair_create · pair_update", via: ["api", "fake"], expect: "denied", say: "손님 쪽 · 나간 사람: 새 페어 · 페어 고치기 — 거절(아무것도 안 생김)", since: "B8" },
  { id: "Z25-edit", who: ["member2", "co", "owner"], action: "pair_update", target: "post:멤버 1이 만든 페어", via: ["api", "fake"], expect: "denied", say: "남이 만든 페어 고치기 — 거절(주인 · 공동 작성자도) · 못 읽는 페어는 없음", since: "B8" },
  { id: "Z25-kind", who: "member1", action: "pair_update", target: "post:페어의 그림 · 글꼴 · 영상 칸에 다른 종류 파일", via: ["api", "fake"], expect: "denied", say: "페어의 그림 칸에는 그림만 · 글꼴 칸에는 글꼴 파일만 · 영상 칸에는 영상 파일만 · 내가 올린 것 또는 이 페어의 것만 — 섞이면 통째로 거절", since: "B8" },
  // ── B9: TRPG 세션 · 로그 · 책 설정 묶음(D10-B9) — 해 보는 일은 tests/db/logs.test.ts ──
  { id: "Z26", who: ["guest", "pending", "member1", "member2", "co", "owner"], action: "get_log_parts", target: "post:세션 로그의 나머지 묶음", via: ["api", "fake"], expect: "own", say: "로그 묶음 나눠 받기는 get_log과 같은 사람(못 읽으면 없음 · 권한 없음 · 비밀번호) · 판이 다르면 '다시 불러와요'(막힘) · 모양이 틀린 이름 · 없는 묶음 · 한 번에 LOG_CHUNK.perCall개 넘게는 값이 틀림 · 두 문이 같은 묶음 · 같은 판", since: "B9" },
  { id: "Z27", who: ["guest", "pending", "rejected", "world_only", "left"], action: "session_create", target: "door:session_create · session_update · log_import_begin", via: ["api", "fake"], expect: "denied", say: "손님 쪽 · 나간 사람: 새 세션 · 세션 고치기 · 로그 가져오기 — 거절(아무것도 안 생김)", since: "B9" },
  { id: "Z27-kind", who: "member1", action: "session_update", target: "post:세션카드 그림 칸에 영상 · 글꼴 · 남이 올린 그림", via: ["api", "fake"], expect: "denied", say: "세션카드 그림 칸에는 그림 파일만(영상 · 글꼴은 거절) · 내가 올린 것 또는 이 세션의 것만 — 게시판보다 넓은 공개 범위도 거절", since: "B9" },
  { id: "Z28", who: ["guest", "pending", "rejected", "world_only", "member1", "co", "owner"], action: "log_style_mine", target: "board:세션 — 기억한 글 모양", via: ["api", "fake"], expect: "own", say: "기억한 로그 글 모양을 받는 문은 그 게시판에 쓸 수 있는 사람의 **자기 것만** — 손님 쪽은 거절 · 주인도 남의 것은 안 받음", since: "B9" },
  { id: "Z29", who: ["guest", "pending", "rejected", "world_only", "member2", "co", "owner"], action: "book_preset_save", target: "door:book_presets_mine · book_preset_save · book_preset_delete", via: ["api", "fake"], expect: "own", say: "리플레이북 설정 묶음은 승인된 멤버부터 자기 것만 — 손님 쪽 거절 · 남의 묶음 번호로 지우기는 없음(주인도) · 같은 이름이면 덮어씀 · BOOK_PRESETS.max개까지", since: "B9" },
  { id: "Z29-delete", who: ["member2", "co", "owner"], action: "book_preset_delete", target: "preset:멤버 1의 설정 묶음", via: ["api", "fake"], expect: "notfound", say: "남의 설정 묶음 지우기 — 없음(그대로 남아요 · 주인도)", since: "B9" },
  { id: "Z29-mine", who: ["guest", "pending", "member1", "member2", "owner"], action: "book_presets_mine", target: "door:book_presets_mine", via: ["api", "fake"], expect: "own", say: "설정 묶음 목록은 내 것만 — 손님 쪽은 거절 · 남의 묶음 이름 · 설정 0", since: "B9" },
  { id: "Z30", who: "member1", action: "log_import_finish", target: "post:로그 얼굴에 남이 올린 그림 · 영상 · 다른 게시판의 기억한 얼굴", via: ["api", "fake"], expect: "denied", say: "로그 화자 얼굴은 이 세션의 것 · 내가 올린 떠도는 그림 · 이 게시판에 기억해 둔 얼굴만(X1-15) — 하나라도 아니면 통째로 거절(로그 그대로)", since: "B9" },
  { id: "Z31", who: ["guest", "pending", "member1", "co", "owner"], action: "list_themes", target: "door:list_themes", via: ["api", "fake"], expect: "ok", say: "테마 목록은 누구나 같은 답(숨길 칸 없음 · 두 문이 같은 테마 · 같은 대표) · 판(stamp)이 같으면 서버는 테마 줄을 보내지 않음 · 테마를 고치거나 대표를 바꾸면 판이 바뀜(24 문서 R10)", since: "B10" },
  // ── B11: 위젯 안 설정에 그림 붙이기(D10-B11) — 해 보는 일은 tests/db/calendar.test.ts ──
  { id: "Z32", who: ["owner", "co"], action: "widget_cfg", target: "file:위젯 안 설정의 그림 칸에 남이 올린 그림 · 글 사진 · 다른 종류 파일 · 못 읽는 앨범 글", via: ["api", "fake"], expect: "denied", say: "위젯 그림은 내가 올린 떠도는 그림 · 이미 위젯에 붙은 같은 갈래의 그림 · 내가 읽을 수 있는 앨범 글만 — 남이 올린 그림 · 글 사진 · 영상 · 못 보는 게시판은 통째로 거절 · 붙이면 배너 · 갤러리 · 대사 그림은 공개 통 · 디데이 사진은 비공개 통 · 위젯을 영구 삭제하면 다른 위젯이 안 쓰는 그림만 지움", since: "B11" },
  // ── B12: 스티커 · 배너창의 되는 쪽 · 내 배너 그림의 고정 길(D10-B12) — 해 보는 일은 tests/db/stickers.test.ts ──
  { id: "Z33", who: "everyone", action: "placed_sticker_list", target: "door:sticker_list · placed_sticker_list · list_widgets(배너창 view) — 꾸밈 그림 스티커 · 배너 목록 · 내 배너", via: ["api", "fake"], expect: "ok", say: "직접 올린 꾸밈 그림 스티커 · 바탕화면에 붙인 것 · 배너 목록 · 내 배너는 누구에게나 같은 답(두 문이 같음) · 테마를 복사하면 보관함(새 번호 · 같은 그림)과 붙인 스티커도 따라가고 지우면 같이 사라짐(날짜에 붙인 것도 · 같이 쓰는 그림은 남음) · 보관함에서 빼면 날짜 · 바탕화면에 붙인 것과 그림 파일도(다른 테마가 같이 쓰면 그림은 남음)", since: "B12" },
  { id: "Z35", who: "owner", action: "placed_sticker_add", target: "door:sticker_list · sticker_add · placed_sticker_add · calendar_month · widget_cfg(테마 위젯 사진) — 테마마다 보관함 · 같이 쓰는 테마 사진", via: ["api", "fake"], expect: "ok", say: "스티커 보관함은 테마마다 따로(다른 테마의 보관함 스티커 번호로는 못 붙여요 · 한도도 테마마다) · 캘린더는 다른 테마 보관함의 날짜 스티커 그림도 같이 받아요(읽을 수 있는 것만) · 테마 위젯 사진은 모든 테마 위젯이 같이(어느 테마에서 고쳐도 다른 테마 위젯에 같이 · 새 테마 위젯도)", since: "B12" },
  { id: "Z34", who: "everyone", action: "route.my_banner", target: "route:/api/my-banner", via: ["meta"], expect: "ok", say: "내 배너 그림의 고정 길(/api/my-banner)은 누구나 · 쿠키 없이 · 지금의 내 배너 그림(내 배너에 붙은 꾸밈 그림)으로만 넘겨 줘요(307 · CDN이 MY_BANNER_CACHE 동안 들고 있음) — 다른 파일을 고를 길 0 · 그림이 없으면 404 · 가짜 자료 빌드도 404", since: "B12" },
  // ── B13: 알림 · 기기 알림의 되는 쪽 · 홈 화면 아이콘(D10-B13) — 해 보는 일은 tests/db/notify.test.ts ──
  { id: "Z36", who: "everyone", action: "notify_count", target: "door:notify_count · notify_list — 내 알림", via: ["api", "fake"], expect: "own", say: "종 숫자 · 알림 창은 내 알림만(안 읽은 수 · 쪽 · '사이트 안' 스위치) · 손님 · 승인 대기 · 거절됨 · 나간 사람은 거절 · 두 문이 같은 답(줄 · 글 · 갈 곳)", since: "B13" },
  { id: "Z37", who: "everyone", action: "notify_prefs_get", target: "door:notify_prefs_get · notify_prefs_set — 내 알림 설정", via: ["api", "fake"], expect: "own", say: "알림 설정은 내 것만(역할마다 고를 수 있는 종류 · 늘 오는 종류 · 이 기기가 켜져 있나 · 켠 기기 수) · 기기 알림의 공개 열쇠만 실림(비밀 열쇠 0) · 두 문이 같은 답", since: "B13" },
  { id: "Z38", who: ["member1", "member2"], action: "push_device_remove", target: "door:push_device_remove — 이 기기 끄기", via: ["api", "fake"], expect: "own", say: "이 기기의 기기 알림 끄기는 내 줄만 지움(남의 기기 주소 = 아무것도 안 지워짐) · 같은 기기를 다른 사람이 켜면 앞사람 줄은 빠짐", since: "B13" },
  { id: "Z39", who: ["member1", "owner"], action: "push.dnd", target: "device:방해 금지 시간 · 안 받는 기기 · 모르는 서비스 주소", via: ["api"], expect: "ok", say: "방해 금지 시간에는 기기 알림을 안 보내고 세어 두었다가 끝난 뒤 처음 보내는 알림에 '그동안 N개'를 같이 실어요(종 모양에는 그대로 쌓임) · 기기가 '이제 안 받아요'(404 · 410)라고 하면 그 줄을 지움 · 정해진 서비스 주소가 아니면 보내지 않음 · 보내기는 저장이 끝난 뒤(없던 일이 된 알림은 안 보냄)", since: "B13" },
  { id: "Z40", who: "everyone", action: "route.app_icon", target: "route:/api/app-icon/<크기> · 웹 앱 설명서", via: ["meta"], expect: "ok", say: "홈 화면 아이콘 길(/api/app-icon/192 · 512 · maskable)은 누구나 · 쿠키 없이 · 홈 정보의 아이콘(올린 그림 · 로고 그림 = 공개 꾸밈 그림 / 첫 글자)만 그려요 — 다른 파일을 고를 길 0 · 가짜 자료 빌드는 엔진 아이콘 · 설명서의 이름은 홈 정보의 앱 이름 · 설치를 마치거나 이름 · 아이콘 · 대표 테마 색을 바꾸면 설명서를 바로 새로 만듦", since: "B13" },
  // ── B14: 공지 읽음 · 검색 로봇 스위치 · 정리 · 달마다 사용량 알림(해 보는 일은 tests/db/daily.test.ts) ──
  { id: "Z41", who: ["owner", "co"], action: "notice_read", target: "notice:지금 파일에 없는 번호 · 남의 읽음", via: ["api", "fake"], expect: "own", say: "공지 읽음은 사람마다 — 주인이 읽어도 공동 작성자의 목록은 안 읽음 그대로 · 지금 공지 파일에 없는 번호로 [읽음] = 값이 틀림(줄 0) · 멤버 · 손님 쪽은 거절", since: "B14" },
  { id: "Z41-rows", who: ["guest", "pending", "rejected", "world_only", "member1", "member2", "co", "owner", "left"], action: "table.select", target: "table:app.notice_reads", via: ["inner"], expect: "own", say: "공지 읽음 표를 그 사람으로 내려가 읽기 — 내 줄만(주인도 남의 읽음 0 · 멤버 · 손님 쪽은 0줄)", since: "B14" },
  { id: "Z42", who: ["co", "member1", "guest"], delegates: "except:info", action: "home_update", target: "home:검색 로봇 스위치(search_open)", via: ["api", "fake"], expect: "denied", say: "검색 로봇 스위치 = 홈 정보를 고칠 수 있는 사람만(home.info — '홈 정보'를 끈 공동 작성자 · 멤버 · 손님 거절) · 처음 값 막음(robots.txt 전부 막음 · 페이지 noindex) · 켜도 제어판 · 로그인 · 서버 길은 막음 · 바꾸면 관리 기록 한 줄(home.search)", since: "B14" },
  { id: "Z43", who: "everyone", action: "daily.files", target: "file:떠도는 파일 · 어디서도 안 쓰는 꾸밈 그림", via: ["meta"], expect: "ok", say: "날마다 도는 파일 정리는 표에 줄이 없는(또는 통이 틀린) 파일 · 어디서도 안 가리키는 꾸밈 그림만 지움 — 쓰는 꾸밈 그림 · 글 사진 · 디데이 · 쓰던 글 · 올리는 중 · 자동 백업 자리 · 방금 만든 파일은 그대로 · 끝난 로그인 · 코드 · 통과표만 지움", since: "B14" },
  { id: "Z44", who: ["co", "member1"], action: "daily.notes", target: "notify:달마다 사용량 확인", via: ["api", "fake"], expect: "absent", say: "달마다 '이번 달 사용량을 확인해 주세요' = 주인에게만 · 그 달에 한 번(같은 달에 다시 돌아도 0) · 공동 작성자 · 멤버에게 0 · 일정 알림은 아침 무렵(예비 길은 DAILY_RUN.fromHour 전에는 안 돎)", since: "B14" },
  // ── B15 ②: 백업 가져오기의 길 ──
  { id: "Z45", who: ["guest", "member1", "co", "owner"], delegates: "except:backup", action: "backup_stage", target: "door:backup_stage · 통과표", via: ["api"], expect: "own", say: "백업 가져오기의 임시 자리(backup_stage — 서버에만 있는 문) = 'backup.import'를 할 수 있는 사람만 · BACKUP_PART보다 크면 막힘 · 요약의 통과표는 그 사람 · 그 파일 · BACKUP_STAGE 안에서만(남의 통과표 · 바꿔 치운 파일 · 지난 통과표 = 거절 — X1-77)", since: "B15" },
  { id: "Z46", who: ["owner"], action: "backup_restore", target: "file:바꾸기로 표에서 빠진 파일", via: ["api", "meta"], expect: "own", say: "'바꾸기 · 되돌리기'로 표에서 빠진 글 사진 · 꾸밈 그림 = TRASH_DAYS까지 저장소에 남음(그사이 되돌리면 사진이 그대로 돌아옴 · 날마다 도는 떠도는 파일 정리도 안 지움) · 그 뒤 날마다 도는 일이 지움 · 빠진 자리 목록은 누구로 내려가 읽어도 0줄", since: "B15" },
  { id: "Z47", who: ["member1", "co", "owner"], delegates: "except:backup", action: "upload_begin", target: "door:upload_begin(purpose backup)", via: ["api"], expect: "own", say: "백업 사진 올리기(purpose backup)의 큰 한도(BACKUP_UPLOAD) = 'backup.import'를 할 수 있는 사람만 · 멤버 · 그 스위치를 끈 공동 작성자는 거절(평소 올리기는 그대로)", since: "B15" },
  // ── B16: 여러 읽기 문을 한 번에(해 보는 일은 tests/db/final.test.ts) ──
  {
    id: "Z48",
    who: ["guest", "pending", "member1", "co", "owner"],
    action: "_batch",
    target: "door:_batch(POST /api/door/_batch)",
    via: ["api"],
    expect: "ok",
    say: "여러 읽기 문을 한 번에 보내도 문마다 따로 부른 것과 같은 답(못 볼 사람에게 표식 낱말 0 그대로) · 쓰기 문 · 모르는 문 · 모양 틀림 · DOOR_BATCH.max 넘음 = 400 request · 다른 사이트 = 403 origin · 로그인 쿠키는 이름마다 하나",
    since: "B16",
  },
];
