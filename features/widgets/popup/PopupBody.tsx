"use client";

/**
 * 꾸밈 창 위젯의 안(F19 · 시안 8-17 · 8-18 · D5 6장 popup · D4 5-4) — 기능 없는 꾸밈용 창.
 *
 * - 창 종류 여섯(= 레이아웃 칸): 오류창 · 다운로드 중 · 새 메시지 · 검색창 · 404 페이지 · 휴지통 비우기.
 * - 창 모양 셋: 기본(굵은 선 + 그림자) · 옛날 윈도우(입체 테두리 · 그라데이션 윗줄) · 둥근 창.
 * - 효과: 없음 · 올리면 반짝 · 올리면 글리치 · 계속 글리치 · 올리면 흔들 · 깜빡깜빡 · 둥실 ·
 *   누르면 연달아 뜨기(단추를 누를 때마다 같은 창이 22px씩 비껴 하나 더 — 최대 개수를 넘으면 다 닫힘) ·
 *   저절로 연달아 뜨기(0.38초마다 하나씩 쌓였다 하나로 돌아가기를 되풀이).
 * - 창의 윗줄 · [×] · 단추는 위젯 안의 그림이에요: [×] = 공통 틀의 닫기(잠깐 닫기 / 서랍을 연 동안 넣어 두기) ·
 *   연달아 뜬 창의 [×] = 그 창만 닫힘 · 단추 = 〈꾸밈용 창이에요 · 버튼은 장식이에요〉(연달아 뜨기면 하나 더).
 *   끌어 옮기기는 공통 틀(창 아무 데나 끌기 — 단추 · 글 칸에서 시작하면 안 옮겨요).
 * - 서랍을 연 동안(꾸미는 사람) 창 안의 글자가 전부 글 칸이 돼요(시안 "글자 고치기 켜기") — 비우면 처음 글자.
 * - 기기의 "동작 줄이기"면 효과가 움직이지 않고 저절로 뜨지도 않아요 · 홈의 "모션 끄기"는 들어올 때 · 올렸을 때 움직임만 꺼요(R4-55 ①).
 * - 모바일(쌓아서 그림)은 연달아 뜬 창을 그리지 않아요(옆으로 넘쳐서) · 단추 · [×] 44px.
 */

import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { isOk } from "@/lib/auth/can";
import { useTheme } from "@/components/shell/ThemeProvider";
import { useToast } from "@/components/common/toast/ToastProvider";
import { useCan } from "@/lib/data/useDoor";
import { POPUP_TX_MAX } from "@/lib/config/limits";
import { POPUP_W, popupDefaults } from "@/lib/text/widgetF19";
import { autoCount, cascadeNext, POPUP_AUTO_SEC, POPUP_CASCADE_STEP, popupType, readPopup, type PopupCfg, type PopupTxKey } from "@/lib/widgets/f19Cfg";
import { KINDS, layoutLabel } from "@/lib/widgets/kinds";
import type { WidgetBodyProps } from "../registry";
import { useCfg } from "../content/useCfg";
import { useWidgetClose } from "../frame/WidgetWindow";
import { PopupIconPic, TypeIcon } from "./PopupIcons";
import styles from "./popup.module.css";
import { useReducedMotion } from "@/lib/shell/motion";

