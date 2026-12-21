"use client";

/**
 * 메신저 대화형 사진 · 동영상 칸의 영상(확정 2026-12-03 — V1 게시판 기능이라 지금 만들어요).
 * - 올리기 · 틀기는 공용 부품(components/common/media/video.tsx — 포스팅 본문도 같이 씀).
 * - 칸: 첫 장면(소리 없음 · 저절로 틀지 않음) + 재생 표시. 누르면 창에서 틀어요(controls · 저절로 틀지 않음).
 */

import { useRef, useState } from "react";
import { Dialog } from "@/components/common/Dialog";
import { useImageUrl } from "@/components/common/media/useImageUrl";
import { uploadVideo, VIDEO_ACCEPT, VideoPlayer, videoNote } from "@/components/common/media/video";
import { Icon } from "@/components/icons/Icon";
import type { ImageRef } from "@/lib/media/refs";
import { VIDEO } from "@/lib/text/media";
import styles from "./chat.module.css";

/** [+ 동영상] 단추 + 찍은 곳 정보 알림(편집 중에만) */
export function VideoAdd({ onAdd, busyText }: { onAdd: (ref: ImageRef) => void; busyText?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function pick(file: File | undefined) {
    if (!file) return;
    setErr(null);
    setBusy(true);
    try {
      const r = await uploadVideo(file);
      if ("err" in r) setErr(r.err);
      else onAdd(r.ref);
    } catch {
      setErr(VIDEO.fail);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }
  return (
    <>
      <button type="button" className={styles.videoAdd} onClick={() => input.current?.click()} disabled={busy} data-testid="frame-chat-video-add">
        {busy ? (busyText ?? VIDEO.busy) : VIDEO.add}
      </button>
      <input ref={input} type="file" hidden accept={VIDEO_ACCEPT} onChange={(e) => void pick(e.target.files?.[0])} data-testid="frame-chat-video-input" />
      <p className={styles.videoNote} role={err ? "alert" : undefined}>
        {err ?? videoNote()}
      </p>
    </>
  );
}

/** 사진 · 동영상 칸의 영상 하나(첫 장면 + 재생 표시 — 누르면 창에서 틀어요) */
export function VideoTile({ img, label, onOpen }: { img: ImageRef; label: string; onOpen: () => void }) {
  const st = useImageUrl(img);
  return (
    <button type="button" className={styles.videoTile} aria-label={VIDEO.play(label)} onClick={onOpen} data-testid="frame-chat-video">
      {st.status === "ok" && <video src={st.image.url} muted playsInline preload="metadata" tabIndex={-1} aria-hidden="true" />}
      <span className={styles.videoMark} aria-hidden="true">
        <Icon name="play" size={16} />
      </span>
    </button>
  );
}

/** 영상 보기 창(controls · 저절로 틀지 않음) */
export function VideoDialog({ img, label, onClose }: { img: ImageRef | null; label: string; onClose: () => void }) {
  return (
    <Dialog open={!!img} onClose={onClose} title={label} wide testId="frame-chat-video-view">
      {img && <VideoPlayer file={img} label={label} />}
    </Dialog>
  );
}
