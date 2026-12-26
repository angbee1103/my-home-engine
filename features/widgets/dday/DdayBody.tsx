"use client";

/**
 * D-day 위젯의 안(F17 · 시안 8-5 · 8-6) — 레이아웃 셋: 가로 넘김(한 화면에 셋) · 세로 목록 · 한 장씩(사진이 배경).
 *
 * - 디데이는 문이 줘요(view.ddays — 멤버부터 · "손님에게 디데이 보이기"를 켜면 누구나. 꺼져 있으면 위젯 자체가 안 와요 — D4 5-5).
 * - 날수는 홈의 시간대로 셈해요(lib/widgets/ddayMath.ts). 세는 법 · 숫자 모양 · 다음 기념일 · 글자 세 곳은 위젯 안 설정.
 * - 주인 쪽(디데이를 고칠 수 있는 사람)에게만 [+ 디데이 추가](시안 그대로 — 늘 보여요).
 *   이름 · 한 줄 글은 서랍을 연 동안 위젯 안에서 바로 눌러 고쳐요(D4 5-4) — 칸에서 나가면 저장.
 * - "한 장씩"은 저절로 넘길 수 있어요(설정 auto초 · 처음엔 끔 · 2026-12-16): 끝까지 가면 처음으로. 배너처럼 위젯 안쪽을 쓰는 동안 · 서랍을 연 동안은
 *   쉬고, 손으로 넘기면 그때부터 다시 세요. 동작 줄이기 · 모션 끄기면 스르륵 없이 바로 바뀌어요(CSS).
 * - 넘기기: 화살표 · 옆으로 밀기(마우스 · 손가락 · 펜 공용). 크기는 위젯 폭을 따라 같이 커져요(시안 cqw).
 */

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { isOk } from "@/lib/auth/can";
import { useToast } from "@/components/common/toast/ToastProvider";
import { dday_create, dday_update } from "@/lib/data";
import type { DdayView } from "@/lib/data/types";
import { useCan } from "@/lib/data/useDoor";
import { WIDGET_CFG_LIMITS } from "@/lib/config/limits";
import { DDAY, W_COMMON } from "@/lib/text/widgetContent";
import { ddayText, readDday, type DdayCfg } from "@/lib/widgets/content";
import { countDday } from "@/lib/widgets/ddayMath";
import type { WidgetBodyProps } from "../registry";
import { useDrawer } from "../drawer/DrawerProvider";
import { useWidgetView } from "../viewState";
import { WidgetPic } from "../content/WidgetPic";
import { useSwipe } from "@/lib/shell/useSwipe";
import styles from "./dday.module.css";

type Shown = DdayView & { pre: string; num: string; suf: string; date: string; next: string };

/** 숫자의 대략 폭(em) — 네 자리(D+1000)부터 칸에 맞게 작아지게 CSS가 써요. 숫자는 폭이 같고, "일째"는 두 글자 */
const numWidth = (d: Shown) => ({ "--em": (d.num.length * 0.6 + d.suf.length * 0.96).toFixed(2) }) as CSSProperties;

export function shownOf(d: DdayView, cfg: DdayCfg): Shown {
  const c = countDday(d.since, { from1: cfg.from1, ann: cfg.ann });
  return {
    ...d,
    pre: c.future ? DDAY.dminus : cfg.fmt === "dplus" ? ddayText(cfg, "pre") : "",
    num: String(c.num),
    suf: !c.future && cfg.fmt === "nth" ? DDAY.nth : "",
    date: c.date,
    next: c.future ? DDAY.untilStart(c.num) : c.next ? DDAY.untilNext(c.next.name, c.next.left) : "",
  };
}

