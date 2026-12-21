/**
 * 로그인 쪽 화면의 글(시안 13-1 · 13-2 · D4 7장 · D2 6장) — 시안에 있는 글은 그대로 옮겼고, 시안에 없는 글(막힘 까닭 · 설치 · 오류 화면)은 F6에서 정했어요.
 * 숫자는 limits.ts에서만 와요(시안의 "5분" · "10자" · "30분"도 숫자 표에서 만들어요).
 * 엔진 이름 · 홈 이름은 여기 박지 않아요(홈 이름은 자료에서).
 */

import { ID_LEN, JOIN_ANS_MAX, KEEP_DAYS, LOGIN_LOCK, NICK_LEN, PW_MIN, RESET_LOCK, RESET_TTL, SETUP_LOCK, SETUP_SECRET_MIN } from "@/lib/config/limits";

export const LOGIN = {
  title: "로그인",
  sub: "멤버 글을 보거나 글을 쓰려면 로그인해요.",
  id: "아이디",
  pw: "비밀번호",
  idEmpty: "아이디를 써 주세요",
  pwEmpty: "비밀번호를 써 주세요",
  keep: "이 기기에서 로그인 유지",
  keepOn: `${KEEP_DAYS}일 동안 로그인이 풀리지 않아요. 들어올 때마다 다시 ${KEEP_DAYS}일로 늘어나요. 여럿이 쓰는 기기에서는 켜지 마세요.`,
  keepOff: "체크하지 않으면 브라우저를 닫을 때 로그아웃돼요.",
  submit: "로그인",
  /** 한 가지 문구(무엇이 틀렸는지 안 알림 — D2 6장) */
  wrong: (left: number) => `아이디나 비밀번호가 맞지 않아요. ${left}번 더 틀리면 ${LOGIN_LOCK.minutes}분 동안 로그인할 수 없어요.`,
  locked: `${tries(LOGIN_LOCK.tries)} 틀려서 ${LOGIN_LOCK.minutes}분 동안 로그인할 수 없어요. 비밀번호를 잊었으면 아래 [비밀번호를 잊었어요]에서 주인에게 받은 코드로 다시 정해요.`,
  forgot: "비밀번호를 잊었어요",
  join: "가입 신청",
  joinClosed: "지금은 가입을 받지 않아요",
  home: "← 홈",
  homeShort: "홈으로",
  done: "로그인했어요",
} as const;

export const JOIN = {
  title: "가입 신청",
  noteOpen: "신청한 뒤 승인되면 들어와요. 이메일은 받지 않아요.",
  noteInvite: "초대 코드를 받은 사람만 신청할 수 있어요. 신청한 뒤 승인되면 들어와요. 이메일은 받지 않아요.",
  nick: `닉네임 (${NICK_LEN.min} ~ ${NICK_LEN.max}자 · 나중에 바꿀 수 있어요)`,
  id: `아이디 (영어 소문자 · 숫자 ${ID_LEN.min} ~ ${ID_LEN.max}자)`,
  idHint: "로그인할 때 써요. 한 번 정하면 못 바꿔요.",
  pw: `비밀번호 (${PW_MIN}자 이상)`,
  pwHint: "다른 사이트와 다른 비밀번호로 정해 주세요.",
  pw2: "비밀번호 한 번 더",
  code: "초대 코드 (꼭 써요)",
  codePlaceholder: "받은 코드를 그대로 써요",
  answerTail: " · 안 써도 돼요",
  ageCheck: "확인했어요 (꼭)",
  submit: "가입 신청",
  toLogin: "이미 가입했어요 · 로그인",
  closedTitle: "지금은 가입을 받지 않아요",
  closedSub: "이미 가입한 사람은 그대로 로그인할 수 있어요.",
  closedLogin: "로그인으로",
  sent: "가입 신청을 보냈어요",
  /** 고칠 곳 N곳(시안) */
  fix: (n: number) => `고칠 곳 ${n}곳 · 빨간 글씨를 봐 주세요`,
  /** 칸마다 빨간 글(시안 joErrs) */
  err: {
    nickEmpty: "닉네임을 써 주세요",
    nickShort: `${NICK_LEN.min}자 이상으로 써 주세요`,
    nickTaken: "이미 쓰는 이름이에요",
    idEmpty: "아이디를 정해 주세요",
    idChars: "영어 소문자와 숫자만 써요",
    idShort: (n: number) => `${ID_LEN.min}자 이상으로 정해 주세요 (지금 ${n}자)`,
    idTaken: "이미 쓰는 아이디예요",
    pwEmpty: "비밀번호를 정해 주세요",
    pwShort: (n: number) => `${PW_MIN}자 이상으로 정해 주세요 (지금 ${n}자)`,
    pw2Empty: "한 번 더 써 주세요",
    pw2Diff: "비밀번호가 서로 달라요",
    codeEmpty: "초대 코드를 써 주세요",
    /** 틀림 · 기한 끝 · 다 씀을 한 가지 문구로(D2 2-2) */
    codeBad: "코드가 맞지 않거나 기한이 끝났어요",
    age: "확인에 체크해 주세요",
    answerLong: `${JOIN_ANS_MAX}자까지 쓸 수 있어요`,
  },
  /** 막힘(보이되 막힘 + 까닭) — 시안에 없음 */
  flood: "짧은 사이에 신청이 많았어요 · 잠시 뒤 다시 해 주세요",
  pendingFull: "지금은 기다리는 신청이 많아서 새 신청을 잠깐 받지 않아요 · 나중에 다시 해 주세요",
} as const;

