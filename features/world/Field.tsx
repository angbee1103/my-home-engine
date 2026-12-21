"use client";
/** 세계 화면의 글 칸(이름 · 지금 글자 수 / 끝 · 빨간 글) — 한 줄과 여러 줄. 글자 수는 서버의 검사와 같은 셈(글자 하나 = 한 자) */
import { useId } from "react";
import styles from "./world.module.css";

const cut = (s: string, max: number) => {
  const c = [...s];
  return c.length > max ? c.slice(0, max).join("") : s;
};

export function CountField({
  label, value, max, onChange, onEnter, placeholder, hint, err, rows, testId,
}: {
  label: string;
  value: string;
  max: number;
  onChange: (v: string) => void;
  onEnter?: () => void;
  placeholder?: string;
  hint?: string;
  err?: string | null;
  /** 주면 여러 줄 칸 */
  rows?: number;
  testId?: string;
}) {
  const id = useId();
  const shared = {
    id,
    value,
    placeholder,
    className: styles.input,
    "aria-invalid": err ? true : undefined,
    "aria-describedby": err || hint ? `${id}-d` : undefined,
    "data-testid": testId,
  } as const;
  // 조합 중인 한글을 자르면 글자가 깨져요 — 조합이 끝난 뒤에 잘라요
  const typed = (e: { target: { value: string }; nativeEvent: Event }) => onChange((e.nativeEvent as InputEvent).isComposing ? e.target.value : cut(e.target.value, max));
  return (
    <div className={styles.field}>
      <div className={styles.fieldHead}>
        <label htmlFor={id}>{label}</label>
        <span data-over={[...value].length > max ? "1" : undefined}>
          {[...value].length} / {max}
        </span>
      </div>
      {rows ? (
        <textarea {...shared} rows={rows} onChange={typed} onCompositionEnd={(e) => onChange(cut(e.currentTarget.value, max))} />
      ) : (
        <input
          {...shared}
          autoComplete="off"
          onChange={typed}
          onCompositionEnd={(e) => onChange(cut(e.currentTarget.value, max))}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) onEnter?.();
          }}
        />
      )}
      {err || hint ? (
        <p id={`${id}-d`} className={err ? styles.err : styles.small}>
          {err ?? hint}
        </p>
      ) : null}
    </div>
  );
}
