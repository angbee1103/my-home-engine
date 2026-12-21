"use client";

/**
 * 홈 바탕화면 위의 위젯(F16 · 시안 1-1 · 1-2 · 1-3 · 8-27 · 8-28).
 *
 * - PC: 바탕화면 위 제자리(x · y · 폭 · 겹침). 화면이 좁으면 그릴 때만 안쪽으로 당겨요(저장 값은 그대로).
 *   누구나 서랍이 꺼져 있어도 끌어 옮기고 크기를 바꿀 수 있어요 — **내 화면에서만**(viewState의 local · 새로고침하면 원래대로).
 *   서랍을 연 동안은 원래 배치(처음 들어온 사람이 보는 모습)를 고쳐요.
 * - 모바일: "모바일 홈에 보이기"를 켠 위젯을 차례대로 쌓아요(작은 위젯은 둘씩 나란히 — 시안 1-2) · 끌기 · 겹치기 없음(CLAUDE.md 6장).
 *   아래에 "위젯 N개 더 있음 · 위젯 탭에서 보기".
 * - [×]로 잠깐 닫은 위젯은 그 화면에서만 빠져요(서랍을 연 동안은 다 보여요 — 배치를 고치는 중이라).
 * - 흐르는 공지의 "상단 띠"(F18 ②)는 바탕화면 판이 아니라 메뉴줄 바로 아래 홈 폭 가득 따로 그려요(HomeBands — 옮기지 않음).
 *   모바일은 "모바일 홈에 보이기"를 켠 띠만 홈 탭 맨 위에.
 * - 붙인 스티커(F19)는 PC 바탕화면 판 위 맨 위 겹에 그려요(테마마다 따로 · 모바일은 숨김 — 시안 8-15).
 *   위젯처럼 누구나 내 화면에서만 옮기고 붙여요(새로고침하면 원래대로) · 서랍을 연 꾸미는 사람은 저장.
 * - "손님에게 디데이 보이기"가 꺼져 있으면 D-day 위젯은 손님 · 승인 대기 · 세계 전용 멤버에게 **통째로 안 보여요**(D4 5-5 · 12장 ②).
 */

import Link from "@/components/common/Link";
import { useEffect, useState } from "react";
import { isOk } from "@/lib/auth/can";
import type { WidgetItem } from "@/lib/data/types";
import { useCan } from "@/lib/data/useDoor";
import { ROUTES } from "@/lib/routes";
import { useNarrow } from "@/lib/shell/useNarrow";
import { FALLBACK_COLORS } from "@/lib/shell/theme";
import { MWIDGET } from "@/lib/text/widgets";
import { KINDS, isBand } from "@/lib/widgets/kinds";
import { useTheme } from "@/components/shell/ThemeProvider";
import { useDrawer } from "./drawer/DrawerProvider";
import { WidgetWindow } from "./frame/WidgetWindow";
import { PlacedStickers } from "./stickers/PlacedStickers";
import { useWidgetView, type LocalPlace } from "./viewState";
import styles from "./widgets.module.css";

/** 이 사람이 볼 수 있는 위젯인가(D-day 손님 스위치) */
export function useWidgetVisible(): (w: WidgetItem) => boolean {
  const ask = useCan();
  const t = useTheme();
  const dday = isOk(ask("dday.view", { guest_dday: t.home?.guest_dday === true }));
  return (w) => w.kind !== "dday" || dday;
}

const byMobileOrd = (a: WidgetItem, b: WidgetItem) => a.mobile_ord - b.mobile_ord || a.id.localeCompare(b.id);

/** 모바일 홈에 쌓이는 위젯(차례대로 · 상단 띠는 빼고 — 띠는 맨 위 HomeBands) */
export function mobileStack(ws: readonly WidgetItem[], visible: (w: WidgetItem) => boolean): WidgetItem[] {
  return ws.filter((w) => w.out && w.on_mobile && !KINDS[w.kind].mobileNever && !isBand(w.kind, w.layout) && visible(w)).sort(byMobileOrd);
}

/** 메뉴줄 바로 아래 홈 폭 가득 붙는 띠(흐르는 공지 "상단 띠") — 모바일은 "모바일 홈에 보이기"를 켠 것만 */
export function homeBands(ws: readonly WidgetItem[], visible: (w: WidgetItem) => boolean, narrow: boolean): WidgetItem[] {
  return ws.filter((w) => w.out && isBand(w.kind, w.layout) && (!narrow || w.on_mobile) && visible(w)).sort(byMobileOrd);
}