export const WAIT = {
  waitTitle: "가입 승인을 기다리고 있어요",
  waitBox: "메일은 가지 않아요. 결과는 로그인하면 이 화면에서 볼 수 있고, 승인되면 로그인할 때 바로 들어와요. 그동안 \"누구나\" 볼 수 있는 게시판은 구경할 수 있어요.",
  browse: "홈 구경하기",
  cancel: "신청 취소",
  noTitle: "가입이 어려워요",
  noBox: "이번 가입 신청은 받아들여지지 않았어요. 이유는 따로 알려 드리지 않아요. \"누구나\" 볼 수 있는 게시판은 계속 볼 수 있어요.",
  home: "홈으로",
  /** 신청 정보 한 줄: "닉네임 · 아이디 · 11.27 신청" */
  line: (nick: string, id: string, date: string) => `${nick} · ${id} · ${date} 신청`,
  title: "승인 대기",
} as const;

/** [신청 취소]를 누르면 뜨는 창(승인 대기 화면 · 제어판 주소의 막힘 화면이 같이 씀 — F23 다-10) */
export const CANCEL_JOIN = {
  question: "가입 신청을 취소할까요?",
  lines: ["신청한 내용이 지워져요. 다시 가입하려면 처음부터 신청해야 해요."],
  keep: "그만두기",
  confirm: "신청 취소",
  done: "가입 신청을 취소했어요",
} as const;

export const RESET = {
  title: "비밀번호 다시 정하기",
  sub: "메일은 쓰지 않아요. 주인(또는 멤버 관리를 맡은 공동 작성자)에게 \"다시 정하기 코드\"를 받아서 써요.",
  id: "아이디",
  code: "다시 정하기 코드",
  codePlaceholder: "예: R-0000-0000",
  codeHint: `코드는 만든 뒤 ${RESET_TTL.minutes}분 안에, 한 번만 쓸 수 있어요. 새 비밀번호를 정하면 바로 없어져요.`,
  idEmpty: "아이디를 써 주세요",
  codeEmpty: "코드를 써 주세요",
  next: "다음",
  back: "로그인으로 돌아가기",
  ownerNote: "주인이 비밀번호를 잊었다면: 설치 가이드의 \"주인 비밀번호 되찾기\"(Supabase 대시보드에서 바꾸기)를 따라 해요.", // 시안 13-1 그대로(F23 다-09)
  /** 한 가지 문구(D2 2-5) */
  wrong: (left: number) => `아이디나 코드가 맞지 않아요. 시간(${RESET_TTL.minutes}분)이 지났거나 이미 쓴 코드일 수도 있어요. ${left}번 더 틀리면 ${RESET_LOCK.minutes}분 동안 쓸 수 없어요.`,
  locked: `${tries(RESET_LOCK.tries)} 틀려서 ${RESET_LOCK.minutes}분 동안 코드를 쓸 수 없어요.`,
  step2Title: "새 비밀번호 정하기",
  step2Sub: (id: string) => `${id} 계정의 새 비밀번호를 정해요.`,
  newPw: `새 비밀번호 (${PW_MIN}자 이상)`,
  newPw2: "새 비밀번호 한 번 더",
  pwEmpty: "새 비밀번호를 써 주세요",
  set: "비밀번호 바꾸기",
  doneTitle: "비밀번호를 바꿨어요",
  doneBox: "새 비밀번호로 로그인해 주세요. 쓴 코드는 없어졌고, 다른 기기에 로그인돼 있던 것은 모두 풀렸어요.",
  toLogin: "로그인하러 가기",
} as const;

