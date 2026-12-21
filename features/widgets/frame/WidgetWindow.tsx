"use client";

/**
 * 위젯 창 공통(F16 · 시안 10-6 · 8-27 · 7-3 · D4 5-2) — 모든 위젯이 이 틀 안에 들어가요.
 *
 * 윗줄: 왼쪽 위젯 이름(서랍을 연 동안 눌러서 바로 고침) · 오른쪽 [⚙](서랍을 연 동안 · PC) · [줄이기 / 펼치기] · [크게 보기 / 원래 크기로](PC) · [닫기].
 * - [×]: 서랍이 닫혀 있으면 이 화면에서만 잠깐 사라져요(새로 고치면 돌아옴) · 서랍을 연 동안이면 "넣어 두기".
 * - 줄이기 · 크게 보기는 그 사람 화면에서만(저장 안 됨).
 * - PC에서는 누구나 언제든 윗줄을 끌어 옮기기 · 오른쪽 아래 모서리를 끌어 크기(가로세로 비율 유지) · 윗줄에서 화살표 키로도 옮김.
 *   서랍이 꺼져 있으면 **내 화면에서만**(새로고침하면 원래대로 — viewState의 local) · 서랍을 연 동안이면 원래 배치(저장하면 모두에게).
 * - 안쪽은 한 번 눌러야 스크롤돼요(바깥을 누르면 다시 홈이 스크롤 — 시안 10-6).
 * - 색은 위젯 색 다섯 줄(lib/widgets/colors.ts)의 CSS 변수로만 칠해요.
 * - 창 없는 위젯: 대사 이미지 · 흐르는 공지의 글씨만 · 전광판 · 테이프(F18 ② — 바탕화면에 그대로 붙여 끌어 옮김) · 상단 띠(band — 옮기지 않음).
 *   창 없는 위젯을 끌어 옮긴 바로 그 누르기는 안의 링크를 열지 않아요(data-moved — WLink가 봐요).
 */

import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as RPointerEvent } from "react";
import { Icon } from "@/components/icons/Icon";
import { widget_update } from "@/lib/data";
import type { WidgetItem } from "@/lib/data/types";
import { WIDGET_NAME_MAX, WIDGET_SIZE } from "@/lib/config/limits";
import { CFG, WIN } from "@/lib/text/widgets";
import { colorsOf, widgetVars, type ThemeColors } from "@/lib/widgets/colors";
import { KINDS, clampWidth, isFrameless, kindLine, ownChrome } from "@/lib/widgets/kinds";
import { useToast } from "@/components/common/toast/ToastProvider";
import { useDrawer } from "../drawer/DrawerProvider";
import { WIDGET_ICON, WIDGET_PLACEHOLDER_RATIO, WIDGET_SCREENS, WIDGET_STAGE } from "../registry";
import { clampDeskY } from "../deskBounds";
import { useWidgetView, widgetView } from "../viewState";
import styles from "./window.module.css";

type Props = {
  widget: WidgetItem;
  theme: ThemeColors;
  /** 모바일 홈 · 위젯 탭(쌓아서 그림 · 끌기 없음) */
  stacked: boolean;
  /** 바탕화면에서의 그림 자리(PC — 화면이 좁으면 안쪽으로 당긴 값) · deskH = 바탕화면 판 높이(아래 끝을 넘으면 안쪽으로 당겨 그려요) */
  pos?: { x: number; y: number; deskH?: number };
  /** 메뉴줄 아래 홈 폭 가득 붙는 띠(흐르는 공지 "상단 띠") */
  band?: boolean;
};

export function lookOf(w: WidgetItem): string {
  return w.kind === "todo" ? "" : w.layout;
}

export function widgetStyle(w: WidgetItem, theme: ThemeColors): Record<string, string> {
  return widgetVars(w.kind, lookOf(w), colorsOf(w.kind, lookOf(w), w.color_mode, w.colors, theme));
}

/**
 * [×] 닫기 — 서랍을 연 동안은 "넣어 두기", 아니면 이 화면에서만 잠깐 닫기(새로 고치면 돌아옴).
 * 꾸밈 창(F19)처럼 제 [×]를 그리는 위젯도 같은 손잡이를 써요.
 */
