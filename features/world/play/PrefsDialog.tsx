"use client";
/** 이 세계의 알림(시안 10-5 "내 정보 · 알림 설정"의 알림 종류 · 대화방 음소거 탭) — 누르면 바로 저장돼요. 받는 방법 · 방해 금지 시간은 홈의 알림 설정 하나로 같이 써요 */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { Pager } from "@/components/common/list/Pager";
import { openNotifySettings } from "@/features/notify/notifyUi";
import { W_NOTIFY } from "@/lib/world/keys";
import { ROOM_LIMITS } from "@/lib/world/limits";
import { WT } from "@/lib/world/text";
import { PT } from "@/lib/world/textPlay";
import { ST } from "@/lib/world/textSet";
import type { PlayPrefs, PlayView, PrefPatch } from "@/lib/world/types";
import world from "../world.module.css";
import lines from "./lines.module.css";
import styles from "./play.module.css";

type Props = { v: PlayView; prefs: PlayPrefs; onClose: () => void; onSet: (p: PrefPatch) => void; /** 라이트 / 다크(폰에서만 여기에 — W9-①) */ tint: { dark: boolean; set: (on: boolean) => void } | null };

export function PrefsDialog({ v, prefs, onClose, onSet, tint }: Props) {
  const [at, setAt] = useState(1);
  const mine = new Set(v.chars.filter((c) => c.mine).map((c) => c.id));
  const rooms = v.rooms.filter((r) => !r.done_at && r.chars.some((c) => mine.has(c)));
  const per = ROOM_LIMITS.pick;
  const pages = Math.max(1, Math.ceil(rooms.length / per));
  const page = Math.min(at, pages);
  const row = (key: string, name: string, sub: string, on: boolean, words: readonly [string, string], set: (on: boolean) => void) => (
    <li key={key} className={lines.pref} data-testid={`pref-${key}`}>
      <span>
        <b>{name}</b>
        {sub ? <small>{sub}</small> : null}
      </span>
      <div className={styles.seg} data-k="seg" role="group" aria-label={name}>
        <button type="button" aria-pressed={on} onClick={() => !on && set(true)}>
          {words[0]}
        </button>
        <button type="button" aria-pressed={!on} onClick={() => on && set(false)}>
          {words[1]}
        </button>
      </div>
    </li>
  );
  const onOff = [PT.on, PT.off] as const;
  return (
    <Dialog open onClose={onClose} title={PT.prefs} testId="world-prefs" footer={<Button onClick={onClose}>{WT.close}</Button>}>
      {tint ? <ul className={lines.prefs}>{row("tint", ST.tint.pref, ST.tint.prefSub, tint.dark, [ST.tint.dark, ST.tint.light], tint.set)}</ul> : null}
      <p className={world.small}>{PT.prefsNote}</p>
      <h3 className={styles.sub}>{PT.prefsHead}</h3>
      <ul className={lines.prefs}>
        {W_NOTIFY.filter((k) => k !== "w_ask" || v.gm).map((k) => row(k, PT.prefsKinds[k][0], PT.prefsKinds[k][1], prefs.kinds[k], onOff, (on) => onSet({ kind: { key: k, on } })))}
        {row("called", PT.prefsOnly[0], PT.prefsOnly[1], prefs.called_only, onOff, (on) => onSet({ called_only: on }))}
      </ul>
      <h3 className={styles.sub}>{PT.prefsRooms}</h3>
      <p className={world.small}>{rooms.length ? PT.prefsRoomsNote : PT.prefsNoRooms}</p>
      <ul className={lines.prefs}>
        {rooms.slice((page - 1) * per, page * per).map((r) => row(r.id, r.name, "", !prefs.mutes.includes(r.id), [PT.muteOff, PT.muteOn], (on) => onSet({ mute: { room: r.id, on: !on } })))}
      </ul>
      <Pager page={page} pages={pages} onGo={setAt} />
      <p className={world.small}>{PT.prefsHome}</p>
      <Button
        onClick={() => {
          onClose();
          openNotifySettings("how");
        }}
      >
        {PT.prefsHomeGo}
      </Button>
    </Dialog>
  );
}