export const SHOW_PW = { show: "보기", hide: "숨기기", aria: "비밀번호 보이기", ariaNew: "새 비밀번호 보이기" } as const;

/** 설치 · 주인 계정 · 오류 화면(D8 7-1 · 7-4 — 시안 없음, 모두 이 묶음에서 정한 글) */
export const SETUP = {
  title: "설치를 마무리해 주세요",
  sub: "주인 계정을 만들면 홈이 열려요. 설치할 때 서버 설정에 넣은 \"설치 비밀 값\"이 필요해요.",
  steps: ["설치 비밀 값", "연결 점검", "주인 계정"] as const,
  secret: "설치 비밀 값",
  secretHint: `설치 가이드에서 서버 설정에 넣은 값이에요(${SETUP_SECRET_MIN}자 이상).`,
  secretEmpty: "설치 비밀 값을 써 주세요",
  wrong: (left: number) => `설치 비밀 값이 맞지 않아요. ${left}번 더 틀리면 ${SETUP_LOCK.minutes}분 동안 쓸 수 없어요.`,
  locked: `${tries(SETUP_LOCK.tries)} 틀려서 ${SETUP_LOCK.minutes}분 동안 쓸 수 없어요.`,
  noSecret: "설치 비밀 값을 먼저 정해 주세요 · 설치 가이드를 봐 주세요",
  shortSecret: `서버 설정의 설치 비밀 값이 ${SETUP_SECRET_MIN}자보다 짧아요 · 더 긴 값으로 바꾼 뒤 다시 해 주세요`,
  next: "다음",
  checksTitle: "연결 점검",
  checkLabel: { db: "DB 연결 (Supabase pooler 주소)", storage: "사진 저장소 (R2)", rls: "보안 규칙(RLS) 꺼진 표", usage: "DB · 사진 저장 공간" } as const,
  checkOk: "괜찮아요",
  checkBad: "고쳐야 해요",
  checksBad: "빨간 줄을 고친 뒤 다시 해 주세요",
  ownerTitle: "주인 계정 만들기",
  ownerSub: "이 계정이 홈의 주인이에요. 주인은 한 명이고, 나중에 다른 사람에게 넘기는 화면은 없어요.",
  homeName: "홈 이름",
  homeNameEmpty: "홈 이름을 써 주세요",
  create: "주인 계정 만들기",
  made: "설치를 마쳤어요 · 홈이 열렸어요",
  after: "설치 비밀 값은 이제 다시 쓰이지 않아요. 서버 설정에서 지워 주세요.",
  pageTitle: "설치",
} as const;

export const BROKEN = {
  title: "주인 계정에 문제가 있어요",
  sub: "설치 가이드의 \"주인 바꾸는 법\"을 봐 주세요.",
  pageTitle: "점검",
} as const;

export const OFFLINE = {
  title: "지금은 홈을 불러올 수 없어요",
  sub: "잠시 뒤 다시 해 주세요.",
  retry: "다시 시도",
} as const;

/** 시험용 홈(진짜 서버로 바꾼 빌드)에서 아직 만들지 않은 문을 불렀을 때 — 백엔드를 묶음마다 만드는 동안에만 보여요(25 문서 4장) */
export const NOT_READY = {
  title: "아직 만드는 중이에요",
  sub: "이 주소는 시험용 홈이에요. 서버를 묶음마다 만들고 있어서, 아직 안 만든 화면은 열리지 않아요.",
} as const;

export const CRASH = {
  title: "문제가 생겼어요",
  sub: "다시 시도해도 안 되면 [오류 정보 복사]를 눌러 홈 주인에게 보내 주세요.",
  retry: "다시 시도",
  home: "홈으로",
  copy: "오류 정보 복사",
  copied: "오류 정보를 복사했어요",
  copyFailed: "복사하지 못했어요 · 아래 글을 직접 골라 복사해 주세요",
  note: "오류 정보에는 비밀번호 · 키 · 아이디 · 글 내용이 안 들어가요.",
} as const;

/** 저장 · 올리기 실패(D8 7-4) — 쓰던 내용은 그대로 둬요 */
export const SAVE_FAILED = "저장하지 못했어요 · 다시 해 주세요";

/** "다섯 번" — 횟수를 우리말 수로(시안 "다섯 번 틀려서") */
function tries(n: number): string {
  const words = ["", "한", "두", "세", "네", "다섯", "여섯", "일곱", "여덟", "아홉", "열"];
  return n >= 1 && n <= 10 ? `${words[n]} 번` : `${n}번`;
}