export function useWidgetClose(w: WidgetItem, editing: boolean): () => void {
  const drawer = useDrawer();
  const toast = useToast();
  return () => {
    if (editing) {
      drawer.stash(w.id);
      return;
    }
    widgetView.closeTemp(w.id);
    toast.show(WIN.closedTemp(w.name));
  };
}

export function WidgetWindow({ widget: w, theme, stacked, pos, band }: Props) {
  const drawer = useDrawer();
  const view = useWidgetView();
  const editing = drawer.editing && !stacked;
  /** 바탕화면(PC)에 놓인 위젯 — 옮기기 · 크기를 쓸 수 있어요 */
  const movable = !stacked && !!pos && !band;
  const min = view.min.has(w.id);
  const max = view.max === w.id && !stacked;
  const active = view.active === w.id;
  const flash = view.flash === w.id;
  // 창 없는 위젯 · 제 창 틀을 그리는 꾸밈 창은 통째로 끌어 옮겨요
  const frameless = isFrameless(w.kind, w.layout) || ownChrome(w.kind);
  const ref = useRef<HTMLElement | null>(null);
  const close = useWidgetClose(w, editing);

  // 바깥을 누르면 안쪽 스크롤을 놓아요
  useEffect(() => {
    if (!active) return;
    const fn = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) widgetView.activate(null);
    };
    document.addEventListener("pointerdown", fn);
    return () => document.removeEventListener("pointerdown", fn);
  }, [active]);

  // 크게 보기 중에는 Esc로 원래 크기로
  useEffect(() => {
    if (!max) return;
    const fn = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") widgetView.restoreMax();
    };
    window.addEventListener("keydown", fn);
    return () => window.removeEventListener("keydown", fn);
  }, [max]);

  // 내 높이(바탕화면 판 아래 끝을 넘지 않게 그리려고 — 크기를 바꾸거나 내용이 늘어도 따라가요)
  const [myH, setMyH] = useState(0);
  const onDesk = !stacked && !!pos;
  useEffect(() => {
    const el = ref.current;
    if (!el || !onDesk || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setMyH(el.offsetHeight));
    ro.observe(el);
    setMyH(el.offsetHeight);
    return () => ro.disconnect();
  }, [onDesk]);
  const shownY = pos ? (pos.deskH ? clampDeskY(pos.y, myH, pos.deskH) : pos.y) : w.y;

  const vars = widgetStyle(w, theme);
  const style: CSSProperties = { ...(vars as CSSProperties) };
  if (!stacked && !max && pos) Object.assign(style, { left: pos.x, top: shownY, width: w.w, zIndex: w.z });

  /* ── 끌기(윗줄) · 크기(모서리) — 포인터 공용 · 서랍을 연 동안은 원래 배치 / 아니면 내 화면에서만 ── */
  const here = { x: pos?.x ?? w.x, y: shownY, w: w.w };
  const deskW = () => document.querySelector<HTMLElement>("[data-desk]")?.clientWidth ?? window.innerWidth;
  /** 바탕화면 판 안으로(가로 = 오른쪽 끝 60px 남김 · 세로 = 아래 끝을 넘지 않게) */
  const inDesk = (x: number, y: number) => ({
    x: Math.round(Math.max(0, Math.min(x, deskW() - 60))),
    y: clampDeskY(y, ref.current?.offsetHeight ?? 0),
  });
  const moveHere = (x: number, y: number) => widgetView.place(w.id, here, inDesk(x, y));

  const dragFrom = (e: RPointerEvent<HTMLElement>) => {
    if (!movable || max || e.button !== 0) return;
    // 단추 · 글 칸에서 시작하면 안 옮겨요 — 단, 위젯 전체가 단추인 것(대사 이미지 그림 · data-drag-ok)은 끌면 옮기고 그냥 누르면 눌러요
    const hit = (e.target as HTMLElement).closest("button, input");
    if (hit && !hit.hasAttribute("data-drag-ok")) return;
    // 그런 단추는 실제로 끌기 시작할 때(3px)에만 포인터를 붙잡아요 — 처음부터 붙잡으면 그냥 누르기(click)가 단추에 안 가요
    const lazy = !!hit;
    if (!lazy) e.preventDefault();
    const el = e.currentTarget;
    const pid = e.pointerId;
    const grab = () => {
      try {
        el.setPointerCapture(pid);
      } catch {
        /* 합성 포인터는 못 잡을 수 있어요 */
      }
    };
    if (!lazy) grab();
    const sx = e.clientX;
    const sy = e.clientY;
    const x0 = here.x;
    const y0 = here.y;
    if (editing) {
      drawer.mark();
      drawer.front(w.id);
      drawer.setPeek(true);
    }
    let moved = false;
    const sec = el.closest("section");
    const mv = (ev: PointerEvent) => {
      if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 3) return; // 그냥 누른 것은 옮긴 게 아니에요
      if (!moved) {
        if (lazy) grab();
        sec?.setAttribute("data-moved", "1");
        if (!editing) widgetView.front(w.id, here);
      }
      moved = true;
      if (editing) {
        const at = inDesk(x0 + ev.clientX - sx, y0 + ev.clientY - sy);
        return drawer.move(w.id, at.x, at.y);
      }
      moveHere(x0 + ev.clientX - sx, y0 + ev.clientY - sy);
    };
    const up = () => {
      el.removeEventListener("pointermove", mv);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      if (editing) drawer.setPeek(false);
      // 끌기가 끝난 바로 뒤의 누르기(click)까지만 막아요
      if (moved) setTimeout(() => sec?.removeAttribute("data-moved"), 0);
    };
    el.addEventListener("pointermove", mv);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  };

  const resizeFrom = (e: RPointerEvent<HTMLElement>) => {
    if (!movable || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const el = e.currentTarget;
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      /* 그대로 */
    }
    const sx = e.clientX;
    const w0 = w.w;
    if (editing) {
      drawer.mark();
      drawer.setPeek(true);
    }
    const mv = (ev: PointerEvent) => (editing ? drawer.resize(w.id, w0 + ev.clientX - sx) : widgetView.place(w.id, here, { w: clampWidth(w.kind, Math.round(w0 + ev.clientX - sx)) }));
    const up = () => {
      el.removeEventListener("pointermove", mv);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      if (editing) drawer.setPeek(false);
    };
    el.addEventListener("pointermove", mv);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  };

  const keys = (e: KeyboardEvent<HTMLElement>) => {
    if (!movable || max || e.target !== e.currentTarget) return;
    const step = e.shiftKey ? WIDGET_SIZE.keyMoveBig : WIDGET_SIZE.keyMove;
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (!d) return;
    e.preventDefault();
    if (editing) {
      const at = inDesk(here.x + d[0]!, here.y + d[1]!);
      drawer.move(w.id, at.x, at.y, true);
    }
    else moveHere(here.x + d[0]!, here.y + d[1]!);
  };
  const hint = editing ? WIN.moveHint : WIN.moveLocalHint;

  const body = <Body widget={w} editing={editing} mobile={stacked} />;

  if (frameless) {
    return (
      <section
        ref={ref}
        className={styles.frameless}
        style={style}
        data-widget-id={w.id}
        data-kind={w.kind}
        data-edit={editing ? "1" : undefined}
        data-flash={flash ? "1" : undefined}
        data-stacked={stacked ? "1" : undefined}
        data-movable={movable ? "1" : undefined}
        data-band={band ? "1" : undefined}
        data-layout={w.layout}
        aria-label={movable ? `${w.name || WIN.noName} · ${hint}` : w.name || WIN.noName}
        tabIndex={movable ? 0 : undefined}
        onPointerDown={dragFrom}
        onKeyDown={keys}
        title={movable ? hint : undefined}
      >
        {body}
        {/* 꾸밈 창 · 대사 이미지는 그림이 곧 위젯이라 모서리로 크기를 바꿔요(2026-12-07 — 안의 글자 · 그림이 비율대로 같이 커짐) */}
        {movable && (ownChrome(w.kind) || w.kind === "quote") && <span className={styles.rz} aria-hidden="true" title={editing ? WIN.resize : WIN.resizeLocal} onPointerDown={resizeFrom} data-testid="widget-resize" />}
      </section>
    );
  }

  return (
    <section
      ref={ref}
      className={styles.win}
      style={style}
      data-widget-id={w.id}
      data-kind={w.kind}
      data-min={min ? "1" : undefined}
      data-max={max ? "1" : undefined}
      data-edit={editing ? "1" : undefined}
      data-active={active ? "1" : undefined}
      data-flash={flash ? "1" : undefined}
      data-cfg={drawer.cfgId === w.id ? "1" : undefined}
      data-stacked={stacked ? "1" : undefined}
      data-movable={movable ? "1" : undefined}
      aria-label={w.name || WIN.noName}
    >
      <div className={styles.bar} onPointerDown={dragFrom} onKeyDown={keys} tabIndex={movable ? 0 : undefined} aria-label={movable ? `${w.name} · ${hint}` : undefined} title={movable ? hint : undefined}>
        {editing ? <NameField key={w.name} widget={w} /> : <span className={styles.name}>{w.name || WIN.noName}</span>}
        <span className={styles.ctl}>
          {editing && (
            <button type="button" className={`${styles.cb} ${styles.gear}`} aria-label={WIN.settings} title={WIN.settings} onClick={() => drawer.openCfg(w.id)}>
              <Icon name="gear" size={13} />
            </button>
          )}
          <button type="button" className={styles.cb} aria-label={min ? WIN.expand : WIN.minimize} aria-expanded={!min} onClick={() => widgetView.toggleMin(w.id)}>
            <Icon name="minimize" size={12} />
          </button>
          {!stacked && (
            <button type="button" className={`${styles.cb} ${styles.maxBtn}`} aria-label={max ? WIN.restore : WIN.maximize} onClick={() => widgetView.toggleMax(w.id)}>
              <Icon name={max ? "restore" : "maximize"} size={12} />
            </button>
          )}
          <button type="button" className={styles.cb} aria-label={WIN.close} onClick={close}>
            <Icon name="close" size={12} />
          </button>
        </span>
      </div>
      {!min && (
        <div className={styles.body} onPointerDown={() => widgetView.activate(w.id)}>
          {body}
        </div>
      )}
      {movable && !max && !min && <span className={styles.rz} aria-hidden="true" title={editing ? WIN.resize : WIN.resizeLocal} onPointerDown={resizeFrom} data-testid="widget-resize" />}
    </section>
  );
}

