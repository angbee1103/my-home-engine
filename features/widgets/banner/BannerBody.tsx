"use client";

/**
 * 슬라이드 배너 위젯의 안(F17 · 시안 8-1 · 8-2) — 레이아웃 넷: 브라우저 창 · 문서 편집기 · 세로 탐색기 · 꽉 찬 사진.
 *
 * - 사진은 문이 **지금 보는 사람이 읽을 수 있는 것만** 줘요(view.slides — 못 읽는 앨범 사진은 빠짐).
 * - 자동 넘김(끔 · 3 · 5 · 8초) · 넘어가는 모양(밀기 / 스르륵). 위젯을 눌러 안쪽을 쓰는 동안 · [멈춤]을 누르면 그 위젯만 멈춰요.
 *   기기의 "동작 줄이기"나 홈의 "모션 끄기"면 넘어가는 움직임 없이 바로 바뀌어요(CSS).
 * - 넘기기: 화살표 · 사진 양쪽 절반 누르기 · 옆으로 밀기(마우스 · 손가락 · 펜 공용 — 00 문서 규칙 18).
 * - 사진에 주소가 있으면 사진을 눌러도 열려요(확인 23-F17b 6장 — 사진 글이 없거나 세로 탐색기면 열 곳이 없던 것).
 *   양쪽 절반 누르기로 넘기는 모양(편집기 · 세로 탐색기 · 꽉 찬 사진 · 사진 2장 이상)은 오른쪽 위 [열기]로 · 그 밖에는 사진 전체가 링크예요.
 *   사진 글을 눌러도 열려요. 홈 안의 주소는 화면을 통째로 새로 열지 않게 next/link · 바깥은 새 창 안전 설정.
 *   서랍을 연 동안(편집 중)은 링크로 안 넘어가요(옮기다가 홈을 떠나지 않게).
 */

import Link from "@/components/common/Link";
import { useEffect, useState, type ReactNode } from "react";
import { useToast } from "@/components/common/toast/ToastProvider";
import { BANNER, W_COMMON } from "@/lib/text/widgetContent";
import { isOutside, readBanner, type BannerSlide } from "@/lib/widgets/content";
import type { WidgetBodyProps } from "../registry";
import { useWidgetView } from "../viewState";
import { WidgetPic } from "../content/WidgetPic";
import { useSwipe } from "@/lib/shell/useSwipe";
import { onBannerGo } from "./bannerBus";
import styles from "./banner.module.css";

const RATIO: Record<string, string> = { web: "440 / 250", edit: "440 / 236", tall: "290 / 336", full: "440 / 262" };

