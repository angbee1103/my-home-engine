"use client";
/**
 * 세계 설정 › 시스템 › 전투 · 회복 · 판정의 전투 크리티컬(W8-① · 시안 World-Set "전투" "회복" "전투 크리티컬" · D11 2장 ① · D11-W8-1). 저장을 눌러야 돼요(다른 칸과 같은 저장 줄).
 * - 전투: 전투 중 아이템 · 공격과 방어 스탯 · 턴 제한시간 · 시간 안에 안 내면 · 전멸하면(정한 장소에서 깨어남이면 그 장소와 체력) · 결과 줄. 펫 참여(W8-①-나).
 * - 회복: 켠 상태마다 누가 · 언제 · 회복 스탯 · 단계 주사위(1 ~ 5단계). "페어만"은 W8-③-가부터.
 */
import { useState } from "react";
import { Toggle } from "@/features/admin/home/parts";
import { useDoor } from "@/lib/data/useDoor";
import { B_LOG, CR_EFF, CR_HOW, HEAL_WHERE, HEAL_WHO, MISS, WIPE, type CombatSet, type HealBar } from "@/lib/world/battleSet";
import { w_places } from "@/lib/world/data";
import { BARS, type BarKey } from "@/lib/world/keys";
import { BATTLE, HEAL } from "@/lib/world/limits";
import { FT } from "@/lib/world/textBattle";
import type { WorldDetail } from "@/lib/world/types";
import { PRT } from "@/lib/world/textPair";
import { PickName } from "../PickName";
import styles from "../world.module.css";
import { Segs, Step } from "./parts";
import set from "./set.module.css";
import type { WorldDraft } from "./useWorldDraft";

const S = FT.set;
const segs = <K extends string>(keys: readonly K[], names: Record<K, string>) => keys.map((k) => [k, names[k]] as const);

export function BattleSub({ dr, d }: { dr: WorldDraft; d: WorldDetail }) {
  const { now: f, set: put, errors } = dr;
  const x = f.combatSet;
  const up = (o: Partial<CombatSet>) => put({ combatSet: { ...x, ...o } });
  const spots = useDoor("w_places", [d.id, null], () => w_places(d.id, null), x.wipe === "faint", true);
  const places = spots.data?.ok && spots.data.data.on ? spots.data.data.open : [];
  // 비워 두면 늘 첫 주스탯(주스탯을 바꿔도 따라가요)
  const stats = [{ id: "", n: S.first(f.stats[0]?.n ?? "") }, ...f.stats.slice(1).map((s) => ({ id: s.id, n: s.n }))];
  const stat = (v: string) => (f.stats.slice(1).some((s) => s.id === v) ? v : "");
  const fleeNow = f.traits.some((t) => t.id === x.flee) ? x.flee : stat(x.flee);
  return (
    <>
      {!f.sys.battle ? <p className={styles.small}>{S.off}</p> : null}
      {!f.bars.hp.on ? <p className={styles.small}>{S.hpOff}</p> : null}
      <Toggle on={x.item} label={S.item[0]} sub={S.item[1]} onChange={(item) => up({ item })} testId="set-battle-item" />
      <Toggle on={x.pet} label={S.pet[0]} sub={f.sys.pet ? S.pet[1] : S.petOff} onChange={(pet) => up({ pet })} testId="set-battle-pet" />
      <p className={set.lab}>{S.atk}</p>
      <PickName label={S.atk} value={stat(x.atk)} options={stats} onPick={(atk) => up({ atk })} testId="set-battle-atk" />
      <p className={set.lab}>{S.def}</p>
      <PickName label={S.def} value={stat(x.def)} options={stats} onPick={(def) => up({ def })} testId="set-battle-def" />
      <p className={set.lab}>{S.flee}</p>
      <PickName label={S.flee} value={fleeNow} options={[...stats, ...f.traits.map((t) => ({ id: t.id, n: S.trait(t.n) }))]} onPick={(flee) => up({ flee })} testId="set-battle-flee" />
      <p className={styles.small}>{S.fleeNote}</p>
      <Step label={S.turn} value={x.turn} min={BATTLE.turn.min} max={BATTLE.turn.max} unit={S.min} onChange={(turn) => up({ turn })} testId="set-battle-turn" />
      <p className={set.lab}>{S.miss}</p>
      <Segs label={S.miss} items={segs(MISS, S.missOf)} value={x.miss} onPick={(miss) => up({ miss })} testId="set-battle-miss" />
      <p className={set.lab}>{S.wipe}</p>
      <Segs label={S.wipe} items={segs(WIPE, S.wipeOf)} value={x.wipe} onPick={(wipe) => up({ wipe })} testId="set-battle-wipe" />
      <p className={styles.small}>{S.wipeNote}</p>
      {x.wipe === "faint" ? (
        <>
          <p className={set.lab}>{S.wipeTo}</p>
          <PickName label={S.wipeTo} value={x.wipeTo} options={places.map((p) => ({ id: p.id, n: p.name }))} onPick={(wipeTo) => up({ wipeTo })} testId="set-battle-to" />
          {!places.length && !spots.isPending ? <p className={styles.small}>{S.wipeNone}</p> : null}
          <Step label={S.wipeHp} value={x.wipeHp} min={BATTLE.wake.min} max={BATTLE.wake.max} unit="" onChange={(wipeHp) => up({ wipeHp })} testId="set-battle-hp" />
        </>
      ) : null}
      <p className={set.lab}>{S.log}</p>
      <Segs label={S.log} items={segs(B_LOG, S.logOf)} value={x.log} onPick={(log) => up({ log })} testId="set-battle-log" />
      {errors.combatSet ? (
        <p className={styles.err} data-testid="set-battle-err">
          {errors.combatSet}
        </p>
      ) : null}
    </>
  );
}

