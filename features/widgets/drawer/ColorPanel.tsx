"use client";

/**
 * 위젯 색(시안 7-3 · 7-4 색 패널 · 8-27 (나) 색 탭 · D4 5-4 · R8 색 줄 표).
 *
 * - [홈 테마 색 따라가기] / [이 위젯만 따로 정하기]
 * - 색 다섯 줄(선 · 그림자 / 윗부분 / 배경 / 글자 / 포인트): 동그라미(색 고르기) + 색 코드.
 *   이 모양에서 안 쓰는 줄은 흐리게 + "이 모양에는 이 색을 쓰는 곳이 없어요"(23 문서 8장 F16).
 * - 컬러 세트: 누르면 고른 위젯에 적용 · × 지우기(알림이 사라질 때 진짜로 지움 — D4 3-1 나) · [지금 색 저장] · [모든 위젯을 이 색으로].
 *
 * 색은 바꾸는 때 바로 저장해요(고르는 동안은 잠깐 기다렸다가 한 번 — 문을 덜 부르려고).
 * 컬러 세트는 홈 전체가 같이 써요(테마마다가 아니라).
 */

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons/Icon";
import { Button } from "@/components/common/Button";
import { useDelete } from "@/components/common/delete/DeleteProvider";
import { useToast } from "@/components/common/toast/ToastProvider";
import { useTheme } from "@/components/shell/ThemeProvider";
import { color_set_delete, color_set_save, color_sets_list, widget_colors_all, widget_update } from "@/lib/data";
import type { ColorSetItem, WidgetItem } from "@/lib/data/types";
import { useDoor, useRefreshDoors } from "@/lib/data/useDoor";
import { WIDGET_COLOR_LINES } from "@/lib/config/keys";
import { FALLBACK_COLORS } from "@/lib/shell/theme";
import { COLOR, DRAWER } from "@/lib/text/widgets";
import { COLOR_LINE_LABEL, colorsOf, isHex, offLines, type ColorLine, type WidgetColors } from "@/lib/widgets/colors";
import { isFrameless } from "@/lib/widgets/kinds";
import { lookOf } from "../frame/WidgetWindow";
import { useDrawer } from "./DrawerProvider";
import styles from "./drawer.module.css";
import { SAVE_WAIT } from "@/lib/config/limits";

/** 색을 고르는 동안 기다리는 시간(ms) — 화면 반응용이라 limits.ts가 아니라 여기 */
const COLOR_SAVE_WAIT = SAVE_WAIT.colorMs;

export function ColorPanel({ id }: { id: string }) {
  const d = useDrawer();
  const w = d.widgets.find((x) => x.id === id);
  if (!w) return null;
  if (isFrameless(w.kind, w.layout)) return <p className={styles.hint}>{w.kind === "notice" ? COLOR.framelessNotice : COLOR.frameless}</p>;
  return <Panel key={w.id} w={w} />;
}

