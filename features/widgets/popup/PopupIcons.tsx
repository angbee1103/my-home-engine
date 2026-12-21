/**
 * 꾸밈 창의 그림(F19 · 시안 8-17 그대로의 선 그림 — 이모지 아님).
 * 오류 그림(동그라미 엑스)은 동그라미 = 위젯 포인트 색 · 엑스 = 위젯 바탕색(확정 2026-12-06 — 색을 따로 정하면 그 색).
 * 경고 · 안내 · 물음 그림은 시안 색 그대로(꾸밈 그림 — 테마 색과 상관없이 늘 같은 색) ·
 * 다운로드 · 새 메시지 · 휴지통 그림은 위젯 글자 색 · 면 색을 따라가요.
 */

import type { PopupIcon, PopupType } from "@/lib/widgets/f19Cfg";
import styles from "./popup.module.css";

export function PopupIconPic({ icon }: { icon: PopupIcon }) {
  return (
    <i className={styles.ic} data-icon={icon}>
      <svg viewBox="0 0 32 32" aria-hidden="true">
        {icon === "x" && (
          <>
            <circle cx="16" cy="16" r="13" fill="var(--ac)" stroke="#111" strokeWidth="1.5" />
            <path d="M11 11l10 10M21 11L11 21" stroke="var(--sf)" strokeWidth="2.8" strokeLinecap="round" />
          </>
        )}
        {icon === "warn" && (
          <>
            <path d="M16 3.5L30 28H2z" fill="#f2c14e" stroke="#111" strokeWidth="1.5" strokeLinejoin="round" />
            <path d="M16 11.5v8" stroke="#111" strokeWidth="2.6" strokeLinecap="round" />
            <circle cx="16" cy="23.5" r="1.7" fill="#111" />
          </>
        )}
        {icon === "info" && (
          <>
            <circle cx="16" cy="16" r="13" fill="#4f7bd9" stroke="#111" strokeWidth="1.5" />
            <circle cx="16" cy="10" r="1.9" fill="#fff" />
            <path d="M16 14.5v9" stroke="#fff" strokeWidth="2.8" strokeLinecap="round" />
          </>
        )}
        {icon === "q" && (
          <>
            <circle cx="16" cy="16" r="13" fill="#5b8a5f" stroke="#111" strokeWidth="1.5" />
            <path d="M12.2 12.5a3.9 3.9 0 1 1 5.6 3.5c-1.2.6-1.8 1.3-1.8 2.6v.6" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
            <circle cx="16" cy="23.3" r="1.6" fill="#fff" />
          </>
        )}
      </svg>
    </i>
  );
}

export function TypeIcon({ type }: { type: Extract<PopupType, "download" | "message" | "trash"> }) {
  return (
    <i className={styles.ic}>
      <svg viewBox="0 0 32 32" aria-hidden="true">
        {type === "download" && (
          <>
            <path d="M8 3h11l6 6v20H8z" fill="var(--sf)" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
            <path d="M19 3v6h6" fill="none" stroke="currentColor" strokeWidth="1.6" />
            <path d="M12 17h9M12 21h9M12 13h4" stroke="currentColor" strokeWidth="1.4" />
          </>
        )}
        {type === "message" && (
          <>
            <rect x="3" y="7" width="26" height="18" rx="2" fill="var(--sf)" stroke="currentColor" strokeWidth="1.6" />
            <path d="M4 9l12 9 12-9" fill="none" stroke="currentColor" strokeWidth="1.6" />
          </>
        )}
        {type === "trash" && (
          <>
            <path d="M8 9h16l-1.5 19h-13z" fill="var(--sf)" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
            <path d="M6 9h20M13 9V5.5h6V9M13.5 13v11M18.5 13v11" fill="none" stroke="currentColor" strokeWidth="1.6" />
          </>
        )}
      </svg>
    </i>
  );
}
