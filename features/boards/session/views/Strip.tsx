"use client";

/**
 * I2 띠 진열(시안 9-1 · 9-2) — 세로 띠로 잘린 카드들이 옆으로 흘러요.
 * - 넘기기: 휠 · 끌기(마우스 · 손가락 · 펜 공용 · 놓으면 관성 — 폰은 약하게 · 빠를 때 살짝 흐림) · [‹] [›] 버튼(끌기에 버튼도 같이 — CLAUDE.md 2장).
 * - PC: 띠에 마우스를 올리면 원본 비율로 넓게 펼쳐지고(옆은 그대로), 누르면 정보창.
 * - 폰: 한 번 누르면 펼쳐지고, 한 번 더 누르면 정보창. 밀면 펼친 띠가 접히고 큰 제목이 가운데 세션을 따라가요.
 * - 띠 위 작은 제목 · 날짜 · 시간, 왼쪽 아래 큰 제목 + 룰 · 참여자, 오른쪽 아래 TOTAL PLAY + 도는 동그란 그림.
 * - 동작 줄이기 · 모션 끄기면 관성 · 흐림 · 도는 그림이 멈춰요.
 */

import { useEffect, useRef, useState, type PointerEvent as RPointerEvent, type WheelEvent } from "react";
import { LockRowItem } from "@/components/common/LockRow";
import { Icon } from "@/components/icons/Icon";
import { useImageUrl } from "@/components/common/media/useImageUrl";
import { ROUTES } from "@/lib/routes";
import { STRIP, dK, hm, openAria } from "@/lib/text/session";
import { SessionPic } from "../SessionPic";
import type { SessionCard, ViewProps } from "./types";
import { useSize } from "./useWidth";
import v from "./views.module.css";

const GP = 10;

