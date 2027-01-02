"use client";
/**
 * 정보 카드 · 핸드아웃 카드(W10-①-가 · 시안 World-Cards 5번 · D11-W10-1).
 * 비밀 핸드아웃의 줄은 받은 캐릭터의 주인과 GM 쪽에게만 와요(서버가 그 사람들에게만 보내요 — Y216). 받은 사람은 본인 공개가 켜진 것이면 여기서도 공개할 수 있어요.
 */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Icon } from "@/components/icons/Icon";
import type { HandCard, InfoCard } from "@/lib/world/flowCards";
import { DT } from "@/lib/world/textDex";
import { FitPic } from "../FitPic";
import styles from "./lines.module.css";
import type { CardWho } from "./RunCards";

const T = DT.card;
const names = (w: readonly { n: string }[]) => w.map((x) => x.n).join(" · ");

export function InfoCardView({ c, onDex }: { c: InfoCard; onDex?: () => void }) {
  return (
    <div className={`${styles.rcard} ${styles.ecard}`} data-k="rcard" data-st="done" data-testid="info-card">
      <div className={styles.rhead} data-long="1">
        <Icon name="bell" size={18} />
        <b>{T.info(c.name)}</b>
      </div>
      {c.body ? <p className={styles.etx}>{c.body}</p> : null}
      <p className={styles.rmu}>{`${T.got(names(c.who))} · ${T.dex}`}</p>
      {onDex ? (
        <div className={styles.racts}>
          <Button data-k="btn" onClick={onDex} data-testid="card-dex">
            {T.open}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

export function HandCardView({ c, who, can, onDex, onOpen }: { c: HandCard; who: CardWho; can: boolean; onDex?: () => void; onOpen: (hand: string, char: string) => Promise<void> }) {
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const mine = c.sec ? who.mine.find((m) => c.who.some((w) => w.id === m.id)) : undefined;
  const go = async () => {
    if (!mine || busy) return;
    setBusy(true);
    await onOpen(c.id, mine.id);
    setBusy(false);
    setAsk(false);
  };
  const how = c.sec ? [T.how[c.how], c.self ? T.self : ""].filter(Boolean).join(" · ") : "";
  return (
    <div className={`${styles.rcard} ${styles.ecard}`} data-k="rcard" data-st="done" data-sec={c.sec ? "1" : undefined} data-testid="hand-card">
      <div className={styles.rhead} data-long="1">
        <Icon name={c.sec ? "lock" : "mail"} size={18} />
        <b>{c.sec ? T.sec(c.name) : T.hand(c.name)}</b>
      </div>
      {c.pic ? <FitPic file={c.pic} fit={c.fit} max={320} className={styles.epic} /> : null}
      <p className={styles.etx}>{c.body}</p>
      <p className={styles.rmu} data-testid="hand-to">
        {c.sec ? `${T.secTag(names(c.who))}${who.gm ? T.gm : ""}` : c.shown ? (c.who.length ? T.shown(names(c.who)) : T.dex) : T.to(names(c.who))}
      </p>
      {how ? <p className={styles.rmu}>{how}</p> : null}
      {ask ? <p className={styles.rmu} role="alert">{DT.revealAsk}</p> : null}
      <div className={styles.racts}>
        {ask ? (
          <>
            <Button data-k="btn pri" tone="solid" disabled={busy} onClick={() => void go()} data-testid="hand-open-yes">
              {DT.reveal}
            </Button>
            <Button data-k="btn" disabled={busy} onClick={() => setAsk(false)}>
              {DT.revealNo}
            </Button>
          </>
        ) : (
          <>
            {onDex ? (
              <Button data-k="btn" onClick={onDex} data-testid="card-dex">
                {T.open}
              </Button>
            ) : null}
            {mine && c.self && can && !who.shown?.split(" ").includes(c.id) ? (
              <Button data-k="btn" onClick={() => setAsk(true)} data-testid="hand-open">
                {DT.reveal}
              </Button>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
