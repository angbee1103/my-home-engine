"use client";

/**
 * 설정 › 내용 탭의 작은 부품(F17) — 고르기 줄 · 막대 · 사진 넣기 단추 · 스위치.
 * 시안 8-1 · 8-3 · 8-5 오른쪽 패널의 칸 모양(세그먼트 · 확대 / 좌우 / 위아래 막대)을 서랍 안 크기로 옮겼어요.
 */

import { useId, useState, type ReactNode } from "react";
import { Button } from "@/components/common/Button";
import { ImagePicker } from "@/components/common/media/ImagePicker";
import { useToast } from "@/components/common/toast/ToastProvider";
import { W_COMMON } from "@/lib/text/widgetContent";
import type { ImageRef } from "@/lib/media/refs";
import styles from "./content.module.css";

export function Sec({ children, id }: { children: ReactNode; id?: string }) {
  return (
    <h3 className={styles.sec} id={id}>
      {children}
    </h3>
  );
}

export function Hint({ children, bad }: { children: ReactNode; bad?: boolean }) {
  return <p className={bad ? styles.err : styles.hint}>{children}</p>;
}

/** 하나 고르기(시안의 세그먼트 단추) */
export function Seg<V extends string | number | boolean>({ label, value, options, onPick }: { label: string; value: V; options: readonly (readonly [V, string])[]; onPick: (v: V) => void }) {
  const id = useId();
  return (
    <div className={styles.field}>
      <Sec id={id}>{label}</Sec>
      <div className={styles.seg} role="radiogroup" aria-labelledby={id}>
        {options.map(([v, l]) => (
          <button key={String(v)} type="button" role="radio" aria-checked={value === v} onClick={() => value !== v && onPick(v)}>
            {l}
          </button>
        ))}
      </div>
    </div>
  );
}

/** 막대(확대 · 좌우 · 위아래) — 손을 떼기 전에도 화면은 바로 바뀌고 저장은 손잡이(useCfg)가 모아서 해요 */
export function Range({ label, value, min, max, unit = "%", onChange }: { label: string; value: number; min: number; max: number; unit?: string; onChange: (v: number) => void }) {
  return (
    <label className={styles.range}>
      <span>{label}</span>
      <input type="range" min={min} max={max} step={1} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      <output>
        {value}
        {unit}
      </output>
    </label>
  );
}

/** 켬 / 끔 스위치(손님에게 보이기) */
export function Switch({ label, hint, on, onChange, testId }: { label: string; hint: string; on: boolean; onChange: (v: boolean) => void | Promise<void>; testId?: string }) {
  const id = useId();
  // 누르면 바로 바뀐 모습으로(저장이 끝나면 저장된 값을 따라요 — 못 하면 원래대로)
  const [pending, setPending] = useState<boolean | null>(null);
  return (
    <div className={styles.switchRow}>
      <label className={styles.switch} htmlFor={id}>
        <input
          id={id}
          type="checkbox"
          role="switch"
          checked={pending ?? on}
          onChange={(e) => {
            const v = e.target.checked;
            setPending(v);
            void Promise.resolve(onChange(v))
              .catch(() => undefined)
              .finally(() => setPending(null));
          }}
          aria-describedby={`${id}-h`}
          data-testid={testId}
        />
        <span>{label}</span>
      </label>
      <p className={styles.hint} id={`${id}-h`}>
        {hint}
      </p>
    </div>
  );
}

/**
 * 사진 넣기 — 공통 그림 넣기 창(F4 ImagePicker · 원본 비율 그대로라 맞추기 없이 고르기만).
 * 붙일 곳은 "누구나"(reach all) — 좁게 열린 앨범 사진이면 창 안에 한 줄이 떠요(D4 3-11 · 8장 F17).
 */
export function PickButton({
  label,
  title,
  onPick,
  tone,
  disabled,
  album = true,
  done,
  cursor,
}: {
  label: string;
  title: string;
  /** hot = 윈도우 커서 파일에 적힌 누르는 점(cursor 칸에서 그 파일을 골랐을 때만) */
  onPick: (img: ImageRef, hot?: [number, number]) => void;
  tone?: "solid" | "plain";
  disabled?: boolean;
  album?: boolean;
  done?: string;
  /** 커서 그림 칸(.cur · .ani도 받아요) */
  cursor?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const toast = useToast();
  return (
    <>
      <Button tone={tone === "solid" ? "solid" : undefined} onClick={() => setOpen(true)} disabled={disabled}>
        {label}
      </Button>
      <ImagePicker
        open={open}
        onClose={() => setOpen(false)}
        title={title}
        slots={[{ key: "img", label: title, ratio: null }]}
        reach="all"
        album={album}
        cursor={cursor}
        onPick={(v) => {
          setOpen(false);
          onPick(v.img, v.hot);
          toast.show(done ?? W_COMMON.photoAdded(1));
        }}
      />
    </>
  );
}

/**
 * 넣은 사진의 작은 그림 — 누르면 같은 그림 넣기 창이 열려 다른 사진으로 바꿔요(확인 23-F17b 6장).
 * onTap은 바꾸기 창을 열기 전에 같이 해요(배너: 홈의 배너가 그 사진으로 넘어가요).
 */
export function PickThumb({ label, title, onPick, onTap, children, className, album = true, done }: { label: string; title: string; onPick: (img: ImageRef) => void; onTap?: () => void; children: ReactNode; className?: string; album?: boolean; done?: string }) {
  const [open, setOpen] = useState(false);
  const toast = useToast();
  return (
    <>
      <button
        type="button"
        className={className}
        aria-label={label}
        title={W_COMMON.swapHint}
        data-swap="1"
        onClick={() => {
          onTap?.();
          setOpen(true);
        }}
      >
        {children}
        <span className={styles.swap} aria-hidden="true">
          {W_COMMON.swap}
        </span>
      </button>
      <ImagePicker
        open={open}
        onClose={() => setOpen(false)}
        title={title}
        slots={[{ key: "img", label: title, ratio: null }]}
        reach="all"
        album={album}
        onPick={(v) => {
          setOpen(false);
          onPick(v.img);
          toast.show(done ?? W_COMMON.swapped);
        }}
      />
    </>
  );
}

/** 위 · 아래 · 빼기 작은 단추 줄 */
export function RowTools({ onUp, onDown, onRemove, upLabel, downLabel, removeLabel }: { onUp?: () => void; onDown?: () => void; onRemove: (el: HTMLElement) => void; upLabel: string; downLabel: string; removeLabel: string }) {
  return (
    <span className={styles.rowTools}>
      <button type="button" className={styles.xs} aria-label={upLabel} disabled={!onUp} onClick={onUp}>
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
          <path d="M2 6.5L5 3.5 8 6.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      </button>
      <button type="button" className={styles.xs} aria-label={downLabel} disabled={!onDown} onClick={onDown}>
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
          <path d="M2 3.5L5 6.5 8 3.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      </button>
      <button type="button" className={styles.xs} aria-label={removeLabel} onClick={(e) => onRemove(e.currentTarget)}>
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
          <path d="M1 1l8 8M9 1L1 9" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      </button>
    </span>
  );
}

/** 목록에서 한 칸 옮기기 */
export function moved<T>(list: readonly T[], i: number, d: -1 | 1): T[] {
  const j = i + d;
  if (j < 0 || j >= list.length) return [...list];
  const out = [...list];
  [out[i], out[j]] = [out[j]!, out[i]!];
  return out;
}
