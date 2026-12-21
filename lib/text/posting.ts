/**
 * 포스팅형 화면의 글(F7 · 시안 2-1 ~ 2-6).
 * 따옴표 글은 시안 그대로예요. 〈 〉로 적은 줄은 시안에 없어서 Claude가 정한 글이에요(23 문서 10장 P).
 * 이름 뒤 조사는 withJosa(lib/text/josa.ts)로만 붙여요.
 * 숫자는 limits.ts에서만 가져와요(F23 나-09).
 */

import { COMMENT_MAX, GUEST_NAME_MAX, TITLE_MAX } from "@/lib/config/limits";
import { withJosa } from "./josa";
import { reasonText } from "./reasons";

export const LIST_HEAD = { no: "번호", title: "제목", date: "날짜", comments: "댓글", manage: "관리" } as const;

export const ROW = {
  edit: "수정",
  del: "삭제",
  more: (title: string) => `${title} 수정·삭제`,
  pick: (title: string) => `${title} 선택`,
  open: (title: string) => `${title} 열기`,
  close: "닫기",
  commentsMeta: (date: string, n: number | null) => (n === null ? date : `${date} · 댓글 ${n}`),
  leftAuthor: "나간 멤버",
} as const;

/** 지우기 창의 글(D4 3-1 · 시안 2-1 · 2-3) */
export const DEL = {
  one: "글 1개를 삭제해요.",
  withComments: "이 글과 댓글이 지워져요.",
  /** 시안 2-3: "이 댓글을 지울까요? 달린 답글도 같이 지워져요." — 묻는 말 + 같이 지워지는 것 */
  commentQ: "이 댓글을 지울까요?",
  commentLine: "달린 답글도 같이 지워져요.",
  commentDone: "댓글을 휴지통으로 옮겼어요",
} as const;

export const VIEW = {
  back: (board: string) => `${board} 목록`,
  prev: "이전 글",
  next: "다음 글",
  noPrev: "처음 글이에요",
  noNext: "마지막 글이에요",
  related: (n: number) => `연관 포스트 ${n}`,
  relatedTitle: "연관 포스트",
  relatedNote: "이 글과 서로 묶인 글들이에요",
  relatedFold: "접기",
  relatedClose: "연관 포스트 닫기",
  manage: "글 수정·삭제",
  lockedTitle: "비밀번호가 걸린 글이에요",
  lockedButton: "비밀번호 쓰기",
} as const;

/** 글 브금(시안 2-3 · D4 6장) */
export const BGM = {
  region: "이 글의 브금",
  hide: "플레이어 숨기기",
  show: "글 브금 플레이어 보이기",
  play: "재생",
  pause: "일시정지",
  prev: "이전 곡",
  next: "다음 곡",
  /** 〈 〉 브라우저가 처음 누르기 전에는 소리를 막아서(D4 6장) */
  waiting: "▶을 누르면 이 글의 브금이 나와요",
  loading: "브금을 불러오는 중…",
  error: "이 브금을 재생할 수 없어요",
  off: "이 기기에서 브금을 꺼 두었어요 · ♪ 메뉴에서 다시 켜요",
  untitled: "글 브금",
} as const;

export const COMMENT = {
  head: (n: number) => `댓글 ${n}`,
  fold: "접기 ▴",
  unfold: "펼치기 ▾",
  unfoldMobile: (n: number) => `댓글 ${n} 펼치기`,
  guestMark: "(손님)",
  edited: "· 수정됨",
  reply: "답글",
  edit: "수정",
  del: "삭제",
  cancel: "취소",
  save: "저장",
  editLabel: "댓글 고치기",
  writeLabel: "댓글 쓰기",
  placeholder: "댓글을 써요",
  nameLabel: "이름",
  namePlaceholder: "손님 이름",
  submit: "등록",
  attach: "사진 첨부",
  photoRemove: "빼기",
  guestNote: "손님 댓글은 쓴 뒤에 고치거나 지울 수 없어요. 지우고 싶으면 홈 주인에게 말해 주세요.",
  flood: reasonText("flood"),
  /** 〈 〉 */
  nameTaken: "멤버 닉네임과 같은(닮은) 이름은 쓸 수 없어요",
  nameEmpty: "이름을 써 주세요",
  /** 〈 〉 F23 나-03 — 빈 이름과 긴 이름을 따로 알려요 */
  nameLong: `이름은 ${GUEST_NAME_MAX}자까지예요`,
  bodyEmpty: "댓글 내용을 써 주세요",
  /** 〈 〉 F23 나-05 */
  bodyLong: `댓글은 ${COMMENT_MAX}자까지예요`,
  closedForPost: "이 글은 댓글을 받지 않아요",
  empty: "아직 댓글이 없어요.",
  failed: "댓글을 올리지 못했어요 · 다시 해 주세요",
  photoAlt: "댓글에 붙인 사진",
  photoOpen: "댓글 사진 원본 보기",
  replyLabel: (name: string) => `${name}에게 답글 쓰기`, // "에게"는 받침과 상관없이 같아요
  replyPlaceholder: "답글을 써요",
} as const;

