/**
 * 그림 · 올리기 · 서식 글의 화면 글(F4). 시안 글은 "따옴표" 그대로, 〈 〉 글은 문서가 정한 것(D4 · D8).
 * 숫자는 limits.ts에서만 와요.
 */

import { CURSOR_FILE, IMG_TYPES, MB, UPLOAD_MAX } from "@/lib/config/limits";
import type { Reach } from "@/lib/data/types";


/** 파일 크기 글 — 1MB부터는 "1.2MB", 그 아래는 "34KB"(0.0MB로 보이지 않게) */
export const sizeText = (bytes: number) => (bytes >= MB ? `${(bytes / MB).toFixed(1)}MB` : `${Math.max(1, Math.round(bytes / 1024))}KB`);

/** 〈사진이 너무 커요 · 한 장에 ○MB까지 올릴 수 있어요〉(D8 3-2) */
export const TOO_BIG = `사진이 너무 커요 · 한 장에 ${Math.round(UPLOAD_MAX.imageBytes / MB)}MB까지 올릴 수 있어요`;

const TYPE_NAMES: Record<(typeof IMG_TYPES)[number], string> = { "image/jpeg": "JPG", "image/png": "PNG", "image/gif": "GIF", "image/webp": "WEBP" };
/** 받는 형식이 아님(이름표 기준 — 올리기 전에) */
export const WRONG_TYPE = `올릴 수 없는 파일이에요 · ${IMG_TYPES.map((t) => TYPE_NAMES[t]).join(" · ")} 사진만 돼요`;
/** 서버가 내용을 확인하지 못함(이름표만 바꾼 파일 · 깨진 파일) */
export const CHECK_FAILED = "사진을 확인하지 못했어요 · 사진 파일이 맞는지 봐 주세요";
/** 그 밖에 올리기 실패(D8 7-4 〈저장하지 못했어요〉와 같은 생각) */
export const UPLOAD_FAILED = "올리지 못했어요 · 다시 해 주세요";
/** 사진을 올릴 수 없는 사람(손님 · 승인 대기 · 세계 전용 멤버) */
export const UPLOAD_LOGIN = "사진은 로그인한 멤버만 올릴 수 있어요";

export type UploadError = "too_big" | "type" | "check" | "login" | "failed" | "cursor_broken" | "cursor_big" | "cursor_odd";

/** 커서 그림 칸의 한 줄(윈도우 커서 파일도 받아요 — B10 뒤 커서 고침) */
export const CURSOR_FILE_HELP = "윈도우 커서 파일(.cur · 움직이는 .ani)도 돼요 · 이 기기에서 그림(PNG)으로 바꿔서 올리고, 파일에 적힌 누르는 점도 맞춰요";

export const UPLOAD_ERROR_TEXT: Record<UploadError, string> = {
  too_big: TOO_BIG,
  type: WRONG_TYPE,
  check: CHECK_FAILED,
  login: UPLOAD_LOGIN,
  failed: UPLOAD_FAILED,
  cursor_broken: "커서 파일을 읽지 못했어요 · 깨졌거나 .cur · .ani 파일이 아니에요",
  cursor_big: `커서 파일이 너무 커요 · 그림 한 변 ${CURSOR_FILE.side}px · ${CURSOR_FILE.steps}장 · 파일 ${Math.round(CURSOR_FILE.maxBytes / MB)}MB까지 돼요`,
  cursor_odd: "이 커서 파일은 아직 못 읽는 모양이에요 · PNG나 GIF로 바꿔서 올려 주세요",
};

/** 올리기 줄의 머리 — 시안 3-3 "올리는 중 · N / M" · "N장을 올렸어요" */
export function uploadHeadline(done: number, total: number, failed: number): string {
  if (done + failed < total) return `올리는 중 · ${done} / ${total}`;
  if (failed === 0) return `${done}장을 올렸어요`;
  return done === 0 ? `${failed}장을 올리지 못했어요` : `${done}장을 올렸어요 · ${failed}장은 못 올렸어요`;
}

