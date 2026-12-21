"use client";
/** 소개 칸의 내 캐릭터 탭(시안 10-5 tMe) — 내 캐릭터(모든 신청 상태) · 만들던 것 · 더 만들기 · 세계에서 나가기 */
import { useState } from "react";
import { Button, ButtonLink } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { ROUTES } from "@/lib/routes";
import { CHAR_LIMITS } from "@/lib/world/limits";
import { w_leave } from "@/lib/world/data";
import { WT, whyText } from "@/lib/world/text";
import { CHAR_STATE_NAME, CT } from "@/lib/world/textChar";
import type { WorldDetail } from "@/lib/world/types";
import type { JoinActs } from "@/lib/world/view";
import { Face } from "./char/parts";
import char from "./char/char.module.css";
import { useAct } from "./useAct";
import styles from "./world.module.css";

export function MineTab({ d, acts, boardId, worldOnly, onLeft }: { d: WorldDetail; acts: JoinActs; boardId: string; worldOnly: boolean; onLeft: () => void }) {
  const [leaving, setLeaving] = useState(false);
  const cap = d.per_char || 0;
  const full = acts.make.result === "blocked" ? (acts.make.reason === "char_full" ? CT.perFull(cap || CHAR_LIMITS.safe) : whyText(acts.make.reason, WT.failed)) : null;
  return (
    <div className={styles.sec}>
      {d.mine.length ? <p className={styles.small}>{CT.perLine(d.mine.length, cap)}</p> : <p className={styles.small}>{CT.mineNone}</p>}
      <ul className={char.list}>
        {d.mine.map((c) => (
          <li key={c.id} data-testid="my-char">
            <Face name={c.name} pic={c.pic} small />
            <span>
              <b>{c.name}</b>
              <small>
                {c.state === "ok" ? CHAR_STATE_NAME.ok : CT.apply[c.state]}
                {c.why ? ` · ${CT.whyShort(c.why)}` : ""}
              </small>
            </span>
            <div className={styles.btns}>
              <ButtonLink href={ROUTES.worldChar(boardId, d.id, { char: c.id })}>{CT.see}</ButtonLink>
              {c.state === "rejected" && d.status !== "done" ? (
                <ButtonLink href={ROUTES.worldChar(boardId, d.id, { redo: c.id })} tone="solid">
                  {CT.redo}
                </ButtonLink>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
      {d.draft && acts.make.result === "ok" ? <p className={styles.small}>{CT.draftLine(d.draft.name)}</p> : null}
      {acts.make.result === "ok" ? <ButtonLink href={ROUTES.worldChar(boardId, d.id)}>{acts.label}</ButtonLink> : full ? <p className={styles.small}>{full}</p> : null}
      {acts.leave ? (
        <Button onClick={() => setLeaving(true)} data-testid="world-leave">
          {CT.leave}
        </Button>
      ) : null}
      {leaving ? <LeaveDialog d={d} worldOnly={worldOnly} onClose={() => setLeaving(false)} onLeft={onLeft} /> : null}
    </div>
  );
}

/** 나가기 확인(시안 10-5 leave) — 사라지는 것을 줄마다 알리고, 표시를 해야 [나가기]가 눌려요 */
function LeaveDialog({ d, worldOnly, onClose, onLeft }: { d: WorldDetail; worldOnly: boolean; onClose: () => void; onLeft: () => void }) {
  const act = useAct();
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const go = async () => {
    if (!sure || busy) return;
    setBusy(true);
    if (await act(() => w_leave(d.id), CT.left(d.name))) onLeft();
    else onClose();
  };
  return (
    <Dialog
      open
      alert
      onClose={onClose}
      title={CT.leaveTitle(d.name)}
      testId="world-leave-ask"
      footer={
        <>
          <Button onClick={onClose}>{WT.stop}</Button>
          <Button tone="dangerSolid" disabled={!sure || busy} onClick={() => void go()} data-testid="world-leave-go">
            {CT.leaveGo}
          </Button>
        </>
      }
    >
      <ul className={char.lines}>
        {CT.leaveLines(CT.names(d.mine.map((c) => c.name)), d.join === "invite" || worldOnly).map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>
      <label className={char.tick}>
        <input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} />
        {CT.leaveTick}
      </label>
    </Dialog>
  );
}
