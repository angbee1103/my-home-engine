"use client";

/**
 * 그날 보기(F17 ② · 시안 8-7 "그날 일정") — 날짜를 누르면 달력 아래에 열려요.
 *
 * - 먼저 그날 일정 목록만(공휴일 · 디데이 기념일 · 일정 — 기간 일정은 "11.18 ~ 11.20" · 알림 종 그림).
 * - 주인 · "테마 · 꾸미기"를 맡은 공동 작성자(calendar.manage): 일정마다 [편집] · 아래 [+ 일정 추가] · [스티커](붙이기 · 떼기).
 *   추가 / 편집을 누르면 이름 · 색 넷 · 끝나는 날 · 알림(끔 / 나만 / 멤버에게도) · [저장] [취소] (편집이면 [이 일정 지우기]).
 * - 멤버는 보기만(D4 5-4). 일정을 못 보는 손님 쪽에게는 이 창이 열리지 않아요(D4 5-5 — CalendarBody가 칸을 단추로 안 만듦).
 * - 지우기 = 묻기 → 알림 + 되돌리기(휴지통에 안 가는 작은 것 — D4 3-1 나 · 알림이 사라질 때 진짜로 지워요).
 */

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useDelete } from "@/components/common/delete/DeleteProvider";
import { useToast } from "@/components/common/toast/ToastProvider";
import { calendar_event_create, calendar_event_delete, calendar_event_update, calendar_sticker_look, calendar_sticker_set } from "@/lib/data";
import type { StickerItem } from "@/lib/data/types";
import { CAL_LIMITS, DECO_RANGE, SAVE_WAIT } from "@/lib/config/limits";
import { CALENDAR_STICKERS, EVENT_ALERTS } from "@/lib/config/keys";
import { CAL } from "@/lib/text/calendar";
import { W_COMMON } from "@/lib/text/widgetContent";
import { dowOf, spanDays } from "@/lib/widgets/calendarMath";
import { Range } from "../content/Fields";
import type { DayItem, StickerLook } from "./CalendarGrid";
import { BaseSticker, MineSticker } from "./Sticker";
import styles from "./calendar.module.css";

type Ev = { id: string; name: string; start: string; end: string | null; color: number; alarm: "off" | "me" | "all" };

type Props = {
  dk: string;
  items: DayItem[];
  events: Ev[];
  colors: { color: string; name: string }[];
  manage: boolean;
  sticker: StickerLook | null;
  mine: readonly StickerItem[];
  /** 스티커 크기 · 자리를 맞추는 동안 위젯에 바로 보이기(저장은 이 창이 0.4초 기다렸다 해요) */
  onLook(l: { date: string; size: number; x: number; y: number } | null): void;
  onClose(): void;
  /** 저장 · 지운 뒤 자료를 다시 받아요 */
  refresh(): Promise<void>;
  /** 지우는 동안 화면에서만 숨겨요(알림이 떠 있는 동안 — 되돌리기) */
  hide(id: string, on: boolean): void;
};

type Mode = { t: "view" } | { t: "add" } | { t: "edit"; id: string };

