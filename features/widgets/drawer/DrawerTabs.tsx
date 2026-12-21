"use client";

/**
 * 위젯 서랍의 탭 넷(시안 8-27 · 8-28 · D4 5-3).
 * - 꺼낸 위젯: 종류 그림 · 이름 · 종류 · 레이아웃 / [설정] [찾기] [넣어 두기] [복제] [지우기] [모바일 보임 / 숨김]
 * - 넣어 둔 위젯: [꺼내기](원래 자리) · 끌어서 바탕화면에 놓기(PC) / 다른 테마에서 가져오기 → [복사해 오기]
 * - 새 위젯: 기능 위젯 아홉 · 꾸밈 위젯 셋 → 레이아웃 고르기 → [새 위젯 꺼내기](홈 빈자리에 놓여요)
 * - 모바일 홈: 꺼낸 위젯마다 보임 / 숨김 · 위아래 차례 · 폰 미리보기
 */

import { useState, type PointerEvent as RPointerEvent } from "react";
import { Icon } from "@/components/icons/Icon";
import { Button } from "@/components/common/Button";
import { list_other_widgets } from "@/lib/data";
import type { WidgetItem } from "@/lib/data/types";
import { useDoor } from "@/lib/data/useDoor";
import { useNarrow } from "@/lib/shell/useNarrow";
import { DRAWER } from "@/lib/text/widgets";
import { KINDS, kindLine } from "@/lib/widgets/kinds";
import type { WidgetKind } from "@/lib/config/keys";
import { WIDGET_KINDS } from "@/lib/config/keys";
import { WIDGET_ICON } from "../registry";
import { useDrawer } from "./DrawerProvider";
import styles from "./drawer.module.css";

function KindIcon({ kind, size = 20 }: { kind: WidgetKind; size?: number }) {
  return (
    <span className={styles.k} aria-hidden="true">
      <Icon name={WIDGET_ICON[kind]} size={size} />
    </span>
  );
}

/* ── 꺼낸 위젯 ───────────────────────────────────────── */

