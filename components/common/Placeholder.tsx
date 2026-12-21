import type { ReactNode } from "react";
import { ButtonLink } from "./Button";
import styles from "./gate.module.css";

/**
 * 아직 만들지 않은 화면의 자리 — 버튼이 갈 곳 없는 일이 없게(D4 2장 약속 4).
 * 진짜 화면이 생기는 묶음에서 이 자리를 바꿔요.
 */
export function Placeholder({ title, stage, extra }: { title: string; stage: string; extra?: ReactNode }) {
  return (
    <main className={styles.gate}>
      <section className={styles.card} aria-labelledby="ph-title" data-testid="placeholder">
        <h1 id="ph-title" className={styles.title}>
          {title}
        </h1>
        <p className={styles.sub}>이 화면은 {stage} 묶음에서 만들어요.</p>
        <div className={styles.acts}>
          {extra}
          <ButtonLink href="/" tone="solid">
            홈으로
          </ButtonLink>
        </div>
      </section>
    </main>
  );
}
