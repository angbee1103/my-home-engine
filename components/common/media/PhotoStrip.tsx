"use client";

/**
 * 여백 없이 세로로 이어 보는 사진 묶음(포스팅 본문 · 웹툰 · 만화 · 2026-12-16).
 *
 * - 사진마다 비율을 지킨 채 본문 칸의 폭에 꽉 차게(작은 사진은 키워서) · 사진과 사진 사이에는 틈이 없어요.
 *   글 판의 안쪽 여백까지 덮어서 판의 양 끝에 닿아요(판이 여백의 크기를 CSS 변수 --bleed로 알려 줘요 — look.tsx · view.module.css).
 * - 사진은 화면에 가까워질 때 불러와요(loading="lazy" · 크기는 주소와 같이 와서 자리가 미리 잡혀요).
 * - 아주 긴 사진의 보기용 사본이 작게 만들어져 있던 때(2026-12-16 전)에 올린 것은 폭을 채우면 흐려요.
 *   그럴 때만 원본을 한 번 더 받아서 바꿔 끼워요(새로 올린 사진은 사본이 넉넉해서 안 해요).
 * - 누르면 크게 봐요(onOpen). 못 보는 사진은 빈칸이에요.
 */

import { useState } from "react";
import { file_original } from "@/lib/data";
import type { ImageUrl } from "@/lib/data/types";
import { useDoor } from "@/lib/data/useDoor";
import { refKey, type ImageRef } from "@/lib/media/refs";
import { PHOTO_VIEW } from "@/lib/text/media";
import { useImageUrl } from "./useImageUrl";
import styles from "./photoStrip.module.css";

function Cut({ img, no, onOpen }: { img: ImageRef; no: number; onOpen?: (no: number) => void }) {
  const st = useImageUrl(img);
  const [blurry, setBlurry] = useState(false);
  const full = useDoor<ImageUrl>("file_original", [refKey(img)], () => file_original(img), blurry);
  if (st.status !== "ok") return <span className={styles.none} data-state={st.status} aria-hidden="true" />;
  const { url, w, h } = st.image;
  const pic = (
    // eslint-disable-next-line @next/next/no-img-element -- 잠깐 쓰는 주소라 Next 그림 최적화를 쓰지 않아요
    <img
      src={full.data?.ok ? full.data.data.url : url}
      alt=""
      width={w}
      height={h}
      className={styles.pic}
      loading="lazy"
      decoding="async"
      draggable={false}
      onLoad={(e) => {
        const el = e.currentTarget;
        // 사본이 보이는 폭보다 좁고 원본은 그보다 넓을 때만
        if (!blurry && el.naturalWidth < el.clientWidth && el.naturalWidth < w) setBlurry(true);
      }}
    />
  );
  return onOpen ? (
    <button type="button" className={styles.cut} aria-label={PHOTO_VIEW.open(no + 1)} onClick={() => onOpen(no)}>
      {pic}
    </button>
  ) : (
    pic
  );
}

export function PhotoStrip({ imgs, first = 0, onOpen }: { imgs: readonly ImageRef[]; first?: number; onOpen?: (no: number) => void }) {
  return (
    <div className={styles.strip} data-testid="photo-strip" data-count={imgs.length}>
      {imgs.map((img, i) => (
        <Cut key={i} img={img} no={first + i} onOpen={onOpen} />
      ))}
    </div>
  );
}
