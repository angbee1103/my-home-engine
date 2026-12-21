"use client";

/**
 * [3 장 · 표지] (시안 9-7 t3) — 앞부분 · 장 · 표지(따로 / 합치기 · 펼침 / 낱장) · 표지 색 · 표지 그림(조각 넷 · 놓는 방식 · 확대 · 보이는 곳 ·
 * 글자 · 덮는 정도) · 표지 글 · 제목 크기 · 제목 위치 · 인쇄소 템플릿.
 * 표지 사진은 이 기기에서 고르거나 앨범 · 세션 카드 그림에서 골라요 — 이 기기에서 고른 사진은 홈에 올리지 않아요.
 */

import { useRef, useState } from "react";
import { Dialog } from "@/components/common/Dialog";
import { AlbumPicker } from "@/components/common/media/AlbumPicker";
import { useToast } from "@/components/common/toast/ToastProvider";
import { coverBg } from "@/lib/book/cover";
import { deviceImage } from "@/lib/book/images";
import type { BookPlan } from "@/lib/book/plan";
import type { CoverImage, PieceKey } from "@/lib/book/settings";
import { BOOK_COVER, BOOK_TEMPLATES, UPLOAD_MAX } from "@/lib/config/limits";
import { BOOK_TOC_STYLES } from "@/lib/config/keys";
import { COVER, TEMPLATE_INFO, TEMPLATE_LABEL } from "@/lib/text/book";
import { Group, Seg, Step, stepper, Tog } from "./controls";
import type { BookApi } from "./useBook";
import s from "./book.module.css";

const f1 = (v: number) => String(Math.round(v * 10) / 10);