/** 판정 · 주사위 › 대성공 · 협동 안의 〈전투 크리티컬〉 */
export function CritBattle({ dr }: { dr: WorldDraft }) {
  const { now: f, set: put } = dr;
  const x = f.combatSet;
  const up = (o: Partial<CombatSet>) => put({ combatSet: { ...x, ...o } });
  return (
    <>
      <h4 className={set.lab}>{S.crit}</h4>
      <p className={styles.small}>{S.critNote}</p>
      <Segs label={S.crHow} items={segs(CR_HOW, S.crHowOf)} value={x.crHow} onPick={(crHow) => up({ crHow })} testId="set-crit-how" />
      {x.crHow !== "range" ? <Step label={S.crPct} value={x.crPct} min={BATTLE.pct.min} max={BATTLE.pct.max} unit="%" onChange={(crPct) => up({ crPct })} testId="set-crit-pct" /> : null}
      <p className={set.lab}>{S.crEff}</p>
      <Segs label={S.crEff} items={segs(CR_EFF, S.crEffOf)} value={x.crEff} onPick={(crEff) => up({ crEff })} testId="set-crit-eff" />
    </>
  );
}

export function HealSub({ dr }: { dr: WorldDraft }) {
  const { now: f, set: put, errors } = dr;
  const on = BARS.filter((k) => f.bars[k].on);
  const [cur, setCur] = useState<BarKey>("hp");
  const k = on.includes(cur) ? cur : on[0];
  if (!k) return <p className={styles.small}>{S.noBars}</p>;
  const x = f.healSet[k];
  const up = (o: Partial<HealBar>) => put({ healSet: { ...f.healSet, [k]: { ...x, ...o } } });
  const stats = [...f.stats.map((s) => ({ id: s.id, n: s.n })), ...f.traits.map((t) => ({ id: t.id, n: S.trait(t.n) }))];
  const resize = (n: number) => up({ dice: Array.from({ length: n }, (_, i) => x.dice[i] ?? x.dice[x.dice.length - 1] ?? HEAL.list[1]) });
  return (
    <>
      {!f.sys.heal ? <p className={styles.small}>{S.off}</p> : null}
      <Segs label={S.which} items={on.map((b) => [b, f.bars[b].n] as const)} value={k} onPick={setCur} testId="set-heal-bar" />
      <p className={set.lab}>{S.healOn(f.bars[k].n)}</p>
      <Segs label={S.healOn(f.bars[k].n)} items={segs(HEAL_WHO, S.whoOf)} value={x.who} onPick={(who) => up({ who })} testId="set-heal-who" />
      {x.who === "pair" ? <p className={styles.small}>{f.sys.pair ? PRT.set.healPair : PRT.set.healOff}</p> : null}
      {x.who !== "off" ? (
        <>
          <p className={set.lab}>{S.where}</p>
          <Segs label={S.where} items={segs(HEAL_WHERE, S.whereOf)} value={x.where} onPick={(where) => up({ where })} testId="set-heal-where" />
          {/* 없어진 스탯이면 첫 주스탯으로 셈해요 — 고르기에도 그대로 */}
          <p className={set.lab}>{S.stat}</p>
          <PickName label={S.stat} value={stats.some((s) => s.id === x.stat) ? x.stat : (stats[0]?.id ?? "")} options={stats} onPick={(stat) => up({ stat })} testId="set-heal-stat" />
          <Step label={S.stages} value={x.dice.length} min={HEAL.dice.min} max={HEAL.dice.max} unit={S.stage} onChange={resize} testId="set-heal-n" />
          {x.dice.map((v, i) => (
            <div key={i}>
              <p className={set.lab}>{S.dice(i + 1)}</p>
              <PickName label={S.dice(i + 1)} value={v} options={HEAL.list.map((o) => ({ id: o, n: o }))} onPick={(o) => up({ dice: x.dice.map((y, j) => (j === i ? o : y)) })} testId={`set-heal-d${i + 1}`} />
            </div>
          ))}
          <p className={styles.small}>{S.healNote(f.bars[k].n, k === "pol")}</p>
        </>
      ) : null}
      {errors.healSet ? <p className={styles.err}>{errors.healSet}</p> : null}
    </>
  );
}
