/**
 * 페어틀 화면이 받는 것(F12) — 틀 하나 = 파일 하나(`registry.ts`의 `FRAME_SCREENS`에 한 줄 — CLAUDE.md 1장 "떼어 낼 수 있게").
 * 틀은 그리기만 하고, 고치기 · 그림 넣기 · 원본 보기 · 받기 · 저장은 이 손잡이로 해요(PairView가 채움).
 */

import type { ReactNode } from "react";
import type { BoardItem, PostDetail } from "@/lib/data";
import type { PairData } from "@/lib/data/pair";
import type { ImageRef } from "@/lib/media/refs";
import type { PickRequest } from "../edit/PairTab";
import type { PairEditState } from "../edit/usePairEdit";

/** 원본 보기에 넘기는 그림 한 장 */
export type ViewImg = { img: ImageRef; label: string };

export type FrameCtx = {
  board: BoardItem;
  post: PostDetail;
  title: string;
  tags: string[];
  pair: PairData;
  homeName: string;
  /** 쓴 사람이 편집 중인가(D4 4-4) */
  editing: boolean;
  narrow: boolean;
  /** 고치기(쓴 사람이 아니면 아무것도 안 함) */
  setPair: (fn: (p: PairData) => PairData) => void;
  commit: (patch: Partial<Omit<PairEditState, "vis">>) => void;
  /** 그림 넣기 창 */
  pick: (r: PickRequest) => void;
  /** 원본 보기(그 목록에서 start번째부터) */
  view: (images: ViewImg[], start: number) => void;
  /** 위 줄의 편집 묶음(편집 · ‹ 이전 · 다음 › / 편집 중이면 편집 줄) — 틀마다 자리만 정해요 */
  ctl: ReactNode;
  tools: FrameTools;
  /** 이미지로 저장할 틀 전체(틀의 맨 바깥 칸에 ref로 붙여요) */
  setRoot: (el: HTMLDivElement | null) => void;
  /** 이 틀의 글꼴(CSS 값 — 글꼴 창에서 고른 것 · 없으면 틀의 기본) */
  font: { name: string; body: string };
};

export type FrameTools = {
  dl: () => void;
  shot: () => void;
  busy: boolean;
  /** 이 화면의 움직임 끄기(시안 [모션 끄기 / 켜기]) */
  motionOff: boolean;
  toggleMotion: () => void;
  /** 그 밖의 메뉴(테마 바꾸기 창 · 편집 설정 창)를 열고 닫는 데 쓰는 손잡이 */
  extra?: ReactNode;
};
