"use client";
/** 말풍선 안에서 글 고치기(시안 10-9 edbox) — Esc 그만두기 · PC는 Enter 저장(Shift+Enter 줄바꿈) · 폰은 버튼. 한글을 조합하는 중의 Enter로는 저장하지 않아요 */
import { useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/common/Button";
import { tooLong } from "@/lib/world/play";
import { PT } from "@/lib/world/textPlay";
import lines from "./lines.module.css";

type Props = { text: string; /** 글을 비워도 되나(사진이 있는 글) */ empty: boolean; narrow: boolean; onCancel: () => void; onSave: (text: string) => Promise<boolean> };

export function EditBox({ text, empty, narrow, onCancel, onSave }: Props) {
  const [t, setT] = useState(text);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);
  const bad = tooLong(t) ? PT.tooLong : !t.trim() && !empty ? PT.editEmpty : "";
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + 3}px`;
  }, [t]);
  useLayoutEffect(() => {
    const el = ref.current;
    el?.focus({ preventScroll: true });
    el?.setSelectionRange(el.value.length, el.value.length);
  }, []);
  const save = async () => {
    if (bad || busy) return;
    if (t === text) return onCancel();
    setBusy(true);
    if (!(await onSave(t.replace(/\s+$/, "")))) setBusy(false);
  };
  return (
    <div className={lines.edit} data-testid="edit-box">
      <textarea
        ref={ref}
        rows={1}
        value={t}
        aria-label={PT.editBox}
        aria-invalid={bad ? true : undefined}
        onChange={(e) => setT(e.target.value)}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing || e.keyCode === 229) return;
          if (e.key === "Escape") {
            e.stopPropagation();
            onCancel();
          } else if (e.key === "Enter" && !e.shiftKey && !narrow && !window.matchMedia("(pointer: coarse)").matches) {
            e.preventDefault();
            void save();
          }
        }}
        data-testid="edit-text"
      />
      {bad ? (
        <p role="alert" className={lines.bad}>
          {bad}
        </p>
      ) : null}
      <div>
        <Button tone="solid" disabled={!!bad || busy} onClick={() => void save()} data-testid="edit-save">
          {PT.editSave}
        </Button>
        <Button onClick={onCancel}>{PT.cancel}</Button>
      </div>
    </div>
  );
}
