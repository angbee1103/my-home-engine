"use client";

/**
 * 영수증형(시안 5-1 · 5-2 · 5-15) — 지그재그 위아래 · "가게 이름 · NO.번호" · 페어 이름 · 시작한 날 · 커뮤 ·
 * SD 토큰(1:1) · 점선 · 줄(항목 ····· 값) · TOTAL(하트 · 날수) · 바코드 · THANK YOU. 종이 색 = 카드 색.
 */

import { RECEIPT } from "@/lib/text/pairCards";
import type { PairCardProps } from "../types";
import styles from "./receipt.module.css";

export function Receipt({ m, nameFont, kit, narrow }: PairCardProps) {
  const sub = narrow ? m.since : [m.since, m.texts.comm].filter(Boolean).join(" · ");
  return (
    <div className={styles.receipt} style={{ ["--paper" as string]: m.color, color: m.ink }}>
      <div className={[styles.zig, styles.top].join(" ")} aria-hidden="true" />
      <div className={styles.paper}>
        <div className={styles.head}>
          {kit.text("shop", m.texts.shop, { label: RECEIPT.shop, size: 13 })} · NO.{m.no}
        </div>
        <strong className={styles.name} style={{ fontFamily: nameFont }}>
          {kit.text("title", m.title, { label: RECEIPT.name, placeholder: RECEIPT.namePh, size: 8 })}
        </strong>
        {/* 고치는 동안은 시작한 날 옆 커뮤 이름을 눌러 써요(2026-12-07 "커뮤 이름은 어디서 쓰나요" — 전에는 CD형에서만 보였음) */}
        {kit.editing ? (
          <div className={styles.since}>
            {m.since} · {kit.text("comm", m.texts.comm, { label: RECEIPT.comm, placeholder: RECEIPT.comm, size: 8 })}
          </div>
        ) : (
          sub && <div className={styles.since}>{sub}</div>
        )}
        <div className={styles.sd}>{kit.image("cover")}</div>
        <div className={styles.dash} />
        {m.lines.map((l, i) => (
          <div key={i} className={styles.lead}>
            <span>{kit.text(`line.${i}.k`, l.k, { label: RECEIPT.item, size: 7 })}</span>
            <i />
            <span>{kit.text(`line.${i}.v`, l.v, { label: RECEIPT.value, size: 7 })}</span>
          </div>
        ))}
        {kit.addLine && (
          <button type="button" className={styles.addLine} onClick={kit.addLine}>
            {RECEIPT.addLine}
          </button>
        )}
        <div className={styles.dash} />
        <div className={[styles.lead, styles.total].join(" ")}>
          <span>{kit.text("total_k", m.texts.total_k, { label: RECEIPT.edit, size: 6 })}</span>
          <i />
          <span className={styles.heart}>
            <svg width="11" height="11" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M8 14.5S1.5 10.6 1.5 5.8A3.4 3.4 0 0 1 8 4a3.4 3.4 0 0 1 6.5 1.8C14.5 10.6 8 14.5 8 14.5z" fill="currentColor" />
            </svg>
            {kit.text("total_v", m.texts.total_v, { label: RECEIPT.edit, size: 5 })}
          </span>
        </div>
        <div className={styles.bar} aria-hidden="true" />
        <div className={styles.thanks}>{kit.text("thanks", m.texts.thanks, { label: RECEIPT.edit, size: 10 })}</div>
      </div>
      <div className={styles.zig} aria-hidden="true" />
    </div>
  );
}
