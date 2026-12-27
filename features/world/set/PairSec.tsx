"use client";
/** 세계 설정 › 시스템 › 페어(W8-③-가 · 시안 World-Set "페어" · D11-W8-3 1-1) — 한 사람의 페어 수 · 협동 스킬을 누구와. 저장을 눌러야 돼요(다른 칸과 같은 저장 줄) */
import { PAIR } from "@/lib/world/limits";
import { PAIR_COOP } from "@/lib/world/pairs";
import { PRT } from "@/lib/world/textPair";
import styles from "../world.module.css";
import { Segs, Step } from "./parts";
import set from "./set.module.css";
import type { WorldDraft } from "./useWorldDraft";

const S = PRT.set;
export function PairSub({ dr }: { dr: WorldDraft }) {
  const { now: f, set: put } = dr;
  const x = f.pairSet;
  return (
    <>
      {!f.sys.pair ? <p className={styles.small}>{S.off}</p> : null}
      <Step label={S.n} value={x.n} min={PAIR.n.min} max={PAIR.n.max} unit={S.unit} onChange={(n) => put({ pairSet: { ...x, n } })} testId="set-pair-n" />
      <p className={styles.small}>{S.nNote}</p>
      <p className={set.lab}>{S.coop}</p>
      <Segs label={S.coop} items={PAIR_COOP.map((k) => [k, S.coopOf[k]] as const)} value={x.coop} onPick={(coop) => put({ pairSet: { ...x, coop } })} testId="set-pair-coop" />
      <p className={styles.small}>{S.coopNote}</p>
      <p className={styles.small}>{S.heal}</p>
    </>
  );
}
