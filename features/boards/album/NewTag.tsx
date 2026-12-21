"use client";

/**
 * [+ 새 태그](시안 3-1 · 3-3 · 3-4의 점선 버튼) — 누르면 그 자리가 이름 칸 + [더하기]로 바뀌어요.
 * 이름은 TAG_MAX.length까지 · 앞의 # 은 떼요(문이 한 번 더 봐요 — checkTags). Enter로도 더해요.
 */

import { useState } from "react";
import { TAG_MAX } from "@/lib/config/limits";
import { TAG_SHEET } from "@/lib/text/album";
import styles from "./album.module.css";

export function NewTag({ onAdd, label = TAG_SHEET.newTag }: { known?: string[]; onAdd: (tag: string) => void; label?: string }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const clean = text.trim().replace(/^#+/, "").trim();

  const add = () => {
    if (!clean) return;
    onAdd(clean);
    setText("");
    setOpen(false);
  };

  if (!open) {
    return (
      <button type="button" className={[styles.tagPick, styles.tagNew].join(" ")} onClick={() => setOpen(true)}>
        {label}
      </button>
    );
  }
  return (
    <span className={styles.newTag}>
      <input
        autoFocus
        className={styles.newTagInput}
        value={text}
        maxLength={TAG_MAX.length + 1}
        aria-label={TAG_SHEET.newTagLabel}
        placeholder="#"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.nativeEvent.isComposing) {
            e.preventDefault();
            add();
          } else if (e.key === "Escape") {
            e.preventDefault(); // 창 전체가 닫히지 않게 이 칸만 접어요
            e.stopPropagation();
            setOpen(false);
          }
        }}
      />
      <button type="button" className={styles.tagPick} onClick={add} disabled={!clean}>
        {TAG_SHEET.addNew}
      </button>
    </span>
  );
}
