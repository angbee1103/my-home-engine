"use client";
/**
 * 세계 설정 › 시스템 › 공동 창고(W7-② · 시안 World-Set "공동 창고" · D11-W7-2 4장) — 칸 수(10 ~ 500 · 10칸씩) · 쓰는 곳 · 꺼내기.
 * 저장을 눌러야 돼요(다른 칸과 같은 저장 줄).
 */
import { BOX_TAKE, BOX_WHERE, type BoxSet } from "@/lib/world/bases";
import { STORE } from "@/lib/world/limits";
import { ET } from "@/lib/world/textBase";
import styles from "../world.module.css";
import { Segs, Step } from "./parts";
import set from "./set.module.css";
import type { WorldDraft } from "./useWorldDraft";

const T = ET.set;
export function BoxSub({ dr }: { dr: WorldDraft }) {
  const { now: f, set: put, errors } = dr;
  const x = f.boxSet;
  const up = (o: Partial<BoxSet>) => put({ boxSet: { ...x, ...o } });
  return (
    <>
      {!f.sys.storage ? <p className={styles.small}>{T.off}</p> : null}
      <Step label={T.n} value={x.n} min={STORE.slots.min} max={STORE.slots.max} step={STORE.slots.step} unit={T.slot} onChange={(n) => up({ n })} testId="set-box-n" />
      <p className={set.lab}>{T.where}</p>
      <Segs label={T.where} items={BOX_WHERE.map((k) => [k, T.whereName[k]] as const)} value={x.where} onPick={(where) => up({ where })} testId="set-box-where" />
      <p className={set.lab}>{T.take}</p>
      <Segs label={T.take} items={BOX_TAKE.map((k) => [k, T.takeName[k]] as const)} value={x.take} onPick={(take) => up({ take })} testId="set-box-take" />
      <p className={styles.small}>{T.takeNote[x.take]}</p>
      {errors.boxSet ? <p className={styles.err}>{errors.boxSet}</p> : null}
      <p className={styles.small}>{T.note}</p>
    </>
  );
}
