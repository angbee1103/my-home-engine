/**
 * 목록 정렬 — 게시판 종류마다 고를 수 있는 정렬(D4 3-10 · 시안 5-1 · 6-1 · 9-1).
 *
 * - 정렬 열쇠는 주소(?sort=)에만 쓰고 DB · 파일에는 적지 않아요.
 * - 문(list_posts)도 이 표로 값을 검사해요. 이 게시판에 없는 정렬이 오면 처음 값으로 읽어요.
 * - 포스팅 · 앨범 · 메모 · 투두는 정렬이 없어요(늘 최신순 — 메모의 "맨 앞 고정"은 F9).
 * - 화면 이름은 lib/text/list.ts의 sortLabel.
 */

import type { BoardKind } from "@/lib/config/keys";

export const SORT_KEYS = ["new", "old", "name", "manual", "play"] as const;
export type SortKey = (typeof SORT_KEYS)[number];

export type ListKind = Exclude<BoardKind, "world">;

/** 첫 값이 처음 값이에요 */
export const BOARD_SORTS: Record<ListKind, readonly SortKey[]> = {
  posting: [],
  album: [],
  memo: [],
  pair: ["new", "old", "name"],
  card: ["new", "old", "name", "manual"],
  todo: [],
  session: ["new", "old", "play", "name"],
};

export function sortsFor(kind: BoardKind | null | undefined): readonly SortKey[] {
  if (!kind || kind === "world") return [];
  return BOARD_SORTS[kind];
}

/** 이 게시판에서 쓸 수 있는 정렬인지 보고, 아니면 처음 값(정렬이 없는 게시판은 "new") */
export function checkSort(kind: BoardKind | null | undefined, raw: unknown): SortKey {
  const list = sortsFor(kind);
  if (typeof raw === "string" && (list as readonly string[]).includes(raw)) return raw as SortKey;
  return list[0] ?? "new";
}
