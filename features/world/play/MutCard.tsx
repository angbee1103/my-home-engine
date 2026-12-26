"use client";
/**
 * 변이 전투 신청 카드(W8-②-나 · 시안 World-Cards "멤버끼리 전투" · D11-W8-2 2장 ②) — 신청받은 내 캐릭터마다 [수락] · [거절], 신청한 내 캐릭터에게는 [신청 취소].
 * 거절한 캐릭터만 빠지고 수락한 캐릭터와 싸워요. 시간이 0이 되면 대답 없는 사람은 거절로(볼 때 계산). 구경꾼 · 관전 · GM 모드에는 누르는 것이 없어요.
 */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Icon } from "@/components/icons/Icon";
import type { Act } from "@/lib/world/engine/run";
import type { MutAskCard } from "@/lib/world/mutCard";
import { FT } from "@/lib/world/textBattle";
import { BDT } from "@/lib/world/textBody";
import type { CardWho } from "./RunCards";
import { useLeftMs } from "./FlowCards";
import css from "./battle.module.css";
import styles from "./lines.module.css";

const T = BDT.fight;

export function MutCardView({ c, who, can, onAnswer, onTick }: { c: MutAskCard; who: CardWho; can: boolean; onAnswer: (block: string, act: Act, char: string | null) => Promise<void>; onTick: () => void }) {
  const [busy, setBusy] = useState(false);
  const wait = c.st === "wait";
  const left = useLeftMs(wait ? c.ends : null, onTick);
  const mine = wait && can ? who.mine.filter((m) => c.party.some((p) => p.id === m.id && p.st === "think")) : [];
  const asked = wait && can && who.mine.some((m) => m.id === c.me.id);
  const all = c.party.filter((p) => p.st !== "gone");
  const tag = { wait: `${T.live} · ${T.inN(all.filter((p) => p.st !== "think").length, all.length)}`, done: T.over, none: T.none2, cancel: T.cancel, void: T.void }[c.st];
  const go = async (act: Act, char: string) => {
    setBusy(true);
    await onAnswer(c.block, act, char);
    setBusy(false);
  };
  return (
    <div className={`${styles.rcard} ${css.card}`} data-k="rcard" data-st={c.st} data-testid="mut-card">
      <div className={styles.rhead}>
        <Icon name="sword" size={18} />
        <b>{T.head(c.me.n)}</b>
        <em data-testid="mut-tag">{tag}</em>
      </div>
      <p className={styles.rmu}>
        {[T.tag, c.mut ? BDT.tag(c.mut) : ""].filter(Boolean).join(" · ")}
        {wait && left !== null ? <span role="timer" aria-live="off">{` · ${FT.card.left(Math.ceil(left / 1000))}`}</span> : null}
      </p>
      <div className={css.grid} role="group" aria-label={T.people}>
        {c.party.map((p) => (
          <div key={p.id} className={css.ally} data-k="bpa" data-st={p.st === "gone" || p.st === "no" ? "gone" : undefined} data-me={who.mine.some((m) => m.id === p.id) ? "1" : undefined} data-testid={`mut-ally-${p.id}`}>
            <b>{p.n}</b>
            <em>{T.st[p.st]}</em>
          </div>
        ))}
      </div>
      {wait ? <p className={styles.rmu}>{T.lead}</p> : null}
      {mine.length || asked ? (
        <div className={styles.racts}>
          {mine.flatMap((m) => [
            <Button key={`${m.id}y`} data-k="btn pri" tone="solid" disabled={busy} onClick={() => void go({ t: "yes", on: true }, m.id)} data-testid="mut-yes">
              {T.yes(m.name)}
            </Button>,
            <Button key={`${m.id}n`} data-k="btn" disabled={busy} onClick={() => void go({ t: "yes", on: false }, m.id)} data-testid="mut-no">
              {T.no(m.name)}
            </Button>,
          ])}
          {asked ? (
            <Button data-k="btn" disabled={busy} onClick={() => void go({ t: "drop" }, c.me.id)} data-testid="mut-drop">
              {T.drop}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
