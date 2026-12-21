"use client";
/** 방 관리(시안 10-9 mgr) — 이름 · 참여자 넣고 빼기 · 완료 / 다시 열기 · 지우기(휴지통 — D11-W5-1 11장). 바꿀 수 있는 사람은 GM 쪽과 방을 만든 사람(GM이 만든 방은 GM 쪽만) — 그 밖에는 누가 있는지만 봐요 */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import type { Result } from "@/lib/data/types";
import { w_room_chars, w_room_delete, w_room_done, w_room_name } from "@/lib/world/data";
import { ROOM_LIMITS } from "@/lib/world/limits";
import { len } from "@/lib/world/text-clean";
import { WT } from "@/lib/world/text";
import { PT } from "@/lib/world/textPlay";
import type { PlayChar, PlayRoom, PlayView } from "@/lib/world/types";
import { useAct } from "../useAct";
import world from "../world.module.css";
import { PickChars } from "./PickChars";
import styles from "./play.module.css";

export function RoomManager({ v, room, onFace, onClose, onChanged }: { v: PlayView; room: PlayRoom; onFace: (id: string) => void; onClose: () => void; onChanged: () => Promise<void> }) {
  const act = useAct();
  const [name, setName] = useState(room.name);
  const [ask, setAsk] = useState(false);
  const [askDel, setAskDel] = useState(false);
  const [bad, setBad] = useState("");
  const [busy, setBusy] = useState(false);
  const can = room.manage;
  const M = PT.mgrNote;
  const note = can ? (v.gm ? M.gm : M.mine) : v.world.status === "done" ? M.world : !v.joined ? M.watch : room.by_gm ? M.gmRoom : M.other;
  const here = room.chars.flatMap((id) => v.chars.filter((c) => c.id === id));
  const rest = v.chars.filter((c) => !c.gone && c.body !== "dead" && !room.chars.includes(c.id));
  const edit = can && !room.done_at;

  const run = async <T,>(job: () => Promise<Result<T>>, done: string) => {
    if (busy) return false;
    setBusy(true);
    setBad("");
    const ok = await act(job, done);
    if (ok) await onChanged();
    setBusy(false);
    return ok;
  };
  const rename = () => {
    const n = name.trim();
    if (!n || len(n) > ROOM_LIMITS.name) return setBad(PT.needName);
    void run(() => w_room_name(room.id, n), PT.renamed);
  };
  const move = (c: PlayChar, put: boolean) => {
    if (!put && !v.gm && c.mine && here.filter((x) => x.mine).length === 1) return setBad(PT.needMine);
    if (put && room.chars.length >= ROOM_LIMITS.chars) return setBad(PT.tooMany);
    void run(() => w_room_chars(room.id, put ? { add: [c.id], remove: [] } : { add: [], remove: [c.id] }), put ? PT.putDone(c.name) : PT.takeDone(c.name));
  };
  const finish = async (done: boolean) => {
    setAsk(false);
    if (await run(() => w_room_done(room.id, done), done ? PT.finished : PT.reopened)) onClose();
  };
  const remove = async () => {
    setAskDel(false);
    if (await run(() => w_room_delete(room.id), PT.roomDeleted)) onClose();
  };

  return (
    <Dialog open onClose={onClose} title={PT.mgrTitle(room.name)} testId="room-mgr" footer={<Button onClick={onClose}>{WT.close}</Button>}>
      <p className={world.small}>
        {PT.by(room.by, room.by_gm)} · {PT.mode[room.mode]} · {room.done_at ? PT.state.done : PT.state.on}
      </p>
      <p className={world.small}>{note}</p>
      {can ? (
        <div className={styles.lab}>
          <label htmlFor="room-mgr-name">{PT.roomName}</label>
          <div className={styles.rowIn}>
            <input id="room-mgr-name" className={world.input} value={name} maxLength={ROOM_LIMITS.name} onChange={(e) => setName(e.target.value)} data-testid="mgr-name" />
            <Button disabled={busy || name.trim() === room.name} onClick={rename} data-testid="mgr-rename">
              {PT.rename}
            </Button>
          </div>
        </div>
      ) : null}
      <h3 className={styles.sub}>{edit ? PT.peopleHead(here.length) : PT.peopleRead(here.length)}</h3>
      <PickChars
        onFace={onFace}
        list={edit ? [...here, ...rest] : here}
        end={(c) => {
          if (!edit) return null;
          const is = room.chars.includes(c.id);
          return (
            <Button disabled={busy} aria-label={`${c.name} ${is ? PT.take : PT.put}`} onClick={() => move(c, !is)}>
              {is ? PT.take : PT.put}
            </Button>
          );
        }}
      />
      {bad ? (
        <p className={styles.bad} role="alert">
          {bad}
        </p>
      ) : null}
      {can ? (
        <div className={styles.finish}>
          <h3 className={styles.sub}>{PT.finishHead}</h3>
          <p className={world.small}>{room.done_at ? PT.doneNote : ask ? PT.finishAsk : PT.finishNote}</p>
          <div className={world.btns}>
            {room.done_at ? (
              <Button disabled={busy} onClick={() => void finish(false)} data-testid="mgr-reopen">
                {PT.reopen}
              </Button>
            ) : ask ? (
              <>
                <Button onClick={() => setAsk(false)}>{WT.cancel}</Button>
                <Button tone="solid" disabled={busy} onClick={() => void finish(true)} data-testid="mgr-done-yes">
                  {PT.finishYes}
                </Button>
              </>
            ) : (
              <Button disabled={busy} onClick={() => setAsk(true)} data-testid="mgr-done">
                {PT.finish}
              </Button>
            )}
          </div>
        </div>
      ) : null}
      {can ? (
        <div className={styles.finish}>
          <h3 className={styles.sub}>{PT.roomDelHead}</h3>
          <p className={world.small}>{askDel ? PT.roomDelAsk(room.name) : PT.roomDelNote}</p>
          <div className={world.btns}>
            {askDel ? (
              <>
                <Button onClick={() => setAskDel(false)}>{WT.cancel}</Button>
                <Button tone="solid" disabled={busy} onClick={() => void remove()} data-testid="mgr-del-yes">
                  {PT.roomDelYes}
                </Button>
              </>
            ) : (
              <Button disabled={busy} onClick={() => setAskDel(true)} data-testid="mgr-del">
                {PT.roomDel}
              </Button>
            )}
          </div>
        </div>
      ) : null}
    </Dialog>
  );
}
