"use client";
/**
 * 시스템 탭(W6-② · W7-① · 시안 10-15/16) — 켠 시스템의 목록(딱지) → 누르면 그 시스템의 창 · 위에 [←]. PC는 왼쪽 칸의 셋째 탭 · 폰은 아래 넷째 탭.
 * 켠 것이 하나뿐이면 목록 없이 바로 그 창이에요. 아직 만들지 않은 시스템은 목록에 안 나와요.
 */
import { Icon } from "@/components/icons/Icon";
import { KT } from "@/lib/world/textCraft";
import type { PlayRoom, PlayView } from "@/lib/world/types";
import { BasePane } from "./BasePane";
import { BondPane } from "./BondPane";
import { CraftPane } from "./CraftPane";
import { DexPane } from "./DexPane";
import { FarmPane } from "./FarmPane";
import { GrowthPane } from "./GrowthPane";
import { LetterPane } from "./LetterPane";
import { PetPane } from "./PetPane";
import { QuestPane } from "./QuestPane";
import { StorePane } from "./StorePane";
import play from "./play.module.css";
import styles from "./quest.module.css";
import type { SysBadge } from "./useSysBadge";

const T = KT.sys;
const SYS = ["quest", "craft", "farm", "base", "storage", "letter", "bond", "pet", "growth", "dex"] as const;
export type SysAt = (typeof SYS)[number] | "";
/** 시설 카드로 열었을 때의 그 시설(제작창은 그 시설의 것만 · 거점창은 펼친 채 — W7-②) */
export type SysFac = { id: string; n: string } | null;
export const anySys = (v: PlayView): boolean => SYS.some((k) => v.panes[k]);

/** 목록의 딱지 — 거점 · 공동 창고 · 성장 · 도감 · 펫 · 유대 · 스킬에는 없어요 */
const markOf = (k: (typeof SYS)[number], b: SysBadge): string => (k === "base" || k === "storage" || k === "growth" || k === "dex" || k === "pet" || k === "bond" || !b[k] ? "" : T.badge[k](b[k]));
type Props = { v: PlayView; room: PlayRoom | null; /** 새로 받을 때(대화 아닌 줄이 오면 바뀌어요) */ tick: string; /** 대화방의 줄을 새로 */ onDone: () => void; at: SysAt; onAt: (k: SysAt) => void; fac: SysFac; badge: SysBadge };

export function SysPane({ v, room, tick, onDone, at, onAt, fac, badge }: Props) {
  const on = SYS.filter((k) => v.panes[k]);
  const now: SysAt = at && v.panes[at] ? at : on.length === 1 ? on[0]! : "";
  if (!now)
    return (
      <div className={`${play.sc} ${styles.pane}`} data-k="sc" data-testid="sys-list">
        <h3 data-k="sub">{T.title}</h3>
        <ul className={styles.list} aria-label={T.list}>
          {on.map((k) => (
            <li key={k} className={styles.it} data-k="qit" data-ready={markOf(k, badge) ? "1" : undefined}>
              <button type="button" className={styles.head} onClick={() => onAt(k)} data-testid={`sys-go-${k}`}>
                <span>
                  <b>{T.name[k]}</b>
                  <small>{T.desc[k]}</small>
                </span>
                <span className={styles.mark}>
                  {markOf(k, badge) ? <span data-testid={`sys-mark-${k}`}>{markOf(k, badge)}</span> : null}
                  <Icon name="chevronRight" size={14} />
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    );
  return (
    <>
      {on.length > 1 ? (
        <button type="button" className={styles.back} onClick={() => onAt("")} data-testid="sys-back">
          <Icon name="arrowLeft" size={16} /> {T.back}
        </button>
      ) : null}
      {now === "quest" ? (
        <QuestPane v={v} room={room} tick={tick} onDone={onDone} />
      ) : now === "craft" ? (
        <CraftPane key={fac?.id ?? ""} v={v} room={room} tick={tick} onDone={onDone} fac={fac} />
      ) : now === "farm" ? (
        <FarmPane v={v} room={room} tick={tick} onDone={onDone} />
      ) : now === "base" ? (
        <BasePane v={v} room={room} tick={tick} onDone={onDone} fac={fac?.id ?? ""} />
      ) : now === "storage" ? (
        <StorePane v={v} room={room} tick={tick} onDone={onDone} />
      ) : now === "letter" ? (
        <LetterPane v={v} room={room} tick={tick} onDone={onDone} />
      ) : now === "bond" ? (
        <BondPane v={v} room={room} tick={tick} onDone={onDone} />
      ) : now === "pet" ? (
        <PetPane v={v} room={room} tick={tick} onDone={onDone} />
      ) : now === "dex" ? (
        <DexPane v={v} room={room} tick={tick} onDone={onDone} />
      ) : (
        <GrowthPane v={v} room={room} tick={tick} onDone={onDone} />
      )}
    </>
  );
}
