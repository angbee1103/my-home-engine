"use client";

/**
 * 브금 플레이어 위젯이 그릴 값을 모아요(F18 ①) — 플레이어는 홈에 하나(F5 BgmProvider)이고 위젯은 그 손잡이예요.
 *
 * - 진행 막대 · 곡 목록은 플레이어에게 물어본 값(peek)이에요. **재생 중에만** 0.5초마다 묻고, 멈춰 있으면 상태가 바뀔 때 한 번만.
 * - 플리 곡 목록 · 곡 그림(유튜브 미리보기)은 **플레이어를 만든 뒤에만**(처음 누르기 전에는 유튜브에 아무것도 안 물어요 — F5 약속).
 * - 곡 그림: 테마에 따로 넣은 그림(covers) > 유튜브 미리보기 사진 > 회색 바탕 + 빨간 재생 표시(시안 "ytf").
 */

import { useEffect, useMemo, useState } from "react";
import { useBgm, type BgmPeek } from "@/components/shell/bgm/BgmProvider";
import { useTheme } from "@/components/shell/ThemeProvider";
import type { ImageRef } from "@/lib/media/refs";

const POLL_MS = 500;
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

/** 유튜브 미리보기 사진 주소(영상 번호를 검사한 뒤에만 만들어요) */
export function ytThumb(vid: string | null | undefined): string | null {
  return vid && VIDEO_ID.test(vid) ? `https://i.ytimg.com/vi/${vid}/mqdefault.jpg` : null;
}

export function mmss(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export type BgmTrackView = { i: number; vid: string; title: string | null; author: string | null; cover: ImageRef | null; thumb: string | null; skipped: boolean };

export function useBgmPeek(): BgmPeek | null {
  const bgm = useBgm();
  const [peek, setPeek] = useState<BgmPeek | null>(null);
  useEffect(() => {
    const read = () => setPeek(bgm.peek());
    const first = window.setTimeout(read, 0);
    if (bgm.status !== "playing") return () => window.clearTimeout(first);
    const t = window.setInterval(read, POLL_MS);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(t);
    };
  }, [bgm, bgm.status]);
  return peek;
}

/**
 * 곡 목록에서 바로 앞 칸과 같은 곡은 한 번만 보여요(유튜브가 첫 곡을 한 번 더 넣어 "첫 곡을 두 번" 보이던 것 · 2026-12-07).
 * 고르기는 원래 칸 번호(i)로 해요.
 */
export function dedupeList(list: readonly string[]): { vid: string; i: number }[] {
  return list.flatMap((vid, i) => (i > 0 && list[i - 1] === vid ? [] : [{ vid, i }]));
}

export function useBgmView() {
  const bgm = useBgm();
  const th = useTheme();
  const peek = useBgmPeek();
  const theme = th.current;
  const covers = useMemo(() => (bgm.source === "home" ? (theme?.bgm.covers ?? {}) : {}), [bgm.source, theme?.bgm.covers]);
  const skip = useMemo(() => new Set(bgm.source === "home" ? (theme?.bgm.skip ?? []) : []), [bgm.source, theme?.bgm.skip]);

  const tracks: BgmTrackView[] = useMemo(
    () =>
      dedupeList(peek?.list ?? []).map(({ vid, i }) => ({
        i,
        vid,
        title: peek?.known[vid]?.title ?? (vid === peek?.videoId ? bgm.title : null),
        author: peek?.known[vid]?.author ?? null,
        cover: covers[vid] ?? null,
        thumb: ytThumb(vid),
        skipped: skip.has(vid),
      })),
    [peek, covers, skip, bgm.title],
  );
  const cur = peek?.videoId ?? null;
  const curTrack = tracks.find((t) => t.vid === cur) ?? null;
  const time = peek?.time ?? 0;
  const dur = peek?.duration ?? 0;
  return {
    bgm,
    theme,
    peek,
    tracks,
    cur: {
      vid: cur,
      title: bgm.title ?? curTrack?.title ?? null,
      author: peek?.author ?? curTrack?.author ?? null,
      cover: cur ? (covers[cur] ?? null) : null,
      thumb: ytThumb(cur),
    },
    time,
    dur,
    pct: dur > 0 ? Math.min(100, (time / dur) * 100) : 0,
  };
}
