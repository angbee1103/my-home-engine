"use client";

/**
 * 위젯 서랍(F16 · 시안 8-27 (가) 오른쪽 패널 · 8-28 아래에서 올라오는 서랍 · D4 5-3).
 *
 * - 머리: "위젯 서랍 [배치 편집 중]" · [›] 서랍 접기(편집은 계속) · [×] 서랍 닫기.
 * - 탭 넷: 꺼낸 위젯 · 넣어 둔 위젯 · 새 위젯 · 모바일 홈. ⚙ · [설정]을 누르면 서랍이 그 위젯의 설정 화면으로 바뀌어요(Settings.tsx).
 * - 아래: [줄 맞추기](PC) · [모두 넣어 두기] · [한 동작 되돌리기] · [지난 배치 N](누르면 목록).
 * - 위젯을 끄는 동안 서랍이 옆으로 비켜요(반투명 띠만). 접으면 위에 "배치 편집 중 · 서랍을 접었어요 · [서랍 펼치기] [편집 끝내기]".
 * - 닫을 때 바뀐 게 있으면 아래 줄 "배치를 바꿨어요 · 저장하면 손님에게도 이 배치로 보여요 [저장] [원래대로] [계속 편집]".
 *   편집 중에 테마가 바뀌면 같은 줄 · 같은 단추로 무엇이 되는지 적어 보여요(확인 23-F18 7장).
 * - Esc: 설정 화면이면 서랍으로 · 아니면 서랍 닫기(바뀐 게 있으면 묻기).
 */

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons/Icon";
import { Button } from "@/components/common/Button";
import { layout_history_list } from "@/lib/data";
import type { LayoutHistoryItem } from "@/lib/data/types";
import { useDoor } from "@/lib/data/useDoor";
import { useNarrow } from "@/lib/shell/useNarrow";
import { stampText } from "@/lib/text/date";
import { DRAWER } from "@/lib/text/widgets";
import { useTheme } from "@/components/shell/ThemeProvider";
import { useDrawer, type DrawerTab } from "./DrawerProvider";
import { MobileTab, NewTab, OutTab, StashTab } from "./DrawerTabs";
import { Settings } from "./Settings";
import styles from "./drawer.module.css";

const TAB_ORDER: DrawerTab[] = ["out", "stash", "new", "mobile"];

export function DrawerPanel() {
  const d = useDrawer();
  const narrow = useNarrow();
  const t = useTheme();
  const panelRef = useRef<HTMLElement | null>(null);

  // Esc
  useEffect(() => {
    if (d.mode !== "open") return;
    const fn = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (document.querySelector("dialog[open]")) return; // 창이 열려 있으면 창이 먼저
      e.preventDefault();
      if (d.cfgId) d.closeCfg();
      else d.requestClose();
    };
    window.addEventListener("keydown", fn);
    return () => window.removeEventListener("keydown", fn);
  }, [d]);

  if (d.mode === null) return null;

  const outs = d.widgets.filter((w) => w.out).length;
  const stash = d.widgets.length - outs;

  return (
    <>
      {d.mode === "open" && (
        <aside
          ref={panelRef}
          className={styles.panel}
          data-peek={d.peek ? "1" : undefined}
          data-sheet={narrow ? "1" : undefined}
          aria-label={DRAWER.title}
          data-testid="widget-drawer"
          data-drawer-panel
        >
          <div className={styles.head}>
            <span className={styles.headTitle}>
              {DRAWER.title} <i className={styles.editTag}>{DRAWER.editing}</i>
            </span>
            <span className={styles.headBtns}>
              {!narrow && (
                <button type="button" className={styles.ib} aria-label={DRAWER.fold} title={DRAWER.foldHint} onClick={d.fold}>
                  <Icon name="chevronRight" size={16} />
                </button>
              )}
              <button type="button" className={styles.ib} aria-label={DRAWER.close} onClick={d.requestClose}>
                <Icon name="close" size={14} />
              </button>
            </span>
          </div>
          <p className={styles.themeLine}>
            {DRAWER.themeLine(t.current?.name ?? "")} · {DRAWER.counts(outs, stash)}
          </p>
          {d.cfgId ? (
            <Settings id={d.cfgId} />
          ) : (
            <>
              <div className={styles.tabs} role="tablist" aria-label={DRAWER.title}>
                {TAB_ORDER.map((k) => {
                  const n = k === "out" ? outs : k === "stash" ? stash : null;
                  return (
                    <button key={k} type="button" role="tab" id={`dr-tab-${k}`} aria-selected={d.tab === k} aria-controls={`dr-pane-${k}`} className={styles.tab} onClick={() => d.setTab(k)}>
                      {DRAWER.tabs[k]}
                      {n !== null && <i>{n}</i>}
                    </button>
                  );
                })}
              </div>
              <div className={styles.body} role="tabpanel" id={`dr-pane-${d.tab}`} aria-labelledby={`dr-tab-${d.tab}`}>
                {d.tab === "out" && <OutTab />}
                {d.tab === "stash" && <StashTab />}
                {d.tab === "new" && <NewTab />}
                {d.tab === "mobile" && <MobileTab />}
              </div>
              <Foot narrow={narrow} />
            </>
          )}
        </aside>
      )}
      {d.mode === "mini" && (
        <div className={styles.ebar} role="status" data-testid="drawer-mini">
          <b>{DRAWER.editing}</b>
          <span>{DRAWER.miniBar}</span>
          <Button onClick={d.unfold}>{DRAWER.unfold}</Button>
          <Button tone="solid" onClick={d.requestClose}>
            {DRAWER.endEdit}
          </Button>
        </div>
      )}
      {d.mode === "ask" && <AskBar />}
      {d.ghost && (
        <div className={styles.ghost} style={{ left: d.ghost.x + 12, top: d.ghost.y + 12 }} aria-hidden="true">
          <Icon name="plus" size={14} />
          {DRAWER.dropHere(d.ghost.name)}
        </div>
      )}
    </>
  );
}

