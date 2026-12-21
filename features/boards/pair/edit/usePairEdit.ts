"use client";

/**
 * 페어 고치기 손잡이(바로 편집 5-15 · 페어틀 편집 F12가 같이 씀 — D4 4-4 "글씨 · 그림을 눌러 바로 고침(저절로 저장)").
 *
 * - 고칠 때마다 바로 문(pair_update)에 저장해요. 글 칸은 칸에서 나갈 때 한 번(치는 동안 계속 보내지 않게).
 * - 공개 범위 · 비밀번호는 따로(setVis) — 비밀번호 글로 바꿀 때는 비밀번호를 다 쓴 뒤에 저장돼요.
 * - [되돌리기](revert) = 편집을 시작할 때(= 마지막 [완료]) 모습으로(고침 2026-12-03 — 빈칸으로 지우는 "처음으로 되돌리기"는 없앴어요).
 *   페어 이름 · 태그 · 페어 묶음(페어틀 테마 포함)을 그 모습으로 · 공개 범위는 그대로(따로 저장하는 값). 기준은 lib/shell/editBase.
 * - 서버에 못 닿으면 〈저장하지 못했어요〉 · 화면의 고친 내용은 그대로(useSaveGuard).
 */

import { useRef, useState } from "react";
import { useSaveGuard } from "@/components/common/toast/useSaveGuard";
import type { Visibility } from "@/lib/config/keys";
import { pair_update, type PostDetail } from "@/lib/data";
import { readPair, type PairData } from "@/lib/data/pair";
import { useRefreshDoors } from "@/lib/data/useDoor";

export type PairEditState = { title: string; tags: string[]; vis: Visibility; pair: PairData };
/** [되돌리기]의 기준으로 붙잡는 것(공개 범위는 빼요) */
export type PairBase = { title: string; tags: string[]; pair: unknown };

export type PairEditApi = {
  value: PairEditState;
  /** 바꾸고 바로 저장 */
  commit: (patch: Partial<Omit<PairEditState, "vis">>) => void;
  /** 페어 묶음만 고쳐서 저장 */
  setPair: (fn: (p: PairData) => PairData) => void;
  /** 공개 범위(비밀번호면 비밀번호와 같이) — 문이 거절하면 false */
  setVis: (vis: Visibility, password?: string) => Promise<boolean>;
  /** 붙잡아 둔 기준(편집을 시작할 때 모습)으로 돌려요 */
  revert: (to: PairBase) => Promise<void>;
  saving: boolean;
  /** 저장한 적이 있나("자동 저장됨" 표시) */
  saved: boolean;
  /** 처음 값만 받는 칸을 새로 그릴 때 쓰는 번호(되돌리기 뒤) */
  rev: number;
};

function fromPost(p: PostDetail): PairEditState {
  return { title: p.title, tags: [...p.tags], vis: p.vis, pair: readPair(p.data) };
}

export function usePairEdit(post: PostDetail): PairEditApi {
  const guard = useSaveGuard();
  const refresh = useRefreshDoors();
  const [value, setValue] = useState<PairEditState>(() => fromPost(post));
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [rev, setRev] = useState(0);
  // 마지막 값(손잡이에서만 고쳐요 — 그리는 동안 ref를 고치지 않게)
  const latest = useRef<PairEditState | null>(null);
  const cur = () => latest.current ?? value;

  async function save(next: PairEditState) {
    setSaving(true);
    const res = await guard(() => pair_update(post.id, { title: next.title, tags: next.tags, pair: next.pair }));
    setSaving(false);
    if (res?.ok) setSaved(true);
    void refresh();
  }

  const commit: PairEditApi["commit"] = (patch) => {
    const next = { ...cur(), ...patch };
    if (!next.title.trim()) next.title = cur().title; // 페어 이름은 비울 수 없어요
    latest.current = next;
    setValue(next);
    void save(next);
  };

  return {
    value,
    commit,
    setPair: (fn) => commit({ pair: fn(cur().pair) }),
    setVis: async (vis, password) => {
      setSaving(true);
      const res = await guard(() => pair_update(post.id, password !== undefined ? { vis, password } : { vis }));
      setSaving(false);
      if (!res || !res.ok) return false;
      const next = { ...cur(), vis };
      latest.current = next;
      setValue(next);
      setSaved(true);
      void refresh();
      return true;
    },
    revert: async (to) => {
      const c = cur();
      const next = { ...c, title: to.title.trim() ? to.title : c.title, tags: [...to.tags], pair: readPair(to.pair) };
      latest.current = next;
      setValue(next);
      setRev((n) => n + 1);
      await save(next);
    },
    saving,
    saved,
    rev,
  };
}
