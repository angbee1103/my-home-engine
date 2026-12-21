"use client";

/**
 * 영상 파일(확정 2026-12-03 — 메신저 대화형의 사진 · 동영상 칸 · 포스팅 본문의 영상 줄이 같이 써요).
 * - 올리기: mp4 · webm만 · 한 개 UPLOAD_MAX.videoBytes(30MB) · 길이 UPLOAD_MAX.videoSec(1분)까지.
 *   길이는 브라우저가 먼저 보고(올리기 전에 알려 주려고), 진짜 서버가 한 번 더 봐요(D8 3-2 — 백엔드 때).
 *   올리는 자리에는 늘 "영상에는 찍은 곳 정보가 남을 수 있어요"를 보여 줘요(지울 수 있는지는 백엔드 실험 V2-13).
 * - 틀기: 소리 · 저절로 틀기 없이 controls만(누른 사람만 틀어요). 주소는 볼 때마다 문이 권한을 보고 줘요.
 */

import { MB, UPLOAD_MAX } from "@/lib/config/limits";
import { put_file, upload_begin, upload_finish } from "@/lib/data";
import type { ImageRef } from "@/lib/media/refs";
import { videoMimeOf } from "@/lib/media/sniff";
import { VIDEO } from "@/lib/text/media";
import { useImageUrl } from "./useImageUrl";
import styles from "./media.module.css";

/** 영상 파일의 길이(초) — 못 읽으면 null */
function durationOf(file: File): Promise<number | null> {
  return new Promise((done) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement("video");
    v.preload = "metadata";
    v.muted = true;
    const end = (n: number | null) => {
      URL.revokeObjectURL(url);
      v.removeAttribute("src");
      done(n);
    };
    v.onloadedmetadata = () => end(Number.isFinite(v.duration) ? v.duration : null);
    v.onerror = () => end(null);
    v.src = url;
  });
}

/** 영상 하나 올리기 — 됐으면 파일 표, 아니면 알려 줄 글(err) */
export async function uploadVideo(file: File): Promise<{ ref: ImageRef; w: number; h: number } | { err: string }> {
  const type = videoMimeOf(file.type, file.name);
  if (!type) return { err: VIDEO.badFile };
  if (file.size > UPLOAD_MAX.videoBytes) return { err: VIDEO.tooBig(Math.round(UPLOAD_MAX.videoBytes / MB)) };
  const sec = await durationOf(file);
  if (sec === null) return { err: VIDEO.badFile };
  if (sec > UPLOAD_MAX.videoSec + 0.5) return { err: VIDEO.tooLong(Math.round(UPLOAD_MAX.videoSec / 60)) };
  const t = await upload_begin({ name: file.name, type, bytes: file.size, kind: "video" });
  if (!t.ok) return { err: t.error === "blocked" ? VIDEO.tooBig(Math.round(UPLOAD_MAX.videoBytes / MB)) : VIDEO.badFile };
  const put = await put_file(t.data.put_url, file);
  if (!put.ok) return { err: VIDEO.fail };
  const fin = await upload_finish(t.data.upload_id);
  if (!fin.ok) return { err: VIDEO.badFile };
  return { ref: fin.data.ref, w: fin.data.w, h: fin.data.h };
}

/** 받는 파일(파일 고르기 창의 accept) */
export const VIDEO_ACCEPT = "video/mp4,video/webm,.mp4,.webm";

/** 올리는 자리의 안내 한 줄(형식 · 크기 · 길이 · 찍은 곳 정보) */
export const videoNote = () => VIDEO.note(Math.round(UPLOAD_MAX.videoBytes / MB), Math.round(UPLOAD_MAX.videoSec / 60));

/** 영상 틀기 칸(controls · 저절로 틀지 않음 · 못 보면 안내) */
export function VideoPlayer({ file, label, className }: { file: ImageRef | null; label: string; className?: string }) {
  const st = useImageUrl(file);
  if (st.status === "ok")
    return <video className={[styles.videoPlayer, className].filter(Boolean).join(" ")} src={st.image.url} controls playsInline preload="metadata" aria-label={label} />;
  return <p className={styles.videoNone}>{st.status === "loading" ? VIDEO.loading : VIDEO.none}</p>;
}
