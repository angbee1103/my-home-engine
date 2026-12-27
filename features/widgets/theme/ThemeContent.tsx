"use client";

/**
 * 테마 위젯 › 설정 탭 둘(F18 ① · 시안 8-21 오른쪽 패널 · R4-54 ① "둘 다 두고 말 · 규칙만 맞춤" — 제어판 12-1(F20)도 같은 문).
 *
 * - [테마] 저장한 테마: 이름 고치기(칸에서 나가거나 Enter) · [대표로] · [보기](내 화면에서만 — 구경) ·
 *   [이 테마 지우기](대표 테마는 흐리고 눌러도 알림만 · 하나 남으면 알림만 · 그 밖은 묻기 → 숨김 → 알림 + [되돌리기] — R4-02 · D4 3-1 나 갈래) ·
 *   [+ 지금 홈을 새 테마로](지금 보고 있는 테마를 그대로 복사 → 새 테마를 내 화면에서 열어 고쳐요) · 저장되는 것 / 같이 쓰는 것 안내.
 * - [위젯 모양] 테마마다 사진(미리보기 카드 · 동그라미 안 — 넣기 · 바꾸기 · 빼기(묻기 → 알림 + 되돌리기) · 보이는 부분 맞추기 —
 *   F18 ① 확인 6장) · 이 위젯의 글자 세 곳(대표 · 지금 · 같이 씀 — D5 15장 D theme `{ tx }`). 레이아웃은 [레이아웃·크기] 탭.
 * 테마를 고치는 문은 주인 · "테마 · 꾸미기"를 맡은 공동 작성자만 받아요(theme.manage — 서랍을 열 수 있는 사람과 같아요).
 */

import { useState } from "react";
import { Button } from "@/components/common/Button";
import { useDelete } from "@/components/common/delete/DeleteProvider";
import { useToast } from "@/components/common/toast/ToastProvider";
import { useSaveGuard } from "@/components/common/toast/useSaveGuard";
import { useTheme } from "@/components/shell/ThemeProvider";
import { DECO_RANGE, THEME_NAME_MAX, THEMES_MAX, WIDGET_CFG_LIMITS } from "@/lib/config/limits";
import { theme_copy, theme_delete, theme_update } from "@/lib/data";
import type { ThemeRow } from "@/lib/data/types";
import { useRefreshDoors } from "@/lib/data/useDoor";
import { setThemeView } from "@/lib/shell/themeView";
import { THEME_W } from "@/lib/text/widgetF18";
import { W_COMMON } from "@/lib/text/widgetContent";
import type { Fit } from "@/lib/widgets/cfgParts";
import { LOOK_0, readThemeW, THEME_TX_0, type PicCfg, type ThemeTxKey, type ThemeWCfg } from "@/lib/widgets/f18Cfg";
import type { WidgetBodyProps } from "../registry";
import { useCfg } from "../content/useCfg";
import { Hint, PickButton, PickThumb, Range, Sec, Seg } from "../content/Fields";
import { WidgetPic } from "../content/WidgetPic";
import styles from "./themePanel.module.css";

