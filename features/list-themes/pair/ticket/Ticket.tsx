"use client";

/**
 * 티켓형(시안 5-1 · 5-2 · 5-15) — 카드 색 바탕 · 포스터(4:5) · 페어 이름(연도) · PAIR NO. · 절취선(양옆 구멍) ·
 * 캐릭터 · 커뮤 / #태그 · 날짜 / D+날수 · 절취선 · 아래 칸(NO · SEAT · TAG — 목록에서는 DATE · DAYS도).
 */

import { TICKET } from "@/lib/text/pairCards";
import type { PairCardProps } from "../types";
import styles from "./ticket.module.css";

export function Ticket({ m, nameFont, kit, narrow }: PairCardProps) {
  return (
    <div className={styles.ticket} style={{ background: m.color, color: m.ink }}>
      <div className={styles.poster}>{kit.image("cover")}</div>
      <div className={styles.nameRow}>
        <strong className={styles.name} style={{ fontFamily: nameFont }}>
          {kit.text("title", m.title, { label: TICKET.name, placeholder: TICKET.namePh, size: 8 })}
        </strong>
        {!kit.editing && m.year && <span className={styles.year}>({m.year})</span>}
      </div>
      <span className={styles.no}>{kit.text("tk_no", m.texts.tk_no, { label: TICKET.edit, size: 11 })}</span>
      <div className={styles.perf} />
      <div className={styles.info}>
        {kit.text("tk_who", m.texts.tk_who, { label: TICKET.who, placeholder: TICKET.who, size: 18 })}
        <br />
        {kit.text("tk_sub", m.texts.tk_sub, { label: TICKET.sub, placeholder: TICKET.sub, size: 11 })}
        {!kit.editing && (
          <>
            <br />
            {m.since} / D+{m.days}
          </>
        )}
      </div>
      <div className={styles.perf} />
      <div className={styles.cells}>
        {m.tk.map((f, i) => (
          <span key={i} className={styles.cell} data-narrow-hide={narrow && i > 0 && !kit.editing ? "1" : undefined}>
            <span className={styles.cap}>{kit.text(`tk.${i}.k`, f.k, { label: TICKET.edit, size: 7 })}</span>
            {kit.text(`tk.${i}.v`, f.v, { label: TICKET.edit, size: 7 })}
          </span>
        ))}
        {!kit.editing && (
          <>
            <span className={[styles.cell, styles.wide].join(" ")}>
              <span className={styles.cap}>DATE :</span>
              {m.since}
            </span>
            {!narrow && (
              <span className={styles.cell}>
                <span className={styles.cap}>DAYS :</span>
                {m.days}
              </span>
            )}
          </>
        )}
      </div>
    </div>
  );
}
