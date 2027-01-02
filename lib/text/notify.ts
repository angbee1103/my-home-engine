/**
 * 알림 창 · 알림 설정 · 기기 알림 첫 안내의 화면 글(F22 · 시안 없음 — 10-5의 알림 창 · 알림 설정의 모양과 글을 빌림 · D4 9장 · D8 4장).
 * 따옴표 글(10-5 · D4 · D8에 있는 글)은 그대로, 나머지는 이 묶음에서 지은 글이에요(바꾸자고 하면 바꿔요).
 * 제목 · 이름은 늘 문이 그때의 권한으로 준 것만 넣어요(못 보면 "볼 수 없는 글이에요").
 */

import type { CoBackupWhat, NotifyKind, NotifyKindOptional } from "@/lib/config/keys";
import { NOTI_REPEAT, PUSH_DEVICES } from "@/lib/config/limits";
import type { NotifyItem } from "@/lib/data/types";
import { shortDate, stampText } from "./date";

export const BELL = {
  title: "알림",
  settings: "알림 설정",
  empty: "새 알림이 없어요.",
  note: "알림을 누르면 그곳으로 가요. 받을 알림은 [알림 설정]에서 골라요.",
  readAll: "모두 읽음",
  readAllDone: "알림을 모두 읽음으로 바꿨어요",
  close: "닫기",
  unread: "안 읽음",
  prev: "앞쪽",
  next: "다음 쪽",
  page: (p: number, n: number) => `${p} / ${n}`,
  /** 메뉴줄 · 모바일 머리줄 단추의 이름 */
  button: (n: number) => (n > 0 ? `알림 ${n}개 안 읽음` : "알림"),
  gone: "볼 수 없는 글이에요",
  goneInvite: "지금은 없는 초대예요",
  goneWorld: "지금은 볼 수 없는 세계예요",
  goneRoom: "지금은 볼 수 없는 대화방이에요",
  goneHint: "지워졌거나 지금은 볼 수 없어서 열 수 없어요",
  left: "나간 멤버",
  where: { calendar: "캘린더", admin: "제어판", world: "세계" },
  loadFailed: "알림을 불러오지 못했어요 · 잠시 뒤 다시 해 주세요",
} as const;

/** 줄 아래 작은 글의 종류 이름 */
export const KIND_LABEL: Record<NotifyKind, string> = {
  memo: "메모",
  comment: "댓글",
  calendar: "일정",
  join: "가입 신청",
  co_backup: "백업",
  co_reset: "다시 정하기 코드",
  backup_due: "백업",
  storage: "저장 공간",
  usage_check: "사용량",
  w_invite: "세계 초대",
  w_join: "참여 신청",
  w_char_wait: "캐릭터 승인",
  w_msg: "세계 대화",
  w_call: "불림",
  w_vote: "투표",
  w_story: "스토리 진행",
  w_done: "제작 · 수확",
  w_ask: "승인 요청",
  w_hand: "핸드아웃 · 편지 · 통신",
  w_pet: "펫",
  w_skill: "스킬",
  w_battle: "전투",
  w_tracker: "추적자",
  w_pair: "페어",
  w_gm: "GM 도구",
};

const WHAT: Record<CoBackupWhat, string> = {
  make: "백업 파일을 만들었어요",
  import: "백업 파일을 가져왔어요",
  restore: "직전 백업으로 되돌렸어요",
};

