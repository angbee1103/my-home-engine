"use client";

/**
 * 캘린더 · 설정 탭 셋(F17 ② · 시안 8-7 오른쪽 패널) — 일정 · 보기 · 사진. 스티커 탭은 CalendarStickers.tsx.
 *
 * - 일정 탭: **위젯이 지금 보여 주는 달**의 일정(calBus — 시안처럼 패널과 위젯이 같은 달을 봐요)을 줄마다 바로 고쳐요
 *   (날짜 · 이름 · 끝나는 날 · 색 · 알림 — 칸에서 나가면 저장). 일정 색 넷과 이름(모든 테마의 캘린더가 같이 써요).
 *   일정 · 색은 **모든 테마가 같이 쓰는 기록**이에요(D3 6장) — 여기서 고치면 다른 캘린더에도 바로.
 * - 보기 탭: 주 시작 · 공휴일 · 디데이 기념일 · 붙인 스티커(모두에게 / 일정이 보이는 사람에게 / 숨기기 — 2026-12-16) · 달력 한 장의 강조 띠 ·
 *   플래너 메모 제목(이 위젯의 설정) +
 *   맨 아래 "손님에게 일정 보이기"(D4 5-5 — 홈 전체 스위치 하나 · 모든 테마의 캘린더에 같이).
 * - 사진 탭: 포토 캘린더 · 사진 위 달력의 사진 — 앨범 태그에서 달마다 / 달마다 직접 · 사진 모양 · 확대 · 좌우 · 위아래.
 */

import { useRef, useState, type CSSProperties } from "react";
import { useDelete } from "@/components/common/delete/DeleteProvider";
import { useToast } from "@/components/common/toast/ToastProvider";
import { useTheme } from "@/components/shell/ThemeProvider";
import { calendar_color_set, calendar_event_create, calendar_event_delete, calendar_event_update, calendar_month, guest_show_set, list_boards } from "@/lib/data";
import type { BoardItem, CalendarEventItem, CalendarMonth } from "@/lib/data/types";
import { useDoor, useRefreshDoors } from "@/lib/data/useDoor";
import { CAL_LIMITS, DECO_RANGE, SAVE_WAIT, WIDGET_CFG_LIMITS } from "@/lib/config/limits";
import { EVENT_ALERTS } from "@/lib/config/keys";
import { CAL } from "@/lib/text/calendar";
import { W_COMMON } from "@/lib/text/widgetContent";
import { cleanTag, type Fit } from "@/lib/widgets/cfgParts";
import { CAL_STK, CAL_TX_0, readCalendar, type CalendarCfg } from "@/lib/widgets/calendarCfg";
import { inMonth, monthPic, ymParts } from "@/lib/widgets/calendarMath";
import type { ImageRef } from "@/lib/media/refs";
import { todayKey } from "@/lib/widgets/ddayMath";
import type { WidgetBodyProps } from "../registry";
import { useDrawer } from "../drawer/DrawerProvider";
import { useCfg } from "../content/useCfg";
import { Hint, PickButton, Range, Sec, Seg, Switch } from "../content/Fields";
import { WidgetPic } from "../content/WidgetPic";
import { useCal } from "./calBus";
import box from "../content/content.module.css";
import styles from "./panel.module.css";

const Z = DECO_RANGE.calendar.zoomPct;

/* ── 일정 ─────────────────────────────────────────── */

export function CalendarEvents({ widget: w }: WidgetBodyProps) {
  const { ym } = useCal(w.id);
  const q = useDoor<CalendarMonth>("calendar_month", [ym], () => calendar_month(ym));
  const month = q.data?.ok ? q.data.data : null;
  const refresh = useRefreshDoors();
  const toast = useToast();
  const [hidden, setHidden] = useState<string[]>([]);
  const events = (month?.events ?? []).filter((e) => !hidden.includes(e.id) && inMonth(e, ym));
  const colors = month?.colors ?? [];
  const { y, m } = ymParts(ym);

  const add = async () => {
    const t = todayKey();
    const start = t.slice(0, 7) === ym ? t : `${ym}-01`;
    const r = await calendar_event_create({ start }).catch(() => null);
    if (!r || !r.ok) {
      toast.show(r && !r.ok && r.error === "blocked" ? CAL.full(CAL_LIMITS.events) : W_COMMON.saveFailed);
      return;
    }
    await refresh();
  };

  return (
    <div data-testid="cal-events">
      <Sec>{CAL.monthList(CAL.ym(y, m), events.length)}</Sec>
      {events.length === 0 && <Hint>{CAL.noEvents}</Hint>}
      <ul className={box.list}>
        {events.map((e) => (
          <EventRow key={`${e.id}:${e.start}:${e.end}:${e.name}:${e.color}:${e.alarm}`} e={e} colors={colors} hide={(on) => setHidden((h) => (on ? [...h, e.id] : h.filter((x) => x !== e.id)))} />
        ))}
      </ul>
      <div className={box.btns}>
        <button type="button" className={box.more} onClick={() => void add()} data-testid="cal-add-row">
          {CAL.addRow}
        </button>
      </div>
      <Sec>{CAL.colorsTitle}</Sec>
      {colors.map((c, i) => (
        <ColorRow key={`${i}:${c.color}:${c.name}`} i={i} color={c.color} name={c.name} />
      ))}
      <Hint>{CAL.alarmHint}</Hint>
    </div>
  );
}

