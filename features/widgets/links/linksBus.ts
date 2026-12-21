"use client";

/**
 * 배너창 — "빼기"를 누른 뒤 알림이 떠 있는 동안 그 배너를 화면에서만 숨겨 두는 자리(F18 ②).
 * 배너 목록은 위젯 설정이 아니라 홈 설정(link_banners)이라 useCfg의 preview를 못 써요.
 * 설정 패널과 위젯 안(모든 배너창 위젯)이 같이 봐서, 되돌리기 전까지 둘 다에서 안 보여요.
 */

import { useSyncExternalStore } from "react";

let hidden: ReadonlySet<string> = new Set();
const subs = new Set<() => void>();

function emit() {
  for (const f of subs) f();
}

export function hideBanner(id: string) {
  hidden = new Set([...hidden, id]);
  emit();
}

export function unhideBanner(id: string) {
  const next = new Set(hidden);
  next.delete(id);
  hidden = next;
  emit();
}

const EMPTY: ReadonlySet<string> = new Set();

export function useHiddenBanners(): ReadonlySet<string> {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => hidden,
    () => EMPTY,
  );
}
