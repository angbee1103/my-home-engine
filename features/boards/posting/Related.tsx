"use client";

/**
 * 연관 포스트(시안 2-3 오른쪽 칸 · 2-4 오른쪽에서 나오는 창 · D4 4-1).
 * 글쓴이가 글쓰기에서 묶어 둔 글 가운데 **보는 사람이 읽을 수 있는 글만** 와요(문이 걸러 줌 — D7 G7).
 * PC는 본문 옆 칸(접기) · 폰은 창(아래에서 올라옴 · Esc · 바깥 누르기로 닫힘).
 */

import Link from "@/components/common/Link";
import { Dialog } from "@/components/common/Dialog";
import type { LinkedPost } from "@/lib/data";
import { ROUTES } from "@/lib/routes";
import { listDate } from "@/lib/text/date";
import { VIEW } from "@/lib/text/posting";
import styles from "./view.module.css";

function Items({ items, current }: { items: LinkedPost[]; current: string }) {
  return (
    <ul className={styles.relList}>
      {items.map((r) => (
        <li key={r.id}>
          <Link href={ROUTES.post(r.board_id, r.id)} className={styles.relItem} aria-current={r.id === current ? "page" : undefined}>
            <strong className={styles.relTitle}>{r.title}</strong>
            <span className={styles.relMeta}>
              {r.tag ? `#${r.tag} · ` : ""}
              {listDate(r.created_at)}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function RelatedAside({ items, current, onFold }: { items: LinkedPost[]; current: string; onFold: () => void }) {
  return (
    <aside className={styles.rel} aria-label={VIEW.relatedTitle} data-testid="related">
      <div className={styles.relHead}>
        <strong className={styles.relHeadTitle}>{VIEW.relatedTitle}</strong>
        <button type="button" className={styles.lnkBtn} onClick={onFold}>
          {VIEW.relatedFold}
        </button>
      </div>
      <Items items={items} current={current} />
      <p className={styles.relNote}>{VIEW.relatedNote}</p>
    </aside>
  );
}

export function RelatedSheet({ open, items, current, onClose }: { open: boolean; items: LinkedPost[]; current: string; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} title={VIEW.relatedTitle} testId="related-sheet">
      <Items items={items} current={current} />
      <p className={styles.relNote}>{VIEW.relatedNote}</p>
    </Dialog>
  );
}
