import type { Line } from "../types";

/**
 * O. 세계형 — 세계 안에서 누가 무엇을 하나(D7 O · D6a 10-2 · 10-3). 번호 · 켜는 묶음은 ../worldPlan.ts.
 * 볼 수 있는 세계의 거절 = 거절(forbidden) · 볼 수 없는 세계의 거절 = 없는 것처럼(notfound).
 */
export const O: Line[] = [
  { id: "O1-save", who: ["guest", "world_only", "member2", "co", "owner"], seat: ["in_room", "invited", "watcher"], action: "w_save", target: "world:live", via: ["api", "can"], expect: "denied", say: "세계 설정 저장은 GM · 공동 GM만(참여자 · 초대받은 사람 · 구경꾼 · 홈 주인 거절)", since: "W1-1" },
  { id: "O1-status", who: ["guest", "world_only", "member2", "co", "owner"], seat: ["in_room", "invited", "watcher"], action: "w_status", target: "world:live", via: ["api", "can"], expect: "denied", say: "진행 상태 바꾸기는 GM · 공동 GM만", since: "W1-1" },
  { id: "O2", who: "member2", seat: "cogm", action: "w_gm_offer", target: "world:live", via: ["api", "can"], expect: "denied", say: "공동 GM의 GM 넘기기 — 거절(요청 · 취소 둘 다)", since: "W1-1" },
  { id: "O2-cogm", who: "member2", seat: "cogm", action: "w_cogm_set", target: "world:live", via: ["api", "can"], expect: "denied", say: "공동 GM의 공동 GM 넣고 빼기 — 거절(자기를 빼는 것도 GM이 해요)", since: "W1-1" },
  { id: "O2-delete", who: "member2", seat: "cogm", action: "w_delete", target: "world:live", via: ["api", "can"], expect: "denied", say: "공동 GM의 세계 지우기 — 거절", since: "W1-1" },
  { id: "O2-answer", who: ["member2", "co", "owner"], action: "w_gm_answer", target: "world:live", via: ["api"], expect: "denied", say: "나에게 온 요청이 아닌 GM 넘기기를 수락 — 거절", since: "W1-1" },
  { id: "O2-pick", who: ["guest", "world_only", "member2", "co"], seat: ["cogm", "in_room", "watcher"], action: "w_member_pick", target: "world:live", via: ["api"], expect: "denied", leak: ["chestnut", "acorn"], say: "공동 GM · 넘길 사람을 고르는 홈 멤버 목록은 그 세계의 GM만(닉네임뿐 — 로그인 아이디 · 가입한 날 · 승인 대기 0 / GM이 없는 세계는 주인만)", since: "W1-1" },
  { id: "O10", who: ["member2", "world_only"], seat: "in_room", action: "world.copy", target: "world:live", via: ["can"], expect: "denied", say: "복제 허용이 꺼진 세계의 복제 / 스스로 나간 사람 · 세계 전용 멤버의 복제 — 안 보임(복제 문은 W10-③에서 꼬리표로)", since: "W1-1" },
  { id: "O11", who: "member1", seat: "gm", action: "w_cogm_set", target: "member:세계 전용 · 승인 대기", via: ["api"], expect: "denied", say: "세계 전용 멤버 · 승인 대기 · 거절됨을 공동 GM으로 넣기 · GM으로 넘기기 · 주인이 새 GM으로 정하기 — 값이 틀림", since: "W1-2" },
  { id: "O12", who: ["guest", "world_only", "member2", "co", "owner"], seat: ["in_room", "invited", "watcher"], action: "w_invite_people", target: "world:live", via: ["api"], expect: "denied", leak: ["chestnut", "acorn", "wanderer"], say: "초대 창의 사람 목록은 GM · 공동 GM만 · 닉네임과 '세계 전용 멤버' 표시 · 초대 상태뿐(아이디 · 가입한 날 · 승인 대기 0)", since: "W1-2" },
  { id: "O14", who: "member2", action: "member_role", target: "role:world_only", via: ["api"], expect: "ok", say: "멤버가 세계 전용 멤버로 내려가면 GM · 공동 GM 자리 · 받은 GM 넘기기 요청에서 빠지고(참여하던 세계는 그대로) 다음 요청부터 GM의 일이 거절 / 홈에서 나가면 손님", since: "W1-2" },
  { id: "O15", who: "co", seat: "cogm", delegates: "only:members", action: "member_role", target: "member:그 세계의 GM", via: ["api"], expect: "absent", say: "'멤버 관리'를 맡은 공동 작성자(그 세계의 공동 GM)가 GM인 멤버를 세계 전용으로 내리거나 내보내도 자기가 GM이 되지 않음 — 쉬는 중 · 주인이 새 GM을 정함", since: "W1-2" },
  { id: "O1-decide", who: ["guest", "world_only", "member2", "co2", "owner"], seat: ["in_room", "invited", "watcher"], action: "w_char_decide", target: "char:wait", via: ["api", "can"], expect: "denied", say: "캐릭터 승인 · 거절은 GM · 공동 GM만(참여자 · 구경꾼 · 홈 주인 · 신청한 본인은 거절 — 못 보는 캐릭터면 없는 것처럼)", since: "W1-3" },
  { id: "O13", who: "co2", action: "w_char_edit", target: "char:ok", via: ["api"], expect: "denied", say: "승인된 뒤 이름 · 스탯 · 특성 · 스킬을 고치는 길은 없음(값이 틀림 · 아무것도 안 바뀜) / 승인 전에는 사진 · 프로필도 거절", since: "W1-3" },
  { id: "O13-other", who: ["guest", "world_only", "member1", "member2", "co", "owner"], action: "w_char_edit", target: "char:남의 것", via: ["api"], expect: "denied", say: "남의 캐릭터 고치기 · 신청 취소 · 남의 거절된 캐릭터로 다시 신청 — GM도 거절", since: "W1-3" },
  { id: "O13-cancel", who: ["guest", "world_only", "member1", "co", "co2", "owner"], action: "w_char_cancel", target: "char:남의 신청", via: ["api"], expect: "denied", say: "신청 취소는 신청한 본인만 — GM도 거절(GM은 거절로) · 못 보는 사람에게는 없는 것처럼", since: "W1-3" },
  { id: "O13-max", who: "member2", action: "w_char_make", target: "world:한 사람당 1명", via: ["api", "can"], expect: "blocked", say: "정해진 캐릭터 수 넘기기 = 보이되 막힘(기다림 · 거절된 것도 세고, '제한 없음'에도 안전 끝이 있어요)", since: "W1-3" },
  { id: "O14-char", who: "member2", action: "member_kick", target: "char:나간 사람의 것", via: ["api"], expect: "ok", say: "홈에서 나가거나 내보내지면 승인된 캐릭터는 이름만 남은 '나간 캐릭터'(프로필 · 스탯 · 사진 0) · 기다리던 것 · 만들던 것은 지워져요", since: "W1-3" },
  // ── 대화방 · 글(W2-①) — 해 보는 일은 tests/db/world-play.test.ts · tests/unit/world-play.test.ts ──
  { id: "O3", who: ["guest", "pending", "rejected", "world_only", "owner"], seat: ["watcher", "invited", "dead"], action: "w_msg_send", target: "room:모두", via: ["api", "can"], expect: "denied", say: "구경꾼 · 초대만 받은 사람 · 사망 관전의 글 보내기 — 거절(사망한 캐릭터는 까닭을 알려 줘요)", since: "W2-1" },
  { id: "O3-make", who: ["guest", "pending", "rejected", "world_only", "owner"], seat: ["watcher", "invited", "dead"], action: "w_room_make", target: "world:열린 세계", via: ["api", "can"], expect: "denied", say: "방 만들기는 GM 쪽 · 살아 있는 캐릭터가 있는 참여자만(구경꾼 · 초대만 받은 사람 · 사망 관전 거절)", since: "W2-1" },
  { id: "O4", who: ["co", "co2", "world_only", "member1"], seat: ["in_room", "out_room", "dead", "gm"], action: "w_msg_send", target: "char:안 든 · 남의 · 사망한", via: ["api", "can"], expect: "denied", say: "그 방에 안 든 캐릭터로('모두' 방이어도) · 남의 캐릭터로 · 사망한 캐릭터로 글 쓰기 — 거절(GM도)", since: "W2-1" },
  { id: "O4-gm", who: ["co", "co2", "world_only", "owner", "guest"], seat: ["in_room", "out_room", "dead", "watcher"], action: "w_msg_send", target: "room:시스템 계정 · 직접 쓴 이름", via: ["api", "can"], expect: "denied", say: "시스템 계정 · 직접 쓴 이름으로 말하기는 GM 쪽만", since: "W2-1" },
  { id: "O5", who: ["co2", "world_only", "owner", "guest"], seat: ["in_room", "out_room", "dead", "watcher"], action: "w_room_done", target: "room:남이 만든 · GM이 만든", via: ["api", "can"], expect: "denied", say: "남이 만든 방 · GM이 만든 방의 완료 · 다시 열기 · 이름 · 참여자 넣고 빼기 — 거절(볼 수 없는 방이면 없는 것처럼)", since: "W2-1" },
  { id: "O5-name", who: ["co2", "world_only", "owner", "guest"], seat: ["in_room", "out_room", "dead", "watcher"], action: "w_room_name", target: "room:남이 만든 · GM이 만든", via: ["api"], expect: "denied", say: "남의 방 이름 바꾸기 — 거절 / 만든 사람 · GM 쪽은 됨(GM이 만든 방은 GM 쪽만)", since: "W2-1" },
  { id: "O5-chars", who: ["co2", "world_only", "owner", "guest"], seat: ["in_room", "out_room", "dead", "watcher"], action: "w_room_chars", target: "room:남이 만든 · GM이 만든", via: ["api"], expect: "denied", say: "남의 방에 넣고 빼기 — 자기 캐릭터를 스스로 넣는 것도 거절", since: "W2-1" },
  { id: "O8", who: ["co", "member1"], seat: ["in_room", "gm"], action: "w_msg_send", target: "world:쉬는 중", via: ["api", "can"], expect: "ok", say: "쉬는 중에도 대화 · 들어가기는 돼요(GM의 스토리 진행을 막는 줄은 블록이 생기는 W4에서 꼬리표로)", since: "W2-1" },
  { id: "O9", who: ["co", "member1"], seat: ["in_room", "gm"], action: "w_msg_send", target: "world:완결", via: ["api", "can"], expect: "blocked", say: "완결한 세계: 글 · 방 만들기 · 방 관리는 막힘(까닭) / 읽기는 그대로", since: "W2-1" },
  // ── 고치기 · 지우기(W2-③) — 해 보는 일은 tests/db/world-lines.test.ts · tests/unit/world-lines.test.ts ──
  { id: "O6", who: ["co", "co2", "world_only", "member1", "owner", "guest"], seat: ["in_room", "dead", "gm", "watcher"], action: "w_msg_edit", target: "msg:남의 줄 · 지문 · 시스템 줄 · 주사위", via: ["api", "can"], expect: "denied", say: "남의 줄 · 지문 · 시스템 줄 · 주사위 고치기 — 거절(못 보는 줄이면 없는 것처럼)", since: "W2-3" },
  { id: "O6-late", who: "co", seat: "in_room", action: "w_msg_edit", target: "msg:24시간이 지난 내 글", via: ["api", "can"], expect: "blocked", say: "MSG_EDIT_H가 지난 내 글 고치기 — 막힘(서버 시계로 · GM 쪽의 자기 캐릭터 글은 제한 없음 · 지우기는 됨)", since: "W2-3" },
  { id: "O6-closed", who: ["co", "member1"], seat: ["in_room", "gm"], action: "w_msg_edit", target: "room:완료한 방 · 완결 세계", via: ["api", "can"], expect: "blocked", say: "완료한 방 · 완결한 세계의 글 고치기 · 지우기 — 막힘(까닭)", since: "W2-3" },
  { id: "O7", who: ["member1", "member2"], seat: ["gm", "cogm"], action: "w_msg_edit", target: "msg:남의 글", via: ["api", "can"], expect: "denied", say: "GM도 남의 글을 고치지는 못해요 — 지우기만 되고 손댄 기록에 누가 · 언제 · 누구의 글인지 남아요(내용 0)", since: "W2-3" },
  { id: "O7-del", who: ["co", "co2", "world_only", "owner", "guest"], seat: ["in_room", "dead", "watcher"], action: "w_msg_delete", target: "msg:남의 글 · 내 주사위", via: ["api", "can"], expect: "denied", say: "남의 글 지우기는 GM 쪽만 · 굴린 주사위는 본인도 못 지워요", since: "W2-3" },
];
