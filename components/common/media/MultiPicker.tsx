"use client";

/**
 * 사진 여러 장 넣기 창(2026-12-16) — 포스팅 본문 · 메모 낱장 · 스티커(보관함 · 캘린더)가 같이 써요.
 * 한 장을 칸에 맞추는 창은 ImagePicker 그대로예요(대표 이미지 · 프로필 · 페어 …).
 *
 * - [파일 고르기]에서 여러 장을 한꺼번에 · 끌어다 놓기도 여러 장 · [앨범에서 고르기]는 누를 때마다 고르기 / 빼기(쪽을 넘겨도 남아요).
 * - 파일은 고르는 순간 **한 장씩 차례로** 올려요(useUploader — 모바일 메모리). 못 올린 것은 까닭만 남고 나머지는 그대로 들어가요.
 * - 고른 차례대로 들어가요. 작은 그림을 누르면 [앞으로] · [뒤로] · [빼기].
 * - max = 더 넣을 수 있는 수. 넘게 고르면 앞에서부터 그만큼만 담고 한 줄로 알려요(조용히 버리지 않아요).
 * - group = "넣는 방법" 고르기를 보일지(포스팅 본문 — 한 장씩 / ‹ › 한 묶음 / 여백 없이 세로로). 두 장부터 나와요.
 * - 붙일 곳(reach)보다 좁게 열린 앨범 사진이 있으면 한 줄로 알려요(D4 3-11).
 */

import { useRef, useState } from "react";
import { Icon } from "@/components/icons/Icon";
import { IMG_TYPES } from "@/lib/config/limits";
import type { Reach } from "@/lib/data/types";
import { refKey, type ImageRef } from "@/lib/media/refs";
import { MULTI, NARROW_LINE, narrowerThan } from "@/lib/text/media";
import { Button } from "../Button";
import { Dialog } from "../Dialog";
import { AlbumPicker } from "./AlbumPicker";
import { PhotoChips } from "./PhotoChips";
import { UploadList } from "./UploadList";
import { useUploader } from "./useUploader";
import styles from "./media.module.css";

/** 여러 장을 넣는 방법: each = 한 장씩 이어서 · group = ‹ ›로 넘겨 보는 묶음 · strip = 여백 없이 세로로(웹툰) */
export type PickHow = "each" | "group" | "strip";
const HOWS = ["each", "group", "strip"] as const;

type Props = {
  open: boolean;
  onClose: () => void;
  title: string;
  /** 지금 더 넣을 수 있는 수 */
  max: number;
  reach?: Reach;
  /** 앨범에서 고르기를 보일지 */
  album?: boolean;
  /** 처음부터 앨범을 펼쳐서 열지([앨범에서 고르기] 단추로 연 때) */
  startAlbum?: boolean;
  /** "한 장씩 / ‹ › 한 묶음 / 여백 없이 세로로" 고르기를 보일지 */
  group?: boolean;
  onPick: (imgs: ImageRef[], how: PickHow) => void;
};

type Picked = { img: ImageRef; reach: Reach };

export function MultiPicker(props: Props) {
  // 열 때마다 처음부터(고르다 만 것이 다음에 남지 않게 — ImagePicker와 같은 생각)
  const [prevOpen, setPrevOpen] = useState(props.open);
  const [gen, setGen] = useState(0);
  if (props.open !== prevOpen) {
    setPrevOpen(props.open);
    if (props.open) setGen((g) => g + 1);
  }
  return <Body key={gen} {...props} />;
}

