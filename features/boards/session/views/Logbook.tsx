"use client";

/**
 * L3 로그북 표(시안 9-1 · 9-2) — NO. · 날짜 · 작은 그림 · 시나리오 · 룰 · 참여자 · 태그 · 플레이 시간.
 * 줄을 누르면 그 줄 아래로 펼쳐져요: 왼쪽에 카드(원본 비율) · 날짜별 시간 · 메모(폰은 참여자) · 링크 · [정보 전체].
 * 폰은 한 줄 목록(작은 그림 · 제목 · 날짜 · 룰 · 플레이 시간). 잠긴 세션은 잠금 줄.
 */

import { Fragment, useState } from "react";
import { LockRowItem } from "@/components/common/LockRow";
import { ROUTES } from "@/lib/routes";
import { LOGBOOK, dK, hm, hmK } from "@/lib/text/session";
import { SessionPic, fitBox } from "../SessionPic";
import type { SessionCard, ViewProps } from "./types";
import v from "./views.module.css";

export function Logbook({ lines, hidden, narrow, role, boardId, onUnlocked, links }: ViewProps) {
  const [ex, setEx] = useState<string | null>(null);
  const toggle = (id: string) => setEx((cur) => (cur === id ? null : id));

  const detail = (c: SessionCard) => {
    const box = fitBox(c.s.card.ar, narrow ? 110 : 170, narrow ? 150 : 220);
    return (
      <div className={v.exb}>
        <span className={v.exc} style={{ width: box.w, height: box.h }}>
          <SessionPic img={c.s.card.img} hidden={hidden(c)} style={{ width: "100%", height: "100%" }} />
        </span>
        <div className={v.dl}>
          {c.s.dates.map((x, i) => (
            <div key={`${x.d}-${i}`}>
              {dK(x.d)} · <b>{hm(x.min)}</b>
            </div>
          ))}
          <div className={v.mu}>{narrow ? c.s.who.join(" · ") : c.s.memo}</div>
        </div>
        <div className={v.lks}>{links(c, narrow)}</div>
      </div>
    );
  };

  if (narrow) {
    return (
      <div className={v.logM} data-testid="view-log">
        {lines.map((l) => {
          if ("lock" in l) return <LockRowItem key={l.lock.id} row={l.lock} role={role} postHref={ROUTES.post(boardId, l.lock.id)} onUnlocked={onUnlocked} />;
          const c = l.card;
          const t = fitBox(c.s.card.ar, 38, 38);
          const opened = ex === c.id;
          return (
            <Fragment key={c.id}>
              <button type="button" className={v.mrow} aria-expanded={opened} onClick={() => toggle(c.id)}>
                <span className={v.mth}>
                  <SessionPic img={c.s.card.img} hidden={hidden(c)} mark={false} style={{ width: t.w, height: t.h }} />
                </span>
                <span className={v.tx}>
                  <b>{c.title}</b>
                  <span>{[dK(c.first), c.s.rule].filter(Boolean).join(" · ")}</span>
                </span>
                <span className={v.du}>{hm(c.min)}</span>
              </button>
              {opened && detail(c)}
            </Fragment>
          );
        })}
      </div>
    );
  }

  return (
    <div className={v.log} data-testid="view-log">
      <table className={v.lt}>
        <caption className={v.srOnly}>{LOGBOOK.caption}</caption>
        <thead>
          <tr>
            <th scope="col">{LOGBOOK.head.no}</th>
            <th scope="col">{LOGBOOK.head.date}</th>
            <th scope="col" aria-hidden="true" />
            <th scope="col">{LOGBOOK.head.title}</th>
            <th scope="col">{LOGBOOK.head.rule}</th>
            <th scope="col">{LOGBOOK.head.who}</th>
            <th scope="col">{LOGBOOK.head.tags}</th>
            <th scope="col" className={v.right}>
              {LOGBOOK.head.time}
            </th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l, i) => {
            if ("lock" in l) {
              return (
                <tr key={l.lock.id} className={v.lockTr}>
                  <td className={v.no}>{String(i + 1).padStart(2, "0")}</td>
                  <td colSpan={7}>
                    <LockRowItem row={l.lock} role={role} postHref={ROUTES.post(boardId, l.lock.id)} onUnlocked={onUnlocked} />
                  </td>
                </tr>
              );
            }
            const c = l.card;
            const opened = ex === c.id;
            return (
              <Fragment key={c.id}>
                <tr className={v.lr} data-open={opened ? "1" : "0"} onClick={() => toggle(c.id)}>
                  <td className={v.no}>{c.no}</td>
                  <td className={v.dt}>{dK(c.first)}</td>
                  <td className={v.thc}>
                    <SessionPic img={c.s.card.img} hidden={hidden(c)} mark={false} style={{ width: 34, height: 34 }} />
                  </td>
                  <td className={v.tt}>
                    <button type="button" className={v.rowBtn} aria-expanded={opened} onClick={(e) => (e.stopPropagation(), toggle(c.id))}>
                      {c.title}
                    </button>
                  </td>
                  <td>{c.s.rule}</td>
                  <td>{c.s.who.join(" · ")}</td>
                  <td className={v.mu}>{c.tags.map((t) => `#${t}`).join(" ")}</td>
                  <td className={v.tmc} title={hmK(c.min)}>
                    {hm(c.min)}
                  </td>
                </tr>
                {opened && (
                  <tr className={v.ex}>
                    <td />
                    <td colSpan={7}>{detail(c)}</td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
