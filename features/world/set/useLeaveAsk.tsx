"use client";
/** 저장하지 않고 나가려 할 때 묻기(제어판 LeaveGuard와 같은 규칙) — 이 화면 밖으로 가는 링크 · 새로 고침 · 창 닫기 */
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { WT } from "@/lib/world/text";

export function useLeaveAsk(changed: number): ReactNode {
  const router = useRouter();
  const [to, setTo] = useState<string | null>(null);
  const dirty = changed > 0;
  useEffect(() => {
    if (!dirty) return;
    const onBefore = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    // 링크의 화면 옮기기보다 먼저 받아요(잡는 단계)
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin || url.pathname === window.location.pathname) return;
      e.preventDefault();
      setTo(url.pathname + url.search + url.hash);
    };
    window.addEventListener("beforeunload", onBefore);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onBefore);
      document.removeEventListener("click", onClick, true);
    };
  }, [dirty]);
  return (
    <Dialog
      open={to !== null}
      onClose={() => setTo(null)}
      alert
      title={WT.set.leaveTitle}
      testId="world-leave"
      footer={
        <>
          <Button onClick={() => setTo(null)}>{WT.set.stay}</Button>
          <Button tone="danger" onClick={() => to && router.push(to)}>
            {WT.set.leaveOk}
          </Button>
        </>
      }
    >
      <p>{WT.set.leaveBody(changed)}</p>
    </Dialog>
  );
}
