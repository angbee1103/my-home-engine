"use client";

/**
 * 미니갤러리 · 설정 › 사진 탭 · 글자 탭(F17 · 시안 8-3 오른쪽 "사진" · "글자" 탭).
 *
 * 사진 가져오기: 앨범 게시판 통째로 연동(게시판 · 태그 · 순서 · 최대 몇 장 — 앨범에 올리면 저절로 들어옴) /
 * 골라 넣기(공통 그림 넣기 창 — 파일 · 앨범에서 고르기 · 사진마다 글 · 순서 · 빼기 ·
 * 작은 그림을 누르면 다른 사진으로 바꾸기 · [보이는 부분 맞추기] 꽉 채우기 / 전체 보이기 · 확대 · 좌우 · 위아래 — 확인 23-F17b 6장).
 * 보안 확인 칸 채우기 · 오른쪽 위 네모 · 사진을 누르면(크게 보기 / 앨범 글로 이동).
 * 글자 탭: 이 레이아웃에서 쓰는 글자(시안의 "글자" 탭 — 위젯 안에서도 바로 고쳐요).
 */

import { useState } from "react";
import { useDelete } from "@/components/common/delete/DeleteProvider";
import { list_boards } from "@/lib/data";
import type { BoardItem } from "@/lib/data/types";
import { useDoor } from "@/lib/data/useDoor";
import { WIDGET_CFG_LIMITS } from "@/lib/config/limits";
import { GALLERY, W_COMMON } from "@/lib/text/widgetContent";
import { DECO_RANGE } from "@/lib/config/limits";
import { cleanTag, GALLERY_NUMS, GALLERY_ORDS, GALLERY_TX_0, MINE_LOOK_0, readGallery, type Fit, type GalleryCfg, type GalleryMine, type GalleryTxKey } from "@/lib/widgets/content";
import type { WidgetBodyProps } from "../registry";
import { useCfg } from "../content/useCfg";
import { Hint, moved, PickButton, PickThumb, Range, RowTools, Sec, Seg } from "../content/Fields";
import { WidgetPic } from "../content/WidgetPic";
import styles from "../content/content.module.css";

export function GalleryContent({ widget: w }: WidgetBodyProps) {
  const c = useCfg<GalleryCfg>(w, readGallery);
  const cfg = c.cfg;
  return (
    <div data-testid="gallery-content">
      <Seg
        label={GALLERY.srcTitle}
        value={cfg.src}
        options={[["album", GALLERY.srcAlbum], ["mine", GALLERY.srcMine]] as const}
        onPick={(v) => c.set((x) => ({ ...x, src: v }), true)}
      />
      {cfg.src === "album" ? <AlbumSrc c={c} shown={w.view?.photos?.length ?? 0} /> : <MineSrc c={c} />}
      <Seg label={GALLERY.capMode} value={cfg.cap_mode} options={[["split", GALLERY.capModes.split], ["nine", GALLERY.capModes.nine]] as const} onPick={(v) => c.set((x) => ({ ...x, cap_mode: v }), true)} />
      <Seg label={GALLERY.capIcon} value={cfg.cap_icon} options={[["person", GALLERY.capIcons.person], ["photo", GALLERY.capIcons.photo]] as const} onPick={(v) => c.set((x) => ({ ...x, cap_icon: v }), true)} />
      <Seg label={GALLERY.tap} value={cfg.tap} options={[["big", GALLERY.taps.big], ["post", GALLERY.taps.post]] as const} onPick={(v) => c.set((x) => ({ ...x, tap: v }), true)} />
    </div>
  );
}

function AlbumSrc({ c, shown }: { c: ReturnType<typeof useCfg<GalleryCfg>>; shown: number }) {
  const q = useDoor<BoardItem[]>("list_boards", [], list_boards);
  const boards = (q.data?.ok ? q.data.data : []).filter((b) => b.t === "board" && b.kind === "album");
  const cfg = c.cfg;
  const [tag, setTag] = useState(cfg.tag ? `#${cfg.tag}` : "");
  const tagBad = cleanTag(tag) === null;
  // 아직 안 골랐으면 첫 앨범 게시판이 보여요(문이 그렇게 골라 줘요)
  const cur = cfg.board && boards.some((b) => b.id === cfg.board) ? cfg.board : (boards[0]?.id ?? null);
  return (
    <>
      {boards.length === 0 ? (
        <Hint>{GALLERY.noBoard}</Hint>
      ) : (
        <Seg label={GALLERY.board} value={cur ?? ""} options={boards.map((b) => [b.id, b.name] as const)} onPick={(v) => c.set((x) => ({ ...x, board: v }), true)} />
      )}
      <Sec>{GALLERY.tag}</Sec>
      <input
        className={styles.text}
        value={tag}
        placeholder={GALLERY.tagPh}
        aria-label={GALLERY.tag}
        aria-invalid={tagBad || undefined}
        maxLength={WIDGET_CFG_LIMITS.tag + 1}
        onChange={(e) => {
          setTag(e.target.value);
          const t = cleanTag(e.target.value);
          if (t !== null) c.set((x) => ({ ...x, tag: t }));
        }}
      />
      {tagBad && <Hint bad>{GALLERY.tagBad}</Hint>}
      <Seg label={GALLERY.ord} value={cfg.ord} options={GALLERY_ORDS.map((o) => [o, GALLERY.ords[o]] as const)} onPick={(v) => c.set((x) => ({ ...x, ord: v }), true)} />
      <Seg label={GALLERY.num} value={cfg.num} options={GALLERY_NUMS.map((n) => [n, GALLERY.numL(n)] as const)} onPick={(v) => c.set((x) => ({ ...x, num: v }), true)} />
      {cur && <Hint>{GALLERY.albumNote(shown)}</Hint>}
    </>
  );
}

