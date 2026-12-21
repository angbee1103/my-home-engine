"use client";

/**
 * 대사 이미지 — 설정 패널에서 "말풍선 미리보기"를 누르면 바탕화면의 그 위젯이 말풍선을 띄우게 하는 작은 통로(F19 · 시안 tryIt).
 * 패널이 고치는 중인 설정(아직 저장 전 초안)을 같이 넘겨서, 방금 고른 모션 · 말풍선 모양으로 바로 보여 줘요(저장 안 함).
 */

import type { QuoteCfg } from "@/lib/widgets/f19Cfg";

type Fire = (cfg?: QuoteCfg) => void;
const subs = new Map<string, Set<Fire>>();

export function onQuoteFire(id: string, fn: Fire): () => void {
  const set = subs.get(id) ?? new Set<Fire>();
  set.add(fn);
  subs.set(id, set);
  return () => {
    set.delete(fn);
    if (!set.size) subs.delete(id);
  };
}

export function fireQuote(id: string, cfg?: QuoteCfg): void {
  for (const fn of subs.get(id) ?? []) fn(cfg);
}