export function DdayBody({ widget: w, editing, mobile }: WidgetBodyProps) {
  const cfg = readDday(w.cfg);
  const ask = useCan();
  const manage = isOk(ask("dday.manage"));
  const drawer = useDrawer();
  const toast = useToast();
  const items = (w.view?.ddays ?? []).map((d) => shownOf(d, cfg));
  const n = items.length;
  const [pg, setPg] = useState(0);
  const [busy, setBusy] = useState(false);

  const add = async () => {
    if (busy) return;
    setBusy(true);
    const r = await dday_create(undefined, w.id).catch(() => null);
    setBusy(false);
    if (!r || !r.ok) {
      toast.show(r && !r.ok && r.error === "blocked" ? DDAY.full(WIDGET_CFG_LIMITS.ddays) : W_COMMON.saveFailed);
      return;
    }
    await drawer.refresh();
    toast.show(DDAY.added);
  };

  // 좁은 칸(모바일 홈의 반 칸 · 300px 아래)에서는 가로 넘김도 한 장씩(시안 1-2의 작은 디데이처럼)
  const box = useRef<HTMLDivElement | null>(null);
  const narrow = useNarrowBox(box);
  const per = w.layout === "poster" ? 1 : narrow ? 1 : 3;
  const total = w.layout === "row" ? n + (manage ? 1 : 0) : n;
  const pages = Math.max(1, Math.ceil(total / per));
  const cur = Math.min(pg, pages - 1);
  const [turned, setTurned] = useState(false);
  const go = (d: number) => {
    setPg(Math.max(0, Math.min(pages - 1, cur + d)));
    setTurned(true);
  };
  const active = useWidgetView().active === w.id;
  const auto = w.layout === "poster" ? cfg.auto : 0;
  useEffect(() => {
    if (!auto || active || editing || pages < 2) return;
    const t = setTimeout(() => {
      setPg((cur + 1) % pages);
      setTurned(true);
    }, auto * 1000);
    return () => clearTimeout(t);
  }, [auto, active, editing, pages, cur]);
  const swipe = useSwipe((d) => go(d));

  const addBtn = manage ? (
    <button type="button" className={styles.ad} onClick={() => void add()} disabled={busy} data-testid="dday-add">
      <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
        <path d="M6 1.5v9M1.5 6h9" stroke="currentColor" strokeWidth="1.6" />
      </svg>
      <span>{ddayText(cfg, "add")}</span>
    </button>
  ) : null;

  const pager = (
    <>
      <span className={styles.pg}>
        {cur + 1} / {pages}
      </span>
      <button type="button" className={styles.nb} aria-label={DDAY.prev} onClick={() => go(-1)} disabled={cur === 0}>
        <Chev d="l" />
      </button>
      <button type="button" className={styles.nb} aria-label={DDAY.next} onClick={() => go(1)} disabled={cur >= pages - 1}>
        <Chev d="r" />
      </button>
    </>
  );

  if (n === 0 && !manage) {
    return (
      <div className={styles.wb} data-mob={mobile ? "1" : undefined}>
        <p className={styles.empty}>{DDAY.empty}</p>
      </div>
    );
  }

  const name = (d: Shown, cls?: string) =>
    editing && manage ? <EditName key={`n-${d.id}-${d.name}`} d={d} className={`${styles.ti} ${styles.nm} ${cls ?? ""}`} /> : <span className={`${styles.nm} ${cls ?? ""}`}>{d.name}</span>;
  const line = (d: Shown, cls?: string) =>
    editing && manage ? <EditLine key={`l-${d.id}-${d.line}`} d={d} className={`${styles.ti} ${styles.memo} ${cls ?? ""}`} /> : d.line ? <span className={`${styles.memo} ${cls ?? ""}`}>{d.line}</span> : null;
  // 사진을 "넣기"로 두고 아직 안 고른 칸은 서랍을 연 동안만 빈 칸으로 보여요(보는 사람에게는 칸째 안 보임)
  const pic = (d: Shown, cls?: string) =>
    d.photo.on && (d.photo.img || (editing && manage)) ? (
      <div className={`${styles.phw} ${cls ?? ""}`} data-fit={d.photo.fit}>
        <WidgetPic img={d.photo.img} fit={d.photo.fit} zoom={d.photo.zoom} x={d.photo.x} y={d.photo.y} empty={DDAY.photo} />
      </div>
    ) : null;

  if (w.layout === "list") {
    return (
      <div className={styles.wb} data-layout="list" data-mob={mobile ? "1" : undefined} role="group" aria-label={DDAY.layoutAria(w.name)}>
        <div className={`${styles.ls} ${styles.scr}`}>
          {n === 0 && <p className={styles.empty}>{DDAY.empty}</p>}
          {items.map((d, i) => (
            <div key={d.id} className={styles.lr} data-cell="" data-testid="dday-item">
              <div className={styles.lh}>
                <span className={styles.ix}>{DDAY.no(i + 1)}</span>
                <i className={styles.rule} />
                <span className={styles.dt}>
                  {d.date} · {d.next}
                </span>
              </div>
              <span className={styles.lnum} style={numWidth(d)} data-testid="dday-num">
                <small>{d.pre}</small>
                {d.num}
                {d.suf}
              </span>
              {name(d)}
              {line(d)}
              {pic(d, styles.wide)}
            </div>
          ))}
        </div>
        <div className={styles.ft}>
          {addBtn}
          <span className={styles.pg}>{DDAY.count(n)}</span>
        </div>
      </div>
    );
  }

  if (w.layout === "poster") {
    const d = items[cur];
    const onPh = !!d && d.photo.on && !!d.photo.img && d.photo.fit === "cover";
    return (
      <div className={styles.wb} data-layout="poster" data-mob={mobile ? "1" : undefined} role="group" aria-label={DDAY.layoutAria(w.name)}>
        <div key={d?.id ?? "none"} className={styles.po} data-cell="" data-onph={onPh ? "1" : undefined} data-turned={turned ? "1" : undefined} {...swipe.handlers}>
          {d ? (
            <>
              {pic(d, styles.bg)}
              <div className={styles.top}>
                <span className={styles.ix}>
                  {DDAY.no(cur + 1)} / {String(n).padStart(2, "0")}
                </span>
                <span className={styles.dt}>{d.next}</span>
              </div>
              <div className={styles.ttl} data-testid="dday-item">
                {name(d)}
                {line(d)}
              </div>
              <div className={styles.bot} data-rule={d.photo.rule ? undefined : "0"}>
                <span className={styles.dt}>
                  {ddayText(cfg, "since")}
                  <br />
                  {d.date}
                </span>
                <div className={styles.bn}>
                  <span className={styles.pre}>{d.pre}</span>
                  <span className={styles.pnum} style={numWidth(d)} data-testid="dday-num">
                    {d.num}
                    {d.suf}
                  </span>
                </div>
              </div>
            </>
          ) : (
            <p className={styles.empty}>{DDAY.empty}</p>
          )}
        </div>
        <div className={styles.ft}>
          {addBtn}
          {pager}
        </div>
      </div>
    );
  }

  // 가로 넘김(처음 레이아웃)
  const cells: (Shown | "add" | null)[] = [...items, ...(manage ? (["add"] as const) : [])].slice(cur * per, cur * per + per);
  while (cells.length < per) cells.push(null);
  return (
    <div ref={box} className={styles.wb} data-layout="row" data-narrow={narrow ? "1" : undefined} data-mob={mobile ? "1" : undefined} role="group" aria-label={DDAY.layoutAria(w.name)}>
      <div className={styles.rw} {...swipe.handlers}>
        {cells.map((d, i) =>
          d === "add" ? (
            <div key="add" className={styles.rc}>
              <button type="button" className={styles.addc} onClick={() => void add()} disabled={busy}>
                <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
                  <path d="M6 1.5v9M1.5 6h9" stroke="currentColor" strokeWidth="1.6" />
                </svg>
                <span>{ddayText(cfg, "add")}</span>
              </button>
            </div>
          ) : d ? (
            <div key={d.id} className={styles.rc} data-cell="" data-testid="dday-item">
              <span className={styles.pre}>{d.pre}</span>
              <span className={styles.rnum} style={numWidth(d)} data-testid="dday-num">
                {d.num}
                {d.suf}
              </span>
              {name(d)}
              {pic(d)}
              {line(d)}
            </div>
          ) : (
            <div key={`e${i}`} className={styles.rc} />
          ),
        )}
      </div>
      <div className={styles.ft}>
        {addBtn}
        {pager}
      </div>
    </div>
  );
}

