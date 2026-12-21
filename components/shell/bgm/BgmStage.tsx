"use client";

import { useEffect, useState } from "react";

/**
 * 유튜브 플레이어 틀이 사는 곳. 틀을 옮기면(다른 부모로) 유튜브가 처음부터 다시 열려서, 틀은 늘 여기 있고
 * "자리"가 있으면 그 자리 위에 겹쳐 보여요. 자리가 없으면 화면 밖(소리는 그대로).
 */
export function BgmStage({ hostRef, slot }: { hostRef: React.RefObject<HTMLDivElement | null>; slot: HTMLElement | null }) {
  const [rect, setRect] = useState<DOMRect | null>(null);

  useEffect(() => {
    if (!slot) return;
    let raf = 0;
    const measure = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => setRect(slot.getBoundingClientRect()));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(slot);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [slot]);

  const shown = slot !== null && rect !== null && rect.width > 0;
  return (
    <div
      data-testid="bgm-stage"
      data-shown={shown ? "1" : "0"}
      aria-hidden={shown ? undefined : true}
      style={{
        position: "fixed",
        zIndex: 8500,
        left: shown ? rect!.left : -10_000,
        top: shown ? rect!.top : 0,
        width: shown ? rect!.width : 200,
        height: shown ? rect!.height : 113,
        pointerEvents: shown ? "auto" : "none",
        overflow: "hidden",
      }}
    >
      <div ref={hostRef} style={{ width: "100%", height: "100%" }} />
    </div>
  );
}