export function Strip({ lines, open, hidden, narrow, role, boardId, onUnlocked, still }: ViewProps) {
  const [ref, size] = useSize<HTMLDivElement>();
  const [sx, setSx] = useState(0);
  const [hov, setHov] = useState<string | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const [moving, setMoving] = useState(false);
  const [dragging, setDragging] = useState(false);
  const dragged = useRef(false);
  const mt = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (mt.current) clearTimeout(mt.current);
  }, []);

  const BW = narrow ? 64 : 92;
  // 띠 높이 = 판 높이 − 위(안내 · 띠 제목 118px) − 아래(큰 제목 · 단추 · TOTAL PLAY — 폰 160px · PC 112px)
  const SH = Math.max(200, size.h - (narrow ? 278 : 230));
  const widthOf = (l: (typeof lines)[number]) => {
    if (!("card" in l) || hov !== l.card.id) return BW;
    return Math.max(BW, Math.min(narrow ? size.w - 60 : 900, Math.round(SH * l.card.s.card.ar)));
  };
  const total = lines.reduce((a, l) => a + widthOf(l) + GP, 0);
  const maxX = Math.max(0, total - size.w + (narrow ? 60 : 200));
  const x = Math.max(0, Math.min(maxX, sx));
  const ci = Math.max(0, Math.min(lines.length - 1, Math.round((x + size.w / 2 - 28 - BW / 2) / (BW + GP))));
  const cards = lines.flatMap((l) => ("card" in l ? [l.card] : []));
  const centre = lines[ci] && "card" in lines[ci]! ? (lines[ci] as { card: SessionCard }).card : null;
  const sc = cards.find((c) => c.id === hov) ?? cards.find((c) => c.id === focus) ?? centre ?? cards[0] ?? null;

  const setTo = (next: number, blur: boolean) => {
    setSx(Math.max(0, Math.min(maxX, next)));
    if (blur && !still) {
      setMoving(true);
      if (mt.current) clearTimeout(mt.current);
      mt.current = setTimeout(() => setMoving(false), 450);
    }
  };
  const onWheel = (e: WheelEvent) => {
    const d = (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * 1.6;
    setTo(x + d, Math.abs(d) > 40);
    if (focus) setFocus(null);
  };
  const onDown = (e: RPointerEvent) => {
    if (e.button !== 0) return;
    const x0 = e.clientX;
    const s0 = x;
    let last = x0;
    let lt = Date.now();
    let vel = 0;
    dragged.current = false;
    const mv = (ev: PointerEvent) => {
      if (Math.abs(ev.clientX - x0) > 6) dragged.current = true;
      if (!dragged.current) return;
      const now = Date.now();
      vel = (ev.clientX - last) / Math.max(1, now - lt);
      last = ev.clientX;
      lt = now;
      setDragging(true);
      setFocus(null);
      if (narrow) setHov(null);
      setSx(Math.max(0, Math.min(maxX, s0 - (ev.clientX - x0))));
    };
    const up = () => {
      window.removeEventListener("pointermove", mv);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      setDragging(false);
      if (dragged.current && !still) setSx((cur) => Math.max(0, Math.min(maxX, cur - vel * (narrow ? 160 : 380))));
      setTimeout(() => {
        dragged.current = false;
      }, 0);
    };
    window.addEventListener("pointermove", mv);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };
  const tap = (c: SessionCard) => {
    if (dragged.current) return;
    setFocus(c.id);
    if (narrow && hov !== c.id) {
      setHov(c.id);
      return;
    }
    open(c.id);
  };
  const nudge = (dir: 1 | -1) => setTo(x + dir * (BW + GP) * (narrow ? 2 : 4), false);

  return (
    <div className={v.strip} data-moving={moving ? "1" : "0"} ref={ref} onWheel={onWheel} onPointerDown={onDown} data-testid="view-strip">
      <span className={v.hint3}>{narrow ? STRIP.hintMobile : STRIP.hintPc}</span>
      <div className={v.trk} data-drag={dragging || still ? "1" : "0"} style={{ transform: `translateX(${-x}px)` }}>
        {lines.map((l) => {
          if ("lock" in l) {
            return (
              <div key={l.lock.id} className={v.st} style={{ width: BW }}>
                <div className={v.lab2} aria-hidden="true" />
                <div style={{ width: BW, height: SH }} className={v.lockBox}>
                  <LockRowItem row={l.lock} look="tile" caption={false} ratio={`${BW} / ${SH}`} role={role} postHref={ROUTES.post(boardId, l.lock.id)} onUnlocked={onUnlocked} />
                </div>
              </div>
            );
          }
          const c = l.card;
          const w = widthOf(l);
          return (
            <button
              key={c.id}
              type="button"
              className={v.st}
              data-cur={hov === c.id ? "1" : "0"}
              style={{ width: w }}
              aria-label={openAria(c.title)}
              aria-expanded={narrow ? hov === c.id : undefined}
              onMouseEnter={() => !narrow && setHov(c.id)}
              onMouseLeave={() => !narrow && setHov((h) => (h === c.id ? null : h))}
              onFocus={() => setFocus(c.id)}
              onClick={() => tap(c)}
            >
              <span className={v.lab2}>
                <b>{c.title}</b>
                <span>{dK(c.first)}</span>
                <em>
                  <Icon name="clock" size={10} />
                  {hm(c.min)}
                </em>
              </span>
              <SessionPic img={c.s.card.img} hidden={hidden(c)} className={v.stPic} style={{ width: "100%", height: SH }} />
            </button>
          );
        })}
      </div>
      <span className={[v.edge, v.edgeL].join(" ")} aria-hidden="true" />
      <span className={[v.edge, v.edgeR].join(" ")} aria-hidden="true" />
      <div className={v.stNav}>
        <button type="button" aria-label={STRIP.prev} onClick={() => nudge(-1)} disabled={x <= 0}>
          <Icon name="chevronLeft" size={16} />
        </button>
        <button type="button" aria-label={STRIP.next} onClick={() => nudge(1)} disabled={x >= maxX}>
          <Icon name="chevronRight" size={16} />
        </button>
      </div>
      {sc && (
        <>
          <div className={v.bl}>
            <b key={`t-${sc.id}`} className={v.rise}>
              {sc.title}
            </b>
            <span key={`s-${sc.id}`} className={v.rise}>
              {[sc.s.rule, sc.s.who.join(" · ")].filter(Boolean).join(" · ")}
            </span>
          </div>
          <div className={v.br}>
            <div>
              <small>{STRIP.total}</small>
              <b>{hm(sc.min)}</b>
            </div>
            <Disc card={sc} hidden={hidden(sc)} />
          </div>
        </>
      )}
    </div>
  );
}

/** 오른쪽 아래 도는 동그란 그림(스포일러면 흐리게) */
function Disc({ card, hidden }: { card: SessionCard; hidden: boolean }) {
  const st = useImageUrl(card.s.card.img);
  const url = st.status === "ok" ? st.image.url : null;
  return <span className={v.disc} data-spoil={hidden ? "1" : "0"} style={url ? { backgroundImage: `url("${url.replace(/"/g, "%22")}")` } : undefined} aria-hidden="true" />;
}