export function PopupBody({ widget: w, editing, mobile }: WidgetBodyProps) {
  const t = useTheme();
  const ask = useCan();
  const toast = useToast();
  const close = useWidgetClose(w, editing);
  const reduced = useReducedMotion();
  const manage = isOk(ask("widget.manage"));
  const edit = editing && manage;
  const c = useCfg<PopupCfg>(w, readPopup);
  const cfg = c.cfg;
  const type = popupType(w.layout);
  const defs = popupDefaults(type, t.home?.name ?? "");
  const [copies, setCopies] = useState(0);
  const [tick, setTick] = useState(0);
  const auto = cfg.fx === "auto" && !reduced && !mobile;

  useEffect(() => {
    if (!auto) return;
    const id = setInterval(() => setTick((n) => n + 1), POPUP_AUTO_SEC * 1000);
    return () => clearInterval(id);
  }, [auto]);

  const extra = mobile ? 0 : cfg.fx === "cascade" ? Math.min(copies, cfg.max - 1) : auto ? autoCount(tick, cfg.max) : 0;

  const hit = () => {
    if (cfg.fx === "cascade" && !mobile) {
      const n = cascadeNext(copies, cfg.max);
      setCopies(n.copies);
      if (n.reset) toast.show(POPUP_W.tooMany);
      return;
    }
    toast.show(POPUP_W.deco);
  };

  const text = (k: PopupTxKey) => cfg.tx[k] ?? defs[k];
  const setTx = (k: PopupTxKey, v: string) => c.set((x) => ({ ...x, tx: { ...x.tx, [k]: v } }));

  const vars = { "--pwbar": w.color_mode === "custom" ? "var(--wb)" : "var(--ac)", "--pwbt": w.color_mode === "custom" ? "var(--bt)" : "var(--on)" } as CSSProperties;
  const label = layoutLabel("popup", type);

  const win = (i: number) => {
    const copy = i > 0;
    const ed = edit && !copy;
    const T = (k: PopupTxKey, cls?: string): ReactNode =>
      ed ? (
        <input className={`${styles.ti} ${cls ?? ""}`} value={cfg.tx[k] ?? ""} placeholder={defs[k]} maxLength={POPUP_TX_MAX} aria-label={POPUP_W.editAria(POPUP_W.field[k])} onChange={(e) => setTx(k, e.target.value)} />
      ) : (
        <span className={cls}>{text(k)}</span>
      );
    const B = (k: "b1" | "b2", extraCls?: string): ReactNode =>
      ed ? (
        <span className={`${styles.bt} ${extraCls ?? ""}`}>
          <input className={styles.ti} value={cfg.tx[k] ?? ""} placeholder={defs[k]} maxLength={POPUP_TX_MAX} aria-label={POPUP_W.editAria(POPUP_W.field[k])} onChange={(e) => setTx(k, e.target.value)} style={{ textAlign: "center", width: "5.5em" }} />
        </span>
      ) : (
        <button type="button" className={`${styles.bt} ${extraCls ?? ""}`} tabIndex={copy ? -1 : undefined} onClick={hit}>
          {text(k)}
        </button>
      );
    return (
      <div
        key={i}
        className={styles.pw}
        data-chrome={cfg.chrome}
        data-fx={copy && (cfg.fx === "cascade" || cfg.fx === "auto") ? "none" : cfg.fx}
        data-copy={copy ? "1" : undefined}
        style={copy ? { left: i * POPUP_CASCADE_STEP, top: i * POPUP_CASCADE_STEP, zIndex: i + 1 } : undefined}
        role="group"
        aria-label={POPUP_W.aria(label)}
        aria-hidden={copy || undefined}
        data-testid={copy ? "popup-copy" : "popup-win"}
      >
        <div className={styles.tt}>
          <span className={styles.tn}>{T("title")}</span>
          <button type="button" className={styles.xb} aria-label={POPUP_W.close} tabIndex={copy ? -1 : undefined} onClick={() => (copy ? setCopies((n) => Math.max(0, n - 1)) : close())}>
            <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
              <path d="M1 1l8 8M9 1L1 9" stroke="currentColor" strokeWidth="1.6" />
            </svg>
          </button>
        </div>
        <div className={styles.inr}>
          {type === "error" && (
            <>
              <div className={`${styles.bd} ${styles.row}`}>
                <PopupIconPic icon={cfg.icon} />
                <div className={styles.tx}>
                  {T("msg", styles.msg)}
                  {T("sub", styles.sub)}
                </div>
              </div>
              <div className={styles.bts}>
                {B("b1")}
                {B("b2")}
              </div>
            </>
          )}
          {type === "download" && (
            <>
              <div className={`${styles.bd} ${styles.row}`}>
                <TypeIcon type="download" />
                <div className={styles.tx}>
                  {T("file", `${styles.msg} ${styles.ell}`)}
                  <div className={styles.pg}>
                    <i />
                  </div>
                  {T("status", styles.sub)}
                </div>
              </div>
              <div className={styles.bts}>{B("b1")}</div>
            </>
          )}
          {type === "message" && (
            <>
              <div className={`${styles.bd} ${styles.row}`}>
                <TypeIcon type="message" />
                <div className={styles.tx}>
                  <div className={styles.mh}>
                    {T("from", styles.from)}
                    {T("time", styles.sub)}
                  </div>
                  {T("msg", styles.bub)}
                </div>
              </div>
              <div className={styles.bts}>
                {B("b1")}
                {B("b2")}
              </div>
            </>
          )}
          {type === "search" && (
            <div className={`${styles.bd} ${styles.col}`}>
              <div className={styles.logo}>{T("logo", styles.lg)}</div>
              <div className={styles.sb}>
                <span className={styles.qi}>{T("q")}</span>
                {B("b1", styles.sbt)}
              </div>
              {T("hint", styles.sub)}
            </div>
          )}
          {type === "notfound" && (
            <div className={`${styles.bd} ${styles.nf}`}>
              {T("code", styles.code)}
              {T("msg", styles.msg)}
              {T("sub", styles.sub)}
              <div className={styles.bts} style={{ justifyContent: "center" }}>
                {B("b1")}
              </div>
            </div>
          )}
          {type === "trash" && (
            <>
              <div className={`${styles.bd} ${styles.row}`}>
                <TypeIcon type="trash" />
                <div className={styles.tx}>
                  {T("msg", styles.msg)}
                  {T("sub", styles.sub)}
                </div>
              </div>
              <div className={styles.bts}>
                {B("b1")}
                {B("b2")}
              </div>
            </>
          )}
        </div>
      </div>
    );
  };

  /*
   * 창 폭을 바꾸면 안의 글자 · 그림 · 단추가 비율대로 같이 커져요(2026-12-07 "꾸밈 창은 가로폭만 늘어나").
   * 처음 폭(KINDS.popup.width)을 1배로 두고 CSS zoom으로 통째로 키워요 — 높이도 같이 늘어요.
   * 폰(쌓아서 그림)은 폭이 화면을 따라가서 1배 그대로.
   */
  const scale = mobile ? 1 : Math.round((w.w / KINDS.popup.width) * 1000) / 1000;
  const zoomStyle = scale !== 1 ? ({ ...vars, zoom: scale } as CSSProperties) : vars;
  return (
    <div className={styles.stack} style={zoomStyle} data-mobile={mobile ? "1" : undefined} data-type={type} data-scale={scale} data-testid="popup">
      {Array.from({ length: extra + 1 }, (_, i) => win(i))}
    </div>
  );
}
