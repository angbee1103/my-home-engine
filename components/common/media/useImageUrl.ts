"use client";

/**
 * 그림 한 장의 보기 주소 — 문(file_url)이 권한을 보고 줘요. 못 읽으면 null(그 칸은 빈칸).
 * 자료 열쇠에 보는 사람 판 번호가 들어가서, 사람을 바꾸면 옛 사람의 그림 주소를 다시 쓰지 않아요(X1-80).
 */

import { file_url } from "@/lib/data";
import type { ImageUrl } from "@/lib/data/types";
import { useDoor } from "@/lib/data/useDoor";
import { refKey, type ImageRef } from "@/lib/media/refs";

export type ImageState = { status: "empty" } | { status: "loading" } | { status: "none" } | { status: "ok"; image: ImageUrl };

export function useImageUrl(img: ImageRef | null | undefined): ImageState {
  const key = img ? refKey(img) : "";
  const q = useDoor<ImageUrl>("file_url", [key], () => file_url(img), !!img);
  if (!img) return { status: "empty" };
  if (q.isPending) return { status: "loading" };
  return q.data?.ok ? { status: "ok", image: q.data.data } : { status: "none" };
}