export function BannerBody({ widget: w, editing, mobile }: WidgetBodyProps) {
  const slides = w.view?.slides ?? [];
  // 자동 넘김 · 모양은 공개 칸이라 누구나 받아요(사진 목록만 view로)
  const { auto, trans } = readBanner(w.cfg);
  const n = slides.length;
  const [idx, setIdx] = useState(0);
  const [dir, setDir] = useState(false);
  const [paused, setPaused] = useState(false);
  const view = useWidgetView();
  const active = view.active === w.id;
  const toast = useToast();
  const i = n ? Math.min(idx, n - 1) : 0;
  const cur: BannerSlide | undefined = slides[i];

  const go = (d: number) => {
    if (!n) return;
    setIdx((x) => (((Math.min(x, n - 1) + d) % n) + n) % n);
    setDir((v) => !v);
  };

  // 설정 › 사진 탭에서 작은 그림을 누르면 그 사진으로
  useEffect(
    () =>
      onBannerGo(w.id, (k) => {
        setIdx(k);
        setDir((v) => !v);
      }),
    [w.id],
  );

  // 자동 넘김 — 안쪽을 쓰는 동안 · 멈춤 · 편집 중 · 한 장뿐이면 쉬어요
  useEffect(() => {
    if (!auto || paused || active || editing || n < 2) return;
    const t = setInterval(() => {
      setIdx((x) => (x + 1) % n);
      setDir((v) => !v);
    }, auto * 1000);
    return () => clearInterval(t);
  }, [auto, paused, active, editing, n]);

  const swipe = useSwipe((d) => go(d));
  // 방금 옆으로 밀었으면 링크로 안 넘어가요
  const noSwipe = (e: { preventDefault(): void }) => {
    if (swipe.consume()) e.preventDefault();
  };
  const pos = n ? `${i + 1} / ${n}` : "0 / 0";
  const playing = !!auto && !paused;
  const anim = `${trans === "fade" ? styles.fade : styles.slide} ${dir ? styles.a : styles.b}`;

  const stage = (children?: ReactNode, halves = true) => (
    <div className={styles.stage} style={{ aspectRatio: RATIO[w.layout] ?? RATIO.web }} {...swipe.handlers} data-testid="banner-stage">
      {cur ? (
        <div key={`${i}-${dir}`} className={`${styles.picWrap} ${anim}`}>
          <WidgetPic img={cur.img} fit={cur.fit} zoom={cur.zoom} x={cur.x} y={cur.y} />
        </div>
      ) : (
        <div className={styles.empty} data-testid="banner-empty">
          <span>{BANNER.empty}</span>
          {editing && <small>{W_COMMON.editHint}</small>}
        </div>
      )}
      {halves && n > 1 && (
        <>
          <button type="button" className={`${styles.half} ${styles.l}`} aria-label={W_COMMON.prev} onClick={swipe.guard(() => go(-1))} />
          <button type="button" className={`${styles.half} ${styles.r}`} aria-label={BANNER.nextLinkAria} onClick={swipe.guard(() => go(1))} />
        </>
      )}
      {cur?.link && !editing && (
        halves && n > 1 ? (
          <LinkTo href={cur.link} className={styles.openChip} label={BANNER.openAria(cur.link)} onClick={noSwipe} testId="banner-open">
            {BANNER.open}
            <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
              <path d="M3.5 1.5h5v5M8.5 1.5L2 8" fill="none" stroke="currentColor" strokeWidth="1.4" />
            </svg>
          </LinkTo>
        ) : (
          <LinkTo href={cur.link} className={styles.picLink} label={BANNER.picAria(cur.link)} onClick={noSwipe} testId="banner-pic-link" />
        )
      )}
      {children}
    </div>
  );

  const open = () => {
    if (!cur?.link) toast.show(BANNER.noLink);
  };

  const arrows = (
    <>
      <button type="button" className={styles.nb} aria-label={W_COMMON.prev} onClick={() => go(-1)}>
        <Chev d="l" />
      </button>
      <button type="button" className={styles.nb} aria-label={W_COMMON.next} onClick={() => go(1)}>
        <Chev d="r" />
      </button>
    </>
  );

  return (
    <div className={styles.wb} data-layout={w.layout} data-mob={mobile ? "1" : undefined} aria-label={BANNER.layoutAria(w.name)} role="group">
      {w.layout === "edit" ? (
        <>
          <Menu items={BANNER.editMenu} />
          {stage()}
          <div className={styles.ln}>
            <span className={styles.cur}>
              <Cap slide={cur} />
            </span>
            <span className={styles.cnt}>{pos}</span>
            {arrows}
          </div>
        </>
      ) : w.layout === "tall" ? (
        <>
          <Menu items={BANNER.tallMenu} />
          <div className={styles.info}>
            <span>{BANNER.count(n)}</span>
            <span>{BANNER.nth(n ? i + 1 : 0)}</span>
          </div>
          {stage()}
        </>
      ) : w.layout === "full" ? (
        stage(
          <>
            {n > 1 && (
              <>
                <button type="button" className={`${styles.side} ${styles.sl}`} aria-label={W_COMMON.prev} onClick={() => go(-1)}>
                  <Chev d="l" />
                </button>
                <button type="button" className={`${styles.side} ${styles.sr}`} aria-label={W_COMMON.next} onClick={() => go(1)}>
                  <Chev d="r" />
                </button>
              </>
            )}
            {cur?.cap && (
              <span className={styles.capl}>
                <Cap slide={cur} />
              </span>
            )}
          </>,
        )
      ) : (
        <>
          <Menu items={BANNER.webMenu} />
          <div className={styles.tbr}>
            <button type="button" className={styles.tb} aria-label={W_COMMON.prev} onClick={() => go(-1)}>
              <Chev d="l" />
              <span>{BANNER.back}</span>
            </button>
            <button type="button" className={styles.tb} aria-label={W_COMMON.next} onClick={() => go(1)}>
              <Chev d="r" />
              <span>{BANNER.forward}</span>
            </button>
            <span className={styles.sep} />
            <button
              type="button"
              className={styles.tb}
              aria-label={playing ? BANNER.playOff : BANNER.playOn}
              aria-pressed={playing}
              onClick={() => setPaused((p) => !p)}
              disabled={!auto}
            >
              {playing ? (
                <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
                  <path d="M3 2h2v8H3zM7 2h2v8H7z" fill="currentColor" />
                </svg>
              ) : (
                <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
                  <path d="M3 1.8v8.4L10 6z" fill="currentColor" />
                </svg>
              )}
              <span>{playing ? BANNER.stop : BANNER.play}</span>
            </button>
            <button type="button" className={styles.tb} aria-label={BANNER.firstAria} onClick={() => setIdx(0)}>
              <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
                <path d="M2 6.5L7 2l5 4.5V12H2z" fill="none" stroke="currentColor" strokeWidth="1.4" />
              </svg>
              <span>{BANNER.first}</span>
            </button>
          </div>
          <div className={styles.adr}>
            <span>{BANNER.address}</span>
            <span className={styles.ab}>{n ? `banner://${i + 1}${cur?.link ? `  →  ${cur.link}` : ""}` : ""}</span>
            {cur?.link ? (
              <LinkTo href={cur.link} className={styles.go}>
                {BANNER.go}
              </LinkTo>
            ) : (
              <button type="button" className={styles.go} onClick={open} disabled={!n}>
                {BANNER.go}
              </button>
            )}
          </div>
          {stage(cur?.cap ? <span className={styles.ovl}>{cur.cap}</span> : null, false)}
          <div className={styles.stb}>
            <span>{BANNER.done(pos)}</span>
          </div>
        </>
      )}
    </div>
  );
}

