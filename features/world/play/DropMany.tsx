"use client";
/**
 * 여러 개 골라 한 번에 버리기(W9-②-다 · D11-W9-2 3-5 5번) — 가방의 칸 · 〈받을 것〉의 줄이 같이 써요.
 * 버린 것은 되돌릴 수 없어서 고른 것의 이름을 다 보여 주고 한 번만 더 물어요. 못 고르는 것은 칸에 까닭이 적혀요.
 */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { BT } from "@/lib/world/textBag";
import type { BagItem, StoreFace } from "@/lib/world/types";
import bagCss from "./bag.module.css";

const T = BT.many;
/** 버리려고 고를 수 없는 까닭(없으면 빈 글) — 개수의 일부만 잠긴 칸도 여기서는 못 골라요(하나씩 버리기로) */
export const dropWhy = (i: Pick<BagItem, "m" | "held" | "quest">): string => (i.m === "key" ? T.why.key : i.held > 0 ? T.why.held : i.quest > 0 ? T.why.quest : "");

/** 공동 창고창의 칸 — 서버가 까닭의 갈래만 줘요 */
export const lockWhy = (x: Pick<StoreFace, "lock">): string => (x.lock ? T.why[x.lock] : "");

export function DropManyBar({ list, busy, onGo, onClose, hint = T.whyNote }: { /** 못 고르는 것의 안내(〈받을 것〉은 없음) */ hint?: string; list: readonly { id: string; n: string; c: number }[]; busy: boolean; onGo: () => void; onClose: () => void }) {
  const [ask, setAsk] = useState(false);
  const on = ask && list.length > 0;
  return (
    <section className={bagCss.pick} data-k="pick" data-testid="drop-many">
      <p role={on ? "alert" : undefined}>{on ? T.ask(list) : T.note}</p>
      {on || !hint ? null : <p className={bagCss.hint}>{hint}</p>}
      <div className={bagCss.acts}>
        <Button data-k="btn" tone={on ? "danger" : undefined} disabled={busy || !list.length} onClick={() => (on ? (setAsk(false), onGo()) : setAsk(true))} data-testid={on ? "drop-many-go" : "drop-many-ask"}>
          {T.go(list.length)}
        </Button>
        <Button data-k="btn" onClick={() => (on ? setAsk(false) : onClose())} data-testid="drop-many-close">
          {on ? BT.cancel : T.close}
        </Button>
      </div>
    </section>
  );
}
