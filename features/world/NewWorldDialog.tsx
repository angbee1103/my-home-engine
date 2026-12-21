"use client";
/** 새 세계 만들기 창(시안 10-5 isNew) — 시작 방법 넷 가운데 "빈 세계"만 열려요(기본 세트 · 복제 · 파일은 그 묶음에서) */
import { useId, useState } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { useToast } from "@/components/common/toast/ToastProvider";
import { useRefreshDoors } from "@/lib/data/useDoor";
import { w_create } from "@/lib/world/data";
import { worldName } from "@/lib/world/input";
import { WORLD_LIMITS as L } from "@/lib/world/limits";
import { WT, whyText } from "@/lib/world/text";
import { CountField } from "./Field";
import { reasonOf } from "./useAct";
import styles from "./world.module.css";

const HOW = ["blank", "base", "copy", "file"] as const;

export function NewWorldDialog({ open, boardId, onClose, onMade }: { open: boolean; boardId: string; onClose: () => void; onMade: (id: string) => void }) {
  const toast = useToast();
  const refresh = useRefreshDoors();
  const how = useId();
  const [name, setName] = useState("");
  const [one, setOne] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const shut = () => {
    setName("");
    setOne("");
    setErr(null);
    onClose();
  };
  const go = async () => {
    if (busy) return;
    const n = worldName(name);
    if (!n) return setErr(WT.nameWhy);
    setBusy(true);
    const r = await w_create({ board: boardId, name: n, one: one.trim() }).catch(() => null);
    setBusy(false);
    if (r?.ok) {
      await refresh();
      const id = r.data.id;
      shut();
      onMade(id);
      toast.show(WT.made(n));
    } else if (r && !r.ok && r.fields?.includes("name_taken")) setErr(WT.nameDup);
    else toast.show(whyText(r ? reasonOf(r) : undefined, WT.failed));
  };
  return (
    <Dialog
      open={open}
      onClose={shut}
      title={WT.newTitle}
      keepOnOutside={!!name || !!one}
      initialFocus={() => document.querySelector<HTMLElement>("[data-testid=world-new-name]")}
      testId="world-new-dialog"
      footer={
        <>
          <Button onClick={shut}>{WT.cancel}</Button>
          <Button tone="solid" onClick={go} disabled={busy} data-testid="world-new-ok">
            {WT.newOk}
          </Button>
        </>
      }
    >
      <fieldset className={styles.how}>
        <legend id={how}>{WT.newHow}</legend>
        {HOW.map((h) => (
          <label key={h} data-off={h === "blank" ? undefined : "1"}>
            <input type="radio" name={how} defaultChecked={h === "blank"} disabled={h !== "blank"} />
            <span>
              <b>{WT.how[h]}</b>
              <small>{h === "blank" ? WT.howSub[h] : `${WT.howSub[h]} · ${WT.howLater}`}</small>
            </span>
          </label>
        ))}
      </fieldset>
      <CountField label={WT.newName} value={name} max={L.name} placeholder={WT.newNamePh} err={err} testId="world-new-name" onChange={(v) => (setName(v), setErr(null))} onEnter={go} />
      <CountField label={WT.newOne} value={one} max={L.one} hint={WT.newOneSub} testId="world-new-one" onChange={setOne} onEnter={go} />
      <p className={styles.small}>{WT.newNote}</p>
    </Dialog>
  );
}
