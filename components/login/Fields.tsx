"use client";

/**
 * 로그인 쪽 칸 — 이름표 · 글자 수 · 빨간 글 · 도움말(시안 .row · .rowh · .err · .hint) · 비밀번호 [보기] · 네모 체크 칸.
 * 빨간 글은 칸과 이어져서(aria-describedby) 화면 읽기 도구가 같이 읽어요.
 */

import type { ComponentPropsWithRef, ReactNode } from "react";
import { Button } from "@/components/common/Button";
import { SHOW_PW } from "@/lib/text/login";
import styles from "./login.module.css";

type InputProps = Omit<ComponentPropsWithRef<"input">, "id"> & {
  id: string;
  label: ReactNode;
  count?: string;
  error?: string;
  hint?: string;
};

function describedBy(id: string, error?: string, hint?: string): string | undefined {
  const ids = [error ? `${id}-err` : "", hint ? `${id}-hint` : ""].filter(Boolean).join(" ");
  return ids || undefined;
}

export function TextField({ id, label, count, error, hint, ...rest }: InputProps) {
  return (
    <div className={styles.row}>
      <div className={styles.rowHead}>
        <label className={styles.label} htmlFor={id}>
          {label}
        </label>
        {count && <span className={styles.count}>{count}</span>}
      </div>
      <input id={id} className={styles.input} aria-invalid={error ? true : undefined} aria-describedby={describedBy(id, error, hint)} {...rest} />
      {error && (
        <p id={`${id}-err`} className={styles.err}>
          {error}
        </p>
      )}
      {hint && !error && (
        <p id={`${id}-hint`} className={styles.hint}>
          {hint}
        </p>
      )}
    </div>
  );
}

/** 비밀번호 칸 + [보기]/[숨기기] — show를 여러 칸이 같이 쓸 수 있어요(가입: 비밀번호 · 한 번 더) */
export function PasswordField({ show, onToggle, toggleLabel = SHOW_PW.aria, ...props }: InputProps & { show: boolean; onToggle?: () => void; toggleLabel?: string }) {
  const { id, label, count, error, hint, ...rest } = props;
  return (
    <div className={styles.row}>
      <div className={styles.rowHead}>
        <label className={styles.label} htmlFor={id}>
          {label}
        </label>
        {count && <span className={styles.count}>{count}</span>}
      </div>
      <div className={styles.pwRow}>
        <input id={id} type={show ? "text" : "password"} className={styles.input} aria-invalid={error ? true : undefined} aria-describedby={describedBy(id, error, hint)} {...rest} />
        {onToggle && (
          <Button aria-pressed={show} aria-label={toggleLabel} onClick={onToggle}>
            {show ? SHOW_PW.hide : SHOW_PW.show}
          </Button>
        )}
      </div>
      {error && (
        <p id={`${id}-err`} className={styles.err}>
          {error}
        </p>
      )}
      {hint && !error && (
        <p id={`${id}-hint`} className={styles.hint}>
          {hint}
        </p>
      )}
    </div>
  );
}

/** 네모 체크 칸(시안 .ckall) */
export function CheckBox({ checked, onChange, children, invalid }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode; invalid?: boolean }) {
  return (
    <button type="button" role="checkbox" aria-checked={checked} aria-invalid={invalid || undefined} className={styles.check} onClick={() => onChange(!checked)}>
      <i aria-hidden="true" />
      {children}
    </button>
  );
}

/** 위의 빨간 줄(잠김 · 틀림 · 막힘) */
export function Alert({ children }: { children: ReactNode }) {
  return (
    <div className={styles.alert} role="alert">
      {children}
    </div>
  );
}

export { styles as loginStyles };
