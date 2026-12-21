/**
 * 앨범형 화면의 글(F8 · 시안 3-1 ~ 3-4 · D4 4-2).
 * 따옴표 글은 시안 그대로예요. 〈 〉로 적은 줄은 시안에 없어서 Claude가 정한 글이에요(23 문서 10장 Q).
 * 이름 뒤 조사는 withJosa(lib/text/josa.ts)로만 붙여요. 숫자는 limits.ts에서만 와요.
 */

import { ALBUM_DESC_MAX, ALBUM_UPLOAD_MAX } from "@/lib/config/limits";

export const LIST = {
  /** 시안 3-1 "사진 N장 · 미리보기는 정방형, 누르면 원본" / 3-2 "사진 N장 · 누르면 원본" */
  intro: "미리보기는 정방형, 누르면 원본",
  introShort: "누르면 원본",
  upload: "사진 올리기",
  /** 묶음 칸의 표시(시안 3-1 "3장" · 3-2 "3") */
  bundle: (n: number) => `${n}장`,
  cellLabel: (title: string, n: number, tags: string[]) => [title, n > 1 ? `${n}장 묶음` : "", tags.length ? `태그 ${tags.join(" ")}` : ""].filter(Boolean).join(", "),
  pick: (title: string) => `${title} 선택`,
  tagButton: "태그 붙이기",
  /** 폰의 고르기 줄은 짧게(시안 3-2 "태그") */
  tagButtonShort: "태그",
} as const;

/** 편집 모드의 [태그 붙이기] 창(시안 3-1 · 3-2) */
export const TAG_SHEET = {
  title: (n: number) => `사진 ${n}장에 태그 붙이기`,
  note: "이미 붙은 태그는 그대로 두고 고른 태그만 더해요",
  newTag: "+ 새 태그",
  newTagLabel: "새 태그 이름",
  addNew: "더하기",
  apply: "붙이기",
  cancel: "취소",
  /** 〈 〉 */
  noneChosen: "붙일 태그를 골라 주세요",
  done: (n: number, tags: string[]) => `${n}장에 ${tags.map((t) => `#${t}`).join(" ")} 태그를 붙였어요`,
  /** 〈 〉 남의 사진은 고칠 수 없어서(D2 4-2) 내 사진에만 붙여요 */
  skipped: (n: number) => `내가 올리지 않은 사진 ${n}장은 그대로예요`,
  noneMine: "내가 올린 사진만 태그를 붙일 수 있어요",
  tooMany: "한 사진에 붙일 수 있는 태그 수를 넘어요",
} as const;

/** 크게 보기(시안 3-1 · 3-2 "원본 보기") */
export const VIEWER = {
  title: "사진 크게 보기",
  close: "닫기",
  prev: "이전 사진",
  next: "다음 사진",
  pos: (i: number, n: number) => `${i} / ${n}`,
  bundle: (i: number, n: number) => `묶음 ${i}/${n}`,
  tagsHead: "태그 · 누르면 그 태그만 보기",
  descHead: "설명",
  noDesc: "설명이 없어요",
  fill: "크게 채워 보기",
  fit: "한 화면에 맞추기",
  edit: "태그·설명 고치기",
  recrop: "미리보기 영역 다시 고르기",
  original: "원본 내려받기",
  del: "삭제",
  noComments: "앨범형은 댓글 없이 사진만 보여줘요",
  /** 시안 3-2 */
  hintMobile: "옆으로 밀어서 넘기기 · 두 손가락으로 확대 · 태그를 누르면 그 태그만 보기",
  loading: "불러오는 중…",
  cannot: "이 사진을 볼 수 없어요",
  delLine: "사진 1장을 삭제해요.",
  stage: "사진 · 옆으로 밀거나 화살표로 넘겨요",
} as const;

/** 크게 보기 안에서 고치기(시안 3-1 · 3-2 · R2-52 ②) */
export const VIEW_EDIT = {
  tagsHead: "태그 · 눌러서 붙이고 떼요",
  desc: "설명",
  vis: "공개 범위",
  cancel: "취소",
  save: "저장",
  /** 〈 〉 새 태그는 올리기 화면에서만 만들어요(D4 4-2) */
  noTags: "이 게시판에 아직 태그가 없어요 · 새 태그는 사진을 올릴 때 만들어요",
  descTooLong: `설명은 ${ALBUM_DESC_MAX}자까지 쓸 수 있어요`,
  /** 〈 〉 */
  failed: "고치지 못했어요 · 다시 해 주세요",
} as const;

/** [미리보기 영역 다시 고르기](D4 3-11 "올린 뒤에도 크게 보기에서") */
export const RECROP = {
  title: "미리보기 영역 다시 고르기",
  note: "정방형 칸을 움직여서 고르기",
  preview: "목록에서는 이렇게",
  cancel: "취소",
  save: "저장",
  saved: "미리보기 영역을 바꿨어요",
} as const;