/** 그림이 닿는 넓이를 견줘요 — 사진이 붙일 곳보다 좁게 열려 있으면 true */
export function narrowerThan(photo: Reach, target: Reach): boolean {
  if (photo === "all" || photo === target) return false;
  // 붙일 곳이 쓴 사람과 주인만 보는 곳이면, 멤버 · 공동 작성자부터 보는 사진은 그 둘에게 보여요
  if (target === "private" && (photo === "member" || photo === "co")) return false;
  if (target === "co" && photo === "member") return false;
  return true;
}

/** D4 3-11 — 좁게 열린 사진을 골랐을 때의 한 줄(시안에 없음 · 괄호 안 글은 D4 그대로) */
export const NARROW_LINE: Record<Exclude<Reach, "all">, string> = {
  member: "이 사진은 멤버에게만 보여서 다른 사람에게는 빈칸이에요",
  co: "이 사진은 공동 작성자부터 보여서 다른 사람에게는 빈칸이에요",
  password: "이 사진은 비밀번호를 푼 사람에게만 보여서 다른 사람에게는 빈칸이에요",
  private: "이 사진은 올린 사람과 홈 주인에게만 보여서 다른 사람에게는 빈칸이에요",
};

/** 그림 넣기 창의 확대 글 — 시안 3-3 "1.0배" */
export const zoomText = (zoom: number) => `${(zoom / 100).toFixed(1)}배`;

/** 영상 파일(메신저 사진 · 동영상 칸 · 포스팅 본문 — 확정 2026-12-03 · mp4 · webm · 30MB · 1분) */
export const VIDEO = {
  add: "+ 동영상",
  busy: "올리는 중…",
  note: (mb: number, min: number) => `mp4 · webm · ${mb}MB · ${min}분까지 · 영상에는 찍은 곳 정보가 남을 수 있어요`,
  badFile: "mp4 · webm 영상만 올릴 수 있어요",
  tooBig: (mb: number) => `영상은 ${mb}MB까지 올릴 수 있어요`,
  tooLong: (min: number) => `영상은 ${min}분까지 올릴 수 있어요`,
  fail: "올리지 못했어요 · 다시 해 주세요",
  play: (label: string) => `${label} 틀기`,
  loading: "불러오는 중…",
  none: "영상을 볼 수 없어요",
  /** 포스팅 본문 */
  tool: "영상 파일",
  toolHint: "mp4 · webm 영상 올리기",
  added: "영상을 넣었어요 · 영상에는 찍은 곳 정보가 남을 수 있어요",
  full: (n: number) => `영상 파일은 한 글에 ${n}개까지 넣을 수 있어요`,
  inEditor: "올린 영상",
  inEditorHint: "글 보기에서 재생돼요",
  remove: "이 영상 빼기",
  player: "본문 영상",
} as const;

/** 사진 묶음 — ‹ ›로 넘겨 보는 한 칸(포스팅 본문 · 2026-12-16) */
export const SLIDER = {
  role: "사진 묶음",
  label: (n: number) => `사진 묶음 ${n}장`,
  alt: (no: number, total: number) => `묶음 사진 ${no} / ${total}`,
  prev: "앞 사진",
  next: "다음 사진",
  none: "볼 수 없는 사진",
} as const;

