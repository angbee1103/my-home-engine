"use client";
/**
 * 교환 수락 창(시안 10-9 "줄 물건 고르기" · W3-②) — 받는 캐릭터의 가방에서 줄 것 하나와 개수, 또는 아무것도 안 주기.
 * 고른 물건은 수락하는 순간 서버가 한 번에 바꿔요(양쪽 가방에 다 들어가야 돼요 — 아니면 아무것도 안 바뀌고 까닭).
 */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { w_trade_answer } from "@/lib/world/data";
import { TT } from "@/lib/world/textTrade";
import { BT } from "@/lib/world/textBag";
import type { TradeCard } from "@/lib/world/trade";
import type { FaceNews, MsgLine } from "@/lib/world/types";
import world from "../world.module.css";
import bagCss from "./bag.module.css";
import styles from "./play.module.css";
import { freeCount } from "./GiveBox";
import { useBag } from "./useBag";

const PAGE = 8;
type Props = { l: MsgLine; t: TradeCard; onClose: () => void; onNews: (n: FaceNews[]) => void; onDone: (got: TradeCard["got"]) => void };

export function TradePick({ l, t, onClose, onNews, onDone }: Props) {
  const api = useBag(t.to.id, true, 0, onNews);
  const [sel, setSel] = useState("");
  const [n, setN] = useState(1);
  const [page, setPage] = useState(1);
  const list = (api.bag?.bag ?? []).filter((i) => i.give && freeCount(i) > 0);
  const pages = Math.max(1, Math.ceil(list.length / PAGE));
  const at = Math.min(page, pages);
  const item = list.find((i) => i.id === sel);
  const cnt = item ? Math.max(1, Math.min(n, freeCount(item))) : 0;
  const go = async () => {
    const ok = await api.run(() => w_trade_answer(l.id, "ok", item ? { row: item.id, n: cnt } : null), TT.accepted);
    if (ok) onDone(item ? { item: item.n, n: cnt } : null);
  };
  return (
    <Dialog open onClose={onClose} title={TT.pickTitle} keepOnOutside testId="trade-pick">
      <p>{TT.pickHead(t.from.n, t.item, t.n, t.want)}</p>
      <h3 className={styles.sub}>{TT.pickWho(t.to.n)}</h3>
      {!api.bag ? (
        <p className={world.small}>{api.failed ? BT.loadFail : "…"}</p>
      ) : (
        <ul className={bagCss.gl} data-k="gl" role="radiogroup" aria-label={TT.pickWho(t.to.n)} data-testid="trade-pick-list">
          <li>
            <button type="button" role="radio" aria-checked={!item} className={bagCss.gp} onClick={() => setSel("")} data-testid="trade-pick-none">
              <b>{TT.pickNone}</b>
            </button>
          </li>
          {list.slice((at - 1) * PAGE, at * PAGE).map((i) => (
            <li key={i.id}>
              <button type="button" role="radio" aria-checked={i.id === sel} className={bagCss.gp} onClick={() => (setSel(i.id), setN(1))}>
                <b>{i.n}</b>
                <small>{BT.count(freeCount(i))}</small>
              </button>
            </li>
          ))}
        </ul>
      )}
      {pages > 1 ? (
        <div className={bagCss.pgr}>
          <Button data-k="btn" aria-label={BT.prev} disabled={at <= 1} onClick={() => setPage(at - 1)}>
            ‹
          </Button>
          <span>{BT.page(at, pages)}</span>
          <Button data-k="btn" aria-label={BT.next} disabled={at >= pages} onClick={() => setPage(at + 1)}>
            ›
          </Button>
        </div>
      ) : null}
      {item && freeCount(item) > 1 ? (
        <div className={bagCss.step}>
          <Button data-k="btn" aria-label={BT.less} disabled={cnt <= 1} onClick={() => setN(cnt - 1)}>
            −
          </Button>
          <b>{BT.count(cnt)}</b>
          <Button data-k="btn" aria-label={BT.more} disabled={cnt >= freeCount(item)} onClick={() => setN(cnt + 1)}>
            +
          </Button>
        </div>
      ) : null}
      <p className={world.small}>{TT.pickNote}</p>
      <div className={bagCss.acts}>
        <Button data-k="btn pri" tone="solid" disabled={api.busy || !api.bag} onClick={() => void go()} data-testid="trade-pick-go">
          {TT.pickGo(item?.n ?? null, cnt)}
        </Button>
        <Button data-k="btn" onClick={onClose}>
          {TT.cancel}
        </Button>
      </div>
    </Dialog>
  );
}
