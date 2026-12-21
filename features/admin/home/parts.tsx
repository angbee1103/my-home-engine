"use client";

/**
 * 제어판 칸 부품(F20 · 시안 12-1 .card · .row · .segs · .tgl) — 누르는 자리는 TOUCH_MIN(시안 PC 36px → 44px · 23 문서 2장 7번).
 */

import { useId, type ReactNode } from "react";
import styles from "./home.module.css";

export function Card({ title, children, className, testId }: { title: ReactNode; children: ReactNode; className?: string; testId?: string }) {
  return (
    <section className={[styles.card, className].filter(Boolean).join(" ")} data-testid={testId}>
      <h2>{title}</h2>
      {children}
    </section>
  );
}

/** 글 칸 하나(이름 · 글자 수 · 빨간 글) */
export function TextRow({
  label,
  value,
  onChange,
  max,
  err,
  placeholder,
  testId,
  last,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  max: number;
  err?: string | null;
  placeholder?: string;
  testId?: string;
  last?: boolean;
}) {
  const id = useId();
  const errId = `${id}-err`;
  return (
    <div className={styles.row} style={last ? { marginBottom: 0 } : undefined}>
      <div className={styles.rowh}>
        <label className={styles.lab} htmlFor={id}>
          {label}
        </label>
        <span className={styles.cnt}>
          {[...value].length} / {max}
        </span>
      </div>
      <input
        id={id}
        className={styles.inp}
        value={value}
        placeholder={placeholder}
        aria-invalid={err ? true : undefined}
        aria-describedby={err ? errId : undefined}
        onChange={(e) => onChange([...e.target.value].slice(0, max).join(""))}
        data-testid={testId}
      />
      {err ? (
        <p className={styles.err} id={errId}>
          {err}
        </p>
      ) : null}
    </div>
  );
}

/** 고르기 줄(눌린 것 = 채움) */
export function Segs<V extends string>({
  label,
  items,
  value,
  onPick,
  disabled,
  testId,
}: {
  label: string;
  items: [V, ReactNode][];
  value: V;
  onPick: (v: V) => void;
  disabled?: (v: V) => boolean;
  testId?: string;
}) {
  return (
    <div className={styles.segs} role="group" aria-label={label} data-testid={testId}>
      {items.map(([k, l]) => (
        <button key={k} type="button" className={styles.seg} aria-pressed={value === k} disabled={disabled?.(k)} onClick={() => onPick(k)}>
          {l}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ on, onChange, label, sub, testId, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; sub?: string; testId?: string; /** 누를 수 없음(까닭은 sub에 — 세계 설정 › 시스템의 "전투를 먼저 켜야 해요") */ disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} className={styles.tgl} disabled={disabled} onClick={() => onChange(!on)} data-testid={testId}>
      <i aria-hidden="true" />
      <span>
        {label}
        {sub ? <small>{sub}</small> : null}
      </span>
    </button>
  );
}

export function Row({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <div className={styles.row}>
      <p className={styles.lab}>{label}</p>
      {children}
      {hint ? <p className={styles.hint}>{hint}</p> : null}
    </div>
  );
}
