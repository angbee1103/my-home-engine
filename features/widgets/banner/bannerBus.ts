/**
 * 설정 › 사진 탭에서 사진(작은 그림)을 누르면 홈의 그 배너가 그 사진으로 넘어가요(시안 8-1 "사진을 누르면 고른 위젯이 그 사진으로 넘어가요").
 * 저장하는 것이 아니라 지금 화면에서만 — 위젯 번호마다 듣는 사람(배너 안)에게 알려요.
 */

type Fn = (index: number) => void;
const listeners = new Map<string, Set<Fn>>();

export function onBannerGo(id: string, fn: Fn): () => void {
  const set = listeners.get(id) ?? new Set<Fn>();
  set.add(fn);
  listeners.set(id, set);
  return () => {
    set.delete(fn);
  };
}

export function bannerGo(id: string, index: number): void {
  for (const fn of [...(listeners.get(id) ?? [])]) fn(index);
}
