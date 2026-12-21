"use client";

/**
 * 앨범에서 고르기(D4 3-11 · 시안 8-5 D-day "앨범 사진을 눌러서 넣어요" · 5-15 "앨범에서 고르기").
 * **내가 읽을 수 있는 앨범 사진만** 나와요(문 list_album_photos가 걸러 줘요 — 잠긴 글 · 남의 비공개 사진은 안 옴).
 * 여러 장 고르기(picked에 목록): 누를 때마다 고르기 / 빼기 — 쪽을 넘겨도 고른 것이 남아요(MultiPicker).
 * 고른 사진은 복사하지 않고 그 앨범 글을 가리켜요.
 */

import { useState } from "react";
import { Icon } from "@/components/icons/Icon";
import { list_album_photos } from "@/lib/data";
import type { AlbumPhoto, AlbumPhotoPage } from "@/lib/data/types";
import { useDoor } from "@/lib/data/useDoor";
import { Button } from "../Button";
import styles from "./media.module.css";

function useDevice(): "pc" | "mobile" {
  try {
    return typeof window !== "undefined" && window.matchMedia("(max-width: 640px)").matches ? "mobile" : "pc";
  } catch {
    return "pc";
  }
}

type Props = {
  picked: string | null | readonly string[];
  onPick: (photo: AlbumPhoto) => void;
  onClose: () => void;
};

export function AlbumPicker({ picked, onPick, onClose }: Props) {
  const [page, setPage] = useState(1);
  const device = useDevice();
  const q = useDoor<AlbumPhotoPage>("list_album_photos", [page, device], () => list_album_photos({ page, device }));
  const data = q.data?.ok ? q.data.data : null;
  const isOn = (id: string) => (typeof picked === "string" || picked === null ? picked === id : picked.includes(id));

  return (
    <section className={styles.album} aria-label="앨범에서 고르기" data-testid="album-picker">
      <div className={styles.albumHead}>
        <p className={styles.help}>앨범 사진을 눌러서 넣어요</p>
        <Button tone="text" onClick={onClose}>
          앨범 닫기
        </Button>
      </div>
      {q.isPending ? (
        <p className={styles.help}>불러오는 중…</p>
      ) : !data || data.total === 0 ? (
        <p className={styles.help} data-testid="album-empty">
          고를 수 있는 앨범 사진이 없어요.
        </p>
      ) : (
        <>
          <div className={styles.albumGrid}>
            {data.rows.map((p) => (
              <button
                key={p.post_id}
                type="button"
                className={styles.albumItem}
                aria-pressed={isOn(p.post_id)}
                aria-label={`${p.title} 고르기`}
                onClick={() => onPick(p)}
                style={{ backgroundImage: `url("${p.url.replace(/"/g, "%22")}")` }}
              />
            ))}
          </div>
          {data.pages > 1 && (
            <nav className={styles.albumPager} aria-label="앨범 쪽">
              <button type="button" className={styles.iconBtn} aria-label="앞 쪽" disabled={data.page <= 1} onClick={() => setPage((n) => Math.max(1, n - 1))}>
                <Icon name="chevronLeft" />
              </button>
              <span>
                {data.page} / {data.pages}
              </span>
              <button type="button" className={styles.iconBtn} aria-label="다음 쪽" disabled={data.page >= data.pages} onClick={() => setPage((n) => n + 1)}>
                <Icon name="chevronRight" />
              </button>
            </nav>
          )}
        </>
      )}
    </section>
  );
}
