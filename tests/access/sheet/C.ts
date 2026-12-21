import type { Line } from "../types";

/**
 * C. 게시판과 글 읽기(D7 5장 C · D8 19-4 X 묶음 · 25 문서 6장 B4).
 * 서버 문(api)과 가짜 문(fake)에 같은 일을 해 보고 답이 같은지 봐요. "표를 직접"(inner) 꼬리표 줄은 DB의 읽기 규칙 몫이에요.
 * 줄마다 해 보는 일은 tests/db/boards.test.ts(api · fake)와 tests/db/inner.test.ts(inner)의 PROBES에 있어요.
 * 표식 낱말(CANARY-)은 가짜 자료의 처음 모습(lib/data/fake/seed.ts)이 숨길 칸에 심어 둔 것이에요 — 못 볼 사람의 응답에 0번이어야 해요.
 */
const GUESTY = ["guest", "pending", "rejected", "world_only"] as const;

export const C: Line[] = [
  {
    id: "C1",
    who: [...GUESTY, "left"],
    action: "list_boards",
    target: "board:멤버부터(사진첩 · 위시) · 공동 작성자부터(작업실)",
    via: ["api", "fake"],
    expect: "absent",
    say: "손님 쪽: '멤버부터' · '공동 작성자부터' 게시판은 메뉴에 0 · 주소로 가면 권한 없음 · 이름 · 글 수 · 제목 0",
    since: "B4",
  },
  { id: "C1-b", who: [...GUESTY], action: "table.select", target: "table:app.boards#member · table:app.posts#member", via: ["inner"], expect: "rows0", say: "표를 직접(그 사람으로 내려가서): 손님 쪽에게 '멤버부터' · '공동 작성자부터' 게시판 줄과 그 안의 글 0줄", since: "B4" },
  { id: "C2", who: ["member1", "member2"], action: "get_board", target: "board:공동 작성자부터(작업실)", via: ["api", "fake"], expect: "denied", say: "멤버: '공동 작성자부터' 게시판 — 메뉴에 0 · 주소는 권한 없음 · 글 0(C1과 같음)", since: "B4" },
  { id: "C3", who: "member1", action: "get_post", target: "post:멤버부터로 좁힌 게시판의 자기 글", via: ["api", "fake"], expect: "denied", say: "볼 수 없게 된 게시판(공동 작성자부터로 좁힘)에 있는 자기 글 — 목록 · 주소 · 검색 모두 0(게시판이 먼저)", since: "B4" },
  { id: "C4", who: [...GUESTY], action: "get_post", target: "post:멤버 공개 글", via: ["api", "fake"], expect: "absent", say: "손님 쪽: 멤버 공개 글의 제목 · 본문 · 사진 · 댓글 · 대표 그림 · 태그 · 쓴 사람 0(주소는 권한 없음 · 목록은 번호만 있는 잠금 줄)", since: "B4" },
  { id: "C5-a", who: [...GUESTY, "member2", "co"], action: "get_post", target: "post:비밀번호 글(안 품)", via: ["api", "fake"], expect: "absent", say: "비밀번호를 안 푼 글: 본문 · 사진 · 댓글 · 태그 0 — 제목 · 날짜가 든 잠금 줄만", since: "B4" },
  { id: "C5-b", who: [...GUESTY, "member2", "co"], action: "table.select", target: "table:app.posts#password · table:app.comments#password", via: ["inner"], expect: "rows0", say: "표를 직접: 안 푼 비밀번호 글 · 그 글의 댓글 0줄(쓴 사람 · 주인 말고)", since: "B4" },
  { id: "C6", who: ["guest", "member2"], action: "post_unlock", target: "post:비밀번호 글", via: ["api", "fake"], expect: "blocked", say: "글 비밀번호를 POSTPW_LOCK만큼 틀리면 잠김(맞는 비밀번호도 거절) / 맞히면 그 브라우저의 그 글만 열림(다른 브라우저 · 다른 비밀번호 글은 그대로 잠김)", since: "B4" },
  // ── SEC1: V1 보안 점검 1차(27 문서 2장 가) — 해 보는 일은 tests/db/sec1.test.ts ──
  { id: "C6-b", who: ["guest", "member2"], action: "post_unlock", target: "post:비밀번호 글 · 지어낸 로그인 쿠키 · 다시 로그인", via: ["api", "fake"], expect: "blocked", say: "글 비밀번호 잠금을 돌아가지 못함: 지어낸 로그인 쿠키를 매번 바꿔 보내도 손님 한 사람으로 세고 · 로그인한 사람은 다시 로그인해도(새 로그인 표시) 같은 사람으로 셈 — POSTPW_LOCK번째에 잠김", since: "SEC1" },
  { id: "C7", who: ["guest", "member2", "co"], action: "list_posts", target: "post:멤버 1의 비공개 글", via: ["api", "fake"], expect: "absent", say: "남의 비공개 글: 주소(없음) · 목록 · 검색 · 태그 · 개수 · 이전 / 다음 글 — 어디에도 없음", since: "B4" },
  { id: "C7-b", who: ["member2", "co", "co2"], action: "table.select", target: "table:app.posts#private", via: ["inner"], expect: "rows0", say: "표를 직접: 남의 비공개 글 · 그 글의 댓글 0줄(공동 작성자도)", since: "B4" },
  { id: "C8", who: ["co", "co2"], action: "get_post", target: "post:주인의 비공개 글 · 나간 멤버의 비공개 글", via: ["api", "fake"], expect: "notfound", say: "공동 작성자에게 주인의 비공개 글 · 나간 멤버의 비공개 글 — 없음(목록 · 주소 · 개수)", since: "B4" },
  { id: "C9", who: ["guest", "member2", "co"], action: "get_post", target: "post:남의 비공개 · 휴지통 · 없는 글", via: ["api", "fake"], expect: "notfound", say: "남의 비공개 글 / 휴지통에 간 글 / 진짜 없는 글의 주소 — 세 응답이 상태 · 머리말 · 몸까지 똑같음", since: "B4" },
  { id: "C10", who: "owner", action: "get_post", target: "post:남의 비공개 · 나간 멤버의 비공개", via: ["api", "fake"], expect: "ok", say: "주인은 남의 비공개 글 · 나간 멤버의 비공개 글을 읽음(되는 것도 시험)", since: "B4" },
  { id: "C11", who: "guest", action: "get_board", target: "board:'메뉴에 보이기'를 끈 '누구나' 게시판", via: ["api", "fake"], expect: "ok", say: "'메뉴에 보이기'를 끈 '누구나' 게시판의 주소 — 됨(메뉴에서 숨긴 것은 권한이 아니에요)", since: "B4" },
  { id: "C12", who: ["guest", "pending"], action: "list_posts", target: "board:누구나 → 멤버부터로 좁힌 게시판", via: ["api", "fake"], expect: "denied", say: "게시판을 '누구나 → 멤버부터'로 좁힌 직후 그 안의 전체 공개 글 — 다음 요청부터 0(권한 없음)", since: "B4" },
  { id: "C13", who: ["guest", "member1", "co", "owner"], action: "get_post", target: "post:지운 게시판 안의 글", via: ["api", "fake"], expect: "notfound", say: "지워진(휴지통에 간) 게시판 안의 글 주소 · 게시판 주소 — 없음(주인도)", since: "B4" },
  { id: "C13-b", who: "everyone", action: "table.select", target: "table:app.boards#deleted · table:app.posts#in-deleted-board", via: ["inner"], expect: "rows0", say: "표를 직접: 지운 게시판 줄과 그 안의 글 · 휴지통에 간 글 0줄(주인도 — 휴지통 문만 서버 그대로)", since: "B4" },
  { id: "C14", who: "guest", action: "list_posts", target: "post:멤버가 방금 본 멤버 공개 글 · 목록", via: ["api"], expect: "absent", say: "멤버가 방금 본 멤버 공개 글 · 목록과 같은 주소를 손님이 — 손님의 답(모든 응답에 '저장하지 마세요' · 같은 브라우저의 통과표 쿠키도 사람과 상관없이 그 브라우저 것만 — X1-05)", since: "B4" },
  { id: "C15", who: "guest", action: "page.title", target: "page:/b/게시판/글", via: ["meta"], expect: "absent", say: "멤버 공개 · 비밀번호 · 비공개 글 주소의 페이지 제목 · 링크 미리보기 — 서버가 그린 쪽에는 글 내용 0 · 제목은 화면이 '볼 수 있을 때만' 정해요(X1-05)", since: "B4" },
  { id: "C16", who: "guest", action: "get_post", target: "post:푼 비밀번호 글", via: ["api"], expect: "blocked", say: "쓴 사람이 글 비밀번호나 공개 범위를 바꾼 뒤(판 번호가 올라감) / POSTPW_OPEN이 지난 뒤 / 로그아웃한 뒤 — 다시 물음(X1-13)", since: "B4" },
];