const GZ = DECO_RANGE.gallery.zoomPct;

function MineSrc({ c }: { c: ReturnType<typeof useCfg<GalleryCfg>> }) {
  const del = useDelete();
  const [open, setOpen] = useState<number | null>(null);
  const mine = c.cfg.mine;
  const full = mine.length >= WIDGET_CFG_LIMITS.mine;
  const put = (i: number, patch: Partial<GalleryMine>, now = false) => c.set((x) => ({ ...x, mine: x.mine.map((q, j) => (j === i ? { ...q, ...patch } : q)) }), now);
  return (
    <>
      <div className={styles.btns}>
        <PickButton label={W_COMMON.addPhoto} title={GALLERY.pickTitle} tone="solid" disabled={full} onPick={(img) => c.set((x) => ({ ...x, mine: [...x.mine, { img, cap: "", ...MINE_LOOK_0 }] }), true)} />
      </div>
      {full && <Hint>{GALLERY.full(WIDGET_CFG_LIMITS.mine)}</Hint>}
      {mine.length === 0 ? (
        <Hint>{GALLERY.mineEmpty}</Hint>
      ) : (
        <ol className={styles.list}>
          {mine.map((m, i) => (
            <li key={`${i}-${"file" in m.img ? m.img.file : m.img.album_post}`} className={styles.item} data-on={open === i ? "1" : undefined}>
              <div className={styles.itemHead}>
                <PickThumb className={styles.thumb} label={W_COMMON.swapAria(i + 1)} title={W_COMMON.swapTitle(i + 1)} onPick={(img) => put(i, { img, zoom: MINE_LOOK_0.zoom, x: MINE_LOOK_0.x, y: MINE_LOOK_0.y }, true)}>
                  <WidgetPic img={m.img} fit={m.fit} zoom={m.zoom} x={m.x} y={m.y} empty={i + 1} />
                </PickThumb>
                <input
                  className={styles.text}
                  value={m.cap}
                  maxLength={WIDGET_CFG_LIMITS.cap}
                  placeholder={W_COMMON.capPh}
                  aria-label={W_COMMON.capAria(i + 1)}
                  onChange={(e) => put(i, { cap: e.target.value })}
                />
                <RowTools
                  upLabel={W_COMMON.up}
                  downLabel={W_COMMON.down}
                  removeLabel={W_COMMON.remove}
                  onUp={i > 0 ? () => c.set((x) => ({ ...x, mine: moved(x.mine, i, -1) })) : undefined}
                  onDown={i < mine.length - 1 ? () => c.set((x) => ({ ...x, mine: moved(x.mine, i, 1) })) : undefined}
                  onRemove={(el) => {
                    const after = { ...c.cfg, mine: c.cfg.mine.filter((_, j) => j !== i) };
                    del.ask({
                      kind: "soft",
                      verb: "빼기",
                      anchor: el,
                      question: W_COMMON.photoRemoveQ,
                      doneText: W_COMMON.photoRemoved,
                      hide: () => c.preview(after),
                      unhide: () => c.preview(null),
                      commit: async () => ((await c.commit(after)) ? { ok: true, data: null } : { ok: false, error: "invalid" }),
                    });
                  }}
                />
              </div>
              <button type="button" className={styles.more} aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}>
                {open === i ? W_COMMON.fitClose : W_COMMON.fitOpen}
              </button>
              {open === i && (
                <div className={styles.detail} data-testid="gallery-fit">
                  <Seg<Fit> label={W_COMMON.fitCover + " / " + W_COMMON.fitContain} value={m.fit} options={[["cover", W_COMMON.fitCover], ["contain", W_COMMON.fitContain]]} onPick={(v) => put(i, { fit: v }, true)} />
                  <Range label={W_COMMON.zoom} value={m.zoom} min={GZ.min} max={GZ.max} onChange={(v) => put(i, { zoom: v })} />
                  <Range label={W_COMMON.x} value={m.x} min={0} max={100} onChange={(v) => put(i, { x: v })} />
                  <Range label={W_COMMON.y} value={m.y} min={0} max={100} onChange={(v) => put(i, { y: v })} />
                  <Hint>{GALLERY.fitNote}</Hint>
                </div>
              )}
            </li>
          ))}
        </ol>
      )}
      <Hint>{GALLERY.mineNote(mine.length)}</Hint>
    </>
  );
}

/** 글자 탭 — 이 레이아웃에서 쓰는 글자만(시안 TX 표) */
const TX_OF: Record<string, GalleryTxKey[]> = { cap: ["cap1", "cap2", "cap3", "capBtn"], grid: ["gPath", "gStat"], film: ["fLab"] };

export function GalleryText({ widget: w }: WidgetBodyProps) {
  const c = useCfg<GalleryCfg>(w, readGallery);
  const keys = TX_OF[w.layout] ?? TX_OF.cap!;
  return (
    <div data-testid="gallery-text">
      <Hint>{GALLERY.txHint}</Hint>
      {keys.map((k) => (
        <label key={k} className={styles.label}>
          <span>{GALLERY.txLabel[k]}</span>
          <input
            className={styles.text}
            value={c.cfg.tx[k] ?? ""}
            placeholder={GALLERY_TX_0[k]}
            maxLength={WIDGET_CFG_LIMITS.tx}
            onChange={(e) => c.set((x) => ({ ...x, tx: { ...x.tx, [k]: e.target.value } }))}
          />
        </label>
      ))}
      <Hint>{GALLERY.txOther}</Hint>
    </div>
  );
}
