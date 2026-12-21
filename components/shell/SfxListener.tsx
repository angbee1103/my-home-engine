"use client";

/**
 * 클릭 효과음 — 버튼 · 링크 · 탭 · 스위치를 누를 때 한 번(D4 6장 · 11장 12번).
 * 글을 치는 칸 · 흐린 버튼 · 끌기에서는 안 나요. 테마의 소리 칸이 "없음"이거나 이 기기에서 껐으면 안 나요.
 * 손가락으로 누르면 pointerdown 뒤 click이 와요 — click 하나에서만 울려 두 번 나지 않게 해요.
 */

import { useEffect, useRef } from "react";
import { useImageUrl } from "@/components/common/media/useImageUrl";
import type { SfxKey } from "@/lib/config/keys";
import type { ImageRef } from "@/lib/media/refs";
import { getDevicePref } from "@/lib/shell/device";
import { isSfxTarget, playSfx, prefetchSfx, SFX_RECORDED } from "@/lib/shell/sfx";

/** sfxFile = 테마의 내 음원(소리가 "내 음원"일 때만 써요 — F20) */
export function SfxListener({ sfx, sfxFile }: { sfx: SfxKey | null; sfxFile?: ImageRef | null }) {
  const ref = useRef(sfx);
  const custom = useImageUrl(sfx === "custom" ? (sfxFile ?? null) : null);
  const customUrl = custom.status === "ok" ? custom.image.url : null;
  const urlRef = useRef(customUrl);
  useEffect(() => {
    ref.current = sfx;
    urlRef.current = customUrl;
    // 파일 소리는 미리 받아 둬요(처음 누를 때 늦지 않게)
    prefetchSfx(sfx === "custom" ? customUrl : sfx ? SFX_RECORDED[sfx] : null);
  }, [sfx, customUrl]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const k = ref.current;
      if (!k || k === "none") return;
      if (getDevicePref("sfxOff")) return;
      if (!isSfxTarget(e.target)) return;
      playSfx(k, undefined, urlRef.current);
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  return null;
}