function EventRow({ e, colors, hide }: { e: CalendarEventItem; colors: { color: string; name: string }[]; hide(on: boolean): void }) {
  const refresh = useRefreshDoors();
  const toast = useToast();
  const del = useDelete();
  const [name, setName] = useState(e.name);
  const save = async (patch: Parameters<typeof calendar_event_update>[1]) => {
    const r = await calendar_event_update(e.id, patch).catch(() => null);
    if (!r || !r.ok) {
      toast.show(W_COMMON.saveFailed);
      setName(e.name);
      return;
    }
    await refresh();
  };
  return (
    <li className={box.item} data-testid="cal-event-row">
      <div className={styles.row1} style={{ padding: 8 }}>
        <input className={box.text} type="date" value={e.start} aria-label={CAL.dateAria} onChange={(ev) => ev.target.value && void save({ start: ev.target.value })} />
        <input className={`${box.text} ${styles.grow}`} value={name} maxLength={CAL_LIMITS.name} aria-label={CAL.namePh} onChange={(ev) => setName(ev.target.value)} onBlur={() => name !== e.name && void save({ name })} />
        <button
          type="button"
          className={box.xs}
          aria-label={CAL.rmAria}
          onClick={(ev) =>
            del.ask({
              kind: "soft",
              verb: "지우기",
              anchor: ev.currentTarget,
              question: CAL.delQ,
              doneText: CAL.deleted,
              hide: () => hide(true),
              unhide: () => hide(false),
              commit: async () => {
                const r = await calendar_event_delete(e.id);
                await refresh();
                hide(false);
                return r;
              },
            })
          }
        >
          <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
            <path d="M1 1l8 8M9 1L1 9" stroke="currentColor" strokeWidth="1.5" />
          </svg>
        </button>
      </div>
      <div className={styles.row1} style={{ padding: "0 8px 8px" }}>
        <label className={styles.rl}>
          {CAL.endLabel}
          <input className={box.text} type="date" value={e.end ?? ""} min={e.start} aria-label={CAL.endAria} onChange={(ev) => void save({ end: ev.target.value || null })} />
        </label>
      </div>
      <div className={styles.row1} style={{ padding: "0 8px 8px" }}>
        <span className={styles.kcs} role="radiogroup" aria-label={CAL.colorsTitle}>
          {colors.map((c, i) => (
            <button key={i} type="button" role="radio" aria-checked={e.color === i} aria-label={CAL.colorAria(c.name)} onClick={() => e.color !== i && void save({ color: i })}>
              <i style={{ background: c.color }} />
            </button>
          ))}
        </span>
        <span className={styles.segs} role="radiogroup" aria-label={CAL.alarm("")}>
          {EVENT_ALERTS.map((a) => (
            <button key={a} type="button" role="radio" aria-checked={e.alarm === a} onClick={() => e.alarm !== a && void save({ alarm: a })}>
              {CAL.alarms[a]}
            </button>
          ))}
        </span>
      </div>
    </li>
  );
}

