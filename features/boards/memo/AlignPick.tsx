"use client";

/** 글 정렬 고르기(왼쪽 · 가운데 · 오른쪽 · 양쪽) — 새 메모와 타래 머리의 [글 정렬] 창이 같이 써요(2026-12-16) */

import { MEMO_ALIGNS } from "@/lib/config/keys";
import type { MemoAlign } from "@/lib/data/memo";
import { ALIGN, ALIGN_LABEL } from "@/lib/text/memo";
import styles from "./memo.module.css";

export function AlignPick({ value, onPick }: { value: MemoAlign; onPick: (a: MemoAlign) => void }) {
  return (
    <div className={styles.seg} role="group" aria-label={ALIGN.label} data-testid="memo-align">
      {MEMO_ALIGNS.map((a) => (
        <button key={a} type="button" aria-pressed={value === a} onClick={() => onPick(a)}>
          {ALIGN_LABEL[a]}
        </button>
      ))}
    </div>
  );
}
