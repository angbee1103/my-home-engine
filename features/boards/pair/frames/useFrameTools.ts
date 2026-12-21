"use client";

/**
 * 페어틀의 [원본 한 번에 받기] · [이미지로 저장] · [모션 끄기](시안 5-3 · 5-5 · 5-7 · D4 4-4 "읽을 수 있는 사람 누구나").
 *
 * - 원본 받기: 이 페어의 그림을 문 `file_original`로 한 장씩 받아(못 읽는 그림 · 지워진 그림은 문이 안 줘서 빠져요) zip 하나로 묶어요.
 *   그림 수 끝 `PAIR_ZIP_MAX`. 같은 그림은 한 번만.
 * - 이미지로 저장: 지금 보이는 틀을 그림 한 장(PNG)으로(html-to-image · MIT). 위 줄 · 편집 단추 · 창은 빼요(`data-noshot`).
 *   라이브러리는 누를 때만 불러와요(처음 여는 화면을 무겁게 하지 않게).
 * - 모션: 이 화면에서만(새로 열면 다시 켜져요 — 시안과 같음). 기기의 "동작 줄이기"와 홈의 [모션 끄기]는 CSS가 따로 따라요.
 */

import { useState } from "react";
import { useToast } from "@/components/common/toast/ToastProvider";
import { PAIR_ZIP_MAX } from "@/lib/config/limits";
import { file_original } from "@/lib/data";
import { refKey } from "@/lib/media/refs";
import { makeZip, safeZipName, type ZipEntry } from "@/lib/media/zip";
import { FRAME_TOP } from "@/lib/text/pairFrames";
import type { FrameTools, ViewImg } from "./types";

const EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
  "video/mp4": "mp4",
  "video/webm": "webm",
};

function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function useFrameTools(
  title: string,
  images: ViewImg[],
  root: HTMLDivElement | null,
): FrameTools {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [motionOff, setMotionOff] = useState(false);

  async function dl() {
    if (busy) return;
    setBusy(true);
    toast.show(FRAME_TOP.dlBusy);
    try {
      const seen = new Set<string>();
      const entries: ZipEntry[] = [];
      for (const im of images) {
        if (entries.length >= PAIR_ZIP_MAX) break;
        const k = refKey(im.img);
        if (seen.has(k)) continue;
        seen.add(k);
        const res = await file_original(im.img);
        if (!res.ok) continue;
        const r = await fetch(res.data.url);
        if (!r.ok) continue;
        const blob = await r.blob();
        const ext = EXT[blob.type] ?? "png";
        const base = safeZipName(im.label, "그림");
        entries.push({
          name: `${String(entries.length + 1).padStart(2, "0")} ${base}.${ext}`,
          data: new Uint8Array(await blob.arrayBuffer()),
        });
      }
      if (!entries.length) {
        toast.show(FRAME_TOP.dlNone);
        return;
      }
      const zip = makeZip(entries);
      save(
        new Blob([zip.buffer as ArrayBuffer], { type: "application/zip" }),
        `${safeZipName(title, "pair")}.zip`,
      );
      toast.show(FRAME_TOP.dlDone(entries.length));
    } catch {
      toast.show(FRAME_TOP.dlFail);
    } finally {
      setBusy(false);
    }
  }

  async function shot() {
    const node = root;
    if (busy || !node) return;
    setBusy(true);
    toast.show(FRAME_TOP.shotBusy);
    try {
      const { toBlob } = await import("html-to-image");
      const bg = getComputedStyle(node).backgroundColor;
      const blob = await toBlob(node, {
        backgroundColor: bg && bg !== "rgba(0, 0, 0, 0)" ? bg : "#ffffff",
        cacheBust: false,
        filter: (n) =>
          !(n instanceof HTMLElement && n.dataset.noshot !== undefined),
      });
      if (!blob) throw new Error("empty");
      save(blob, `${safeZipName(title, "pair")}.png`);
      toast.show(FRAME_TOP.shotDone);
    } catch {
      toast.show(FRAME_TOP.shotFail);
    } finally {
      setBusy(false);
    }
  }

  return {
    dl: () => void dl(),
    shot: () => void shot(),
    busy,
    motionOff,
    toggleMotion: () => setMotionOff((v) => !v),
  };
}