export function DaySheet(p: Props) {
  const toast = useToast();
  const del = useDelete();
  const [mode, setMode] = useState<Mode>({ t: "view" });
  const [stk, setStk] = useState(false);
  const [name, setName] = useState("");
  const [color, setColor] = useState(0);
  const [end, setEnd] = useState("");
  const [alarm, setAlarm] = useState<"off" | "me" | "all">("off");
  const [busy, setBusy] = useState(false);
  const m = Number(p.dk.slice(5, 7));
  const d = Number(p.dk.slice(8, 10));
  const start = mode.t === "edit" ? (p.events.find((e) => e.id === mode.id)?.start ?? p.dk) : p.dk;

  const open = (next: Mode) => {
    setStk(false);
    if (next.t === "edit") {
      const e = p.events.find((x) => x.id === next.id);
      if (!e) return;
      setName(e.name);
      setColor(e.color);
      setEnd(e.end ?? "");
      setAlarm(e.alarm);
    } else {
      setName("");
      setColor(0);
      setEnd("");
      setAlarm("off");
    }
    setMode(next);
  };

  const save = async () => {
    if (busy) return;
    setBusy(true);
    const body = { name: name.trim(), color, alarm, end: end && end > start ? end : null };
    const r = await (mode.t === "edit" ? calendar_event_update(mode.id, body) : calendar_event_create({ ...body, start: p.dk })).catch(() => null);
    setBusy(false);
    if (!r || !r.ok) {
      toast.show(r && !r.ok && r.error === "blocked" ? CAL.full(CAL_LIMITS.events) : W_COMMON.saveFailed);
      return;
    }
    await p.refresh();
    setMode({ t: "view" });
    toast.show(alarm === "all" ? CAL.savedAll : CAL.saved);
  };

  const remove = (el: HTMLElement, id: string) => {
    del.ask({
      kind: "soft",
      verb: "지우기",
      anchor: el,
      question: CAL.delQ,
      doneText: CAL.deleted,
      hide: () => {
        p.hide(id, true);
        setMode({ t: "view" });
      },
      unhide: () => p.hide(id, false),
      commit: async () => {
        const r = await calendar_event_delete(id);
        await p.refresh();
        p.hide(id, false);
        return r;
      },
    });
  };

  const putSticker = async (s: string | null) => {
    const r = await calendar_sticker_set(p.dk, s).catch(() => null);
    if (!r || !r.ok) {
      toast.show(W_COMMON.saveFailed);
      return;
    }
    await p.refresh();
    toast.show(s ? CAL.stuck : CAL.peeled);
  };

  // 스티커 크기 · 자리 — 바로 보이고, 손을 멈추면 0.4초 뒤 한 번 저장 · 창을 닫으면 남은 것 저장
  const pending = useRef<{ size: number; x: number; y: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dkRef = useRef(p.dk);
  const flush = async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const l = pending.current;
    pending.current = null;
    if (!l) return;
    const r = await calendar_sticker_look(dkRef.current, l).catch(() => null);
    if (!r || !r.ok) toast.show(W_COMMON.saveFailed);
    else await p.refresh();
  };
  const flushRef = useRef(flush);
  useEffect(() => {
    flushRef.current = flush;
  });
  useEffect(() => () => void flushRef.current(), []);
  const setLook = (patch: Partial<{ size: number; x: number; y: number }>) => {
    if (!p.sticker) return;
    const next = { size: p.sticker.size, x: p.sticker.x, y: p.sticker.y, ...pending.current, ...patch };
    pending.current = next;
    p.onLook({ date: p.dk, ...next });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), SAVE_WAIT.ms);
  };
  const SP = DECO_RANGE.calendar.stickerPct;

  const endHint = !end ? CAL.endHint : end <= start ? CAL.endBad : CAL.endSpan(start, spanDays(start, end));
  const stickers: { key: string; label: string; item?: StickerItem }[] = [
    ...CALENDAR_STICKERS.map((k) => ({ key: k, label: CAL.stkNames[k] ?? k })),
    ...p.mine.map((it) => ({ key: `u:${it.id}`, label: it.name, item: it })),
  ];

  return (
    <div className={styles.sheet} role="region" aria-label={CAL.sheet} data-testid="cal-sheet">
      <div className={styles.sh}>
        <b>{CAL.sheetTitle(m, d, CAL.WD_KO[dowOf(p.dk)]!)}</b>
        <button type="button" className={styles.nb} aria-label={CAL.close} onClick={p.onClose}>
          <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
            <path d="M1 1l8 8M9 1L1 9" stroke="currentColor" strokeWidth="1.5" />
          </svg>
        </button>
      </div>
      {p.items.map((e) => (
        <div key={e.key} className={styles.er} style={{ "--kc": e.color } as CSSProperties} data-testid="cal-sheet-item">
          <i className={styles.dot} />
          <span>{e.name}</span>
          <small>
            {[e.range, e.hol ? CAL.holiday : e.ann ? CAL.dday : e.alarm !== "off" ? CAL.alarms[e.alarm] : ""].filter(Boolean).join(" · ")}
            {e.alarm !== "off" && !e.hol && !e.ann && (
              <svg width="10" height="10" viewBox="0 0 12 12" aria-hidden="true">
                <path d="M3 8.5V5.6a3 3 0 0 1 6 0v2.9l1 1H2z" fill="currentColor" />
                <path d="M5 10.4h2" stroke="currentColor" strokeWidth="1.3" />
              </svg>
            )}
          </small>
          {p.manage && e.id && (
            <button type="button" className={styles.nb} aria-label={CAL.editAria} onClick={() => open({ t: "edit", id: e.id! })}>
              <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
                <path d="M2 10l.6-2.4L8.2 2l1.8 1.8-5.6 5.6z" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
              </svg>
              <span>{CAL.edit}</span>
            </button>
          )}
        </div>
      ))}
      {p.items.length === 0 && <span className={styles.none}>{CAL.none}</span>}
      {p.manage && mode.t === "view" && (
        <div className={styles.add}>
          <button type="button" className={styles.pill} onClick={() => open({ t: "add" })}>
            <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
              <path d="M6 1.5v9M1.5 6h9" stroke="currentColor" strokeWidth="1.6" />
            </svg>
            {CAL.add}
          </button>
          <button type="button" className={styles.gh} aria-pressed={stk} onClick={() => setStk(!stk)}>
            {CAL.sticker}
          </button>
        </div>
      )}
      {p.manage && mode.t === "view" && stk && (
        <div className={styles.sts}>
          {stickers.map((s) => (
            <button key={s.key} type="button" className={styles.s} aria-pressed={p.sticker?.key === s.key} aria-label={CAL.stickerPut(s.label)} onClick={() => void putSticker(s.key)}>
              {s.item ? <MineSticker item={s.item} /> : <BaseSticker name={s.key} />}
            </button>
          ))}
          {p.sticker && (
            <button type="button" className={styles.gh} onClick={() => void putSticker(null)}>
              {CAL.peel}
            </button>
          )}
        </div>
      )}
      {p.manage && mode.t === "view" && stk && p.sticker && (
        <div className={styles.look} role="group" aria-label={CAL.stkLook} data-testid="cal-sticker-look">
          <p className={styles.ft2}>{CAL.stkLook}</p>
          <Range label={CAL.stkSize} value={p.sticker.size} min={SP.min} max={SP.max} onChange={(v) => setLook({ size: v })} />
          <Range label={CAL.stkX} value={p.sticker.x} min={0} max={100} unit="" onChange={(v) => setLook({ x: v })} />
          <Range label={CAL.stkY} value={p.sticker.y} min={0} max={100} unit="" onChange={(v) => setLook({ y: v })} />
          <button type="button" className={styles.gh} onClick={() => setLook({ size: 100, x: 50, y: 50 })} disabled={p.sticker.size === 100 && p.sticker.x === 50 && p.sticker.y === 50}>
            {CAL.stkReset}
          </button>
        </div>
      )}
      {p.manage && mode.t !== "view" && (
        <div className={styles.form}>
          <p className={styles.ft2}>{mode.t === "edit" ? CAL.editTitle : CAL.newTitle}</p>
          <div className={styles.add}>
            <input value={name} maxLength={CAL_LIMITS.name} placeholder={CAL.namePh} aria-label={CAL.namePh} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void save()} autoFocus />
            <span className={styles.kd}>
              {p.colors.map((c, i) => (
                <button key={i} type="button" style={{ "--kc": c.color } as CSSProperties} aria-pressed={color === i} aria-label={CAL.colorAria(c.name)} onClick={() => setColor(i)}>
                  <i />
                </button>
              ))}
            </span>
          </div>
          <div className={`${styles.add} ${styles.prd}`}>
            <label>
              {CAL.endLabel}
              <input type="date" value={end} min={start} aria-label={CAL.endAria} onChange={(e) => setEnd(e.target.value)} />
            </label>
            <button type="button" className={styles.gh} onClick={() => setEnd("")}>
              {CAL.oneDay}
            </button>
          </div>
          <p className={styles.ft3}>{endHint}</p>
          <div className={styles.add} role="radiogroup" aria-label={CAL.alarm("")}>
            {EVENT_ALERTS.map((a) => (
              <button key={a} type="button" className={styles.gh} role="radio" aria-checked={alarm === a} onClick={() => setAlarm(a)}>
                {CAL.alarm(CAL.alarms[a])}
              </button>
            ))}
          </div>
          <div className={styles.add}>
            <button type="button" className={styles.pill} onClick={() => void save()} disabled={busy}>
              {CAL.save}
            </button>
            <button type="button" className={styles.gh} onClick={() => setMode({ t: "view" })}>
              {CAL.cancel}
            </button>
            {mode.t === "edit" && (
              <button type="button" className={styles.gh} style={{ marginLeft: "auto" }} onClick={(e) => remove(e.currentTarget, mode.id)}>
                {CAL.del}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
