"use client";

/**
 * 그림 넣기 창(D4 3-11 · 시안 5-15 Pair-Edit / 2-5 대표 이미지 / 3-3 앨범 올리기).
 *
 * [파일 고르기] / [앨범에서 고르기] → 칸에 맞추기(확대 · 좌우 · 위아래) → [취소] [넣기]. "원본은 그대로 보관해요"
 * - 칸이 여럿이면(PC 4:3 · 폰 1:1처럼) 탭으로 칸마다 따로 맞춰요(D4 3-11 · D5 15장 E `cover.pc` / `cover.mob`).
 * - 원본 비율 그대로(ratio = null)인 칸은 맞출 것이 없어요(본문 사진 · 추가 그림).
 * - 붙일 곳(reach)보다 좁게 열린 앨범 사진을 고르면 한 줄로 알려요(D4 3-11).
 * - 파일은 고르는 순간 올려요(올리기 줄 · 〈사진이 너무 커요〉). 올린 파일은 글에 붙기 전까지 올린 본인만 봐요(X1-15).
 */

import { useId, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/icons/Icon";
import { CROP, CURSOR_FILE, IMG_TYPES } from "@/lib/config/limits";
import { cursorToPng, looksLikeCursor, type CursorFail } from "@/lib/media/cursorFile";
import type { ImageUrl, Reach } from "@/lib/data/types";
import {
  DEFAULT_CROP,
  refKey,
  type Crop,
  type ImageRef,
} from "@/lib/media/refs";
import { CURSOR_FILE_HELP, NARROW_LINE, narrowerThan, type UploadError } from "@/lib/text/media";
import { Button } from "../Button";
import { Dialog } from "../Dialog";
import { AlbumPicker } from "./AlbumPicker";
import { CropStage } from "./CropStage";
import { UploadList } from "./UploadList";
import { useImageUrl } from "./useImageUrl";
import { useUploader } from "./useUploader";
import styles from "./media.module.css";

/** 맞출 칸 하나 — ratio = 가로 ÷ 세로(null = 원본 비율 그대로) */
export type PickSlot = { key: string; label: string; ratio: number | null };

/** 창이 돌려주는 것: 고른 그림 + 칸마다 맞춘 값 · from = 출처 그림(전신)에서 잘랐음(F10) */
export type PickValue = {
  img: ImageRef;
  crops: Record<string, Crop>;
  from?: boolean;
  /** 윈도우 커서 파일(.cur · .ani)에 적힌 누르는 점(비율 0 ~ 1) — cursor 창에서 그 파일을 골랐을 때만 */
  hot?: [number, number];
};

/** 그림 출처 하나 더(프로필 "게시글 전신에서 자르기" — 8장 F10) — 고르면 그 그림을 가리키고 from: true로 돌려줘요 */
export type PickSource = { label: string; img: ImageRef | null; hint: string };

type Props = {
  open: boolean;
  onClose: () => void;
  /** 창 제목(시안: "메인 페어 그림 넣기" · "흉상 넣기" · "대표 이미지") */
  title: string;
  slots: PickSlot[];
  /** 이미 넣어 둔 그림(바꾸기 · 다시 맞추기) */
  value?: PickValue | null;
  onPick: (v: PickValue) => void;
  /** 붙일 곳이 닿는 사람 — 이보다 좁은 앨범 사진이면 한 줄로 알려요 */
  reach?: Reach;
  /** 앨범에서 고르기를 보일지(앨범 글 자체를 올리는 곳 같은 데서는 끔) */
  album?: boolean;
  zoom?: { min: number; max: number };
  /** 파일 · 앨범 말고 출처 하나 더(F10 — 프로필 흉상 · 다른 버전 동그라미) */
  source?: PickSource;
  /**
   * 커서 그림 칸 — 윈도우 커서 파일(.cur · .ani)도 받아서 이 기기에서 PNG(움직이면 APNG)로 바꾼 뒤 올려요
   * (서버는 그대로 그림만 받아요 · B10 뒤 커서 고침 · 25-B10 기록 9장)
   */
  cursor?: boolean;
};

const CURSOR_FAIL: Record<CursorFail, UploadError> = { not_cursor: "cursor_broken", broken: "cursor_broken", too_big: "cursor_big", unsupported: "cursor_odd" };

const ratioText = (r: number | null) => {
  if (r === null) return "원본 비율 그대로";
  const known: [number, string][] = [
    [4 / 3, "4:3"],
    [1, "1:1"],
    [16 / 9, "16:9"],
    [9 / 16, "9:16"],
    [3 / 4, "3:4"],
    [4 / 5, "4:5"],
    [3 / 5, "3:5"],
    [2 / 1, "2:1"],
  ];
  return known.find(([n]) => Math.abs(n - r) < 0.001)?.[1] ?? r.toFixed(2);
};

export function ImagePicker({
  open,
  onClose,
  title,
  slots,
  value,
  onPick,
  reach = "all",
  album = true,
  zoom = CROP.zoomPct,
  source,
  cursor = false,
}: Props) {
  // 열 때마다 처음부터(고르다 만 것이 다음에 남지 않게) — 닫을 때는 같은 창이 닫혀서 초점이 연 버튼으로 돌아가요
  const [prevOpen, setPrevOpen] = useState(open);
  const [gen, setGen] = useState(0);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) setGen((g) => g + 1);
  }
  return (
    <PickerBody
      key={gen}
      open={open}
      onClose={onClose}
      title={title}
      slots={slots}
      value={value ?? null}
      onPick={onPick}
      reach={reach}
      album={album}
      zoom={zoom}
      source={source}
      cursor={cursor}
    />
  );
}

