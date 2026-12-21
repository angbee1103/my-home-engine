/**
 * 페어 목록 모양 — "있는 것 목록"(D1 2-7 · 9장 · 23 문서 2장 9번).
 * 목록 모양 하나 = 폴더 하나(features/list-themes/pair/<모양>/) + 여기 한 줄. 열쇠 이름은 D5 15장 C(receipt · cd · ticket · obi · minimal).
 * 목록에 없는 모양이 게시판에 적혀 있으면 처음 값(영수증)으로 그려요(pairListTheme).
 */

import type { ComponentType } from "react";
import type { PairListTheme } from "@/lib/data/pair";
import { Cd } from "./cd/Cd";
import { Minimal } from "./minimal/Minimal";
import { Obi } from "./obi/Obi";
import { Receipt } from "./receipt/Receipt";
import { Ticket } from "./ticket/Ticket";
import type { PairCardProps } from "./types";

/** grid = 목록에서 칸을 놓는 방식(시안 5-1: 영수증 240px · CD 230px · 티켓 250px · 미니멀 300px씩 채움 / 띠지는 옆으로 한 줄) */
export const PAIR_CARDS: Record<PairListTheme, { Card: ComponentType<PairCardProps>; grid: "receipt" | "cd" | "ticket" | "minimal" | "row" }> = {
  receipt: { Card: Receipt, grid: "receipt" },
  cd: { Card: Cd, grid: "cd" },
  ticket: { Card: Ticket, grid: "ticket" },
  obi: { Card: Obi, grid: "row" },
  minimal: { Card: Minimal, grid: "minimal" },
};
