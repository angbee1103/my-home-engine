"use client";
/** 캐릭터 고르기 목록(새 대화방 · 방 관리가 같이 써요) — 이름으로 찾기 · 쪽 넘기기. 줄 끝의 버튼은 부르는 쪽이 그려요 */
import { useState, type ReactNode } from "react";
import { Pager } from "@/components/common/list/Pager";
import { ROOM_LIMITS, WORLD_FIND } from "@/lib/world/limits";
import { PT } from "@/lib/world/textPlay";
import type { PlayChar } from "@/lib/world/types";
import { Face, FaceButton } from "../char/parts";
import world from "../world.module.css";
import styles from "./play.module.css";

export function PickChars({ list, end, onFace }: { list: PlayChar[]; end: (c: PlayChar) => ReactNode; /** 주면 사진이 눌려요(프로필 창) */ onFace?: (id: string) => void }) {
  const [q, setQ] = useState("");
  const [at, setAt] = useState(1);
  const k = q.trim().toLowerCase();
  const all = k ? list.filter((c) => c.name.toLowerCase().includes(k)) : list;
  const pages = Math.max(1, Math.ceil(all.length / ROOM_LIMITS.pick));
  const page = Math.min(at, pages);
  return (
    <>
      {list.length > ROOM_LIMITS.pick ? (
        <input className={world.input} value={q} maxLength={WORLD_FIND.q} placeholder={PT.findPh} aria-label={PT.find} onChange={(e) => (setQ(e.target.value), setAt(1))} />
      ) : null}
      <ul className={styles.pick}>
        {all.slice((page - 1) * ROOM_LIMITS.pick, page * ROOM_LIMITS.pick).map((c) => (
          <li key={c.id} data-testid="pick-char">
            {onFace && !c.gone ? <FaceButton name={c.name} pic={c.pic} small label={PT.profileOf(c.name)} onOpen={() => onFace(c.id)} /> : <Face name={c.name} pic={c.pic} small />}
            <span>
              <b>{c.name}</b>
              {c.mine || c.body === "dead" ? <small>{[c.mine ? PT.mine : "", c.body === "dead" ? PT.dead : ""].filter(Boolean).join(" · ")}</small> : null}
            </span>
            {end(c)}
          </li>
        ))}
      </ul>
      {!all.length && k ? <p className={world.small}>{PT.findNone}</p> : null}
      <Pager page={page} pages={pages} onGo={setAt} />
    </>
  );
}
