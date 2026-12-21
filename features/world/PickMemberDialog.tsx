"use client";
/** 홈 멤버 한 사람 고르기 창(공동 GM 넣기 · GM 넘기기 · 새 GM 정하기) — 닉네임만 보여요. 아이디 · 가입한 날은 안 와요(M4) */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { Pager } from "@/components/common/list/Pager";
import { useDoor } from "@/lib/data/useDoor";
import { w_member_pick } from "@/lib/world/data";
import { WORLD_FIND } from "@/lib/world/limits";
import { WT } from "@/lib/world/text";
import type { PickMember } from "@/lib/world/types";
import styles from "./world.module.css";

type Props = { worldId: string | null; title: string; note?: string; skipCogm?: boolean; onPick: (m: PickMember) => Promise<unknown>; onClose: () => void };

export function PickMemberDialog({ worldId, title, note, skipCogm, onPick, onClose }: Props) {
  const [q, setQ] = useState("");
  const [at, setAt] = useState(1);
  const [busy, setBusy] = useState(false);
  const r = useDoor("w_member_pick", [worldId], () => w_member_pick(worldId!), worldId !== null, true);
  const all = (r.data?.ok ? r.data.data : []).filter((m) => !(skipCogm && m.cogm) && m.nickname.toLowerCase().includes(q.trim().toLowerCase()));
  const pages = Math.max(1, Math.ceil(all.length / WORLD_FIND.pickPer));
  const page = Math.min(at, pages);
  const shut = () => {
    setQ("");
    setAt(1);
    onClose();
  };
  const pick = async (m: PickMember) => {
    if (busy) return;
    setBusy(true);
    await onPick(m);
    setBusy(false);
    shut();
  };
  return (
    <Dialog open={worldId !== null} onClose={shut} title={title} testId="pick-member" footer={<Button onClick={shut}>{WT.cancel}</Button>}>
      {note ? <p className={styles.small}>{note}</p> : null}
      <input className={styles.input} value={q} maxLength={WORLD_FIND.q} placeholder={WT.pickPh} aria-label={WT.pickPh} onChange={(e) => (setQ(e.target.value), setAt(1))} />
      <ul className={styles.picks}>
        {all.slice((page - 1) * WORLD_FIND.pickPer, page * WORLD_FIND.pickPer).map((m) => (
          <li key={m.id}>
            <button type="button" disabled={busy} onClick={() => pick(m)}>
              {m.nickname}
              {m.cogm ? <small>{WT.pickIs}</small> : null}
            </button>
          </li>
        ))}
      </ul>
      {r.data && !all.length ? <p className={styles.small}>{WT.pickNone}</p> : null}
      <Pager page={page} pages={pages} onGo={setAt} />
    </Dialog>
  );
}
