"use client";

/**
 * L1 아카이브 그리드(시안 9-1 · 9-2) — 줄마다 높이를 맞추고 폭은 그림 비율대로(**자르지 않는 줄 맞춤**).
 * PC: 왼쪽 세로 글씨 "TRPG SESSION ARCHIVE" · "N SESSIONS · 48H 3M". 카드 위 얇은 선 + 제목 · 오른쪽 아래 날짜.
 * 마우스를 올리면 그림이 살짝 밝아지고 선이 그어지며 날짜 자리에 플레이 시간. 처음에는 하나씩 올라와요(동작 줄이기 · 모션 끄기면 가만히).
 * 폰: 세로 글씨 없이 좁은 줄 · 누르면 정보창.
 * 편집(고르기) 중에는 누르면 골라요(정보창 대신 — 다섯 보기 모두 편집 중에는 이 모양이에요).
 */

import type { CSSProperties } from "react";
import type { ListSelection } from "@/components/common/list/ListShell";
import { LockRowItem } from "@/components/common/LockRow";
import { Icon } from "@/components/icons/Icon";
import { SESSION_CARD_MIN_W } from "@/lib/config/limits";
import { ROUTES } from "@/lib/routes";
import { GRID, dEn, hm, openAria } from "@/lib/text/session";
import { SessionPic } from "../SessionPic";
import type { SessionLine, ViewProps } from "./types";
import { useSize } from "./useWidth";
import v from "./views.module.css";

const LOCK_AR = 0.75;
type Placed = { line: SessionLine; w: number; h: number; d: number };

/** 자르지 않는 줄 맞춤 — 그 줄의 높이가 TH 이하가 되면 줄을 끊어요(시안 그대로) · 마지막 줄은 TH 높이 */
function justify(lines: SessionLine[], width: number, gap: number, target: number): Placed[][] {
  const rows: Placed[][] = [];
  let cur: SessionLine[] = [];
  let sum = 0;
  let k = 0;
  // 아주 길쭉한 그림도 카드 폭이 SESSION_CARD_MIN_W 밑으로 안 줄게 — 그 몫은 그림을 가운데 맞춰 잘라요(F23 나-02)
  const minAr = SESSION_CARD_MIN_W / target;
  const arOf = (l: SessionLine) => Math.max(minAr, "card" in l ? l.card.s.card.ar : LOCK_AR);
  for (const l of lines) {
    cur.push(l);
    sum += arOf(l);
    const h = (width - gap * (cur.length - 1)) / sum;
    if (h <= target) {
      rows.push(cur.map((x) => ({ line: x, w: Math.floor(h * arOf(x)), h: Math.round(h), d: k++ * 0.05 })));
      cur = [];
      sum = 0;
    }
  }
  if (cur.length) rows.push(cur.map((x) => ({ line: x, w: Math.round(Math.min(target, width / arOf(x)) * arOf(x)), h: Math.round(Math.min(target, width / arOf(x))), d: k++ * 0.05 })));
  return rows;
}

export function Grid({ lines, open, openId, hidden, narrow, role, boardId, onUnlocked, sel }: ViewProps & { sel?: ListSelection }) {
  const [ref, size] = useSize<HTMLDivElement>();
  const gap = narrow ? 10 : 22;
  const rows = size.w > 0 ? justify(lines, size.w, gap, narrow ? 130 : 210) : [];
  const cards = lines.flatMap((l) => ("card" in l ? [l.card] : []));
  const min = cards.reduce((a, c) => a + c.min, 0);

  return (
    <div className={v.grid} data-testid="view-grid">
      {!narrow && (
        <div className={v.side} aria-hidden="true">
          <span className={v.vt}>{GRID.side}</span>
          <span className={v.vb}>{GRID.sideSub(cards.length, min)}</span>
        </div>
      )}
      <div className={v.gw}>
        <div ref={ref}>
        {rows.map((row, i) => (
          <div className={v.row} key={i} style={{ gap }}>
            {row.map(({ line, w, h, d }) => {
              const style = { width: w, ["--d" as string]: `${d}s` } as CSSProperties;
              if ("lock" in line) {
                return (
                  <div key={line.lock.id} className={v.gi} style={style} data-lock="1">
                    <div className={v.ln} aria-hidden="true" />
                    <div style={{ height: h }} className={v.lockBox}>
                      <LockRowItem row={line.lock} look="tile" caption={false} ratio={`${w} / ${h}`} role={role} postHref={ROUTES.post(boardId, line.lock.id)} onUnlocked={onUnlocked} />
                    </div>
                    <div className={v.ft} aria-hidden="true" />
                  </div>
                );
              }
              const c = line.card;
              const editing = !!sel?.editing;
              const can = editing && sel!.canSelect(c.item);
              const picked = editing && sel!.isSelected(c.id);
              return (
                <button
                  key={c.id}
                  type="button"
                  className={v.gi}
                  style={style}
                  data-open={openId === c.id ? "1" : "0"}
                  data-picked={picked ? "1" : "0"}
                  aria-label={editing ? c.title : openAria(c.title)}
                  aria-pressed={editing ? picked : undefined}
                  disabled={editing && !can}
                  onClick={() => (editing ? sel!.toggle(c.id) : open(c.id))}
                >
                  <span className={v.ln}>{c.title}</span>
                  <SessionPic img={c.s.card.img} hidden={hidden(c)} className={v.giPic} style={{ width: w, height: h }} />
                  <span className={v.ft}>
                    <span className={v.dt}>{dEn(c.first)}</span>
                    <span className={v.tm}>
                      <Icon name="clock" size={11} />
                      {hm(c.min)}
                    </span>
                  </span>
                  {editing && (
                    <span className={v.check} data-on={picked ? "1" : "0"} aria-hidden="true">
                      {picked && <Icon name="check" size={16} />}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ))}
        </div>
      </div>
    </div>
  );
}
