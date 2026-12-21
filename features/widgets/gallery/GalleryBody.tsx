"use client";

/**
 * 미니갤러리 위젯의 안(F17 · 시안 8-3 · 8-4) — 레이아웃 셋: 보안 확인 · 사진 탐색기 · 밀착 인화지.
 *
 * - 사진은 문이 **지금 보는 사람이 읽을 수 있는 것만** 줘요(view.photos). 하나도 없으면 빈 모습(못 읽어서인지 없어서인지 알 수 없게 같은 글).
 * - 누르면: 크게 보기(이 자리에서 원본 보기 창) / 앨범 글로 이동(앨범의 크게 보기 주소 — 앨범 사진일 때만 · 직접 올린 사진은 크게 보기).
 * - 위젯 안 글자 일곱 곳은 서랍을 연 동안 그 자리에서 눌러 고쳐요(주인 쪽 — 시안 8-3 "위젯 안 글씨는 눌러서 바로 고치고").
 * - 안쪽 바둑판 · 필름은 위젯을 한 번 눌러야 굴러가요(F16 창 공통 — 시안 10-6).
 */

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { OriginalViewer } from "@/components/common/media/OriginalViewer";
import { useToast } from "@/components/common/toast/ToastProvider";
import { useBgm } from "@/components/shell/bgm/BgmProvider";
import { useTheme } from "@/components/shell/ThemeProvider";
import type { GalleryPhotoView } from "@/lib/data/types";
import { WIDGET_CFG_LIMITS } from "@/lib/config/limits";
import { ROUTES } from "@/lib/routes";
import { GALLERY } from "@/lib/text/widgetContent";
import { galleryText, readGallery, type GalleryCfg, type GalleryTxKey } from "@/lib/widgets/content";
import type { WidgetBodyProps } from "../registry";
import { useCfg } from "../content/useCfg";
import { WidgetPic } from "../content/WidgetPic";

/** 골라 넣은 사진은 직접 맞춘 모습 · 앨범 통째로는 예전처럼(꽉 채우기 · 가운데 위쪽) */
const lookOf = (p: GalleryPhotoView | null | undefined) => (p?.look ? { fit: p.look.fit, zoom: p.look.zoom, x: p.look.x, y: p.look.y } : { plain: true });
import styles from "./gallery.module.css";

export function GalleryBody({ widget: w, editing, mobile }: WidgetBodyProps) {
  const photos = w.view?.photos ?? [];
  const n = photos.length;
  const router = useRouter();
  const toast = useToast();
  const bgm = useBgm();
  const theme = useTheme();
  // 공개 칸(레이아웃 모양 · 누르면 · 글자)은 누구나 받아요 — 고치기는 서랍을 연 주인 쪽만
  const c = useCfg<GalleryCfg>(w, readGallery);
  const cfg = c.cfg;
  const [viewer, setViewer] = useState<number | null>(null);
  const at = (i: number): GalleryPhotoView | null => (n ? photos[((i % n) + n) % n]! : null);

  const open = (i: number) => {
    const p = at(i);
    if (!p) return;
    if (cfg.tap === "post" && p.post) {
      router.push(ROUTES.post(p.post.board_id, p.post.id));
      return;
    }
    setViewer(((i % n) + n) % n);
  };

  /** 글자 한 곳 — 서랍을 연 동안은 바로 고치는 칸 */
  const tx = (k: GalleryTxKey, className?: string) =>
    editing ? (
      <input
        className={`${styles.ti} ${className ?? ""}`}
        value={cfg.tx[k] ?? galleryText(cfg, k)}
        maxLength={WIDGET_CFG_LIMITS.tx}
        aria-label={GALLERY.txAria(GALLERY.txLabel[k])}
        onChange={(e) => c.set((x) => ({ ...x, tx: { ...x.tx, [k]: e.target.value } }))}
        onPointerDown={(e) => e.stopPropagation()}
      />
    ) : (
      <span className={className}>{galleryText(cfg, k)}</span>
    );

  return (
    <div className={styles.wb} data-layout={w.layout} data-mob={mobile ? "1" : undefined} role="group" aria-label={GALLERY.layoutAria(w.name)}>
      {w.layout === "grid" ? (
        <Grid photos={photos} tx={tx} onOpen={open} />
      ) : w.layout === "film" ? (
        <Film photos={photos} tx={tx} onOpen={open} />
      ) : (
        <Cap
          photos={photos}
          cfg={cfg}
          tx={tx}
          onOpen={open}
          onSound={() => {
            if (!theme.current?.bgm.url) {
              toast.show(GALLERY.noBgm);
              return;
            }
            if (bgm.status === "playing") bgm.pause();
            else bgm.play();
          }}
          onInfo={(i) => {
            const p = at(i);
            toast.show(`${p?.cap || GALLERY.noCap} · ${n ? (((i % n) + n) % n) + 1 : 0} / ${n}`);
          }}
        />
      )}
      <OriginalViewer open={viewer !== null} onClose={() => setViewer(null)} images={photos.map((p, i) => ({ img: p.img, label: p.cap || GALLERY.fileName(i) }))} start={viewer ?? 0} />
    </div>
  );
}