export const WRITE = {
  newTitle: "새 글",
  editTitle: "글 고치기",
  board: "게시판",
  boardOption: (name: string) => `${name} · 포스팅형`,
  title: "제목",
  titleEmpty: "제목을 써 주세요",
  /** 〈 〉 F23 나-04 */
  titleLong: `제목은 ${TITLE_MAX}자까지예요`,
  /** 〈 〉 F23 나-01 — 게시판을 바꿨더니 고른 공개 범위를 그 게시판에서 못 고를 때 */
  visMoved: (label: string) => `이 게시판에서는 고를 수 없는 공개 범위라서 ${withJosa(`"${label}"`, "으로/로")} 바꿨어요`,
  save: "임시저장",
  savedJust: "방금 임시저장됨",
  savedAt: (stamp: string) => `${stamp}에 임시저장됨`,
  preview: "미리보기",
  backToEdit: "편집으로 돌아가기",
  submit: "올리기",
  saveEdit: "고친 내용 저장",
  cancelEdit: "고치지 않고 돌아가기",
  close: "쓰기 그만두기",
  next: "다음",
  settings: "글 설정",
  settingsOpen: "펼치기 ▾",
  settingsClose: "접기 ▴",
  settingsFold: "설정 접기",
  backToWrite: "글 쓰기로 돌아가기",
  editingNote: "이미 올린 글을 고치는 중이에요. 저장하면 게시글에 바로 반영돼요.",
  bodyPlaceholder: "본문을 써요 · 사진은 끌어다 놓거나 사진 버튼으로, 유튜브 링크를 붙이면 자동으로 플레이어가 돼요",
  posted: "글을 올렸어요",
  updated: "고친 내용을 저장했어요",
  failed: "올리지 못했어요 · 권한이 없거나 게시판을 찾을 수 없어요",
  fixList: (names: string[]) => `고칠 곳: ${names.join(", ")}`,
  noBoard: "이 게시판에는 글을 쓸 수 없어요.",
} as const;

/** 고칠 곳 이름(문이 돌려준 칸 → 화면 글) */
export const FIELD_NAME: Record<string, string> = {
  title: "제목",
  body: "본문",
  tags: "태그",
  vis: "공개 범위",
  password: "글 비밀번호",
  image: "사진(남이 올린 사진 · 볼 수 없는 사진은 넣을 수 없어요)",
  bgm: "글 브금(유튜브 주소를 써 주세요)",
  bg: "글 배경",
  cover: "대표 이미지",
  related: "연관 포스트(볼 수 없는 글은 묶을 수 없어요)",
  settings: "글 설정",
};

/** 글 설정 칸(시안 2-5 · 2-6) */
export const SET = {
  tags: "태그",
  tagAdd: "태그 추가",
  tagPlaceholder: "태그 입력 후 엔터",
  tagRemove: (t: string) => `${t} 태그 빼기`,
  vis: "공개 범위",
  cover: "대표 이미지",
  coverNone: "없음",
  coverPick: "사진 넣기",
  coverChange: "다시 고르기",
  coverRemove: "대표 이미지 빼기",
  coverHelp: "사진을 올리거나 앨범 그림에서 골라요. 목록의 사진형 테마(썸네일 · 사진 카드)에 보여요. 없음이면 글자 카드로 나와요.",
  coverSlots: { pc: "컴퓨터 목록 4:3", mob: "폰 목록 1:1" },
  coverViewNote: { pc: "컴퓨터 목록의 썸네일 · 사진 카드 모양이에요.", mob: "폰 목록의 정사각 썸네일 모양이에요." },
  look: "글 배경 · 겉 테두리",
  bg: "글 배경",
  bgModes: { none: "없음", color: "단색", photo: "사진" },
  bgHex: "직접 입력",
  bgPhoto: "배경 사진",
  bgPhotoPick: "사진 넣기",
  bgText: "글자색",
  bgTextOpts: { white: "흰 글자", black: "검정 글자" },
  bgDim: "사진 덮는 정도",
  frame: "겉 테두리",
  frameOpts: { on: "있음 (글을 네모 틀이 감싸요)", off: "없음 (틀 없이 페이지 전체)" },
  frameNote: (frame: boolean, hasBg: boolean) =>
    frame ? "틀 안에서만 글 배경이 보여요." : hasBg ? "네모 틀이 사라지고 글 배경이 페이지 안쪽 전체에 깔려요. 메뉴줄은 그대로예요." : "네모 틀만 사라지고 글이 페이지 위에 바로 놓여요.",
  miniLabel: "글 보기에서 이렇게 보여요",
  miniNote: "아래 본문 칸에도 바로 보여요",
  fx: "화면 효과",
  bgm: "글 브금",
  bgmPlaceholder: "유튜브 링크 (영상 또는 플레이리스트)",
  bgmShow: "글에 플레이어 보이기",
  /** 〈 〉 D4 6장 */
  bgmBad: "유튜브 주소를 써 주세요",
  related: "연관 포스트",
  relatedPlaceholder: "글 제목으로 찾아서 묶기",
  relatedRemove: (t: string) => `${t} 빼기`,
  relatedNone: "맞는 글이 없어요",
  relatedFull: (n: number) => `연관 포스트는 ${n}개까지 묶어요`,
  relatedAdd: (t: string) => `${t} 묶기`,
  relatedDone: "다 골랐어요",
  relatedBoth: "묶은 글에도 이 글이 연관 포스트로 보여요. 빼면 양쪽에서 빠져요.",
  comments: "댓글",
  commentsOn: "댓글 받기",
  commentsPhotos: "댓글에 사진 첨부 허용",
  /** 요약 줄(접힌 글 설정 옆) */
  summaryFx: (s: string) => `효과 ${s}`,
  summaryFrameOff: "겉 테두리 없음",
  summaryCover: "대표 이미지",
  bgSummary: { none: "배경 없음", color: "단색 배경", photo: "사진 배경" },
} as const;
