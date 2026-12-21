"use client";

/**
 * 캘린더 레이아웃 여섯의 달력 부분(F17 ② · 시안 8-7 · 8-8) — 칸 모양만 그려요(자료 · 누르기는 CalendarBody가 줘요).
 * 포스터 · 달력 한 장 · 동그라미 · 플래너 · 포토 캘린더 · 사진 위 달력.
 */

import type { CSSProperties, ReactNode } from "react";
import { useImageUrl } from "@/components/common/media/useImageUrl";
import type { StickerItem } from "@/lib/data/types";
import type { ImageRef } from "@/lib/media/refs";
import { CAL } from "@/lib/text/calendar";
import { addMonths, monthWeeks, rotate, ymParts } from "@/lib/widgets/calendarMath";
import type { Fit } from "@/lib/widgets/cfgParts";
import { picStyle } from "../content/WidgetPic";
import { StickerGlyph } from "./Sticker";
import styles from "./calendar.module.css";

export type DayItem = { key: string; name: string; color: string; alarm: "off" | "me" | "all"; range: string; id?: string; hol?: boolean; ann?: boolean };
export type Cell = {
  dk: string;
  d: number;
  inMonth: boolean;
  dow: number;
  items: DayItem[];
  sticker: StickerLook | null;
  today: boolean;
  sel: boolean;
  /** 달력 한 장의 강조 띠("" 아님 = 띠 · t 첫 주 · b 마지막 주 · tb 한 주뿐) */
  pl: "" | "m" | "t" | "b" | "tb";
};

/** 붙인 스티커 하나(무엇 · 크기 % · 좌우 · 위아래 0 ~ 100 · 50 = 처음 자리) */
export type StickerLook = { key: string; size: number; x: number; y: number };

export type GridProps = {
  layout: string;
  ym: string;
  ws: 0 | 1;
  weeks: Cell[][];
  /** 날짜를 누를 수 있으면(못 보는 손님 쪽이면 null — 칸이 단추가 아니에요 · D4 5-5) */
  onTap: ((c: Cell) => void) | null;
  mine: readonly StickerItem[];
  /** "이달 일정 N일" · "이달 일정 N개"(손님에게 숨길 땐 null) */
  dotsCount: number | null;
  ovCount: number | null;
  photo: { img: ImageRef | null; fit: Fit; zoom: number; x: number; y: number };
  /** 플래너의 메모 칸(제목 + 글) */
  notes: ReactNode;
};

const pad = (n: number) => String(n).padStart(2, "0");
const kc = (color: string) => ({ "--kc": color }) as CSSProperties;

function Bell() {
  return (
    <svg className={styles.bell} width="10" height="10" viewBox="0 0 12 12" aria-hidden="true">
      <path d="M3 8.5V5.6a3 3 0 0 1 6 0v2.9l1 1H2z" fill="currentColor" />
      <path d="M5 10.4h2" stroke="currentColor" strokeWidth="1.3" />
    </svg>
  );
}

function Stk({ c, mine }: { c: Cell; mine: readonly StickerItem[] }) {
  if (!c.inMonth || !c.sticker) return null;
  const s = c.sticker;
  const k = s.key.startsWith("u:") ? "img" : s.key;
  // 크기는 처음 크기의 배수 · 자리는 스티커 제 크기만큼 앞뒤로(50 = 처음 자리)
  const look = { "--ss": String(s.size / 100), "--sdx": `${(s.x - 50) * 2}%`, "--sdy": `${(s.y - 50) * 2}%` } as CSSProperties;
  return (
    <i className={styles.stk} data-k={k} style={look} data-testid="cal-sticker">
      <StickerGlyph sticker={s.key} mine={mine} />
    </i>
  );
}

function Mini({ ym, ws, cls }: { ym: string; ws: 0 | 1; cls?: string }) {
  const weeks = monthWeeks(ym, ws);
  return (
    <div className={`${styles.mini} ${cls ?? ""}`} aria-hidden="true">
      {rotate(CAL.WD_1, ws).map((l, i) => (
        <span key={`h${i}`} className={styles.h}>
          {l}
        </span>
      ))}
      {weeks.flat().map((c) => (
        <span key={c.dk} className={c.inMonth ? undefined : styles.o}>
          {c.d}
        </span>
      ))}
    </div>
  );
}

