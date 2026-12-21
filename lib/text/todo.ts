/**
 * 투두 / 위시형 화면의 글(F9 · 시안 7-1 Board-Todo · 7-2 Board-Todo-M · D4 4-6).
 * 따옴표 글은 시안 그대로예요. 〈 〉로 적은 줄은 시안에 없어서 Claude가 정한 글이에요(23 문서 10장 R).
 * 숫자는 limits.ts에서만 와요.
 */

import { TODO_LINKS } from "@/lib/config/limits";
import type { TodoMode } from "@/lib/data/todo";

type ModeText = {
  /** 매거진 목차 윗줄 왼쪽(시안 "TODO LIST · VOL. 11") */
  kick: string;
  listWord: string;
  doneTab: string;
  addPh: string;
  ck: string;
  moved: string;
  movedMany: (n: number) => string;
  back: string;
  doneHint: string;
  emptyDone: string;
};

export const MODE: Record<TodoMode, ModeText> = {
  todo: {
    kick: "TODO LIST",
    listWord: "할 일",
    doneTab: "완료",
    addPh: "할 일을 적고 엔터",
    ck: "완료로 표시",
    moved: "완료로 옮겼어요",
    movedMany: (n) => `${n}개를 완료로 옮겼어요`,
    back: "할 일로 되돌렸어요",
    doneHint: "완료한 날짜별로 모여요. 지난 시간 동안 뭘 했는지 볼 수 있어요. 체크를 풀면 다시 할 일로 돌아가요.",
    emptyDone: "아직 완료한 일이 없어요",
  },
  wish: {
    kick: "WISH LIST",
    listWord: "바라는 것",
    doneTab: "이룬 것",
    addPh: "갖고 싶은 것, 해보고 싶은 것을 적고 엔터",
    ck: "이뤘어요로 표시",
    moved: "이룬 것으로 옮겼어요",
    movedMany: (n) => `${n}개를 이룬 것으로 옮겼어요`,
    back: "바라는 것으로 되돌렸어요",
    doneHint: "이룬 날짜별로 모여요. 체크를 풀면 다시 바라는 것으로 돌아가요.",
    emptyDone: "아직 이룬 게 없어요",
  },
};

export const TODO = {
  search: "제목, 내용, 태그로 검색",
  searchLabel: "이 게시판에서 검색",
  add: "추가",
  addLabel: "새 항목 제목",
  tagPh: "태그",
  tagLabel: "태그, 띄어쓰기로 여러 개, 비워도 돼요",
  all: "전체",
  linkHas: "링크 있음",
  noBody: "아직 내용이 없어요. 고치기를 눌러 적어요.",
  linkOpen: "새 창에서 링크를 열어요",
  edit: "고치기",
  del: "삭제",
  delOne: (title: string) => `${title} 삭제`,
  pick: (title: string) => `${title} 고르기`,
  uncheck: (title: string) => `${title} · 체크 풀기`,
  titleLabel: "제목",
  editTagPh: "태그 · 띄어쓰기로 여러 개",
  bodyLabel: "내용",
  boldHint: "글자를 고르고 B를 누르면 굵게 보여요",
  preview: "보이는 모습",
  linkPh: "링크 주소 붙이기",
  linkLabel: "링크 주소",
  linkAdd: "붙이기",
  linkRemove: "이 링크 빼기",
  /** 〈 〉 */
  linkBad: "https:// 로 시작하는 주소를 써 주세요",
  linkFull: `링크는 한 항목에 ${TODO_LINKS}개까지 붙일 수 있어요`,
  cancel: "취소",
  save: "저장",
  saved: "저장했어요",
  titleEmpty: "제목을 써 주세요",
  editWord: { on: "편집", off: "편집 끝내기" },
  selHint: (n: number) => `${n}개 선택 · 항목 왼쪽 칸을 눌러 골라요`,
  selDelete: "선택 삭제",
  selDone: "완료",
  askOne: "항목 1개를 삭제해요.",
  askMany: (n: number) => `고른 항목 ${n}개를 삭제해요.`,
  emptyQ: (q: string) => `"${q}"에 맞는 항목이 없어요`,
  emptyTag: "이 태그에는 남은 항목이 없어요",
  emptyAll: "다 끝냈어요. 위 칸에 새로 적어요.",
  /** 〈 〉 쓸 수 없는 사람에게(손님 · 멤버까지 아닌 게시판) — 넣는 칸 대신 */
  readOnly: "이 게시판은 볼 수만 있어요",
  per: (n: number) => `한 페이지에 ${n}개 · 제어판에서 바꿀 수 있어요`,
  progress: (pct: number) => `${pct}%`,
} as const;

/** 완료 탭의 날짜 묶음 이름(시안 7-1 "11월 18일 · 오늘" · "11월 17일 · 어제") — 그 밖은 날짜만 */
export function doneGroupLabel(dayKey: string, todayKey: string): string {
  const [, m, d] = dayKey.split("-").map(Number);
  const base = `${m}월 ${d}일`;
  const diff = Math.round((Date.parse(`${todayKey}T00:00:00Z`) - Date.parse(`${dayKey}T00:00:00Z`)) / 86_400_000);
  if (diff === 0) return `${base} · 오늘`;
  if (diff === 1) return `${base} · 어제`;
  return base;
}
