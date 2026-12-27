"use client";

/**
 * 테마 위젯의 안(F18 ① · 시안 8-21 · 8-22 · D4 5-1 · 5-4) — 저장한 테마를 홈에서 바로 바꿔요.
 * 레이아웃 셋: 목록(색 점 넷 + 이름 + 대표 표시 + 체크) · 미리보기 카드(테마 색으로 그린 작은 화면) · 동그라미(테마 색 원 + "지금 ○○").
 *
 * - 누르면 메뉴줄 테마 ▾와 같아요(useTheme().choose): 주인 · 맡은 공동 작성자가 **서랍을 연 동안** = 대표 테마가 바뀜 /
 *   그 밖(서랍을 안 연 주인도 — 확정 2026-12-28) = **내 화면에서만** 바뀜(새로 고쳐도 이 탭에서는 남고 · 로그아웃 · 사람 바꾸기 때 대표로 — F5).
 * - 구경 중이면 아래에 "다른 테마를 구경하는 중이에요 · [대표 테마로 돌아가기]"(시안 8-21).
 * - 글자 두 곳(대표 · 지금)은 위젯 안 설정(D5 15장 D theme `{ tx }`). "모든 테마가 같이 쓰는 것" 안내는 위젯에 두지 않고
 *   설정 › 테마에만(확인 7장 — 보는 사람 모두에게 설명이 보이는 건 싫음 · tx.shared 칸은 남겨 두되 쓰지 않아요).
 * - 미리보기 카드가 위젯 폭보다 많으면 가로 스크롤 막대 대신 양옆 ‹ › 단추로 한 장씩 넘겨요(손가락으로 밀어도 돼요 — 7장).
 * - 미리보기 카드 · 동그라미에는 테마마다 사진을 넣을 수 있어요(설정 › 위젯 모양 · F18 ① 확인 6장) — 사진은 문이
 *   보는 사람이 읽을 수 있는 것만 줘요(view.theme_pics). 없으면 테마 색으로 그려요.
 * - 크기는 위젯 폭을 따라 같은 비율로 커지고 작아져요(theme.module.css의 --u).
 */

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useTheme } from "@/components/shell/ThemeProvider";
import type { ThemeRow } from "@/lib/data/types";
import { THEME_W } from "@/lib/text/widgetF18";
import { readThemeW, themeText } from "@/lib/widgets/f18Cfg";
import type { WidgetBodyProps } from "../registry";
import { useDrawer } from "../drawer/DrawerProvider";
import { WidgetPic } from "../content/WidgetPic";
import styles from "./theme.module.css";
import { scrollMotion } from "@/lib/shell/motion";

