"use client";
/**
 * 변이 전투 창(W8-②-나 · D11-W8-2 2장 ②) — 입력 칸의 [+] › 변이 전투.
 * - 말하는 이가 변이한 내 캐릭터면: 이 방의 상대를 골라(처음에는 모두) [전투 신청] → 대화방에 신청 카드.
 * - GM 모드면: 변이한 캐릭터와 상대를 골라 [전투 시작] → 수락 없이 바로.
 */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { useToast } from "@/components/common/toast/ToastProvider";
import { w_mut_fight } from "@/lib/world/data";
import { whyText } from "@/lib/world/text";
import { BDT } from "@/lib/world/textBody";
import type { PlayChar, PlayRoom, PlayView } from "@/lib/world/types";
import world from "../world.module.css";
import bagCss from "./bag.module.css";
import styles from "./play.module.css";
import quest from "./quest.module.css";

const T = BDT.fight;
/** 이 방에서 싸울 수 있는 캐릭터 */
export const fightable = (v: PlayView, room: PlayRoom): PlayChar[] => room.chars.flatMap((id) => v.chars.filter((c) => c.id === id && !c.gone && c.body !== "dead"));

/** me = 변이한 내 캐릭터 · null이면 GM */
export function MutBox({ v, room, me, onClose, onDone }: { v: PlayView; room: PlayRoom; me: PlayChar | null; onClose: () => void; onDone: () => void }) {
  const here = fightable(v, room);
  const muts = here.filter((c) => c.body === "mutated");
  const [who, setWho] = useState(me?.id ?? muts[0]?.id ?? "");
  const [off, setOff] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const list = here.filter((c) => c.id !== who);
  const to = list.filter((c) => !off.includes(c.id)).map((c) => c.id);
  const go = async () => {
    setBusy(true);
    const r = await w_mut_fight(room.id, me ? me.id : null, me ? null : who, to).catch(() => null);
    setBusy(false);
    if (!r?.ok) return toast.show(whyText(r && !r.ok ? r.reason : undefined, T.fail));
    onDone();
    if (r.data.settled) return toast.show(T.late);
    onClose();
  };
  return (
    <Dialog open onClose={onClose} title={T.title} testId="mut-box">
      <div className={quest.write}>
        {me ? (
          <p>
            <b>{me.name}</b> · {me.face.mut ? BDT.tag(me.face.mut.n) : ""}
          </p>
        ) : (
          <>
            <span>{T.who}</span>
            <div className={styles.people} data-k="seg" role="group" aria-label={T.who} data-testid="mut-who">
              {muts.map((c) => (
                <button key={c.id} type="button" aria-pressed={c.id === who} onClick={() => setWho(c.id)}>
                  {c.name}
                </button>
              ))}
            </div>
          </>
        )}
        <span>{T.to}</span>
        {list.length ? (
          <div className={styles.people} data-k="seg" role="group" aria-label={T.to} data-testid="mut-to">
            {list.map((c) => {
              const on = !off.includes(c.id);
              return (
                <button key={c.id} type="button" aria-pressed={on} onClick={() => setOff(on ? [...off, c.id] : off.filter((x) => x !== c.id))}>
                  {c.name}
                </button>
              );
            })}
          </div>
        ) : (
          <p className={world.small}>{T.none}</p>
        )}
        <p className={world.small}>{me ? T.note : T.gmNote}</p>
        <div className={bagCss.acts}>
          <Button data-k="btn pri" tone="solid" disabled={busy || !to.length || !who} onClick={() => void go()} data-testid="mut-go">
            {me ? T.ask : T.go}
          </Button>
          <Button data-k="btn" onClick={onClose}>
            {T.stop}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