export function OutTab() {
  const d = useDrawer();
  const outs = d.widgets.filter((w) => w.out).sort((a, b) => b.z - a.z);
  if (!outs.length) return <p className={styles.empty}>{DRAWER.outEmpty}</p>;
  return (
    <ul className={styles.list} aria-label={DRAWER.tabs.out}>
      {outs.map((w) => (
        <li key={w.id} className={styles.it}>
          <KindIcon kind={w.kind} />
          <span className={styles.tx}>
            <b>{w.name}</b>
            <span>{kindLine(w.kind, w.layout)}</span>
          </span>
          <span className={styles.ac}>
            <Button className={styles.ab} onClick={() => d.openCfg(w.id)} aria-label={`${w.name} ${DRAWER.set}`}>
              {DRAWER.set}
            </Button>
            <Button className={styles.ab} onClick={() => d.find(w.id)} aria-label={`${w.name} ${DRAWER.find}`}>
              {DRAWER.find}
            </Button>
            <Button className={styles.ab} onClick={() => d.stash(w.id)} aria-label={`${w.name} ${DRAWER.stash}`}>
              {DRAWER.stash}
            </Button>
            <Button className={styles.ab} onClick={() => void d.copy(w.id)} aria-label={`${w.name} ${DRAWER.dup}`}>
              {DRAWER.dup}
            </Button>
            <Button className={styles.ab} onClick={(e) => d.trash(w.id, e.currentTarget)} aria-label={`${w.name} ${DRAWER.del}`}>
              {DRAWER.del}
            </Button>
            {!KINDS[w.kind].mobileNever && (
              <Button className={styles.ab} aria-pressed={w.on_mobile} aria-label={`${w.name} ${DRAWER.mobile} · ${w.on_mobile ? DRAWER.mobileOn : DRAWER.mobileOff}`} onClick={() => d.setMobile(w.id, !w.on_mobile)}>
                {DRAWER.mobile} · {w.on_mobile ? DRAWER.mobileOn : DRAWER.mobileOff}
              </Button>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}

/* ── 넣어 둔 위젯 · 다른 테마에서 가져오기 ─────────────── */

export function StashTab() {
  const d = useDrawer();
  const narrow = useNarrow();
  const stash = d.widgets.filter((w) => !w.out);

  /** 끌어서 바탕화면에 놓기(PC · 포인터 공용) — 서랍 밖 바탕화면에서 놓으면 그 자리에 꺼내요 */
  const dragFrom = (w: WidgetItem) => (e: RPointerEvent<HTMLElement>) => {
    if (narrow || e.button !== 0 || (e.target as HTMLElement).closest("button")) return;
    e.preventDefault();
    const el = e.currentTarget;
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      /* 그대로 */
    }
    const sx = e.clientX;
    const sy = e.clientY;
    let moved = false;
    const overDesk = (x: number, y: number) => {
      const hit = document.elementsFromPoint(x, y);
      if (hit.some((n) => n instanceof HTMLElement && n.hasAttribute("data-drawer-panel"))) return null;
      const desk = document.querySelector<HTMLElement>("[data-desk]");
      if (!desk) return null;
      const r = desk.getBoundingClientRect();
      if (x < r.left || x > r.right || y < r.top || y > r.bottom) return null;
      return { x: x - r.left - 20, y: y - r.top - 12 };
    };
    const mv = (ev: PointerEvent) => {
      if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 6) return;
      moved = true;
      d.setPeek(true);
      d.setGhost({ id: w.id, name: w.name, x: ev.clientX, y: ev.clientY, over: !!overDesk(ev.clientX, ev.clientY) });
    };
    const up = (ev: PointerEvent) => {
      el.removeEventListener("pointermove", mv);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", cancel);
      d.setGhost(null);
      d.setPeek(false);
      if (!moved) return;
      const at = overDesk(ev.clientX, ev.clientY);
      if (at) d.takeOut(w.id, at);
    };
    const cancel = () => {
      el.removeEventListener("pointermove", mv);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", cancel);
      d.setGhost(null);
      d.setPeek(false);
    };
    el.addEventListener("pointermove", mv);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", cancel);
  };

  return (
    <>
      <p className={styles.hint}>{DRAWER.stashHint}</p>
      {stash.length === 0 ? (
        <p className={styles.empty}>{DRAWER.stashEmpty}</p>
      ) : (
        <ul className={styles.list} aria-label={DRAWER.tabs.stash}>
          {stash.map((w) => (
            <li key={w.id} className={`${styles.it} ${narrow ? "" : styles.drag}`} onPointerDown={dragFrom(w)} title={narrow ? undefined : DRAWER.dragHint(w.name)}>
              <KindIcon kind={w.kind} />
              <span className={styles.tx}>
                <b>{w.name}</b>
                <span>{kindLine(w.kind, w.layout)}</span>
              </span>
              <span className={styles.ac}>
                <Button className={styles.ab} tone="solid" onClick={() => d.takeOut(w.id)} aria-label={`${w.name} ${DRAWER.takeOut}`}>
                  {DRAWER.takeOut}
                </Button>
                <Button className={styles.ab} onClick={() => d.openCfg(w.id)} aria-label={`${w.name} ${DRAWER.set}`}>
                  {DRAWER.set}
                </Button>
                <Button className={styles.ab} onClick={(e) => d.trash(w.id, e.currentTarget)} aria-label={`${w.name} ${DRAWER.del}`}>
                  {DRAWER.del}
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}
      <ImportOther />
    </>
  );
}

function ImportOther() {
  const d = useDrawer();
  const q = useDoor<(WidgetItem & { theme_name: string })[]>("list_other_widgets", [d.themeId], () => list_other_widgets(d.themeId), !!d.themeId);
  const list = q.data?.ok ? q.data.data : [];
  return (
    <section className={styles.imp} aria-labelledby="drawer-import">
      <h3 id="drawer-import" className={styles.sec}>
        {DRAWER.importTitle}
      </h3>
      {list.length === 0 && q.data && <p className={styles.empty}>{DRAWER.importEmpty}</p>}
      <ul className={styles.list}>
        {list.map((w) => (
          <li key={w.id} className={styles.it}>
            <KindIcon kind={w.kind} />
            <span className={styles.tx}>
              <b>{w.name}</b>
              <span>
                {w.theme_name} · {kindLine(w.kind, w.layout)}
              </span>
            </span>
            <span className={styles.ac}>
              <Button className={styles.ab} onClick={() => void d.copy(w.id, true)} aria-label={`${w.theme_name}의 ${w.name} ${DRAWER.importBtn}`}>
                {DRAWER.importBtn}
              </Button>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ── 새 위젯 ─────────────────────────────────────────── */

export function NewTab() {
  const d = useDrawer();
  const [kind, setKind] = useState<WidgetKind>("dday");
  const [layout, setLayout] = useState<string>(KINDS.dday.layouts[0]?.key ?? "");
  const info = KINDS[kind];
  const pick = (k: WidgetKind) => {
    setKind(k);
    setLayout(KINDS[k].layouts[0]?.key ?? "");
  };
  const group = (g: "f" | "d", title: string) => (
    <>
      <h3 className={styles.sec}>{title}</h3>
      <div className={styles.kinds} role="radiogroup" aria-label={title}>
        {WIDGET_KINDS.filter((k) => KINDS[k].group === g).map((k) => (
          <button key={k} type="button" role="radio" aria-checked={kind === k} className={styles.kind} onClick={() => pick(k)}>
            <KindIcon kind={k} size={22} />
            {KINDS[k].label}
          </button>
        ))}
      </div>
    </>
  );
  return (
    <>
      {group("f", DRAWER.groupF)}
      {group("d", DRAWER.groupD)}
      <div className={styles.lys}>
        <b>{DRAWER.pickLayout(info.label)}</b>
        {info.layouts.length > 1 ? (
          <div className={styles.chips} role="radiogroup" aria-label={DRAWER.pickLayout(info.label)}>
            {info.layouts.map((l) => (
              <button key={l.key} type="button" role="radio" aria-checked={layout === l.key} className={styles.chip} onClick={() => setLayout(l.key)}>
                {l.label}
              </button>
            ))}
          </div>
        ) : (
          <p className={styles.hint}>{kind === "todo" ? DRAWER.todoLayout : DRAWER.noLayout}</p>
        )}
        <div className={styles.newRow}>
          <Button tone="solid" onClick={() => void d.create(kind, layout)}>
            {DRAWER.newBtn}
          </Button>
          <span className={styles.hint}>{DRAWER.newHint}</span>
        </div>
      </div>
    </>
  );
}

/* ── 모바일 홈 ───────────────────────────────────────── */

export function MobileTab() {
  const d = useDrawer();
  const outs = d.widgets.filter((w) => w.out).sort((a, b) => a.mobile_ord - b.mobile_ord || a.id.localeCompare(b.id));
  const shown = outs.filter((w) => w.on_mobile && !KINDS[w.kind].mobileNever);
  return (
    <>
      <p className={styles.hint}>{DRAWER.mobileHint}</p>
      <div className={styles.mobWrap}>
        <ul className={styles.mobList} aria-label={DRAWER.tabs.mobile}>
          {outs.map((w, i) => {
            const never = KINDS[w.kind].mobileNever;
            const on = w.on_mobile && !never;
            return (
              <li key={w.id} className={styles.mrow} data-off={on ? undefined : "1"}>
                <span className={styles.mn}>{w.name}</span>
                {never ? (
                  <span className={styles.hint}>{DRAWER.mobileNever}</span>
                ) : (
                  <Button className={styles.ab} aria-pressed={on} aria-label={`${w.name} ${DRAWER.mobile} · ${on ? DRAWER.mobileOn : DRAWER.mobileOff}`} onClick={() => d.setMobile(w.id, !on)}>
                    {on ? DRAWER.mobileOn : DRAWER.mobileOff}
                  </Button>
                )}
                <Button className={styles.ab} aria-label={`${w.name} ${DRAWER.up}`} aria-disabled={i === 0 || undefined} onClick={() => i > 0 && d.moveMobile(w.id, -1)}>
                  <Icon name="arrowUp" size={14} />
                </Button>
                <Button className={styles.ab} aria-label={`${w.name} ${DRAWER.down}`} aria-disabled={i === outs.length - 1 || undefined} onClick={() => i < outs.length - 1 && d.moveMobile(w.id, 1)}>
                  <Icon name="arrowDown" size={14} />
                </Button>
              </li>
            );
          })}
        </ul>
        <div className={styles.phone} aria-label={DRAWER.phone} role="img">
          {shown.map((w) => (
            <i key={w.id} data-half={KINDS[w.kind].mobileHalf ? "1" : undefined}>
              {w.name}
            </i>
          ))}
        </div>
      </div>
    </>
  );
}
