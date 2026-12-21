"use client";
/**
 * "여기까지 읽었어요" · "이 방을 보고 있어요"를 서버에 알리기(W2-③) — 글마다 보내지 않아요:
 * 방을 열 때 · 새 글을 본 뒤 조금 모아서(UNREAD.waitSec) · 보고 있는 동안 가끔(PRESENCE.beatSec) · 탭이 뒤로 가거나 방을 옮길 때.
 * 보고 있는 방의 알림은 서버가 안 만들어요. 로그인하지 않은 사람은 아무것도 안 보내요(on = false).
 */
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { w_seen } from "@/lib/world/data";
import { PRESENCE, UNREAD } from "@/lib/world/limits";

const BELL = new Set(["notify_count", "notify_list"]);

export function useSeen(on: boolean, room: string, last: string | null): void {
  const qc = useQueryClient();
  const now = useRef({ room: "", last: null as string | null, sent: null as string | null });
  const tell = useRef((r: string, at: string | null, here: boolean): void => void [r, at, here]);
  useEffect(() => {
    tell.current = (r, at, here) => {
      if (now.current.room === r) now.current.sent = at;
      void w_seen(r, at, here)
        .then((x) => {
          // 이 방의 알림이 읽음이 됐으면 종 숫자도 다시 세요
          if (x.ok && x.data.n > 0) void qc.invalidateQueries({ predicate: (q) => q.queryKey[0] === "door" && BELL.has(String(q.queryKey[2])) });
        })
        .catch(() => undefined);
    };
  }, [qc]);

  // 새 글을 본 뒤 조금 모아서
  useEffect(() => {
    if (now.current.room !== room) now.current = { room, last, sent: null };
    now.current.last = last;
    if (!on || !room || !last || now.current.sent === null || last <= now.current.sent) return;
    const t = setTimeout(() => {
      if (document.visibilityState === "visible") tell.current(room, now.current.last, true);
    }, UNREAD.waitSec * 1000);
    return () => clearTimeout(t);
  }, [on, room, last]);

  const ready = last !== null;
  // 방을 열 때 · 떠날 때 · 탭이 뒤로 갈 때 · 돌아올 때
  useEffect(() => {
    if (!on || !room || !ready) return;
    const visible = () => document.visibilityState === "visible";
    if (visible()) tell.current(room, now.current.last, true);
    const flip = () => tell.current(room, now.current.last, visible());
    const beat = setInterval(() => visible() && tell.current(room, now.current.last, true), PRESENCE.beatSec * 1000);
    document.addEventListener("visibilitychange", flip);
    const at = now.current;
    return () => {
      clearInterval(beat);
      document.removeEventListener("visibilitychange", flip);
      tell.current(room, at.room === room ? at.last : null, false);
    };
  }, [on, room, ready]);
}
