"use client";
/** 세계 설정 › 시스템 › 도감(W10-①-가 · 시안 World-Set "도감" · "엔딩 수집" · D11-W10-1) — 못 얻은 것을 물음표로 보일지 숨길지. 저장을 눌러야 돼요(다른 칸과 같은 저장 줄) */
import { withJosa } from "@/lib/text/josa";
import { DEX_KEYS, type DexHow, type DexKey } from "@/lib/world/handouts";
import { DT } from "@/lib/world/textDex";
import { SYS_NAME } from "@/lib/world/textFlow";
import styles from "../world.module.css";
import { Segs } from "./parts";
import set from "./set.module.css";
import type { WorldDraft } from "./useWorldDraft";

const S = DT.set;
const HOW: readonly (readonly [DexHow, string])[] = [["q", S.how.q], ["hide", S.how.hide]];
export function DexSub({ dr }: { dr: WorldDraft }) {
  const { now: f, set: put } = dr;
  const x = f.dexSet;
  const row = (k: DexKey) => (
    <div key={k}>
      <p className={set.lab}>{S.key[k]}</p>
      <Segs label={`${k === "end" ? S.headEnd : S.head} · ${S.key[k]}`} items={HOW} value={x[k]} onPick={(how) => put({ dexSet: { ...x, [k]: how } })} testId={`set-dex-${k}`} />
    </div>
  );
  const off = (k: "dex" | "endings") => (f.sys[k] ? null : <p className={styles.small}>{S.off(withJosa(SYS_NAME[k][0], "을/를"))}</p>);
  return (
    <>
      {off("dex")}
      <p className={styles.small}>{S.head}</p>
      {DEX_KEYS.filter((k) => k !== "end").map(row)}
      <p className={styles.small}>{S.sub}</p>
      {off("endings")}
      {row("end")}
      <p className={styles.small}>{S.subEnd}</p>
    </>
  );
}
