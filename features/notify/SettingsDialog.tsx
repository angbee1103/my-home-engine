"use client";

/**
 * 알림 설정(F22 · 시안 없음 — 10-5 "내 정보 · 알림 설정" 창의 모양 · D4 9장 · D8 4-4).
 *
 * 탭 셋(홈 V1): 알림 종류 · 받는 방법 · 방해 금지. (10-5의 "대화방 음소거" · 세계 고르기 · "불렸을 때만"은 V2 · "내 정보" 탭은
 * 홈에서는 내 정보 화면 그 자체라 빼요. 방해 금지의 "전투 알림"은 그리지 않아요 — 23 문서 2장 10번. 받는 방법의 디스코드는
 * 뺐어요 — 실험 24에서 기기 알림이 제때 와서 · 확정 2026-12-13 · D10-B13 211.)
 * - 알림 종류: 나에게 오는 종류만 [켬][끔](누르면 바로 저장 — 10-5와 같이) · 늘 오는 것은 글로 · 백업할 때는 백업 탭의 스위치.
 * - 받는 방법: 사이트 안 [켬][끔] · 기기 알림 [켬][끔](이 기기에서만 — 못 켤 때는 보이되 막힘 + 까닭) · 다 끄면 빨간 글.
 * - 방해 금지: [켬][끔] · 켜면 시작 · 끝 시각.
 * 누가: 본인만(notify.own).
 */

import { useRouter } from "next/navigation";
import { useId, useState, type ReactNode } from "react";
import { Dialog } from "@/components/common/Dialog";
import { useToast } from "@/components/common/toast/ToastProvider";
import { notify_prefs_get, notify_prefs_set } from "@/lib/data";
import type { NotifyPrefsView } from "@/lib/data/types";
import { useDoor, useRefreshDoors } from "@/lib/data/useDoor";
import { deviceEndpoint } from "@/lib/notify/device";
import { ROUTES } from "@/lib/routes";
import { SET } from "@/lib/text/notify";
import { reasonText } from "@/lib/text/reasons";
import { closeNotify, openNotifySettings, type SetTab } from "./notifyUi";
import { usePush, usePushOn } from "./usePush";
import styles from "./notify.module.css";

const TABS: SetTab[] = ["kind", "how", "dnd"];

export function SettingsDialog({ tab }: { tab: SetTab | null }) {
  const open = tab !== null;
  const endpoint = typeof window === "undefined" ? null : deviceEndpoint();
  const q = useDoor<NotifyPrefsView>("notify_prefs_get", [endpoint], () => notify_prefs_get(endpoint), open);
  const p = q.data?.ok ? q.data.data : null;
  const refresh = useRefreshDoors();
  const toast = useToast();

  const save = async (patch: Record<string, unknown>) => {
    const r = await notify_prefs_set({ ...patch, endpoint }).catch(() => null);
    if (!r || !r.ok) {
      toast.show(SET.saveFailed);
      return;
    }
    await refresh();
  };

  return (
    <Dialog open={open} onClose={closeNotify} title={SET.title} testId="notify-settings">
      <div className={styles.tabs} role="group" aria-label={SET.title}>
        {TABS.map((t) => (
          <button key={t} type="button" className={styles.tab} aria-pressed={tab === t} onClick={() => openNotifySettings(t)} data-testid={`notify-tab-${t}`}>
            {SET.tabs[t]}
          </button>
        ))}
      </div>
      {p && tab === "kind" ? <KindTab p={p} save={save} /> : null}
      {p && tab === "how" ? <HowTab p={p} save={save} /> : null}
      {p && tab === "dnd" ? <DndTab p={p} save={save} /> : null}
    </Dialog>
  );
}

type TabProps = { p: NotifyPrefsView; save: (patch: Record<string, unknown>) => Promise<void> };

/** 한 줄: 이름 · 아랫글 · [켬][끔] (10-5 .wpr .seg2) */
function OnOff({ label, sub, on, onPick, testId, extra }: { label: string; sub?: ReactNode; on: boolean; onPick: (v: boolean) => void; testId?: string; extra?: ReactNode }) {
  return (
    <div className={styles.row} data-testid={testId}>
      <div className={styles.rowText}>
        <b>{label}</b>
        {sub ? <small>{sub}</small> : null}
        {extra}
      </div>
      <div className={styles.seg2} role="group" aria-label={label}>
        <button type="button" aria-pressed={on} onClick={() => onPick(true)}>
          {SET.on}
        </button>
        <button type="button" aria-pressed={!on} onClick={() => onPick(false)}>
          {SET.off}
        </button>
      </div>
    </div>
  );
}

