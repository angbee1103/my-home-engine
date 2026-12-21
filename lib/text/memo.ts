/**
 * 메모형 화면의 글(F9 · 시안 4-1 Board-Memo · 4-2 Memo-M · 4-3 Memo-Write · 4-4 Memo-Write-M · D4 4-3).
 * 따옴표 글은 시안 그대로예요. 〈 〉로 적은 줄은 시안에 없어서 Claude가 정한 글이에요(23 문서 10장 R).
 * 이름 뒤 조사는 withJosa로만 붙여요. 숫자는 limits.ts에서만 와요.
 */

import { MEMO_PHOTOS, MEMO_PIN_MAX } from "@/lib/config/limits";
import type { MemoAlign, MemoStatus } from "@/lib/data/memo";

export const STATUS_LABEL: Record<MemoStatus, string> = { open: "진행 중", done: "완결" };

/** 글 정렬(타래 전체 · 2026-12-16) */
export const ALIGN_LABEL: Record<MemoAlign, string> = { left: "왼쪽", center: "가운데", right: "오른쪽", justify: "양쪽" };
export const ALIGN = {
  label: "글 정렬",
  action: "글 정렬",
  title: "이 타래의 글 정렬",
  help: "이 타래의 메모 전부에 걸려요 · 양쪽은 줄의 양 끝을 맞추고 마지막 줄은 왼쪽이에요",
  done: (a: string) => `${a} 정렬로 바꿨어요`,
} as const;

export const LIST = {
  newMemo: "새 메모",
  statusLabel: "진행 상태",
  statusAll: "전체",
  /** 폰 머리글 아래 "타래 N개"(시안 4-2) */
  count: (n: number) => `타래 ${n}개`,
  pinned: "고정됨",
  pin: "맨 앞에 고정",
  unpin: "고정 풀기",
  fresh: (n: number) => `새 ${n > 99 ? "99+" : n}`,
  del: "삭제",
  more: (title: string) => `${title} 더 보기`,
  pick: (title: string) => `${title} 선택`,
  close: "닫기",
  deleteThread: "타래 통째로 삭제",
  /** 〈 〉 */
  pinFull: `맨 앞 고정은 ${MEMO_PIN_MAX}개까지예요 · 다른 메모의 고정을 먼저 풀어요`,
  pinned_done: "맨 앞에 고정했어요",
  unpinned_done: "고정을 풀었어요",
} as const;

/** 타래 지우기 · 낱장 지우기(시안 4-1 · D4 3-1 "같이 지워지는 것은 창에 적어요") */
export const DEL = {
  threadQuestion: "메모 타래를 통째로 삭제할까요?",
  threadLine: (replies: number) => `첫 메모와 이어진 메모 ${replies}개가 함께 지워져요.`,
  manyQuestion: (n: number) => `메모 타래 ${n}개를 삭제할까요?`,
  entryQuestion: "이 메모를 삭제할까요?",
  entryLine: "이 메모 하나만 지워져요.",
  entryDone: "메모 1개를 휴지통으로 옮겼어요",
} as const;

export const THREAD = {
  back: "← 메모 목록",
  backShort: "메모 목록으로",
  count: (n: number) => `메모 ${n}개`,
  head: (tag: string | null, vis: string) => ["메모", tag ? `#${tag}` : null, vis].filter(Boolean).join(" · "),
  editTitle: "제목 고치기",
  editMeta: "태그 · 공개 범위",
  editMetaLong: "태그 · 공개 범위 고치기",
  toDone: "완결로 바꾸기",
  toOpen: "진행 중으로 바꾸기",
  deleteThread: "타래 삭제",
  menu: "타래 메뉴",
  entryMenu: "메모 메뉴",
  copyLink: "링크 복사",
  copied: "이 메모 링크를 복사했어요",
  /** 〈 〉 복사가 막힌 브라우저 */
  copyFail: "링크를 복사하지 못했어요 · 주소 칸에서 직접 복사해 주세요",
  edit: "수정",
  del: "삭제",
  delFirst: "삭제 (타래 통째로)",
  edited: " · 수정됨",
  fresh: "새",
  jump: (n: number) => `새로 이어진 메모 ${n}개 ↓`,
  jumped: "새로 이어진 메모로 내려갔어요",
  save: "저장",
  cancel: "취소",
  titleLabel: "제목",
  tagLabel: "태그",
  noTag: "태그 없음",
  visLabel: "공개 범위",
  /** 〈 〉 */
  saved: "고쳤어요",
  toDoneDone: "완결로 바꿨어요",
  toOpenDone: "진행 중으로 바꿨어요",
  /** 〈 〉 링크로 열었는데 그 낱장이 지워졌으면 타래 맨 위로(D4 15장 D) */
  entryGone: "그 메모는 지워졌어요 · 타래 맨 위를 보여 드려요",
  photoOpen: "사진 크게 보기",
  photoAlt: "메모 사진",
  leftMember: "나간 멤버",
} as const;

