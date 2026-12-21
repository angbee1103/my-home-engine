/**
 * 세션 보기 다섯 — "있는 것 목록"(D1 2-7 · 23 문서 2장 9번). 보기 하나 = 파일 하나 + 여기 한 줄.
 * 게시판 값(list_theme)이 이 목록에 없으면 처음 값(아카이브 그리드)으로 그려요.
 * 큰 보기(카드 상자 · 띠 진열)는 고른 게시판에서만 코드를 받아요.
 */

import dynamic from "next/dynamic";
import type { ComponentType } from "react";
import { Grid } from "./Grid";
import type { SessionView, ViewProps } from "./types";

export const VIEWS: Record<SessionView, ComponentType<ViewProps>> = {
  grid: Grid,
  play: dynamic(() => import("./Playlist").then((m) => m.Playlist)),
  log: dynamic(() => import("./Logbook").then((m) => m.Logbook)),
  box: dynamic(() => import("./Box").then((m) => m.Box)),
  strip: dynamic(() => import("./Strip").then((m) => m.Strip)),
};
