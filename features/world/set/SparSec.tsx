"use client";
/** 세계 설정 › 시스템 › 대련(W8-③-나 · 시안 World-Set "대련" · D11-W8-3 1-3 · 2장 ⑤) — 실제 상태 · 걸기 · 쓰러지면 · 하루 횟수 · 행동 횟수 소모 · 유대. 저장을 눌러야 돼요(다른 칸과 같은 저장 줄) */
import { Toggle } from "@/features/admin/home/parts";
import { ACT_SYS } from "@/lib/world/engine/acts";
import { ACTS } from "@/lib/world/engine/effects";
import { SPAR } from "@/lib/world/limits";
import { SPAR_DOWN, type SparSet } from "@/lib/world/spars";
import { SPT } from "@/lib/world/textSpar";
import { ACT_NAME } from "@/lib/world/textTime";
import styles from "../world.module.css";
import { Segs, Step } from "./parts";
import set from "./set.module.css";
import type { WorldDraft } from "./useWorldDraft";

const S = SPT.set;
export function SparSub({ dr }: { dr: WorldDraft }) {
  const { now: f, set: put } = dr;
  const x = f.sparSet;
  const go = (p: Partial<SparSet>) => put({ sparSet: { ...x, ...p } });
  // 고를 수 있는 행동 횟수 = 시스템을 켠 종류 + 이미 고른 것(시스템을 끈 뒤에도 보이게)
  const acts = ACTS.filter((k) => f.sys[ACT_SYS[k]] || x.act === k);
  return (
    <>
      {!f.sys.spar ? <p className={styles.small}>{S.off}</p> : !f.sys.battle ? <p className={styles.small}>{S.battleOff}</p> : null}
      <Toggle on={x.real} label={S.real[0]} sub={S.real[1]} onChange={(real) => go({ real })} testId="set-spar-real" />
      <Toggle on={x.dare} label={S.dare[0]} sub={S.dare[1]} onChange={(dare) => go({ dare })} testId="set-spar-dare" />
      {x.real ? (
        <>
          <p className={set.lab}>{S.down}</p>
          <Segs label={S.down} items={SPAR_DOWN.map((k) => [k, S.downOf[k]] as const)} value={x.down} onPick={(down) => go({ down })} testId="set-spar-down" />
        </>
      ) : null}
      <Step label={S.day} value={x.day} min={SPAR.day.min} max={SPAR.day.max} unit={S.dayUnit} onChange={(day) => go({ day })} testId="set-spar-day" />
      <p className={styles.small}>{S.dayNote}</p>
      <p className={set.lab}>{S.act}</p>
      <Segs label={S.act} items={[["", S.actNone] as const, ...acts.map((k) => [k, ACT_NAME[k]] as const)]} value={x.act} onPick={(act) => go({ act })} testId="set-spar-act" />
      {x.act ? <Step label={S.actN} value={x.actN} min={SPAR.actN.min} max={SPAR.actN.max} unit={S.actUnit} onChange={(actN) => go({ actN })} testId="set-spar-actn" /> : null}
      <p className={styles.small}>{x.act && !f.sys[ACT_SYS[x.act]] ? S.actOff : S.actNote}</p>
      <Step label={S.bond} value={x.bond} min={SPAR.bond.min} max={SPAR.bond.max} unit={S.bondUnit} onChange={(bond) => go({ bond })} testId="set-spar-bond" />
      <p className={styles.small}>{x.bond && !f.sys.bond ? S.bondOff : S.bondNote}</p>
    </>
  );
}