function Body({ open, onClose, title, max, reach = "all", album = true, startAlbum = false, group = false, onPick }: Props) {
  const [list, setList] = useState<Picked[]>([]);
  const [albumOpen, setAlbumOpen] = useState(album && startAlbum);
  const [how, setHow] = useState<PickHow>("each");
  const [note, setNote] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const up = useUploader((item) => {
    const ref = item.result?.ref;
    if (ref) setList((l) => [...l, { img: ref, reach: "all" }]);
  });
  const n = list.length;
  const room = Math.max(0, max - n);

  const addFiles = (files: FileList | null) => {
    if (!files || files.length === 0 || up.busy) return;
    const all = Array.from(files); // 칸을 비우기 전에 베껴 둬요(비우면 목록도 비어요)
    up.clear();
    setAlbumOpen(false);
    const take = all.slice(0, room);
    setNote(take.length < all.length ? (take.length ? MULTI.cut(take.length) : MULTI.full(max)) : null);
    if (take.length) up.add(take);
  };
  const toggleAlbum = (post: string, r: Reach) => {
    const key = refKey({ album_post: post });
    if (list.some((x) => refKey(x.img) === key)) {
      setNote(null);
      setList((l) => l.filter((x) => refKey(x.img) !== key));
    } else if (room === 0) setNote(MULTI.full(max));
    else {
      setNote(null);
      setList((l) => [...l, { img: { album_post: post }, reach: r }]);
    }
  };
  const narrow = list.map((x) => x.reach).find((r) => r !== "all" && narrowerThan(r, reach));

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      wide
      keepOnOutside={n > 0 || up.busy}
      testId="image-picker"
      footer={
        <>
          <Button onClick={onClose}>취소</Button>
          <Button tone="solid" disabled={n === 0 || up.busy} onClick={() => onPick(list.map((x) => x.img), group && n > 1 ? how : "each")}>
            {MULTI.insert(n)}
          </Button>
        </>
      }
    >
      <div
        className={styles.multi}
        data-over={dragOver ? "1" : "0"}
        onDragOver={(e) => {
          if (Array.from(e.dataTransfer.types).includes("Files")) {
            e.preventDefault();
            setDragOver(true);
          }
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          addFiles(e.dataTransfer.files);
        }}
      >
        <div className={styles.pickRow}>
          <Button onClick={() => fileRef.current?.click()} disabled={up.busy || room === 0}>
            <Icon name="upload" size={18} />
            {MULTI.file}
          </Button>
          {album && (
            <Button aria-expanded={albumOpen} onClick={() => setAlbumOpen((o) => !o)}>
              <Icon name="image" size={18} />
              {MULTI.album}
            </Button>
          )}
          <span className={styles.help}>{MULTI.help}</span>
          <input
            ref={fileRef}
            type="file"
            accept={IMG_TYPES.join(",")}
            multiple
            hidden
            data-testid="picker-file"
            onChange={(e) => {
              addFiles(e.target.files);
              e.target.value = "";
            }}
          />
        </div>

        <UploadList items={up.items} brief testId="picker-upload" />
        {note && (
          <p className={styles.narrow} role="status" data-testid="picker-note">
            <Icon name="info" size={16} />
            {note}
          </p>
        )}

        {albumOpen && <AlbumPicker picked={list.flatMap((x) => ("album_post" in x.img ? [x.img.album_post] : []))} onPick={(p) => toggleAlbum(p.post_id, p.reach)} onClose={() => setAlbumOpen(false)} />}

        {n > 0 ? (
          <>
            <p className={styles.slotMeta}>
              <b data-testid="picker-count">{MULTI.picked(n, max)}</b>
              <span>{MULTI.pickHint}</span>
            </p>
            <PhotoChips imgs={list.map((x) => x.img)} onChange={(order) => setList((l) => order.map((i) => l[i]!))} />
          </>
        ) : (
          !albumOpen && (
            <div className={styles.stageEmpty} data-testid="picker-empty">
              {album ? MULTI.dropAlbum : MULTI.drop}
            </div>
          )
        )}

        {group && n > 1 && (
          <div className={styles.how} role="radiogroup" aria-label={MULTI.how}>
            {HOWS.map((h) => (
              <button key={h} type="button" role="radio" aria-checked={how === h} className={styles.howBtn} onClick={() => setHow(h)}>
                {MULTI[h]}
              </button>
            ))}
          </div>
        )}
        {narrow && narrow !== "all" && (
          <p className={styles.narrow} role="note" data-testid="picker-narrow">
            <Icon name="info" size={16} />
            {NARROW_LINE[narrow]}
          </p>
        )}
      </div>
    </Dialog>
  );
}
