import type { Line } from "../types";

/**
 * D. 잠금 줄 · 목록 · 검색(D7 5장 D · D9 5장 ★ 줄 · 25 문서 6장 B4 · B7의 D12).
 * 서버 문(api)과 가짜 문(fake)에 같은 일을 해 보고 답이 같은지 봐요. 해 보는 일은 tests/db/boards.test.ts의 PROBES.
 */
const GUESTY = ["guest", "pending", "rejected", "world_only"] as const;

export const D: Line[] = [
  { id: "D1", who: [...GUESTY], action: "list_posts", target: "post:멤버 공개 글의 잠금 줄", via: ["api", "fake"], expect: "absent", say: "멤버 공개 글의 잠금 줄에는 글 번호 · 종류(lock · vis)뿐 — 제목 · 날짜 · 태그 · 쓴 사람 · 그림 0", since: "B4" },
  { id: "D2", who: [...GUESTY, "member2"], action: "list_posts", target: "post:비밀번호 글의 잠금 줄", via: ["api", "fake"], expect: "absent", say: "비밀번호 글의 잠금 줄에는 제목 · 날짜뿐 — 본문 · 태그 · 쓴 사람 · 그림 0", since: "B4" },
  { id: "D3", who: [...GUESTY, "member2"], action: "list_posts", target: "board:'숨기기' 게시판(기록)", via: ["api", "fake"], expect: "absent", say: "'숨기기' 게시판: 잠금 줄 0 · '전체 N'에도 안 셈 · 남의 비공개 글은 어느 게시판에서든 줄 0", since: "B4" },
  { id: "D4", who: ["guest", "member2", "co", "owner"], action: "list_posts", target: "board:모든 게시판", via: ["api", "fake"], expect: "ok", say: "'전체 N' · 쪽 번호 · 한 쪽 개수는 읽을 수 있는 글 + 잠금 줄만 셈 — 사람마다 · 게시판마다 서버 문과 가짜 문이 같은 답", since: "B4" },
  { id: "D5", who: ["guest", "member2"], action: "list_posts", target: "tag:잠긴 글 · 비공개 글의 태그", via: ["api", "fake"], expect: "absent", say: "태그 줄 · 개수 · 태그로 거르기는 읽을 수 있는 글에서만(잠긴 글 · 남의 비공개 글의 태그 0)", since: "B4" },
  { id: "D6", who: ["guest", "member2"], action: "list_posts", target: "post:비밀번호 글 · 검색", via: ["api", "fake"], expect: "absent", say: "비밀번호 글: 제목의 말로 검색하면 잠금 줄 / 본문 · 태그의 말로는 0건", since: "B4" },
  { id: "D7", who: [...GUESTY], action: "list_posts", target: "post:멤버 공개 글 · 검색", via: ["api", "fake"], expect: "absent", say: "손님 쪽: 멤버 공개 글을 제목의 말로 검색 — 0건(잠금 줄도 안 나옴)", since: "B4" },
  { id: "D8", who: ["member2", "co"], action: "find_posts", target: "post:남의 비공개 글 · 검색 · 연관 포스트 찾는 창", via: ["api", "fake"], expect: "absent", say: "남의 비공개 글을 제목 · 본문의 말로 검색 · 연관 포스트 찾는 창 · 번호로 받기 — 0건", since: "B4" },
  { id: "D9", who: ["guest", "member2"], action: "get_post", target: "post:이전 · 다음 글", via: ["api", "fake"], expect: "absent", say: "이전 글 · 다음 글은 잠긴 글 · 남의 비공개 글을 건너뜀(읽을 수 있는 글끼리만)", since: "B4" },
  { id: "D10", who: [...GUESTY], action: "list_posts", target: "board:사진형 목록 · 앨범", via: ["api", "fake"], expect: "absent", say: "사진형 목록 · 앨범의 잠금 칸에 그림 · 대표 그림 번호 0", since: "B4" },
  { id: "D11", who: ["guest", "member2"], action: "list_posts", target: "board:'숨기기' 게시판의 비밀번호 글 · 검색", via: ["api", "fake"], expect: "absent", say: "'숨기기' 게시판의 비밀번호 글을 제목의 말로 검색 — 0건(잠금 줄도 안 나옴 · X1-18)", since: "B4" },
  { id: "D12", who: ["member1", "member2", "co", "owner"], action: "memo_update", target: "post:메모 맨 앞 고정 · 못 읽는 고정 타래", via: ["api", "fake"], expect: "ok", say: "★ 메모 맨 앞 고정의 한도(MEMO_PIN_MAX)는 그 사람이 읽을 수 있는 고정 타래만 셈 — 못 보는 고정 타래가 있어도 거절로 드러나지 않음 · 읽을 수 있는 고정이 다 차면 막힘(pin_full · D9 5-1 4번 · 해 보는 일은 tests/db/writes2.test.ts)", since: "B7" },
  { id: "D13", who: ["guest", "member2", "owner"], action: "list_posts", target: "post:포스팅 검색 · 본문", via: ["api", "fake"], expect: "ok", say: "★ 포스팅 검색은 본문의 말로도 찾되 읽을 수 있는 글에서만 · 비밀번호 글은 제목으로만(D9 5-1 5번)", since: "B4" },
  { id: "D14", who: ["co", "owner"], action: "board_admin_list", target: "board:제어판 게시판 목록의 글 수", via: ["api", "fake"], expect: "absent", say: "★ 제어판 게시판 목록 · 게시판을 지울 때 알려 주는 글 수는 보는 사람이 읽을 수 있는 글만 셈(공동 작성자에게 남의 비공개 글 수 0 · 휴지통 줄의 글 수는 B6)", since: "B4" },
];
