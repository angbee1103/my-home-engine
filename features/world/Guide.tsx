/**
 * 안내 글(가이드) 한 줄 — 새 안내 글은 이 부품 하나로 써요(확정 2026-12-20 · D11-W5-2 11-2).
 * 나중에 화면마다 [?] 스위치 하나로 전부 끄면, 글과 그 자리의 여백이 같이 사라져요(data-guide 표시로 한 번에 찾음).
 */
import type { ReactNode } from "react";
import styles from "./world.module.css";

export function Guide({ children, className, testId }: { children: ReactNode; className?: string; testId?: string }) {
  return (
    <p className={[styles.small, className].filter(Boolean).join(" ")} data-guide="" data-testid={testId}>
      {children}
    </p>
  );
}
