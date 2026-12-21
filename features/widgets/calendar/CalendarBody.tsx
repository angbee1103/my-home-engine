"use client";

/**
 * 캘린더 위젯의 안(F17 ② · 시안 8-7 · 8-8) — 레이아웃 여섯(CalendarGrid) + 그날 보기(DaySheet) + 연도 고르기 + 아래 줄.
 *
 * 누가 무엇을 보나(문이 걸러 줘요 — lib/data/fake/calendar.ts)
 * - 일정 · 날짜 스티커 · "이달 일정 N개" · 플래너의 이달 메모 = 멤버부터 · "손님에게 일정 보이기"를 켜면 누구나.
 *   꺼져 있으면 손님 쪽은 **달력 그대로**(날짜 · 요일 · 공휴일 · 포토 캘린더 사진)만 보고, 날짜를 눌러도 창이 안 열려요(D4 5-5).
 * - 붙인 스티커는 위젯 설정 "붙인 스티커"(cfg.stk · 2026-12-16)를 따라요: "모두에게"면 일정을 못 보는 사람에게도 문 calendar_sticker_days가
 *   스티커만 줘요(일정 · 메모는 여전히 안 줌) · "숨기기"면 이 위젯에는 안 그려요(붙이는 중에는 보여요).
 * - 디데이 기념일은 "손님에게 디데이 보이기"를 따라요(D7 H2 · H3). 공휴일은 늘.
 * - 주인 · "테마 · 꾸미기"를 맡은 공동 작성자: 그날 보기에서 일정 · 스티커 · 아래 줄 [+ 일정] · 플래너 메모 고치기.
 *
 * 달 넘기기 · 연도 고르기 · 오늘 · 고른 날은 이 화면에서만(저장 안 함 · 위젯마다 — calBus).
 */

import { useEffect, useState } from "react";
import { useQueryParam } from "@/components/common/list/useListQuery";
import { isOk } from "@/lib/auth/can";
import { useToast } from "@/components/common/toast/ToastProvider";
import { calendar_memo_set, calendar_month, calendar_sticker_days, calendar_sticker_set, sticker_list } from "@/lib/data";
import type { CalendarMonth, CalendarStickerDays, StickerItem } from "@/lib/data/types";
import { useCan, useDoor, useRefreshDoors } from "@/lib/data/useDoor";
import { CAL_LIMITS, DECO_RANGE, WIDGET_CFG_LIMITS } from "@/lib/config/limits";
import { CAL } from "@/lib/text/calendar";
import { W_COMMON } from "@/lib/text/widgetContent";
import { addMonths, holidayOf, inMonth, monthPic, monthWeeks, onDay, rangeText, ymOf, ymParts } from "@/lib/widgets/calendarMath";
import { calText, readCalendar, type CalendarCfg } from "@/lib/widgets/calendarCfg";
import { todayKey } from "@/lib/widgets/ddayMath";
import type { WidgetBodyProps } from "../registry";
import { useCfg } from "../content/useCfg";
import { setCal, useCal } from "./calBus";
import { CalendarGrid, type Cell, type DayItem, type StickerLook } from "./CalendarGrid";
import { DaySheet } from "./DaySheet";
import styles from "./calendar.module.css";

/** 디데이 기념일의 색(시안 --kdd: 포인트 색과 보라를 섞음) */
const ANN_COLOR = "color-mix(in srgb, var(--ac) 55%, #7a4fc4)";

