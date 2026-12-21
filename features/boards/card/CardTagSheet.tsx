"use client";

/**
 * 편집 모드의 [태그 바꾸기](시안 6-1 "고른 카드의 태그 바꾸기 · [#태그들] [취소]" · D4 4-5).
 * 이 게시판의 태그를 켜고 끄고 [+ 새 태그]로 새 이름도 더해요. 고른 태그로 **바뀌어요**(앨범의 "더하기"와 달라요).
 * 문(card_tags)이 내가 쓴 카드에만 바꾸고, 남의 카드는 몇 명인지만 알려 줘요.
 */

import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { useToast } from "@/components/common/toast/ToastProvider";
import { useSaveGuard } from "@/components/common/toast/useSaveGuard";
import { TAG_MAX } from "@/lib/config/limits";
import { card_tags } from "@/lib/data";
import { TAG_SHEET } from "@/lib/text/card";
import styles from "./card.module.css";

type Props = { ids: string[] | null; tags: string[]; onClose: () => void; onDone: () => void };

export function CardTagSheet({ ids, tags, onClose, onDone }: Props) {
  const toast = useToast();
  const guard = useSaveGuard();
  const [on, setOn] = useState<string[]>([]);
  const [extra, setExtra] = useState<string[]>([]);
  const [text, setText] = useState("");
  const [adding, setAdding] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [prevIds, setPrevIds] = useState(ids);
  if (ids !== prevIds) {
    setPrevIds(ids);
    setOn([]);
    setExtra([]);
    setErr("");
    setAdding(false);
  }
  const all = [...tags, ...extra.filter((t) => !tags.includes(t))];
  const n = ids?.length ?? 0;
  const clean = text.trim().replace(/^#+/, "").trim().slice(0, TAG_MAX.length);

  function addNew() {
    if (!clean) return;
    setExtra((s) => (s.includes(clean) ? s : [...s, clean]));
    setOn((s) => (s.includes(clean) ? s : [...s, clean]));
    setText("");
    setAdding(false);
  }

  async function apply() {
    if (!ids || busy) return;
    setBusy(true);
    const res = await guard(() => card_tags(ids, on));
    setBusy(false);
    if (!res) return;
    if (!res.ok) {
      setErr(res.error === "invalid" && res.fields?.includes("tags") ? TAG_SHEET.tooMany : TAG_SHEET.noneMine);
      return;
    }
    const { changed, skipped } = res.data;
    if (changed === 0) {
      setErr(TAG_SHEET.noneMine);
      return;
    }
    toast.show(skipped ? `${TAG_SHEET.done(changed, on)} · ${TAG_SHEET.skipped(skipped)}` : TAG_SHEET.done(changed, on));
    onDone();
  }

  return (
    <Dialog
      open={!!ids}
      onClose={onClose}
      title={TAG_SHEET.title(n)}
      keepOnOutside={on.length > 0}
      testId="card-tag-sheet"
      footer={
        <>
          <Button onClick={onClose}>{TAG_SHEET.cancel}</Button>
          <Button tone="solid" onClick={apply} disabled={busy}>
            {TAG_SHEET.apply}
          </Button>
        </>
      }
    >
      <div className={styles.picks} role="group" aria-label={TAG_SHEET.title(n)}>
        {all.map((t) => (
          <button
            key={t}
            type="button"
            className={styles.pick}
            aria-pressed={on.includes(t)}
            onClick={() => {
              setErr("");
              setOn((s) => (s.includes(t) ? s.filter((x) => x !== t) : [...s, t]));
            }}
          >
            #{t}
          </button>
        ))}
        {adding ? (
          <span className={styles.newTag}>
            <input
              autoFocus
              value={text}
              maxLength={TAG_MAX.length + 1}
              aria-label={TAG_SHEET.newTagLabel}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  addNew();
                }
              }}
            />
            <Button onClick={addNew} disabled={!clean}>
              {TAG_SHEET.addNew}
            </Button>
          </span>
        ) : (
          <button type="button" className={[styles.pick, styles.pickNew].join(" ")} onClick={() => setAdding(true)}>
            {TAG_SHEET.newTag}
          </button>
        )}
      </div>
      <p className={styles.soft}>{TAG_SHEET.note}</p>
      {err && (
        <p className={styles.err} role="alert">
          {err}
        </p>
      )}
    </Dialog>
  );
}
