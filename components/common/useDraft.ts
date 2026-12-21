"use client";

/**
 * 글쓰기 화면이 쓰던 글 · 고치던 내용을 다루는 손잡이(D4 3-4) — 포스팅(F7) · 메모(F9) · 프로필(F10)가 같이 써요.
 *
 * - 화면을 열 때 문(draft_get)에 쓰던 것이 있나 물어요. 있으면 `pending`이 차고, 화면은 DraftBanner를 그려요.
 * - [이어 쓰기] = resume() → 쓰던 내용을 돌려줘요(화면이 칸에 채움) · [새로 쓰기] = discard()
 * - 저장(save)은 [임시저장] 버튼 · 쓰는 동안 저절로(얼마 만에 저절로 저장할지는 F7에서 정해 D1에 적어요).
 *   한 번 저장하면 줄은 사라져요(다음 저장이 덮어씀).
 * - [올리기] · [고친 내용 저장]은 문이 쓰던 것을 지워요(post_create · post_update).
 */

import { useState } from "react";
import { draft_discard, draft_get, draft_save, type DraftData, type DraftInput, type DraftItem } from "@/lib/data";
import { useDoor } from "@/lib/data/useDoor";

export type DraftApi = {
  /** 줄에 보일 쓰던 것(없거나 이미 고른 뒤면 null) */
  pending: DraftItem | null;
  /** 마지막으로 저장한 때(이 화면에서) */
  savedAt: string | null;
  resume: () => DraftData | null;
  discard: () => Promise<void>;
  save: (data: DraftInput) => Promise<boolean>;
};

export function useDraft(boardId: string | null, postId: string | null, enabled = true): DraftApi {
  // 쓰던 글은 서버에 있어서 다른 기기에서 저장했을 수 있어요 — 글쓰기 화면을 열 때마다 새로 물어요(백엔드 B6 · 25 문서 3장)
  const q = useDoor("draft_get", [boardId, postId], () => draft_get(boardId ?? "", postId), enabled && !!boardId, true);
  const found = q.data?.ok ? q.data.data : null;
  const [settled, setSettled] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);

  return {
    pending: settled ? null : found,
    savedAt,
    resume: () => {
      setSettled(true);
      return found?.data ?? null;
    },
    discard: async () => {
      setSettled(true);
      if (boardId) await draft_discard(boardId, postId);
      void q.refetch();
    },
    save: async (data) => {
      if (!boardId) return false;
      // 서버에 못 닿으면(오류) 저장 못 한 것과 같아요 — 부른 화면이 〈저장하지 못했어요〉를 띄우고 쓰던 내용은 그대로(D8 7-4)
      const res = await draft_save(boardId, postId, data).catch(() => null);
      if (!res?.ok) return false;
      setSettled(true);
      setSavedAt(res.data.saved_at);
      void q.refetch();
      return true;
    },
  };
}
