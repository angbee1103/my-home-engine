import type { Line } from "../types";

/**
 * I. 제어판 · 맡기기 스위치(D7 5장 I · D10-B1 5장의 I3-○ 이름).
 * B3에서 켠 것은 제어판 › 멤버 · 내 정보 · 관리 기록의 문이에요. 다른 구역(게시판 · 휴지통 · 홈 정보 · 테마 · 백업 · 버전 · 공지 · 점검)의
 * 문은 그 문을 만드는 묶음에서 꼬리표로 더해요 — I1 · I2는 묶음마다 "-b · -c …"로 이어요.
 * 줄마다 해 보는 일은 tests/db/members.test.ts의 PROBES에 있어요(정답지에 있는데 없으면 떨어져요).
 */
export const I: Line[] = [
  {
    id: "I1-a",
    who: ["guest", "pending", "rejected", "world_only", "member1"],
    action: "invite_create",
    target: "door:멤버 · 가입 승인 · 가입 방식 · 맡기기 · 관리 기록",
    via: ["api", "fake"],
    expect: "denied",
    say: "손님 · 승인 대기 · 거절됨 · 세계 전용 멤버 · 멤버: 제어판 멤버 구역의 모든 문(목록 · 역할 · 내보내기 · 코드 · 승인 · 가입 방식 · 초대 코드 · 맡기기 · 관리 기록)이 거절 — 멤버 · 세계 전용 멤버는 내 정보만 돼요",
    since: "B3",
  },
  {
    id: "I2-a",
    who: "co",
    delegates: "none",
    action: "my_account",
    target: "door:멤버 구역 · 내 정보",
    via: ["api", "fake"],
    expect: "denied",
    say: "스위치를 다 끈 공동 작성자: 멤버 구역의 문은 모두 거절 · 내 정보(보기 · 닉네임 · 비밀번호)는 돼요(버전 · 공지 · 연결 점검 · 내가 지운 것은 그 묶음에서)",
    since: "B3",
  },
  { id: "I3-approve", who: "co", delegates: "except:approve", action: "join_decide", target: "door:join_pending_list · join_decide", via: ["api", "fake"], expect: "denied", say: "'가입 승인'만 끈 공동 작성자: 승인 · 거절 · 대기 줄 읽기 — 거절(다른 스위치의 문은 됨)", since: "B3" },
  { id: "I3-members", who: "co", delegates: "except:members", action: "member_kick", target: "door:member_list · member_role · member_kick · member_reset_code", via: ["api", "fake"], expect: "denied", say: "'멤버 관리'만 끈 공동 작성자: 멤버 목록 · 역할 바꾸기 · 내보내기 · 다시 정하기 코드 — 거절(다른 스위치의 문은 됨)", since: "B3" },
  { id: "I3-join", who: "co", delegates: "except:join", action: "join_config_set", target: "door:join_config_get · join_config_set · invite_create · invite_delete", via: ["api", "fake"], expect: "denied", say: "'가입 방식'만 끈 공동 작성자: 가입 받기 · 가입 질문 · 연령 안내 · 초대 코드 만들기 · 지우기 · 목록 — 거절(다른 스위치의 문은 됨)", since: "B3" },
  // ── B15 ①: 제어판 › 휴지통 · 백업 › [백업] 탭(만들기 쪽 — 가져오기 · 되돌리기 문은 ②에서 이 줄에 더해요) ──
  { id: "I3-backup", who: "co", delegates: "except:backup", action: "backup_status", target: "door:backup_status · backup_remind_set · backup_make · trash_empty · backup_preview · backup_import · backup_restore_preview · backup_restore", via: ["api", "fake"], expect: "denied", say: "'백업 · 휴지통 비우기'만 끈 공동 작성자: 백업 탭 보기 · 백업 기록 · 알림 스위치 · 백업 만들기 · 휴지통 비우기 · 가져오기 · 되돌리기 — 거절(테마 팩 등 다른 스위치의 문은 됨)", since: "B15" },
  // ── B4: 제어판 › 게시판 ──
  { id: "I1-b", who: ["guest", "pending", "rejected", "world_only", "member1"], action: "board_admin_list", target: "door:제어판 › 게시판의 문 전부", via: ["api", "fake"], expect: "denied", say: "손님 · 승인 대기 · 거절됨 · 세계 전용 멤버 · 멤버: 제어판 › 게시판의 문(목록 · 만들기 · 바깥 링크 · 고치기 · 순서 · 지우기 · 꾸밈) 전부 거절 · 아무것도 안 바뀜", since: "B4" },
  { id: "I1-c", who: ["guest", "member1"], action: "board_order", target: "door:board_order", via: ["api", "fake"], expect: "denied", say: "손님 · 멤버: 메뉴 순서 바꾸기 — 거절(순서 그대로)", since: "B4" },
  { id: "I1-d", who: ["guest", "member1"], action: "link_create", target: "door:link_create", via: ["api", "fake"], expect: "denied", say: "손님 · 멤버: 메뉴의 바깥 링크 만들기 — 거절", since: "B4" },
  { id: "I1-e", who: ["guest", "member1"], action: "link_delete", target: "door:link_delete", via: ["api", "fake"], expect: "denied", say: "손님 · 멤버: 메뉴의 바깥 링크 지우기 — 거절(링크 그대로)", since: "B4" },
  { id: "I3-boards", who: "co", delegates: "except:boards", action: "board_create", target: "door:board_admin_list · board_create · link_create · board_update · board_order · board_delete · link_delete · board_look", via: ["api", "fake"], expect: "denied", say: "'게시판 설정'만 끈 공동 작성자: 게시판 목록 · 만들기 · 이름 · 순서 · 목록 모양 · 꾸밈 · 바깥 링크 + 권한 · 지우기 — 거절(되살리기는 B6) · 다른 스위치의 문은 됨", since: "B4" },
  { id: "I3-perm", who: "co", delegates: "except:perm", action: "board_update", target: "door:board_update(권한 칸) · board_delete", via: ["api", "fake"], expect: "denied", say: "'게시판 권한 · 지우기'만 끈 공동 작성자: 보는 / 쓰는 사람 · 댓글 · 권한 없는 글 표시 · 게시판 지우기 — 거절(이름 · 목록 모양은 됨)", since: "B4" },
  { id: "I3-x-perm", who: "co", delegates: "only:perm", action: "board_delete", target: "door:board_update(권한 칸) · board_delete", via: ["api", "fake"], expect: "denied", say: "'게시판 설정'은 끄고 '게시판 권한 · 지우기'만 켠 공동 작성자: 권한 칸 · 게시판 지우기도 거절(둘 다 필요)", since: "B4" },
  { id: "I4-b", who: "co", delegates: "except:boards", action: "board_look", target: "door:같은 일의 다른 화면(게시판 꾸밈)", via: ["api", "fake"], expect: "denied", say: "'게시판 설정'을 끈 공동 작성자가 게시판 보기 화면의 꾸밈 단추(board_look)로 돌아가도 거절(서버는 '무슨 일인가'로 봐요)", since: "B4" },
  { id: "I4", who: "co", delegates: "except:members", action: "invite_delete", target: "door:같은 일의 다른 문", via: ["api", "fake"], expect: "denied", say: "다른 탭의 같은 일로 돌아가기 — '멤버 관리'를 끈 공동 작성자가 가입 승인 문으로 승인된 사람을 바꾸거나, '가입 방식'을 끈 사람이 다른 문으로 초대 코드를 건드려도 거절(서버는 '무슨 일인가'로 봐요)", since: "B3" },
  {
    id: "I5",
    who: "co",
    delegates: "all",
    action: "delegate_get",
    target: "door:delegate_get · delegate_set · audit_list · 주인 · 공동 작성자 줄",
    via: ["api", "fake"],
    expect: "denied",
    say: "스위치를 다 켠 공동 작성자: 맡기기 보기 · 바꾸기 · 공동 작성자 정하기와 풀기 · 주인 줄 건드리기 · 관리 기록 — 거절",
    since: "B3",
  },
  { id: "I3-trash", who: "co", delegates: "except:trash", action: "trash_restore", target: "door:trash_list · trash_restore · trash_purge · trash_empty(남이 지운 것)", via: ["api", "fake"], expect: "denied", say: "'모든 사람의 휴지통'만 끈 공동 작성자: 남이 지운 것 보기 · 되살리기 · 영구 삭제 · 비우기 — 거절 · 없음(내가 지운 것은 됨)", since: "B6" },
  { id: "I3-x-empty", who: "co", delegates: "only:trash", action: "trash_empty", target: "door:trash_empty", via: ["api", "fake"], expect: "denied", say: "휴지통 비우기는 '모든 사람의 휴지통' + '백업 · 휴지통 비우기' 둘 다 — 한쪽만 켠 두 경우 모두 거절(아무것도 안 지워짐)", since: "B6" },
  // B10 — 홈 정보 · 테마 · 꾸미기
  { id: "I3-info", who: "co", delegates: "except:info", action: "home_update", target: "door:home_update(홈 이름 · 영어 표기 · 소개 · 로고 · 탭 아이콘 · 홈 화면 아이콘 · 모션 끄기)", via: ["api", "fake"], expect: "denied", say: "'홈 정보'만 끈 공동 작성자: 홈 이름 · 로고 · 아이콘 · 모션 끄기 — 거절(홈 설정 그대로) · 다른 스위치의 문(테마)은 됨", since: "B10" },
  { id: "I3-theme", who: "co", delegates: "except:theme", action: "theme_update", target: "door:테마 전부 · 위젯 서랍 · 컬러 세트 · 지난 배치(아이콘 꾸미기는 '게시판 설정'으로도 됨 — H11)", via: ["api", "fake"], expect: "denied", say: "'테마 · 꾸미기'만 끈 공동 작성자: 대표 테마 · 테마 고치기 · 복사 · 지우기 · 위젯 서랍 · 컬러 세트 · 지난 배치 — 거절 · 홈 정보는 됨(스티커 · 공지 문구 · 손님에게 보이기 · 테마 팩은 그 묶음에서)", since: "B10" },
  // ── B14: 버전 · 공지 · 연결 점검 · 보안 공지 띠(해 보는 일은 tests/db/daily.test.ts) ──
  {
    id: "I2-b",
    who: "co",
    delegates: "none",
    action: "version_info",
    target: "door:version_info · notice_list · notice_read · health_check",
    via: ["api", "fake"],
    expect: "ok",
    say: "스위치를 다 끈 공동 작성자: 버전 카드 · 앱 안 공지 · 공지 읽음 · 연결 점검은 돼요(맡기기와 상관없는 admin.misc — D2 4-5) · 멤버 · 손님 쪽은 네 문 모두 거절",
    since: "B14",
  },
  {
    id: "I2-b-check",
    who: ["guest", "pending", "rejected", "world_only", "member1", "member2"],
    action: "health_check",
    target: "door:health_check(연결 점검)",
    via: ["api", "fake"],
    expect: "denied",
    say: "연결 점검 = 주인 · 공동 작성자만 — 손님 쪽 · 멤버는 거절 · 된 사람의 답에도 DB 주소 · 열쇠 · 통 이름 · 비밀 값 · 오류 글 0(줄 이름 · 상태 · 수 · 크기만)",
    since: "B14",
  },
  {
    id: "I6",
    who: ["guest", "pending", "rejected", "world_only", "member1", "co"],
    action: "notice_band",
    target: "notice:안 읽은 보안 공지",
    via: ["api", "fake"],
    expect: "absent",
    say: "★ 홈 첫 화면의 보안 공지 띠 = 주인만 — 그 밖의 사람(공동 작성자 포함)에게 문은 늘 빈 목록(공지 제목 · 글 0) · 주인은 안 읽은 보안 공지만 · [읽음] 뒤 사라짐",
    since: "B14",
  },
];
