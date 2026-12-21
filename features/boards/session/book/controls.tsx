"use client";

/**
 * 리플레이북 설정 칸의 작은 부품(F15 · 시안 9-7의 .sg · .tg · 줄이기 / 늘리기 줄) — 누르는 자리는 모두 TOUCH_MIN 이상.
 */

import { useId, type ReactNode } from "react";
import { SIZE } from "@/lib/text/book";
import s from "./book.module.css";

/** 고르기 단추 줄 — 하나만 눌린 채 */
export function Seg<T extends string | number>({ label, value, options, onPick, testId }: { label?: string; value: T | null; options: readonly (readonly [T, string])[]; onPick: (v: T) => void; testId?: string }) {
  const id = useId();
  return (
    <div className={s.field} data-testid={testId}>
      {label ? (
        <span id={id} className={s.lb}>
          {label}
        </span>
      ) : null}
      <div className={s.segs} role="group" aria-labelledby={label ? id : undefined}>
        {options.map(([k, l]) => (
          <button key={String(k)} type="button" className={s.sg} aria-pressed={value === k} onClick={() => onPick(k)}>
            {l}
          </button>
        ))}
      </div>
    </div>
  );
}

/** 켜고 끄기 한 줄(네모 체크 + 이름 + 작은 설명) */
export function Tog({ on, onToggle, label, help }: { on: boolean; onToggle: () => void; label: string; help?: string }) {
  return (
    <button type="button" className={s.tg} aria-pressed={on} onClick={onToggle}>
      <span className={s.bx} aria-hidden>
        {on ? "✓" : ""}
      </span>
      <span className={s.tgText}>
        {label}
        {help ? <small>{help}</small> : null}
      </span>
    </button>
  );
}

/** 줄이기 · 늘리기 한 줄 */
export function Step({ label, value, onDec, onInc, decOff, incOff }: { label: string; value: string; onDec: () => void; onInc: () => void; decOff?: boolean; incOff?: boolean }) {
  return (
    <div className={s.step}>
      <span className={s.stepL}>{label}</span>
      <div className={s.stepC}>
        <button type="button" aria-label={`${label} ${SIZE.dec}`} onClick={onDec} disabled={decOff}>
          −
        </button>
        <b aria-live="polite">{value}</b>
        <button type="button" aria-label={`${label} ${SIZE.inc}`} onClick={onInc} disabled={incOff}>
          +
        </button>
      </div>
    </div>
  );
}

/** 숫자 한 칸을 걸음 · 범위 안에서 */
export function stepper(v: number, step: number, lo: number, hi: number, set: (n: number) => void) {
  const r = (n: number) => Math.round(n * 100) / 100;
  return { onDec: () => set(r(Math.max(lo, v - step))), onInc: () => set(r(Math.min(hi, v + step))), decOff: v <= lo + 1e-9, incOff: v >= hi - 1e-9 };
}

export function Group({ title, children, help }: { title: string; children: ReactNode; help?: ReactNode }) {
  return (
    <section className={s.group}>
      <h3 className={s.gh}>{title}</h3>
      {children}
      {help ? <p className={s.help}>{help}</p> : null}
    </section>
  );
}
