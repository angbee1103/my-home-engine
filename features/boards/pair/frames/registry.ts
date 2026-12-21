/**
 * 있는 페어틀 목록(F12 — 틀 하나 = 폴더 하나 + 여기에 한 줄 · CLAUDE.md 1장 "떼어 낼 수 있게").
 * 목록에 없는 틀은 페어 화면이 자리 화면(이름 + [자료로 보기 (기본형)])으로 보여요.
 *
 * font = 그 틀의 "테마 기본" 글꼴(글꼴 창에서 아무것도 안 골랐을 때). 시안의 구글 폰트(Hahmlet · Black Han Sans · IBM Plex Sans KR)는
 * 보는 사람마다 구글에 닿아서, 이 홈이 직접 내려주는 기본 글꼴 가운데 비슷한 것으로 둬요(확정 2026-12-03 — 시안 글꼴은 글꼴 창에서 고름).
 * F12 ②: 게임 스토어풍 = 고딕(로고의 Black Han Sans 대신 고딕 굵게) · RPG 정보창 = 기기의 고정폭 글꼴 + 고딕(시안 Nanum Gothic Coding 대신 —
 * 확정 2026-12-03 · 영문 · 숫자는 고정폭, 한글은 본고딕) · 메신저 대화형 = 고딕(시안도 Noto Sans KR).
 */

import type { ComponentType } from "react";
import type { PairFrame } from "@/lib/data/pair";
import { Chat } from "./chat/Chat";
import { Full } from "./full/Full";
import { Poster } from "./poster/Poster";
import { Rpg } from "./rpg/Rpg";
import { Store } from "./store/Store";
import { Stream } from "./stream/Stream";
import type { FrameCtx } from "./types";

export type FrameScreen = {
  Screen: ComponentType<{ ctx: FrameCtx }>;
  font: { name: string; body: string };
};

export const FRAME_SCREENS: Partial<Record<PairFrame, FrameScreen>> = {
  full: {
    Screen: Full,
    font: { name: "var(--font-serif)", body: "var(--font-sans)" },
  },
  poster: {
    Screen: Poster,
    font: { name: "var(--font-sans)", body: "var(--font-sans)" },
  },
  stream: {
    Screen: Stream,
    font: { name: "var(--font-sans)", body: "var(--font-sans)" },
  },
  store: {
    Screen: Store,
    font: { name: "var(--font-sans)", body: "var(--font-sans)" },
  },
  rpg: {
    Screen: Rpg,
    font: { name: "var(--font-sans)", body: 'ui-monospace, "SFMono-Regular", Menlo, Consolas, var(--font-sans)' },
  },
  chat: {
    Screen: Chat,
    font: { name: "var(--font-sans)", body: "var(--font-sans)" },
  },
};
