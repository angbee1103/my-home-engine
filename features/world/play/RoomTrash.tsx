"use client";
/** 지운 대화방(세계 안의 휴지통 — D11-W5-1 11장) — GM 쪽은 그 세계의 지운 방 전부 · 참여자는 내가 만들고 내가 지운 방. [되살리기] = 완료한 방으로 */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { useDoor } from "@/lib/data/useDoor";
import { w_room_restore, w_room_trash } from "@/lib/world/data";
import { WT } from "@/lib/world/text";
import { PT } from "@/lib/world/textPlay";
import type { RoomTrashItem } from "@/lib/world/types";
import { useAct } from "../useAct";
import world from "../world.module.css";
import styles from "./play.module.css";

export function RoomTrash({ world: worldId, onClose, onChanged }: { world: string; onClose: () => void; onChanged: () => Promise<void> }) {
  const act = useAct();
  const q = useDoor("w_room_trash", [worldId], () => w_room_trash(worldId), true, true);
  const [busy, setBusy] = useState(false);
  const list: RoomTrashItem[] = q.data?.ok ? q.data.data : [];
  const restore = async (r: RoomTrashItem) => {
    if (busy) return;
    setBusy(true);
    const ok = await act(() => w_room_restore(r.id), PT.roomRestored);
    if (ok) await Promise.all([onChanged(), q.refetch()]);
    setBusy(false);
  };
  return (
    <Dialog open onClose={onClose} title={PT.trashTitle} testId="room-trash" footer={<Button onClick={onClose}>{WT.close}</Button>}>
      <p className={world.small}>{PT.trashNote}</p>
      {q.isLoading ? null : list.length ? (
        <ul className={styles.trash}>
          {list.map((r) => (
            <li key={r.id} data-testid="room-trash-row">
              <span>
                <b>{r.name}</b>
                <small>
                  {PT.trashLeft(r.left)} · {PT.trashBy(r.mine)}
                </small>
              </span>
              <Button disabled={busy} onClick={() => void restore(r)} data-testid="room-restore">
                {PT.roomRestore}
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className={world.small}>{PT.trashNone}</p>
      )}
    </Dialog>
  );
}
