"use client";

/**
 * 프로필 보기의 바로 고치기(D4 4-5 · 2장 8 "저절로 저장") — 쓴 사람만.
 *
 * - [편집]을 누를 때마다 그때 모습(= 마지막 [완료] 모습)을 붙잡아 둬요 → [되돌리기]가 그 모습으로 돌려놓아요(D4 3-1 다).
 *   고침 2026-12-03: 기준은 처음 쓴 글이 아니라 마지막 [완료] — [완료] 뒤 다시 [편집]하면 그때가 새 기준이에요.
 *   고친 것이 없으면 [되돌리기]는 흐려요(`changed`).
 * - 되돌리거나 소개 블록 차례를 바꾸면 `rev`가 올라가요 — 글 편집기처럼 처음 값만 받는 칸은 key에 `rev`를 넣어 새로 그려요.
 * - 고칠 때마다 바로 문(card_update)에 저장해요. 글 칸은 칸에서 나갈 때 한 번(치는 동안 계속 보내지 않게).
 * - 공개 범위 · 비밀번호는 보내지 않아요(바꾸려면 쓰기 화면 — D4 4-5).
 * - 서버에 못 닿으면 〈저장하지 못했어요〉 · 화면의 고친 내용은 그대로(useSaveGuard).
 */

import { useRef, useState } from "react";
import { useSaveGuard } from "@/components/common/toast/useSaveGuard";
import { card_update, type LinkedPost, type PostDetail } from "@/lib/data";
import { readCard, type CardData, type CardVersion } from "@/lib/data/card";
import { useRefreshDoors } from "@/lib/data/useDoor";

export type CardEditState = { title: string; card: CardData; logs: LinkedPost[]; versions: CardVersion[] };

export type CardEditApi = {
  on: boolean;
  start: () => void;
  stop: () => void;
  /** 지금 보이는 값(편집 중이 아니면 올라가 있는 카드 그대로) */
  value: CardEditState;
  /** 바꾸고 바로 저장 */
  commit: (patch: Partial<CardEditState>) => void;
  /** 화면에서만 바꿈(글 칸을 치는 동안) — 칸에서 나갈 때 commit */
  local: (patch: Partial<CardEditState>) => void;
  saving: boolean;
  /** 이번 [편집]을 시작할 때와 지금이 다른가 — [되돌리기]를 누를 수 있는가 */
  changed: boolean;
  revert: () => Promise<void>;
  /** 처음 값만 받는 칸(글 편집기)을 새로 그릴 때 쓰는 번호 */
  rev: number;
  /** 칸을 새로 그리게 rev를 올려요(블록 차례를 바꿀 때) */
  remount: () => void;
};

const same = (a: CardEditState | null, b: CardEditState | null) => JSON.stringify(a) === JSON.stringify(b);

function fromPost(p: PostDetail): CardEditState {
  // 다른 버전 줄의 첫 칸은 이 카드 자신이라 빼고 들고 있어요
  return { title: p.title, card: readCard(p.data), logs: p.card?.logs ?? [], versions: (p.card?.versions ?? []).filter((v) => v.id !== p.id) };
}

export function useCardEdit(post: PostDetail): CardEditApi {
  const guard = useSaveGuard();
  const refresh = useRefreshDoors();
  const [on, setOn] = useState(false);
  const [value, setValue] = useState<CardEditState>(() => fromPost(post));
  const [saving, setSaving] = useState(false);
  const [changed, setChanged] = useState(false);
  const [rev, setRev] = useState(0);
  const first = useRef<CardEditState | null>(null);
  // 마지막으로 고친 값(손잡이에서만 바꿔요 — 그리는 동안 ref를 고치지 않게)
  const latest = useRef<CardEditState | null>(null);

  const shown = on ? value : fromPost(post);

  async function save(next: CardEditState) {
    setSaving(true);
    await guard(() => card_update(post.id, { title: next.title, card: next.card, logs: next.logs.map((l) => l.id), versions: next.versions.map((v) => v.id) }));
    setSaving(false);
    void refresh();
  }

  return {
    on,
    start: () => {
      // 되돌리기의 기준 = 이번 편집을 시작할 때(= 마지막 [완료]) 모습(고침 2026-12-03 — 처음 쓴 글이 아니라)
      const v = fromPost(post);
      first.current = v;
      latest.current = v;
      setValue(v);
      setChanged(false);
      setOn(true);
    },
    stop: () => setOn(false),
    value: shown,
    local: (patch) => {
      const next = { ...(latest.current ?? fromPost(post)), ...patch };
      latest.current = next;
      setValue(next);
    },
    commit: (patch) => {
      const next = { ...(latest.current ?? fromPost(post)), ...patch };
      if (!next.title.trim()) next.title = post.title; // 이름은 비울 수 없어요
      latest.current = next;
      setValue(next);
      setChanged(!same(next, first.current));
      void save(next);
    },
    saving,
    changed,
    revert: async () => {
      if (!first.current) return;
      const v = first.current;
      latest.current = v;
      setValue(v);
      setChanged(false);
      setRev((n) => n + 1);
      await save(v);
    },
    rev,
    remount: () => setRev((n) => n + 1),
  };
}