/** 한 줄의 "무슨 일"(굵은 글) — 문이 준 칸만으로 지어요 */
export function noteText(n: NotifyItem, today: string): string {
  if (n.gone) return n.kind === "w_invite" ? BELL.goneInvite : n.kind === "w_msg" || n.kind === "w_call" || (n.kind === "w_vote" && !!n.where) ? BELL.goneRoom : n.kind.startsWith("w_") ? BELL.goneWorld : BELL.gone;
  const t = n.title ?? "";
  const who = n.who ?? BELL.left;
  switch (n.kind) {
    case "memo":
      return n.count > 1 ? `"${t}"에 메모가 ${n.count}개 이어졌어요` : `"${t}"에 메모가 이어졌어요`;
    case "comment":
      return `"${t}"에 댓글 ${n.count}개`;
    case "calendar":
      return `${n.to?.t === "day" && n.to.date !== today ? shortDate(`${n.to.date}T12:00:00+09:00`) : "오늘"} · ${t}`;
    case "join":
      return n.count > 1 ? `가입 신청이 ${n.count}개 들어왔어요` : "가입 신청이 들어왔어요";
    case "co_backup":
      return `${who} 님이 ${WHAT[(n.what as CoBackupWhat | null) ?? "make"]}`;
    case "co_reset":
      return `${who} 님이 ${n.whom ?? BELL.left} 님의 다시 정하기 코드를 만들었어요`;
    case "backup_due":
      return "마지막 백업이 한 달 전이에요";
    case "storage":
      return `사진 저장 공간을 ${n.pct ?? 0}% 썼어요`;
    case "usage_check":
      return "이번 달 사용량을 확인해 주세요";
    case "w_invite":
      return `세계 "${t}" — 초대 도착`;
    case "w_join":
      return n.what === "rejected" ? `세계 "${t}" — 참여 신청 거절 · 이유 확인 후 고쳐서 다시 신청 가능` : `세계 "${t}" — 참여 신청 승인`;
    case "w_char_wait":
      return n.count > 1 ? `세계 "${t}" — 승인 대기 중인 캐릭터 ${n.count}명` : `세계 "${t}" — 승인 대기 중인 캐릭터 있음`;
    case "w_msg":
      return n.count > 1 ? `세계 "${t}" — 새 메시지 ${n.count}개` : `세계 "${t}" — 새 메시지`;
    case "w_call":
      return n.count > 1 ? `세계 "${t}" — 내 캐릭터 호출 ${n.count}번` : `세계 "${t}" — 내 캐릭터 호출`;
    case "w_vote":
      return n.where ? (n.count > 1 ? `세계 "${t}" — 투표 ${n.count}번 시작` : `세계 "${t}" — 투표 시작`) : `세계 "${t}" — 투표 동점, GM의 결정 필요`;
    case "w_story":
      return n.count > 1 ? `세계 "${t}" — 이야기 진행 ${n.count}번` : `세계 "${t}" — 이야기 진행`;
    case "w_ask":
      return `세계 "${t}" — 승인 대기 중인 요청 있음`;
    case "w_pet":
      return n.count > 1 ? `세계 "${t}" — 펫 상태 확인 필요 (${n.count}번)` : `세계 "${t}" — 펫 상태 확인 필요`;
    case "w_skill":
      return `세계 "${t}" — GM이 내 캐릭터의 스킬 효과 결정`;
    case "w_battle":
      return `세계 "${t}" — 전투 · 대련에서 선택할 차례`;
    case "w_tracker":
      return `세계 "${t}" — 추적자 등장`;
    case "w_pair":
      return `세계 "${t}" — ${n.what === "made" ? "페어 맺음" : n.what === "ended" ? "페어 해제" : "페어 신청 도착"}`;
    case "w_gm":
      return `세계 "${t}" — GM이 내 캐릭터의 값 수정`;
    case "w_hand":
      return n.count > 1 ? `세계 "${t}" — 핸드아웃 · 편지 · 무전 ${n.count}개 도착` : `세계 "${t}" — 핸드아웃 · 편지 · 무전 도착`;
    case "w_done":
      return n.count > 1 ? `세계 "${t}" — 제작 · 수확 ${n.count}개 완료` : `세계 "${t}" — 제작 · 수확 완료`;
  }
}

/** 한 줄의 "어디"(작은 윗글) — 볼 수 없는 글이면 비워요(게시판 이름도 안 보여요) */
export function noteWhere(n: NotifyItem): string {
  if (n.gone) return "";
  if (n.kind === "calendar") return BELL.where.calendar;
  if (n.where) return n.where;
  return n.kind === "memo" || n.kind === "comment" ? "" : n.kind.startsWith("w_") ? BELL.where.world : BELL.where.admin;
}

/** 한 줄의 "언제 · 종류"(작은 아랫글) */
export function noteWhen(n: NotifyItem): string {
  return `${stampText(n.at)} · ${KIND_LABEL[n.kind]}`;
}

