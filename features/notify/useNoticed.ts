"use client";
/**
 * 종 모양에서 안 누르고 **그 자리에서 본 것**도 읽음으로(고침 2026-12-17) — 안 그러면 다음 알림이 이미 본 것까지 세요.
 * - 메모 타래: 본 곳을 적는 문(memo_seen)이 서버에서 같이 해요. 화면은 답에 적힌 수만큼 종 숫자를 빼요(useBellLess).
 * - 댓글: 펼쳐 본 글이 내 글이거나 내 댓글이 있는 글이면 그 글의 댓글 알림을 읽음으로. 안 읽은 알림이 있을 때만 문을 불러요.
 */
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect } from "react";
import { notify_count, notify_read } from "@/lib/data";
import type { NotifyCount } from "@/lib/data/types";
import { useDoor, useViewer } from "@/lib/data/useDoor";

/** 종 숫자에서 n을 빼요 — 서버에 다시 묻지 않고 받아 둔 숫자를 고쳐요(요청을 아껴요). 알림 목록은 낡음으로만(열 때 새로) */
export function useBellLess(): (n: number) => void {
  const qc = useQueryClient();
  return useCallback(
    (n) => {
      if (n <= 0) return;
      const door = (name: string) => ({ predicate: (q: { queryKey: readonly unknown[] }) => q.queryKey[0] === "door" && q.queryKey[2] === name });
      qc.setQueriesData<{ ok: boolean; data?: NotifyCount }>(door("notify_count"), (d) => (d?.ok && d.data ? { ...d, data: { ...d.data, unread: Math.max(0, d.data.unread - n) } } : d));
      void qc.invalidateQueries(door("notify_list")).catch(() => undefined);
    },
    [qc],
  );
}

/** 댓글을 펼쳐 보고 있어요(shown) — authors = 보이는 댓글을 쓴 사람들(수가 새로 늘면 다시) */
export function useCommentsNoticed(post: { id: string; author_id: string | null }, authors: readonly (string | null)[], shown: boolean): void {
  const less = useBellLess();
  const me = useViewer().data;
  const id = me?.ok ? me.data.id : null;
  // 종 모양이 이미 받아 둔 숫자만 봐요(enabled = false — 여기서 새로 묻지 않아요)
  const bell = useDoor<NotifyCount>("notify_count", [], notify_count, false).data;
  const unread = bell?.ok ? bell.data.unread > 0 : false;
  const mine = id !== null && (post.author_id === id || authors.includes(id));
  const n = authors.length;
  useEffect(() => {
    if (!shown || !mine || !unread || !n) return;
    // 답이 오기 전에 다른 화면으로 가도 빼요(종 모양은 어디에나 있어요)
    notify_read({ post: post.id })
      .then((r) => {
        if (r.ok) less(r.data.count);
      })
      .catch(() => undefined);
  }, [shown, mine, unread, n, post.id, less]);
}
