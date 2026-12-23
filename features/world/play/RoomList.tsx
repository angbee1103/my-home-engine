"use client";
/**
 * 대화목록(시안 10-9 왼쪽 · 폰에서는 왼쪽에서 여는 칸) — 최근 글 순. 못 읽는 "참여자만" 방은 번호뿐인 자리 한 줄("비공개 대화방")로 맨 아래.
 * 숨긴 방은 서버가 자리도 안 줘요(있다는 것도 몰라요).
 * 고정한 방은 고정한 차례로 맨 위(나에게만) · 안 읽은 수는 지금 연 방 · 음소거한 방 · 완료한 방에는 없어요.
 */
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/common/Button";
import { Pager } from "@/components/common/list/Pager";
import { useToast } from "@/components/common/toast/ToastProvider";
import { Icon } from "@/components/icons/Icon";
import { useNarrow } from "@/lib/shell/useNarrow";
import { ROOM_LIMITS } from "@/lib/world/limits";
import { PT } from "@/lib/world/textPlay";
import { PLT } from "@/lib/world/textPlace";
import { KT } from "@/lib/world/textCraft";
import { MapPane } from "./MapPane";
import { SysPane, anySys, type SysAt, type SysFac } from "./SysPane";
import type { SysBadge } from "./useSysBadge";
import { RoomTrash } from "./RoomTrash";
import place from "./place.module.css";
import { pinned, unreadText } from "@/lib/world/play";
import type { PlayPrefs, PlayRoom, PlayView } from "@/lib/world/types";
import world from "../world.module.css";
import lines from "./lines.module.css";
import styles from "./play.module.css";

type Props = {
  v: PlayView; now: string; open: boolean; onClose: () => void; onPick: (id: string) => void; onMake: () => void; prefs: PlayPrefs | null; unread: (r: PlayRoom) => number; onPin: (r: PlayRoom, on: boolean) => void;
  /** 지도 탭에서 방을 옮긴 뒤(W5-①) — 화면 자료를 새로 */
  onMoved: () => Promise<void>;
  /** 지도를 새로 받을 때(바뀌면 다시 불러요) */
  mapTick?: string;
  sysTick?: string;
  /** 왼쪽 칸의 탭 — 퀘스트 카드의 [퀘스트창에서 보기]가 시스템 탭을 열어요(W6-②) */
  tab: ListTab; onTab: (t: ListTab) => void;
  /** 시스템 탭의 딱지 · 지금 연 시스템(빈 글 = 목록 — W7-①) · 대화방의 줄을 새로 */
  badge: SysBadge; sysAt: SysAt; onSysAt: (k: SysAt) => void; /** 시설 카드로 연 시설(W7-②) */ sysFac: SysFac; onQuestDone: () => void;
};
export type ListTab = "rooms" | "map" | "sys";

