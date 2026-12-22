"use client";
/**
 * 세계 설정 › 시스템 › 제작 · 키우기(W7-① · 시안 World-Set "제작" · "키우기" · D11-W7-1 3장 · 4장).
 * - 제작: 등급 없음 / 있음 · 등급 수(2 ~ 5)와 이름 · 정하는 법(확률표 = 합 100% / 점수 구간 = 위로 갈수록 큼). 안 맞으면 저장이 막히고 까닭이 떠요(서버도 같은 검사).
 * - 키우기: 작물 · 가축의 기본 칸 수.
 * 저장을 눌러야 돼요(다른 칸과 같은 저장 줄).
 */
import { CRAFT_HOW, resizeGrades, type CraftSet } from "@/lib/world/crafts";
import { CRAFT, FARM } from "@/lib/world/limits";
import { KT } from "@/lib/world/textCraft";
import styles from "../world.module.css";
import { Segs, Step } from "./parts";
import set from "./set.module.css";
import type { WorldDraft } from "./useWorldDraft";

const T = KT.set;
const at = (list: readonly number[], i: number, v: number) => list.map((x, j) => (j === i ? v : x));

export function CraftSub({ dr }: { dr: WorldDraft }) {
  const { now: f, set: put, errors } = dr;
  const c = f.craftSet;
  const up = (x: Partial<CraftSet>) => put({ craftSet: { ...c, ...x } });
  const sum = c.craft.reduce((a, x) => a + x, 0);
  return (
    <>
      {!f.sys.craft ? <p className={styles.small}>{T.craftOff}</p> : null}
      <p className={set.lab}>{T.grade}</p>
      <Segs label={T.grade} items={[["off", T.gradeOn.off], ["on", T.gradeOn.on]] as const} value={c.craftOn ? "on" : "off"} onPick={(k) => up({ craftOn: k === "on" })} testId="set-craft-on" />
      {!c.craftOn ? (
        <p className={styles.small}>{T.offNote}</p>
      ) : (
        <>
          <Step label={T.count} value={c.craftN.length} min={CRAFT.grades.min} max={CRAFT.grades.max} unit={T.countUnit} onChange={(n) => put({ craftSet: resizeGrades(c, n) })} testId="set-craft-count" />
          <div className={set.tzNames} data-testid="set-craft-names">
            {c.craftN.map((n, i) => (
              <input key={i} className={styles.input} value={n} maxLength={CRAFT.gradeN} placeholder={T.namePh} aria-label={T.name(i + 1)} onChange={(e) => up({ craftN: c.craftN.map((x, j) => (j === i ? e.target.value : x)) })} />
            ))}
          </div>
          <p className={set.lab}>{T.how}</p>
          <Segs label={T.how} items={CRAFT_HOW.map((k) => [k, T.howName[k]] as const)} value={c.craftHow} onPick={(craftHow) => up({ craftHow })} testId="set-craft-how" />
          {c.craftHow === "prob" ? (
            <>
              {c.craftN.map((n, i) => (
                <Step key={i} label={T.nth(n, i + 1)} value={c.craft[i] ?? 0} min={0} max={100} step={5} unit={T.pct} onChange={(v) => up({ craft: at(c.craft, i, v) })} testId={`set-craft-p-${i}`} />
              ))}
              <p className={sum === 100 ? styles.small : styles.err} data-testid="set-craft-sum">
                {T.sum(sum)}
              </p>
            </>
          ) : (
            c.craftN.map((n, i) =>
              i === 0 ? (
                <p key={i} className={styles.small}>
                  {T.first(T.nth(n, 1))}
                </p>
              ) : (
                <Step key={i} label={`${T.nth(n, i + 1)} · ${T.plus}`} value={c.craftSc[i] ?? 1} min={CRAFT.sc.min} max={CRAFT.sc.max} unit="" onChange={(v) => up({ craftSc: at(c.craftSc, i, v) })} testId={`set-craft-s-${i}`} />
              ),
            )
          )}
          <p className={styles.small}>{T.howNote[c.craftHow]}</p>
        </>
      )}
      {errors.craftSet ? (
        <p className={styles.err} data-testid="set-craft-err">
          {errors.craftSet}
        </p>
      ) : null}
      <p className={styles.small}>{T.perNote}</p>
      <p className={styles.small}>{T.later}</p>
    </>
  );
}

export function FarmSub({ dr }: { dr: WorldDraft }) {
  const { now: f, set: put, errors } = dr;
  const x = f.farmSet;
  return (
    <>
      {!f.sys.farm ? <p className={styles.small}>{T.farmOff}</p> : null}
      <Step label={T.crop} value={x.crop} min={FARM.crop.min} max={FARM.crop.max} unit={T.slot} onChange={(crop) => put({ farmSet: { ...x, crop } })} testId="set-farm-crop" />
      <Step label={T.ani} value={x.ani} min={FARM.ani.min} max={FARM.ani.max} unit={T.slot} onChange={(ani) => put({ farmSet: { ...x, ani } })} testId="set-farm-ani" />
      {errors.farmSet ? <p className={styles.err}>{errors.farmSet}</p> : null}
      <p className={styles.small}>{T.farmNote}</p>
      <p className={styles.small}>{T.later}</p>
    </>
  );
}