export function WidgetDesk() {
  const drawer = useDrawer();
  const narrow = useNarrow();
  const view = useWidgetView();
  const visible = useWidgetVisible();
  const t = useTheme();
  const colors = t.current?.colors ?? FALLBACK_COLORS;
  const desk = useDeskSize();
  const deskW = desk.w;

  const shown = drawer.widgets.filter((w) => w.out && !isBand(w.kind, w.layout) && visible(w) && (drawer.editing || !view.closed.has(w.id)));
  // 내 화면에서만 옮긴 자리 · 크기(서랍을 연 동안은 원래 배치)
  const placed = drawer.editing ? shown : shown.map((w) => withLocal(w, view.local.get(w.id)));

  if (narrow) {
    const stack = mobileStack(shown, visible);
    const halves = pairedHalves(stack);
    return (
      <div className={styles.stack} data-testid="widget-stack">
        <div className={styles.stackGrid}>
          {stack.map((w) => (
            <div key={w.id} className={halves.has(w.id) ? styles.half : styles.full}>
              <WidgetWindow widget={w} theme={colors} stacked />
            </div>
          ))}
        </div>
      </div>
    );
  }

  // PC 홈은 화면 높이 한 판(스크롤 없음 — 2026-12-07) · 판 밖으로 나간 위젯은 안쪽으로 당겨 그려요(deskBounds)
  return (
    <div className={styles.layer} data-desk data-edit={drawer.editing ? "1" : undefined} data-drop={drawer.ghost?.over ? "1" : undefined} data-testid="widget-desk">
      {placed.map((w) => (
        <WidgetWindow key={w.id} widget={w} theme={colors} stacked={false} pos={{ x: Math.max(0, Math.min(w.x, deskW - Math.min(w.w, deskW) - 8)), y: w.y, deskH: desk.h }} />
      ))}
      <PlacedStickers themeId={drawer.themeId} />
    </div>
  );
}

/**
 * 모바일 홈의 반 칸 위젯(브금 · D-day) — 쌓는 순서에서 **바로 이웃한 반 칸끼리만** 둘씩 나란히(시안 1-2 · 10장 Z-2 ③).
 * 짝이 없는 반 칸 위젯은 온 폭으로 서요(오른쪽이 비지 않게 · 주인이 정한 순서는 그대로 — F23 가-04).
 */
export function pairedHalves(stack: WidgetItem[]): Set<string> {
  const out = new Set<string>();
  for (let i = 0; i < stack.length; i++) {
    const a = stack[i]!;
    const b = stack[i + 1];
    if (KINDS[a.kind].mobileHalf && b && KINDS[b.kind].mobileHalf) {
      out.add(a.id);
      out.add(b.id);
      i++;
    }
  }
  return out;
}

/** 모바일 홈의 "위젯 N개 더 있음 · 위젯 탭에서 보기" — 게시판 바로가기 칸 아래(시안 1-2 · F23 가-12) */
export function MobileWidgetMore() {
  const drawer = useDrawer();
  const view = useWidgetView();
  const visible = useWidgetVisible();
  const shown = drawer.widgets.filter((w) => w.out && !isBand(w.kind, w.layout) && visible(w) && (drawer.editing || !view.closed.has(w.id)));
  const stack = mobileStack(shown, visible);
  const more = drawer.widgets.filter((w) => w.out && visible(w)).length - stack.length - homeBands(drawer.widgets, visible, true).length;
  if (more <= 0) return null;
  return (
    <Link className={styles.more} href={ROUTES.homeTab("widgets")}>
      {MWIDGET.more(more)}
    </Link>
  );
}

/** 상단 띠(흐르는 공지) — 메뉴줄 바로 아래 · 홈 폭 가득(HomeScreen 맨 위 줄) */
export function HomeBands() {
  const drawer = useDrawer();
  const narrow = useNarrow();
  const visible = useWidgetVisible();
  const t = useTheme();
  const colors = t.current?.colors ?? FALLBACK_COLORS;
  const bands = homeBands(drawer.widgets, visible, narrow);
  if (!bands.length) return null;
  return (
    <div className={styles.bands} data-testid="home-bands">
      {bands.map((w) => (
        <WidgetWindow key={w.id} widget={w} theme={colors} stacked={narrow} band />
      ))}
    </div>
  );
}

function withLocal(w: WidgetItem, p: LocalPlace | undefined): WidgetItem {
  return p ? { ...w, x: p.x, y: p.y, w: p.w, z: p.z } : w;
}

/** 바탕화면 판 크기(그릴 때만 위젯을 안쪽으로 당기려고) — 폭 · 높이 */
function useDeskSize(): { w: number; h: number } {
  const [size, setSize] = useState({ w: 1440, h: 900 });
  useEffect(() => {
    const el = document.querySelector<HTMLElement>("[data-desk]");
    const read = () => setSize({ w: el?.clientWidth || window.innerWidth, h: el?.clientHeight || window.innerHeight });
    read();
    window.addEventListener("resize", read);
    const ro = el && typeof ResizeObserver !== "undefined" ? new ResizeObserver(read) : null;
    if (el) ro?.observe(el);
    return () => {
      window.removeEventListener("resize", read);
      ro?.disconnect();
    };
  }, []);
  return size;
}