type Tx = (k: GalleryTxKey, className?: string) => ReactNode;

/* ── 1 보안 확인 ─────────────────────────────────────── */

function Cap({ photos, cfg, tx, onOpen, onSound, onInfo }: { photos: GalleryPhotoView[]; cfg: GalleryCfg; tx: Tx; onOpen: (i: number) => void; onSound: () => void; onInfo: (i: number) => void }) {
  const n = photos.length;
  const [off, setOff] = useState(0);
  const [sel, setSel] = useState<Set<number>>(new Set());
  const nine = cfg.cap_mode === "nine";
  const at = (i: number) => (n ? photos[((i % n) + n) % n]! : null);
  const big = at(off);
  const next = at(off + 1);
  return (
    <div className={styles.cap}>
      <div className={styles.hd}>
        <div className={styles.hdTx}>
          {tx("cap1", styles.l1)}
          {tx("cap2", styles.l2)}
          {tx("cap3", styles.l3)}
        </div>
        <div className={styles.ic}>
          {cfg.cap_icon === "photo" && next ? (
            <WidgetPic img={next.img} {...lookOf(next)} />
          ) : (
            <svg width="62%" height="62%" viewBox="0 0 48 48" aria-hidden="true">
              <circle cx="24" cy="15" r="9" fill="none" stroke="currentColor" strokeWidth="2.6" />
              <path d="M7 43c0-10 7.5-16 17-16s17 6 17 16z" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinejoin="round" />
            </svg>
          )}
        </div>
      </div>
      <div className={styles.g3} data-mode={nine ? "nine" : "split"}>
        {!nine && <WidgetPic img={big?.img ?? null} {...lookOf(big)} className={styles.big} />}
        <div className={styles.tiles}>
          {Array.from({ length: 9 }, (_, i) => {
            const p = nine ? at(off + i) : null;
            const on = sel.has(i);
            return (
              <button
                key={i}
                type="button"
                className={styles.tl}
                aria-pressed={on}
                aria-label={GALLERY.tileAria(i + 1)}
                onClick={() =>
                  setSel((s) => {
                    const x = new Set(s);
                    if (on) x.delete(i);
                    else x.add(i);
                    return x;
                  })
                }
              >
                {nine && <WidgetPic img={p?.img ?? null} {...lookOf(p)} />}
                <span className={styles.ck}>
                  <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
                    <path d="M2.5 6.2l2.4 2.4 4.6-5" fill="none" stroke="currentColor" strokeWidth="1.9" />
                  </svg>
                </span>
              </button>
            );
          })}
        </div>
        {n === 0 && <span className={styles.emptyOver}>{GALLERY.empty}</span>}
      </div>
      <div className={styles.ft}>
        <button
          type="button"
          className={styles.nb}
          aria-label={GALLERY.refresh}
          onClick={() => {
            setOff((o) => o + (nine ? 9 : 1));
            setSel(new Set());
          }}
          disabled={n < 2}
        >
          <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
            <path d="M17.5 11a6.5 6.5 0 1 1-2-4.7" fill="none" stroke="currentColor" strokeWidth="2.4" />
            <path d="M16.6 2.8v4.4h-4.4" fill="none" stroke="currentColor" strokeWidth="2.4" />
          </svg>
        </button>
        <button type="button" className={styles.nb} aria-label={GALLERY.sound} onClick={onSound}>
          <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
            <path d="M4 13v-2a7 7 0 0 1 14 0v2" fill="none" stroke="currentColor" strokeWidth="2.2" />
            <rect x="3" y="12.5" width="4" height="6.5" rx="1.2" fill="currentColor" />
            <rect x="15" y="12.5" width="4" height="6.5" rx="1.2" fill="currentColor" />
          </svg>
        </button>
        <button type="button" className={styles.nb} aria-label={GALLERY.info} onClick={() => onInfo(off)} disabled={!n}>
          <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
            <circle cx="11" cy="11" r="8.5" fill="none" stroke="currentColor" strokeWidth="2" />
            <path d="M11 9.6v6" stroke="currentColor" strokeWidth="2.2" />
            <circle cx="11" cy="6.6" r="1.3" fill="currentColor" />
          </svg>
        </button>
        <button type="button" className={styles.vf} onClick={() => onOpen(off)} disabled={!n}>
          {tx("capBtn")}
        </button>
      </div>
    </div>
  );
}