function Menu({ items }: { items: readonly string[] }) {
  return (
    <div className={styles.mnu} aria-hidden="true">
      {items.map((t) => (
        <span key={t}>{t}</span>
      ))}
    </div>
  );
}

/** 사진 글 — 주소가 있으면 누르면 열려요 */
function Cap({ slide }: { slide: BannerSlide | undefined }) {
  if (!slide?.cap) return null;
  if (!slide.link) return <>{slide.cap}</>;
  return (
    <LinkTo href={slide.link} className={styles.capLink}>
      {slide.cap}
    </LinkTo>
  );
}

/** 홈 안의 주소는 next/link(브금이 끊기지 않게) · 바깥은 새 창 안전 설정 */
export function LinkTo({ href, className, children, label, onClick, testId }: { href: string; className?: string; children?: ReactNode; label?: string; onClick?: (e: { preventDefault(): void }) => void; testId?: string }) {
  if (isOutside(href))
    return (
      <a href={href} className={className} target="_blank" rel="noopener noreferrer" aria-label={label} onClick={onClick} data-testid={testId}>
        {children}
      </a>
    );
  return (
    <Link href={href} className={className} aria-label={label} onClick={onClick} data-testid={testId}>
      {children}
    </Link>
  );
}

function Chev({ d }: { d: "l" | "r" }) {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
      <path d={d === "l" ? "M9 2.5L4.5 7 9 11.5" : "M5 2.5L9.5 7 5 11.5"} fill="none" stroke="currentColor" strokeWidth="1.7" />
    </svg>
  );
}