/** 위젯 안 — 안쪽 화면이 있으면 그것, 없으면 자리(종류 그림 · 종류 · 레이아웃 · "F○에서 만들어요") */
function Body({ widget: w, editing, mobile }: { widget: WidgetItem; editing: boolean; mobile: boolean }) {
  const Screen = WIDGET_SCREENS[w.kind]?.Body;
  if (Screen) return <Screen widget={w} editing={editing} mobile={mobile} />;
  return (
    <div className={styles.ph} style={{ aspectRatio: String(WIDGET_PLACEHOLDER_RATIO[w.kind]) }} data-testid="widget-placeholder">
      <span className={styles.phIcon}>
        <Icon name={WIDGET_ICON[w.kind]} size={28} />
      </span>
      <span className={styles.phText}>
        <b>{isFrameless(w.kind, w.layout) ? w.name : kindLine(w.kind, w.layout)}</b>
        <span>{isFrameless(w.kind, w.layout) ? `${KINDS[w.kind].label} · ${WIN.frameless}` : WIN.soon(WIDGET_STAGE[w.kind])}</span>
      </span>
    </div>
  );
}

/** 위젯 이름(서랍을 연 동안 · 칸에서 나가거나 Enter면 저장) */
function NameField({ widget: w }: { widget: WidgetItem }) {
  const drawer = useDrawer();
  const toast = useToast();
  const [v, setV] = useState(w.name); // 이름이 바뀌면 key로 새로 만들어요
  const commit = async () => {
    const n = v.trim();
    if (n === w.name) return;
    if (!n) {
      setV(w.name);
      toast.show(CFG.nameBad);
      return;
    }
    const r = await widget_update(w.id, { name: n }).catch(() => null);
    if (!r || !r.ok) {
      setV(w.name);
      toast.show(CFG.nameBad);
      return;
    }
    void drawer.refresh();
  };
  return (
    <input
      className={styles.nameInput}
      value={v}
      size={Math.max(3, [...v].length * 2)}
      maxLength={WIDGET_NAME_MAX}
      aria-label={WIN.nameEdit}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => void commit()}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        if (e.key === "Escape") {
          setV(w.name);
          (e.target as HTMLInputElement).blur();
        }
      }}
    />
  );
}