function Check() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
      <path d="M2.5 7.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function ThemeBody({ widget: w }: WidgetBodyProps) {
  const th = useTheme();
  const asMain = useDrawer().mode !== null;
  const cfg = readThemeW(w.cfg);
  const mainL = themeText(cfg, "main");
  const nowL = themeText(cfg, "now");
  const cur = th.current;
  const layout = w.layout === "card" || w.layout === "dots" ? w.layout : "list";
  const pick = (t: ThemeRow) => void th.choose(t.id, asMain);
  const aria = (t: ThemeRow) => THEME_W.pickAria(t.name, t.id === th.mainId, t.id === cur?.id);
  const pics = w.view?.theme_pics ?? {};
  const photo = (t: ThemeRow) => {
    const p = pics[t.id];
    return p ? <WidgetPic className={styles.photo} img={p.img} fit={p.fit} zoom={p.zoom} x={p.x} y={p.y} /> : null;
  };

  return (
    <div className={styles.box}>
      <div className={styles.wb} data-layout={layout} data-testid="theme-widget">
        {layout === "list" && (
          <div className={styles.list}>
            {th.themes.map((t) => (
              <button key={t.id} type="button" aria-pressed={t.id === cur?.id} aria-label={aria(t)} onClick={() => pick(t)}>
                <span className={styles.sw4} aria-hidden="true">
                  {[t.colors.bg, t.colors.sf, t.colors.tx, t.colors.ac].map((c, i) => (
                    <i key={i} style={{ background: c }} />
                  ))}
                </span>
                <span className={styles.nm}>{t.name}</span>
                {t.id === th.mainId && <span className={styles.badge}>{mainL}</span>}
                <span className={styles.ck}>{t.id === cur?.id && <Check />}</span>
              </button>
            ))}
          </div>
        )}
        {layout === "card" && (
          <CardStrip count={th.themes.length}>
            {th.themes.map((t) => (
              <button key={t.id} type="button" aria-pressed={t.id === cur?.id} aria-label={aria(t)} onClick={() => pick(t)}>
                <span className={styles.pv} style={{ background: t.colors.bg }} aria-hidden="true" data-photo={pics[t.id] ? "1" : undefined}>
                  {photo(t) ?? (
                    <>
                      <b
                        style={{
                          background: t.colors.sf,
                          borderColor: t.colors.tx,
                        }}
                      />
                      <u style={{ background: t.colors.ac }} />
                    </>
                  )}
                </span>
                <span className={styles.nl}>
                  <span className={styles.nm}>{t.name}</span>
                  {t.id === th.mainId && <span className={styles.badge}>{mainL}</span>}
                </span>
              </button>
            ))}
          </CardStrip>
        )}
        {layout === "dots" && (
          <div className={styles.dots}>
            <div className={styles.row}>
              {th.themes.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={t.id === cur?.id}
                  aria-label={aria(t)}
                  title={t.name}
                  onClick={() => pick(t)}
                  data-photo={pics[t.id] ? "1" : undefined}
                  style={{
                    background: `conic-gradient(${t.colors.ac} 0 25%, ${t.colors.bg} 25% 75%, ${t.colors.sf} 75%)`,
                  }}
                >
                  {photo(t)}
                </button>
              ))}
            </div>
            {cur && (
              <div className={styles.now}>
                {nowL} <b>{cur.name}</b>
                {cur.id === th.mainId && <span className={styles.badge}>{mainL}</span>}
              </div>
            )}
          </div>
        )}
        {th.viewing && (
          <div className={styles.viewing}>
            <span>{THEME_W.viewing}</span>
            <button type="button" onClick={th.backToMain}>
              {THEME_W.back}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function Arrow({ dir }: { dir: -1 | 1 }) {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
      <path d={dir < 0 ? "M7.5 2L3.5 6l4 4" : "M4.5 2l4 4-4 4"} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** 미리보기 카드 줄 — 스크롤 막대 없이 ‹ › 단추(넘길 곳이 있을 때만)로 한 장씩 · 밀어서도 · 처음에는 지금 테마 카드가 보이게 */
function CardStrip({ count, children }: { count: number; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [edge, setEdge] = useState({ l: false, r: false });
  const read = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const l = el.scrollLeft > 2;
    const r = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
    setEdge((e) => (e.l === l && e.r === r ? e : { l, r }));
  }, []);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const cur = el.querySelector<HTMLElement>('button[aria-pressed="true"]');
    if (cur && (cur.offsetLeft < el.scrollLeft || cur.offsetLeft + cur.offsetWidth > el.scrollLeft + el.clientWidth)) el.scrollLeft = cur.offsetLeft - 8;
    read();
    el.addEventListener("scroll", read, { passive: true });
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(read) : null;
    ro?.observe(el);
    return () => {
      el.removeEventListener("scroll", read);
      ro?.disconnect();
    };
  }, [read, count]);
  const go = (d: -1 | 1) => {
    const el = ref.current;
    if (!el) return;
    const card = el.querySelector<HTMLElement>("button");
    const gap = parseFloat(getComputedStyle(el).columnGap) || 0;
    const step = (card?.offsetWidth ?? el.clientWidth / 2) + gap;
    el.scrollBy({ left: d * step, behavior: scrollMotion() });
  };
  return (
    <div className={styles.strip}>
      <div ref={ref} className={styles.card} data-testid="theme-card-strip">
        {children}
      </div>
      {edge.l && (
        <button type="button" className={`${styles.nav} ${styles.navL}`} aria-label={THEME_W.prev} onClick={() => go(-1)}>
          <Arrow dir={-1} />
        </button>
      )}
      {edge.r && (
        <button type="button" className={`${styles.nav} ${styles.navR}`} aria-label={THEME_W.next} onClick={() => go(1)}>
          <Arrow dir={1} />
        </button>
      )}
    </div>
  );
}
