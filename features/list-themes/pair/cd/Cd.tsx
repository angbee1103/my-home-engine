"use client";

/**
 * CD형(시안 5-1 · 5-2 · 5-15) — 주얼 케이스(커버 사진 · 옆띠 = 카드 색) 뒤로 CD(원판 사진)가 비죽 나와 있고,
 * 마우스를 올리면 CD가 옆으로 미끄러지며 돌아요. 아래에 페어 이름 · A × B · 커뮤 · #태그 · 날짜 · D+날수.
 */

import { CD } from "@/lib/text/pairCards";
import type { PairCardProps } from "../types";
import styles from "./cd.module.css";

export function Cd({ m, nameFont, kit, narrow }: PairCardProps) {
  return (
    <div className={styles.cd} data-editing={kit.editing ? "1" : "0"}>
      <div className={styles.art}>
        <span className={styles.disc}>{kit.image("cd")}</span>
        <div className={styles.jewel} style={{ ["--spine" as string]: m.color }}>
          <span className={styles.spine} aria-hidden="true" />
          <span className={styles.cover}>{kit.image("cover")}</span>
        </div>
      </div>
      <div className={styles.text}>
        <strong className={styles.name} style={{ fontFamily: nameFont }}>
          {kit.text("title", m.title, { label: CD.name, placeholder: CD.namePh, size: 8 })}
        </strong>
        <span className={styles.who}>
          {kit.text("a", m.a, { label: CD.a, placeholder: CD.aPh, size: 8 })} × {kit.text("b", m.b, { label: CD.b, placeholder: CD.bPh, size: 8 })}
        </span>
        {kit.editing ? (
          <span className={styles.meta}>
            {kit.text("comm", m.texts.comm, { label: CD.comm, placeholder: CD.comm, size: 8 })} · {kit.text("date", m.date, { label: CD.date, placeholder: CD.date, size: 11 })}
          </span>
        ) : (
          <>
            {!narrow && <span className={styles.meta}>{[m.texts.comm, m.tag ? `#${m.tag}` : ""].filter(Boolean).join(" · ")}</span>}
            <span className={styles.meta}>
              {m.date} · D+{m.days}
            </span>
          </>
        )}
      </div>
    </div>
  );
}
