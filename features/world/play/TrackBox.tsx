"use client";
/**
 * GM의 〈추적자〉 창(W8-②-가 · D11 10장 · D11-W8-2) — GM 모드(말하는 이 = 시스템)의 대화창 + 메뉴에서 열어요.
 * 스위치 하나(이 세계의 추적자 잠깐 멈추기)와, 이 방에서 나타날 수 있는 추적자 · 따라붙은 추적자. 모두 GM 쪽에게만 내려오는 값이에요(Y13).
 */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { useToast } from "@/components/common/toast/ToastProvider";
import { useDoor } from "@/lib/data/useDoor";
import { w_track, w_track_stop } from "@/lib/world/data";
import { WT, whyText } from "@/lib/world/text";
import { HT } from "@/lib/world/textHunt";
import { PT } from "@/lib/world/textPlay";
import world from "../world.module.css";
import styles from "./play.module.css";

const T = HT.stop;

export function TrackBox({ worldId, room, onClose }: { worldId: string; room: string; onClose: () => void }) {
  const toast = useToast();
  const q = useDoor("w_track", [room], () => w_track(room), true, true);
  const [busy, setBusy] = useState(false);
  const v = q.data?.ok ? q.data.data : null;
  const set = async (off: boolean) => {
    if (busy || !v || v.off === off) return;
    setBusy(true);
    const r = await w_track_stop(worldId, off).catch(() => null);
    await q.refetch();
    setBusy(false);
    toast.show(r?.ok ? T.done[off ? "on" : "off"] : whyText(r?.reason, WT.failed));
  };
  return (
    <Dialog open onClose={onClose} title={T.title} testId="track-box" footer={<Button onClick={onClose}>{WT.close}</Button>}>
      {!v ? (
        <p className={world.small}>{q.data && !q.data.ok ? whyText(q.data.reason, WT.failed) : "…"}</p>
      ) : (
        <>
          {!v.on ? <p className={world.small}>{T.off}</p> : null}
          <h3 className={styles.sub}>{T.on[0]}</h3>
          <p className={world.small}>{T.on[1]}</p>
          <div className={styles.seg} data-k="seg" role="group" aria-label={T.on[0]} data-testid="track-off">
            <button type="button" aria-pressed={v.off} disabled={busy} onClick={() => void set(true)}>
              {PT.on}
            </button>
            <button type="button" aria-pressed={!v.off} disabled={busy} onClick={() => void set(false)}>
              {PT.off}
            </button>
          </div>
          <h3 className={styles.sub}>{T.here}</h3>
          {v.here.length ? (
            <ul className={world.picks} data-testid="track-here">
              {v.here.map((t) => (
                <li key={t.id}>
                  {T.row(t.n, t.pct)} · {T.when[t.when]}
                </li>
              ))}
            </ul>
          ) : (
            <p className={world.small}>{T.none}</p>
          )}
          {v.chase ? (
            <p className={world.small} data-testid="track-chase">
              {T.chase(v.chase.n, v.chase.left, v.chase.unit)}
            </p>
          ) : null}
          {v.rest ? <p className={world.small}>{T.rest}</p> : null}
        </>
      )}
    </Dialog>
  );
}
