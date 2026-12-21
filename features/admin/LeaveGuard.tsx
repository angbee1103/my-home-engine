"use client";

/**
 * 제어판에서 저장하지 않고 나가려 할 때 한 번 묻는 창(D4 8장 · 11장 10번 — 시안에 없는 조각 · 22 문서 5장).
 *
 * - 묻는 때: 저장 안 한 것이 있는데 제어판 밖으로 가는 링크를 누를 때(메뉴줄 · 아래 탭 · 홈 링크 모두) ·
 *   [바꾸러 가기]처럼 제어판 밖으로 보내는 단추 · 새로 고침 · 창 닫기(이건 브라우저가 자기 글로 물어요).
 * - 제어판 안의 구역 · 탭을 옮기는 것은 묻지 않아요(고친 값이 그대로 남아요 — 한 [저장] 줄).
 * - [머무르기] = 아무 일 없음 · [버리고 나가기] = 고친 값을 버리고 그곳으로.
 * - 브라우저의 뒤로 가기는 묻지 못해요(Next의 화면 옮기기를 막는 길이 없어서) — 대신 새 탭 · 새로 고침은 브라우저가 물어요.
 */

import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { ADMIN } from "@/lib/text/admin";
import { useAllDrafts } from "./useAllDrafts";

type LeaveApi = {
  /** 제어판 밖으로 보내는 일을 묻고 나서 해요(저장 안 한 것이 없으면 바로) */
  guard(go: () => void): void;
};

const Ctx = createContext<LeaveApi>({ guard: (go) => go() });
export const useLeaveGuard = () => useContext(Ctx);

const inAdmin = (path: string) => path === "/admin" || path.startsWith("/admin/");

export function LeaveGuard({ children }: { children: ReactNode }) {
  const d = useAllDrafts();
  const router = useRouter();
  const pathname = usePathname();
  const [pending, setPending] = useState<(() => void) | null>(null);
  const dirty = d.changed > 0;
  const dirtyRef = useRef(dirty);
  useEffect(() => {
    dirtyRef.current = dirty;
  }, [dirty]);

  // 새로 고침 · 창 닫기(브라우저가 묻는 글은 브라우저마다 정해져 있어요)
  useEffect(() => {
    if (!dirty) return;
    const onBefore = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBefore);
    return () => window.removeEventListener("beforeunload", onBefore);
  }, [dirty]);

  // 제어판 밖으로 가는 링크(홈 안 주소)를 누르면 먼저 물어요 — 링크의 화면 옮기기보다 먼저 받아요(잡는 단계)
  useEffect(() => {
    if (!pathname || !inAdmin(pathname)) return;
    const onClick = (e: MouseEvent) => {
      if (!dirtyRef.current || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      let url: URL;
      try {
        url = new URL(a.href, window.location.href);
      } catch {
        return;
      }
      if (url.origin !== window.location.origin || inAdmin(url.pathname)) return;
      e.preventDefault();
      const href = url.pathname + url.search + url.hash;
      setPending(() => () => router.push(href));
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [pathname, router]);

  const guard = useCallback((go: () => void) => {
    if (!dirtyRef.current) go();
    else setPending(() => go);
  }, []);
  const api = useMemo(() => ({ guard }), [guard]);

  return (
    <Ctx.Provider value={api}>
      {children}
      <Dialog
        open={!!pending}
        onClose={() => setPending(null)}
        alert
        title={ADMIN.leaveTitle}
        testId="admin-leave"
        footer={
          <>
            <Button onClick={() => setPending(null)}>{ADMIN.leaveStay}</Button>
            <Button
              tone="danger"
              onClick={() => {
                const go = pending;
                setPending(null);
                d.revert();
                dirtyRef.current = false;
                go?.();
              }}
            >
              {ADMIN.leaveGo}
            </Button>
          </>
        }
      >
        <p>{ADMIN.leaveBody(d.changed)}</p>
      </Dialog>
    </Ctx.Provider>
  );
}
