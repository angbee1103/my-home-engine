"use client";
/**
 * 목록 관리 › 핸드아웃 › [캐릭터에게 주기](W10-①-가 · 확정 2027-01-02 · D11-W10-1 1장 ③) — 블록 없이 바로. 여러 명을 골라 한 번 더 누르면 가요(확인 한 번).
 * 저장된 내용으로 가니까, 고치는 중이면 먼저 저장해야 눌려요. 이미 받은 캐릭터는 못 골라요.
 */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { useToast } from "@/components/common/toast/ToastProvider";
import { useDoor } from "@/lib/data/useDoor";
import { w_hand_give, w_hand_who } from "@/lib/world/data";
import { whyText } from "@/lib/world/text";
import { KT } from "@/lib/world/textCraft";
import { DT } from "@/lib/world/textDex";
import world from "../world.module.css";
import styles from "./lists.module.css";

const T = DT.give;
export function HandGive({ worldId, hand, onClose }: { worldId: string; hand: string; onClose: () => void }) {
  const q = useDoor("w_hand_who", [worldId, hand], () => w_hand_who(worldId, hand), true, true);
  const got = q.data?.ok ? q.data.data : null;
  const [on, setOn] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const picks = (got?.chars ?? []).filter((c) => !c.had && on.includes(c.id)).map((c) => c.id);
  const go = async () => {
    if (!picks.length || busy) return;
    setBusy(true);
    const r = await w_hand_give(worldId, hand, picks).catch(() => null);
    setBusy(false);
    toast.show(r?.ok ? T.done(r.data.n) : whyText(r && !r.ok ? r.reason : undefined, T.fail));
    if (r?.ok) return onClose();
    setOn([]);
    void q.refetch();
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={got ? T.title(got.n) : T.btn}
      testId="hand-give"
      footer={
        <>
          <Button onClick={onClose}>{T.close}</Button>
          <Button tone="solid" disabled={!picks.length || busy} onClick={() => void go()} data-testid="hand-give-go">
            {T.go(picks.length)}
          </Button>
        </>
      }
    >
      {!got ? (
        <p className={world.small}>{q.isPending ? KT.loading : whyText(q.data && !q.data.ok ? q.data.reason : undefined, T.fail)}</p>
      ) : (
        <>
          <p className={world.small}>{got.open === "all" ? T.subAll : T.sub}</p>
          {got.chars.length ? (
            <ul className={styles.giveList} aria-label={T.pick} data-testid="hand-give-list">
              {got.chars.map((c) => (
                <li key={c.id}>
                  <label data-off={c.had ? "1" : undefined}>
                    <input type="checkbox" checked={c.had || on.includes(c.id)} disabled={c.had || busy} onChange={(e) => setOn(e.target.checked ? [...on, c.id] : on.filter((x) => x !== c.id))} />
                    <span>{c.n}</span>
                    {c.had ? <small>{T.had}</small> : null}
                  </label>
                </li>
              ))}
            </ul>
          ) : (
            <p className={world.small}>{T.none}</p>
          )}
        </>
      )}
    </Dialog>
  );
}
