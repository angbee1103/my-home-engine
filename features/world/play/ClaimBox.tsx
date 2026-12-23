"use client";
/**
 * 〈받을 것〉 목록(D6b 18장 ③ · W3-②) — 시안에 없는 조각이라 가방 칸과 같은 모양으로 만들었어요.
 * [받기] = 다 들어가야 받아요(자리가 모자라면 보이되 막힘 + 까닭) · [버리기] = 묻고 지워요. GM 쪽은 보기만 해요.
 */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { w_claim_drop, w_claim_take } from "@/lib/world/data";
import { BT } from "@/lib/world/textBag";
import { LV } from "@/lib/world/textPet";
import { TT } from "@/lib/world/textTrade";
import type { CharBag, ClaimItem } from "@/lib/world/types";
import world from "../world.module.css";
import bagCss from "./bag.module.css";
import type { useBag } from "./useBag";

type Api = ReturnType<typeof useBag>;
/** 가방에 빈칸이 있나 — 없으면 안내만 해요(같은 물건이 덜 찬 칸에는 겹쳐 들어갈 수 있어서 버튼은 그대로 두고, 마지막 답은 서버가) */
const roomy = (b: CharBag) => b.max === 0 || b.used < b.max;

export function ClaimBox({ name, bag, api, can, onClose }: { name: string; bag: CharBag; api: Api; can: boolean; onClose: () => void }) {
  const [ask, setAsk] = useState<ClaimItem | null>(null);
  const free = roomy(bag);
  return (
    <Dialog open onClose={onClose} title={TT.claimTitle(name)} testId="claims">
      <p className={world.small}>{TT.claimNote}</p>
      {!bag.claims.length ? <p className={world.small}>{TT.claimEmpty}</p> : null}
      <ul className={bagCss.gl} data-k="gl" data-testid="claim-list">
        {bag.claims.map((c) => (
          <li key={c.id}>
            <span>
              <b>{c.n}</b>
              <small>
                {(c.pet ? [LV.claim, c.pet.free ? "" : LV.claimWait] : [c.cat, c.rar.n, BT.count(c.c)]).filter(Boolean).join(" · ")}
              </small>
            </span>
            {can ? (
              <>
                <Button data-k="btn pri" disabled={api.busy || c.pet?.free === false} aria-label={TT.claimTakeOf(c.n)} onClick={() => void api.run(() => w_claim_take(bag.char, c.id), TT.claimTaken(c.n, c.c))} data-testid="claim-take">
                  {TT.claimTake}
                </Button>
                <Button data-k="btn" disabled={api.busy} aria-label={TT.claimDropOf(c.n)} onClick={() => setAsk(c)}>
                  {TT.claimDrop}
                </Button>
              </>
            ) : null}
          </li>
        ))}
      </ul>
      {can && !free && bag.claims.length ? <p className={bagCss.hint}>{TT.claimNoRoom}</p> : null}
      {ask ? (
        <div className={bagCss.cask} role="alert">
          <p>{TT.claimDropAsk(ask.n, ask.c)}</p>
          <div className={bagCss.acts}>
            <Button
              data-k="btn"
              tone="danger"
              disabled={api.busy}
              onClick={() => {
                const c = ask;
                setAsk(null);
                void api.run(() => w_claim_drop(bag.char, c.id), TT.claimDropped);
              }}
              data-testid="claim-drop-go"
            >
              {TT.claimDrop}
            </Button>
            <Button data-k="btn" onClick={() => setAsk(null)}>
              {TT.cancel}
            </Button>
          </div>
        </div>
      ) : null}
    </Dialog>
  );
}