function ColorRow({ i, color, name }: { i: number; color: string; name: string }) {
  const refresh = useRefreshDoors();
  const toast = useToast();
  const [c, setC] = useState(color);
  const [n, setN] = useState(name);
  // 색을 고르는 동안은 0.3초 기다렸다 한 번 저장(F16 색 패널과 같은 생각)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const save = async (patch: { color?: string; name?: string }) => {
    const r = await calendar_color_set(i, patch).catch(() => null);
    if (!r || !r.ok) {
      toast.show(W_COMMON.saveFailed);
      setC(color);
      setN(name);
      return;
    }
    await refresh();
  };
  return (
    <div className={styles.crow} data-testid="cal-color-row">
      <label className={styles.sw} style={{ background: c } as CSSProperties}>
        <input
          type="color"
          value={c}
          aria-label={CAL.colorPick(n)}
          onChange={(e) => {
            const v = e.target.value;
            setC(v);
            if (timer.current) clearTimeout(timer.current);
            timer.current = setTimeout(() => v !== color && void save({ color: v }), SAVE_WAIT.colorMs);
          }}
        />
      </label>
      <input className={box.text} value={n} maxLength={CAL_LIMITS.colorName} aria-label={CAL.colorNameAria} onChange={(e) => setN(e.target.value)} onBlur={() => n !== name && void save({ name: n })} />
    </div>
  );
}

/* ── 보기 ─────────────────────────────────────────── */

export function CalendarView({ widget: w }: WidgetBodyProps) {
  const c = useCfg<CalendarCfg>(w, readCalendar);
  const cfg = c.cfg;
  return (
    <div data-testid="cal-view">
      <Seg label={CAL.ws} value={cfg.ws} options={[[0, CAL.wsSun], [1, CAL.wsMon]] as const} onPick={(v) => c.set((x) => ({ ...x, ws: v }), true)} />
      <Seg label={CAL.hol} value={cfg.hol} options={[[true, CAL.holOn], [false, CAL.holOff]] as const} onPick={(v) => c.set((x) => ({ ...x, hol: v }), true)} />
      <Seg label={CAL.dd} value={cfg.dd} options={[[true, CAL.ddOn], [false, CAL.ddOff]] as const} onPick={(v) => c.set((x) => ({ ...x, dd: v }), true)} />
      <div data-testid="cal-stk-show">
        <Seg label={CAL.stkShow} value={cfg.stk} options={CAL_STK.map((k) => [k, CAL.stkShows[k]] as const)} onPick={(v) => c.set((x) => ({ ...x, stk: v }), true)} />
        <Hint>{CAL.stkShowHint}</Hint>
      </div>
      <Seg label={CAL.band} value={cfg.band} options={[[0, CAL.bands[0]], [1, CAL.bands[1]], [2, CAL.bands[2]]] as const} onPick={(v) => c.set((x) => ({ ...x, band: v }), true)} />
      <label className={box.label}>
        <span>{CAL.notesLabel}</span>
        <input className={box.text} value={cfg.tx.notes ?? ""} placeholder={CAL_TX_0.notes} maxLength={WIDGET_CFG_LIMITS.tx} onChange={(e) => c.set((x) => ({ ...x, tx: { ...x.tx, notes: e.target.value } }))} />
      </label>
      <GuestSwitch />
    </div>
  );
}

/** 손님에게 일정 보이기(D4 5-5) — 홈 전체 스위치 하나 · [보기] 탭 맨 아래 */
function GuestSwitch() {
  const t = useTheme();
  const toast = useToast();
  const drawer = useDrawer();
  const on = t.home?.guest_calendar === true;
  const [busy, setBusy] = useState(false);
  return (
    <Switch
      label={CAL.guestLabel}
      hint={CAL.guestHint}
      on={on}
      testId="guest-calendar"
      onChange={async (v) => {
        if (busy) return;
        setBusy(true);
        const r = await guest_show_set({ calendar: v }).catch(() => null);
        setBusy(false);
        if (!r || !r.ok) {
          toast.show(W_COMMON.saveFailed);
          return;
        }
        await drawer.refresh();
        toast.show(v ? CAL.guestOn : CAL.guestOff);
      }}
    />
  );
}

/* ── 사진 ─────────────────────────────────────────── */