export function TabCover({ api, plan, accent, cardImg }: { api: BookApi; plan: BookPlan; accent: string; cardImg: CoverImage | null }) {
  const { s: st, set, cover, setCov, setPiece } = api;
  const toast = useToast();
  const file = useRef<HTMLInputElement>(null);
  const tfile = useRef<HTMLInputElement>(null);
  const [album, setAlbum] = useState(false);
  const spread = st.cov_mode === "sep" && st.cov_shape === "spread";
  const keys: PieceKey[] = spread ? ["f", "b", "s", "w"] : ["f", "b"];
  const k: PieceKey = keys.includes(api.piece) ? api.piece : "f";
  const p = cover.pieces[k];
  const spineTxt = st.bind === "saddle" ? "없음 (중철)" : `${f1(plan.spine)}mm`;
  const bgNow = coverBg(cover, { accent, bw: false });
  const isOver = !!p.img && (p.place === "full" || k === "s" || k === "w");
  const pick = (img: CoverImage | null) => setPiece(k, { img, zoom: 100, x: 50, y: 50 });

  const note = st.cov_mode === "merge" ? COVER.noteMerge : spread ? COVER.noteSpread(plan.covW + 2 * st.bleed, plan.H + 2 * st.bleed, spineTxt) : COVER.noteSingle(plan.W + 2 * st.bleed, plan.H + 2 * st.bleed, spineTxt);

  return (
    <div className={s.tabBody}>
      <Group title={COVER.front}>
        <Tog on={st.title_pg} onToggle={() => set({ title_pg: !st.title_pg })} label={COVER.titlePg} help={COVER.titlePgHelp} />
        <Tog on={st.copy_pg} onToggle={() => set({ copy_pg: !st.copy_pg })} label={COVER.copyPg} help={COVER.copyPgHelp} />
      </Group>
      <Group title={COVER.chap}>
        <Tog on={st.chap_right} onToggle={() => set({ chap_right: !st.chap_right })} label={COVER.chapRight} help={COVER.chapRightHelp} />
        <Tog on={st.chap_new} onToggle={() => set({ chap_new: !st.chap_new })} label={COVER.chapNew} />
        <Tog on={st.toc} onToggle={() => set({ toc: !st.toc })} label={COVER.toc} />
      </Group>
      {st.toc && (
        <Group title={COVER.tocStyle} help={COVER.tocStyleHelp[st.toc_style]}>
          <Seg
            value={st.toc_style}
            options={BOOK_TOC_STYLES.map((k) => [k, COVER.tocStyles[k]] as const)}
            onPick={(k) => {
              set({ toc_style: k });
              // 고르면 미리보기가 목차 쪽으로(세계형 책 시안과 같음)
              const at = plan.volumes[Math.min(api.vol, plan.volumes.length - 1)]?.pages.findIndex((x) => x.kind === "toc") ?? -1;
              if (at >= 0) {
                api.setView("body");
                api.setPv(at);
              }
            }}
          />
        </Group>
      )}
      <Group title={COVER.cover} help={note}>
        <Seg value={st.cov_mode} options={(["sep", "merge"] as const).map((x) => [x, COVER.modes[x]] as const)} onPick={(x) => set({ cov_mode: x })} />
        {st.cov_mode === "sep" && <Seg value={st.cov_shape} options={(["spread", "single"] as const).map((x) => [x, COVER.shapes[x]] as const)} onPick={(x) => set({ cov_shape: x })} />}
      </Group>
      <Group title={COVER.color} help={st.color === "bw" ? COVER.bgBw : COVER.bgNote}>
        <div className={s.swatches} role="group" aria-label={COVER.color}>
          <button type="button" className={s.sw} aria-pressed={cover.bg === null} aria-label={COVER.swatchTheme} title={COVER.swatchTheme} style={{ background: accent }} onClick={() => setCov({ bg: null })} />
          {COVER.swatches.map(([c, l]) => (
            <button key={c} type="button" className={s.sw} aria-pressed={cover.bg === c} aria-label={l} title={l} style={{ background: c }} onClick={() => setCov({ bg: c })} />
          ))}
          <label className={s.swPick}>
            <span>{COVER.pickColor}</span>
            <input type="color" value={bgNow} aria-label={COVER.bgLabel} onChange={(e) => setCov({ bg: e.target.value.toLowerCase() })} />
          </label>
        </div>
      </Group>
      <Group title={COVER.image} help={COVER.imgHelp}>
        <Seg value={k} options={keys.map((x) => [x, COVER.pieces[x]] as const)} onPick={(x) => api.selectPiece(x)} testId="book-piece" />
        <p className={s.help}>{COVER.pieceNote[k]}</p>
        <div className={s.srcRow} role="group" aria-label={COVER.image}>
          <button type="button" className={s.pb} aria-pressed={!p.img} onClick={() => pick(null)}>
            {COVER.none}
          </button>
          {cardImg && (
            <button type="button" className={s.pb} aria-pressed={p.img?.from === "card"} onClick={() => pick(cardImg)}>
              {COVER.card}
            </button>
          )}
          <button type="button" className={s.pb} aria-pressed={p.img?.from === "album"} onClick={() => setAlbum(true)}>
            {COVER.album}
          </button>
          <button type="button" className={s.pb} aria-pressed={p.img?.from === "device"} onClick={() => file.current?.click()}>
            {COVER.upload}
          </button>
          <input
            ref={file}
            type="file"
            hidden
            accept="image/png,image/jpeg,image/webp,image/gif"
            aria-label={COVER.uploadLabel}
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              if (f.size > UPLOAD_MAX.imageBytes) return void toast.show(COVER.imgBig(Math.round(UPLOAD_MAX.imageBytes / 1024 / 1024)));
              const img = await deviceImage(f);
              if (!img) return void toast.show(COVER.imgBad);
              api.keepUrl(img.url);
              pick(img);
            }}
          />
        </div>
        {p.img && <p className={s.picked}>{p.img.label} · {p.img.w}×{p.img.h}px</p>}
        {p.img && (k === "f" || k === "b") && (
          <Seg label={COVER.place} value={p.place} options={(k === "f" ? (["box", "top", "full"] as const) : (["box", "full"] as const)).map((x) => [x, COVER.places[x]] as const)} onPick={(x) => setPiece(k, { place: x })} />
        )}
        {p.img && (k === "f" || k === "b") && <p className={s.help}>{COVER.placeNote[p.place]}</p>}
        {p.img && (
          <>
            <Step label={COVER.zoom} value={`${p.zoom}%`} {...stepper(p.zoom, BOOK_COVER.zoom.step, BOOK_COVER.zoom.min, BOOK_COVER.zoom.max, (n) => setPiece(k, { zoom: n }))} />
            <Step label={COVER.x} value={COVER.posX(p.x)} {...stepper(p.x, BOOK_COVER.pos.step, BOOK_COVER.pos.min, BOOK_COVER.pos.max, (n) => setPiece(k, { x: n }))} />
            <Step label={COVER.y} value={COVER.posY(p.y)} {...stepper(p.y, BOOK_COVER.pos.step, BOOK_COVER.pos.min, BOOK_COVER.pos.max, (n) => setPiece(k, { y: n }))} />
          </>
        )}
        {isOver && (
          <>
            <Seg label={COVER.tx} value={p.tx} options={(["white", "dark"] as const).map((x) => [x, COVER.txs[x]] as const)} onPick={(x) => setPiece(k, { tx: x })} />
            <Step label={COVER.dim} value={`${p.dim}%`} {...stepper(p.dim, BOOK_COVER.dim.step, BOOK_COVER.dim.min, BOOK_COVER.dim.max, (n) => setPiece(k, { dim: n }))} />
          </>
        )}
        {p.img && st.color === "bw" && <p className={s.help}>{COVER.imgBw}</p>}
      </Group>
      <Group title={COVER.texts}>
        <label className={s.tf}>
          <span>{COVER.ttl}</span>
          <input value={cover.title} maxLength={BOOK_COVER.title} onChange={(e) => setCov({ title: e.target.value })} aria-label={COVER.ttl} />
        </label>
        <label className={s.tf}>
          <span>{COVER.sub}</span>
          <input value={cover.sub} maxLength={BOOK_COVER.sub} onChange={(e) => setCov({ sub: e.target.value })} aria-label={COVER.sub} />
        </label>
        <label className={s.tf}>
          <span>{COVER.author}</span>
          <input value={cover.author} maxLength={BOOK_COVER.author} placeholder={COVER.authorPh} onChange={(e) => setCov({ author: e.target.value })} aria-label={COVER.author} />
        </label>
        <label className={s.tf}>
          <span>{COVER.date}</span>
          <input value={cover.date} maxLength={BOOK_COVER.date} placeholder={COVER.datePh} onChange={(e) => setCov({ date: e.target.value })} aria-label={COVER.date} />
        </label>
        <label className={s.tf}>
          <span>{COVER.backText}</span>
          <textarea value={cover.back} maxLength={BOOK_COVER.back} rows={3} onChange={(e) => setCov({ back: e.target.value })} aria-label={COVER.backText} />
        </label>
        <Step label={COVER.tsz} value={`${st.cov_tsz}%`} {...stepper(st.cov_tsz, BOOK_COVER.titleSize.step, BOOK_COVER.titleSize.min, BOOK_COVER.titleSize.max, (n) => set({ cov_tsz: n }))} />
        {((cover.pieces.f.img && cover.pieces.f.place === "full") || (!cover.pieces.f.img && spread && cover.pieces.w.img)) && (
          <Seg label={COVER.pos} value={st.cov_pos} options={(["top", "mid", "low"] as const).map((x) => [x, COVER.poss[x]] as const)} onPick={(x) => set({ cov_pos: x })} />
        )}
      </Group>
      <Group title={COVER.tmpl} help={COVER.tmplUpHelp}>
        <Seg value={st.tmpl} options={(["t3", "t5"] as const).map((x) => [x, TEMPLATE_LABEL[x]] as const)} onPick={(x) => set({ tmpl: x })} />
        <p className={s.help}>{TEMPLATE_INFO[st.tmpl]}</p>
        <Tog on={st.tmpl_on} onToggle={() => set({ tmpl_on: !st.tmpl_on })} label={COVER.tmplShow} help={COVER.tmplShowHelp} />
        <div className={s.row2}>
          <button
            type="button"
            className={s.pb}
            onClick={() => {
              set({ bleed: BOOK_TEMPLATES[st.tmpl].bleed });
              toast.show(COVER.tmplFitDone(BOOK_TEMPLATES[st.tmpl].bleed));
            }}
          >
            {COVER.tmplFit}
          </button>
          <button type="button" className={s.pb} onClick={() => tfile.current?.click()}>
            {COVER.tmplUp}
          </button>
          {api.tmplImg && (
            <button type="button" className={s.pb} onClick={() => api.setTmplImg(null)}>
              {COVER.tmplClear}
            </button>
          )}
          <input
            ref={tfile}
            type="file"
            hidden
            accept="image/png,image/jpeg"
            aria-label={COVER.tmplUp}
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              if (f.size > UPLOAD_MAX.imageBytes) return void toast.show(COVER.imgBig(Math.round(UPLOAD_MAX.imageBytes / 1024 / 1024)));
              const img = await deviceImage(f);
              if (!img) return void toast.show(COVER.imgBad);
              api.setTmplImg({ url: img.url, w: img.w, h: img.h });
              set({ tmpl_on: true });
              api.setView("cover");
            }}
          />
        </div>
      </Group>
      <Dialog open={album} onClose={() => setAlbum(false)} title={COVER.album} wide>
        {album && (
          <AlbumPicker
            picked={null}
            onClose={() => setAlbum(false)}
            onPick={(ph) => {
              pick({ url: ph.url, w: ph.w, h: ph.h, label: ph.title, from: "album" });
              setAlbum(false);
            }}
          />
        )}
      </Dialog>
    </div>
  );
}