export function CalendarBody({ widget: w, editing, mobile }: WidgetBodyProps) {
  const cfg = readCalendar(w.cfg);
  const bus = useCal(w.id);
  const ym = bus.ym;
  const { y, m } = ymParts(ym);
  const ask = useCan();
  const toast = useToast();
  const refresh = useRefreshDoors();
  const q = useDoor<CalendarMonth>("calendar_month", [ym], () => calendar_month(ym));
  // 고르는 목록 = 지금 보는 테마의 보관함(D10-B12 191) · 그리는 목록 = 그것 + 그달 날짜에 붙은 다른 테마 보관함의 스티커(문이 같이 줌)
  const sq = useDoor<StickerItem[]>("sticker_list", [w.theme_id], () => sticker_list(w.theme_id));
  const mine = sq.data?.ok ? sq.data.data : [];
  const month = q.data?.ok ? q.data.data : null;
  const visible = month?.visible === true;
  // 일정을 못 보는 사람 + "모두에게" → 스티커만 따로 받아요(그 밖에는 안 물어요)
  const openQ = useDoor<CalendarStickerDays>("calendar_sticker_days", [w.id, ym], () => calendar_sticker_days(w.id, ym), !!month && !visible && cfg.stk === "all");
  const open = openQ.data?.ok ? openQ.data.data : null;
  const showStk = cfg.stk !== "off" || !!bus.armed;
  const placed = !showStk ? null : visible ? month : cfg.stk === "all" ? open : null;
  const drawn = [...mine, ...(placed?.mine ?? []).filter((s) => !mine.some((x) => x.id === s.id))];
  const manage = visible && isOk(ask("calendar.manage"));
  const [sel, setSel] = useState<string | null>(null);
  const [yp, setYp] = useState(false);
  const [hidden, setHidden] = useState<string[]>([]);
  const [look, setLook] = useState<({ date: string } & Omit<StickerLook, "key">) | null>(null);
  const today = todayKey();
  // 일정 알림을 누르면 `/?day=YYYY-MM-DD`(F22) — 그달로 넘기고 그날 보기를 열어요(못 보는 사람에게는 그날 보기가 안 열려요)
  const dayParam = useQueryParam("day");
  const dayOk = /^\d{4}-\d{2}-\d{2}$/.test(dayParam);
  const [seenDay, setSeenDay] = useState("");
  if (dayParam !== seenDay) {
    setSeenDay(dayParam);
    if (dayOk) setSel(dayParam);
  }
  useEffect(() => {
    if (dayOk) setCal(w.id, { ym: dayParam.slice(0, 7) });
  }, [dayOk, dayParam, w.id]);

  const go = (next: string, keepSel: string | null = null) => {
    setCal(w.id, { ym: next });
    setSel(keepSel);
  };

  const colors = month?.colors ?? [];
  const colorOf = (i: number) => colors[i]?.color ?? "var(--mu)";
  const events = (month?.events ?? []).filter((e) => !hidden.includes(e.id));
  const anns = cfg.dd ? (month?.anns ?? []) : [];
  const stickers = new Map<string, StickerLook>((placed?.stickers ?? []).map((s) => [s.date, { key: s.sticker as string, size: s.size, x: s.x, y: s.y }]));
  // 그날 보기에서 크기 · 자리를 맞추는 동안은 저장을 기다리지 않고 바로 보여요
  if (look && stickers.has(look.date)) stickers.set(look.date, { ...stickers.get(look.date)!, size: look.size, x: look.x, y: look.y });

  const itemsOf = (dk: string): DayItem[] => {
    const out: DayItem[] = [];
    const h = cfg.hol ? holidayOf(dk) : null;
    if (h) out.push({ key: `h-${dk}`, name: h, color: colorOf(3), alarm: "off", range: "", hol: true });
    for (const e of events) if (onDay(e, dk)) out.push({ key: e.id, id: e.id, name: e.name, color: colorOf(e.color), alarm: e.alarm, range: rangeText(e.start, e.end) });
    for (const a of anns) if (a.date === dk) out.push({ key: `a-${a.name}-${dk}`, name: a.name, color: ANN_COLOR, alarm: "off", range: "", ann: true });
    return out;
  };

  const raw = monthWeeks(ym, cfg.ws);
  const bandDow = cfg.band === 1 ? 0 : cfg.band === 2 ? 6 : null;
  const weeks: Cell[][] = raw.map((row, ri) =>
    row.map((c) => {
      const isPl = bandDow !== null && c.dow === bandDow;
      const first = ri === 0;
      const last = ri === raw.length - 1;
      return {
        ...c,
        items: c.inMonth ? itemsOf(c.dk) : [],
        sticker: c.inMonth ? (stickers.get(c.dk) ?? null) : null,
        today: c.dk === today,
        sel: sel === c.dk,
        pl: !isPl || w.layout !== "sheet" ? "" : first && last ? "tb" : first ? "t" : last ? "b" : "m",
      } satisfies Cell;
    }),
  );

  const tap = async (c: Cell) => {
    if (manage && bus.armed && c.inMonth) {
      const r = await calendar_sticker_set(c.dk, bus.armed).catch(() => null);
      if (!r || !r.ok) {
        toast.show(W_COMMON.saveFailed);
        return;
      }
      await refresh();
      toast.show(CAL.stuck);
      return;
    }
    if (!c.inMonth) {
      go(c.dk.slice(0, 7), c.dk);
      return;
    }
    setSel(sel === c.dk ? null : c.dk);
  };

  // "이달 일정 N일"(동그라미 — 공휴일 빼고 무엇이 든 날) · "이달 일정 N개"(사진 위 달력 — 그달에 걸친 일정 수) — 못 보는 사람에게는 줄째 숨김
  const dotsCount = visible ? weeks.flat().filter((c) => c.inMonth && c.items.some((x) => !x.hol)).length : null;
  const ovCount = visible ? events.filter((e) => inMonth(e, ym)).length : null;

  // 포토 캘린더 · 사진 위 달력의 사진(문이 보는 사람이 읽을 수 있는 것만 줘요)
  const pics = w.view?.cal_photos ?? [];
  const img = cfg.ps === "mine" ? (w.view?.cal_months?.[ym] ?? null) : monthPic(pics, ym);

  const notes =
    w.layout === "plan" ? (
      <div className={styles.notes}>
        {editing && manage ? <NotesTitle w={w} /> : <span className={styles.nt}>{calText(cfg, "notes")}</span>}
        {manage ? (
          <Memo key={`${ym}:${month?.memo ?? ""}`} ym={ym} value={month?.memo ?? ""} />
        ) : (
          <div className={styles.memo} aria-label={CAL.memoAria} data-testid="cal-memo">
            {month?.memo ?? ""}
          </div>
        )}
      </div>
    ) : null;

  const selItems = sel ? itemsOf(sel) : [];
  const yearAt = (v: number) => ymOf(v, m);
  const yearSpan = DECO_RANGE.calendar.yearSpan;

  return (
    <div className={styles.root} data-layout={w.layout} data-mob={mobile ? "1" : undefined} data-testid="cal-body" data-visible={visible ? "1" : "0"}>
      <CalendarGrid
        layout={w.layout}
        ym={ym}
        ws={cfg.ws}
        weeks={weeks}
        onTap={visible ? (c) => void tap(c) : null}
        mine={drawn}
        dotsCount={dotsCount}
        ovCount={ovCount}
        photo={{ img, fit: cfg.fit, zoom: cfg.zoom, x: cfg.x, y: cfg.y }}
        notes={notes}
      />
      {visible && sel && (
        <DaySheet
          key={sel}
          dk={sel}
          items={selItems}
          events={events}
          colors={colors}
          manage={manage}
          sticker={stickers.get(sel) ?? null}
          mine={mine}
          onLook={setLook}
          onClose={() => {
            setSel(null);
            setLook(null);
          }}
          refresh={refresh}
          hide={(id, on) => setHidden((h) => (on ? [...h, id] : h.filter((x) => x !== id)))}
        />
      )}
      {yp && (
        <div className={styles.yp} role="group" aria-label={CAL.yearPick}>
          {Array.from({ length: yearSpan * 2 + 1 }, (_, i) => y - yearSpan + i).map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={v === y}
              aria-label={CAL.yearAria(v)}
              onClick={() => {
                go(yearAt(v));
                setYp(false);
              }}
            >
              {v}
            </button>
          ))}
        </div>
      )}
      <div className={styles.ft}>
        <button type="button" className={styles.nb} aria-label={CAL.prev} onClick={() => go(addMonths(ym, -1))}>
          <Chev d="l" />
        </button>
        <button type="button" className={`${styles.nb} ${styles.ym}`} aria-label={`${CAL.yearPick} · ${CAL.ym(y, m)}`} aria-expanded={yp} onClick={() => setYp(!yp)}>
          {CAL.ym(y, m)}
          <svg width="9" height="9" viewBox="0 0 10 10" aria-hidden="true">
            <path d="M2 3.5L5 6.5 8 3.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
          </svg>
        </button>
        <button type="button" className={styles.nb} aria-label={CAL.next} onClick={() => go(addMonths(ym, 1))}>
          <Chev d="r" />
        </button>
        <button type="button" className={styles.nb} onClick={() => go(today.slice(0, 7))}>
          {CAL.today}
        </button>
        <span className={styles.sp} />
        {manage && (
          <button
            type="button"
            className={styles.nb}
            data-testid="cal-add-today"
            onClick={() => {
              go(today.slice(0, 7), today);
              toast.show(CAL.todayHint);
            }}
          >
            <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
              <path d="M6 1.5v9M1.5 6h9" stroke="currentColor" strokeWidth="1.6" />
            </svg>
            <span>{CAL.addEvent}</span>
          </button>
        )}
      </div>
    </div>
  );
}

