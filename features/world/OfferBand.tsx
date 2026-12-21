"use client";
/** 나에게 온 "GM을 맡아 줘요" 요청 띠(11-1 GM 넘기기의 받는 쪽) — 받으면 바로 GM이 바뀌어요 */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { w_gm_answer } from "@/lib/world/data";
import { WT } from "@/lib/world/text";
import type { GmOffer } from "@/lib/world/types";
import { useAct } from "./useAct";
import styles from "./world.module.css";

export function OfferBand({ offer: o }: { offer: GmOffer }) {
  const act = useAct();
  const [busy, setBusy] = useState(false);
  const go = async (yes: boolean) => {
    if (busy) return;
    setBusy(true);
    await act(() => w_gm_answer(o.world_id, yes), yes ? WT.offerDone(o.name) : WT.offerRefused, WT.offerGone);
    setBusy(false);
  };
  return (
    <div className={styles.offer} role="status" data-testid="gm-offer">
      <p>{WT.offer(o.gm, o.name)}</p>
      <div className={styles.btns}>
        <Button onClick={() => go(false)} disabled={busy}>
          {WT.offerNo}
        </Button>
        <Button tone="solid" onClick={() => go(true)} disabled={busy}>
          {WT.offerYes}
        </Button>
      </div>
    </div>
  );
}
