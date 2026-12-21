/**
 * 지우기 세 갈래(D4 3-1)에 넘기는 값.
 *
 * 가. trash  휴지통으로 가는 것 — 묻기 → 바로 지우기 → 알림 + [되돌리기](= 방금 그것만 되살리기)
 * 나. soft   휴지통에 안 가는 작은 것 — 묻기 → 화면에서만 숨김 → 알림 + [되돌리기] → 알림이 사라질 때 진짜로 지움
 * 다. hard   되돌릴 수 없는 것 — 창에 "되돌릴 수 없어요" · 위험한 것은 글자를 쓰게 함 → 알림만
 *
 * 지우는 일 자체(run · commit · restore)는 늘 자료의 문(lib/data)을 불러요. 문이 can()으로 한 번 더 걸러요.
 */

import type { Result } from "@/lib/data/types";

type Common = {
  /** 누른 버튼 — 한 줄 · 한 칸을 지울 때. 그 바로 아래 작은 창이 떠요(없으면 가운데 창) */
  anchor?: HTMLElement | null;
  /** 지우는 버튼의 이름: 게시판 목록 · 글 = "삭제" / 위젯 · 댓글 · 세션 · 제어판 = "지우기" / 덜어 내기 = "빼기" / 붙인 스티커 전부 = "모두 떼기"(시안 8-15 · F19) */
  verb: "삭제" | "지우기" | "빼기" | "모두 떼기";
  /** 끝난 뒤 화면 자료를 새로 받기 */
  after?: () => void;
};

export type TrashAsk = Common & {
  kind: "trash";
  /** 묻는 말(처음 값 "정말 삭제할까요?") */
  question?: string;
  /** 무엇이 몇 개인지 + 같이 지워지는 것("이 글과 댓글이 지워져요." …) */
  lines?: string[];
  /** 알림에 쓸 개수와 세는 말(글 · 메모 · 페어 = 개 / 사진 = 장 / 프로필 = 명) */
  count: number;
  unit: "개" | "장" | "명";
  /** 알림 글을 바꾸고 싶을 때(처음 값 "N개를 휴지통으로 옮겼어요") */
  doneText?: string;
  run: () => Promise<Result<unknown>>;
  restore: () => Promise<Result<unknown>>;
  /** 지운 뒤 다른 화면으로 옮길 때(글 보기에서 지움 → 목록 — D4 4-1). 알림은 옮긴 다음에 떠요 */
  leave?: () => void;
};

export type SoftAsk = Common & {
  kind: "soft";
  /** "이 일정을 뺄까요?" · "\"분홍\" 세트를 지울까요?" */
  question: string;
  /** "일정을 뺐어요" */
  doneText: string;
  /** 화면에서만 숨기기 / 다시 보이기 */
  hide: () => void;
  unhide: () => void;
  /** 알림이 사라질 때 진짜로 지우기 */
  commit: () => Promise<Result<unknown>> | Result<unknown>;
};

export type HardAsk = Common & {
  kind: "hard";
  /** "N개를 영구 삭제할까요?" */
  question: string;
  lines?: string[];
  /** 위험한 것: 이 글자를 그대로 써야 버튼이 눌려요(게시판 이름 · "비우기" · "탈퇴" …) */
  typed?: string;
  /** 되돌릴 수 없다는 줄을 따로 쓰고 싶으면(처음 값 "되돌릴 수 없어요.") */
  irreversibleText?: string;
  /** 취소 버튼 이름(처음 값 "취소") */
  cancelLabel?: string;
  /** 진짜 버튼 이름이 verb와 다를 때(예: "신청 취소" · "영구 삭제") */
  confirmLabel?: string;
  doneText: string;
  run: () => Promise<Result<unknown>>;
};

export type DeleteAsk = TrashAsk | SoftAsk | HardAsk;
