"use client";
/**
 * 교환 카드(시안 10-9의 교환 카드 · 10-11 카드 모음 7번 · W3-②) — 누가 누구에게 무엇을 · 받고 싶은 것 · 상태 · 두 사람에게만 보이는 카드라는 표시.
 * 받는 쪽 주인에게 [수락] [거절], 보낸 쪽 주인에게 [교환 신청 취소]. GM 쪽은 보기만 해요(버튼을 그리지 않아요 · 서버도 거절).
 */
import { Button } from "@/components/common/Button";
import { Icon } from "@/components/icons/Icon";
import { TT } from "@/lib/world/textTrade";
import type { TradeCard } from "@/lib/world/trade";
import styles from "./lines.module.css";

export type TradeSide = "to" | "from" | null;
export function TradeCardView({ t, side, can, busy, onAnswer }: { t: TradeCard; side: TradeSide; can: boolean; busy: boolean; onAnswer: (act: "ok" | "no" | "cancel") => void }) {
  const wait = t.st === "wait";
  return (
    <div className={styles.trade} data-k="trade" data-st={t.st} data-testid="trade-card">
      <div className={styles.tradeHead}>
        <Icon name="swap" size={20} />
        <b>{TT.card.head(t.from.n, t.to.n, t.item, t.n)}</b>
        <em data-st={t.st} data-testid="trade-st">{TT.card.st[t.st]}</em>
      </div>
      <p>{t.want ? TT.card.want(t.want) : TT.card.wantNone(t.to.n)}</p>
      {t.st === "ok" ? <p data-testid="trade-got">{TT.card.got(t.from.n, t.got)}</p> : null}
      {t.st === "void" ? <p className={styles.tradeMu}>{TT.card.voidWhy}</p> : null}
      <p className={styles.tradeMu}>
        <Icon name="lock" size={12} /> {TT.card.only(t.from.n, t.to.n)}
      </p>
      {wait && can && side === "to" ? (
        <div className={styles.tradeActs}>
          <Button data-k="btn pri" tone="solid" disabled={busy} onClick={() => onAnswer("ok")} data-testid="trade-ok">
            {TT.card.ok}
          </Button>
          <Button data-k="btn" disabled={busy} onClick={() => onAnswer("no")} data-testid="trade-no">
            {TT.card.no}
          </Button>
        </div>
      ) : null}
      {wait && can && side === "from" ? (
        <div className={styles.tradeActs}>
          <Button data-k="btn" disabled={busy} onClick={() => onAnswer("cancel")} data-testid="trade-cancel">
            {TT.card.cancel}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