/** 칸 폭이 300px보다 좁은가(ResizeObserver — 창 크기를 바꾸면 다시 봐요) */
function useNarrowBox(ref: { current: HTMLElement | null }): boolean {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([e]) => setNarrow((e?.contentRect.width ?? 999) < 300));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return narrow;
}

/** 위젯 안에서 바로 고치기(서랍을 연 동안 · 칸에서 나가거나 Enter면 저장) */
function EditName({ d, className }: { d: Shown; className: string }) {
  const drawer = useDrawer();
  const toast = useToast();
  const [v, setV] = useState(d.name);
  const save = async () => {
    const t = v.trim();
    if (t === d.name) return;
    if (!t) {
      setV(d.name);
      toast.show(DDAY.nameBad);
      return;
    }
    const r = await dday_update(d.id, { name: t }).catch(() => null);
    if (!r || !r.ok) {
      setV(d.name);
      toast.show(W_COMMON.saveFailed);
      return;
    }
    void drawer.refresh();
  };
  return (
    <input
      className={className}
      value={v}
      maxLength={WIDGET_CFG_LIMITS.ddayName}
      aria-label={DDAY.nameAria}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => void save()}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
      }}
    />
  );
}

function EditLine({ d, className }: { d: Shown; className: string }) {
  const drawer = useDrawer();
  const toast = useToast();
  const [v, setV] = useState(d.line);
  const save = async () => {
    if (v === d.line) return;
    const r = await dday_update(d.id, { line: v }).catch(() => null);
    if (!r || !r.ok) {
      setV(d.line);
      toast.show(W_COMMON.saveFailed);
      return;
    }
    void drawer.refresh();
  };
  return (
    <textarea
      className={className}
      rows={1}
      value={v}
      maxLength={WIDGET_CFG_LIMITS.ddayLine}
      aria-label={DDAY.lineAria}
      onChange={(e) => setV(e.target.value.replace(/\n/g, " "))}
      onBlur={() => void save()}
      onPointerDown={(e) => e.stopPropagation()}
    />
  );
}

function Chev({ d }: { d: "l" | "r" }) {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
      <path d={d === "l" ? "M9 2.5L4.5 7 9 11.5" : "M5 2.5L9.5 7 5 11.5"} fill="none" stroke="currentColor" strokeWidth="1.7" />
    </svg>
  );
}