/** 본문 사진 보기 · 크기 · 나란히 놓기(포스팅 본문 · 2026-12-16) */
export const PHOTO_VIEW = {
  open: (no: number) => `사진 ${no} 크게 보기`,
  label: (no: number) => `사진 ${no}`,
  actual: "원본 크기로",
  fit: "화면에 맞추기",
} as const;
export const PHOTO_EDIT = {
  tools: "사진 도구",
  corner: "모퉁이를 끌면 크기가 바뀌어요",
  hint: "모퉁이를 끌면 크기 · 사진을 잡아 다른 사진 옆에 놓으면 나란히",
  hintTouch: "모퉁이를 끌면 크기 · 사진을 꾹 눌러 끌면 옮겨져요",
  smaller: "작게",
  bigger: "크게",
  reset: "원래 크기",
  beside: "앞 사진 옆에 놓기",
  strip: "여백 없이 세로로 묶기",
  stripHint: "바로 위 · 아래로 이어진 사진까지 웹툰처럼 틈 없이 이어요",
  alone: "따로 떼기",
  front: "이 사진 앞으로",
  back: "이 사진 뒤로",
  up: "한 줄 위로",
  down: "한 줄 아래로",
  remove: "이 사진 빼기",
  pick: (no: number) => `나란히 놓은 사진 ${no} 고르기`,
  full: (max: number) => `한 줄에는 ${max}장까지 나란히 놓을 수 있어요`,
  none: "[볼 수 없는 사진]",
} as const;

/** 사진 여러 장 넣기 창(포스팅 본문 · 메모 · 스티커 — 2026-12-16) */
export const MULTI = {
  file: "파일 고르기",
  album: "앨범에서 고르기",
  help: "여러 장을 한꺼번에 고를 수 있어요 · 원본은 그대로 보관해요",
  drop: "사진을 여기로 끌어다 놓거나 [파일 고르기]를 눌러요 · 여러 장도 한꺼번에 돼요",
  dropAlbum: "사진을 여기로 끌어다 놓거나 [파일 고르기] · [앨범에서 고르기]를 눌러요 · 여러 장도 한꺼번에 돼요",
  picked: (n: number, max: number) => `고른 사진 ${n} / ${max}장`,
  pickHint: "사진을 누르면 차례를 바꾸거나 뺄 수 있어요",
  thumb: (no: number) => `고른 사진 ${no}`,
  front: "앞으로",
  back: "뒤로",
  remove: "빼기",
  full: (max: number) => `${max}장까지만 더 넣을 수 있어요`,
  cut: (took: number) => `넣을 수 있는 만큼만 골랐어요 · 앞의 ${took}장`,
  insert: (n: number) => (n > 1 ? `${n}장 넣기` : "넣기"),
  how: "넣는 방법",
  each: "한 장씩 이어서",
  group: "한 묶음으로(‹ › 넘겨 보기)",
  strip: "여백 없이 세로로 묶기(웹툰)",
} as const;

/** 포스팅 본문의 사진 묶음 · 접은 글 편집(2026-12-16) */
export const GALLERY_EDIT = {
  head: (n: number) => `사진 묶음 · ${n}장`,
  hint: "글 보기에서 ‹ ›로 넘겨 봐요 · 사진을 누르면 차례를 바꾸거나 뺄 수 있어요",
  headStrip: (n: number) => `여백 없이 세로로 · ${n}장`,
  hintStrip: "글 보기에서 본문 칸에 꽉 차게, 틈 없이 세로로 이어져요 · 사진을 누르면 차례를 바꾸거나 뺄 수 있어요",
  how: "보이는 방법",
  slide: "‹ › 넘겨 보기",
  strip: "여백 없이 세로로",
  tooMany: (max: number) => `‹ ›로 넘겨 보는 묶음에는 ${max}장까지 들어가요 · 사진을 빼고 바꿔 주세요`,
  more: "사진 더 넣기",
  split: "낱장으로 풀기",
  remove: "이 묶음 빼기",
  full: (max: number) => `한 묶음에는 ${max}장까지 넣을 수 있어요`,
} as const;
export const FOLD = {
  tool: "접은 글",
  toolHint: "접은 글 넣기(제목을 누르면 펼쳐져요)",
  title0: "접은 글",
  titlePh: "접은 글 제목 · 비우면 '접은 글'",
  titleAria: "접은 글 제목",
  openLabel: "펼친 채로 보이기",
  unwrap: "접기 풀기",
  nested: "접은 글 안에는 접은 글을 또 넣을 수 없어요",
  full: (n: number) => `접은 글은 한 글에 ${n}개까지 넣을 수 있어요`,
} as const;
