"use client";

/**
 * 미니멀(시안 5-1 · 5-2 · 5-15 — 2026-11-20) — 세로 4:5 페어 그림 한 장 + 아래 가는 선 · 번호 · 페어 이름(이름 글꼴) · A × B만.
 * 마우스를 올리면 그림이 살짝 커져요. 캐릭터 이름은 페어틀에 쓴 이름을 따라가요(바로 편집에서도 고치는 칸이 아니에요).
 */

import { MINIMAL } from "@/lib/text/pairCards";
import type { PairCardProps } from "../types";
import styles from "./minimal.module.css";

export function Minimal({ m, nameFont, kit }: PairCardProps) {
  return (
    <div className={styles.mn} data-editing={kit.editing ? "1" : "0"}>
      <div className={styles.img}>{kit.image("cover")}</div>
      <div className={styles.tx}>
        <span className={styles.no}>{m.no}</span>
        <div className={styles.body}>
          <strong className={styles.name} style={{ fontFamily: nameFont }}>
            {kit.text("title", m.title, { label: MINIMAL.name, placeholder: MINIMAL.namePh, size: 8 })}
          </strong>
          <span className={styles.who}>
            {m.a} × {m.b}
          </span>
        </div>
      </div>
    </div>
  );
}
