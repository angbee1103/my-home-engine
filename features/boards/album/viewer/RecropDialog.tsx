"use client";

/**
 * [미리보기 영역 다시 고르기](D4 3-11 "올린 뒤에도 크게 보기에서" · 시안 3-1) — 쓴 사람만.
 * 올릴 때와 같은 맞추는 칸(F4 CropStage · 정방형)과 "목록에서는 이렇게" 작은 칸. [저장]하면 문 album_update에 thumb만 보내요.
 */

import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { CropStage } from "@/components/common/media/CropStage";
import { CroppedImage } from "@/components/common/media/CroppedImage";
import { useImageUrl } from "@/components/common/media/useImageUrl";
import { useToast } from "@/components/common/toast/ToastProvider";
import { useSaveGuard } from "@/components/common/toast/useSaveGuard";
import { album_update, type PostDetail } from "@/lib/data";
import { readAlbum } from "@/lib/data/album";
import { useRefreshDoors } from "@/lib/data/useDoor";
import type { Crop } from "@/lib/media/refs";
import { RECROP, VIEWER } from "@/lib/text/album";
import styles from "./viewer.module.css";

export function RecropDialog({ open, photo: p, onClose }: { open: boolean; photo: PostDetail; onClose: () => void }) {
  const toast = useToast();
  const guard = useSaveGuard();
  const refresh = useRefreshDoors();
  const a = readAlbum(p.data);
  const img = useImageUrl(open ? a.img : null);
  const [crop, setCrop] = useState<Crop>(a.thumb);
  const [prevOpen, setPrevOpen] = useState(open);
  const [busy, setBusy] = useState(false);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) setCrop(a.thumb); // 열 때마다 지금 영역부터
  }

  async function save() {
    if (busy) return;
    setBusy(true);
    const res = await guard(() => album_update(p.id, { thumb: crop }));
    setBusy(false);
    if (!res) return;
    if (!res.ok) {
      toast.show(VIEWER.cannot);
      return;
    }
    toast.show(RECROP.saved);
    refresh();
    onClose();
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={RECROP.title}
      wide
      keepOnOutside
      testId="album-recrop"
      footer={
        <>
          <Button onClick={onClose}>{RECROP.cancel}</Button>
          <Button tone="solid" onClick={() => void save()} disabled={busy || img.status !== "ok"}>
            {RECROP.save}
          </Button>
        </>
      }
    >
      <p className={styles.dlgSoft}>{RECROP.note}</p>
      {img.status === "ok" ? (
        <div className={styles.recrop}>
          <div className={styles.recropStage}>
            <CropStage image={img.image} ratio={1} crop={crop} onChange={setCrop} />
          </div>
          <div className={styles.recropPreview}>
            <span className={styles.head}>{RECROP.preview}</span>
            <CroppedImage img={a.img} ratio={1} crop={crop} className={styles.previewBox} />
          </div>
        </div>
      ) : (
        <p className={styles.dlgSoft}>{img.status === "loading" ? VIEWER.loading : VIEWER.cannot}</p>
      )}
    </Dialog>
  );
}
