"use client";

/**
 * 바로 편집의 작은 부품 — 눌러서 쓰는 글 칸(Field) · 그림 칸(Slot).
 * 미리보기(편집 아님)에서는 글 칸이 그냥 글자로, 그림 칸은 누를 수 없는 그림으로 보여요(시안 5-15 [미리보기]).
 */

import { useState, type CSSProperties, type ReactNode } from "react";
import styles from "./edit.module.css";

type FieldProps = {
  value: string;
  onCommit: (v: string) => void;
  label: string;
  placeholder?: string;
  editing: boolean;
  multiline?: boolean;
  /** 처음 칸 폭(글자 수 — 시안의 size) */
  size?: number;
  maxLength?: number;
  className?: string;
  style?: CSSProperties;
};

/** 글 칸 — 칸에서 나갈 때(또는 한 줄 칸에서 Enter) 바뀐 것만 저장해요 */
export function Field({ value, onCommit, label, placeholder, editing, multiline, size, maxLength, className, style }: FieldProps) {
  const [draft, setDraft] = useState(value);
  const [was, setWas] = useState(value);
  // 바깥 값이 바뀌면(되돌리기 · 다른 칸에서 같은 값을 고침) 칸도 따라가요
  if (value !== was) {
    setWas(value);
    setDraft(value);
  }
  if (!editing) {
    return value ? (
      <span className={className} style={{ ...style, whiteSpace: multiline ? "pre-line" : undefined }}>
        {value}
      </span>
    ) : null;
  }
  const commit = () => {
    if (draft !== value) onCommit(draft);
  };
  if (multiline) {
    return (
      <textarea
        className={[styles.etf, className].filter(Boolean).join(" ")}
        style={style}
        value={draft}
        rows={2}
        maxLength={maxLength}
        aria-label={label}
        placeholder={placeholder ?? label}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
      />
    );
  }
  return (
    <input
      type="text"
      className={[styles.etf, className].filter(Boolean).join(" ")}
      style={style}
      value={draft}
      size={size}
      maxLength={maxLength}
      aria-label={label}
      placeholder={placeholder ?? label}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter" && !e.nativeEvent.isComposing) {
          e.preventDefault();
          (e.target as HTMLInputElement).blur();
        }
      }}
    />
  );
}

type SlotProps = {
  /** 넣은 그림(비면 빈칸 + 안내 글) */
  filled: boolean;
  /** 빈칸에 보일 글 */
  empty: string;
  label: string;
  /** 그림이 있을 때 오른쪽 위 작은 딱지(시안: "그림 바꾸기 · 자르기" · "자르기") */
  chip?: string;
  editing: boolean;
  onOpen: () => void;
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
  testId?: string;
};

/** 그림 칸 — 누르면 그림 넣기 창(편집 중에만) */
export function Slot({ filled, empty, label, chip, editing, onOpen, className, style, children, testId }: SlotProps) {
  return (
    <button
      type="button"
      className={[styles.slot, className].filter(Boolean).join(" ")}
      style={style}
      data-empty={filled ? "0" : "1"}
      aria-label={label}
      disabled={!editing}
      onClick={onOpen}
      data-testid={testId}
    >
      {filled ? children : <span className={styles.slotText}>{empty}</span>}
      {filled && chip && <span className={styles.chip}>{chip}</span>}
    </button>
  );
}
