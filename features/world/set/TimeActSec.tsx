"use client";
/**
 * 세계 설정 › 시간 › 시간대 · 캐릭터 규칙 › 행동 횟수(W5-③-가 · 시안 World-Set `W0`의 `tzOn tzN acts refill refillH refillBase` · D11-W5-3 3장 · 4장).
 * - 시간대: 켜고 끄기 · 개수(2 ~ 6 — 한 바퀴 돌아도 일차는 그대로 · 확정 2026-12-20 · D11-W5-3 2장 ①) · 이름(6자).
 *   캐릭터가 있으면 켜고 끄기 · 개수는 보이되 막힘(이름은 됨 — 서버도 거절 · Y80).
 * - 행동 횟수: 켜진 시스템(조사 · 탐색 · 제작 · 키우기 · 성장)의 종류마다 하루 0 ~ 20번(0 = 무제한) · 채우기 · 채우는 시각 · 채우는 기준.
 * 저장을 눌러야 돼요(다른 칸과 같은 저장 줄).
 */
import { Toggle } from "@/features/admin/home/parts";
import { ACT_SYS, type ActKind } from "@/lib/world/engine/acts";
import { ACTS } from "@/lib/world/engine/effects";
import { TIME } from "@/lib/world/limits";
import { REFILL_BASES, REFILLS } from "@/lib/world/rules";
import { ACT_NAME, REFILL_BASE_NAME, REFILL_NAME, TT, hourName } from "@/lib/world/textTime";
import type { WorldDetail } from "@/lib/world/types";
import styles from "../world.module.css";
import { Segs, Step } from "./parts";
import set from "./set.module.css";
import type { WorldDraft } from "./useWorldDraft";

type P = { dr: WorldDraft; d: WorldDetail };

export function TzSub({ dr, d }: P) {
  const { now: f, set: put, errors } = dr;
  const T = TT.set;
  // 캐릭터가 있으면 켜고 끄기 · 개수는 잠겨요(캐릭터 규칙의 잠금과 같은 기준)
  const lock = d.gm_side?.locked === true;
  const count = (n: number) => {
    const next = f.tzN.slice(0, n);
    while (next.length < n) next.push("");
    put({ tzN: next });
  };
  return (
    <>
      <Toggle on={f.tzOn} label={T.tzTgl} sub={T.tzSub} disabled={lock} onChange={(tzOn) => put({ tzOn })} testId="set-tz-on" />
      {f.tzOn ? (
        <>
          {lock ? (
            <p className={set.lab}>
              {T.tzCount} · {f.tzN.length}
            </p>
          ) : (
            <Step label={T.tzCount} value={f.tzN.length} min={TIME.tz.min} max={TIME.tz.max} unit="" onChange={count} testId="set-tz-count" />
          )}
          <div className={set.tzNames} data-testid="set-tz-names">
            {f.tzN.map((n, i) => (
              <input
                key={i}
                className={styles.input}
                value={n}
                maxLength={TIME.tzName}
                placeholder={T.tzPh}
                aria-label={T.tzName(i + 1)}
                onChange={(e) => put({ tzN: f.tzN.map((x, j) => (j === i ? e.target.value : x)) })}
              />
            ))}
          </div>
          {errors.tzN ? <p className={styles.err}>{errors.tzN}</p> : null}
          <p className={styles.small}>{T.tzNote}</p>
        </>
      ) : null}
      {lock ? <p className={styles.small} data-testid="set-tz-lock">{T.tzLock}</p> : null}
    </>
  );
}

export function ActSub({ dr }: P) {
  const { now: f, set: put, errors } = dr;
  const T = TT.set;
  const kinds = ACTS.filter((k) => f.sys[ACT_SYS[k]]);
  const setAct = (k: ActKind, n: number) => put({ acts: { ...f.acts, [k]: n } });
  return (
    <>
      <p className={set.lab}>{T.actHead}</p>
      {kinds.length ? (
        kinds.map((k) => <Step key={k} label={ACT_NAME[k]} value={f.acts[k]} min={TIME.act.min} max={TIME.act.max} unit={T.actUnit} onChange={(n) => setAct(k, n)} testId={`set-act-${k}`} />)
      ) : (
        <p className={styles.small} data-testid="set-act-none">{T.actNone}</p>
      )}
      {errors.acts ? <p className={styles.err}>{errors.acts}</p> : null}
      <p className={set.lab}>{T.refill}</p>
      <Segs label={T.refill} items={REFILLS.map((k) => [k, REFILL_NAME[k]] as const)} value={f.refill} onPick={(refill) => put({ refill })} testId="set-act-refill" />
      {f.refill !== "gm" ? (
        <>
          <p className={set.lab}>{T.refillBase}</p>
          <Segs label={T.refillBase} items={REFILL_BASES.map((k) => [k, REFILL_BASE_NAME[k]] as const)} value={f.refillBase} onPick={(refillBase) => put({ refillBase })} testId="set-act-base" />
          <p className={styles.small}>{T.refillBaseSub}</p>
          {f.refillBase === "real" ? (
            <label className={set.lab}>
              {T.refillH}
              <select className={styles.input} value={f.refillH} onChange={(e) => put({ refillH: Number(e.target.value) })} data-testid="set-act-hour">
                {Array.from({ length: TIME.refillH.max - TIME.refillH.min + 1 }, (_, i) => TIME.refillH.min + i).map((h) => (
                  <option key={h} value={h}>
                    {hourName(h)}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
        </>
      ) : null}
    </>
  );
}
