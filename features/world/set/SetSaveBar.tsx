"use client";
/** 세계 설정의 저장 줄(11-1) — "바뀐 것 N개"를 누르면 줄마다 [되돌리기] · 고칠 것이 있으면 저장을 막고 그 칸으로 보내요 */
import { useEffect, useState } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { WT } from "@/lib/world/text";
import type { WorldFieldKey } from "@/lib/world/types";
import { LT } from "@/lib/world/textList";
import gm from "../gm/gm.module.css";
import styles from "../world.module.css";
import { say } from "./fields";
import set from "./set.module.css";
import type { WorldDraft } from "./useWorldDraft";

const S = WT.set;

export function SetSaveBar({ dr, live, onGo }: { dr: WorldDraft; /** 진행 중인 세계(저장하면 바로 걸려요) */ live: boolean; onGo: (k: WorldFieldKey) => void }) {
  const [open, setOpen] = useState(false);
  const bad = (Object.keys(dr.errors) as WorldFieldKey[])[0];
  // 떠 있는 동안 알림이 이 줄 위로(공용 저장 줄과 같은 자리 셈)
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.selectBar = "1";
    return () => {
      delete root.dataset.selectBar;
    };
  }, []);
  return (
    <div className={gm.foot} role="region" aria-label={S.save} data-testid="world-savebar">
      {bad ? (
        <Button tone="danger" data-bad="1" onClick={() => onGo(bad)}>
          {S.fix(S.field[bad])}
        </Button>
      ) : (
        <small>{live ? LT.live : LT.prep}</small>
      )}
      <span className={styles.space} />
      <Button disabled={!dr.changed.length} onClick={() => setOpen(true)} aria-live="polite" data-testid="world-changes">
        {S.count(dr.changed.length)}
      </Button>
      <Button tone="solid" disabled={!dr.changed.length || !!bad || dr.busy} onClick={dr.save} data-testid="world-save">
        {S.save}
      </Button>
      <Dialog
        open={open && dr.changed.length > 0}
        onClose={() => setOpen(false)}
        title={S.changesTitle}
        testId="world-changes-dialog"
        footer={
          <>
            <Button onClick={() => (dr.undo(), setOpen(false))}>{S.revertAll}</Button>
            <Button tone="solid" onClick={() => setOpen(false)}>
              {WT.close}
            </Button>
          </>
        }
      >
        <ul className={set.rows}>
          {dr.changed.map((k) => (
            <li key={k}>
              <span>
                <b>{S.field[k]}</b>
                <small>
                  {say(k, dr.edits[k]!.from)} {S.to} {say(k, dr.edits[k]!.to)}
                </small>
              </span>
              <Button onClick={() => dr.undo(k)} aria-label={`${S.field[k]} ${S.revert}`}>
                {S.revert}
              </Button>
            </li>
          ))}
        </ul>
      </Dialog>
    </div>
  );
}
