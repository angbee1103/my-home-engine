"use client";
/** 새 대화방 만들기(시안 10-9 newRoom) — 제목 · 읽기 권한 · 목록에서 숨김 · 참여자. 참여자는 내 캐릭터가 한 명은 들어 있어야 하고, GM 쪽은 아무도 없이 먼저 만들 수 있어요 */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { w_places, w_room_make } from "@/lib/world/data";
import { useDoor } from "@/lib/data/useDoor";
import { PLT } from "@/lib/world/textPlace";
import { ROOM_MODES, type RoomMode } from "@/lib/world/keys";
import { ROOM_LIMITS } from "@/lib/world/limits";
import { len } from "@/lib/world/text-clean";
import { WT } from "@/lib/world/text";
import { PT } from "@/lib/world/textPlay";
import type { PlayView } from "@/lib/world/types";
import { useAct } from "../useAct";
import world from "../world.module.css";
import { PickChars } from "./PickChars";
import styles from "./play.module.css";

export function MakeRoom({ v, onClose, onMade }: { v: PlayView; onClose: () => void; onMade: (id: string) => void }) {
  const act = useAct();
  const able = v.chars.filter((c) => !c.gone && c.body !== "dead");
  const list = [...able.filter((c) => c.mine), ...able.filter((c) => !c.mine)];
  const mine = list.filter((c) => c.mine);
  const [name, setName] = useState("");
  const [mode, setMode] = useState<RoomMode>("all");
  const [hidden, setHidden] = useState(false);
  // 내 캐릭터가 하나면 처음부터 골라 둬요
  const [on, setOn] = useState<string[]>(() => (mine.length === 1 && !v.gm ? [mine[0]!.id] : []));
  const [bad, setBad] = useState("");
  const [busy, setBusy] = useState(false);
  // 장소(W5-①) — 내 캐릭터가 지금 있는 장소에만 열어요(GM 쪽은 보이는 장소 어디든) · 장소가 없는 세계는 이 줄이 없어요
  const pq = useDoor("w_places", [v.world.id, null], () => w_places(v.world.id, null), true, true);
  const places = pq.data?.ok && pq.data.data.on ? pq.data.data.open : null;
  const [at, setAt] = useState("");
  const place = places ? (places.find((p) => p.id === at) ?? places.find((p) => p.chars.some((c) => on.includes(c))) ?? places[0] ?? null) : null;

  const go = async () => {
    if (busy) return;
    if (!name.trim() || len(name.trim()) > ROOM_LIMITS.name) return setBad(PT.needName);
    if (!v.gm && !mine.some((c) => on.includes(c.id))) return setBad(PT.needMine);
    if (on.length > ROOM_LIMITS.chars) return setBad(PT.tooMany);
    setBad("");
    setBusy(true);
    let id = "";
    const ok = await act(async () => {
      const r = await w_room_make(v.world.id, { name: name.trim(), mode, hidden: mode === "members" && hidden, chars: on, ...(place ? { place: place.id } : {}) });
      if (r.ok) id = r.data.id;
      return r;
    }, PT.made);
    setBusy(false);
    if (ok) onMade(id);
  };

  return (
    <Dialog
      open
      onClose={onClose}
      keepOnOutside
      title={PT.makeTitle}
      testId="room-make"
      footer={
        <>
          <Button onClick={onClose}>{WT.cancel}</Button>
          <Button tone="solid" disabled={busy} onClick={() => void go()} data-testid="room-make-go">
            {PT.make}
          </Button>
        </>
      }
    >
      <label className={styles.lab}>
        {PT.roomName}
        <input className={world.input} value={name} maxLength={ROOM_LIMITS.name} placeholder={PT.roomNamePh} onChange={(e) => (setName(e.target.value), setBad(""))} data-testid="room-make-name" />
      </label>
      <div className={styles.lab}>
        {PT.readMode}
        <div className={styles.seg} role="group" aria-label={PT.readMode}>
          {ROOM_MODES.map((m) => (
            <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)} data-testid={`room-mode-${m}`}>
              {PT.modePick[m]}
            </button>
          ))}
        </div>
      </div>
      {mode === "members" ? (
        <label className={styles.tick}>
          <input type="checkbox" checked={hidden} onChange={(e) => setHidden(e.target.checked)} data-testid="room-hide" />
          {PT.hide}
        </label>
      ) : null}
      <p className={world.small}>{PT.modeNote[mode === "members" && hidden ? "hidden" : mode]}</p>
      {places ? (
        places.length > 1 ? (
          <label className={styles.lab}>
            {PLT.makePick}
            <select className={world.input} value={place?.id ?? ""} onChange={(e) => setAt(e.target.value)} data-testid="room-make-place">
              {places.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        ) : place ? (
          <p className={world.small} data-testid="room-make-at">
            {PLT.makeAt(place.name)}
          </p>
        ) : (
          <p className={styles.bad}>{PLT.makeNone}</p>
        )
      ) : null}
      <h3 className={styles.sub}>{PT.joinHead(on.length, list.length)}</h3>
      {list.length ? (
        <PickChars
          list={list}
          end={(c) => {
            const is = on.includes(c.id);
            return (
              <Button tone={is ? "solid" : "plain"} aria-pressed={is} aria-label={`${c.name} ${is ? PT.inRoom : PT.outRoom}`} onClick={() => (setOn((a) => (is ? a.filter((x) => x !== c.id) : [...a, c.id])), setBad(""))}>
                {is ? PT.inRoom : PT.outRoom}
              </Button>
            );
          }}
        />
      ) : (
        <p className={world.small}>{PT.noChars}</p>
      )}
      <p className={world.small}>{v.gm ? PT.makeNoteGm : PT.makeNote}</p>
      {places && !v.gm ? <p className={world.small}>{PLT.makeOther}</p> : null}
      {bad ? (
        <p className={styles.bad} role="alert">
          {bad}
        </p>
      ) : null}
    </Dialog>
  );
}
