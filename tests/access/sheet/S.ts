import type { Line } from "../types";

/**
 * S. 운영(D8 17장). B1에서 켠 것은 "홈이 준비되지 않았을 때 표를 직접 읽으면 0줄" 몫이에요(X1-08).
 * 설치 화면 · 주소 · 문의 답은 그 문을 만드는 B2에서 더해요(tests/access/plan.ts의 S2 · S3-b · S15-b · S16).
 */
export const S: Line[] = [
  { id: "S3-a", who: "everyone", action: "table.select", target: "table:*", via: ["inner"], expect: "rows0", say: "주인이 없는 홈(설치 전): 누구로 내려가 읽어도 어느 표든 0줄", since: "B1" },
  { id: "S15-a", who: "everyone", action: "table.select", target: "table:*", via: ["inner"], expect: "rows0", say: "설치를 마친 홈에서 주인 줄이 없을 때: 누구로 내려가 읽어도 어느 표든 0줄(남이 주인 자리를 가져갈 틈에도 홈 내용 0)", since: "B1" },
  // ── B2: 설치 화면 · 주소 · 문의 답 ──
  { id: "S2", who: "guest", action: "setup_unlock", target: "setup:주인이 있는 홈 / 틀린 비밀 값", via: ["api", "fake"], expect: "notfound", say: "주인이 있는 홈의 설치 화면(비밀 값 확인 · 연결 점검)은 없는 길과 같은 답 / 주인이 없는 홈에서 틀린 설치 비밀 값은 SETUP_LOCK에 잠기고 연결 점검 줄 0", since: "B2" },
  { id: "S3-b", who: "everyone", action: "get_home", target: "door:* (설치 문 말고)", via: ["api", "fake"], expect: "notfound", say: "주인이 없는 홈(설치 전): 설치 문 말고는 모든 문이 '없음' — 홈 이름 · 소개 · 사람 0 · 설치 상태는 setup 한 칸뿐", since: "B2" },
  { id: "S15-b", who: "everyone", action: "install_state", target: "door:* (설치 문 말고)", via: ["api", "fake"], expect: "notfound", say: "설치를 마친 홈에서 주인 줄이 없을 때: 설치 상태는 broken 한 칸 · 설치 화면(비밀 값 · 주인 만들기)은 없는 길 · 그 밖의 문도 '없음'(로그인도 안 됨)", since: "B2" },
  { id: "S16", who: "guest", action: "setup_create", target: "setup:짧은 설치 비밀 값", via: ["api", "fake"], expect: "blocked", say: "서버 설정의 설치 비밀 값이 SETUP_SECRET_MIN보다 짧거나 없으면, 그 값을 맞게 넣어도 주인 계정 만들기는 거절 · 주인 0", since: "B2" },
  // ── B5: 사진 · 파일(R2 · D8 3장) — 해 보는 일은 tests/db/files.test.ts ──
  { id: "S4", who: "everyone", action: "storage.list", target: "bucket:공개 통", via: ["meta"], expect: "absent", say: "공개 통에는 꾸밈 그림(d/…)만 — 글에 붙은 사진 · 쓰던 글 · 디데이 · 올리는 중인 파일 0(올리기 → 붙이기 → 꾸밈으로 옮기기를 다 한 뒤 통 안을 훑어요)", since: "B5" },
  { id: "S5", who: ["guest", "member2", "co"], action: "file_original", target: "file:못 읽는 글의 사진", via: ["api", "fake"], expect: "notfound", say: "못 읽는 사람이 보기 주소 · 원본 주소를 받는 길 — 둘 다 '없음' · 묶어 받는 길(file_urls)도 그 칸은 빈칸", since: "B5" },
  { id: "S6", who: "guest", action: "file_url", target: "file:좁힌 글의 사진", via: ["api"], expect: "notfound", say: "글을 좁힌 다음 요청부터 새 주소 0 / 나간 주소의 끝나는 때 = 서명한 때 + SIGNED_URL_TTL(같은 시간 창에는 같은 주소 — R9)", since: "B5" },
  { id: "S7", who: "member1", action: "upload_finish", target: "file:이름표만 바꾼 파일 · 너무 큰 파일 · 위치 정보가 든 사진", via: ["api", "fake"], expect: "denied", say: "이름표만 사진인 파일 · 알린 크기와 다른 파일 · 너무 큰 파일 · 가로세로가 너무 큰 그림 — 거절(줄 · 임시 파일 지움) / 위치 정보가 든 사진 — 원본 · 보기용 · 작은 그림 어디에도 위치 정보 0(서버만 — 가짜 문은 지우지 않아요)", since: "B5" },
  { id: "S8", who: "member2", action: "upload_finish", target: "upload:멤버 1의 올리기", via: ["api", "fake"], expect: "notfound", say: "남의 올리기 번호로 마치기 · 그만두기 — 없음 / 올리기 주소는 그 파일 한 자리에만 · 임시 자리는 어느 길로도 읽는 주소가 안 나감(X1-02)", since: "B5" },
  { id: "S17", who: ["member2", "owner"], action: "file_url", target: "file:멤버 1이 올리고 안 붙인 사진", via: ["api", "fake"], expect: "notfound", say: "남이 올리고 아직 안 붙인 사진: 주인도 읽기 0 · 내 게시판 꾸밈에 붙이기 거절(글에 붙이기는 B6 — 같은 함수를 써요 · X1-15)", since: "B5" },
  { id: "S18", who: "everyone", action: "files.sweep", target: "file:TEMP_KEEP을 넘긴 사진", via: ["meta"], expect: "ok", say: "날마다 도는 정리(B14가 부름): TEMP_KEEP을 넘긴 안 붙은 사진 · 올리다 만 줄만 지움 — 쓰던 글 · 글 · 꾸밈 · 디데이 · 얼굴 사진은 남음(X1-15)", since: "B5" },
  { id: "S24", who: "member1", action: "upload_finish", target: "file:이름표만 글꼴 · 소리 · 영상인 파일", via: ["api", "fake"], expect: "denied", say: "글꼴 · 소리 · 영상 파일도 진짜 내용을 봐요 — 이름표만 바꾼 것 거절(영상은 서버가 길이도 다시 봐요)", since: "B5" },
  { id: "S23", who: ["owner", "co"], action: "theme_update", target: "file:앨범 글 사진 · 남이 올린 그림 · 다른 종류 파일을 테마 · 홈 정보의 그림 칸에", via: ["api", "fake"], expect: "denied", say: "★ 손님도 읽는 자리(테마 · 홈 정보 · 게시판 폴더 아이콘)의 그림 = 내가 올린 꾸밈 그림만 — 앨범 글 사진 · 남이 올린 그림 · 다른 종류 파일(그림 칸에 영상 · 글꼴 칸에 그림 …) 거절 · 됐으면 공개 통으로(배너 · 스티커는 B12)", since: "B10" },
  { id: "S14", who: ["guest", "pending", "rejected", "world_only", "left"], action: "file_url", target: "file:D-day 위젯의 디데이 사진(D-day 스위치 끔)", via: ["api", "fake"], expect: "notfound", say: "D-day 스위치가 꺼진 동안 디데이 사진의 주소 — 안 열림(= H10 · 같은 시험) · 디데이 사진은 비공개 통에만(공개 통에 0)", since: "B11" },
  // ── B12: 배너 · 내 배너 · 스티커의 그림(S23의 꼬리 — 해 보는 일은 tests/db/stickers.test.ts) ──
  { id: "S23-banner", who: ["owner", "co"], action: "link_banner_create", target: "file:배너 · 내 배너의 그림 칸에 앨범 글 사진 · 남이 올린 그림 · 글 사진 · 영상 · 다른 배너의 그림", via: ["api", "fake"], expect: "denied", say: "★ 배너 · 내 배너의 그림 = 내가 올린 떠도는 그림(→ 꾸밈 그림 · 공개 통)이나 그 배너에 이미 있던 그림만 — 앨범 글 · 남의 그림 · 글 사진 · 영상 · 다른 배너의 그림 거절 · 바꾸거나 빼면 옛 그림 파일을 지움", since: "B12" },
  { id: "S23-sticker", who: ["owner", "co"], action: "sticker_add", target: "file:스티커 보관함에 남이 올린 그림 · 글 사진 · 영상 · 다른 곳의 꾸밈 그림 · 못 읽는 앨범 글", via: ["api", "fake"], expect: "denied", say: "★ 스티커 보관함의 그림 = 내가 올린 떠도는 그림(→ 꾸밈 그림 · 공개 통)이나 내가 읽을 수 있는 앨범 글만 — 남의 그림 · 글 사진 · 영상 · 다른 곳의 꾸밈 그림 · 못 읽는 앨범 글 거절 · 빼면 그림 파일도 지움", since: "B12" },
  // ── B13: 기기 알림(웹 푸시 · D8 4-5 · X1-14) — 해 보는 일은 tests/db/notify.test.ts ──
  { id: "S9", who: ["member1"], action: "push.send", target: "device:로그아웃 · 비밀번호 바꿈 · 내보내짐 · 로그인이 끝난 기기", via: ["api"], expect: "absent", say: "그 기기에서 로그아웃 · 비밀번호를 바꿈(내 정보 · 다시 정하기) · 내보내짐 · 탈퇴 · 그 로그인이 끝남 — 그 기기 줄이 같이 지워지고(DB가 로그인 줄에 매어 둠) 그 뒤 알림은 그 기기로 0번 보냄", since: "B13" },
  { id: "S10", who: ["member1", "owner"], action: "push.payload", target: "device:기기 알림 글", via: ["api"], expect: "absent", leak: ["CANARY-"], say: "기기 알림 글은 '홈 이름 · 무슨 일'뿐 — 글 제목 · 닉네임 · 댓글 · 메모 내용 · 표식 낱말 0(내용은 기기마다 암호로 잠가 보냄) / 보내기 직전에 글을 좁혔으면 그 알림은 안 보냄", since: "B13" },
  { id: "S21", who: ["guest", "member2", "owner"], action: "sign_out", target: "device:멤버 1의 기기 주소", via: ["api", "fake"], expect: "denied", say: "★ 남의 기기 주소를 실어 로그아웃해도 그 사람의 기기 줄 0줄 지워짐(손님 · 주인이 보내도) — 내 줄만 지워져요", since: "B13" },
  { id: "S22", who: ["member1"], action: "push_device_add", target: "device:로그인 유지 없이 들어온 로그인 · 여섯째 기기 · 모르는 주소", via: ["api", "fake"], expect: "blocked", say: "★ 기기 등록 = '이 기기에서 로그인 유지'로 들어온 사람만(그 밖은 막힘 + 까닭) · 한 사람 PUSH_DEVICES대까지(넘으면 가장 오래된 기기부터 빠짐) · 손님 · 승인 대기는 거절 · 서버는 정해진 기기 알림 서비스 주소만 받아요(다른 주소로 서버가 요청을 보내지 않게)", since: "B13" },
  // ── B14: 날마다 도는 길 · 공지 파일(해 보는 일은 tests/db/daily.test.ts) ──
  { id: "S1", who: "everyone", action: "route.cron_daily", target: "route:/api/cron/daily(비밀 값 없음 · 틀림)", via: ["meta"], expect: "denied", say: "날마다 도는 길을 비밀 값 없이 · 틀린 값으로 부름 — 401(몸은 낱말 하나 · 저장 금지) · 정리를 시키지 못함(홈을 연 것과 같은 일만 — 오늘 이미 돌았거나 아침 전이면 아무것도 안 바뀜)", since: "B14" },
  { id: "S13", who: ["owner", "co"], action: "notice_list", target: "notice:링크 · 스크립트 · 모양 밖의 칸을 넣은 공지 파일", via: ["api", "fake"], expect: "absent", say: "링크 · <script> · 모양 밖의 칸 · 너무 긴 글 · 제어 문자를 넣은 공지 파일 — 글자로만(칸은 id · tag · date · title · body · read뿐 · 길이 NOTICE_MAX · 화면은 링크로 안 만듦) · 다른 주소로 넘기는 답 · 너무 큰 파일 · https가 아닌 주소는 안 읽음(지난 것 그대로)", since: "B14" },
  { id: "S19", who: "everyone", action: "daily.claim", target: "job:같은 순간의 예약 실행 · 예비 길", via: ["meta"], expect: "ok", say: "예약(비밀 값)과 예비 길(홈을 엶)이 같은 순간에 날마다 도는 일을 시작 — 한 번만 돎(알림 · 정리 한 번) · 오늘 이미 돌았으면 둘 다 아무것도 안 함", since: "B14" },
  // ── B15 ①: 자동 백업(해 보는 일은 tests/db/backup.test.ts) ──
  { id: "S11", who: "everyone", action: "auto_backup.url", target: "store:비공개 통 auto-backup/ · 백업 도장 열쇠 · 푸시 열쇠", via: ["api", "fake"], expect: "absent", leak: ["CANARY-"], say: "주인 포함 누구든: 자동 백업 파일의 주소 · 내용을 받는 길 0(백업 탭에는 언제 · 왜 · 크기만) · 백업 도장 열쇠 · 푸시 열쇠가 백업 파일 · 자동 백업 · 어떤 문의 답에도 0(자리 자체는 B1의 Z5)", since: "B15" },
  { id: "S20", who: "everyone", action: "daily.auto_backup", target: "store:만든 지 TRASH_DAYS가 지난 자동 백업", via: ["meta"], expect: "absent", say: "만든 지 TRASH_DAYS가 지난 자동 백업 · 갈래마다 AUTO_BACKUP_KEEP을 넘은 것 — 목록에도 저장소에도 없음(X1-09) · 주마다 백업은 바뀐 것이 없으면 새로 안 만듦(R12)", since: "B15" },
  // ── B16: 오류 응답 전체(해 보는 일은 tests/db/final.test.ts · 문 틀의 몫은 tests/db/door.test.ts) ──
  {
    id: "S12",
    who: ["guest", "member1", "owner"],
    action: "*",
    target: "door:* — 틀린 값 · 이상한 값 · 문 이름 · 모양이 틀린 요청",
    via: ["api"],
    expect: "absent",
    say: "문 전부에 틀린 값 · 이상한 값을 보내도 답은 정해진 모양(Result · 정해진 오류 낱말 · 칸 이름)뿐 — DB가 낸 글 · 표 이름 · 아이디 · 홈 주소 · 글 번호 · 보낸 값 · 열쇠가 답과 서버 기록에 0",
    since: "B16",
  },
  // ── 세계형(W2-③) — 해 보는 일은 tests/db/world-lines.test.ts ──
  { id: "S5-w", who: ["guest", "pending", "co2", "owner"], seat: ["watcher", "out_room"], action: "file_original", target: "file:참여자만 방의 사진 · 영상", via: ["api"], expect: "notfound", say: "못 읽는 사람이 세계의 사진 · 영상에 잠깐 쓰는 주소를 받는 길 · 원본 내려받기 · 묶어 받기 — 거절(없는 것과 같은 답)", since: "W2-3" },
  { id: "S7-w", who: "world_only", seat: "in_room", action: "upload_finish", target: "file:이름표만 바꾼 · 위치 정보가 든", via: ["api"], expect: "denied", say: "세계에 이름표만 바꾼 파일 — 거절 / 위치 정보가 든 사진 · 영상(mp4)은 원본에서도 떼어 내요", since: "W2-3" },
  { id: "S10-w", who: ["co2", "world_only"], seat: ["in_room", "dead"], action: "push", target: "room:새 메시지 · 불림", via: ["api"], expect: "absent", leak: ["CANARY-RS", "CANARY-P1", "하나", "두울"], say: "세계 기기 알림 글 = 세계 이름 · 무슨 일만(방 이름 · 대화 내용 · 캐릭터 이름 0) / 방에서 빠진 뒤의 알림 0", since: "W2-3" },
];
