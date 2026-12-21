"use client";

/**
 * L2 플레이리스트(시안 9-1 · 9-2) — 왼쪽 큰 카드(원본 비율) · 제목 · 룰 · 참여자 · 플레이 시간 막대(가장 긴 세션 대비) · 링크,
 * 오른쪽 "지금 보는 세션" / "다른 세션 · N"(작은 그림 · 제목 · 룰 · 참여자 · 태그 · 5:32). 고르면 카드가 바뀌며 막대가 다시 차요.
 * 큰 카드 · [정보 전체]를 누르면 정보창. 폰은 위아래로 쌓여요. 잠긴 세션은 다른 세션 줄에 잠금 줄로만 나와요.
 */

import { useState } from "react";
import { LockRowItem } from "@/components/common/LockRow";
import { ROUTES } from "@/lib/routes";
import { PLAY, dK, hm, openAria } from "@/lib/text/session";
import { SessionPic, fitBox } from "../SessionPic";
import type { SessionCard, ViewProps } from "./types";
import v from "./views.module.css";

export function Playlist({ lines, maxMin, open, hidden, narrow, role, boardId, onUnlocked, links }: ViewProps) {
  const cards = lines.flatMap((l) => ("card" in l ? [l.card] : []));
  const [curId, setCurId] = useState<string | null>(null);
  const [turn, setTurn] = useState(0);
  const cur = cards.find((c) => c.id === curId) ?? cards[0] ?? null;
  const pick = (c: SessionCard) => {
    setCurId(c.id);
    setTurn((t) => t + 1);
  };
  const big = cur ? fitBox(cur.s.card.ar, narrow ? 300 : 420, narrow ? 300 : 420) : { w: 0, h: 0 };
  const thumb = (c: SessionCard) => fitBox(c.s.card.ar, narrow ? 38 : 42, narrow ? 38 : 42);
  const pct = cur && maxMin > 0 ? `${Math.round((cur.min / maxMin) * 100)}%` : "0%";
  const others = lines.filter((l) => !("card" in l) || l.card.id !== cur?.id);

  return (
    <div className={v.play} data-testid="view-play">
      <div className={v.lf}>
        {cur ? (
          <>
            <div className={v.cvb}>
              <button type="button" key={`cv-${cur.id}-${turn}`} className={[v.cv, v.fade].join(" ")} style={{ width: big.w, height: big.h }} aria-label={openAria(cur.title)} onClick={() => open(cur.id)}>
                <SessionPic img={cur.s.card.img} hidden={hidden(cur)} style={{ width: "100%", height: "100%" }} />
              </button>
            </div>
            <div className={[v.ti, v.fade].join(" ")} key={`ti-${cur.id}-${turn}`}>
              <b>{cur.title}</b>
              <span>{[cur.s.rule, cur.s.who.join(" · ")].filter(Boolean).join(" · ")}</span>
            </div>
            <div className={v.bar} style={{ width: narrow ? 300 : 420 }}>
              <div className={v.tr}>
                <i key={`bar-${cur.id}-${turn}`} className={v.grow} style={{ width: pct }} />
              </div>
              <div className={v.nums}>
                <span>{dK(cur.first)}</span>
                <span>
                  {hm(cur.min)} / {PLAY.longest(hm(maxMin))}
                </span>
              </div>
            </div>
            <div className={v.lk}>{links(cur)}</div>
          </>
        ) : null}
      </div>
      <div className={v.rt}>
        {cur && (
          <>
            <p className={v.sec}>{PLAY.now}</p>
            <p className={v.now}>{cur.title}</p>
            <Row c={cur} on thumb={thumb(cur)} hidden={hidden(cur)} onPick={() => open(cur.id)} />
          </>
        )}
        <p className={v.sec}>{PLAY.others(others.length)}</p>
        <div className={v.prList}>
          {others.map((l) =>
            "lock" in l ? (
              <LockRowItem key={l.lock.id} row={l.lock} role={role} postHref={ROUTES.post(boardId, l.lock.id)} onUnlocked={onUnlocked} />
            ) : (
              <Row key={l.card.id} c={l.card} thumb={thumb(l.card)} hidden={hidden(l.card)} onPick={() => pick(l.card)} />
            ),
          )}
        </div>
      </div>
    </div>
  );
}

function Row({ c, on = false, thumb, hidden, onPick }: { c: SessionCard; on?: boolean; thumb: { w: number; h: number }; hidden: boolean; onPick: () => void }) {
  return (
    <button type="button" className={v.pr} data-on={on ? "1" : "0"} onClick={onPick} aria-label={on ? openAria(c.title) : c.title}>
      <span className={v.th}>
        <SessionPic img={c.s.card.img} hidden={hidden} mark={false} style={{ width: thumb.w, height: thumb.h }} />
      </span>
      <span className={v.tx}>
        <b>{c.title}</b>
        <span>{[c.s.rule, c.s.who.join(" · ")].filter(Boolean).join(" · ")}</span>
      </span>
      <span className={v.tg}>{c.tags.map((t) => `#${t}`).join(" ")}</span>
      <span className={v.du}>{hm(c.min)}</span>
    </button>
  );
}
