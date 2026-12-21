"use client";

/**
 * 쪽 번호(D4 3-10 · 시안 2-1): ‹ 1 2 3 › · 지금 쪽 = 채운 네모.
 * 쪽이 많으면 처음 · 끝 · 지금 쪽 둘레만 보이고 사이는 "…"(가로로 넘치지 않게).
 */

import { Icon } from "@/components/icons/Icon";
import { pageWindow } from "./pageWindow";
import styles from "./list.module.css";

export function Pager({ page, pages, onGo }: { page: number; pages: number; onGo: (n: number) => void }) {
  if (pages <= 1) return null;
  return (
    <nav className={styles.pager} aria-label="쪽 번호" data-testid="pager">
      <button type="button" className={styles.pg} aria-label="이전 쪽" disabled={page <= 1} onClick={() => onGo(page - 1)}>
        <Icon name="chevronLeft" size={18} />
      </button>
      {pageWindow(page, pages).map((n, i) =>
        n === null ? (
          <span key={`gap-${i}`} className={styles.gap} aria-hidden="true">
            …
          </span>
        ) : (
          <button key={n} type="button" className={styles.pg} aria-current={n === page ? "page" : undefined} aria-label={`${n}쪽`} onClick={() => onGo(n)}>
            {n}
          </button>
        ),
      )}
      <button type="button" className={styles.pg} aria-label="다음 쪽" disabled={page >= pages} onClick={() => onGo(page + 1)}>
        <Icon name="chevronRight" size={18} />
      </button>
    </nav>
  );
}
