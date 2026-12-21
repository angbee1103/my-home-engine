"use client";

/**
 * D-day · 설정 › 디데이 탭 · 글자 탭(F17 · 시안 8-5 오른쪽 "디데이" · "글자" 탭).
 *
 * - 디데이(이름 · 시작한 날 · 한 줄 글)는 **모든 테마 · 모든 D-day 위젯이 같이 쓰는 기록**이에요(D3 6장) — 여기서 고치면 다른 위젯에도 바로.
 * - 이 위젯에 무엇을 어떤 차례로 보일지 · 디데이마다의 사진 · 한 장씩의 아래 선은 **이 위젯의 설정**(cfg.show · cfg.photo).
 * - 세는 법 · 숫자 모양 · 다음 기념일 · 글자 세 곳도 이 위젯의 설정.
 * - "한 장씩" 모양이면 저절로 넘기기(끔 · 3 ~ 20초 · 2026-12-16)도 이 위젯의 설정.
 * - 맨 아래 "손님에게 디데이 보이기"(D4 5-5 — 홈 전체 스위치 하나 · 모든 테마의 D-day 위젯에 같이).
 */

import { useState } from "react";
import { useDelete } from "@/components/common/delete/DeleteProvider";
import { useToast } from "@/components/common/toast/ToastProvider";
import { useTheme } from "@/components/shell/ThemeProvider";
import { dday_create, dday_delete, dday_list, dday_update, guest_show_set } from "@/lib/data";
import type { DdayResult, DdayRow } from "@/lib/data/types";
import { useDoor } from "@/lib/data/useDoor";
import { DECO_RANGE, WIDGET_CFG_LIMITS } from "@/lib/config/limits";
import { BANNER, DDAY, W_COMMON } from "@/lib/text/widgetContent";
import { DDAY_AUTO, DDAY_PHOTO_0, DDAY_TX_0, readDday, type DdayCfg, type DdayPhoto, type DdayTxKey, type Fit } from "@/lib/widgets/content";
import type { WidgetBodyProps } from "../registry";
import { useDrawer } from "../drawer/DrawerProvider";
import { useCfg, type CfgApi } from "../content/useCfg";
import { Hint, moved, PickButton, Range, RowTools, Sec, Seg, Switch } from "../content/Fields";
import { WidgetPic } from "../content/WidgetPic";
import styles from "../content/content.module.css";

const Z = DECO_RANGE.dday.zoomPct;