export const COMPOSE = {
  label: "이어 쓸 메모",
  placeholder: "이어 쓸 메모 · 길어져도 그대로 다 보여요",
  placeholderShort: "이어 쓸 메모 입력 · 링크는 자동으로 걸려요",
  submit: "메모 잇기",
  submitShort: "잇기",
  hint: "Ctrl+Enter로 잇기 · 링크는 자동으로 걸려요 · 이어지면 참여한 사람들에게 알림이 가요",
  photo: "사진",
  photoAdd: "사진 넣기",
  photoRemove: "사진 빼기",
  photoNote: (n: number) => (n ? `사진 ${n}/${MEMO_PHOTOS}` : `사진은 메모 하나에 ${MEMO_PHOTOS}장까지`),
  photoFull: `사진은 메모 하나에 ${MEMO_PHOTOS}장까지 넣을 수 있어요`,
  bg: "바탕",
  bgPick: "바탕색 고르기",
  bold: "굵게",
  bgNone: "바탕 없음(면 색)",
  bgSwatch: (c: string) => `바탕색 ${c}`,
  /** 완결된 타래 — 보이되 막힘 + 까닭(D4 11장 6번 · 시안에 없는 조각) */
  doneBlocked: "완결된 메모예요 · 시작한 사람이 진행 중으로 바꾸면 다시 이어 쓸 수 있어요",
  /** 〈 〉 빈 메모 */
  empty: "이어 쓸 글이나 사진을 넣어 주세요",
  /** 〈 〉 */
  added: "메모를 이었어요",
} as const;

export const WRITE = {
  title: "새 메모",
  titleLabel: "제목 (목록에는 제목만 보여요)",
  titlePlaceholder: "메모 제목",
  titleEmpty: "제목을 써 주세요",
  tagLabel: "태그",
  tagNone: "없음",
  firstLabel: "첫 메모",
  firstPlaceholder: "썰의 시작 · 길게 써도 그대로 다 보여요 · 링크는 자동으로 걸려요",
  firstEmpty: "첫 메모를 써 주세요",
  statusLabel: "상태",
  listLabel: "목록",
  pin: "맨 앞에 고정",
  pinCount: (n: number) => `(${n}/${MEMO_PIN_MAX})`,
  saveNote: "쓰는 내용은 자동으로 임시저장돼요",
  savedNote: (when: string) => `임시저장됨 · ${when} · 창을 닫아도 남아 있어요`,
  cancel: "취소",
  post: "올리기",
  posted: "메모를 올렸어요",
  postedLine: (title: string, pinned: boolean) => `"${title}" 타래가 ${pinned ? "목록 맨 앞(고정)에 생겼어요" : "목록에 새로 생겼어요. 고정 메모 바로 아래에 보여요"}. 이제 메모 안에서 이어 쓸 수 있어요.`,
  more: "하나 더 쓰기",
  goMemo: "메모로 가기",
} as const;

/** 〈 〉 고치기 · 잇기가 안 됐을 때의 알림(무엇이 왜 안 됐는지 짧게 — D8 7-4) */
export function memoFailText(f: { error: string; reason?: string }): string {
  if (f.error === "blocked" && f.reason === "pin_full") return LIST.pinFull;
  if (f.error === "blocked" && f.reason === "memo_done") return COMPOSE.doneBlocked;
  if (f.error === "notfound") return "이미 지워졌거나 찾을 수 없어요";
  if (f.error === "forbidden" || f.error === "blocked") return "이 메모는 고칠 수 없어요";
  if (f.error === "invalid") return "고칠 곳이 있어요 · 다시 확인해 주세요";
  return "저장하지 못했어요 · 다시 해 주세요";
}
