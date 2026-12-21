"use client";

/**
 * 올리기 줄(시안 3-3 앨범 올리기의 "올리는 중 · N / M" · 파일마다 대기 / 완료).
 * brief = 줄을 짧게(여러 장 넣기 창 — 올리는 중인 것과 못 올린 것만).
 * 진행률은 막대 + 글자(색만으로 뜻을 전하지 않아요). 못 올린 파일은 까닭을 그 줄에 적어요.
 */

import { Icon } from "@/components/icons/Icon";
import { UPLOAD_ERROR_TEXT, uploadHeadline } from "@/lib/text/media";
import type { UploadItem } from "./useUploader";
import styles from "./media.module.css";

const STATUS: Record<UploadItem["status"], string> = { wait: "대기", up: "올리는 중", check: "확인하는 중", done: "완료", error: "못 올림" };

export function UploadList({ items, testId, brief = false }: { items: UploadItem[]; testId?: string; brief?: boolean }) {
  if (items.length === 0) return null;
  const done = items.filter((x) => x.status === "done").length;
  const failed = items.filter((x) => x.status === "error").length;
  return (
    <section className={styles.upList} aria-label="올리기 줄" data-testid={testId}>
      <p className={styles.upHead} role="status" aria-live="polite">
        {uploadHeadline(done, items.length, failed)}
      </p>
      <ul className={styles.upRows}>
        {(brief ? items.filter((x) => x.status !== "wait" && x.status !== "done") : items).map((x) => (
          <li key={x.key} className={styles.upRow} data-status={x.status}>
            <span className={styles.upName}>
              {x.status === "done" && <Icon name="check" size={16} />}
              {x.status === "error" && <Icon name="warning" size={16} />}
              <span>{x.name}</span>
            </span>
            <span className={styles.upState}>{x.status === "error" && x.error ? UPLOAD_ERROR_TEXT[x.error] : STATUS[x.status]}</span>
            {(x.status === "up" || x.status === "check") && (
              <span className={styles.upBar} role="progressbar" aria-label={`${x.name} 올리는 중`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(x.progress * 100)}>
                <span style={{ width: `${Math.round(x.progress * 100)}%` }} />
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
