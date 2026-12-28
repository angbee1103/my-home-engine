"use client";
/**
 * 대련 창(W8-③-나 · 시안 World-Battle "대련 신청" · D11-W8-3 1-3) — 입력 칸의 [+] › 대련 신청(SparBox)과, 신청 카드의 [수락]이 여는 창(SparTake).
 * - 신청: 상대(이 방의 다른 사람 캐릭터) · 체력(가상 체력 / 실제 상태) · 턴 · 걸 아이템과 돈 · 설명. 수락할 때는 걸 것만.
 * - 걸 수 있는 것은 가방에서 바로 골라요 — 장착 중 · 이미 잠긴 것 · 주고받기를 끈 것은 안 나와요. 마지막 판단은 서버가(Y9-spar).
 */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { useToast } from "@/components/common/toast/ToastProvider";
import { w_spar } from "@/lib/world/data";
import { SPAR } from "@/lib/world/limits";
import { coinMax, type SparWant } from "@/lib/world/spars";
import { whyText } from "@/lib/world/text";
import { BT } from "@/lib/world/textBag";
import { SPT as T } from "@/lib/world/textSpar";
import { ACT_NAME } from "@/lib/world/textTime";
import type { PlayChar, PlayRoom, PlayView } from "@/lib/world/types";
import { PickName } from "../PickName";
import { Step } from "../set/parts";
import world from "../world.module.css";
import bagCss from "./bag.module.css";
import { freeCount } from "./GiveBox";
import styles from "./play.module.css";
import quest from "./quest.module.css";
import { useBag } from "./useBag";

/** 대련할 수 있는 상대 — 이 방에 든 다른 사람의, 사망하지도 변이하지도 않은 캐릭터 */
export const sparrable = (v: PlayView, room: PlayRoom): PlayChar[] => room.chars.flatMap((id) => v.chars.filter((c) => c.id === id && !c.mine && !c.gone && c.body === "ok"));
const none = () => undefined;

type Bet = { row: string; c: number; coin: number };
const BET_0: Bet = { row: "", c: 1, coin: 0 };
/** 걸 것 고르기 — 물건 하나와 개수 · 돈(눈금씩) */
function BetPick({ char, x, onChange, dare }: { char: string; x: Bet; onChange: (x: Bet) => void; dare: boolean }) {
  const { bag, failed } = useBag(char, dare, 0, none);
  if (!dare) return <p className={world.small} data-testid="spar-dare-off">{T.dareOff}</p>;
  if (!bag) return <p className={world.small}>{failed ? BT.loadFail : "…"}</p>;
  const list = bag.bag.filter((i) => i.give && freeCount(i) > 0);
  const item = list.find((i) => i.id === x.row);
  const max = coinMax(bag.money);
  return (
    <>
      <span>{T.item}</span>
      <PickName label={T.item} value={item?.id ?? ""} options={[{ id: "", n: T.noItem }, ...list.map((i) => ({ id: i.id, n: i.n, sub: BT.count(freeCount(i)) }))]} onPick={(row) => onChange({ ...x, row, c: 1 })} testId="spar-item" />
      {item && freeCount(item) > 1 ? <Step label={T.itemC} value={Math.min(x.c, freeCount(item))} min={1} max={freeCount(item)} unit={T.itemUnit} onChange={(c) => onChange({ ...x, c })} testId="spar-count" /> : null}
      <Step label={T.coin(bag.coin)} value={Math.min(x.coin, max)} min={0} max={max} step={SPAR.coin} unit={bag.coin} onChange={(n) => onChange({ ...x, coin: coinMax(n) })} testId="spar-coin" />
      <p className={world.small}>{T.have(bag.money)}</p>
    </>
  );
}
const wantOf = (x: Bet): SparWant => ({ i: x.row ? { row: x.row, c: x.c } : null, coin: x.coin });