export const SET = {
  title: "알림 설정",
  open: "알림 설정 열기",
  tabs: { kind: "알림 종류", how: "받는 방법", dnd: "방해 금지" },
  on: "켬",
  off: "끔",
  mine: "여기서 바꾸면 나에게만 적용돼요.",
  kinds: {
    memo: ["메모 타래가 이어짐", "내가 쓴 적 있는 타래에 누가 메모를 이으면 와요"],
    comment: ["내 글에 댓글 · 내 댓글에 답글", "같은 글의 알림은 한 줄로 모아요"],
    calendar: ["캘린더 일정", "알림을 켠 일정은 그날 아침 무렵에 와요"],
    join: ["가입 신청이 들어옴", "제어판 › 멤버 › 가입 승인에서 받아요"],
  } satisfies Record<NotifyKindOptional, readonly [string, string]>,
  alwaysHead: "늘 오는 알림 (끌 수 없어요)",
  always: {
    co_backup: "공동 작성자가 백업을 만들거나 가져옴",
    co_reset: "공동 작성자가 다시 정하기 코드를 만듦",
    storage: "사진 저장 공간이 거의 참",
    usage_check: "달마다 사용량 확인 (제어판 › 버전 · 공지의 사용량 보러 가기)",
  } as Partial<Record<NotifyKind, string>>,
  backupDue: "백업할 때가 됨",
  backupDueSub: (on: boolean) => `${on ? "켜져 있어요" : "꺼져 있어요"} · 제어판 › 휴지통 · 백업 › 백업 탭의 [한 달마다 백업 알려 주기]에서 켜고 꺼요 (알림은 ${NOTI_REPEAT.backupDueDays}일에 한 번)`,
  backupDueGo: "백업 탭으로",
  site: ["사이트 안", "사이트를 열어 둔 동안 화면 위 종 모양에 숫자로 알려요. 꺼도 알림 창에는 그대로 쌓여요."],
  push: ["기기 알림", "이 기기에서만 켜져요. 아이폰 · 아이패드는 사파리에서 \"홈 화면에 추가\"한 앱에서만 와요."],
  pushDevices: (n: number) => `기기 알림을 켠 기기 ${n}대 (한 사람에 ${PUSH_DEVICES}대까지 · 넘으면 가장 오래된 기기부터 빠져요)`,
  iosSteps: ["① 사파리의 공유 버튼 › \"홈 화면에 추가\"", "② 그 앱을 열고 로그인(\"이 기기에서 로그인 유지\" 켜기)", "③ 알림 설정 › 받는 방법 › 기기 알림 [켬] → 알림 허용"],
  pushLater: "실제로 기기에 알림을 보내는 일은 서버가 생긴 뒤(백엔드)부터예요. 지금은 이 기기를 받는 곳으로 적어 두기만 해요.",
  /** 진짜 서버에서(B13) — 기기 알림은 늦거나 안 올 수 있어요(D8 4-5 "못 믿는 점") */
  pushLate: "기기 알림은 늦게 오거나 빠질 수 있어요. 빠짐없이 보려면 종 모양을 봐 주세요.",
  howOff: "받는 방법이 모두 꺼져 있어요 — 알림이 오지 않아요.",
  howOffSub: "알림 창(종 모양)에는 그대로 쌓여요.",
  howMany: "여러 개를 같이 켜도 돼요.",
  dnd: ["방해 금지 시간", "그 시간에는 기기 알림을 보내지 않고 세어 두었다가, 끝난 뒤 처음 오는 기기 알림에 그동안 몇 개였는지 같이 알려요. 종 모양에는 그대로 쌓여요."],
  from: "시작",
  to: "끝",
  fromAria: "방해 금지 시작",
  toAria: "방해 금지 끝",
  pushOn: "이 기기에서 기기 알림을 켰어요",
  pushOff: "이 기기의 기기 알림을 껐어요",
  pushRefused: "알림을 허용하지 않아서 켜지 못했어요",
  pushFailed: "이 기기에서 기기 알림을 켜지 못했어요 · 잠시 뒤 다시 해 주세요",
  pushWorking: "기기 알림을 켜는 중이에요 · 알림 허용을 묻는 창이 뜨면 [허용]을 눌러 주세요",
  pushBusy: "기기 알림을 켜는 중이에요 · 조금만 기다려 주세요",
  /** 켜다가 멈춘 곳(B13 기기 확인) — 단계 이름 + 짧은 까닭(오류 이름 · time = 답이 없음). 고칠 때 이 글을 그대로 알려 주면 돼요 */
  pushFailedAt: (step: PushFailStep, detail: string) => `이 기기에서 기기 알림을 켜지 못했어요 · 멈춘 곳: ${PUSH_STEP[step]} (${detail})`,
  saveFailed: "저장하지 못했어요 · 다시 해 주세요",
  meCard: "알림",
  meHint: "받을 알림 종류 · 받는 방법(사이트 안 · 기기 알림) · 방해 금지 시간을 정해요.",
} as const;

