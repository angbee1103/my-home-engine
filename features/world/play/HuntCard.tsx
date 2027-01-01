"use client";
/**
 * 도주 판정 카드(W8-②-가 · 시안 World-Cards "[추적자]" · D11-W8-2) — "도주만"인 추적자가 나타났을 때(저절로 · [전투] 블록으로).
 * 방의 사람이 각자 한 번씩 굴려요. 누르는 것은 아직 안 굴린 내 캐릭터의 단추뿐 — 구경꾼 · 관전 · GM 모드에는 없어요. 시간이 0이 되면 안 굴린 사람은 저절로 굴려요(볼 때 계산).
 */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { CroppedImage } from "@/components/common/media/CroppedImage";
import { Icon } from "@/components/icons/Icon";
import type { Act } from "@/lib/world/engine/run";
import type { HuntCard } from "@/lib/world/huntCard";
import { FT } from "@/lib/world/textBattle";
import { HT } from "@/lib/world/textHunt";
import type { CardWho } from "./RunCards";
import { useLeftMs } from "./playClock";
import css from "./battle.module.css";
import styles from "./lines.module.css";

const T = HT.card;

export function HuntCardView({ c, who, can, onAnswer, onTick }: { c: HuntCard; who: CardWho; can: boolean; onAnswer: (block: string, act: Act, char: string | null) => Promise<void>; onTick: () => void }) {
  const [busy, setBusy] = useState(false);
  const wait = c.st === "wait";
  const left = useLeftMs(wait ? c.ends : null, onTick);
  const mine = wait && can ? who.mine.filter((m) => c.party.some((p) => p.id === m.id && p.st === "think")) : [];
  const all = c.party.filter((p) => p.st !== "gone");
  const go = async (char: string) => {
    setBusy(true);
    await onAnswer(c.block, { t: "roll" }, char);
    setBusy(false);
  };
  return (
    <div className={`${styles.rcard} ${css.card}`} data-k="rcard" data-st={c.st} data-testid="hunt-card">
      <div className={styles.rhead}>
        <Icon name="sword" size={18} />
        <b>{HT.head(c.n)}</b>
        <em data-testid="hunt-tag">{wait ? `${T.live} · ${T.inN(all.filter((p) => p.st !== "think").length, all.length)}` : c.st === "void" ? T.void : c.end ? T.over[c.end] : ""}</em>
      </div>
      {c.pic ? <CroppedImage img={{ file: c.pic }} ratio={16 / 9} crop={c.fit?.crop} className={css.pic} /> : null}
      <p className={styles.rmu}>
        {c.how} · {T.bad[c.bad]}
        {wait && left !== null ? <span role="timer" aria-live="off">{` · ${FT.card.left(Math.ceil(left / 1000))}`}</span> : null}
      </p>
      <div className={css.grid} role="group" aria-label={T.party}>
        {c.party.map((p) => (
          <div key={p.id} className={css.ally} data-k="bpa" data-st={p.st === "gone" ? "gone" : undefined} data-me={who.mine.some((m) => m.id === p.id) ? "1" : undefined} data-testid={`hunt-ally-${p.id}`}>
            <b>{p.n}</b>
            <em>{T.st[p.st]}</em>
          </div>
        ))}
      </div>
      {c.res.length ? (
        <div className={css.log} data-k="blog" data-testid="hunt-res">
          <b>{T.res}</b>
          <ul>
            {c.res.map((l, i) => (
              <li key={i} data-c={l.c}>
                {l.t}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {mine.length ? (
        <div className={styles.racts}>
          {mine.map((m) => (
            <Button key={m.id} data-k="btn pri" tone="solid" disabled={busy} onClick={() => void go(m.id)} data-testid="hunt-roll">
              {T.roll(m.name)}
            </Button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
