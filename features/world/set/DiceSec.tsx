"use client";
/**
 * 세계 설정 › 판정 · 주사위(W4-① · 시안 World-Set dice — die · kind · crit). 저장을 눌러야 돼요.
 * 진행 중인 세계에서도 바꿀 수 있고, 다음 판정부터 바뀌어요(이미 굴린 결과는 그대로). 대성공 · 대실패의 끝은 서버도 같은 함수(rollFit)로 봐요.
 * 전투 크리티컬(W8-①)은 BattleSec.tsx의 것을 이 구역에 놓아요.
 */
import { Toggle } from "@/features/admin/home/parts";
import { ROLL_KINDS, ROLL_SYS, type RollKind } from "@/lib/world/keys";
import { ROLL_RULES as L } from "@/lib/world/limits";
import { dieText, readDie, readSys } from "@/lib/world/rollRules";
import { ROLL_KIND_NAME, RT } from "@/lib/world/textRun";
import type { WorldDetail } from "@/lib/world/types";
import { CritBattle } from "./BattleSec";
import { PickName } from "../PickName";
import styles from "../world.module.css";
import { Segs, Step } from "./parts";
import set from "./set.module.css";
import type { WorldDraft } from "./useWorldDraft";

const S = RT.set;
type P = { dr: WorldDraft; d: WorldDetail };
/** 시안의 종류별 고르기(kindDdOpts) — 비움 = 기본 따름 */
const KIND_DICE = ["", "1D4", "1D6", "1D10", "2D10", "1D20", "1D100"] as const;
const live = (d: WorldDetail) => d.status === "live" || d.status === "rest";

export function DieSub({ dr, d }: P) {
  const { now: f, set: put } = dr;
  // 주사위를 줄이면 대성공 · 대실패의 끝도 같이 따라와요(시안 그대로)
  const dice = (dieN: number, dieM: number) => put({ dieN, dieM, critHi: Math.min(f.critHi, dieN * dieM), fumLo: Math.min(f.fumLo, dieN * dieM - 1) });
  return (
    <>
      <h4 className={set.lab}>{S.die(dieText({ n: f.dieN, m: f.dieM }))}</h4>
      <Step label={S.dieN} value={f.dieN} min={L.dieN.min} max={L.dieN.max} unit={S.dieNUnit} onChange={(n) => dice(n, f.dieM)} testId="dice-n" />
      <p className={set.lab}>{S.dieM}</p>
      <Segs label={S.dieM} items={L.faces.map((m) => [String(m), `D${m}`] as const)} value={String(f.dieM)} onPick={(m) => dice(f.dieN, Number(m))} testId="dice-m" />
      <Step label={S.succ} value={f.succ} min={L.succ.min} max={L.succ.max} unit="" onChange={(succ) => put({ succ })} testId="dice-succ" />
      <p className={styles.small}>{S.succNote}</p>
      <h4 className={set.lab}>{S.show}</h4>
      <Segs label={S.show} items={[["calc", S.showName.calc], ["res", S.showName.res]] as const} value={f.show} onPick={(show) => put({ show })} testId="dice-show" />
      <h4 className={set.lab}>{S.anim}</h4>
      <Segs label={S.anim} items={[["on", S.on], ["off", S.off]] as const} value={f.anim ? "on" : "off"} onPick={(v) => put({ anim: v === "on" })} testId="dice-anim" />
      <p className={styles.small}>{S.hideNote}</p>
      {live(d) ? <p className={styles.small}>{S.live}</p> : null}
    </>
  );
}

export function KindSub({ dr, d }: P) {
  const { now: f, set: put } = dr;
  const base = dieText({ n: f.dieN, m: f.dieM });
  // 켠 시스템을 고치는 칸은 그 시스템의 묶음이 열어요 — 여기서는 읽기만(꺼진 종류는 흐리게)
  const sys = d.gm_side?.sys ?? readSys(null);
  const pick = (k: RollKind, v: string) => {
    const next = { ...f.perKind };
    const die = v ? readDie(v) : null;
    if (die) next[k] = die;
    else delete next[k];
    put({ perKind: next });
  };
  return (
    <>
      {ROLL_KINDS.map((k) => {
        const cur = f.perKind[k] ? dieText(f.perKind[k]!) : "";
        const items = KIND_DICE.includes(cur as never) ? KIND_DICE : ([...KIND_DICE, cur] as const);
        return (
          <div key={k} className={set.kindRow} data-off={sys[ROLL_SYS[k]] ? undefined : "1"}>
            <p className={styles.small}>{ROLL_KIND_NAME[k]}</p>
            <PickName label={ROLL_KIND_NAME[k]} value={cur} options={items.map((v) => ({ id: v, n: v || S.kindSame(base) }))} onPick={(v) => pick(k, v)} testId={`dice-kind-${k}`} />
          </div>
        );
      })}
      <p className={styles.small}>{S.kindNote(base)}</p>
    </>
  );
}

export function CritSub({ dr }: P) {
  const { now: f, set: put, errors } = dr;
  const max = f.dieN * f.dieM;
  return (
    <>
      <Toggle on={f.critOn} label={S.critTgl} sub={S.critSub} onChange={(critOn) => put({ critOn })} testId="dice-crit" />
      {f.critOn ? (
        <>
          <Step label={S.critHi} value={f.critHi} min={2} max={max} unit="" onChange={(critHi) => put({ critHi, fumLo: Math.min(f.fumLo, critHi - 1) })} testId="dice-hi" />
          <p className={styles.small}>{S.critHiSay(f.critHi, max)}</p>
          <Step label={S.fumLo} value={f.fumLo} min={1} max={Math.max(1, f.critHi - 1)} unit="" onChange={(fumLo) => put({ fumLo })} testId="dice-lo" />
          <p className={styles.small}>{S.fumLoSay(f.fumLo)}</p>
        </>
      ) : null}
      {errors.critHi ? <p className={styles.err}>{errors.critHi}</p> : null}
      <CritBattle dr={dr} />
      <h4 className={set.lab}>{S.coop}</h4>
      <Segs label={S.coop} items={[["a", S.coopName.a], ["b", S.coopName.b]] as const} value={f.coop} onPick={(coop) => put({ coop })} testId="dice-coop" />
      <p className={styles.small}>{S.coopNote[f.coop]}</p>
    </>
  );
}
