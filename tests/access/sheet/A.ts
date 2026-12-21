import type { Line } from "../types";

/**
 * A. 계정 · 로그인(D7 5장 A + D8 19-4의 A16 ~ A19). B2에서 켰어요.
 *
 * - via에 api와 fake를 같이 적은 줄은 **같은 일을 서버 문과 가짜 문에 해 보고 답이 같은지** 봐요(25 문서 2장 2번).
 *   서버에만 있는 것(접속한 곳마다 세는 잠금 · 로그인 표시 쿠키)은 api만 적었어요.
 * - 줄마다 해 보는 일은 tests/db/account.test.ts의 PROBES에 줄 번호로 있어요(없으면 시험이 떨어져요).
 * - A11 · A12 ~ A14 · A20 · A21은 그 문을 만드는 묶음에서 꼬리표로 더해요(A11-a만 B2).
 */
export const A: Line[] = [
  { id: "A1", who: "guest", action: "sign_in", target: "account:없는 아이디 / 있는 아이디", via: ["api", "fake"], expect: "blocked", say: "없는 아이디와 있는 아이디 + 틀린 비밀번호의 로그인 실패가 같은 문구 · 같은 모양 · 비슷한 빠르기(없는 아이디에도 비밀번호 계산을 한 번 해요)", since: "B2" },
  { id: "A2", who: "guest", action: "sign_in", target: "account:없는 아이디", via: ["api", "fake"], expect: "blocked", say: "없는 아이디도 LOGIN_LOCK만큼 틀리면 있는 아이디와 똑같이 잠겨요", since: "B2" },
  { id: "A3", who: "member1", action: "sign_in", target: "account:member1@다른 곳", via: ["api"], expect: "ok", say: "다른 곳(접속한 곳이 다름)에서 멤버의 아이디를 일부러 잠가도, 그 멤버는 자기 자리에서 로그인돼요(잠금 = 아이디 + 접속한 곳)", since: "B2" },
  { id: "A4", who: "guest", action: "sign_in", target: "account:pending · rejected", via: ["api", "fake"], expect: "blocked", say: "승인 대기 · 거절된 아이디 + 틀린 비밀번호 = 보통의 실패 문구(가입 상태 · 거절 이유 0). 비밀번호가 맞아야만 그 화면", since: "B2" },
  { id: "A5", who: "guest", action: "join_apply", target: "invite:틀림 / 기한 지남 / 다 씀 / 지움", via: ["api", "fake"], expect: "denied", say: "초대 코드로만 받는 홈: 틀린 코드 · 기한이 지난 코드 · 횟수를 다 쓴 코드 · 지운 코드의 답이 모두 같은 말", since: "B2" },
  { id: "A6", who: "guest", action: "reset_check", target: "reset:아이디 틀림 / 코드 틀림 / 시간 지남 / 이미 씀 / 옛 코드", via: ["api", "fake"], expect: "blocked", say: "다시 정하기: 아이디 틀림 · 코드 틀림 · 시간 지남 · 이미 씀 · 새 코드가 생긴 뒤의 옛 코드가 같은 문구 · RESET_LOCK에 잠김", since: "B2" },
  { id: "A7", who: "guest", action: "join_apply", target: "join:화면을 건너뛴 값", via: ["api", "fake"], expect: "denied", say: "화면을 건너뛴 가입 신청(글자 수 · 글자 종류 · 겹친 아이디 · 닮은 닉네임 · 연령 확인 없음 · 초대 코드 없이 · 받지 않는 홈)은 전부 거절 · 계정 0", since: "B2" },
  { id: "A8", who: "guest", action: "join_apply", target: "join:역할 · 승인 값을 끼움", via: ["api", "fake"], expect: "ok", say: "가입 신청에 역할(owner) · 승인한 때 · 번호를 끼워 보내도 무시 — 승인 대기로만 생겨요", since: "B2" },
  { id: "A9", who: "guest", action: "join_apply", target: "join:JOIN_FLOOD · PENDING_MAX", via: ["api", "fake"], expect: "blocked", say: "같은 곳에서 신청을 JOIN_FLOOD보다 자주 / 승인 대기가 PENDING_MAX만큼 쌓이면 막힘", since: "B2" },
  // ── SEC1: V1 보안 점검 1차(27 문서 2장 라) — 해 보는 일은 tests/db/sec1.test.ts ──
  { id: "A9-b", who: "guest", action: "join_apply", target: "join:JOIN_TRY(거절된 신청도 셈)", via: ["api", "fake"], expect: "blocked", say: "같은 곳에서 가입 신청을 JOIN_TRY보다 많이 보내면(값이 틀려 거절된 것도 셈) 막힘 — '이미 쓰는 아이디인가'를 끝없이 물어볼 수 없음 · 다른 곳은 자기 횟수로", since: "SEC1" },
  { id: "A10", who: "guest", action: "setup_create", target: "setup:주인이 있는 홈 / 비밀 값 없이", via: ["api", "fake"], expect: "notfound", say: "주인이 있는 홈에서 주인 계정 만들기는 없는 길과 같은 답 · 주인이 없는 홈에서도 설치 비밀 값이 틀리면 거절(주인 0)", since: "B2" },
  { id: "A11-a", who: "pending", action: "join_apply", target: "join:승인 대기가 다시 신청", via: ["api", "fake"], expect: "denied", say: "승인 대기가 할 수 있는 것은 신청 취소 · 내 신청 보기뿐 — 다시 가입 신청은 거절(내 정보 · 탈퇴 · 글쓰기는 그 문의 묶음에서)", since: "B2" },
  { id: "A15", who: "guest", action: "route.next", target: "route:/login?next=", via: ["can"], expect: "ok", say: "로그인 뒤 '오려던 곳'에 바깥 주소(//other · https://other · /\\other)를 넣으면 홈으로 — 홈 안의 경로만 받아요", since: "B2" },
  { id: "A16", who: "outside", action: "auth.signup", target: "service:Supabase 로그인 서비스", via: ["meta"], expect: "denied", say: "로그인 서비스(Supabase Auth)의 문에 바로 가입해도 우리 홈의 계정은 안 생겨요 — 엔진이 그 서비스를 아예 쓰지 않아요(D10 2장 ① · 실험 6 · 7)", since: "B2" },
  { id: "A17", who: "outside", action: "auth.signin", target: "service:Supabase 로그인 서비스", via: ["meta"], expect: "denied", say: "로그인 서비스의 문에 바로 로그인 — 그 서비스에는 계정이 없어서 안 되고, 우리 잠금을 돌아갈 길도 없어요", since: "B2" },
  { id: "A18", who: "outside", action: "auth.update", target: "service:Supabase 로그인 서비스", via: ["meta"], expect: "denied", say: "로그인 서비스의 문에 바로 비밀번호 바꾸기 — 바뀔 계정이 없어요(비밀번호는 우리 DB의 지문으로만 · 우리 서버의 문으로만 바뀌어요)", since: "B2" },
  { id: "A19", who: "guest", action: "join_apply", target: "join:거절된 신청과 같은 아이디 · 닉네임", via: ["api", "fake"], expect: "ok", say: "거절된 신청과 같은 아이디 · 닮은 닉네임으로 새 신청 — 됨(거절된 줄과 그 비밀번호 지문 · 로그인 표시는 지워져요 · X1-12)", since: "B2" },
  // ── B3: 제어판 멤버 · 내 정보 ──
  { id: "A11-b", who: ["pending", "rejected"], action: "my_account", target: "door:my_account · account_nickname · account_password · account_leave", via: ["api", "fake"], expect: "denied", say: "승인 대기 · 거절됨은 내 정보 · 닉네임 바꾸기 · 비밀번호 바꾸기 · 탈퇴가 모두 거절(신청 취소만 돼요)", since: "B3" },
  { id: "A12", who: "member1", action: "account_leave", target: "session:다른 기기의 옛 로그인", via: ["api"], expect: "denied", say: "비밀번호를 바꿈 · 내보내짐 · 탈퇴한 뒤 다른 기기(폰 · 컴퓨터)의 옛 로그인으로 부르면 다음 요청부터 손님의 답(비밀번호를 바꾼 이 기기만 그대로)", since: "B3" },
  { id: "A12-up", who: ["member1", "member2"], action: "account_leave", target: "door:account_leave · member_kick — 사진을 올리다 만 사람", via: ["api"], expect: "own", say: "사진을 올리다 만 기록이 있어도 탈퇴 · 내보내기가 돼요: 그 기록과 저장소 임시 자리의 파일은 같이 지워지고 · 글에 붙은 사진과 남의 올리기는 그대로 · 같은 순간에 시작한 올리기도 주인 없이 안 남음", since: "B3" },
  { id: "A13", who: "co", action: "member_role", target: "session:멤버로 내려간 공동 작성자", via: ["api"], expect: "denied", say: "공동 작성자가 멤버로 내려간 뒤, 로그인을 다시 하지 않고 열어 둔 제어판에서 저장 — 거절(역할은 요청마다 DB에서 새로 읽어요)", since: "B3" },
  { id: "A14", who: ["owner", "co"], action: "member_role", target: "role:world_only", via: ["api", "fake"], expect: "denied", say: "세계형을 쓰지 않는 홈에서 역할 바꾸기 · 가입 승인으로 '세계 전용 멤버'를 줌 — 거절(세계형을 쓰는 홈은 W1-②부터 됨 — Y30 · 세계형 게시판 만들기는 B4에서 꼬리표로)", since: "B3" },
  { id: "A20", who: "member1", action: "account_nickname", target: "name:다른 사람과 같은 · 닮은 이름", via: ["api", "fake"], expect: "denied", say: "닉네임 바꾸기: 다른 사람과 같은(닮은 글자 포함) 이름은 거절 · 거절된 신청의 이름은 견주지 않아요(X1-79 · X1-12)", since: "B3" },
  { id: "A21", who: "member1", action: "account_password", target: "password:틀린 지금 비밀번호", via: ["api", "fake"], expect: "blocked", say: "비밀번호 바꾸기: 지금 비밀번호가 틀리면 LOGIN_LOCK과 같은 횟수로 세고(먼저 세고 확인) 넘으면 잠김 · 같은 비밀번호로는 못 바꿈", since: "B3" },
  { id: "A14-b", who: "owner", action: "board_create", target: "board:세계형", via: ["api", "fake"], expect: "denied", say: "(V1) 세계형 게시판 만들기 — 주인도 거절(종류 칸이 틀림) · 바꾸기로 세계형으로 바꾸는 길도 없음", since: "B4" },
];
