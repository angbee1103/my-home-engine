import type { Line } from "../types";

/**
 * J. 휴지통(D7 5장 J · D2 4-6 · D3 10장 · X1-11 · 25 문서 6장 B6). J5(정리 뒤 저장소의 파일)는 날마다 도는 일(B14)에서.
 * 휴지통 목록은 "서버 그대로" 읽어요(지운 줄은 읽기 규칙에서 빠져서) — 그래서 can()과 문이 고르는 칸이 유일한 겹이라 서버 문 줄을 꼭 같이 둬요.
 * 해 보는 일은 tests/db/writes.test.ts의 PROBES.
 */
export const J: Line[] = [
  {
    id: "J1",
    who: "member2",
    action: "trash_list",
    target: "trash:남이 지운 글 · 댓글 · 게시판",
    via: ["api", "fake"],
    expect: "absent",
    say: "멤버: 남이 지운 것 보기 — 0 / 되살리기 · 영구 삭제 — 없음(아무것도 안 바뀜) · 내가 지운 것만 보이고 다룸",
    since: "B6",
  },
  {
    id: "J2",
    who: "co",
    delegates: "all",
    action: "trash_purge",
    target: "trash:지워진 멤버 1의 비공개 글",
    via: ["api", "fake"],
    expect: "notfound",
    say: "'모든 사람의 휴지통'을 맡은 공동 작성자에게 지워진 남의 비공개 글: 목록 0 · 게시판 줄의 글 수에 안 셈 · 되살리기 · 영구 삭제 없음 · 비워도 남음",
    since: "B6",
  },
  // ── SEC1: V1 보안 점검 1차(27 문서 2장 나) — 해 보는 일은 tests/db/sec1.test.ts ──
  {
    id: "J2-b",
    who: "co",
    delegates: "all",
    action: "trash_list",
    target: "trash:못 여는 비밀번호 글의 지운 댓글 · 지운 메모 낱장",
    via: ["api", "fake"],
    expect: "absent",
    say: "'모든 사람의 휴지통'을 맡은 공동 작성자에게 못 여는 비밀번호 글의 지운 댓글 · 메모 낱장: 줄은 보이되 이름 칸은 종류 이름뿐(내용 앞머리 0) — 비밀번호를 풀면 · 쓴 사람 · 주인에게는 앞머리가 보임",
    since: "SEC1",
  },
  {
    id: "J3",
    who: ["guest", "member1", "co", "owner"],
    action: "get_post",
    target: "post:휴지통에 간 글 · 그 글의 댓글 · 사진",
    via: ["api", "fake"],
    expect: "notfound",
    say: "휴지통에 간 글 · 댓글 · 사진의 주소 — 없음(주인 · 지운 사람도 · 휴지통 화면에서만 보여요)",
    since: "B6",
  },
  {
    id: "J4",
    who: ["owner", "co"],
    action: "trash_restore",
    target: "trash:게시판째 휴지통에 간 게시판 안의, 따로 지운 글",
    via: ["api", "fake"],
    expect: "blocked",
    say: "게시판이 지워져 있는 글 되살리기 — 막힘(까닭 board_in_trash · 게시판부터) · 게시판을 되살리면 메뉴 맨 아래로 · 같은 이름이 있으면 뒤에 2",
    since: "B6",
  },
  {
    id: "J6",
    who: "co",
    delegates: "all",
    action: "trash_empty",
    target: "trash:휴지통의 게시판 줄",
    via: ["api", "fake"],
    expect: "denied",
    say: "두 스위치를 다 켠 공동 작성자: 휴지통의 게시판 줄 영구 삭제 — 거절 / 비워도 그 줄은 남음(X1-11) · 주인이 비우면 전부 · 관리 기록 한 줄",
    since: "B6",
  },
  // ── B14: 날마다 도는 일의 휴지통 정리(해 보는 일은 tests/db/daily.test.ts) ──
  {
    id: "J5",
    who: "everyone",
    action: "daily.trash",
    target: "trash:TRASH_DAYS가 지난 글 · 게시판 · 사진",
    via: ["meta"],
    expect: "absent",
    say: "영구 삭제 · TRASH_DAYS가 지난 휴지통 정리 뒤: 줄 · 사진 원본 · 보기용 · 작은 그림이 DB에도 저장소에도 없음 — 아직 안 지난 것 · 휴지통 밖의 것은 그대로",
    since: "B14",
  },
];
