"use client";
import { useDoor } from "@/lib/data/useDoor";
import { w_entries } from "@/lib/world/data";
import type { PlayRoom, PlayView } from "@/lib/world/types";

/** 내 캐릭터가 받은 퀘스트 초대의 수(시스템 탭의 딱지 — W6-②). 진입 버튼 줄과 같은 물음이라(같은 열쇠) 서버는 한 번만 불러요 — 내 캐릭터 것만 실려 와요 */
export function useInvites(v: PlayView, room: PlayRoom | undefined | null): number {
  const here = v.chars.some((c) => c.mine && c.body !== "dead" && !!room?.chars.includes(c.id));
  const at = room?.id ?? "";
  const q = useDoor("w_entries", [at], () => w_entries(at), v.panes.quest && here && !!room && !room.done_at, true);
  return q.data?.ok ? Object.values(q.data.data.invs).reduce((a, n) => a + n, 0) : 0;
}