export function ThemeManage() {
  const th = useTheme();
  const toast = useToast();
  const del = useDelete();
  const guard = useSaveGuard();
  const refresh = useRefreshDoors();
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const list = th.themes.filter((t) => !hidden.has(t.id));

  const rename = async (t: ThemeRow, raw: string) => {
    const name = raw.trim();
    if (name === t.name) return;
    if (!name || [...name].length > THEME_NAME_MAX) return toast.show(THEME_W.nameBad);
    const r = await guard(() => theme_update(t.id, { name }));
    if (!r) return;
    if (!r.ok) return toast.show(THEME_W.nameBad);
    toast.show(THEME_W.renamed);
    await refresh();
  };

  const remove = (t: ThemeRow, anchor: HTMLElement) => {
    if (t.id === th.mainId) return toast.show(THEME_W.delMain);
    if (list.length <= 1) return toast.show(THEME_W.delLast);
    del.ask({
      kind: "soft",
      verb: "지우기",
      anchor,
      question: THEME_W.delQ(t.name),
      doneText: THEME_W.delDone(t.name),
      hide: () => {
        if (th.current?.id === t.id) setThemeView(null);
        setHidden((p) => new Set(p).add(t.id));
      },
      unhide: () =>
        setHidden((p) => {
          const n = new Set(p);
          n.delete(t.id);
          return n;
        }),
      commit: () => theme_delete(t.id),
      after: () => void refresh(),
    });
  };

  const copy = async () => {
    const from = th.current;
    if (!from) return;
    const r = await guard(() => theme_copy(from.id));
    if (!r) return;
    if (!r.ok) return toast.show(r.error === "blocked" ? THEME_W.full(THEMES_MAX) : THEME_W.failed);
    await refresh();
    setThemeView(r.data.id);
    toast.show(THEME_W.copied);
  };

  return (
    <div data-testid="theme-manage">
      <Hint>{THEME_W.intro}</Hint>
      <Sec>{THEME_W.savedHead(list.length)}</Sec>
      <ul className={styles.list}>
        {list.map((t) => {
          const main = t.id === th.mainId;
          return (
            <li key={t.id} className={styles.row} data-cur={t.id === th.current?.id ? "1" : undefined}>
              <span className={styles.sw} aria-hidden="true">
                {[t.colors.bg, t.colors.sf, t.colors.tx, t.colors.ac].map((c, i) => (
                  <i key={i} style={{ background: c }} />
                ))}
              </span>
              <input
                key={t.name}
                className={styles.name}
                defaultValue={t.name}
                maxLength={THEME_NAME_MAX}
                aria-label={`${THEME_W.nameAria} · ${t.name}`}
                onBlur={(e) => void rename(t, e.currentTarget.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.nativeEvent.isComposing) e.currentTarget.blur();
                }}
              />
              {main ? (
                <span className={styles.badge}>{THEME_W.mainBadge}</span>
              ) : (
                <button type="button" className={styles.sm} onClick={() => void th.choose(t.id, true)}>
                  {THEME_W.makeMain}
                </button>
              )}
              <button type="button" className={styles.sm} aria-pressed={t.id === th.current?.id} onClick={() => setThemeView(main ? null : t.id)}>
                {THEME_W.view}
              </button>
              <button
                type="button"
                className={styles.x}
                aria-label={`${THEME_W.del} · ${t.name}`}
                aria-disabled={main || list.length <= 1 ? true : undefined}
                onClick={(e) => remove(t, e.currentTarget)}
              >
                <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
                  <path d="M1 1l8 8M9 1L1 9" stroke="currentColor" strokeWidth="1.5" />
                </svg>
              </button>
            </li>
          );
        })}
      </ul>
      <div className={styles.copy}>
        <Button onClick={() => void copy()}>{THEME_W.copy}</Button>
      </div>
      <Sec>{THEME_W.keepHead}</Sec>
      <ul className={styles.info}>
        {THEME_W.keep.map((x) => (
          <li key={x}>{x}</li>
        ))}
      </ul>
      <Sec>{THEME_W.sharedHead}</Sec>
      <ul className={styles.info}>
        {THEME_W.shared.map((x) => (
          <li key={x}>{x}</li>
        ))}
      </ul>
    </div>
  );
}

const TX_LABEL: Record<ThemeTxKey, [string, string]> = {
  main: [THEME_W.txMain, THEME_W.txMainAria],
  now: [THEME_W.txNow, THEME_W.txNowAria],
  shared: [THEME_W.txShared, THEME_W.txSharedAria],
};
/** 위젯에 보이는 글자만(같이 씀 줄은 위젯에서 뺐어요 — 확인 7장) */
const TX_SHOWN: ThemeTxKey[] = ["main", "now"];

const TZ = DECO_RANGE.theme.zoomPct;