export function DdayContent({ widget: w }: WidgetBodyProps) {
  const c = useCfg<DdayCfg>(w, readDday);
  const q = useDoor<DdayResult>("dday_list", [], dday_list);
  const all = q.data?.ok ? q.data.data.ddays : [];
  const cfg = c.cfg;
  const shownIds = cfg.show ?? all.map((d) => d.id);
  const shown = shownIds.map((id) => all.find((d) => d.id === id)).filter((d): d is DdayRow => !!d);
  const hidden = all.filter((d) => !shownIds.includes(d.id));
  const [open, setOpen] = useState<string | null>(null);
  const del = useDelete();
  const drawer = useDrawer();
  const toast = useToast();
  const setShow = (ids: string[]) => c.set((x) => ({ ...x, show: ids }), true);

  const add = async () => {
    const r = await dday_create(undefined, w.id).catch(() => null);
    if (!r || !r.ok) {
      toast.show(r && !r.ok && r.error === "blocked" ? DDAY.full(WIDGET_CFG_LIMITS.ddays) : W_COMMON.saveFailed);
      return;
    }
    await drawer.refresh();
    setOpen(r.data.id);
    toast.show(DDAY.added);
  };

  return (
    <div data-testid="dday-content">
      <Sec>{DDAY.listTitle}</Sec>
      {shown.length === 0 ? (
        <Hint>{DDAY.empty}</Hint>
      ) : (
        <ol className={styles.list}>
          {shown.map((d, i) => (
            <li key={d.id} className={styles.item} data-on={open === d.id ? "1" : undefined}>
              <div className={styles.itemHead}>
                <button type="button" className={styles.more} aria-expanded={open === d.id} onClick={() => setOpen(open === d.id ? null : d.id)} style={{ flex: 1, textAlign: "left" }}>
                  {d.name}
                </button>
                <RowTools
                  upLabel={W_COMMON.up}
                  downLabel={W_COMMON.down}
                  removeLabel={W_COMMON.remove}
                  onUp={i > 0 ? () => setShow(moved(shownIds.filter((id) => all.some((x) => x.id === id)), i, -1)) : undefined}
                  onDown={i < shown.length - 1 ? () => setShow(moved(shownIds.filter((id) => all.some((x) => x.id === id)), i, 1)) : undefined}
                  onRemove={(el) => {
                    const after: DdayCfg = { ...c.cfg, show: shown.map((x) => x.id).filter((id) => id !== d.id) };
                    del.ask({
                      kind: "soft",
                      verb: "빼기",
                      anchor: el,
                      question: DDAY.hideQ,
                      doneText: DDAY.hidden,
                      hide: () => c.preview(after),
                      unhide: () => c.preview(null),
                      commit: async () => ((await c.commit(after)) ? { ok: true, data: null } : { ok: false, error: "invalid" }),
                    });
                  }}
                />
              </div>
              {open === d.id && <DdayDetail key={d.id + d.since + d.name + d.line} d={d} c={c} />}
            </li>
          ))}
        </ol>
      )}
      <div className={styles.btns}>
        <button type="button" className={styles.more} onClick={() => void add()} data-testid="dday-add-panel">
          + {DDAY_TX_0.add}
        </button>
      </div>
      {hidden.length > 0 && (
        <>
          <Sec>{DDAY.hiddenTitle}</Sec>
          <ul className={styles.list}>
            {hidden.map((d) => (
              <li key={d.id} className={styles.item}>
                <div className={styles.itemHead}>
                  <span style={{ flex: 1, minWidth: 0, fontSize: 13 }}>{d.name}</span>
                  <button type="button" className={styles.more} onClick={() => setShow([...shown.map((x) => x.id), d.id])}>
                    {DDAY.show}
                  </button>
                  <button
                    type="button"
                    className={styles.more}
                    onClick={(e) => {
                      const el = e.currentTarget;
                      del.ask({
                        kind: "soft",
                        verb: "지우기",
                        anchor: el,
                        question: DDAY.deleteQ(d.name),
                        doneText: DDAY.deleted,
                        hide: () => undefined,
                        unhide: () => undefined,
                        commit: async () => {
                          const r = await dday_delete(d.id);
                          await drawer.refresh();
                          return r;
                        },
                      });
                    }}
                  >
                    {DDAY.delete}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      <Seg label={DDAY.count1} value={cfg.from1} options={[[true, DDAY.from1], [false, DDAY.from0]] as const} onPick={(v) => c.set((x) => ({ ...x, from1: v }), true)} />
      <Seg label={DDAY.fmt} value={cfg.fmt} options={[["dplus", DDAY.fmtD], ["nth", DDAY.fmtN]] as const} onPick={(v) => c.set((x) => ({ ...x, fmt: v }), true)} />
      <Seg label={DDAY.ann} value={cfg.ann} options={[["both", DDAY.anns.both], ["hund", DDAY.anns.hund], ["year", DDAY.anns.year]] as const} onPick={(v) => c.set((x) => ({ ...x, ann: v }), true)} />
      {w.layout === "poster" && (
        <div data-testid="dday-auto">
          <Seg label={DDAY.auto} value={cfg.auto} options={DDAY_AUTO.map((n) => [n, n ? BANNER.autoSec(n) : BANNER.autoOff] as const)} onPick={(v) => c.set((x) => ({ ...x, auto: v }), true)} />
          <Hint>{DDAY.autoHint}</Hint>
        </div>
      )}
      <GuestSwitch />
    </div>
  );
}

/** 디데이 하나 펼침 — 이름 · 시작한 날 · 한 줄 글(같이 쓰는 기록) + 이 위젯의 사진 · 아래 선 */
function DdayDetail({ d, c }: { d: DdayRow; c: CfgApi<DdayCfg> }) {
  const drawer = useDrawer();
  const toast = useToast();
  const [name, setName] = useState(d.name);
  const [since, setSince] = useState(d.since);
  const [line, setLine] = useState(d.line);
  const ph: DdayPhoto = c.cfg.photo[d.id] ?? DDAY_PHOTO_0;
  const setPh = (p: Partial<DdayPhoto>, now = false) => c.set((x) => ({ ...x, photo: { ...x.photo, [d.id]: { ...(x.photo[d.id] ?? DDAY_PHOTO_0), ...p } } }), now);

  const save = async (patch: { name?: string; since?: string; line?: string }) => {
    const r = await dday_update(d.id, patch).catch(() => null);
    if (!r || !r.ok) {
      const f = r && !r.ok ? r.fields ?? [] : [];
      toast.show(f.includes("name") ? DDAY.nameBad : f.includes("since") ? DDAY.sinceBad : W_COMMON.saveFailed);
      setName(d.name);
      setSince(d.since);
      setLine(d.line);
      return;
    }
    void drawer.refresh();
  };

  return (
    <div className={styles.detail}>
      <label className={styles.label}>
        <span>{DDAY.name}</span>
        <input className={styles.text} value={name} maxLength={WIDGET_CFG_LIMITS.ddayName} onChange={(e) => setName(e.target.value)} onBlur={() => name.trim() !== d.name && void save({ name: name.trim() })} />
      </label>
      <label className={styles.label}>
        <span>{DDAY.since}</span>
        <input className={styles.text} type="date" value={since} onChange={(e) => setSince(e.target.value)} onBlur={() => since !== d.since && void save({ since })} />
      </label>
      <label className={styles.label}>
        <span>{DDAY.line}</span>
        <input className={styles.text} value={line} maxLength={WIDGET_CFG_LIMITS.ddayLine} onChange={(e) => setLine(e.target.value)} onBlur={() => line !== d.line && void save({ line })} />
      </label>
      <Seg label={DDAY.photoTitle} value={ph.on} options={[[true, DDAY.photoOn], [false, DDAY.photoOff]] as const} onPick={(v) => setPh({ on: v }, true)} />
      {ph.on && (
        <>
          <div className={styles.itemHead} style={{ padding: 0 }}>
            <span className={styles.thumb} aria-hidden="true">
              <WidgetPic img={ph.img} fit={ph.fit} zoom={ph.zoom} x={ph.x} y={ph.y} />
            </span>
            <PickButton label={W_COMMON.addPhoto} title={DDAY.pickTitle} onPick={(img) => setPh({ img }, true)} />
          </div>
          <Seg<Fit> label={DDAY.fitTitle} value={ph.fit} options={[["contain", DDAY.fitContain], ["cover", DDAY.fitCover]]} onPick={(v) => setPh({ fit: v }, true)} />
          <Range label={W_COMMON.zoom} value={ph.zoom} min={Z.min} max={Z.max} onChange={(v) => setPh({ zoom: v })} />
          <Range label={W_COMMON.x} value={ph.x} min={0} max={100} onChange={(v) => setPh({ x: v })} />
          <Range label={W_COMMON.y} value={ph.y} min={0} max={100} onChange={(v) => setPh({ y: v })} />
        </>
      )}
      <Seg label={DDAY.rule} value={ph.rule} options={[[true, DDAY.ruleOn], [false, DDAY.ruleOff]] as const} onPick={(v) => setPh({ rule: v }, true)} />
    </div>
  );
}

/** 손님에게 디데이 보이기(D4 5-5) — 홈 전체 스위치 하나 */
function GuestSwitch() {
  const t = useTheme();
  const toast = useToast();
  const drawer = useDrawer();
  const on = t.home?.guest_dday === true;
  const [busy, setBusy] = useState(false);
  return (
    <Switch
      label={DDAY.guestLabel}
      hint={DDAY.guestHint}
      on={on}
      testId="guest-dday"
      onChange={async (v) => {
        if (busy) return;
        setBusy(true);
        const r = await guest_show_set({ dday: v }).catch(() => null);
        setBusy(false);
        if (!r || !r.ok) {
          toast.show(W_COMMON.saveFailed);
          return;
        }
        await drawer.refresh();
        toast.show(v ? DDAY.guestOn : DDAY.guestOff);
      }}
    />
  );
}

/** 글자 탭 — 숫자 앞 글 · 추가 버튼 글 · (한 장씩) 날짜 앞 글 */
export function DdayText({ widget: w }: WidgetBodyProps) {
  const c = useCfg<DdayCfg>(w, readDday);
  const keys: DdayTxKey[] = w.layout === "poster" ? ["pre", "add", "since"] : ["pre", "add"];
  return (
    <div data-testid="dday-text">
      <Hint>{DDAY.txHint}</Hint>
      {keys.map((k) => (
        <label key={k} className={styles.label}>
          <span>{DDAY.txLabel[k]}</span>
          <input className={styles.text} value={c.cfg.tx[k] ?? ""} placeholder={DDAY_TX_0[k]} maxLength={WIDGET_CFG_LIMITS.tx} onChange={(e) => c.set((x) => ({ ...x, tx: { ...x.tx, [k]: e.target.value } }))} />
        </label>
      ))}
    </div>
  );
}
