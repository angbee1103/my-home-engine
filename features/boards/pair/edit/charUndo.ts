"use client";

/**
 * 캐릭터 빼기 + [되돌리기](고침 2026-12-03 — 편집 중에 실수로 지운 캐릭터를 다시 가져와요).
 * 뺄 때의 캐릭터 줄 · 관계 줄 · 틀마다 칸(명대사 · 평가 · RPG 칸 · 대화 줄 · 말풍선 색)을 그대로 들고 있다가,
 * [되돌리기]를 누르면 그때 모습으로 돌려요. 그 사이에 같은 자리에 새 캐릭터를 더했으면 돌리지 않아요(새로 쓴 것을 덮지 않게).
 */

import type { ToastApi } from "@/components/common/toast/ToastProvider";
import { charName, type CharKey, type PairData } from "@/lib/data/pair";
import { PAIRTAB } from "@/lib/text/pair";

export function removeCharWithUndo(
  setPair: (fn: (p: PairData) => PairData) => void,
  toast: ToastApi,
  k: CharKey,
  drop: (p: PairData) => PairData,
) {
  let before: PairData | null = null;
  setPair((x) => {
    before = x;
    return drop(x);
  });
  const was = before as PairData | null;
  const c = was?.chars.find((x) => x.key === k);
  if (!was || !c) return;
  toast.show({
    text: PAIRTAB.charRemoved(charName(c)),
    onUndo: () =>
      setPair((x) => (x.chars.some((y) => y.key === k) ? x : { ...x, chars: was.chars, rels: was.rels, by_frame: was.by_frame })),
  });
}