/** 플래너 메모 제목 — 서랍을 연 동안 위젯 안에서 바로(위젯 안 설정 tx.notes · 0.4초 뒤 저장) */
function NotesTitle({ w }: { w: WidgetBodyProps["widget"] }) {
  const c = useCfg<CalendarCfg>(w, readCalendar);
  return (
    <input
      className={styles.nt}
      value={c.cfg.tx.notes ?? ""}
      placeholder={calText(c.cfg, "notes")}
      maxLength={WIDGET_CFG_LIMITS.tx}
      aria-label={CAL.notesAria}
      onChange={(e) => c.set((x) => ({ ...x, tx: { ...x.tx, notes: e.target.value } }))}
      onPointerDown={(e) => e.stopPropagation()}
    />
  );
}

/** 이달 메모 — 주인 쪽은 바로 적고 칸에서 나가면 저장(일정과 같은 읽기 규칙의 자리 — D7 10장 ②) */
function Memo({ ym, value }: { ym: string; value: string }) {
  const [v, setV] = useState(value);
  const toast = useToast();
  const refresh = useRefreshDoors();
  const save = async () => {
    if (v === value) return;
    const r = await calendar_memo_set(ym, v).catch(() => null);
    if (!r || !r.ok) {
      setV(value);
      toast.show(W_COMMON.saveFailed);
      return;
    }
    await refresh();
    toast.show(CAL.memoSaved);
  };
  return (
    <textarea
      className={styles.memo}
      value={v}
      rows={3}
      maxLength={CAL_LIMITS.memo}
      placeholder={CAL.memoPh}
      aria-label={CAL.memoAria}
      data-testid="cal-memo"
      onChange={(e) => setV(e.target.value)}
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

