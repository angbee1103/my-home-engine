"use client";

/**
 * 쓰던 글 · 고치던 내용 줄(D4 3-4 · 시안 2-5 · 4-3 · 6-5) — 글쓰기 화면 맨 위 한 줄.
 *
 * - 새로 쓸 때: "쓰던 글이 있어요 · 11.28 23:40에 임시저장 · [이어 쓰기] [새로 쓰기]"
 * - 이미 올린 글을 고칠 때: 〈고치던 내용이 있어요 · … · [이어 고치기] [올린 글대로]〉(D4 12장 ① 확정 · 시안에 없는 줄)
 * - [이어 쓰기 · 이어 고치기] = 쓰던 내용이 칸에 채워지고 줄이 사라짐
 * - [새로 쓰기 · 올린 글대로] = 쓰던 내용을 버림(문의 draft_discard) — 올라가 있는 글은 그대로
 * 쓰던 글은 본인만 봐요(문이 걸러요 — 주인도 못 봄).
 */

import { stampText } from "@/lib/text/date";
import { DRAFT_TEXT } from "@/lib/text/list";
import { Button } from "./Button";
import styles from "./draft.module.css";

export function DraftBanner({ mode, savedAt, onResume, onDiscard }: { mode: "new" | "edit"; savedAt: string; onResume: () => void; onDiscard: () => void }) {
  const t = DRAFT_TEXT[mode];
  return (
    <div className={styles.banner} role="status" data-testid="draft-banner" data-mode={mode}>
      <span className={styles.text}>{t.line(stampText(savedAt))}</span>
      <span className={styles.btns}>
        <Button tone="solid" onClick={onResume}>
          {t.resume}
        </Button>
        <Button onClick={onDiscard}>{t.discard}</Button>
      </span>
    </div>
  );
}
