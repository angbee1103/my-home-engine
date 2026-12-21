/**
 * 빈 화면의 글(D4 3-2) — 게시판 종류마다 "하나도 없음" · "맞는 것 없음" 글과 첫 글 버튼 이름.
 *
 * - 첫 글 버튼은 쓸 수 있는 사람에게만 보여요(화면이 can()으로 정해요).
 * - 투두 / 위시는 맨 위 새 항목 칸이 늘 있어서 첫 글 버튼이 없어요.
 * - 글은 시안의 글 그대로예요. "맞는 ○○ 없어요"는 조사 함수로 붙여요.
 */

import type { BoardKind } from "@/lib/config/keys";
import { withJosa } from "./josa";

type EmptyText = {
  /** 세는 것의 이름(글 · 사진 · 메모 …) */
  noun: string;
  /** 하나도 없을 때 */
  none: string;
  /** 첫 글 버튼 이름(없으면 null) */
  first: string | null;
};

/** V1 게시판 일곱 가지. 세계형은 V2 때 한 줄 더해요 */
export const EMPTY_TEXT: Record<Exclude<BoardKind, "world">, EmptyText> = {
  posting: { noun: "글", none: "아직 글이 없어요.", first: "새 글 쓰기" },
  album: { noun: "사진", none: "아직 사진이 없어요.", first: "사진 올리기" },
  memo: { noun: "메모", none: "아직 메모가 없어요.", first: "새 메모" },
  pair: { noun: "페어", none: "아직 페어가 없어요.", first: "새 페어" },
  card: { noun: "카드", none: "아직 카드가 없어요.", first: "새 카드" },
  todo: { noun: "항목", none: "다 끝냈어요. 위 칸에 새로 적어요.", first: null },
  session: { noun: "세션", none: "아직 세션이 없어요.", first: "+ 세션" },
};

/** 투두 / 위시의 완료 탭이 비었을 때 */
export const TODO_DONE_EMPTY = { todo: "아직 완료한 일이 없어요", wish: "아직 이룬 게 없어요" } as const;

/** 제어판의 빈 화면(시안 글 그대로) */
export const ADMIN_EMPTY = {
  trash: "휴지통이 비었어요",
  pending: "기다리는 사람이 없어요",
  members: "찾는 사람이 없어요",
  codes: "코드가 없어요",
  menu: "메뉴가 비었어요 · 왼쪽에서 새 게시판을 만들어요",
} as const;

/**
 * 검색 · 태그로 걸렀는데 맞는 것이 없을 때(시안 글 그대로).
 * - 찾는 말이 있으면 같이 보여 줘요: "봄"에 맞는 글이 없어요.
 * - 태그로만 거른 포스팅 · 투두는 시안의 따로 된 글을 써요.
 */
export function noMatchText(kind: Exclude<BoardKind, "world">, filter: { q?: string; tag?: string } = {}): string {
  const noun = EMPTY_TEXT[kind].noun;
  const query = filter.q?.trim();
  if (query) return `"${query}"에 맞는 ${withJosa(noun, "이/가")} 없어요`;
  if (filter.tag && kind === "posting") return "이 태그에 맞는 글이 없어요";
  if (filter.tag && kind === "todo") return "이 태그에는 남은 항목이 없어요";
  return `맞는 ${withJosa(noun, "이/가")} 없어요`;
}
