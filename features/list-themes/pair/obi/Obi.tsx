"use client";

/**
 * 띠지형(시안 5-1 · 5-2 · 5-15) — 세로로 긴 띠지. 위 칸 = 페어 이름(세로 글자 · 이름 글꼴) 또는 이름 칸 사진(띠지 위 · 양옆 끝까지 가득) ·
 * 줄 · VOL · 줄 · 작은 글 · 투명 배경 그림(3:4) · 바코드 · 번호(01/06). 이름이 길면 그 띠지만 길어져요.
 * 목록에서는 옆으로 밀어서 보고 쪽 번호가 없어요(D4 4-4).
 */

import { OBI } from "@/lib/text/pairCards";
import type { PairCardProps } from "../types";
import styles from "./obi.module.css";

export function Obi({ m, nameFont, kit, narrow, namePhoto }: PairCardProps) {
  return (
    <div className={styles.obi} style={{ background: m.color, color: m.ink }}>
      {namePhoto ? (
        <span className={styles.namePic}>{kit.image("name")}</span>
      ) : (
        <span className={styles.vt} style={{ fontFamily: nameFont }}>
          {kit.text("title", m.title, { label: OBI.name, placeholder: OBI.name, size: 8 })}
        </span>
      )}
      <div className={styles.rule} />
      <strong className={styles.vol}>{kit.text("vol", m.vol, { label: OBI.edit, size: 8 })}</strong>
      <div className={styles.rule} />
      <div className={styles.small}>{kit.text("small", m.small, { label: OBI.small, placeholder: OBI.small, multiline: true })}</div>
      <div className={styles.tp}>{kit.image("cover")}</div>
      <div className={styles.bar} aria-hidden="true" />
      <div className={styles.foot}>
        {!narrow && !kit.editing && <span className={styles.code}>{m.code}</span>}
        <span className={styles.count}>{kit.text("obi_no", m.texts.obi_no, { label: OBI.edit, size: 6 })}</span>
      </div>
    </div>
  );
}
