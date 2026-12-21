"use client";

/**
 * 효과 설정 화면의 작은 칸(F19 ② · 시안 8-23 · 8-25 패널 모양): 고르기 줄 · 막대 · 색 줄 · 그림 칸.
 * 누르는 자리는 TOUCH_MIN 이상(PC도 36px → 44px — 23 문서 2장 7번).
 */

import { useId, useState, type ReactNode } from "react";
import { Button } from "@/components/common/Button";
import { useImageUrl } from "@/components/common/media/useImageUrl";
import { useToast } from "@/components/common/toast/ToastProvider";
import { PickButton } from "@/features/widgets/content/Fields";
import type { ImageRef } from "@/lib/media/refs";
import { EFFECTS as T } from "@/lib/text/effects";
import styles from "./effects.module.css";

export function Group({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  const id = useId();
  return (
    <div className={styles.group} role="group" aria-labelledby={id}>
      <p className={styles.lab} id={id}>
        {label}
      </p>
      {children}
      {hint ? <p className={styles.hint}>{hint}</p> : null}
    </div>
  );
}

export function Segs<V extends string | boolean>({ items, value, onPick, testId }: { items: [V, ReactNode][]; value: V; onPick: (v: V) => void; testId?: string }) {
  return (
    <div className={styles.segs} data-testid={testId}>
      {items.map(([k, l]) => (
        <button key={String(k)} type="button" className={styles.sg} aria-pressed={value === k} onClick={() => onPick(k)}>
          {l}
        </button>
      ))}
    </div>
  );
}

export const onOff = (on: string, off: string): [boolean, string][] => [
  [true, on],
  [false, off],
];

export function Range({ label, aria, value, min, max, onChange, show }: { label: string; aria?: string; value: number; min: number; max: number; onChange: (v: number) => void; show?: string }) {
  return (
    <label className={styles.rng}>
      <span>{label}</span>
      <input type="range" min={min} max={max} value={value} aria-label={aria ?? label} onChange={(e) => onChange(Number(e.target.value))} />
      <span className={styles.rngV}>{show ?? value}</span>
    </label>
  );
}

const HEX = /^#[0-9a-fA-F]{6}$/;

export function ColorRow({ label, aria, value, onChange }: { label: string; aria: string; value: string; onChange: (v: string) => void }) {
  const [text, setText] = useState<string | null>(null);
  const bad = text !== null && !HEX.test(text.trim());
  return (
    <div className={styles.crow}>
      <span>{label}</span>
      <label className={styles.sw} style={{ background: value }}>
        <input type="color" value={value} aria-label={aria} onChange={(e) => onChange(e.target.value.toLowerCase())} />
      </label>
      <input
        className={styles.hx}
        value={text ?? value}
        aria-label={T.hexAria(label)}
        aria-invalid={bad || undefined}
        onChange={(e) => {
          setText(e.target.value);
          if (HEX.test(e.target.value.trim())) onChange(e.target.value.trim().toLowerCase());
        }}
        onBlur={() => setText(null)}
      />
      {bad && (
        <span className={styles.bad} role="alert">
          {T.hexBad}
        </span>
      )}
    </div>
  );
}

/** 그림 한 칸 — 지금 그림 · [그림 올리기 / 바꾸기] · [그림 빼기](묻지 않음 · 알림 + 되돌리기 — 지우기가 아니라 빼기) */
export function ImageSlot({
  label,
  value,
  onPick,
  empty,
  cursor,
  children,
}: {
  label: string;
  value: { file: string } | null;
  /** hot = 윈도우 커서 파일에 적힌 누르는 점(cursor 칸에서만) */
  onPick: (v: { file: string } | null, hot?: [number, number]) => void;
  empty?: string;
  /** 커서 그림 칸(.cur · .ani도 받아요 — B10 뒤 커서 고침) */
  cursor?: boolean;
  /** 그림 아래에 더 둘 것(커서의 누르는 점 고르기) */
  children?: ReactNode;
}) {
  const toast = useToast();
  return (
    <div className={styles.slot}>
      <p className={styles.lab}>{label}</p>
      <div className={styles.slotRow}>
        <Thumb img={value} label={T.picOf(label)} />
        <div className={styles.slotBtns}>
          <PickButton
            label={value ? T.picSwap : T.picUp}
            title={label}
            album={false}
            done={T.picDone}
            tone={value ? undefined : "solid"}
            cursor={cursor}
            onPick={(img: ImageRef, hot?: [number, number]) => {
              if ("file" in img) onPick({ file: img.file }, hot);
            }}
          />
          {value && (
            <Button
              onClick={() => {
                const prev = value;
                onPick(null);
                toast.show({ text: T.picOutDone, onUndo: () => onPick(prev) });
              }}
            >
              {T.picOut}
            </Button>
          )}
        </div>
      </div>
      {!value && empty ? <p className={styles.hint}>{empty}</p> : null}
      {value ? children : null}
    </div>
  );
}

export function Thumb({ img, label }: { img: ImageRef | null; label: string }) {
  const st = useImageUrl(img);
  const url = st.status === "ok" ? st.image.url : null;
  const video = st.status === "ok" && /\.(mp4|webm)$/i.test(st.image.name);
  return (
    <span className={styles.thumb} role="img" aria-label={label}>
      {url && !video ? <span className={styles.thumbImg} style={{ backgroundImage: `url("${url.replace(/["\\\n]/g, "")}")` }} /> : null}
      {url && video ? <video className={styles.thumbVid} src={url} muted loop autoPlay playsInline aria-hidden="true" /> : null}
    </span>
  );
}
