"use client";
/** 다른 창에서 바뀌었어요(D6b 13장 · R7) — 겹친 칸마다 그 값 · 내 값을 보고 〈덮기 · 버리기〉를 골라요. 고르기 전에는 아무것도 저장되지 않아요 */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { WT } from "@/lib/world/text";
import type { WorldFieldKey } from "@/lib/world/types";
import styles from "../world.module.css";
import { say } from "./fields";
import set from "./set.module.css";
import type { WorldDraft } from "./useWorldDraft";

const S = WT.set;

export function ClashDialog({ dr }: { dr: WorldDraft }) {
  const [keep, setKeep] = useState<Partial<Record<WorldFieldKey, boolean>>>({});
  const list = dr.clash ?? [];
  const ready = list.every((c) => keep[c.key] !== undefined);
  const shut = () => (setKeep({}), dr.closeClash());
  return (
    <Dialog
      open={list.length > 0}
      onClose={shut}
      alert
      title={S.clashTitle}
      keepOnOutside
      testId="world-clash"
      footer={
        <>
          <Button onClick={shut}>{S.stay}</Button>
          <Button tone="solid" disabled={!ready || dr.busy} onClick={async () => (await dr.settle(keep), setKeep({}))} data-testid="clash-go">
            {S.clashGo}
          </Button>
        </>
      }
    >
      <p className={styles.small}>{S.clashBody}</p>
      {list.map((c) => (
        <div key={c.key} className={set.clash}>
          <b>{S.field[c.key]}</b>
          <dl>
            <dt>{S.clashNow}</dt>
            <dd>{say(c.key, c.now)}</dd>
            <dt>{S.clashMine}</dt>
            <dd>{say(c.key, c.mine)}</dd>
          </dl>
          <div className={styles.segs} role="group" aria-label={S.field[c.key]}>
            <button type="button" aria-pressed={keep[c.key] === true} onClick={() => setKeep({ ...keep, [c.key]: true })}>
              {S.clashKeep}
            </button>
            <button type="button" aria-pressed={keep[c.key] === false} onClick={() => setKeep({ ...keep, [c.key]: false })}>
              {S.clashDrop}
            </button>
          </div>
        </div>
      ))}
    </Dialog>
  );
}
