"use client";
/**
 * 대련 신청 카드(W8-③-나 · 시안 World-Battle "대련 신청" · D11-W8-3 1-3) — 신청받은 캐릭터의 주인에게 [수락] · [거절], 신청한 사람에게는 [신청 취소].
 * [수락]은 걸 것을 고르는 창을 열어요. 시간이 0이 되면 거절로(볼 때 계산). 끝난 뒤에는 누가 이겼나와 두 사람이 건 것이 남아요. 이 방 모두가 봐요.
 */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Icon } from "@/components/icons/Icon";
import type { Act } from "@/lib/world/engine/run";
import type { SparAskCard } from "@/lib/world/sparCard";
import { FT } from "@/lib/world/textBattle";
import { SPT as T } from "@/lib/world/textSpar";
import type { CardWho } from "./RunCards";
import { useLeftMs } from "./playClock";
import { SparTake } from "./SparBox";
import css from "./battle.module.css";
import styles from "./lines.module.css";

export function SparCardView({ c, who, can, dare, onAnswer, onTick }: { c: SparAskCard; who: CardWho; can: boolean; /** 걸 수 있는 세계인가 */ dare: boolean; onAnswer: (block: string, act: Act, char: string | null) => Promise<void>; onTick: () => void }) {
  const [busy, setBusy] = useState(false);
  const [take, setTake] = useState(false);
  const wait = c.st === "wait";
  const left = useLeftMs(wait ? c.ends : null, onTick);
  const mine = wait && can ? who.mine.find((m) => m.id === c.to.id) : undefined;
  const asked = wait && can && who.mine.some((m) => m.id === c.me.id);
  const go = async (act: Act, char: string) => {
    setBusy(true);
    await onAnswer(c.block, act, char);
    setBusy(false);
  };
  const rows: [string, string][] = [
    [T.hp, T.hpOf(c.real)], [T.turn, T.turnOf(c.max)], [T.bets(c.me.n), c.bets.me], ...(c.bets.to !== null || wait ? [[T.bets(c.to.n), c.bets.to ?? T.notYet] as [string, string]] : []),
  ];
  return (
    <div className={`${styles.rcard} ${css.card}`} data-k="rcard" data-st={c.st === "on" ? "done" : c.st} data-testid="spar-card">
      <div className={styles.rhead}>
        <Icon name="sword" size={18} />
        <b>{T.text(c.me.n, c.to.n)}</b>
        <em data-testid="spar-tag">{c.win === null ? T.st[c.st] : `${T.st[c.st]} · ${T.won(c.win)}`}</em>
      </div>
      {wait && left !== null ? (
        <p className={styles.rmu}>
          <span role="timer" aria-live="off">{FT.card.left(Math.ceil(left / 1000))}</span>
        </p>
      ) : null}
      {c.memo ? <p>{c.memo}</p> : null}
      <dl className={css.rows} data-testid="spar-rows">
        {rows.map(([k, x]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{x}</dd>
          </div>
        ))}
      </dl>
      {wait ? <p className={styles.rmu}>{T.open}</p> : null}
      {mine || asked ? (
        <div className={styles.racts}>
          {mine ? (
            <>
              <Button data-k="btn pri" tone="solid" disabled={busy} onClick={() => (dare ? setTake(true) : void go({ t: "yes", on: true }, mine.id))} data-testid="spar-yes">
                {T.yes}
              </Button>
              <Button data-k="btn" disabled={busy} onClick={() => void go({ t: "yes", on: false }, mine.id)} data-testid="spar-no">
                {T.no}
              </Button>
            </>
          ) : null}
          {asked ? (
            <Button data-k="btn" disabled={busy} onClick={() => void go({ t: "drop" }, c.me.id)} data-testid="spar-drop">
              {T.drop}
            </Button>
          ) : null}
        </div>
      ) : null}
      {take && mine ? <SparTake me={mine} from={c.me.n} dare={dare} onClose={() => setTake(false)} onGo={(x) => go({ t: "yes", on: true, dare: x }, mine.id)} /> : null}
    </div>
  );
}
