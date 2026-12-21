"use client";
/** 주사위 창(시안 10-9 dicep) — 숫자 · 선택지 · 예/아니오 · 비밀로 굴리기. 무엇을 굴릴지만 정하고 값은 서버가 굴려요. 글 칸에 명령을 쳐도 돼요(lib/world/dice.ts parseDice) */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Icon } from "@/components/icons/Icon";
import { exprOf, readAsk, splitItems, type DiceAsk } from "@/lib/world/dice";
import { DICE_KINDS, type DiceKind } from "@/lib/world/keys";
import { DICE } from "@/lib/world/limits";
import { PT } from "@/lib/world/textPlay";
import world from "../world.module.css";
import lines from "./lines.module.css";
import styles from "./play.module.css";

export function DicePanel({ onClose, onRoll }: { onClose: () => void; onRoll: (ask: DiceAsk, secret: boolean) => Promise<boolean> }) {
  const [t, setT] = useState<DiceKind>("num");
  const [n, setN] = useState(1);
  const [s, setS] = useState<number>(6);
  const [m, setM] = useState(0);
  const [items, setItems] = useState("");
  const [secret, setSecret] = useState(false);
  const [busy, setBusy] = useState(false);
  const list = splitItems(items);
  const ask: DiceAsk | null = t === "num" ? { t, n, s, m } : t === "yn" ? { t } : readAsk({ t, items: list });
  const cmd = t === "num" ? exprOf({ n, s, m }) : t === "yn" ? "yn" : `choice[${list.join(",") || "가,나"}]`;
  const go = async () => {
    if (!ask || busy) return;
    setBusy(true);
    if (await onRoll(ask, secret)) onClose();
    else setBusy(false);
  };
  const step = (label: string, v: number, lo: number, hi: number, set: (v: number) => void, show: string) => (
    <div className={lines.stepRow}>
      <span>{label}</span>
      <button type="button" aria-label={PT.diceLess(label)} disabled={v <= lo} onClick={() => set(v - 1)}>
        −
      </button>
      <b aria-live="polite">{show}</b>
      <button type="button" aria-label={PT.diceMore(label)} disabled={v >= hi} onClick={() => set(v + 1)}>
        +
      </button>
    </div>
  );
  return (
    <div className={lines.pop} data-k="pop" role="dialog" aria-label={PT.dice} onKeyDown={(e) => e.key === "Escape" && (e.stopPropagation(), onClose())} data-testid="dice-panel">
      <div className={lines.popHead}>
        <div className={styles.seg} data-k="seg" role="group" aria-label={PT.dice}>
          {DICE_KINDS.map((k) => (
            <button key={k} type="button" aria-pressed={t === k} onClick={() => setT(k)} autoFocus={k === "num"}>
              {PT.diceTabs[k]}
            </button>
          ))}
        </div>
        <button type="button" className={styles.ib} aria-label={PT.diceClose} onClick={onClose}>
          <Icon name="close" size={18} />
        </button>
      </div>
      {t === "num" ? (
        <>
          {step(PT.diceN, n, DICE.n.min, DICE.panelN, setN, String(n))}
          <div className={lines.sides} role="group" aria-label={PT.diceS}>
            <span>{PT.diceS}</span>
            <div className={styles.seg} data-k="seg">
              {DICE.sides.map((x) => (
                <button key={x} type="button" aria-pressed={s === x} onClick={() => setS(x)}>
                  {x}
                </button>
              ))}
            </div>
          </div>
          {step(PT.diceM, m, -DICE.panelMod, DICE.panelMod, setM, m > 0 ? `+${m}` : m < 0 ? `−${-m}` : "0")}
        </>
      ) : t === "pick" ? (
        <label className={styles.lab}>
          {PT.diceItems(list.length)}
          <input className={world.input} value={items} placeholder={PT.diceItemsPh} onChange={(e) => setItems(e.target.value)} onKeyDown={(e) => e.key === "Enter" && !e.nativeEvent.isComposing && void go()} data-testid="dice-items" />
          {items && !ask ? <small className={lines.bad}>{PT.diceItemsBad}</small> : null}
        </label>
      ) : (
        <p className={world.small}>{PT.diceYn}</p>
      )}
      <button type="button" className={lines.wideBtn} data-k="btn" aria-pressed={secret} onClick={() => setSecret((x) => !x)} data-testid="dice-secret">
        {PT.diceSecret(secret)}
      </button>
      <p className={world.small}>{PT.diceCmd(cmd)}</p>
      <div className={lines.popEnd}>
        <Button tone="solid" data-k="btn pri" disabled={!ask || busy} onClick={() => void go()} data-testid="dice-roll">
          {PT.diceRoll}
        </Button>
      </div>
    </div>
  );
}
