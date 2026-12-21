"use client";

/**
 * 새 페어 만들기 창(시안 5-1 · 5-2 · D4 4-4) — 페어 이름 + 페어틀 테마(나중에 바꿔도 돼요) → [만들고 채우러 가기].
 * 누르는 순간 목록에 생기고(쓰던 글이 아님) 페어 바로 편집(5-15)으로 들어가요. 처음 공개 범위는 게시판의 가장 넓은 범위(D4 3-5).
 */

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { useSaveGuard } from "@/components/common/toast/useSaveGuard";
import { PAIR_FRAMES } from "@/lib/config/keys";
import { TITLE_MAX } from "@/lib/config/limits";
import { pair_create, type BoardItem } from "@/lib/data";
import type { PairFrame } from "@/lib/data/pair";
import { ROUTES } from "@/lib/routes";
import { FRAME_NAME, NEW } from "@/lib/text/pair";
import styles from "./pair.module.css";

export function PairNewDialog({ open, onClose, board }: { open: boolean; onClose: () => void; board: BoardItem }) {
  const router = useRouter();
  const guard = useSaveGuard();
  const [name, setName] = useState("");
  const [frame, setFrame] = useState<PairFrame>("full");
  const [err, setErr] = useState(false);
  const [busy, setBusy] = useState(false);

  async function go() {
    if (!name.trim()) {
      setErr(true);
      return;
    }
    setBusy(true);
    const res = await guard(() => pair_create(board.id, { title: name, frame }));
    setBusy(false);
    if (!res) return;
    if (!res.ok) {
      setErr(true);
      return;
    }
    onClose();
    setName("");
    setFrame("full");
    router.push(ROUTES.edit(board.id, res.data.id));
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={NEW.title}
      testId="pair-new"
      footer={
        <>
          <Button onClick={onClose}>{NEW.cancel}</Button>
          <Button tone="solid" onClick={() => void go()} disabled={busy}>
            {NEW.go}
          </Button>
        </>
      }
    >
      <label className={styles.newField}>
        {NEW.name}
        <input
          value={name}
          maxLength={TITLE_MAX}
          placeholder={NEW.namePh}
          aria-invalid={err || undefined}
          aria-describedby={err ? "pair-new-err" : undefined}
          onChange={(e) => {
            setName(e.target.value);
            setErr(false);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void go();
            }
          }}
        />
      </label>
      {err && (
        <p id="pair-new-err" className={styles.err}>
          {NEW.needName}
        </p>
      )}
      <div className={styles.newField} role="group" aria-label={NEW.frame}>
        {NEW.frame}
        <div className={styles.frames}>
          {PAIR_FRAMES.map((f) => (
            <button key={f} type="button" className={styles.frameBtn} aria-pressed={frame === f} onClick={() => setFrame(f)}>
              {FRAME_NAME[f]}
            </button>
          ))}
        </div>
      </div>
      <p className={styles.soft}>{NEW.note}</p>
    </Dialog>
  );
}