function Panel({ w }: { w: WidgetItem }) {
  const d = useDrawer();
  const t = useTheme();
  const toast = useToast();
  const refresh = useRefreshDoors();
  const theme = t.current?.colors ?? FALLBACK_COLORS;
  const look = lookOf(w);
  const shown = colorsOf(w.kind, look, w.color_mode, w.colors, theme);
  const off = offLines(w.kind, look);
  const [local, setLocal] = useState<WidgetColors>(shown);
  const [drafts, setDrafts] = useState<Partial<Record<ColorLine, string>>>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<WidgetColors | null>(null);

  // 서버 값이 바뀌면(세트 적용 · 따라가기) 맞춰요 — 고르는 중이면 그대로
  const key = WIDGET_COLOR_LINES.map((l) => shown[l]).join();
  useEffect(() => {
    if (pending.current) return;
    setLocal(shown);
    setDrafts({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const flush = async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const c = pending.current;
    pending.current = null;
    if (!c) return;
    const r = await widget_update(w.id, { color_mode: "custom", colors: c });
    if (!r.ok) toast.show(DRAWER.saveFailed);
    await refresh();
  };
  // 화면을 떠날 때 남은 것을 저장
  useEffect(
    () => () => {
      if (pending.current) void flush();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const setLine = (line: ColorLine, v: string) => {
    const next = { ...local, [line]: v.toLowerCase() };
    setLocal(next);
    pending.current = next;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), COLOR_SAVE_WAIT);
  };

  const follow = async () => {
    if (w.color_mode === "follow") return;
    pending.current = null;
    const r = await widget_update(w.id, { color_mode: "follow" });
    if (!r.ok) toast.show(DRAWER.saveFailed);
    await refresh();
  };
  const custom = async () => {
    if (w.color_mode === "custom") return;
    const r = await widget_update(w.id, { color_mode: "custom", colors: local });
    if (!r.ok) toast.show(DRAWER.saveFailed);
    await refresh();
  };

  return (
    <>
      <p className={styles.hint}>{COLOR.picked(w.name)}</p>
      <div className={styles.seg} role="radiogroup" aria-label={COLOR.title}>
        <button type="button" role="radio" aria-checked={w.color_mode === "follow"} onClick={() => void follow()}>
          {COLOR.follow}
        </button>
        <button type="button" role="radio" aria-checked={w.color_mode === "custom"} onClick={() => void custom()}>
          {COLOR.custom}
        </button>
      </div>
      {w.color_mode === "follow" && <p className={styles.hint}>{COLOR.note}</p>}
      <ul className={styles.lines} aria-label={COLOR.title}>
        {WIDGET_COLOR_LINES.map((line) => {
          const isOff = off.includes(line);
          const draft = drafts[line];
          const text = draft ?? local[line];
          const bad = draft !== undefined && !isHex(draft);
          const label = COLOR_LINE_LABEL[line];
          return (
            <li key={line} className={styles.cline} data-off={isOff ? "1" : undefined}>
              <input type="color" className={styles.sw} value={local[line]} aria-label={label} onChange={(e) => setLine(line, e.target.value)} />
              <span className={styles.clabel}>
                {label}
                {isOff && <small>{COLOR.off}</small>}
              </span>
              <input
                className={styles.hex}
                value={text}
                aria-label={COLOR.hex(label)}
                aria-invalid={bad || undefined}
                title={bad ? COLOR.hexBad : undefined}
                spellCheck={false}
                maxLength={7}
                onChange={(e) => {
                  const v = e.target.value.trim();
                  setDrafts((p) => ({ ...p, [line]: v }));
                  if (isHex(v)) setLine(line, v);
                }}
                onBlur={() => setDrafts((p) => ({ ...p, [line]: undefined }))}
              />
            </li>
          );
        })}
      </ul>
      {Object.values(drafts).some((v) => v !== undefined && !isHex(v)) && (
        <p className={styles.err} role="alert">
          {COLOR.hexBad}
        </p>
      )}
      <Sets w={w} colors={local} />
      {d.themeId && <AllButton themeId={d.themeId} colors={local} />}
    </>
  );
}

function Sets({ w, colors }: { w: WidgetItem; colors: WidgetColors }) {
  const toast = useToast();
  const del = useDelete();
  const refresh = useRefreshDoors();
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const q = useDoor<ColorSetItem[]>("color_sets_list", [], () => color_sets_list());
  const sets = (q.data?.ok ? q.data.data : []).filter((s) => !hidden.has(s.id));

  const apply = async (s: ColorSetItem) => {
    const r = await widget_update(w.id, { color_mode: "custom", colors: s.colors });
    if (!r.ok) toast.show(DRAWER.saveFailed);
    else toast.show(COLOR.setApplied(s.name));
    await refresh();
  };
  const save = async () => {
    const r = await color_set_save({ colors });
    if (!r.ok) {
      toast.show(r.error === "blocked" && r.reason === "colorset_full" ? COLOR.setFull : DRAWER.saveFailed);
      return;
    }
    toast.show(COLOR.setSaved(r.data.name));
    await refresh();
  };
  const remove = (s: ColorSetItem, anchor: HTMLElement) =>
    del.ask({
      kind: "soft",
      verb: "지우기",
      anchor,
      question: COLOR.delSetQ(s.name),
      doneText: COLOR.delSetDone(s.name),
      hide: () => setHidden((p) => new Set(p).add(s.id)),
      unhide: () =>
        setHidden((p) => {
          const n = new Set(p);
          n.delete(s.id);
          return n;
        }),
      commit: () => color_set_delete(s.id),
      after: () => void refresh(),
    });

  return (
    <section className={styles.sets} aria-labelledby="color-sets">
      <h3 id="color-sets" className={styles.sec}>
        {COLOR.setsTitle}
      </h3>
      {sets.length === 0 && q.data && <p className={styles.hint}>{COLOR.empty}</p>}
      <ul className={styles.setList}>
        {sets.map((s) => (
          <li key={s.id} className={styles.set}>
            <button type="button" className={styles.setBtn} aria-label={COLOR.applySet(s.name)} onClick={() => void apply(s)}>
              <span className={styles.dots} aria-hidden="true">
                {WIDGET_COLOR_LINES.map((l) => (
                  <i key={l} style={{ background: s.colors[l] }} />
                ))}
              </span>
              {s.name}
            </button>
            <button type="button" className={styles.ib} aria-label={COLOR.delSet(s.name)} onClick={(e) => remove(s, e.currentTarget)}>
              <Icon name="close" size={12} />
            </button>
          </li>
        ))}
      </ul>
      <Button onClick={() => void save()}>
        <Icon name="plus" size={14} />
        {COLOR.saveSet}
      </Button>
    </section>
  );
}

function AllButton({ themeId, colors }: { themeId: string; colors: WidgetColors }) {
  const toast = useToast();
  const refresh = useRefreshDoors();
  const run = async () => {
    const r = await widget_colors_all(themeId, colors);
    if (!r.ok) {
      toast.show(DRAWER.saveFailed);
      return;
    }
    toast.show(COLOR.appliedAll(r.data.count));
    await refresh();
  };
  return (
    <div className={styles.newRow}>
      <Button onClick={() => void run()}>{COLOR.applyAll}</Button>
    </div>
  );
}