export function ThemeLook({ widget: w }: WidgetBodyProps) {
  const th = useTheme();
  const del = useDelete();
  const c = useCfg(w, readThemeW);
  const [open, setOpen] = useState<string | null>(null);
  const layout = w.layout === "card" || w.layout === "dots" ? w.layout : "list";
  const put = (id: string, patch: Partial<PicCfg>, now = false) =>
    c.set((x) => {
      const cur = x.pics[id];
      if (!cur && !patch.img) return x;
      return {
        ...x,
        pics: { ...x.pics, [id]: { ...LOOK_0, ...cur, ...patch } as PicCfg },
      };
    }, now);
  const remove = (id: string, anchor: HTMLElement) => {
    const pics = { ...c.cfg.pics };
    delete pics[id];
    const after: ThemeWCfg = { ...c.cfg, pics };
    del.ask({
      kind: "soft",
      verb: "빼기",
      anchor,
      question: W_COMMON.photoRemoveQ,
      doneText: W_COMMON.photoRemoved,
      hide: () => c.preview(after),
      unhide: () => c.preview(null),
      commit: async () => ((await c.commit(after)) ? { ok: true, data: null } : { ok: false, error: "invalid" }),
    });
    if (open === id) setOpen(null);
  };

  return (
    <div data-testid="theme-look">
      <Sec>{THEME_W.picHead}</Sec>
      <Hint>{layout === "list" ? THEME_W.picListNote : THEME_W.picIntro}</Hint>
      <ul className={styles.pics}>
        {th.themes.map((t) => {
          const p = c.cfg.pics[t.id];
          return (
            <li key={t.id} className={styles.pic} data-testid="theme-pic-row">
              <div className={styles.picHead}>
                {p ? (
                  <PickThumb
                    className={`${styles.thumb} ${layout === "dots" ? styles.round : ""}`}
                    label={THEME_W.picThumbAria(t.name)}
                    title={THEME_W.picPickTitle(t.name)}
                    onPick={(img) => put(t.id, { img, zoom: LOOK_0.zoom, x: LOOK_0.x, y: LOOK_0.y }, true)}
                  >
                    <WidgetPic img={p.img} fit={p.fit} zoom={p.zoom} x={p.x} y={p.y} />
                  </PickThumb>
                ) : (
                  <span
                    className={`${styles.thumb} ${layout === "dots" ? styles.round : ""}`}
                    style={{
                      background: t.colors.bg,
                      borderColor: t.colors.tx,
                    }}
                    aria-hidden="true"
                  >
                    <i style={{ background: t.colors.ac }} />
                  </span>
                )}
                <span className={styles.picName}>{t.name}</span>
                <span className={styles.picBtns}>
                  <PickButton
                    label={p ? THEME_W.picSwap : THEME_W.picAdd}
                    title={THEME_W.picPickTitle(t.name)}
                    onPick={(img) => put(t.id, p ? { img, zoom: LOOK_0.zoom, x: LOOK_0.x, y: LOOK_0.y } : { ...LOOK_0, img }, true)}
                  />
                  {p && (
                    <Button aria-label={THEME_W.picRemoveAria(t.name)} onClick={(e) => remove(t.id, e.currentTarget)}>
                      {W_COMMON.remove}
                    </Button>
                  )}
                </span>
              </div>
              {p && (
                <button type="button" className={styles.more} aria-expanded={open === t.id} aria-label={THEME_W.picFitAria(t.name)} onClick={() => setOpen(open === t.id ? null : t.id)}>
                  {open === t.id ? W_COMMON.fitClose : W_COMMON.fitOpen}
                </button>
              )}
              {p && open === t.id && (
                <div className={styles.detail} data-testid="theme-pic-fit">
                  <Seg<Fit>
                    label={W_COMMON.fitCover + " / " + W_COMMON.fitContain}
                    value={p.fit}
                    options={[
                      ["cover", W_COMMON.fitCover],
                      ["contain", W_COMMON.fitContain],
                    ]}
                    onPick={(v) => put(t.id, { fit: v }, true)}
                  />
                  <Range label={W_COMMON.zoom} value={p.zoom} min={TZ.min} max={TZ.max} onChange={(v) => put(t.id, { zoom: v })} />
                  <Range label={W_COMMON.x} value={p.x} min={0} max={100} onChange={(v) => put(t.id, { x: v })} />
                  <Range label={W_COMMON.y} value={p.y} min={0} max={100} onChange={(v) => put(t.id, { y: v })} />
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <Sec>{THEME_W.lookHead(th.current?.name ?? "")}</Sec>
      {TX_SHOWN.map((k) => (
        <label key={k} className={styles.tx}>
          <span>{TX_LABEL[k][0]}</span>
          <input
            value={c.cfg.tx[k] ?? ""}
            placeholder={THEME_TX_0[k]}
            aria-label={TX_LABEL[k][1]}
            maxLength={WIDGET_CFG_LIMITS.tx}
            onChange={(e) => c.set((x) => ({ ...x, tx: { ...x.tx, [k]: e.target.value } }))}
          />
        </label>
      ))}
    </div>
  );
}