/** 올리기(시안 3-3 PC · 3-4 모바일) */
export const UPLOAD = {
  title: "앨범에 사진 올리기",
  close: "닫기",
  drop: "사진을 여기로 끌어다 놓거나",
  pick: "파일 고르기",
  dropNote1: "여러 장을 한 번에 올릴 수 있어요 · JPG, PNG, GIF, WEBP",
  dropNote2: "원본은 그대로 보관하고, 보기용 가벼운 사본을 따로 만들어요",
  /** 〈 〉 가짜 자료라서 — 사본은 백엔드에서 만들어요 */
  count: (n: number) => `${n}장 · 끌어서 순서 바꾸기`,
  more: "+ 더 추가",
  remove: (label: string) => `${label} 빼기`,
  select: (label: string) => `${label} 맞추기`,
  label: (i: number) => `사진 ${i}`,
  moveBack: "앞으로",
  moveFwd: "뒤로",
  order: "순서",
  cropHead: (label: string) => `${label} · 목록 미리보기 영역`,
  cropNote: "정방형 칸을 움직여서 고르기",
  cropNoteMobile: "사진을 끌어서 위치를, 두 손가락으로 크기를 맞춰요 · 목록에서 보일 정방형 영역",
  preview: "목록에서는 이렇게",
  tagsHead: "이 사진 태그",
  tagsToAll: "이 태그를 모든 사진에 더하기",
  tagsAdded: "모든 사진에 더했어요",
  noTag: "태그 없음",
  newTag: "+ 새 태그",
  newTagLabel: "새 태그 이름",
  addNew: "더하기",
  desc: "설명 (선택 · 검색에 쓰여요)",
  bundle: "한 묶음으로 올리기",
  bundleOn: (n: number) => `목록엔 1번 사진 한 칸, 열면 ${n}장을 넘겨봐요`,
  bundleOnShort: (n: number) => `목록엔 한 칸, 열면 ${n}장 넘겨보기`,
  bundleOff: "한 장씩 따로 올라가요",
  vis: "공개 범위",
  cancel: "취소",
  go: (n: number) => `${n}장 올리기`,
  /** 시안 3-3 · 3-4 */
  uploading: (done: number, n: number) => `올리는 중 · ${done} / ${n}`,
  uploaded: (n: number) => `${n}장을 올렸어요`,
  /** 〈 〉 일부만 올라갔을 때 */
  partly: (ok: number, failed: number) => `${ok}장을 올렸어요 · ${failed}장은 못 올렸어요`,
  noneUp: "사진을 올리지 못했어요 · 다시 해 주세요",
  /** 〈 〉 */
  retry: "다시 해 보기",
  keepGoing: "올리는 동안 다른 화면으로 가도 계속 올라가요",
  stateWait: "대기",
  stateUp: "올리는 중",
  stateDone: "완료",
  stateFail: "못 올림",
  toAlbum: "앨범에서 보기",
  again: "더 올리기",
  /** 모바일 단계(시안 3-4) */
  steps: { pick: "사진 고르기", crop: "미리보기 영역", set: "올리기 설정", up: "올리기" },
  next: "다음",
  nextN: (n: number) => `다음 (${n})`,
  back: "이전 단계",
  pickedHead: (n: number) => `고른 사진 ${n}장 · 고른 차례대로 올라가요`,
  pickMore: "사진 더 고르기",
  strip: (i: number, n: number) => `${i} / ${n} · 눌러서 다른 사진 맞추기`,
  setPhotos: (n: number) => `올릴 사진 ${n}장`,
  allTags: "모든 사진에 같은 태그 붙이기 (선택)",
  allTagsNote: "사진마다 붙인 태그는 그대로 두고 더해요",
  setNote: "원본은 그대로 보관하고, 목록과 보기용으로 가벼운 사본을 따로 만들어요. 앨범에서 사진을 누르면 원본이 열려요.",
  /** 〈 〉 */
  tooMany: `한 번에 ${ALBUM_UPLOAD_MAX}장까지 올릴 수 있어요`,
  cut: (n: number) => `${n}장은 ${ALBUM_UPLOAD_MAX}장을 넘어서 뺐어요`,
  rejected: (name: string, why: string) => `${name} · ${why}`,
  unreadable: "사진으로 읽을 수 없는 파일이에요",
  descTooLong: `설명은 ${ALBUM_DESC_MAX}자까지 쓸 수 있어요`,
  emptyPick: "올릴 사진을 골라 주세요",
  cantWrite: "이 앨범에 사진을 올릴 수 없어요",
  leaveAsk: "고른 사진을 올리지 않고 나갈까요?",
  leaveLine: "고른 사진과 맞춘 영역 · 태그 · 설명이 사라져요.",
  leaveYes: "나가기",
  leaveNo: "계속 고르기",
} as const;
