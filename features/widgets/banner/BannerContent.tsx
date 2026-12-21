"use client";

/**
 * 슬라이드 배너 · 설정 › 사진 탭(F17 · 시안 8-1 오른쪽 "사진" 탭).
 * 작은 그림을 누르면 홈의 배너가 그 사진으로 넘어가고 그림 넣기 창이 열려 다른 사진으로 바꿔요(확인 23-F17b 6장).
 * 사진 넣기(파일 · 앨범 — 공통 그림 넣기 창) · 사진마다 글 · 순서(↑ ↓) · 빼기 · "보이는 부분 맞추기 · 링크"
 * (꽉 채우기 / 전체 보이기 · 확대 100 ~ 300% · 좌우 · 위아래 · 누르면 열 주소) · 자동 넘김 · 넘어가는 모양.
 */

import { useState } from "react";
import { useDelete } from "@/components/common/delete/DeleteProvider";
import { DECO_RANGE, WIDGET_CFG_LIMITS } from "@/lib/config/limits";
import { BANNER, W_COMMON } from "@/lib/text/widgetContent";
import { BANNER_AUTO, cleanLink, fixLink, readBanner, SLIDE_0, type BannerCfg, type BannerSlide, type Fit } from "@/lib/widgets/content";
import type { WidgetBodyProps } from "../registry";
import { useCfg } from "../content/useCfg";
import { Hint, moved, PickButton, PickThumb, Range, RowTools, Sec, Seg } from "../content/Fields";
import { WidgetPic } from "../content/WidgetPic";
import { bannerGo } from "./bannerBus";
import styles from "../content/content.module.css";

const Z = DECO_RANGE.banner.zoomPct;

export function BannerContent({ widget: w }: WidgetBodyProps) {
  const c = useCfg<BannerCfg>(w, readBanner);
  const del = useDelete();
  const [open, setOpen] = useState<number | null>(null);
  const slides = c.cfg.slides;
  const full = slides.length >= WIDGET_CFG_LIMITS.slides;
  const put = (i: number, patch: Partial<BannerSlide>, now = false) => c.set((cfg) => ({ ...cfg, slides: cfg.slides.map((s, j) => (j === i ? { ...s, ...patch } : s)) }), now);

  return (
    <div data-testid="banner-content">
      <Sec>{BANNER.tab}</Sec>
      <div className={styles.btns}>
        <PickButton label={W_COMMON.addPhoto} title={BANNER.pickTitle} tone="solid" disabled={full} onPick={(img) => c.set((cfg) => ({ ...cfg, slides: [...cfg.slides, { img, ...SLIDE_0 }] }), true)} />
      </div>
      {full && <Hint>{BANNER.full(WIDGET_CFG_LIMITS.slides)}</Hint>}
      {slides.length === 0 ? (
        <Hint>{BANNER.empty}</Hint>
      ) : (
        <ol className={styles.list}>
          {slides.map((s, i) => (
            <li key={`${i}-${"file" in s.img ? s.img.file : s.img.album_post}`} className={styles.item} data-on={open === i ? "1" : undefined}>
              <div className={styles.itemHead}>
                <PickThumb
                  className={styles.thumb}
                  label={W_COMMON.swapAria(i + 1)}
                  title={W_COMMON.swapTitle(i + 1)}
                  onTap={() => bannerGo(w.id, i)}
                  // 새 사진은 처음 맞춤(확대 · 자리)으로 · 글 · 주소 · 꽉 채우기 / 전체 보이기는 그대로
                  onPick={(img) => put(i, { img, zoom: SLIDE_0.zoom, x: SLIDE_0.x, y: SLIDE_0.y }, true)}
                >
                  <WidgetPic img={s.img} fit={s.fit} zoom={s.zoom} x={s.x} y={s.y} empty={i + 1} />
                </PickThumb>
                <input className={styles.text} value={s.cap} maxLength={WIDGET_CFG_LIMITS.cap} placeholder={BANNER.slideCap} aria-label={BANNER.slideCapAria(i + 1)} onChange={(e) => put(i, { cap: e.target.value })} />
                <RowTools
                  upLabel={W_COMMON.up}
                  downLabel={W_COMMON.down}
                  removeLabel={W_COMMON.remove}
                  onUp={i > 0 ? () => c.set((cfg) => ({ ...cfg, slides: moved(cfg.slides, i, -1) })) : undefined}
                  onDown={i < slides.length - 1 ? () => c.set((cfg) => ({ ...cfg, slides: moved(cfg.slides, i, 1) })) : undefined}
                  onRemove={(el) => {
                    const before = c.cfg;
                    const after = { ...before, slides: before.slides.filter((_, j) => j !== i) };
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
                {open === i ? BANNER.fitClose : BANNER.fitOpen}
              </button>
              {open === i && <SlideDetail slide={s} index={i} onChange={(p, now) => put(i, p, now)} />}
            </li>
          ))}
        </ol>
      )}
      <Seg label={BANNER.auto} value={c.cfg.auto} options={BANNER_AUTO.map((n) => [n, n ? BANNER.autoSec(n) : BANNER.autoOff] as const)} onPick={(v) => c.set((cfg) => ({ ...cfg, auto: v }), true)} />
      <Seg label={BANNER.trans} value={c.cfg.trans} options={[["slide", BANNER.slide], ["fade", BANNER.fade]] as const} onPick={(v) => c.set((cfg) => ({ ...cfg, trans: v }), true)} />
    </div>
  );
}

function SlideDetail({ slide: s, index, onChange }: { slide: BannerSlide; index: number; onChange: (p: Partial<BannerSlide>, now?: boolean) => void }) {
  const [link, setLink] = useState(s.link);
  const origin = typeof window === "undefined" ? undefined : window.location.origin;
  const fixed = fixLink(link, origin);
  const bad = cleanLink(fixed) === null;
  return (
    <div className={styles.detail}>
      <Seg<Fit> label={W_COMMON.fitCover + " / " + W_COMMON.fitContain} value={s.fit} options={[["cover", W_COMMON.fitCover], ["contain", W_COMMON.fitContain]]} onPick={(v) => onChange({ fit: v }, true)} />
      <Range label={W_COMMON.zoom} value={s.zoom} min={Z.min} max={Z.max} onChange={(v) => onChange({ zoom: v })} />
      <Range label={W_COMMON.x} value={s.x} min={0} max={100} onChange={(v) => onChange({ x: v })} />
      <Range label={W_COMMON.y} value={s.y} min={0} max={100} onChange={(v) => onChange({ y: v })} />
      <input
        className={styles.text}
        value={link}
        maxLength={WIDGET_CFG_LIMITS.link}
        placeholder={BANNER.linkPh}
        aria-label={BANNER.linkAria(index + 1)}
        aria-invalid={bad || undefined}
        inputMode="url"
        onChange={(e) => {
          setLink(e.target.value);
          const v = cleanLink(fixLink(e.target.value, origin));
          if (v !== null) onChange({ link: v });
        }}
      />
      {bad ? <Hint bad>{BANNER.linkBad}</Hint> : fixed !== link.trim() ? <Hint>{BANNER.linkFixed(fixed)}</Hint> : null}
    </div>
  );
}
