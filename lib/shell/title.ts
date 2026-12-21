"use client";

/**
 * 페이지 제목(브라우저 탭) — "그 화면 · 홈 이름"(X1-05 · D8 19-2).
 *
 * - 글 제목 · 게시판 이름은 **그 사람이 그것을 볼 수 있을 때만** 넣어요. 못 들어가는 화면 · 잠금 줄 · 아직 모를 때는 홈 이름만.
 *   그래서 화면은 문이 "됨"으로 돌려준 이름만 넘겨요(못 받은 이름은 넘길 수도 없어요).
 * - 홈 이름은 자료(홈 설정)에서 와요 — 엔진 이름을 박지 않아요(CLAUDE.md 1장).
 */

import { useEffect } from "react";
import { get_home } from "@/lib/data";
import type { HomeInfo } from "@/lib/data/types";
import { useDoor } from "@/lib/data/useDoor";

export function pageTitle(homeName: string | null | undefined, part?: string | null): string {
  const home = homeName?.trim() || "홈";
  const p = part?.trim();
  return p ? `${p} · ${home}` : home;
}

export function useDocTitle(part?: string | null): void {
  const { data } = useDoor<HomeInfo>("get_home", [], get_home);
  const name = data?.ok ? data.data.name : null;
  useEffect(() => {
    document.title = pageTitle(name, part);
  }, [name, part]);
}