function Foot({ narrow }: { narrow: boolean }) {
  const d = useDrawer();
  const [open, setOpen] = useState(false);
  const q = useDoor<LayoutHistoryItem[]>("layout_history_list", [d.themeId], () => layout_history_list(d.themeId), !!d.themeId);
  const list = q.data?.ok ? q.data.data : [];
  return (
    <div className={styles.foot}>
      <div className={styles.tools}>
        {!narrow && <Button onClick={d.tidyUp}>{DRAWER.tidy}</Button>}
        <Button onClick={d.stashAll}>{DRAWER.stashAll}</Button>
        <Button onClick={d.undo} aria-disabled={!d.canUndo || undefined}>
          {DRAWER.undo}
        </Button>
        <Button aria-expanded={open} aria-controls="drawer-history" onClick={() => setOpen((v) => !v)}>
          {DRAWER.history(list.length)}
          <Icon name={open ? "chevronUp" : "chevronDown"} size={14} />
        </Button>
      </div>
      {open && (
        <div id="drawer-history" className={styles.hist}>
          <p className={styles.hint}>{DRAWER.historyTitle}</p>
          {list.length === 0 && <p className={styles.hint}>{DRAWER.historyEmpty}</p>}
          {list.map((h) => {
            const when = stampText(h.saved_at);
            return (
              <Button key={h.id} onClick={() => d.restoreHistory(h.items, when)}>
                {DRAWER.historyItem(when)}
              </Button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/**
 * 묻는 줄(닫으려는데 바뀐 게 있음 · 편집 중에 테마가 바뀜). 화면 아래에 떠서, 그동안 뜨는 알림은 이 줄 위로 올려요
 * (테마를 바꾼 알림이 단추를 가리던 것 — 확인 23-F18 7장).
 */
function AskBar() {
  const d = useDrawer();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    const root = document.documentElement;
    if (!el) return;
    const put = () => root.style.setProperty("--ask-bar", `${Math.ceil(el.getBoundingClientRect().height) + 8}px`);
    put();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(put) : null;
    ro?.observe(el);
    return () => {
      ro?.disconnect();
      root.style.removeProperty("--ask-bar");
    };
  }, []);
  return (
    <div ref={ref} className={`${styles.ebar} ${styles.ask}`} role="alertdialog" aria-labelledby="drawer-ask-title" aria-describedby="drawer-ask-sub" data-testid="drawer-ask" data-switch={d.switched ? "1" : undefined}>
      <b id="drawer-ask-title">{d.switched ? DRAWER.switchTitle(d.switched.from, d.dirty) : DRAWER.askTitle}</b>
      <span id="drawer-ask-sub">{d.switched ? DRAWER.switchSub(d.switched.from, d.switched.to, d.dirty) : DRAWER.askSub}</span>
      <span className={styles.askBtns}>
        <Button tone="solid" onClick={() => void d.save()}>
          {DRAWER.save}
        </Button>
        <Button onClick={d.revert}>{DRAWER.revert}</Button>
        <Button tone="text" onClick={d.keep}>
          {DRAWER.keep}
        </Button>
      </span>
    </div>
  );
}
