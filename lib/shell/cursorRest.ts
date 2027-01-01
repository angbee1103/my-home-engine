/**
 * 홈의 마우스 커서가 쉬는 곳(확정 2026-12-30 · 28 문서 8-11) — 세계의 안 화면에서는 그 세계가 정한 커서가 나와요.
 *
 * - 주소만 보고 알 수 있는 안 화면(플레이 · 캐릭터 · 목록 관리 · 장소 · 블록 · GM 도구)은 **처음부터 쉬고**, 세계를 읽은 뒤 "홈 커서 그대로"인 세계일 때만 나와요
 *   (들어갈 때 홈 커서가 잠깐 번쩍이지 않게 · 커서가 둘 나오지 않게).
 * - 세계 설정은 게시판과 같은 주소라 화면(GmFrame)이 떠 있는 동안 알려 줘요.
 */
import { useEffect, useSyncExternalStore } from "react";

type At = "home" | "rest";
const on: Record<At, number> = { home: 0, rest: 0 };
const subs = new Set<() => void>();
const tell = () => subs.forEach((f) => f());
const INNER = /^\/b\/[^/]+\/[^/]+\/(play|char|lists|places|blocks|tool)\/?$/;

/** 지금 화면이 알려요 — home = 홈 커서 그대로 · rest = 홈 커서는 쉼 */
export function useCursorAt(at: At): void {
  useEffect(() => {
    on[at] += 1;
    tell();
    return () => {
      on[at] -= 1;
      tell();
    };
  }, [at]);
}
/** 홈 커서가 쉬어야 하나 */
export const restsAt = (pathname: string, now: Readonly<Record<At, number>> = on): boolean => (now.home ? false : now.rest > 0 || INNER.test(pathname));
export const useCursorRest = (pathname: string): boolean =>
  useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => void subs.delete(f);
    },
    () => restsAt(pathname),
    () => restsAt(pathname),
  );
