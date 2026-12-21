"use client";

/**
 * 편집 모드의 [태그 붙이기] 창(시안 3-1 가운데 창 · 3-2 아래에서 올라오는 창 · D4 4-2).
 * 이 게시판의 태그를 켜고 끄고, [+ 새 태그]로 새 이름도 더해요. "이미 붙은 태그는 그대로 두고 고른 태그만 더해요".
 * 문(album_tag_add)이 내 사진에만 붙이고, 남의 사진은 몇 장인지만 알려 줘요.
 */

import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { useToast } from "@/components/common/toast/ToastProvider";
import { useSaveGuard } from "@/components/common/toast/useSaveGuard";
import { album_tag_add } from "@/lib/data";
import { TAG_SHEET } from "@/lib/text/album";
import { NewTag } from "./NewTag";
import styles from "./album.module.css";

type Props = { ids: string[] | null; tags: string[]; onClose: () => void; onDone: () => void };

export function TagSheet({ ids, tags, onClose, onDone }: Props) {
  const toast = useToast();
  const guard = useSaveGuard();
  const [on, setOn] = useState<string[]>([]);
  const [extra, setExtra] = useState<string[]>([]);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [prevIds, setPrevIds] = useState(ids);
  if (ids !== prevIds) {
    setPrevIds(ids);
    setOn([]);
    setExtra([]);
    setErr("");
  }
  const all = [...tags, ...extra.filter((t) => !tags.includes(t))];
  const n = ids?.length ?? 0;

  async function apply() {
    if (!ids || busy) return;
    if (on.length === 0) {
      setErr(TAG_SHEET.noneChosen);
      return;
    }
    setBusy(true);
    const res = await guard(() => album_tag_add(ids, on));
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
      testId="album-tag-sheet"
      footer={
        <>
          <Button onClick={onClose}>{TAG_SHEET.cancel}</Button>
          <Button tone="solid" onClick={apply} disabled={busy}>
            {TAG_SHEET.apply}
          </Button>
        </>
      }
    >
      <div className={styles.tagPicks} role="group" aria-label={TAG_SHEET.title(n)}>
        {all.map((t) => (
          <button
            key={t}
            type="button"
            className={styles.tagPick}
            aria-pressed={on.includes(t)}
            onClick={() => {
              setErr("");
              setOn((s) => (s.includes(t) ? s.filter((x) => x !== t) : [...s, t]));
            }}
          >
            #{t}
          </button>
        ))}
        <NewTag
          known={all}
          onAdd={(t) => {
            setErr("");
            setExtra((s) => (s.includes(t) ? s : [...s, t]));
            setOn((s) => (s.includes(t) ? s : [...s, t]));
          }}
        />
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