function PickerBody({
  open,
  onClose,
  title,
  slots,
  value,
  onPick,
  reach,
  album,
  zoom,
  source,
  cursor,
}: Omit<Props, "value"> & {
  value: PickValue | null;
  reach: Reach;
  album: boolean;
  zoom: { min: number; max: number };
  cursor: boolean;
}) {
  // 출처 그림에서 자르는 중인가(처음: 넣어 둔 값이 그랬거나 · 아직 아무 그림도 없고 출처가 있으면 출처부터)
  const [fromSrc, setFromSrc] = useState<boolean>(() =>
    value ? value.from === true : !!source?.img,
  );
  const [img, setImg] = useState<ImageRef | null>(() =>
    value
      ? value.from && source?.img
        ? source.img
        : value.img
      : (source?.img ?? null),
  );
  const [crops, setCrops] = useState<Record<string, Crop>>(() =>
    Object.fromEntries(
      slots.map((s) => [
        s.key,
        value?.crops[s.key] ?? {
          ...DEFAULT_CROP,
          zoom: Math.max(zoom.min, DEFAULT_CROP.zoom),
        },
      ]),
    ),
  );
  const [tab, setTab] = useState(slots[0]?.key ?? "");
  const [albumOpen, setAlbumOpen] = useState(false);
  const [photoReach, setPhotoReach] = useState<Reach>("all");
  const [dragOver, setDragOver] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const tabsId = useId();
  // 커서 파일에 적힌 누르는 점 — 그 파일을 올리는 중이면 pendingHot, 다 올라가면 hot(다른 그림을 고르면 지워요)
  const pendingHot = useRef<[number, number] | null>(null);
  const [hot, setHot] = useState<[number, number] | null>(null);
  const [converting, setConverting] = useState(false);
  const up = useUploader((item) => {
    if (item.result) {
      setHot(pendingHot.current);
      pendingHot.current = null;
      setFromSrc(false);
      setImg(item.result.ref);
      setPhotoReach("all");
      setCrops((c) =>
        Object.fromEntries(
          Object.keys(c).map((k) => [
            k,
            { ...DEFAULT_CROP, zoom: Math.max(zoom.min, DEFAULT_CROP.zoom) },
          ]),
        ),
      );
    }
  });
  const st = useImageUrl(img);
  const slot: PickSlot = slots.find((s) => s.key === tab) ??
    slots[0] ?? { key: "", label: "", ratio: null };
  const changed = useMemo(
    () =>
      (img ? refKey(img) : "") !== (value?.img ? refKey(value.img) : "") ||
      JSON.stringify(crops) !== JSON.stringify(value?.crops ?? {}) ||
      fromSrc !== (value?.from === true),
    [img, crops, value, fromSrc],
  );

  const pickFiles = (list: FileList | null) => {
    if (!list || list.length === 0) return;
    setAlbumOpen(false);
    up.clear();
    const file = list[0]!;
    pendingHot.current = null;
    if (!cursor) {
      up.add([file]);
      return;
    }
    void (async () => {
      const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
      if (!looksLikeCursor(file.name, head)) {
        up.add([file]);
        return;
      }
      // 윈도우 커서 파일 → 이 기기에서 PNG로 바꿔서 보통 그림처럼 올려요
      setConverting(true);
      try {
        const r = file.size > CURSOR_FILE.maxBytes ? ({ ok: false, why: "too_big" } as const) : await cursorToPng(new Uint8Array(await file.arrayBuffer()));
        if (!r.ok) {
          up.fail(file, CURSOR_FAIL[r.why]);
          return;
        }
        pendingHot.current = r.value.hot;
        const name = file.name.replace(/\.(cur|ani)$/i, "") + ".png";
        up.add([new File([r.value.png as BlobPart], name, { type: "image/png" })]);
      } finally {
        setConverting(false);
      }
    })();
  };

  const narrow =
    img &&
    "album_post" in img &&
    narrowerThan(photoReach, reach) &&
    photoReach !== "all"
      ? NARROW_LINE[photoReach]
      : null;

  return (
    <Dialog
      open={open && slots.length > 0}
      onClose={onClose}
      title={title}
      wide
      keepOnOutside={changed}
      testId="image-picker"
      footer={
        <>
          <Button onClick={onClose}>취소</Button>
          <Button
            tone="solid"
            disabled={!img || st.status !== "ok" || up.busy || converting}
            onClick={() =>
              img &&
              onPick({
                img,
                crops,
                ...(source ? { from: fromSrc } : {}),
                ...(cursor && hot ? { hot } : {}),
              })
            }
          >
            넣기
          </Button>
        </>
      }
    >
      {slots.length > 1 && (
        <div
          className={styles.slotTabs}
          role="tablist"
          aria-label="맞출 칸"
          id={tabsId}
        >
          {slots.map((s) => (
            <button
              key={s.key}
              type="button"
              role="tab"
              aria-selected={s.key === slot.key}
              className={styles.slotTab}
              onClick={() => setTab(s.key)}
            >
              {s.label}
            </button>
          ))}
        </div>
      )}
      {source && (
        <>
          <div className={styles.slotTabs} role="group" aria-label="그림 출처">
            <button
              type="button"
              className={styles.slotTab}
              aria-pressed={fromSrc}
              disabled={!source.img}
              onClick={() => {
                setFromSrc(true);
                setImg(source.img);
                setAlbumOpen(false);
              }}
            >
              {source.label}
            </button>
            <button
              type="button"
              className={styles.slotTab}
              aria-pressed={!fromSrc}
              onClick={() => setFromSrc(false)}
            >
              따로 올리기
            </button>
          </div>
          <p className={styles.help}>
            {fromSrc ? source.hint : "이 칸에만 쓰는 그림을 따로 올려요."}
          </p>
        </>
      )}
      {!(source && fromSrc) && (
        <div className={styles.pickRow}>
          <Button onClick={() => fileRef.current?.click()} disabled={up.busy || converting}>
            <Icon name="upload" size={18} />
            파일 고르기
          </Button>
          {album && (
            <Button
              aria-expanded={albumOpen}
              onClick={() => setAlbumOpen((o) => !o)}
            >
              <Icon name="image" size={18} />
              앨범에서 고르기
            </Button>
          )}
          <span className={styles.help}>원본은 그대로 보관해요</span>
          <input
            ref={fileRef}
            type="file"
            accept={(cursor ? [...IMG_TYPES, ...CURSOR_FILE.exts] : IMG_TYPES).join(",")}
            hidden
            data-testid="picker-file"
            onChange={(e) => {
              pickFiles(e.target.files);
              e.target.value = "";
            }}
          />
        </div>
      )}

      {cursor && !(source && fromSrc) && <p className={styles.help}>{CURSOR_FILE_HELP}</p>}
      <UploadList items={up.items} testId="picker-upload" />

      {albumOpen ? (
        <AlbumPicker
          picked={img && "album_post" in img ? img.album_post : null}
          onPick={(p) => {
            setHot(null);
            setFromSrc(false);
            setImg({ album_post: p.post_id });
            setPhotoReach(p.reach);
            setCrops((c) =>
              Object.fromEntries(
                Object.keys(c).map((k) => [
                  k,
                  {
                    ...DEFAULT_CROP,
                    zoom: Math.max(zoom.min, DEFAULT_CROP.zoom),
                  },
                ]),
              ),
            );
            setAlbumOpen(false);
          }}
          onClose={() => setAlbumOpen(false)}
        />
      ) : (
        <div
          className={styles.dropZone}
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
            pickFiles(e.dataTransfer.files);
          }}
        >
          <p className={styles.slotMeta}>
            <b>{slot.label}</b>
            <span>비율 {ratioText(slot.ratio)}</span>
          </p>
          {st.status === "ok" ? (
            <CropStage
              key={`${refKey(img!)}-${slot.key}`}
              image={st.image as ImageUrl}
              ratio={slot.ratio}
              crop={crops[slot.key] ?? DEFAULT_CROP}
              onChange={(c) => setCrops((all) => ({ ...all, [slot.key]: c }))}
              zoom={zoom}
            />
          ) : (
            <div className={styles.stageEmpty} data-testid="picker-empty">
              {st.status === "loading"
                ? "불러오는 중…"
                : st.status === "none"
                  ? "이 그림을 볼 수 없어요 · 다른 그림을 골라 주세요"
                  : "사진을 여기로 끌어다 놓거나 [파일 고르기] · [앨범에서 고르기]를 눌러요"}
            </div>
          )}
          {narrow && (
            <p
              className={styles.narrow}
              role="note"
              data-testid="picker-narrow"
            >
              <Icon name="info" size={16} />
              {narrow}
            </p>
          )}
        </div>
      )}
    </Dialog>
  );
}
