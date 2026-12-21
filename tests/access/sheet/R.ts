import type { Line } from "../types";

/**
 * R. 동시에 누를 때 "한 번만"(D7 5장 R + D8 19-4의 R19 ~ R23). 두 요청을 같은 순간에 보내고, 값이 한 번만 바뀌었는지 봐요.
 * B2에서 켠 것은 계정 쪽 다섯 줄이에요(R20의 글 비밀번호 몫은 B4에서 꼬리표로).
 */
export const R: Line[] = [
  { id: "R1", who: "guest", action: "setup_create", target: "setup:주인이 없는 홈", via: ["api"], expect: "ok", say: "주인 계정 만들기를 둘이 동시에 — 한 명만 주인이 되고 늦은 쪽은 없는 길과 같은 답", since: "B2" },
  { id: "R2", who: "guest", action: "join_apply", target: "invite:남은 횟수 1", via: ["api"], expect: "ok", say: "초대 코드의 남은 횟수 1에 두 사람이 동시에 — 한 사람만 신청되고 늦은 쪽은 틀린 코드와 같은 말", since: "B2" },
  { id: "R3", who: "guest", action: "reset_set", target: "reset:같은 코드", via: ["api"], expect: "ok", say: "다시 정하기 코드를 두 곳에서 동시에 씀 — 비밀번호는 한 번만 바뀌고 늦은 쪽은 틀린 코드와 같은 말", since: "B2" },
  { id: "R4", who: "guest", action: "join_apply", target: "join:같은 아이디 · 닮은 닉네임", via: ["api"], expect: "ok", say: "같은 아이디 · 닮은 닉네임으로 동시에 신청 — 한쪽만 되고 늦은 쪽은 '이미 쓰는 아이디 / 이름'", since: "B2" },
  { id: "R19", who: ["owner", "co", "pending"], action: "join_decide", target: "join:승인 · 거절 · 신청 취소가 겹침", via: ["api"], expect: "ok", say: "같은 신청을 승인 · 거절 · 신청 취소가 동시에 — 먼저 닿은 쪽 하나만 되고 늦은 쪽은 '없음'(역할이 두 번 바뀌거나 지운 신청이 되살아나지 않아요)", since: "B3" },
  { id: "R20", who: "guest", action: "sign_in", target: "account:틀린 비밀번호 · 코드 · 설치 비밀 값 100번", via: ["api"], expect: "blocked", say: "틀린 비밀번호 · 다시 정하기 코드 · 설치 비밀 값을 한꺼번에 100번 — 잠금 횟수만큼만 실제로 견줘 보고 나머지는 잠김", since: "B2" },
  { id: "R20-b", who: "guest", action: "post_unlock", target: "post:비밀번호 글 · 틀린 비밀번호 100번", via: ["api"], expect: "blocked", say: "틀린 글 비밀번호를 한꺼번에 100번 — POSTPW_LOCK만큼만 실제로 견줘 보고 나머지는 잠김(맞는 비밀번호를 섞어도 열리지 않음)", since: "B4" },
  { id: "R17", who: ["owner", "member1"], action: "comment_create", target: "post:지우는 중인 글 · 게시판", via: ["api"], expect: "notfound", say: "글 · 게시판을 지우는 순간 다른 사람이 댓글 · 고치기 — 지운 뒤에 닿은 요청은 없는 것으로 답함(반쯤 붙은 댓글 0)", since: "B6" },
  { id: "R18", who: "owner", action: "post_trash", target: "post:여러 개 중 하나가 도중에 사라짐", via: ["api"], expect: "notfound", say: "한꺼번에 지우기 · 되살리기 · 영구 삭제가 중간에 실패 — 통째로 취소(아무것도 안 바뀜)", since: "B6" },
  { id: "R21", who: ["owner", "co"], action: "trash_purge", target: "trash:같은 글을 영구 삭제와 되살리기가 동시에", via: ["api"], expect: "ok", say: "영구 삭제와 되살리기가 겹침 — 한쪽만 되고 늦은 쪽은 없음 · 반쯤 지워진 것 0(댓글 · 사진 줄이 남거나 글만 남는 일 없음)", since: "B6" },
  { id: "R22", who: ["owner", "member1"], action: "backup_import", target: "backup:가져오기 · 되돌리기가 도는 동안의 글쓰기", via: ["api"], expect: "ok", say: "가져오기 · 되돌리기(바꾸기)가 도는 동안 다른 사람이 글을 쓰면 — 그 글쓰기는 끝날 때까지 기다리고, 홈은 백업의 모습 + 그 뒤의 글쓰기(반만 섞인 모습 0 · 반쯤 지워진 게시판 0)", since: "B15" },
];
