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
  // ── 세계형(W1-①) — 해 보는 일은 tests/db/world.test.ts ──
  { id: "R4-w", who: "member1", action: "w_create", target: "world:같은 이름", via: ["api"], expect: "ok", say: "같은 이름의 세계를 동시에 만들기 — 한쪽만 되고 늦은 쪽은 '이미 있는 이름'(같은 번호표로 두 번 보내면 세계는 하나 · 답은 같음)", since: "W1-1" },
  { id: "R2-w", who: ["guest", "member2"], action: "w_link_use", target: "link:남은 횟수 1", via: ["api"], expect: "ok", say: "세계 초대 링크의 남은 횟수 1에 두 사람이 동시에(가입 신청이든 [초대 받기]든) — 한 사람만 되고 늦은 쪽은 틀린 링크와 같은 말", since: "W1-2" },
  { id: "R23", who: ["member2", "pending"], action: "w_link_use", target: "link:같은 사람이 두 기기에서", via: ["api"], expect: "ok", say: "같은 사람이 같은 세계 초대 링크를 두 기기에서 동시에 — 횟수는 한 번만 줄어요(이미 이어진 사람 · GM이 눌러도 안 줄어요)", since: "W1-2" },
  { id: "R5", who: "member1", action: "w_cogm_set", target: "world:공동 GM의 마지막 자리", via: ["api"], expect: "ok", say: "공동 GM의 마지막 한 자리에 두 사람을 동시에 — 한 사람만 들어가고 늦은 쪽은 '자리가 다 찼어요'(세계의 마지막 한 자리는 캐릭터가 생기는 W1-③에서 꼬리표로)", since: "W1-1" },
  { id: "R6", who: ["member1", "member2"], action: "w_gm_answer", target: "world:GM 넘기기의 수락과 취소", via: ["api"], expect: "ok", say: "GM 넘기기의 수락과 취소가 동시에 — 먼저 닿은 쪽만(GM이 둘이거나 없는 일 0)", since: "W1-1" },
  { id: "R6-status", who: ["member1", "member2"], action: "w_status", target: "world:진행 상태", via: ["api"], expect: "ok", say: "GM과 공동 GM이 진행 상태를 동시에 다른 값으로 — 먼저 닿은 쪽만 되고 늦은 쪽은 '방금 다른 사람이 먼저 했어요'", since: "W1-1" },
  // ── 세계형(W1-③) — 해 보는 일은 tests/db/world-char.test.ts ──
  { id: "R4-char", who: ["member2", "co"], action: "w_char_make", target: "char:같은 이름", via: ["api"], expect: "ok", say: "같은 이름의 캐릭터를 동시에 만들기 — 한쪽만 되고 늦은 쪽은 '이미 있는 이름'(같은 번호표로 두 번 보내면 캐릭터는 하나)", since: "W1-3" },
  { id: "R5-char", who: ["member2", "co"], action: "w_char_make", target: "world:마지막 한 자리", via: ["api"], expect: "ok", say: "세계의 마지막 한 자리에 두 사람이 동시에 참여 · 승인 — 넘지 않고 늦은 쪽은 '자리가 다 찼어요'", since: "W1-3" },
  { id: "R6-char", who: ["member1", "member2"], action: "w_char_decide", target: "char:같은 신청", via: ["api"], expect: "ok", say: "GM과 공동 GM이 같은 캐릭터를 동시에 승인 · 거절 / 승인과 신청 취소가 동시에 — 먼저 닿은 쪽만", since: "W1-3" },
  // ── 세계형(W2-①) — 해 보는 일은 tests/db/world-play.test.ts ──
  { id: "R8", who: ["member1", "co"], action: "w_msg_send", target: "room:완료와 글 보내기", via: ["api"], expect: "ok", say: "방 완료(세계 완결 · 방에서 빼기)와 글 보내기가 동시에 — 닿은 순서대로: 글이 남거나 거절되거나 둘 중 하나 · 완료 줄 뒤에 글이 붙는 일 0(고치는 중에 GM이 지움은 W2-③에서 꼬리표로)", since: "W2-1" },
  { id: "R15", who: "co", action: "w_msg_send", target: "room:같은 번호표로 두 번", via: ["api"], expect: "ok", say: "글 보내기 · 방 만들기를 두 번 누름(끊겨서 다시 보냄) — 한 번만 · 답은 같음", since: "W2-1" },
  { id: "R15-order", who: ["co", "co2", "member1"], action: "w_msg_send", target: "room:여럿이 한꺼번에", via: ["api"], expect: "ok", say: "한 방에 여럿이 한꺼번에 보내도 빠지는 글 0 · 같은 때 0 · '이 뒤의 글'이 놓치는 줄 0", since: "W2-1" },
  { id: "R8-gone", who: ["member1", "co"], action: "w_msg_edit", target: "msg:고치는 중에 GM이 지움", via: ["api"], expect: "ok", say: "고치는 중에 GM이 그 글을 지움(동시에 · 그 뒤에) — 지우기가 이겨요: 끝 모습은 늘 'GM이 지운 메시지예요' · 글 0", since: "W2-3" },
  { id: "R15-dice", who: "co", action: "w_dice", target: "room:같은 번호표로 두 번", via: ["api"], expect: "ok", say: "주사위를 두 번 누름(끊겨서 다시 보냄) — 한 번만 굴러요 · 답도 같음", since: "W2-3" },
  // ── 세계형(W3-②) — 해 보는 일은 tests/db/world-trade.test.ts ──
  { id: "R12", who: ["co", "co2"], action: "w_trade_answer", target: "trade:수락이 겹침 · 수락과 취소가 겹침", via: ["api"], expect: "ok", say: "같은 교환을 두 기기에서 수락 / 수락과 취소가 동시에 — 먼저 닿은 쪽 하나만 · 양쪽 가방은 한 번만 바뀌고 반쯤 옮겨진 물건 0", since: "W3-2" },
  { id: "R12-give", who: "co", action: "w_give", target: "char:마지막 하나를 두 기기에서", via: ["api"], expect: "ok", say: "마지막 하나를 두 기기에서 동시에 건넴 / 같은 번호표로 두 번 — 한 번만 건네지고 늦은 쪽은 '그사이 없어진 물건'", since: "W3-2" },
  { id: "R12-full", who: ["co", "co2"], action: "w_trade_answer", target: "trade:받는 쪽 가방이 가득", via: ["api"], expect: "blocked", say: "교환 · 주기에서 한쪽 가방에 다 안 들어가면 통째로 안 됨(보이되 막힘 · 양쪽 가방 그대로 · 교환은 기다리는 채로)", since: "W3-2" },
  { id: "R12-claim", who: "co", action: "w_claim_take", target: "claim:[받기]를 두 번", via: ["api"], expect: "ok", say: "〈받을 것〉의 [받기]를 두 기기에서 동시에 · 같은 번호표로 두 번 — 한 번만 들어오고 늦은 쪽은 '그사이 없어진 물건'", since: "W3-2" },
  { id: "R9", who: ["co", "co2"], action: "w_press", target: "room:한 방에서 두 사람이 다른 진입을 동시에", via: ["api"], expect: "ok", say: "한 방에서 두 사람이 다른 진입을 동시에 — 하나만 돌고 늦은 쪽은 '진행 중'(늦은 쪽 횟수는 안 깎임) · 세계에 하나인 횟수를 두 방이 동시에 써도 한 번만", since: "W4-1" },
  { id: "R9-tick", who: ["co", "co2", "member1"], action: "w_tick", target: "run:제한시간이 끝난 선택지", via: ["api"], expect: "ok", say: "제한시간이 끝난 뒤 여러 사람이 한꺼번에 [시간 끝]을 보내고 · 마지막 표와 겹쳐도 — 결과는 한 번(카드 하나 · 갈래 줄 하나)", since: "W4-1" },
  { id: "R10", who: "co", action: "w_press", target: "char:같은 캐릭터가 두 방에서 동시에", via: ["api"], expect: "ok", say: "같은 캐릭터로 두 방의 진입을 동시에 — 하나만(늦은 쪽은 '다른 방에서 진행 중')", since: "W4-1" },
  // ── W4-③ — 흐름 블록: 해 보는 일은 tests/db/world-flow.test.ts ──
  { id: "R7", who: ["co", "co2"], action: "w_press", target: "world:두 방이 동시에 일차 넘기기", via: ["api"], expect: "ok", say: "두 방에서 거의 동시에 일차 +1 — 한 번만 오르고 방마다 일차 줄 하나(늦은 쪽은 GM 줄 '이미 N일차')", since: "W4-3" },
  { id: "R14", who: ["co", "co2", "member1"], action: "w_answer", target: "run:투표 마감 · 퍼즐의 남은 기회 · 제한시간 끝", via: ["api"], expect: "ok", say: "마지막 표와 [시간 끝]이 겹침 · 동시에 낸 퍼즐 답 · 여러 사람이 한꺼번에 보낸 제한시간 끝 — 결과는 한 번(닿은 차례)", since: "W4-3" },
  { id: "R28", who: ["co", "member1"], action: "w_press", target: "room:플래그(같은 방 전원)를 켜는 순간 사람이 드나듦", via: ["api"], expect: "ok", say: "[플래그 · 같은 방 전원]을 켜는 누르기와 방에 캐릭터 넣기 · 빼기가 겹쳐도 — 그 순간 방에 든 캐릭터로만 정해져요(반쯤 켜진 사람 0 · 나중에 든 사람은 안 켜짐)", since: "W4-2" },
  { id: "R26", who: "co", seat: "in_room", action: "w_press", target: "run:[이동 · 누른 사람]이 중간에 실패", via: ["api"], expect: "ok", say: "[이동 · 누른 사람]이 새 방을 만들다 실패 — 통째로 없던 일(원래 방 · 캐릭터 · 줄 · 횟수 · 흐름 그대로 · 새 방 0)", since: "W5-1" },
  { id: "R25", who: ["co", "co2"], seat: "in_room", action: "w_press", target: "world:두 방이 동시에 일차 +1 · 세계 일차 기준 행동 횟수", via: ["api"], expect: "ok", say: "두 방이 거의 동시에 일차 +1 → 세계 일차 기준 행동 횟수는 한 번만 채워짐 · GM이 일차를 낮췄다 다시 올려도 같은 일차에서는 또 안 채워짐(게이지 · 펫 배고픔은 W7-4)", since: "W5-3" },
  { id: "R12-act", who: "co", seat: "in_room", action: "w_move", target: "place:이동 비용 '행동 횟수'가 한 명 모자람", via: ["api"], expect: "blocked", say: "이동 비용에 행동 횟수가 있고 한 명이 모자라면 전부 안 됨 — 누구의 행동 횟수 · 화폐도 안 깎이고 방 · 턴 그대로(R12의 W5 꼬리표)", since: "W5-3" },
  { id: "R27", who: "co", seat: "in_room", action: "w_press", target: "run:내보내기와 진입 누름 · 방 들어가기가 겹침", via: ["api"], expect: "ok", say: "내보내기와 그 방의 진입 누름 · 방 들어가기가 동시에 — 차례대로(내보내기 장소의 방을 같이 잠금) · 결과가 한 가지(내보내진 캐릭터는 그 장소의 방에 없음)", since: "W5-2" },
  { id: "R13", who: ["co", "co2"], seat: "in_room", action: "w_shop_buy", target: "item:재고 1개 남은 물건", via: ["api"], expect: "ok", say: "재고 1개 남은 물건을 두 사람이 동시에 삼 / 같은 번호표로 두 번 — 한 사람만 · 늦은 쪽은 '방금 다 나갔어요' · 화폐 · 가방 · 재고가 한 번만 바뀜", since: "W6-1" },
  { id: "R29", who: ["co"], seat: "in_room", action: "w_quest_done", target: "quest:같은 퀘스트를 두 번 완료", via: ["api"], expect: "ok", say: "같은 퀘스트 [완료하기]를 두 기기에서 동시에 / 같은 번호표로 두 번 — 보상 · 건네기 · 호감도가 한 번만(늦은 쪽은 '받지 않은 퀘스트')", since: "W6-2" },
  { id: "R30", who: ["co", "co2"], seat: "in_room", action: "w_quest_done", target: "quest:같이 하는 퀘스트를 두 방에서", via: ["api"], expect: "ok", say: "같이 하는 두 사람이 서로 다른 방에서 [완료하기]를 동시에 — 한 번만 끝나고 물건은 필요한 만큼만 나가고 보상은 한 사람에 한 번씩", since: "W6-2" },
  // ── W7-① 제작 · 키우기(D11-W7-1 6장) — 해 보는 일은 tests/db/world-craft.test.ts ──
  { id: "R31", who: "co", seat: "in_room", action: "w_craft_make", target: "recipe:재료가 한 번 치", via: ["api"], expect: "ok", say: "재료가 한 번 치만 있을 때 두 기기에서 동시에 [만들기] — 한 번만(늦은 쪽은 재료가 모자람) · 재료 · 완성품 · 행동 횟수가 한 번만 바뀜", since: "W7-1" },
  { id: "R32", who: "co", seat: "in_room", action: "w_farm_reap", target: "plot:같은 칸을 동시에", via: ["api"], expect: "ok", say: "같은 칸을 동시에 [거두기] · 빈 칸 하나에 동시에 [심기] — 한 번만 · 수확물 · 씨앗이 한 번만 바뀜", since: "W7-1" },
  { id: "R15-craft", who: "co", seat: "in_room", action: "w_craft_take", target: "job:같은 번호표로 두 번", via: ["api"], expect: "ok", say: "제작 · 완성품 받기를 같은 번호표로 두 번 누름(끊겨서 다시 보냄) — 한 번만 · 답은 같음(R15의 제작 몫)", since: "W7-1" },
  { id: "R15-reap", who: "co", seat: "in_room", action: "w_farm_reap", target: "plot:같은 번호표로 두 번", via: ["api"], expect: "ok", say: "심기 · 거두기를 같은 번호표로 두 번 누름(끊겨서 다시 보냄) — 한 번만 · 답은 같음(R15의 수확 몫)", since: "W7-1" },
  // ── W7-② 거점 · 공동 창고(D11-W7-2 6장) — 해 보는 일은 tests/db/world-base.test.ts ──
  { id: "R33", who: ["co", "co2"], seat: "in_room", action: "w_base_build", target: "fac:같은 시설을 동시에", via: ["api"], expect: "ok", say: "같은 베이스캠프의 같은 시설을 둘이 동시에 [짓기] — 같은 방 · 서로 다른 방에서 — 레벨은 하나씩만 오르고 늦은 쪽은 그때의 다음 레벨 비용으로 다시 셈(모자라면 거절 · 비용 그대로)", since: "W7-2" },
  { id: "R34", who: ["co", "co2"], seat: "in_room", action: "w_store_put", target: "box:마지막 칸 · 비용과 겹침", via: ["api"], expect: "ok", say: "공동 창고의 마지막 칸에 둘이 동시에 넣기 / 꺼내기와 거점 비용이 겹침 — 칸 수 · 개수가 안 넘침 · 늦은 쪽은 거절", since: "W7-2" },
  { id: "R13-store", who: ["co", "co2"], seat: "in_room", action: "w_store_take", target: "item:공동 창고의 마지막 하나", via: ["api"], expect: "ok", say: "공동 창고의 마지막 하나를 둘이 동시에 꺼내기 — 한 사람만(R13의 창고 몫)", since: "W7-2" },
  { id: "R15-base", who: "co", seat: "in_room", action: "w_base_build", target: "fac:같은 번호표로 두 번", via: ["api"], expect: "ok", say: "짓기를 같은 번호표로 두 번 누름(끊겨서 다시 보냄) — 한 번만 · 답은 같음(R15의 거점 몫)", since: "W7-2" },
  { id: "R15-store", who: "co", seat: "in_room", action: "w_store_take", target: "item:같은 번호표로 두 번", via: ["api"], expect: "ok", say: "창고에 넣기 · 꺼내기 · 승인을 같은 번호표로 두 번 누름 — 한 번만 · 답은 같음(R15의 창고 몫)", since: "W7-2" },
  // ── W7-③ 편지 · 통신(D11-W7-3 5장) — 해 보는 일은 tests/db/world-letter.test.ts ──
  { id: "R35", who: "co2", seat: "in_room", action: "w_letter_take", target: "letter:두 기기에서 동시에 · 같은 번호표로 두 번", via: ["api"], expect: "ok", say: "[같이 온 것 받기]를 두 기기에서 동시에 · 같은 번호표로 두 번 — 물건은 한 번만", since: "W7-3" },
  { id: "R36", who: "co", seat: "in_room", action: "w_letter_send", target: "item:마지막 하나", via: ["api"], expect: "ok", say: "마지막 물건 하나를 편지에 붙이기와 주기 · 창고 넣기가 겹침 — 한쪽만 · 늦은 쪽은 거절", since: "W7-3" },
  { id: "R37", who: "co2", seat: "in_room", action: "w_due", target: "world:예약과 화면이 같은 순간", via: ["api"], expect: "ok", say: "1분 예약과 \"누가 세계를 열 때\"가 같은 순간에 같은 것을 봄 — 알림은 한 번(수도 안 겹침)", since: "W7-3" },
  { id: "R15-letter", who: "co", seat: "in_room", action: "w_letter_send", target: "letter:같은 번호표로 두 번", via: ["api"], expect: "ok", say: "편지 보내기 · 무전 보내기를 같은 번호표로 두 번(끊겨서 다시 보냄) — 한 번만 · 답은 같음(R15의 편지 몫)", since: "W7-3" },
  // ── W7-④ 펫 · 생존 게이지(D11-W7-4 8장) — 해 보는 일은 tests/db/world-pet.test.ts ──
  { id: "R25-gauge", who: ["co", "co2"], seat: "in_room", action: "w_press", target: "world:두 방이 동시에 일차 +1 · 게이지", via: ["api"], expect: "ok", say: "두 방이 동시에 일차 +1: \"세계 일차마다\" 게이지 — 한 번만(R25의 게이지 몫)", since: "W7-4" },
  { id: "R25-pet", who: ["co", "co2"], seat: "in_room", action: "w_press", target: "world:두 방이 동시에 일차 +1 · 펫 배고픔", via: ["api"], expect: "ok", say: "두 방이 동시에 일차 +1: \"세계 일차마다\" 배고픈 펫 — 한 번만(R25의 펫 몫)", since: "W7-4" },
  { id: "R38", who: "co", seat: "in_room", action: "w_pet_feed", target: "item:먹이 하나를 두 기기에서", via: ["api"], expect: "ok", say: "같은 먹이 하나를 두 기기에서 동시에 · 같은 번호표로 두 번 — 한 번만", since: "W7-4" },
  { id: "R40", who: ["co", "co2"], seat: "in_room", action: "w_item_use", target: "char:얻기와 알이 겹침", via: ["api"], expect: "ok", say: "[얻기: 펫]과 알 쓰기가 겹침 — 펫은 한 마리 · 나머지는 〈받을 것〉이나 알 그대로", since: "W7-4" },
  // ── W7-⑤ 유대 · 스킬 · 뽑기(D11-W7-5 5장) — 해 보는 일은 tests/db/world-bond.test.ts ──
  { id: "R39", who: "co", seat: "in_room", action: "w_draw", target: "item:비용이 있는 뽑기를 두 기기에서", via: ["api"], expect: "ok", say: "비용이 있는 뽑기를 두 기기에서 동시에(돈이 한 번 치만) · 같은 번호표로 두 번 — 비용도 결과도 한 번", since: "W7-5" },
  { id: "R41", who: "co", seat: "in_room", action: "w_skill_use", target: "char:하루 1번 스킬을 두 기기에서", via: ["api"], expect: "ok", say: "하루 1번 스킬을 두 기기에서 동시에 · 같은 번호표로 두 번 — 한 번만", since: "W7-5" },
  { id: "R42", who: "co", seat: "in_room", action: "w_craft", target: "char:다음 2번 제작 효과를 두 기기에서", via: ["api"], expect: "ok", say: "\"다음 2번\" 제작 효과가 걸린 캐릭터로 두 기기에서 동시에 제작 · 같은 번호표로 두 번 — 번마다 하나씩만 줄고 두 번 뒤에는 없음", since: "W7-6" },
  { id: "R43", who: "co", seat: "in_room", action: "w_skill_use", target: "char:겹 끝에 닿은 스킬을 두 기기에서", via: ["api"], expect: "ok", say: "겹 끝에 닿은 스킬을 두 기기에서 동시에 — 겹 수를 안 넘음(오래된 겹부터 바뀜)", since: "W7-6" },
  // ── W8-① 회복 · 전투(D11-W8-1 5장) — 해 보는 일은 tests/db/world-battle.test.ts ──
  { id: "R11", who: ["co", "co2"], seat: "in_room", action: "w_answer", target: "run:전투의 마지막 제출", via: ["api"], expect: "ok", say: "전투의 마지막 제출 둘이 동시에 / 마지막 제출과 제한시간 끝이 동시에 — 결과는 한 번 · 라운드는 하나만 넘어감", since: "W8-1" },
  { id: "R44", who: "co", seat: "in_room", action: "w_answer", target: "item:같은 번호표로 쏘기", via: ["api"], expect: "ok", say: "쏘기를 같은 번호표로 두 번 · 두 기기에서 동시에 — 탄환은 한 발만", since: "W8-1" },
  { id: "R45", who: ["co", "co2"], seat: "in_room", action: "w_due", target: "run:끝나기 2분 전 알림", via: ["api"], expect: "ok", say: "전투가 끝나기 2분 전 알림: 두 곳에서 같이 불려도 한 번 · 이미 낸 사람 · 끈 사람 · 그 방을 보고 있는 사람 = 0 · 종과 기기 알림의 글에 캐릭터 · 적 이름 0", since: "W8-1" },
  // ── W8-①-나 부활 · 상태이상 · 전투 스킬 — 해 보는 일은 tests/db/world-ail.test.ts · world-skill-battle.test.ts ──
  { id: "R46", who: "co", seat: "in_room", action: "w_answer", target: "char:전투당 1회 스킬", via: ["api"], expect: "ok", say: "전투당 1회 스킬을 두 기기에서 같이 냄 · 같은 번호표로 두 번 — 한 번만 쓰임", since: "W8-1b" },
  { id: "R47", who: ["co", "co2", "member1"], seat: ["dead", "in_room", "gm"], action: "w_revive", target: "char:부활이 겹침", via: ["api"], expect: "ok", say: "[부활하기]와 [부활시키기] · 부활 아이템이 동시에 — 한 번만 살아나고 줄도 하나 · 아이템은 헛되이 안 줄어듦", since: "W8-1b" },
  { id: "R48", who: ["co", "co2"], seat: "in_room", action: "w_play", target: "char:실제 시간으로 깎이는 상태이상", via: ["api"], expect: "ok", say: "실제 시간 상태이상을 두 곳에서 동시에 봄(1분 예약 · 세계를 엶 · 진입) — 그만큼 한 번만 깎임", since: "W8-1b" },
  // ── W8-②-가 추적자(D11-W8-2) — 해 보는 일은 tests/db/world-hunt.test.ts ──
  { id: "R24", who: ["co", "co2"], seat: "in_room", action: "w_press", target: "run:추적자와 진입이 겹침", via: ["api"], expect: "ok", say: "추적자 굴림과 같은 방의 진입 누름이 겹침 — 하나만 열림", since: "W8-2" },
  { id: "R49", who: ["co", "co2"], seat: "in_room", action: "w_answer", target: "run:마지막 도주 판정", via: ["api"], expect: "ok", say: "마지막 도주 판정을 두 기기에서 동시에 · 같은 번호표로 두 번 — 결과 · 벌은 한 번만", since: "W8-2" },
  // ── W8-②-나 변이 · 광기 · 수치 도달 문구(D11-W8-2) — 해 보는 일은 tests/db/world-body.test.ts ──
  { id: "R50", who: ["co", "co2"], seat: "in_room", action: "w_item_use", target: "char:변이 풀기와 유예 끝", via: ["api"], expect: "ok", say: "변이 풀기와 유예 끝이 겹침 — 풀렸거나 사망했거나 하나만 · 약은 헛되이 안 줄어듦", since: "W8-2b" },
  { id: "R51", who: ["co", "co2"], seat: "in_room", action: "w_answer", target: "run:변이 전투의 마지막 대답", via: ["api"], expect: "ok", say: "변이 전투의 마지막 대답을 두 기기에서 동시에 · 신청을 같은 번호표로 두 번 — 전투도 신청도 하나만", since: "W8-2b" },
  { id: "R52", who: ["co", "co2"], seat: "in_room", action: "w_tick", target: "char:끝에 닿은 것을 두 곳에서 봄", via: ["api"], expect: "ok", say: "끝에 닿은 캐릭터를 두 곳에서 동시에 봄(진입 · 시계 보기 · 세계를 엶) — 변이 · 광기 · 문구는 한 번만", since: "W8-2b" },
  // ── W8-③-가 페어 · 협동 스킬(D11-W8-3) — 해 보는 일은 tests/db/world-pair.test.ts ──
  { id: "R53", who: ["co", "co2"], seat: "in_room", action: "w_pair", target: "char:페어 수락이 겹침", via: ["api"], expect: "ok", say: "한 칸 남은 사람에게 온 페어 신청 둘을 동시에 수락 · 수락과 신청 취소가 겹침 — 하나만", since: "W8-3" },
  { id: "R54", who: ["co", "co2"], seat: "in_room", action: "w_answer", target: "run:협동 스킬의 마지막 제출", via: ["api"], expect: "ok", say: "협동 스킬의 마지막 제출을 두 기기에서 동시에 · 같은 번호표로 두 번 — 효과 · 비용 · 횟수는 한 번만", since: "W8-3" },
  // ── W8-③-나 대련(D11-W8-3) — 해 보는 일은 tests/db/world-spar.test.ts ──
  { id: "R55", who: ["co", "co2"], seat: "in_room", action: "w_answer", target: "run:대련의 수락과 취소", via: ["api"], expect: "ok", say: "대련의 수락과 신청 취소가 겹침 · 수락을 두 기기에서 동시에 — 하나만 · 걸린 것은 시작했거나 풀렸거나", since: "W8-3b" },
  { id: "R56", who: ["co", "co2"], seat: "in_room", action: "w_answer", target: "item:대련의 끝과 걸린 물건", via: ["api"], expect: "ok", say: "대련의 끝과 걸린 물건 쓰기가 다른 방에서 겹침 — 정산은 한 번 · 물건은 한 곳에만", since: "W8-3b" },
  // ── W9-① 세계 설정(D11-W9-1) ──
  { id: "R16", who: ["member1", "member2"], seat: ["gm", "cogm"], action: "w_save", target: "world:두 GM이 같은 칸", via: ["api"], expect: "ok", say: "두 GM이 같은 설정 칸을 저장 — 덮어쓰지 않고 겹친 칸만 물음 · 다른 칸은 둘 다 들어감 · 동시에 눌러도 하나만(목록 항목은 W9-2 · 진입은 W9-4에서 꼬리표로)", since: "W9-1" },
  { id: "R16-list", who: ["member1", "member2"], seat: ["gm", "cogm"], action: "w_list_save", target: "list:두 GM이 같은 항목", via: ["api"], expect: "ok", say: "두 GM이 같은 목록 항목을 저장 — 덮어쓰지 않고 그 항목만 물음 · 다른 항목은 둘 다 들어감 · 동시에 눌러도 하나만", since: "W9-2" },
  { id: "R57", who: ["member1", "co"], seat: ["gm", "in_room"], action: "w_list_save", target: "list:지우기와 얻기", via: ["api"], expect: "ok", say: "GM이 항목을 지우는 것과 참여자가 그것을 받는 것이 겹침 — 하나만 · 이름 없는 물건이 안 남아요", since: "W9-2" },
  { id: "R58", who: ["co", "co2"], seat: "in_room", action: "w_item_use", target: "item:여러 개 쓰기가 겹침", via: ["api"], expect: "ok", say: "여러 개 쓰기 · 여러 개 버리기를 두 기기에서 동시에 · 같은 번호표로 두 번 — 가진 수를 안 넘고 실제로 쓴 수만 줄어듦", since: "W9-2c" },
  { id: "R59", who: ["co", "co2"], seat: "in_room", action: "w_store_drop", target: "item:버리기와 꺼내기", via: ["api"], expect: "ok", say: "공동 창고의 같은 물건을 한 사람은 버리고 한 사람은 꺼냄 · 같은 번호표로 두 번 버림 — 하나만 되고, 물건이 늘거나 두 번 줄지 않음", since: "W9-2d" },
  { id: "R16-place", who: ["member1", "member2"], seat: ["gm", "cogm"], action: "w_place_save", target: "place:겹친 저장", via: ["api"], expect: "ok", say: "두 GM이 같은 장소를 저장 — 그 장소만 물어보고 다른 장소는 둘 다 들어감 · 동시에 눌러도 하나만 · 지도 · 공통은 한 묶음", since: "W9-3b" },
  { id: "R60", who: ["member1", "co"], seat: ["gm", "in_room"], action: "w_place_save", target: "place:지우기와 들어가기", via: ["api"], expect: "ok", say: "GM이 장소를 지우는 것과 방이 그 장소로 옮겨 가는 것이 겹침 — 하나만 · 없는 장소에 있는 방이 안 남아요", since: "W9-3b" },
  { id: "R16-entry", who: ["member1", "member2"], seat: ["gm", "cogm"], action: "w_block_save", target: "entry:겹친 저장", via: ["api"], expect: "ok", say: "두 GM이 같은 진입을 저장 — 그 진입만 물어보고 다른 진입은 둘 다 들어감 · 동시에 눌러도 하나만 · 같은 번호표로 두 번이면 한 번", since: "W9-4" },
  { id: "R61", who: ["member1", "member2"], seat: ["gm", "cogm"], action: "w_block_save", target: "entry:장소 · 플래그 지우기와 저장", via: ["api"], expect: "ok", say: "한 GM이 장소나 플래그를 지우는 것과 다른 GM이 그것을 쓰는 진입을 저장하는 것이 겹침 — 하나만 · 없는 곳을 가리키는 진입이 안 남아요", since: "W9-4" },
  { id: "R62", who: ["member1", "co"], seat: ["gm", "in_room"], action: "w_tool_save", target: "char:적용과 참여자의 행동", via: ["api"], expect: "ok", say: "GM의 적용과 참여자의 행동(물건 쓰기)이 같은 순간 — 늦은 GM은 그사이 바뀐 값을 다시 확인 · 참여자의 것은 안 사라짐 · 같은 번호표로 두 번이면 한 번", since: "W9-5" },
  { id: "R63", who: ["member1", "member2"], seat: ["gm", "cogm"], action: "w_tool_save", target: "char:두 GM의 같은 값", via: ["api"], expect: "ok", say: "두 GM이 같은 값을 같은 순간에 적용 — 하나만 들어가고 늦은 쪽에 지금 값을 알려 줌", since: "W9-5" },
  // 9단계 뒤 짧은 검토(D11-review-9) — 서로 다른 화면의 저장이 겹칠 때(항목의 고친 차례 번호로는 못 막는 자리) · 해 보는 일은 tests/db/world-review9.test.ts
  { id: "R64", who: ["member1", "member2"], seat: ["gm", "cogm"], action: "w_list_save", target: "list:새로 쓰게 하는 저장과 지우기", via: ["api"], expect: "ok", say: "한 GM이 아이템을 새로 쓰게 하는 저장(세계 설정의 시작 아이템 · 블록 편집기의 새 진입 · 목록의 다른 항목)과 다른 GM이 그 아이템을 지우는 저장이 겹침 — 하나만 · 없는 것을 가리키는 칸이 안 남아요", since: "W9-6" },
  // ── W10-①-가(D11-W10-1) ──
  { id: "R65", who: "co", seat: "in_room", action: "w_heal", target: "char:남은 회복 1번", via: ["api"], expect: "ok", say: "남은 회복 1번을 두 기기에서 같은 순간에 씀 — 한 번만 되고 횟수가 0 아래로 안 가요", since: "W10-1" },
  { id: "R66", who: ["member1", "member2"], seat: ["gm", "cogm"], action: "w_hand_give", target: "handout:같은 캐릭터에게", via: ["api"], expect: "ok", say: "같은 핸드아웃을 두 GM이 같은 캐릭터에게 같은 순간에 줌 · 공개하기를 두 번 — 한 번만 들어가고 카드도 한 장", since: "W10-1" },
];