export function SparBox({ v, room, me, onClose, onDone }: { v: PlayView; room: PlayRoom; me: PlayChar; onClose: () => void; onDone: () => void }) {
  const S = v.spar!;
  const foes = sparrable(v, room);
  const [to, setTo] = useState(foes[0]?.id ?? "");
  const [real, setReal] = useState(false);
  const [max, setMax] = useState<number>(SPAR.max0);
  const [bet, setBet] = useState<Bet>(BET_0);
  const [memo, setMemo] = useState("");
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const foe = foes.find((c) => c.id === to);
  const go = async () => {
    if (!foe) return;
    setBusy(true);
    const r = await w_spar(room.id, me.id, foe.id, { real, max, memo, bet: wantOf(bet) }).catch(() => null);
    setBusy(false);
    if (!r?.ok) return toast.show(whyText(r && !r.ok ? r.reason : undefined, T.fail));
    onDone();
    if (r.data.settled) return toast.show(T.late);
    toast.show(T.sent(foe.name));
    onClose();
  };
  const cost = T.cost(S.day, S.act ? ACT_NAME[S.act] : "", S.actN);
  const seg = <K extends string | number>(label: string, items: readonly (readonly [K, string, boolean?])[], value: K, on: (k: K) => void, testId: string) => (
    <div className={styles.people} data-k="seg" role="group" aria-label={label} data-testid={testId}>
      {items.map(([k, n, off]) => (
        <button key={k} type="button" aria-pressed={k === value} disabled={off} onClick={() => on(k)}>
          {n}
        </button>
      ))}
    </div>
  );
  return (
    <Dialog open onClose={onClose} title={T.askTitle(me.name)} keepOnOutside testId="spar-box">
      <div className={quest.write}>
        {foes.length ? (
          <label>
            <span>{T.who}</span>
            <select className={world.input} value={to} onChange={(e) => setTo(e.target.value)} data-testid="spar-to">
              {foes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <p className={world.small}>{T.none}</p>
        )}
        <span>{T.hp}</span>
        {seg(T.hp, [["virt", T.virt], ["real", T.real, !S.real]] as const, real ? "real" : "virt", (k) => setReal(k === "real"), "spar-hp")}
        <p className={world.small} data-testid="spar-hp-note">{real ? T.hpNote[S.down] : T.hpNote.virt}</p>
        {S.real ? null : <p className={world.small}>{T.realOff}</p>}
        <span>{T.turn}</span>
        {seg(T.turn, [["on", T.hasTurn], ["off", T.noTurn]] as const, max ? "on" : "off", (k) => setMax(k === "on" ? max || SPAR.max0 : 0), "spar-turn")}
        {max ? <Step label={T.turnN} value={max} min={1} max={SPAR.max.max} unit={T.turnUnit} onChange={setMax} testId="spar-max" /> : null}
        <p className={world.small}>{T.turnOf(max)}</p>
        <BetPick char={me.id} x={bet} onChange={setBet} dare={S.dare} />
        {S.dare ? <p className={world.small}>{T.dareNote}</p> : null}
        <label>
          <span>{T.memo}</span>
          <input className={world.input} value={memo} maxLength={SPAR.memo} placeholder={T.memoPh} onChange={(e) => setMemo(e.target.value)} data-testid="spar-memo" />
        </label>
        {cost ? <p className={world.small} data-testid="spar-cost">{cost}</p> : null}
        <div className={bagCss.acts}>
          <Button data-k="btn pri" tone="solid" disabled={busy || !foe} onClick={() => void go()} data-testid="spar-go">
            {T.go}
          </Button>
          <Button data-k="btn" onClick={onClose}>
            {T.stop}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

/** 수락 창 — 걸 것만 골라요(안 걸어도 돼요) */
export function SparTake({ me, from, dare, onClose, onGo }: { me: { id: string; name: string }; from: string; dare: boolean; onClose: () => void; onGo: (x: SparWant) => Promise<void> }) {
  const [bet, setBet] = useState<Bet>(BET_0);
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    await onGo(wantOf(bet));
    setBusy(false);
    onClose();
  };
  return (
    <Dialog open onClose={onClose} title={T.takeTitle(me.name)} keepOnOutside testId="spar-take">
      <div className={quest.write}>
        <p>
          {T.who} · <b>{from}</b>
        </p>
        <BetPick char={me.id} x={bet} onChange={setBet} dare={dare} />
        {dare ? <p className={world.small}>{T.takeNote}</p> : null}
        <div className={bagCss.acts}>
          <Button data-k="btn pri" tone="solid" disabled={busy} onClick={() => void go()} data-testid="spar-take-go">
            {T.accept}
          </Button>
          <Button data-k="btn" onClick={onClose}>
            {T.stop}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
