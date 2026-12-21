"use client";
/**
 * 플레이 화면에 있는 동안 세계 브금을 깔아요(W4-② · D6b 14장) — 홈 브금 플레이어 하나를 같이 써요(한 번에 한 곡).
 * 들리는 차례는 lib/world/bgm.ts의 bgmPick 하나로. 방을 옮기면 그 방의 값으로 · 화면을 떠나면 홈 브금이 멈춘 자리에서 이어져요.
 */
import { useEffect, useRef } from "react";
import { useBgmOrNull } from "@/components/shell/bgm/BgmProvider";
import { bgmPick, type BgmPick } from "@/lib/world/bgm";
import { BGM_FADE } from "@/lib/world/limits";
import type { PlayView } from "@/lib/world/types";

export function useWorldBgm(v: PlayView, room: string | null): BgmPick {
  const api = useBgmOrNull();
  const pick = bgmPick(v.world.design, v.bgm, room);
  const ask = useRef(api?.requestWorld ?? null);
  useEffect(() => {
    ask.current = api?.requestWorld ?? null;
  });
  const leave = useRef<(() => void) | null>(null);
  // 화면을 떠날 때 한 번 — 홈 브금으로
  useEffect(
    () => () => {
      leave.current?.();
      leave.current = null;
    },
    [],
  );
  const { url, title, vol, fade } = pick;
  useEffect(() => {
    const f = ask.current;
    if (f) leave.current = f({ url, title, vol, fade, fadeMs: BGM_FADE });
  }, [url, title, vol, fade]);
  return pick;
}
