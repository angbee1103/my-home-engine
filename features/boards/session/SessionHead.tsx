"use client";

/**
 * 목록 머리의 두 줄(시안 9-1) — RULE 줄(룰로 거르기 · 고른 것 = 굵게 + 포인트 색 밑줄)과 "N개 · 총 X시간 Y분 · #태그만".
 * 룰은 읽을 수 있는 세션에서만 셈(문이 줘요). 고른 룰은 주소 ?rule= 에 남아요(뒤로 가기 · 새로 고침에도 그대로).
 */

import { LIST } from "@/lib/text/session";
import styles from "./session.module.css";

export function RuleRow({ rules, value, onPick }: { rules: { name: string; count: number }[]; value: string; onPick: (rule: string) => void }) {
  // 고른 룰이 이 사람의 룰 줄에 없어도(주소로 옴 · 지워짐) 풀 수 있게
  const list = value && !rules.some((x) => x.name === value) ? [...rules, { name: value, count: 0 }] : rules;
  if (list.length === 0) return null;
  return (
    <div className={styles.ruleRow} role="group" aria-label={LIST.ruleGroup}>
      <span className={styles.rowLabel} aria-hidden="true">
        {LIST.ruleLabel}
      </span>
      <button type="button" className={styles.chip} aria-pressed={!value} onClick={() => onPick("")}>
        {LIST.ruleAll}
      </button>
      {list.map((x) => (
        <button key={x.name} type="button" className={styles.chip} aria-pressed={value === x.name} onClick={() => onPick(value === x.name ? "" : x.name)}>
          {x.name}
        </button>
      ))}
    </div>
  );
}

export function StatLine({ count, min, tag, locked }: { count: number; min: number; tag: string; locked: number }) {
  return (
    <p className={styles.stat} data-testid="session-stat">
      {LIST.stat(count, min, tag)}
      {locked > 0 && <span className={styles.statSub}> · {LIST.statLocked(locked)}</span>}
    </p>
  );
}
