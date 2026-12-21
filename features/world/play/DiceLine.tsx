"use client";
/** 주사위 카드(시안 10-9 dcard) — 누가 · 무엇을 · 계산 · 결과. 비밀이면 점선과 꼬리표, 굴린 사람에게 [결과 공개] */
import { Button } from "@/components/common/Button";
import { Icon } from "@/components/icons/Icon";
import { diceText, type DiceCard } from "@/lib/world/dice";
import { PT } from "@/lib/world/textPlay";
import styles from "./lines.module.css";

export function DiceCardView({ d, who, hidden, onOpen }: { d: DiceCard; who: string; hidden: boolean; onOpen: (() => void) | null }) {
  const t = diceText(d);
  const tag = hidden ? PT.diceTag.secret : d.opened ? PT.diceTag.opened : "";
  return (
    <div className={styles.dice} data-k="dice" data-secret={hidden ? "1" : undefined}>
      <Icon name="dice" size={24} />
      <span className={styles.diceWhat}>
        <small>
          {who} · {t.what}
        </small>
        {t.calc ? <span>{t.calc}</span> : null}
        {tag ? <em>{tag}</em> : null}
      </span>
      <b className={styles.diceOut} data-testid="dice-result">
        {t.result}
      </b>
      {onOpen ? (
        <Button data-k="btn" onClick={onOpen} data-testid="dice-open">
          {PT.diceOpen}
        </Button>
      ) : null}
    </div>
  );
}
