"use client";
/**
 * 상태 칸(시안 10-9 오른쪽 · 폰의 "상태" 탭) — 고른 캐릭터의 얼굴 · 막대 · 스탯 · 특성 · 걸린 것 · 장비칸 · 가방, 그 아래 멤버 목록.
 * 위 탭은 **내 캐릭터만**(GM도 — 확정 2026-12-18). 남의 캐릭터는 목록에서 골라요. 사진을 누르면 프로필 창이에요.
 * 올라간 스탯과 버프 · 너프의 수치는 모두가 보고, 가방 · 돈은 주인과 GM 쪽에게만 와요(useBag).
 */
import { useEffect, useRef, useState } from "react";
import { firstShown } from "@/lib/world/bagView";
import { RULE_LIMITS } from "@/lib/world/limits";
import { PT } from "@/lib/world/textPlay";
import { LV } from "@/lib/world/textPet";
import { signed } from "@/lib/world/textEffect";
import type { PlayChar, FaceNews, PlayRoom, PlayView } from "@/lib/world/types";
import { FaceButton } from "../char/parts";
import world from "../world.module.css";
import { Bag, Effects, Gear } from "./BagPane";
import { Gauges } from "./Gauges";
import { LabBox } from "./LabBox";
import { Members } from "./Members";
import bagCss from "./bag.module.css";
import styles from "./play.module.css";
import { useBag } from "./useBag";
import { ActBox } from "./ActBox";
import { AilBox, ReviveBox } from "./AilBox";
import { BodyBox } from "./BodyBox";
import { useGmOn } from "./gmMode";
import { useNow } from "./useNow";

type Props = {
  v: PlayView; room: PlayRoom | null;
  /** 캐릭터마다 "겉이 바뀌었다"는 소식을 센 수 */
  turns: Readonly<Record<string, number>>;
  /** 화면의 자료를 새로 받은 수 */
  round: number;
  onNews: (n: FaceNews[]) => void; reload: () => Promise<void>; onFace: (id: string) => void;
  /** 페어를 맺는 내 캐릭터 · 위에서 보고 있는 내 캐릭터가 바뀌면 알려요 */
  pairMe: PlayChar | null; onMine: (id: string) => void;
};
export function StatusPane({ v, room, turns, round, onNews, reload, onFace, pairMe, onMine }: Props) {
  const now = useNow();
  const [at, setAt] = useState("");
  const [page, setPage] = useState(1);
  const [pick, setPick] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const c = v.chars.find((x) => x.id === at && !x.gone) ?? firstShown(v, room);
  const mine = v.chars.filter((x) => x.mine && !x.gone);
  const myAt = c?.mine ? c.id : "";
  useEffect(() => {
    if (myAt) onMine(myAt);
  }, [myAt, onMine]);
  // 남의 가방 · 연습 단추는 GM 모드에서만(D11-W5-3 14장 — 캐릭터 모드면 참여자처럼)
  const gmOn = useGmOn(v.gm);
  const see = !!c && (c.mine || gmOn);
  const api = useBag(c?.id ?? "", see, round + (c ? (turns[c.id] ?? 0) : 0), onNews);
  const bag = api.bag?.char === c?.id ? api.bag : null;
  const trait = (id: string) => c?.face.traits[id] ?? c?.traits[id] ?? 0;
  const up = v.rules.traits.filter((t) => trait(t.id) > RULE_LIMITS.trait.min);
  const dead = v.joined && !v.chars.some((x) => x.mine && x.body !== "dead");
  const turnTo = (id: string) => {
    setAt(id);
    setPage(1);
    setPick("");
    box.current?.scrollTo({ top: 0 });
  };
  return (
    <aside className={`${styles.fr} ${styles.status}`} data-k="fr" aria-label={PT.status} data-testid="status">
      <div className={styles.ph} data-k="ph">
        <span>{PT.status}</span>
      </div>
      {!v.gm && (dead || !v.joined) ? <p className={styles.note}>{dead ? PT.statusNote.dead : PT.statusNote.watch}</p> : null}
      {/* 내 캐릭터가 하나면 탭이 없어요 — 남의 상태를 보는 동안에만 돌아올 길로 보여요 */}
      {mine.length > 1 || (mine.length === 1 && c && !c.mine) ? (
        <div className={styles.people} data-k="seg" role="group" aria-label={PT.mineTabs} data-testid="my-chars">
          {mine.map((x) => (
            <button key={x.id} type="button" aria-pressed={x.id === c?.id} onClick={() => turnTo(x.id)}>
              {x.name}
            </button>
          ))}
        </div>
      ) : null}
      {c ? (
        <div ref={box} className={styles.sc} data-k="sc">
          <div className={styles.who} data-k="who">
            <FaceButton name={c.name} pic={c.pic} label={PT.profileOf(c.name)} onOpen={() => onFace(c.id)} />
            <h2>{c.name}</h2>
            {PT.bodyTag[c.body] ? <span className={styles.tag}>{PT.bodyTag[c.body]}</span> : null}
          </div>
          <ReviveBox v={v} room={room} c={c} gm={gmOn} onDone={() => void reload()} />
          <Gauges key={c.id} v={v} c={c} />
          <BodyBox c={c} men={v.rules.bars.men.n} now={now} />
          <AilBox c={c} bag={see ? bag : null} now={now} />
          {see && bag?.pet ? (
            <p className={bagCss.petRow} data-low={bag.pet.low ? "1" : undefined} data-testid="pet-row">
              {LV.title} · {LV.mine(bag.pet.n, bag.pet.hp, bag.pet.max)}
              {bag.pet.low ? ` · ${LV.low}` : ""}
            </p>
          ) : null}
          <h3 data-k="sub">{PT.stats}</h3>
          <ul className={styles.stg} data-k="stg" data-testid="stats">
            {v.rules.stats.map((s) => {
              const base = c.stats[s.id] ?? 0;
              const val = c.face.stats[s.id] ?? base;
              return (
                <li key={s.id}>
                  <b>{val}</b>
                  <span>{s.n}</span>
                  {val !== base ? <small data-up={val > base ? "1" : "0"}>{signed(val - base)}</small> : null}
                </li>
              );
            })}
          </ul>
          {up.length ? (
            <>
              <h3 data-k="sub">{PT.traits}</h3>
              <ul className={styles.chips} data-k="chips">
                {up.map((t) => (
                  <li key={t.id}>
                    {t.n} {trait(t.id)}
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          <ActBox bag={see ? bag : null} />
          <Effects v={v} c={c} now={now} />
          <Gear v={v} c={c} room={room} api={{ ...api, bag }} now={now} />
          {see ? <Bag v={v} c={c} room={room} api={{ ...api, bag }} now={now} page={page} onPage={setPage} pick={pick} onPick={setPick} onNews={onNews} /> : null}
          <Members v={v} room={room} now={c.id} me={pairMe} onPick={turnTo} onFace={onFace} reload={reload} />
          {v.lab && gmOn && room?.chars.includes(c.id) && !room.done_at && v.world.status !== "done" ? <LabBox world={v.world.id} room={room} c={c} onDone={reload} /> : null}
        </div>
      ) : (
        <p className={`${world.small} ${styles.sc}`}>{PT.noOne}</p>
      )}
    </aside>
  );
}