export const HINT = {
  text: "알림을 이 기기에서도 받으려면",
  on: "알림 켜기",
  later: "나중에",
  laterDone: "알림 설정에서 언제든 켤 수 있어요",
} as const;

/**
 * 기기 알림(웹 푸시)에 뜨는 글(D8 4-5 · 15장 ④ — **어디 · 무슨 일만**: 글 제목 · 닉네임 · 내용은 안 실어요 · D7 S10).
 * 제목 줄은 홈 이름이에요(문이 홈 설정에서 넣어요). 서버가 짓고 기기는 받은 그대로 띄워요.
 */
export const PUSH_TEXT = {
  body: (kind: NotifyKind, count: number, pct: number | null): string => {
    switch (kind) {
      case "memo":
        return count > 1 ? `메모가 ${count}개 이어졌어요` : "메모가 이어졌어요";
      case "comment":
        return count > 1 ? `댓글이 ${count}개 달렸어요` : "댓글이 달렸어요";
      case "calendar":
        return "오늘 일정이 있어요";
      case "join":
        return count > 1 ? `가입 신청이 ${count}개 들어왔어요` : "가입 신청이 들어왔어요";
      case "co_backup":
        return "공동 작성자가 백업 일을 했어요";
      case "co_reset":
        return "공동 작성자가 다시 정하기 코드를 만들었어요";
      case "backup_due":
        return "마지막 백업이 한 달 전이에요";
      case "storage":
        return `사진 저장 공간을 ${pct ?? 0}% 썼어요`;
      case "usage_check":
        return "이번 달 사용량을 확인해 주세요";
      case "w_invite":
        return "세계 초대 도착";
      case "w_join":
        return "세계 참여 신청 결과 도착";
      case "w_char_wait":
        return count > 1 ? `승인 대기 중인 캐릭터 ${count}명` : "승인 대기 중인 캐릭터 있음";
      case "w_msg":
        return count > 1 ? `새 메시지 ${count}개` : "새 메시지";
      case "w_call":
        return "내 캐릭터 호출";
      case "w_vote":
        return "투표 시작";
      case "w_story":
        return "이야기 진행";
      case "w_ask":
        return "승인 대기 중인 요청 있음";
      case "w_pet":
        return "펫 상태 확인 필요";
      case "w_skill":
        return "내 캐릭터의 스킬 효과 결정";
      case "w_battle":
        return "전투 · 대련에서 선택할 차례";
      case "w_tracker":
        return "추적자 등장";
      case "w_pair":
        return "페어 소식 도착";
      case "w_gm":
        return "GM이 내 캐릭터의 값 수정";
      case "w_hand":
        return count > 1 ? `핸드아웃 · 편지 · 무전 ${count}개 도착` : "핸드아웃 · 편지 · 무전 도착";
      case "w_done":
        return count > 1 ? `제작 · 수확 ${count}개 완료` : "제작 · 수확 완료";
    }
  },
  /** 제어판의 [시험 알림 보내기](2026-12-27) */
  test: "시험 알림이 잘 왔어요",
  /** 방해 금지 동안 보내지 않고 세어 둔 수(실험 26 — 끝난 뒤 처음 보내는 알림에) */
  held: (n: number) => `방해 금지 동안 알림 ${n}개`,
} as const;

/** 기기 알림을 켜다가 멈춘 곳의 이름(SET.pushFailedAt) */
export type PushFailStep = "permission" | "key" | "worker" | "current" | "subscribe" | "answer" | "save";

const PUSH_STEP: Record<PushFailStep, string> = {
  permission: "알림 허용",
  key: "서버 열쇠 받기",
  worker: "서비스 워커",
  current: "이 기기 구독 읽기",
  subscribe: "기기 알림 서비스 구독",
  answer: "구독 답",
  save: "서버에 이 기기 적기",
};
