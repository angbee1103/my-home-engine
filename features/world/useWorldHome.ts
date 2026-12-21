"use client";
/** 홈의 세계형 설정(쓰나 · 누가 만드나 · 새 세계의 글꼴) — 세계형이 없는 빌드에서는 문을 안 부르고 null */
import { useDoor } from "@/lib/data/useDoor";
import { list_boards } from "@/lib/data";
import type { BoardItem } from "@/lib/data/types";
import { WORLD_UI } from "@/lib/world/built";
import { w_home_get } from "@/lib/world/data";
import type { WorldHome } from "@/lib/world/types";

export function useWorldHome(): WorldHome | null {
  const q = useDoor("w_home_get", [], w_home_get, WORLD_UI);
  return WORLD_UI && q.data?.ok ? q.data.data : null;
}

/**
 * 세계형을 쓰는 중인가(요청을 더 보내지 않고) — 앱 틀이 이미 받아 둔 게시판 목록에 세계형 게시판이 있나로 봐요.
 * 끈 홈에서는 목록에 안 와요(A14). 제어판 멤버 화면은 들어올 때 부르는 문의 예산이 꽉 차 있어서 w_home_get을 더 부르지 않아요(24 문서).
 * 화면용 어림이에요 — 정말 되는지는 서버의 문이 봐요.
 */
export function useHasWorldBoard(): boolean {
  const q = useDoor<BoardItem[]>("list_boards", [], list_boards);
  return WORLD_UI && !!q.data?.ok && q.data.data.some((b) => b.kind === "world");
}
