"use client";

/**
 * 캘린더 스티커 한 장(F17 ② · 시안 8-7) — 기본 스티커 다섯 개는 엔진이 그리는 선 그림(포인트 색을 따라가요 · D5 11장 6번),
 * 내 스티커("u:<번호>")는 스티커 보관함의 그림(공개 통 · 앨범 글이면 읽을 수 있는 사람에게만 — 문이 걸러 줘요).
 */

import { useImageUrl } from "@/components/common/media/useImageUrl";
import type { StickerItem } from "@/lib/data/types";

const PATHS: Record<string, { box: string; d: string[]; fill: boolean; w?: number }> = {
  ring: { box: "0 0 40 40", d: ["M21 5.5c8.6.3 14.6 6.4 14.3 14.3-.3 8.6-7.6 15-16.5 14.6C10 34 4.6 27.6 5 19.4 5.4 11.2 12 5 20.6 5.2 26 5.4 30 7.6 32 10"], fill: false, w: 2.2 },
  star: { box: "0 0 24 24", d: ["M12 3.2l2.6 5.5 6 .7-4.4 4.1 1.2 5.9L12 16.5l-5.4 2.9 1.2-5.9-4.4-4.1 6-.7z"], fill: false, w: 1.7 },
  heart: { box: "0 0 24 24", d: ["M12 19.5S4 14.6 4 9.1C4 6.7 5.8 5 8 5c1.7 0 3.1.9 4 2.2C12.9 5.9 14.3 5 16 5c2.2 0 4 1.7 4 4.1 0 5.5-8 10.4-8 10.4z"], fill: true },
  check: { box: "0 0 24 24", d: ["M4.5 12.8l4.6 4.6L19.5 6.6"], fill: false, w: 2.4 },
  spark: { box: "0 0 24 24", d: ["M12 2.5c.7 5 2.5 6.8 7.5 7.5-5 .7-6.8 2.5-7.5 7.5-.7-5-2.5-6.8-7.5-7.5 5-.7 6.8-2.5 7.5-7.5z", "M19 15.5c.3 2 1 2.7 3 3-2 .3-2.7 1-3 3-.3-2-1-2.7-3-3 2-.3 2.7-1 3-3z"], fill: true },
};

/** 기본 스티커 그림 */
export function BaseSticker({ name }: { name: string }) {
  const p = PATHS[name];
  if (!p) return null;
  return (
    <svg viewBox={p.box} aria-hidden="true" width="100%" height="100%" style={{ display: "block" }}>
      {p.d.map((d) => (
        <path key={d} d={d} fill={p.fill ? "currentColor" : "none"} stroke={p.fill ? undefined : "currentColor"} strokeWidth={p.w} strokeLinecap="round" strokeLinejoin="round" />
      ))}
    </svg>
  );
}

/** 내 스티커 그림(보관함) */
export function MineSticker({ item }: { item: StickerItem }) {
  const st = useImageUrl(item.img);
  const url = st.status === "ok" ? st.image.url : null;
  if (!url) return null;
  return <span aria-hidden="true" style={{ display: "block", width: "100%", height: "100%", backgroundImage: `url(${JSON.stringify(url)})`, backgroundSize: "contain", backgroundRepeat: "no-repeat", backgroundPosition: "center" }} />;
}

/** 이름("ring" · "u:<번호>")으로 그리기 — 보관함에 없는(못 읽는) 내 스티커는 안 그려요 */
export function StickerGlyph({ sticker, mine }: { sticker: string; mine: readonly StickerItem[] }) {
  if (sticker.startsWith("u:")) {
    const it = mine.find((s) => `u:${s.id}` === sticker);
    return it ? <MineSticker item={it} /> : null;
  }
  return <BaseSticker name={sticker} />;
}