/** 사진 칸(사진은 맨 뒤 판 · 위에 큰 달 숫자 같은 글) — 사진이 없으면 빗금 */
function Pic({ photo, cls, children }: { photo: GridProps["photo"]; cls: string | undefined; children: ReactNode }) {
  const st = useImageUrl(photo.img);
  const url = st.status === "ok" ? st.image.url : null;
  return (
    <div className={cls} data-empty={url ? undefined : "1"} data-testid="cal-photo">
      <i className={styles.pi} style={url ? picStyle(url, photo.fit, photo.zoom, photo.x, photo.y) : undefined} />
      {children}
    </div>
  );
}

export function CalendarGrid(p: GridProps) {
  const { y, m } = ymParts(p.ym);
  const L = p.layout;
  const cellAttrs = (c: Cell) => ({
    "data-out": c.inMonth ? undefined : "1",
    "data-today": c.today && c.inMonth ? "1" : undefined,
    "data-sel": c.sel ? "1" : undefined,
    "data-dow": String(c.dow),
    "data-hol": c.items.some((x) => x.hol) ? "1" : undefined,
    "data-ev": c.inMonth && c.items.some((x) => !x.hol) ? "1" : undefined,
    "data-pl": c.pl || undefined,
  });
  const cellBox = (c: Cell, children: ReactNode) => {
    const attrs = { className: styles.cb, ...cellAttrs(c), "data-dk": c.dk };
    return p.onTap ? (
      <button key={c.dk} type="button" {...attrs} aria-label={CAL.cellAria(c.dk, c.inMonth ? c.items.length : 0)} aria-pressed={c.sel || undefined} onClick={() => p.onTap!(c)}>
        {children}
      </button>
    ) : (
      <div key={c.dk} {...attrs}>
        {children}
      </div>
    );
  };
  const chips = (c: Cell, n: number, cls: string | undefined) =>
    c.inMonth
      ? c.items.slice(0, n).map((e) => (
          <span key={e.key} className={cls} style={kc(e.color)}>
            {e.name}
            {cls === styles.evl && e.alarm !== "off" && <Bell />}
          </span>
        ))
      : null;
  const dots3 = (c: Cell) => (
    <span className={styles.dts}>
      {c.inMonth && c.items.slice(0, 3).map((e) => <i key={e.key} style={kc(e.color)} />)}
    </span>
  );
  const wdr = (list: readonly string[], cls?: string) => (
    <div className={`${styles.gw} ${cls ?? styles.wdr}`} aria-hidden="true">
      {rotate(list, p.ws).map((l, i) => (
        <span key={i}>{l}</span>
      ))}
    </div>
  );
  const rows = (render: (c: Cell) => ReactNode, rowCls: string | undefined = styles.gw) =>
    p.weeks.map((w, i) => (
      <div key={i} className={rowCls}>
        {w.map((c) => cellBox(c, render(c)))}
      </div>
    ));

  if (L === "poster") {
    return (
      <div className={styles.poster} data-testid="cal-grid">
        <div className={styles.hd}>
          <span className={styles.mon}>{CAL.EN[m]}</span>
          <Mini ym={addMonths(p.ym, 1)} ws={p.ws} />
        </div>
        {wdr(CAL.WD_EN, styles.wd)}
        <div className={styles.gr} role="group" aria-label={CAL.ym(y, m)}>
          {rows((c) => (
            <>
              <span className={styles.n}>
                <span>{c.inMonth ? c.d : ""}</span>
              </span>
              {chips(c, 2, styles.evl)}
              <Stk c={c} mine={p.mine} />
            </>
          ))}
        </div>
      </div>
    );
  }

  if (L === "sheet") {
    const nx = ymParts(addMonths(p.ym, 1));
    return (
      <div className={styles.sheetL} data-testid="cal-grid">
        <div className={styles.hd}>
          <span className={styles.mon}>{CAL.EN[m]}</span>
          <div className={styles.mid}>
            <span className={styles.circ}>{pad(m + 1)}</span>
            <span className={styles.yr}>
              {String(y).slice(0, 2)}
              <br />
              {String(y).slice(2)}
            </span>
          </div>
          <div className={styles.rt}>
            <span className={styles.nn}>{pad(nx.m + 1)}</span>
            <Mini ym={addMonths(p.ym, 1)} ws={p.ws} />
          </div>
        </div>
        <div className={styles.tb} role="group" aria-label={CAL.ym(y, m)}>
          {wdr(CAL.WD_SH)}
          {rows((c) => (
            <>
              {c.pl && <i className={styles.pl} />}
              <span className={styles.n}>{c.d}</span>
              <span className={styles.ev}>
                {chips(c, 1, styles.evl)}
                {c.inMonth && c.items.length > 1 && (
                  <span className={styles.evl} data-more="1">
                    {CAL.more(c.items.length - 1)}
                  </span>
                )}
              </span>
              <Stk c={c} mine={p.mine} />
            </>
          ))}
        </div>
      </div>
    );
  }

  if (L === "plan") {
    const pv = ymParts(addMonths(p.ym, -1));
    const nx = ymParts(addMonths(p.ym, 1));
    return (
      <div className={styles.plan} data-testid="cal-grid">
        <div className={styles.rail}>
          <span className={styles.vm}>{CAL.CAP[m]}</span>
          <div>
            <div className={styles.mt}>
              {CAL.CAP[pv.m]} {pv.y}
            </div>
            <Mini ym={addMonths(p.ym, -1)} ws={p.ws} />
          </div>
          <div>
            <div className={styles.mt}>
              {CAL.CAP[nx.m]} {nx.y}
            </div>
            <Mini ym={addMonths(p.ym, 1)} ws={p.ws} />
          </div>
        </div>
        <div className={styles.main}>
          <div className={styles.top}>
            <span>{pad(m + 1)}</span>
            <span>{y}</span>
          </div>
          {wdr(CAL.WD_EN)}
          <div className={styles.gr} role="group" aria-label={CAL.ym(y, m)}>
            {rows((c) => (
              <>
                <span className={styles.n}>{c.inMonth ? pad(c.d) : ""}</span>
                {chips(c, 2, styles.chip)}
                {c.inMonth && c.items.length > 2 && <span className={styles.more}>{CAL.more(c.items.length - 2)}</span>}
                <Stk c={c} mine={p.mine} />
              </>
            ))}
          </div>
          {p.notes}
        </div>
      </div>
    );
  }

  if (L === "photo") {
    return (
      <div className={styles.photo} data-testid="cal-grid">
        <Pic photo={p.photo} cls={styles.ph}>
          <div className={styles.ov}>
            <span className={styles.bn}>{pad(m + 1)}</span>
            <span className={styles.sub}>
              {CAL.ENF[m]}
              <br />
              {y}
            </span>
          </div>
        </Pic>
        <div className={styles.body} role="group" aria-label={CAL.ym(y, m)}>
          {wdr(CAL.WD_1)}
          {rows((c) => (
            <>
              <span className={styles.n}>{c.inMonth ? c.d : ""}</span>
              {dots3(c)}
              <Stk c={c} mine={p.mine} />
            </>
          ))}
        </div>
      </div>
    );
  }

  if (L === "ovl") {
    return (
      <div className={styles.ovl} data-testid="cal-grid">
        <Pic photo={p.photo} cls={styles.ob}>
          <div className={styles.oL}>
            <span className={styles.om}>{pad(m + 1)}</span>
            <span className={styles.oy}>
              {CAL.ENF[m]} · {y}
            </span>
            {p.ovCount !== null && (
              <span className={styles.oc} data-testid="cal-count">
                {CAL.ovCount(p.ovCount)}
              </span>
            )}
          </div>
          <div className={styles.oR} role="group" aria-label={CAL.ym(y, m)}>
            {wdr(CAL.WD_1)}
            {rows((c) => (
              <>
                <span className={styles.n}>{c.inMonth ? c.d : ""}</span>
                {dots3(c)}
                <Stk c={c} mine={p.mine} />
              </>
            ))}
          </div>
        </Pic>
      </div>
    );
  }

  // 동그라미(처음 모습의 예시 위젯)
  return (
    <div className={styles.dots} data-testid="cal-grid">
      <span className={styles.mon}>{pad(m + 1)}</span>
      {wdr(CAL.WD_KO)}
      <div role="group" aria-label={CAL.ym(y, m)}>
        {rows(
          (c) => (
            <>
              <span className={styles.n}>{c.inMonth ? pad(c.d) : ""}</span>
              <Stk c={c} mine={p.mine} />
            </>
          ),
          styles.wk,
        )}
      </div>
      {p.dotsCount !== null && (
        <div className={styles.lg}>
          <span>
            <i />
            {CAL.dotsLegend}
          </span>
          <span data-testid="cal-count">{CAL.dotsCount(p.dotsCount)}</span>
        </div>
      )}
    </div>
  );
}
