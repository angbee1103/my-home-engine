/**
 * 고른 그림 여러 장을 스티커 보관함에 차례로 넣기(2026-12-16) — 보관함 위젯 · 설정 › 스티커 · 캘린더 › 스티커가 같이 써요.
 * 하나씩 차례로 넣어야 고른 차례대로 놓여요. 안 들어간 것이 있으면 거기까지 넣은 수와 까닭을 돌려줘요(꽉 찼거나 저장이 안 되면 그 뒤는 그만둬요).
 */

import { sticker_add } from "@/lib/data";
import type { ImageRef } from "@/lib/media/refs";

export type AddedStickers = { ids: string[]; fail: "full" | "image" | "save" | null };

export async function addStickers(themeId: string | null, imgs: readonly ImageRef[]): Promise<AddedStickers> {
  const ids: string[] = [];
  let fail: AddedStickers["fail"] = null;
  for (const img of imgs) {
    const r = await sticker_add(themeId, img).catch(() => null);
    if (r?.ok) {
      ids.push(r.data.id);
      continue;
    }
    fail = r && !r.ok && r.error === "blocked" ? "full" : r && !r.ok && r.error === "invalid" ? "image" : "save";
    if (fail !== "image") break; // 그림 하나가 틀린 것은 건너뛰고 나머지를 넣어요
  }
  return { ids, fail };
}