export function RoomList({ v, now, open, onClose, onPick, onMake, prefs, unread, onPin, onMoved, mapTick, sysTick, tab: tab0, onTab, badge, sysAt, onSysAt, sysFac, onQuestDone }: Props) {
  // 왼쪽 칸의 탭(W5-① · 시안 10-13 ltab) — 대화방 · 지도 · 시스템(W6-② — 켠 시스템이 있을 때만)
  const tab = tab0 === "sys" && !anySys(v) ? "rooms" : tab0;
  const setTab = onTab;
  const [trash, setTrash] = useState(false);
  const toast = useToast();
  const narrow = useNarrow();
  const per = narrow ? ROOM_LIMITS.perMobile : ROOM_LIMITS.perPc;
  const rooms = pinned(v.rooms, prefs?.pins ?? []);
  const live = rooms.filter((r) => !r.done_at);
  const done = rooms.filter((r) => r.done_at);
  const rows: (PlayRoom | string)[] = [...live, ...v.slots];
  const [at, setAt] = useState(() => Math.floor(Math.max(0, live.findIndex((r) => r.id === now)) / per) + 1);
  const [dAt, setDAt] = useState(1);
  const [showDone, setShowDone] = useState(() => done.some((r) => r.id === now));
  const pages = Math.max(1, Math.ceil(rows.length / per));
  const page = Math.min(at, pages);
  const dPages = Math.max(1, Math.ceil(done.length / per));
  const dPage = Math.min(dAt, dPages);

  // 폰: 열리면 초점을 칸 안으로 · Esc로 닫아요
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!open) return;
    const back = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    box.current?.querySelector<HTMLElement>("button")?.focus();
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("keydown", esc);
      if (back?.isConnected) back.focus({ preventScroll: true });
    };
  }, [open, onClose]);

  const row = (r: PlayRoom) => {
    const pin = prefs?.pins.includes(r.id) ?? false;
    const mute = prefs?.mutes.includes(r.id) ?? false;
    const n = r.id === now || mute || r.done_at ? 0 : unread(r);
    const sub = PT.roomSub({ done: !!r.done_at, members: r.mode === "members", hidden: r.hidden, n: r.chars.length, here: r.id === now });
    return (
      <li key={r.id} className={lines.rmRow}>
        <button type="button" className={styles.rm} data-k="rm" aria-pressed={r.id === now} onClick={() => onPick(r.id)} data-testid="room">
          <span>
            <b>{r.name}</b>
            <small>
              {pin ? PT.pinnedSub : ""}
              {sub}
              {mute ? ` · ${PT.mutedSub}` : ""}
            </small>
          </span>
          {n ? (
            <i className={lines.badge} aria-label={PT.unread(unreadText(n))} data-testid="unread">
              {unreadText(n)}
            </i>
          ) : null}
        </button>
        {prefs ? (
          <button type="button" className={`${styles.ib} ${lines.pin}`} aria-pressed={pin} aria-label={pin ? PT.unpin(r.name) : PT.pin(r.name)} title={pin ? PT.unpin(r.name) : PT.pin(r.name)} onClick={() => onPin(r, !pin)} data-testid="room-pin">
            <Icon name={pin ? "pinFilled" : "pin"} size={16} />
          </button>
        ) : null}
      </li>
    );
  };
  return (
    <>
      <div className={styles.shade} data-open={open ? "1" : undefined} onClick={onClose} aria-hidden="true" />
      <aside ref={box} className={`${styles.fr} ${styles.rooms}`} data-k="fr" data-open={open ? "1" : undefined} aria-label={PT.rooms} data-testid="room-list">
        <div className={styles.ph} data-k="ph">
          <span>{tab === "rooms" ? PT.rooms : PLT.tabs[tab]}</span>
          <button type="button" className={`${styles.ib} ${styles.phone}`} aria-label="닫기" onClick={onClose}>
            <Icon name="close" size={18} />
          </button>
        </div>
        <div className={place.tabs} role="tablist" aria-label={PLT.tabList} data-k="ltabs">
          {(["rooms", "map", ...(anySys(v) ? (["sys"] as const) : [])] as const).map((t) => (
            <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)} data-testid={`play-ltab-${t}`}>
              {PLT.tabs[t]}
              {t === "sys" && badge.all ? <i className={lines.badge} aria-label={KT.sys.all(badge.all)} data-testid="sys-badge">{badge.all}</i> : null}
            </button>
          ))}
        </div>
        {tab === "map" ? <MapPane v={v} room={v.rooms.find((r) => r.id === now) ?? null} onPick={onPick} onMoved={onMoved} tick={mapTick} /> : null}
        {tab === "sys" ? <SysPane v={v} room={v.rooms.find((r) => r.id === now) ?? null} tick={sysTick ?? ""} onDone={onQuestDone} at={sysAt} onAt={onSysAt} fac={sysFac} badge={badge} /> : null}
        <div className={styles.lk} hidden={tab !== "rooms"}>
          {rows.length ? (
            <ul>
              {rows.slice((page - 1) * per, page * per).map((r) =>
                typeof r === "string" ? (
                  <li key={r}>
                    <button type="button" className={`${styles.rm} ${styles.locked}`} data-k="rm" onClick={() => toast.show(PT.lockedTap)} data-testid="room-locked">
                      <b>
                        <Icon name="lock" size={14} /> {PT.locked}
                      </b>
                      <small>{PT.lockedSub}</small>
                    </button>
                  </li>
                ) : (
                  row(r)
                ),
              )}
            </ul>
          ) : (
            <p className={world.small}>{PT.noRooms}</p>
          )}
          <Pager page={page} pages={pages} onGo={setAt} />
          {done.length ? (
            <>
              <button type="button" className={styles.more} aria-expanded={showDone} onClick={() => setShowDone((x) => !x)} data-testid="rooms-done">
                {PT.doneRooms(done.length)} <Icon name={showDone ? "chevronUp" : "chevronDown"} size={14} />
              </button>
              {showDone ? (
                <>
                  <ul>{done.slice((dPage - 1) * per, dPage * per).map(row)}</ul>
                  <Pager page={dPage} pages={dPages} onGo={setDAt} />
                </>
              ) : null}
            </>
          ) : null}
        </div>
        {(v.create || v.gm) && tab === "rooms" ? (
          <div className={styles.pad}>
            {v.create ? (
              <Button data-k="btn" onClick={onMake} data-testid="room-new">
                {PT.newRoom}
              </Button>
            ) : null}
            <button type="button" className={styles.more} onClick={() => setTrash(true)} data-testid="rooms-trash">
              {PT.trashOpen}
            </button>
          </div>
        ) : null}
        {trash ? <RoomTrash world={v.world.id} onClose={() => setTrash(false)} onChanged={onMoved} /> : null}
      </aside>
    </>
  );
}
