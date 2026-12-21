/**
 * 게시판 종류마다의 화면 — "있는 것 목록"(D1 2-7 · 9장 · 23 문서 2장 9번).
 * 게시판 종류 하나 = 폴더 하나(features/boards/<kind>/) + 여기 한 줄. 한 줄을 빼도 나머지는 돌아가요
 * (목록에 없는 종류는 BoardPlace가 "다음 묶음에서 만들어요" 자리를 그려요).
 *
 * 화면은 필요할 때 불러와요(그 게시판에 들어갈 때만 그 종류의 코드를 받음).
 */

import dynamic from "next/dynamic";
import type { ComponentType, ReactNode } from "react";
import type { BoardKind } from "@/lib/config/keys";
import type { BoardItem } from "@/lib/data/types";
import { WORLD_UI } from "@/lib/world/built";

export type BoardScreens = {
  /** 게시판 목록 `/b/<게시판>` */
  List: ComponentType<{ board: BoardItem }>;
  /** 글 하나 `/b/<게시판>/<글>` */
  Post: ComponentType<{ board: BoardItem; postId: string }>;
  /** 글쓰기 `/b/<게시판>/write` · 고치기 `/b/<게시판>/<글>/edit`(postId) */
  Write: ComponentType<{ board: BoardItem; postId: string | null }>;
  /** TRPG 세션의 백업 로그 보기 `/b/<게시판>/<세션>/log` · 가져오기 `…/log/import`(세션만 — F13 자리 · F14) */
  Log?: ComponentType<{ board: BoardItem; postId: string; step: "view" | "import" | "book" }>;
};

const posting: BoardScreens = {
  List: dynamic(() => import("./posting/PostingList").then((m) => m.PostingList)),
  Post: dynamic(() => import("./posting/PostView").then((m) => m.PostView)),
  Write: dynamic(() => import("./posting/write/PostWriter").then((m) => m.PostWriter)),
};

/** 앨범형(F8) — 크게 보기는 목록 위에 열려요(글 주소 = 사진 주소) · 고치기 주소는 그 사진의 크게 보기로 */
const album: BoardScreens = {
  List: dynamic(() => import("./album/AlbumList").then((m) => m.AlbumList)),
  Post: dynamic(() => import("./album/viewer/AlbumPhoto").then((m) => m.AlbumPhoto)),
  Write: dynamic(() => import("./album/upload/AlbumUpload").then((m) => m.AlbumUpload)),
};

/** 메모형(F9) — 타래는 글 주소에 목록 자리를 바꿔 열려요 · 새 메모는 글쓰기 주소 · 고치기 주소는 그 타래로(메모는 타래 안에서 고쳐요) */
const memo: BoardScreens = {
  List: dynamic(() => import("./memo/MemoList").then((m) => m.MemoList)),
  Post: dynamic(() => import("./memo/MemoThread").then((m) => m.MemoThread)),
  Write: dynamic(() => import("./memo/MemoWrite").then((m) => m.MemoWrite)),
};

/** 투두 / 위시형(F9) — 한 화면(넣기 · 체크 · 고치기 모두 목록에서) · 항목 주소는 그 항목을 펼친 목록 · 글쓰기 주소는 목록으로 */
const todo: BoardScreens = {
  List: dynamic(() => import("./todo/TodoBoard").then((m) => m.TodoBoard)),
  Post: dynamic(() => import("./todo/TodoBoard").then((m) => m.TodoItemPlace)),
  Write: dynamic(() => import("./todo/TodoBoard").then((m) => m.TodoWritePlace)),
};

/** 프로필형(F10) — 보기는 글 주소의 한 쪽(전신 무대 + 정보 패널) · 바로 고치기는 보기 화면에서 · 큰 수정은 쓰기 화면(고치기 주소) */
const card: BoardScreens = {
  List: dynamic(() => import("./card/CardList").then((m) => m.CardList)),
  Post: dynamic(() => import("./card/view/CardView").then((m) => m.CardView)),
  Write: dynamic(() => import("./card/write/CardWriter").then((m) => m.CardWriter)),
};

/**
 * 페어 정리형(F11) — 목록(목록 모양 다섯) · 새 페어 창 · 바로 편집(고치기 주소 · 쓴 사람만) ·
 * 페어 화면은 자리(페어틀 여섯은 F12) · 글쓰기 주소는 목록으로(새 페어는 목록의 창에서)
 */
const pair: BoardScreens = {
  List: dynamic(() => import("./pair/PairList").then((m) => m.PairList)),
  Post: dynamic(() => import("./pair/view/PairPlace").then((m) => m.PairPlace)),
  Write: dynamic(() => import("./pair/edit/PairEditor").then((m) => m.PairEditor)),
};

/**
 * TRPG 세션 카드형(F13) — 목록 · 정보창(글 주소 = 목록 위 정보창) · 등록 / 편집 창(글쓰기 · 고치기 주소 = 목록 위 그 창)이 한 화면.
 * 백업 로그 보기 · 가져오기는 F14 · 리플레이북은 F15(지금은 자리 화면).
 */
const session: BoardScreens = {
  List: dynamic(() => import("./session/SessionBoard").then((m) => m.SessionList)),
  Post: dynamic(() => import("./session/SessionBoard").then((m) => m.SessionPost)),
  Write: dynamic(() => import("./session/SessionBoard").then((m) => m.SessionWrite)),
  Log: dynamic(() => import("./session/log/SessionLog").then((m) => m.SessionLog)),
};

/** 세계형(V2 W1-①) — 목록 · 세계 소개 · 세계 설정(고치기 주소). 진짜 서버로 도는 빌드에만 있어요 */
const world: BoardScreens = {
  List: dynamic(() => import("@/features/world/WorldBoard").then((m) => m.WorldHomeList)),
  Post: dynamic(() => import("@/features/world/WorldBoard").then((m) => m.WorldAddress)),
  Write: dynamic(() => import("@/features/world/WorldBoard").then((m) => m.WorldWrite)),
};
/**
 * 게시판 문이 막았을 때의 예외 하나 — 세계형을 끈 홈의 안내 · 게시판은 못 보지만 이어진 세계(GM · 참여 · 초대)가 있는 사람의 길.
 * 그 밖에는 받은 막힘 화면(children)을 그대로 그려요. 세계형이 없는 빌드에서는 null(코어는 늘 하던 대로).
 */
export const WORLD_DOOR: ComponentType<{ boardId: string; worldId: string | null; edit: boolean; off: boolean; children: ReactNode }> | null = WORLD_UI
  ? dynamic(() => import("@/features/world/WorldDoor").then((m) => m.WorldDoor))
  : null;

export const BOARD_SCREENS: Partial<Record<BoardKind, BoardScreens>> = {
  posting,
  album,
  memo,
  todo,
  card,
  pair,
  session,
  ...(WORLD_UI ? { world } : {}),
};
