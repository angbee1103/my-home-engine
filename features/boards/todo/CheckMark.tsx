/**
 * 투두 체크 칸의 그림(시안 7-1 — 네모 / 줄노트는 손으로 그린 동그라미 · 체크 표시).
 * 어느 모양을 그릴지는 목록 모양의 CSS가 정해요(.ckSq · .ckCi). pick = 편집 모드의 고르기(채운 네모 + 흰 체크).
 */

import styles from "./todo.module.css";

export function CheckMark({ checked, pick = false }: { checked: boolean; pick?: boolean }) {
  return (
    <svg className={styles.cks} viewBox="0 0 24 24" aria-hidden="true" data-pick={pick ? "1" : "0"} data-on={checked ? "1" : "0"}>
      <rect className={styles.ckSq} x="3" y="3" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path className={styles.ckCi} d="M12 3.2c5 .1 8.9 3.8 8.7 8.9-.2 4.9-4.1 8.7-9 8.6-4.8-.1-8.6-4-8.5-8.8C3.3 7 7 3.4 11.6 3.4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      {checked && <path className={styles.ckV} d="M7.5 12.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />}
    </svg>
  );
}