export function CalendarPhoto({ widget: w }: WidgetBodyProps) {
  const c = useCfg<CalendarCfg>(w, readCalendar);
  const cfg = c.cfg;
  const { ym } = useCal(w.id);
  const { m } = ymParts(ym);
  const del = useDelete();
  return (
    <div data-testid="cal-photo-tab">
      <Hint>{CAL.phHint}</Hint>
      <Seg label={CAL.phSrc} value={cfg.ps} options={[["album", CAL.phAlbum], ["mine", CAL.phMine]] as const} onPick={(v) => c.set((x) => ({ ...x, ps: v }), true)} />
      {cfg.ps === "album" ? (
        <AlbumTag c={c} pics={w.view?.cal_photos ?? []} ym={ym} />
      ) : (
        <>
          <Hint>{CAL.phMonth(ym)}</Hint>
          <div className={box.itemHead} style={{ padding: 0 }}>
            <span className={box.thumb} aria-hidden="true">
              <WidgetPic img={cfg.months[ym] ?? null} fit={cfg.fit} zoom={cfg.zoom} x={cfg.x} y={cfg.y} />
            </span>
            <PickButton label={CAL.phFile} tone="solid" title={CAL.phPickTitle(m)} onPick={(img) => c.set((x) => ({ ...x, months: { ...x.months, [ym]: img } }), true)} />
            {cfg.months[ym] && (
              <button
                type="button"
                className={box.more}
                onClick={(e) => {
                  const after: CalendarCfg = { ...c.cfg, months: Object.fromEntries(Object.entries(c.cfg.months).filter(([k]) => k !== ym)) };
                  del.ask({
                    kind: "soft",
                    verb: "빼기",
                    anchor: e.currentTarget,
                    question: CAL.phRemoveQ(m),
                    doneText: CAL.phRemoved(m),
                    hide: () => c.preview(after),
                    unhide: () => c.preview(null),
                    commit: async () => ((await c.commit(after)) ? { ok: true, data: null } : { ok: false, error: "invalid" }),
                  });
                }}
              >
                {CAL.phRemove}
              </button>
            )}
          </div>
        </>
      )}
      <Seg<Fit> label={CAL.phFit} value={cfg.fit} options={[["cover", W_COMMON.fitCover], ["contain", W_COMMON.fitContain]]} onPick={(v) => c.set((x) => ({ ...x, fit: v }), true)} />
      <Range label={W_COMMON.zoom} value={cfg.zoom} min={Z.min} max={Z.max} onChange={(v) => c.set((x) => ({ ...x, zoom: v }))} />
      <Range label={W_COMMON.x} value={cfg.x} min={0} max={100} onChange={(v) => c.set((x) => ({ ...x, x: v }))} />
      <Range label={W_COMMON.y} value={cfg.y} min={0} max={100} onChange={(v) => c.set((x) => ({ ...x, y: v }))} />
    </div>
  );
}

function AlbumTag({ c, pics, ym }: { c: ReturnType<typeof useCfg<CalendarCfg>>; pics: readonly ImageRef[]; ym: string }) {
  const q = useDoor<BoardItem[]>("list_boards", [], list_boards);
  const boards = (q.data?.ok ? q.data.data : []).filter((b) => b.t === "board" && b.kind === "album");
  const cfg = c.cfg;
  const [tag, setTag] = useState(cfg.tag ? `#${cfg.tag}` : "");
  const bad = cleanTag(tag) === null;
  const cur = cfg.board && boards.some((b) => b.id === cfg.board) ? cfg.board : (boards[0]?.id ?? null);
  return (
    <>
      {boards.length === 0 ? (
        <Hint>{CAL.noAlbum}</Hint>
      ) : (
        <Seg label={CAL.phBoard} value={cur ?? ""} options={boards.map((b) => [b.id, b.name] as const)} onPick={(v) => c.set((x) => ({ ...x, board: v }), true)} />
      )}
      <Sec>{CAL.phTagLabel}</Sec>
      <input
        className={box.text}
        value={tag}
        placeholder={CAL.phTagPh}
        aria-label={CAL.phTagLabel}
        aria-invalid={bad || undefined}
        maxLength={WIDGET_CFG_LIMITS.tag + 1}
        onChange={(e) => {
          setTag(e.target.value);
          const t = cleanTag(e.target.value);
          if (t !== null) c.set((x) => ({ ...x, tag: t }));
        }}
      />
      {bad ? <Hint bad>{CAL.phTagBad}</Hint> : !cfg.tag ? <Hint>{CAL.phTagEmpty}</Hint> : null}
      <div className={box.itemHead} style={{ padding: 0 }} data-testid="cal-album-now">
        <span className={box.thumb} aria-hidden="true">
          <WidgetPic img={monthPic(pics, ym)} fit={cfg.fit} zoom={cfg.zoom} x={cfg.x} y={cfg.y} />
        </span>
        <Hint>{CAL.phAlbumNow(ym, pics.length)}</Hint>
      </div>
    </>
  );
}
