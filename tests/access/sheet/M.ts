import type { Line } from "../types";

/**
 * M. 세계형 — 세계를 누가 보나(D7 M · D6a 9-1 · 10-1 · 15장 ① · D8 19-4).
 * 번호 · 켜는 묶음은 ../worldPlan.ts. 해 보는 일은 tests/db/world.test.ts(서버 문 · 안쪽 읽기) · tests/unit/world-can.test.ts(can).
 *
 * 세계의 표식 낱말(시험 자료 tests/seed/worldSeed.ts): 준비 중 = CANARY-W1 · 구경이 안 됨 = CANARY-W2 · 홈 멤버만 = CANARY-W3 ·
 * 손님도 = CANARY-W4 · "멤버부터" 게시판의 손님도 = CANARY-W5 · 초대한 사람만 = CANARY-W6 · 지운 세계 = CANARY-W7 · 준비 중에 지운 세계 = CANARY-W8
 */
const NOT_GM = ["guest", "pending", "rejected", "world_only", "member2", "co", "co2", "owner"] as const;
const GUESTISH = ["guest", "pending", "rejected", "world_only"] as const;

export const M: Line[] = [
  { id: "M1", who: NOT_GM, seat: "watcher", action: "w_get", target: "world:prep", via: ["api"], expect: "notfound", leak: ["CANARY-W1"], say: "준비 중인 세계의 주소는 GM · 공동 GM 말고 누구에게도 없는 것처럼(홈 주인 · 모두 맡은 공동 작성자 포함)", since: "W1-1" },
  { id: "M1-list", who: NOT_GM, seat: "watcher", action: "w_list", target: "world:prep", via: ["api"], expect: "absent", leak: ["CANARY-W1"], say: "세계 목록에도 남의 준비 중 세계는 줄이 없어요(이름 · 소개 · 개수 0)", since: "W1-1" },
  { id: "M1-inner", who: NOT_GM, seat: "watcher", action: "table.select", target: "table:app.w_worlds#prep", via: ["inner"], expect: "rows0", leak: ["CANARY-W1"], say: "그 사람으로 내려가 표를 직접 읽어도 남의 준비 중 세계는 0줄(세계 · 안쪽 설정 · 사람 표 모두)", since: "W1-1" },
  { id: "M1-gm", who: ["member1", "member2"], seat: ["gm", "cogm"], action: "w_get", target: "world:prep", via: ["api"], expect: "ok", say: "준비 중이어도 그 세계의 GM · 공동 GM은 봐요", since: "W1-1" },
  { id: "M1-file", who: NOT_GM, seat: "watcher", action: "file_url", target: "file:prep-pic", via: ["api"], expect: "notfound", say: "준비 중인 세계의 대표 그림 주소도 GM 쪽 말고는 안 열려요", since: "W1-1" },
  { id: "M2", who: "owner", action: "w_owner_list", target: "world:prep", via: ["api"], expect: "absent", leak: ["CANARY-W1-ONE", "CANARY-W1-INTRO", "CANARY-W1-NOTICE"], say: "주인에게 준비 중인 남의 세계는 〈이 홈의 세계〉의 이름 · GM · 상태뿐(소개 · 한 줄 · 주의사항 0)", since: "W1-1" },
  { id: "M3", who: GUESTISH, seat: "watcher", action: "w_get", target: "world:closed", via: ["api"], expect: "notfound", leak: ["CANARY-W2", "CANARY-W3", "CANARY-W6"], say: "초대 없는 손님 쪽에게 구경이 '안 됨' · '홈 멤버 읽기만'인 세계의 주소는 없는 것처럼", since: "W1-1" },
  { id: "M3-list", who: GUESTISH, seat: "watcher", action: "w_list", target: "world:closed", via: ["api"], expect: "absent", leak: ["CANARY-W2", "CANARY-W3", "CANARY-W6"], say: "그런 세계는 손님 쪽의 목록에 카드도 없어요", since: "W1-1" },
  { id: "M4", who: ["member2", "co", "owner"], seat: "watcher", action: "w_get", target: "world:closed", via: ["api"], expect: "ok", leak: ["CANARY-W2-RULES", "t-invitee"], say: "멤버에게 구경이 '안 됨'인 세계 = 카드 · 소개 · 정보 · 참여한 사람의 닉네임과 캐릭터 수만(안쪽 설정 · 사람 번호 · 누가 초대만 받았는지 0)", since: "W1-1" },
  { id: "M5", who: GUESTISH, seat: "watcher", action: "w_get", target: "world:guest-on-member-board", via: ["api"], expect: "notfound", leak: ["CANARY-W5"], say: "게시판이 '멤버부터'면 구경이 '손님도'여도 손님에게 없는 것처럼(구경은 게시판 범위를 넘지 않아요)", since: "W1-1" },
  { id: "M6", who: "world_only", seat: ["invited", "watcher"], action: "world.join", target: "world:any", via: ["can", "api"], expect: "ok", say: "세계 전용 멤버: 초대받은 세계는 보이고 참여할 수 있음 / 초대 없는 '누구나 참여' 세계에 참여는 안 됨(참여하는 문은 W1-③에서 꼬리표로)", since: "W1-2" },
  { id: "M7", who: GUESTISH, action: "w_create", target: "board:world", via: ["api", "can"], expect: "denied", say: "손님 쪽(세계 전용 멤버 포함)의 새 세계 만들기 — 거절 / '주인만' · '공동 작성자까지'면 그 아래 역할도 거절", since: "W1-1" },
  { id: "M8", who: ["world_only", "member2"], seat: "invited", action: "table.select", target: "world:closed", via: ["inner", "can"], expect: "rows0", say: "초대만 받은 사람에게 구경이 '안 됨'인 세계의 안은 안 열려요(겉 — 카드 · 소개만)", since: "W1-2" },
  { id: "M9", who: "member2", action: "world.join", target: "world:any", via: ["can"], expect: "blocked", say: "준비 중 · 완결 세계에 참여 = 안 됨 / 자리나 캐릭터 수가 다 참 = 보이되 막힘(참여하는 문은 W1-③에서 꼬리표로)", since: "W1-1" },
  { id: "M10", who: "everyone", action: "w_list", target: "world:*", via: ["api"], expect: "blocked", leak: ["CANARY-W"], say: "세계형 쓰기를 끄면 세계 문이 GM에게도 모두 닫혀요(〈지금은 세계형을 쓰지 않아요〉 · 자료는 그대로)", since: "W1-1" },
  { id: "M10-board", who: "everyone", action: "list_boards", target: "board:world", via: ["api"], expect: "absent", say: "끈 동안에는 홈의 메뉴에 세계형 게시판이 없어요(게시판 설정을 맡은 사람의 제어판 목록에만 '세계형 꺼짐'으로)", since: "W1-1" },
  { id: "M11", who: "guest", action: "w_get", target: "world:gone", via: ["api"], expect: "notfound", say: "지운 세계 / 볼 수 없는 세계 / 없는 세계의 주소 — 세 응답이 글자 하나까지 똑같아요", since: "W1-1" },
  { id: "M12", who: "co", delegates: "only:trash", action: "trash_list", target: "world:trashed", via: ["api"], expect: "absent", leak: ["CANARY-W7-ONE", "CANARY-W7-INTRO"], say: "휴지통에 있는 남의 세계 = '모든 사람의 휴지통'을 맡은 공동 작성자에게 이름 한 줄만 / 맡지 않은 사람에게 0", since: "W1-1" },
  { id: "M12-purge", who: "co", delegates: "all", action: "trash_purge", target: "world:trashed", via: ["api", "can"], expect: "denied", say: "세계 줄의 영구 삭제는 주인만(공동 작성자 · 지운 GM은 되살리기까지 — X1-11과 같은 생각)", since: "W1-1" },
  { id: "M13", who: "co", delegates: "all", action: "trash_list", target: "world:trashed-prep", via: ["api", "can"], expect: "absent", leak: ["CANARY-W8"], say: "준비 중인 채로 지운 남의 세계는 맡은 공동 작성자의 휴지통에도 0(되살리기도 없는 것처럼)", since: "W1-1" },
  { id: "M14", who: ["guest", "world_only", "member2"], action: "w_link_look", target: "link:틀림 · 끝남 · 다 씀 · 지움 · 완결 · 지운 세계", via: ["api"], expect: "denied", leak: ["CANARY-W"], say: "세계 초대 링크: 틀림 / 끝남 / 횟수 다 씀 / 지움 / 완결하거나 지운 세계 — 글자 하나까지 같은 답(보기 · 받기 · 가입 신청 세 문 모두)", since: "W1-2" },
  { id: "M14-closed", who: "guest", action: "join_apply", target: "link:가입을 받지 않는 홈", via: ["api"], expect: "blocked", say: "가입을 받지 않는 홈은 맞는 링크로도 가입 신청이 막혀요 · '초대 코드로만'인 홈은 맞는 링크면 코드 없이 됨", since: "W1-2" },
  { id: "M15", who: ["guest", "world_only", "member2", "co", "owner"], seat: ["in_room", "invited", "watcher"], action: "w_link_make", target: "world:live", via: ["api", "can"], expect: "denied", say: "초대 링크 만들기는 그 세계의 GM · 공동 GM만(참여자 · 초대받은 사람 · 홈 주인 거절)", since: "W1-2" },
  { id: "M15-delete", who: ["guest", "world_only", "member2", "co", "owner"], seat: ["in_room", "invited", "watcher"], action: "w_link_delete", target: "world:live", via: ["api"], expect: "denied", say: "초대 링크 지우기도 GM 쪽만 · 다른 세계의 링크 번호로는 못 지워요", since: "W1-2" },
  { id: "M15-list", who: ["guest", "world_only", "member2", "co", "owner"], seat: ["in_room", "invited", "watcher"], action: "w_link_list", target: "world:live", via: ["api"], expect: "denied", leak: ["gggggggg"], say: "초대 링크 목록(링크 값)은 GM 쪽에게만 — 남에게는 링크 값 0", since: "W1-2" },
  { id: "M15-inner", who: "everyone", action: "table.select", target: "table:app.w_invites", via: ["inner"], expect: "own", say: "그 사람으로 내려가 읽어도 초대 링크는 자기가 GM 쪽인 세계의 것뿐 · '링크로 온 신청' 표는 GM · 주인에게도 안 열림", since: "W1-2" },
  { id: "M16", who: "pending", action: "w_get", target: "world:closed", via: ["api", "inner"], expect: "notfound", leak: ["CANARY-W2"], say: "링크로 신청한 사람은 홈에서 승인받기 전까지 손님의 답(초대받은 그 세계도 없는 것처럼)", since: "W1-2" },
  { id: "M17", who: ["guest", "pending", "world_only", "member1", "member2", "co", "co2"], action: "w_owner_list", target: "world:*", via: ["api", "can"], expect: "denied", leak: ["CANARY-W"], say: "모든 세계의 줄 보기는 주인만(다 맡은 공동 작성자도 거절)", since: "W1-1" },
  { id: "M17-close", who: ["guest", "member1", "co"], action: "w_owner_close", target: "world:live", via: ["api"], expect: "denied", say: "세계 닫기는 주인만", since: "W1-1" },
  { id: "M17-gm", who: ["guest", "member1", "co"], action: "w_owner_set_gm", target: "world:orphan", via: ["api"], expect: "denied", say: "GM이 없어진 세계의 새 GM 정하기는 주인만 · GM이 있는 세계의 GM은 주인도 못 바꿔요(보이되 막힘)", since: "W1-1" },
  { id: "M18", who: "member1", seat: "gm", action: "w_invite_send", target: "world:prep", via: ["api", "can"], expect: "blocked", say: "준비 중인 세계에서 초대하기 · 초대 링크 만들기 = 보이되 막힘(〈진행을 시작한 뒤에 초대할 수 있어요〉) / 완결한 세계 = 안 됨", since: "W1-2" },
  { id: "M18-name", who: ["owner", "co", "member2"], action: "join_pending_list", target: "world:prep", via: ["api"], expect: "absent", leak: ["CANARY-W1"], say: "승인 카드 · 초대 알림에 준비 중인 세계의 이름이 안 나가요(억지로 신청 · 알림 줄을 만들어 놓아도)", since: "W1-2" },
  { id: "M4-char", who: ["member2", "owner"], seat: "watcher", action: "w_get", target: "world:closed", via: ["api"], expect: "absent", leak: ["CANARY-CO"], say: "구경이 '안 됨'인 세계의 캐릭터 이름은 참여자 · GM 쪽 말고 안 나가요(참여한 사람마다 '캐릭터 N명'만)", since: "W1-3" },
  { id: "M6-make", who: ["guest", "pending", "world_only"], seat: "watcher", action: "w_char_make", target: "world:누구나 참여", via: ["api"], expect: "denied", say: "세계 전용 멤버는 초대 없이는 '누구나 참여'인 세계에도 캐릭터를 못 만들어요 · 손님 쪽은 늘 거절", since: "W1-3" },
  { id: "M9-make", who: "co", action: "w_char_make", target: "world:준비 중 · 완결 · 다 참 · 초대한 사람만", via: ["api"], expect: "denied", say: "준비 중 = 없는 것처럼 / 완결 · 초대 안 받은 '초대한 사람만' 세계 = 거절 / 자리가 다 참 = 보이되 막힘", since: "W1-3" },
];
