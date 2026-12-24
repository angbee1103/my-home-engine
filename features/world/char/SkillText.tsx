"use client";
/** 스킬의 대사 · 설명(그 캐릭터의 주인만 · 확정 2026-12-24) — 쓸 때 세계의 대사 다음에 이어서 나와요. 유대 · 스킬창과 캐릭터 보기의 스킬 탭이 같이 써요 */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { w_skill_text } from "@/lib/world/data";
import { SKILL as L } from "@/lib/world/limits";
import { quoteSay } from "@/lib/world/skillSay";
import { WT } from "@/lib/world/text";
import { UT } from "@/lib/world/textBond";
import { CountField } from "../Field";
import { useAct } from "../useAct";
import world from "../world.module.css";
import styles from "./char.module.css";

const T = UT.text;
type Props = { /** 캐릭터 */ id: string; k: { id: string; n: string; say: string; desc: string }; onDone?: () => void };

export function SkillTextButton(p: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button data-k="btn" onClick={() => setOpen(true)} data-testid="skill-text">
        {p.k.say || p.k.desc ? T.edit : T.open}
      </Button>
      {open ? <TextDialog {...p} onClose={() => setOpen(false)} /> : null}
    </>
  );
}
function TextDialog({ id, k, onDone, onClose }: Props & { onClose: () => void }) {
  const act = useAct();
  const [say, setSay] = useState(k.say);
  const [desc, setDesc] = useState(k.desc);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    const ok = await act(() => w_skill_text(id, k.id, { say, desc }), T.done(k.n));
    onDone?.();
    setBusy(false);
    if (ok) onClose();
  };
  const see = [quoteSay(say), desc.trim()].filter(Boolean).join("\n\n");
  return (
    <Dialog
      open
      onClose={onClose}
      title={T.title(k.n)}
      keepOnOutside={say !== k.say || desc !== k.desc}
      testId="skill-text-box"
      footer={
        <>
          <Button onClick={onClose}>{WT.cancel}</Button>
          <Button tone="solid" disabled={busy} onClick={() => void save()} data-testid="skill-text-save">
            {T.save}
          </Button>
        </>
      }
    >
      <div className={styles.eff}>
        <p className={world.small}>{T.note}</p>
        <CountField label={T.say} value={say} max={L.say} rows={2} placeholder={T.sayPh} onChange={setSay} testId="skill-say" />
        <CountField label={T.desc} value={desc} max={L.desc} rows={3} placeholder={T.descPh} onChange={setDesc} testId="skill-desc" />
        {see ? (
          <div>
            <p className={world.small}>{T.see}</p>
            <p className={styles.see} data-testid="skill-text-see">
              {see}
            </p>
          </div>
        ) : null}
      </div>
    </Dialog>
  );
}
