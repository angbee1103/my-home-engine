/**
 * 페어 목록 카드 모양(시안 5-1 · 5-2 · 5-15 [목록 카드] 탭) — 목록과 바로 편집이 같은 카드를 그려요.
 *
 * 카드는 글자 칸 · 그림 칸을 "kit"에 맡겨요. 목록에서는 kit이 글자 · 그림을 그대로 그리고,
 * 바로 편집에서는 같은 자리에 고치는 칸 · 그림 넣기 단추를 그려요(시안 5-15 "카드 모양 그대로 눌러서 채움").
 */

import type { ReactNode } from "react";
import type { CardModel } from "@/lib/data/pair";

/** 글자 칸 이름 — 카드 글자(CARD_TEXT_KEYS) · 페어 이름 · 캐릭터 A / B 이름 · 날짜 · VOL · 작은 글 · 영수증 줄 · 티켓 칸 */
export type CardTextSlot = "title" | "a" | "b" | "comm" | "shop" | "total_k" | "total_v" | "thanks" | "tk_no" | "tk_who" | "tk_sub" | "obi_no" | "date" | "vol" | "small" | `line.${number}.${"k" | "v"}` | `tk.${number}.${"k" | "v"}`;
export type CardImageSlot = "cover" | "cd" | "name";

export type TextOpt = { label: string; placeholder?: string; multiline?: boolean; size?: number };

export type PairCardKit = {
  /** 바로 편집 중(고치는 칸)인가 */
  editing: boolean;
  text: (slot: CardTextSlot, value: string, o: TextOpt) => ReactNode;
  image: (slot: CardImageSlot) => ReactNode;
  /** 영수증 [+ 줄 추가] — 바로 편집에서만 */
  addLine?: () => void;
};

export type PairCardProps = {
  m: CardModel;
  /** 페어 이름 글꼴(CSS 값) */
  nameFont: string;
  kit: PairCardKit;
  narrow: boolean;
  /** 띠지 이름 칸이 사진인가 */
  namePhoto: boolean;
};
