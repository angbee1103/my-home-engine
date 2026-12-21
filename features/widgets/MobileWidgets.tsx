"use client";

/**
 * 모바일 "위젯" 탭(시안 1-2 아래 탭 · 8-28 (다) · 23 문서 8장 F16).
 *
 * - 모바일 홈에 안 쌓인 위젯(꺼 둔 것 · 스티커처럼 모바일에서 늘 숨는 것 · 잠깐 닫은 것)을 하나씩 눌러 펼쳐 봐요.
 *   손님도 여기서 구경해요(넣어 둔 위젯은 손님에게 아예 안 가요 — 문이 걸러요).
 * - 주인 · "테마 · 꾸미기"를 맡은 공동 작성자에게만 위 칸: [위젯 서랍] [홈 아이콘 꾸미기].
 */

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Icon } from "@/components/icons/Icon";
import { Button } from "@/components/common/Button";
import { useTheme } from "@/components/shell/ThemeProvider";
import homeStyles from "@/components/shell/home/home.module.css";
import { ROUTES } from "@/lib/routes";
import { FALLBACK_COLORS } from "@/lib/shell/theme";
import { DRAWER, ICON, MWIDGET } from "@/lib/text/widgets";
import { KINDS } from "@/lib/widgets/kinds";
import { useDrawer } from "./drawer/DrawerProvider";
import { WidgetWindow } from "./frame/WidgetWindow";
import { useWidgetView } from "./viewState";
import { homeBands, mobileStack, useWidgetVisible } from "./WidgetDesk";
import styles from "./widgets.module.css";

export function MobileWidgets() {
  const d = useDrawer();
  const router = useRouter();
  const view = useWidgetView();
  const visible = useWidgetVisible();
  const t = useTheme();
  const colors = t.current?.colors ?? FALLBACK_COLORS;
  const [open, setOpen] = useState<string | null>(null);

  const out = d.widgets.filter((w) => w.out && visible(w));
  const onHome = new Set([...mobileStack(out.filter((w) => !view.closed.has(w.id)), visible), ...homeBands(out, visible, true)].map((w) => w.id));
  const rest = out.filter((w) => !onHome.has(w.id)).sort((a, b) => a.mobile_ord - b.mobile_ord || a.id.localeCompare(b.id));

  return (
    <section className={homeStyles.panel} aria-labelledby="panel-widgets" data-testid="mobile-widgets">
      <h1 id="panel-widgets" className={homeStyles.panelTitle}>
        {MWIDGET.title}
      </h1>
      <p className={homeStyles.panelHint}>{MWIDGET.hint}</p>
      {d.manage && (
        <div className={styles.owner} data-testid="mobile-widgets-owner">
          <Button tone="solid" onClick={d.open}>
            <Icon name="widgets" size={16} />
            {DRAWER.open}
          </Button>
          <Button
            onClick={() => {
              d.setIconMode(true);
              router.push(ROUTES.homeTab("home"));
            }}
          >
            {ICON.startMobile}
          </Button>
          <p className={styles.ownerNote}>{MWIDGET.ownerNote}</p>
        </div>
      )}
      <h2 className={styles.sub}>{MWIDGET.notOnHome}</h2>
      {rest.length === 0 ? (
        <p className={styles.note}>{MWIDGET.empty}</p>
      ) : (
        <div className={styles.list}>
          {rest.map((w) => {
            const isOpen = open === w.id;
            const why = view.closed.has(w.id) ? MWIDGET.closedTemp : MWIDGET.hidden;
            return (
              <div key={w.id}>
                <button
                  type="button"
                  className={styles.row}
                  aria-expanded={isOpen}
                  aria-controls={`mw-${w.id}`}
                  aria-label={isOpen ? MWIDGET.closeOne(w.name) : MWIDGET.openOne(w.name)}
                  onClick={() => setOpen(isOpen ? null : w.id)}
                >
                  <span>{w.name}</span>
                  <span className={styles.rowSub}>
                    {KINDS[w.kind].label} · {why}
                    <Icon name={isOpen ? "chevronUp" : "chevronDown"} size={14} />
                  </span>
                </button>
                {isOpen && (
                  <div id={`mw-${w.id}`} className={styles.opened}>
                    <WidgetWindow widget={w} theme={colors} stacked />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