function KindTab({ p, save }: TabProps) {
  const router = useRouter();
  return (
    <div data-testid="notify-kinds">
      <p className={styles.cl}>{SET.mine}</p>
      {p.kinds.map((k) => (
        <OnOff key={k.key} label={SET.kinds[k.key][0]} sub={SET.kinds[k.key][1]} on={k.on} onPick={(v) => void save({ kinds: { [k.key]: v } })} testId={`notify-kind-${k.key}`} />
      ))}
      {p.backup_due ? (
        <div className={styles.row} data-testid="notify-kind-backup_due">
          <div className={styles.rowText}>
            <b>{SET.backupDue}</b>
            <small>{SET.backupDueSub(p.backup_due.on)}</small>
          </div>
          <button
            type="button"
            className={styles.linkBtn}
            onClick={() => {
              closeNotify();
              router.push(`${ROUTES.admin("trash")}?tab=backup`);
            }}
          >
            {SET.backupDueGo}
          </button>
        </div>
      ) : null}
      {p.always.length ? (
        <div className={styles.always} data-testid="notify-always">
          <p className={styles.alwaysHead}>{SET.alwaysHead}</p>
          <ul>
            {p.always.map((k) => (
              <li key={k}>{SET.always[k]}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

function HowTab({ p, save }: TabProps) {
  const push = usePush();
  const toast = useToast();
  const on = usePushOn(p, push.support); // 서버의 줄 + 브라우저의 알림 허용까지 맞을 때만 [켬]
  const blocked = !on && push.reason !== null;
  const off = !p.site && !on;
  return (
    <div data-testid="notify-how">
      <OnOff label={SET.site[0]} sub={SET.site[1]} on={p.site} onPick={(v) => void save({ site: v })} testId="notify-how-site" />
      <div className={styles.row} data-testid="notify-how-push" data-blocked={blocked ? push.reason! : undefined}>
        <div className={styles.rowText}>
          <b>{SET.push[0]}</b>
          <small>{SET.push[1]}</small>
          {blocked ? <small className={styles.reason}>{reasonText(push.reason!)}</small> : null}
          {blocked && push.reason === "push_ios_home" ? (
            <ol className={styles.steps}>
              {SET.iosSteps.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ol>
          ) : null}
          {p.push_devices > 0 ? <small>{SET.pushDevices(p.push_devices)}</small> : null}
          <small>{p.push_key ? SET.pushLate : SET.pushLater}</small>
        </div>
        <div className={styles.seg2} role="group" aria-label={SET.push[0]}>
          <button
            type="button"
            aria-pressed={on}
            aria-disabled={blocked ? true : undefined}
            aria-busy={push.busy ? true : undefined}
            onClick={() => {
              if (on) return;
              if (blocked) {
                toast.show(reasonText(push.reason!));
                return;
              }
              void push.enable();
            }}
            data-testid="notify-push-on"
          >
            {SET.on}
          </button>
          <button
            type="button"
            aria-pressed={!on}
            onClick={() => {
              if (p.push_here) void push.disable();
            }}
            data-testid="notify-push-off"
          >
            {SET.off}
          </button>
        </div>
      </div>
      {off ? (
        <p className={styles.err} role="status">
          {SET.howOff} {SET.howOffSub}
        </p>
      ) : null}
      <p className={styles.cl}>{SET.howMany}</p>
    </div>
  );
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

function DndTab({ p, save }: TabProps) {
  const [from, setFrom] = useState(p.dnd.from);
  const [to, setTo] = useState(p.dnd.to);
  const fromId = useId();
  const toId = useId();
  const keep = (k: "from" | "to", v: string) => {
    if (TIME.test(v) && v !== p.dnd[k]) void save({ dnd: { [k]: v } });
  };
  return (
    <div data-testid="notify-dnd">
      <OnOff label={SET.dnd[0]} sub={SET.dnd[1]} on={p.dnd.on} onPick={(v) => void save({ dnd: { on: v } })} testId="notify-dnd-switch" />
      {p.dnd.on ? (
        <div className={styles.times}>
          <label htmlFor={fromId}>
            {SET.from}
            <input id={fromId} className={styles.time} type="time" value={from} aria-label={SET.fromAria} onChange={(e) => {
                setFrom(e.target.value);
                keep("from", e.target.value);
              }} data-testid="notify-dnd-from" />
          </label>
          <label htmlFor={toId}>
            {SET.to}
            <input id={toId} className={styles.time} type="time" value={to} aria-label={SET.toAria} onChange={(e) => {
                setTo(e.target.value);
                keep("to", e.target.value);
              }} data-testid="notify-dnd-to" />
          </label>
        </div>
      ) : null}
    </div>
  );
}