/* ── 2 사진 탐색기 ───────────────────────────────────── */

function Grid({ photos, tx, onOpen }: { photos: GalleryPhotoView[]; tx: Tx; onOpen: (i: number) => void }) {
  const [sel, setSel] = useState<number | null>(null);
  return (
    <div className={styles.grid}>
      <div className={styles.pbar}>
        <span>{GALLERY.address}</span>
        <span className={styles.ab}>{tx("gPath")}</span>
      </div>
      <div className={`${styles.gscr} ${styles.scr}`}>
        {photos.length ? (
          <div className={styles.gl}>
            {photos.map((p, i) => (
              <button
                key={`${i}`}
                type="button"
                className={styles.it}
                aria-pressed={sel === i}
                aria-label={GALLERY.photoAria(i + 1)}
                onClick={() => {
                  if (sel === i) onOpen(i);
                  setSel(i);
                }}
              >
                <span className={styles.itPic}>
                  <WidgetPic img={p.img} {...lookOf(p)} />
                </span>
                <span className={styles.itName}>{p.cap || GALLERY.fileName(i)}</span>
              </button>
            ))}
          </div>
        ) : (
          <p className={styles.empty}>{GALLERY.empty}</p>
        )}
      </div>
      <div className={styles.stb}>
        <span>{GALLERY.items(photos.length, sel !== null && sel < photos.length)}</span>
        <span className={styles.stbGrow}>{tx("gStat")}</span>
      </div>
    </div>
  );
}

/* ── 3 밀착 인화지 ───────────────────────────────────── */

function Film({ photos, tx, onOpen }: { photos: GalleryPhotoView[]; tx: Tx; onOpen: (i: number) => void }) {
  const n = photos.length;
  const [sel, setSel] = useState(0);
  const strips: number[][] = [];
  for (let i = 0; i < Math.max(n, 1); i += 4) strips.push([i, i + 1, i + 2, i + 3]);
  return (
    <div className={styles.film}>
      <div className={styles.edge}>
        <span aria-hidden="true">▸</span>
        {tx("fLab", styles.edgeTx)}
        <span>{n ? `${Math.min(sel, n - 1) + 1} / ${n}` : "0"}</span>
      </div>
      <div className={`${styles.fscr} ${styles.scr}`}>
        {n === 0 && <p className={styles.empty}>{GALLERY.empty}</p>}
        {n > 0 &&
          strips.map((st) => (
            <div key={st[0]} className={styles.strip}>
              <div className={styles.holes} />
              <div className={styles.fr}>
                {st.map((k) => {
                  const p = k < n ? photos[k]! : null;
                  return p ? (
                    <button
                      key={k}
                      type="button"
                      className={styles.fm}
                      aria-pressed={sel === k}
                      aria-label={GALLERY.cutAria(k + 1)}
                      onClick={() => {
                        if (sel === k) onOpen(k);
                        setSel(k);
                      }}
                    >
                      <span className={styles.fmPic}>
                        <WidgetPic img={p.img} {...lookOf(p)} />
                      </span>
                      <span className={styles.no}>{GALLERY.cutNo(k + 1)}</span>
                      <i className={styles.ring} />
                    </button>
                  ) : (
                    <span key={k} className={styles.fmEmpty} aria-hidden="true" />
                  );
                })}
              </div>
              <div className={styles.holes} />
            </div>
          ))}
      </div>
    </div>
  );
}
