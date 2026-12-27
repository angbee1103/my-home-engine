"use client";

/**
 * 모바일 홈의 탭 셋 — 게시판 · 위젯 · 메뉴(시안 1-2). PC에서는 메뉴줄의 메뉴가 같은 일을 해요(같은 목록 · useShell.ts).
 */

import Link from "@/components/common/Link";
import { useState } from "react";
import { Icon } from "@/components/icons/Icon";
import { useDrawer } from "@/features/widgets/drawer/DrawerProvider";
import { setDevicePref, useDevicePref } from "@/lib/shell/device";
import { FX_PREF, SHELL } from "@/lib/text/shell";
import { Swatches } from "../MenuParts";
import { useTheme } from "../ThemeProvider";
import { useAccountEntries, useBoards, type Entry } from "../useShell";
import styles from "./home.module.css";

function Row({ e }: { e: Entry }) {
  if (e.kind === "link")
    return (
      <Link className={styles.row} href={e.href}>
        <span>{e.label}</span>
        {e.sub && <span className={styles.rowSub}>{e.sub}</span>}
      </Link>
    );
  if (e.kind === "external")
    return (
      <a className={styles.row} href={e.href} target={e.newTab ? "_blank" : undefined} rel="noopener noreferrer">
        <span>{e.label}</span>
        <span className={styles.rowSub}>{e.sub}</span>
      </a>
    );
  if (e.kind === "action")
    return (
      <button type="button" className={styles.row} onClick={() => void e.run()}>
        <span>{e.label}</span>
      </button>
    );
  return <p className={styles.rowNote}>{e.label}</p>;
}

export function BoardsPanel() {
  const { menu, ready } = useBoards();
  return (
    <section className={styles.panel} aria-labelledby="panel-boards">
      <h1 id="panel-boards" className={styles.panelTitle}>
        {SHELL.boards}
      </h1>
      {menu.map((e) => (
        <Row key={e.key} e={e} />
      ))}
      {ready && menu.length === 0 && <p className={styles.rowNote}>{SHELL.menuBoardsEmpty}</p>}
    </section>
  );
}

export function MenuPanel() {
  const t = useTheme();
  const asMain = useDrawer().mode !== null;
  const account = useAccountEntries();
  const [themesOpen, setThemesOpen] = useState(false);
  return (
    <section className={styles.panel} aria-labelledby="panel-menu">
      <h1 id="panel-menu" className={styles.panelTitle}>
        {SHELL.menuTab}
      </h1>
      <button type="button" className={styles.row} aria-expanded={themesOpen} aria-controls="menu-themes" onClick={() => setThemesOpen((v) => !v)}>
        <span>{SHELL.themeChange}</span>
        <span className={styles.rowSub}>
          {t.current?.name}
          <Icon name={themesOpen ? "chevronUp" : "chevronDown"} size={14} />
        </span>
      </button>
      {themesOpen && (
        <div id="menu-themes" role="radiogroup" aria-label={SHELL.theme} className={styles.themeList}>
          <p className={styles.panelHint}>{SHELL.themeHint(t.canManage, asMain)}</p>
          {t.themes.map((th) => (
            <button key={th.id} type="button" role="radio" aria-checked={t.current?.id === th.id} className={styles.themeRow} onClick={() => void t.choose(th.id, asMain)}>
              <span className={styles.themeName}>
                <span className={styles.check} aria-hidden="true">
                  {t.current?.id === th.id && <Icon name="check" size={16} />}
                </span>
                <Swatches colors={th.colors} />
                {th.name}
              </span>
              {th.id === t.mainId && <span className={styles.rowSub}>{SHELL.themeMain}</span>}
            </button>
          ))}
          {t.viewing && (
            <button type="button" className={styles.themeRow} onClick={t.backToMain}>
              {SHELL.themeBack}
            </button>
          )}
        </div>
      )}
      <EffectPrefRows />
      {account.map((e) => (
        <Row key={e.key} e={e} />
      ))}
    </section>
  );
}

/** 이 기기에서 화면 효과 · 커서(누를 때) 효과 끄기 — PC 테마 메뉴와 같은 값(lib/shell/device) */
function EffectPrefRows() {
  const fxOff = useDevicePref("fxOff");
  const cursorOff = useDevicePref("cursorOff");
  const row = (label: string, off: boolean, k: "fxOff" | "cursorOff") => (
    <button type="button" role="switch" aria-checked={off} className={styles.row} onClick={() => setDevicePref(k, !off)}>
      <span>{label}</span>
      <span className={styles.rowSub}>{off ? FX_PREF.offWord : FX_PREF.on}</span>
    </button>
  );
  return (
    <>
      {row(FX_PREF.fxOff, fxOff, "fxOff")}
      {row(FX_PREF.cursorOff, cursorOff, "cursorOff")}
      <p className={styles.panelHint}>{FX_PREF.note}</p>
    </>
  );
}
