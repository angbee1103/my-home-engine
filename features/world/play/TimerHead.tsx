"use client";
/**
 * 방의 제한시간(W4-③ · 시안 World-Play 머리줄 칩 "제한시간 01:42" · 대화창 맨 위 막대 · D11-W4-3 4장 · 6장 5 · 6번).
 * - 도는 제한시간은 그 방의 "제한시간 시작" 카드(가장 뒤의 것 · 도는 중)에서 읽어요 — 그 방을 읽는 사람 모두에게 같은 겉이고, 따로 서버를 안 불러요.
 * - 남은 시간은 화면이 끝나는 때로 셈 · 0이 되면 [시간 끝]을 한 번(볼 때 계산 — 서버가 "끝나면" 갈래를 돌려요).
 * - "2분 전(초 단위면 10초 전)" 줄은 저장하지 않고 이 화면에만 그려요(그 순간 그 방을 보는 사람).
 * - GM 쪽에게만 [제한시간 멈추기](결과 없이 · 방에 한 줄).
 */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { useToast } from "@/components/common/toast/ToastProvider";
import { Icon } from "@/components/icons/Icon";
import { w_timer_stop } from "@/lib/world/data";
import type { TimerCard } from "@/lib/world/flowCards";
import { WT, whyText } from "@/lib/world/text";
import { FT, clock } from "@/lib/world/textFlow";
import { RT } from "@/lib/world/textRun";
import type { MsgLine, PlayRoom } from "@/lib/world/types";
import { useLeftMs } from "./playClock";
import lines from "./lines.module.css";
import styles from "./play.module.css";

/** 그 방에서 지금 도는 제한시간 — 가장 뒤의 "제한시간 시작" 카드가 도는 중일 때만 */
export function runningTimer(list: readonly MsgLine[]): TimerCard | null {
  for (let i = list.length - 1; i >= 0; i--) {
    const f = list[i]!.flow;
    if (list[i]!.kind === "timer" && f?.t === "timer") return f.st === "run" ? f : null;
  }
  return null;
}

type Props = { room: PlayRoom; lines: readonly MsgLine[]; gm: boolean; onTick: () => void; onDone: () => void; /** 멈추기를 서버 대신(시험 플레이만 — W9-⑤-나) */ stopBy?: () => void };
export function TimerHead({ room, lines: list, gm, onTick, onDone, stopBy }: Props) {
  const t = runningTimer(list);
  if (!t || room.done_at) return null;
  return <Running key={t.ends} t={t} gm={gm} room={room.id} onTick={onTick} onDone={onDone} stopBy={stopBy} />;
}

function Running({ t, gm, room, onTick, onDone, stopBy }: { t: TimerCard; gm: boolean; room: string } & Pick<Props, "onTick" | "onDone" | "stopBy">) {
  const T = FT.timer;
  const left = useLeftMs(t.ends, onTick) ?? 0;
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const stop = async () => {
    if (stopBy) return setAsk(false), stopBy();
    setBusy(true);
    const r = await w_timer_stop(room).catch(() => null);
    setBusy(false);
    setAsk(false);
    toast.show(r?.ok ? T.gmStopDone : whyText(r && !r.ok ? r.reason : undefined, RT.fail));
    onDone();
  };
  const warn = left > 0 && left <= t.warn * 1000;
  return (
    <div className={`${styles.fr} ${lines.thead}`} data-k="fr" data-testid="timer-head">
      <div className={lines.trow}>
        <span className={lines.tchip} data-warn={warn ? "1" : undefined} role="timer" aria-live="off" data-testid="timer-chip">
          <Icon name="clock" size={14} /> {T.chip(clock(left))}
        </span>
        <small className={lines.tlab}>{t.label}</small>
        {gm ? (
          <Button data-k="btn" disabled={busy} onClick={() => setAsk(true)} data-testid="timer-stop">
            {T.gmStop}
          </Button>
        ) : null}
      </div>
      {t.show ? (
        <div className={lines.tbar} aria-hidden="true">
          <i style={{ width: `${Math.min(100, Math.round((left / Math.max(1, t.secs * 1000)) * 100))}%` }} />
        </div>
      ) : null}
      {warn ? (
        <p className={lines.rmu} aria-live="polite" data-testid="timer-warn">
          {T.warn(T.secs(t.warn))}
        </p>
      ) : null}
      <Dialog open={ask} onClose={() => setAsk(false)} title={T.gmStopAsk}>
        <p>{T.gmStopBody}</p>
        <div className={lines.racts}>
          <Button tone="danger" data-k="btn" disabled={busy} onClick={() => void stop()} data-testid="timer-stop-yes">
            {T.gmStop}
          </Button>
          <Button data-k="btn" onClick={() => setAsk(false)}>
            {WT.cancel}
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
