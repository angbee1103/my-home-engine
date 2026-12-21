"use client";
/**
 * 숫자를 바로 적는 칸 — − / + 버튼 사이에 둬요(캐릭터의 점수 · 세계 설정의 수).
 * - 적는 동안 바로 들어가요. 끝(max)을 넘기면 끝 값으로, 처음(min)보다 작으면 칸을 벗어날 때 처음 값으로 맞춰요("25"의 "2"를 막지 않게).
 * - 비운 채로 벗어나면 전의 값으로 돌아가요. 숫자가 아닌 글자는 안 들어가요.
 */
import { useState } from "react";
import { numTyped } from "@/lib/world/num";
import styles from "./world.module.css";

type Props = { label: string; value: number; min: number; max: number; onSet: (n: number) => void; testId?: string };

export function NumBox({ label, value, min, max, onSet, testId }: Props) {
  // 적는 중인 글자(null = 안 적는 중 — 지금 값을 보여 줘요)
  const [text, setText] = useState<string | null>(null);
  const put = (n: number) => {
    if (n !== value) onSet(n);
  };
  return (
    <input
      className={styles.num}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      aria-label={label}
      value={text ?? String(value)}
      disabled={min >= max}
      data-testid={testId}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => {
        const t = numTyped(e.target.value, min, max);
        setText(t.text);
        if (t.n !== null) put(t.n);
      }}
      onBlur={() => {
        if (text) put(Math.max(min, Math.min(max, Number(text))));
        setText(null);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
      }}
    />
  );
}
