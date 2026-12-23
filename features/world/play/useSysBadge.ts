"use client";
import { useEffect } from "react";
import { useDoor } from "@/lib/data/useDoor";
import { w_entries } from "@/lib/world/data";
import type { PlayRoom, PlayView } from "@/lib/world/types";

/** 시스템마다 확인할 것의 수(내 캐릭터 것만) — 받은 퀘스트 초대(W6-②) · 다 된 제작 · 거둘 칸(W7-①) · 안 읽은 편지(W7-③) */
export type SysBadge = { quest: number; craft: number; farm: number; letter: number; all: number };

/**
 * 시스템 탭의 딱지. 진입 버튼 줄과 같은 물음이라(같은 열쇠) 서버는 한 번만 불러요 — 내 캐릭터 것만 실려 와요.
 * 만들던 것 · 키우던 것이 끝나는 때가 오면 그때 한 번 새로 받아요(새로 고침 없이 딱지가 뜨게)
 */
export function useSysBadge(v: PlayView, room: PlayRoom | undefined | null): SysBadge {
  const here = v.chars.some((c) => c.mine && c.body !== "dead" && !!room?.chars.includes(c.id));
  const at = room?.id ?? "";
  const any = v.panes.quest || v.panes.craft || v.panes.farm || v.panes.letter;
  const q = useDoor("w_entries", [at], () => w_entries(at), any && here && !!room && !room.done_at, true);
  const d = q.data?.ok ? q.data.data : null;
  const { refetch } = q;
  const next = d?.dueNext ?? null;
  useEffect(() => {
    if (!next) return;
    const wait = Math.max(5_000, Date.parse(next) - Date.now() + 800);
    if (wait > 86_400_000) return;
    const t = setTimeout(() => void refetch(), wait);
    return () => clearTimeout(t);
  }, [next, d, refetch]);
  const sum = (list: number[]) => list.reduce((a, n) => a + n, 0);
  const due = Object.values(d?.due ?? {});
  const out = { quest: sum(Object.values(d?.invs ?? {})), craft: sum(due.map((x) => x.craft)), farm: sum(due.map((x) => x.farm)), letter: sum(due.map((x) => x.letter)) };
  return { ...out, all: out.quest + out.craft + out.farm + out.letter };
}
