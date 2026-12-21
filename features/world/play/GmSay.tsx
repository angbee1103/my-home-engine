"use client";
/** GM 글 보내기(시안 10-9 더 보기) — 받는 사람(모두 · 캐릭터 고르기)과 말하는 이(시스템 계정 · 이름 직접 · MPC는 W6)를 골라 보내요. 보낸 뒤에도 열려 있어서 이어서 보낼 수 있어요 */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { useToast } from "@/components/common/toast/ToastProvider";
import { GM_MSG_MAX } from "@/lib/world/limits";
import { WT } from "@/lib/world/text";
import { len } from "@/lib/world/text-clean";
import { PT } from "@/lib/world/textPlay";
import type { PlayChar, SpeakAs } from "@/lib/world/types";
import world from "../world.module.css";
import styles from "./play.module.css";

type Props = { open: boolean; sysName: string; /** 이 방에 든 캐릭터 */ chars: PlayChar[]; onClose: () => void; onSend: (as: SpeakAs, name: string, text: string, to: string[] | null) => Promise<boolean> };

export function GmSay({ open, sysName, chars, onClose, onSend }: Props) {
  const toast = useToast();
  const [pick, setPick] = useState(false);
  const [sel, setSel] = useState<string[]>([]);
  const [as, setAs] = useState<"acct" | "name">("acct");
  const [name, setName] = useState("");
  const [text, setText] = useState("");
  const [bad, setBad] = useState("");
  const [busy, setBusy] = useState(false);
  const to = chars.filter((c) => sel.includes(c.id));
  const go = async () => {
    const n = name.trim();
    if (pick && !to.length) return setBad(PT.gmNeedTo);
    if (as === "name" && (!n || len(n) > GM_MSG_MAX.name)) return setBad(PT.gmNeedName);
    if (!text.trim()) return setBad(PT.gmNeedText);
    if (len(text) > GM_MSG_MAX.body) return setBad(PT.tooLong);
    setBad("");
    setBusy(true);
    const ok = await onSend(as === "acct" ? { t: "acct" } : { t: "name", name: n }, as === "acct" ? sysName : n, text.replace(/\s+$/, ""), pick ? to.map((c) => c.id) : null);
    setBusy(false);
    if (!ok) return setBad(PT.gmFail);
    setText("");
    toast.show(pick ? PT.gmSent1(to.map((c) => c.name).join(" · ")) : PT.gmSent);
  };
  return (
    <Dialog
      open={open}
      onClose={onClose}
      keepOnOutside
      title={PT.gmSay}
      testId="gm-dialog"
      initialFocus={() => document.querySelector<HTMLElement>("[data-testid=gm-text]")}
      footer={
        <>
          <Button onClick={onClose}>{WT.close}</Button>
          <Button tone="solid" disabled={busy} onClick={() => void go()} data-testid="gm-send">
            {busy ? PT.sending : PT.send}
          </Button>
        </>
      }
    >
      <h3 className={styles.sub}>{PT.gmToHead}</h3>
      <div className={styles.seg} data-k="seg" role="group" aria-label={PT.gmToHead}>
        <button type="button" aria-pressed={!pick} onClick={() => (setPick(false), setBad(""))}>
          {PT.gmAll}
        </button>
        <button type="button" aria-pressed={pick} onClick={() => setPick(true)} data-testid="gm-pick">
          {PT.gmPick}
        </button>
      </div>
      {pick ? (
        chars.length ? (
          <div className={styles.people} data-k="seg" role="group" aria-label={PT.gmPick}>
            {chars.map((c) => (
              <button key={c.id} type="button" aria-pressed={sel.includes(c.id)} onClick={() => (setSel((a) => (a.includes(c.id) ? a.filter((x) => x !== c.id) : [...a, c.id])), setBad(""))}>
                {c.name}
              </button>
            ))}
          </div>
        ) : (
          <p>{PT.gmNoOne}</p>
        )
      ) : null}
      <p className={world.small}>{pick ? PT.gmToOne : PT.gmTo}</p>
      <h3 className={styles.sub}>{PT.gmAs}</h3>
      <div className={styles.seg} data-k="seg" role="group" aria-label={PT.gmAs}>
        <button type="button" aria-pressed={as === "acct"} onClick={() => setAs("acct")}>
          {PT.gmAcct(sysName)}
        </button>
        <button type="button" aria-pressed={as === "name"} onClick={() => setAs("name")} data-testid="gm-as-name">
          {PT.gmName}
        </button>
      </div>
      {as === "name" ? <input className={world.input} value={name} maxLength={GM_MSG_MAX.name} placeholder={PT.gmNamePh} aria-label={PT.gmName} onChange={(e) => (setName(e.target.value), setBad(""))} data-testid="gm-name" /> : null}
      <textarea className={styles.area} rows={5} value={text} aria-label={PT.gmText} placeholder={PT.gmText} onChange={(e) => (setText(e.target.value), setBad(""))} data-testid="gm-text" />
      {bad ? (
        <p className={styles.bad} role="alert">
          {bad}
        </p>
      ) : null}
    </Dialog>
  );
}
