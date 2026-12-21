"use client";

/**
 * I1 카드 상자(시안 9-1 · 9-2) — 상자 안에 뒤로 기울어 꽂힌 카드들. **뒤집기 없음.**
 * - 넘기기: 휠(PC) · 위아래로 끌기(마우스 · 손가락 · 펜 공용 — 그 칸에서는 화면 대신 카드가 넘어가요) · [위로] [아래로] 버튼.
 * - 마우스를 올리면 그 카드가 쏙 올라와요(마우스에서만 · 폰은 누르기로).
 * - 누르면 상자에서 꺼내져 원본 비율로 펴지고 정보창이 열려요. 꺼낸 카드나 어두운 바탕을 누르면 다시 넣어요(정보창도 닫힘).
 * - 화면 밖으로 넘어간 카드는 눌리지 않아요(시안 고침 1795060668).
 */

import { useRef, useState, type PointerEvent as RPointerEvent, type WheelEvent } from "react";
import { LockRowItem } from "@/components/common/LockRow";
import { Icon } from "@/components/icons/Icon";
import { ROUTES } from "@/lib/routes";
import { BOX, hm, openAria } from "@/lib/text/session";
import { SessionPic, fitBox } from "../SessionPic";
import type { ViewProps } from "./types";
import v from "./views.module.css";

export function Box({ lines, open, close, openId, hidden, narrow, role, boardId, onUnlocked, still }: ViewProps) {
  const n = lines.length;
  const [pos, setPos] = useState(0);
  const [hov, setHov] = useState<string | null>(null);
  const [pulledId, setPulled] = useState<string | null>(null);
  const dragged = useRef(false);
  const lastWheel = useRef(0);
  const bpos = Math.max(0, Math.min(n - 1, pos));
  const step = narrow ? 34 : 46;

  // 정보창이 닫히면 꺼낸 카드도 상자로(꺼낸 카드는 정보창이 열려 있는 동안만)
  const pulled = openId ? pulledId : null;

  const move = (d: number) => setPos((p) => Math.max(0, Math.min(n - 1, p + d)));
  const onWheel = (e: WheelEvent) => {
    const now = Date.now();
    if (now - lastWheel.current < 140) return;
    lastWheel.current = now;
    move(e.deltaY > 0 ? 1 : -1);
  };
  const onDown = (e: RPointerEvent) => {
    if (e.button !== 0) return;
    const sy = e.clientY;
    const p0 = bpos;
    dragged.current = false;
    const mv = (ev: PointerEvent) => {
      if (Math.abs(sy - ev.clientY) > 6) dragged.current = true;
      if (dragged.current) setPos(Math.max(0, Math.min(n - 1, p0 + Math.round((sy - ev.clientY) / step))));
    };
    const up = () => {
      window.removeEventListener("pointermove", mv);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      setTimeout(() => {
        dragged.current = false;
      }, 0);
    };
    window.addEventListener("pointermove", mv);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };

  const pull = (id: string) => {
    if (dragged.current) return;
    setPulled(id);
    open(id);
  };
  const putBack = () => {
    setPulled(null);
    if (openId) close();
  };
  const pulledCard = lines.flatMap((l) => ("card" in l && l.card.id === pulled ? [l.card] : []))[0] ?? null;
  const pb = pulledCard ? fitBox(pulledCard.s.card.ar, narrow ? 300 : 420, narrow ? 300 : 420) : { w: 0, h: 0 };

  return (
    <div className={v.box} data-testid="view-box">
      <div className={v.stg} onWheel={onWheel} onPointerDown={onDown}>
        <span className={v.hint3}>{narrow ? BOX.hintMobile : BOX.hintPc}</span>
        <div className={v.crate}>
          {lines.map((l, i) => {
            const id = "card" in l ? l.card.id : l.lock.id;
            const r = i - bpos;
            const hv = hov === id && !pulled;
            const y = (narrow ? 40 : 60) + r * step - (hv ? (narrow ? 26 : 40) : 0);
            const rx = hv ? 16 : 46;
            const sc = 1 + Math.min(r, 8) * 0.012;
            const gone = pulled === id || r < -1.5 || r > 11;
            const style = { transform: `translateY(${y}px) rotateX(${rx}deg) scale(${sc})`, zIndex: 100 + i, opacity: gone ? 0 : 1 };
            const hover = {
              onMouseEnter: () => setHov(id),
              onMouseLeave: () => setHov((h) => (h === id ? null : h)),
            };
            if ("lock" in l) {
              return (
                <div key={id} className={v.bc} style={style} data-gone={gone ? "1" : "0"} aria-hidden={gone || undefined} inert={gone || undefined} {...hover}>
                  <LockRowItem row={l.lock} look="tile" caption={false} ratio="460 / 290" role={role} postHref={ROUTES.post(boardId, l.lock.id)} onUnlocked={onUnlocked} />
                </div>
              );
            }
            const c = l.card;
            return (
              <button
                key={id}
                type="button"
                className={v.bc}
                style={style}
                data-gone={gone ? "1" : "0"}
                tabIndex={gone ? -1 : 0}
                aria-hidden={gone || undefined}
                aria-label={openAria(c.title)}
                onFocus={() => r !== 0 && setPos(i)}
                onClick={() => pull(c.id)}
                {...hover}
              >
                <SessionPic img={c.s.card.img} hidden={hidden(c)} top style={{ width: "100%", height: "100%" }} />
                <span className={v.lab}>
                  <span>{c.title}</span>
                  <span>{hm(c.min)}</span>
                </span>
              </button>
            );
          })}
        </div>
        <div className={v.lip} aria-hidden="true">
          {BOX.lip(n)}
        </div>
        <div className={v.nav}>
          <button type="button" aria-label={BOX.up} onClick={() => move(-1)} disabled={bpos <= 0}>
            <Icon name="chevronUp" size={16} />
          </button>
          <span aria-live="polite">
            {String(bpos + 1).padStart(2, "0")} / {String(n).padStart(2, "0")}
          </span>
          <button type="button" aria-label={BOX.down} onClick={() => move(1)} disabled={bpos >= n - 1}>
            <Icon name="chevronDown" size={16} />
          </button>
        </div>
        {pulledCard && (
          <>
            <div className={v.dim} onClick={putBack} aria-hidden="true" />
            <button
              type="button"
              className={[v.pull, still ? "" : v.pullIn].join(" ")}
              data-side={openId && !narrow ? "1" : "0"}
              style={{ width: pb.w, height: pb.h }}
              aria-label={BOX.putBack}
              onClick={putBack}
            >
              <SessionPic img={pulledCard.s.card.img} hidden={hidden(pulledCard)} fit="contain" style={{ width: "100%", height: "100%" }} />
            </button>
          </>
        )}
      </div>
    </div>
  );
}
