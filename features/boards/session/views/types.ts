/**
 * 세션 보기 다섯이 같이 받는 것(F13 · 시안 9-1 · 9-2).
 * 보기 하나 = 파일 하나(Grid · Playlist · Logbook · Box · Strip) + 아래 VIEWS의 한 줄(떼어 낼 수 있게 — D1 2-7).
 */

import { LIST_THEMES } from "@/lib/config/keys";
import type { Role } from "@/lib/config/keys";
import type { LockRow, PostItem } from "@/lib/data/types";
import type { SessionData } from "@/lib/data/trpg";

export type SessionView = (typeof LIST_THEMES.session)[number];

/** 게시판 값(list_theme)을 보기 이름으로 — 모르는 값이면 처음 값(아카이브 그리드) */
export function sessionView(raw: string | null | undefined): SessionView {
  return (LIST_THEMES.session as readonly string[]).includes(raw ?? "") ? (raw as SessionView) : "grid";
}

/** 읽을 수 있는 세션 한 장(문이 준 줄 + 읽은 세션 묶음 + 셈) */
export type SessionCard = {
  id: string;
  title: string;
  tags: string[];
  s: SessionData;
  /** 플레이 시간(분) */
  min: number;
  /** 처음 플레이한 날 "YYYY-MM-DD"(없으면 올린 날) */
  first: string;
  /** 지금 목록에서의 차례 "01" */
  no: string;
  item: PostItem;
};

export type SessionLine = { lock: LockRow } | { card: SessionCard };

export type ViewProps = {
  lines: SessionLine[];
  /** 읽을 수 있는 세션 가운데 가장 긴 플레이 시간(플레이리스트 막대의 바탕) */
  maxMin: number;
  /** 세션 정보창 열기 · 닫기 */
  open: (id: string) => void;
  close: () => void;
  /** 열려 있는 정보창의 세션 */
  openId: string | null;
  /** 스포일러로 가린 채 보이나(이 화면에서 켜고 끈 것까지) */
  hidden: (c: SessionCard) => boolean;
  narrow: boolean;
  role: Role;
  boardId: string;
  /** 잠금 줄을 풀었을 때 */
  onUnlocked: (id: string) => void;
  /** 정보창의 링크(티알방 · 타래 · 로그)를 보기 안에서도 그릴 때 */
  links: (c: SessionCard, compact?: boolean) => React.ReactNode;
  /** 모션 끄기 · 동작 줄이기 */
  still: boolean;
};
