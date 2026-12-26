"use client";
/**
 * 세계 설정 › 캐릭터 규칙 › 상태의 "끝에 닿으면"(W8-②-나 · 시안 World-Set `bars` · D11-W8-2 1-3) — 사망 / 변이 / 아무 일 없음.
 * 변이면 변이 이름 · 유예 시간 · 변이한 동안 효과. 체력에는 "아무 일 없음"이 없어요(전투가 안 끝나서).
 * 효과의 고르는 목록은 이 세계에서 쓸 수 있는 것만이고, 마지막 검사는 서버예요(변이한 동안 늘 · 본인에게만 · 숫자만).
 */
import { Button } from "@/components/common/Button";
import { ACTS, BLOCK_PICKS, EFFECT_KEYS, NO_MINUS, durationsOf, groupOf, isEffect, pickOf, unitOf, type EffectKey } from "@/lib/world/engine/effects";
import { fxWorldOf } from "@/lib/world/engine/fxWorld";
import type { Effect } from "@/lib/world/engine/types";
import { effectOff } from "@/lib/world/engine/valid";
import { BAR_END, type BarKey } from "@/lib/world/keys";
import { MUT } from "@/lib/world/limits";
import { BAR_NAME, type BarDef } from "@/lib/world/rules";
import { BDT } from "@/lib/world/textBody";
import { BLOCK_NAME, GROUP_NAME, effectName } from "@/lib/world/textEffect";
import { ACT_NAME } from "@/lib/world/textTime";
import type { WorldFields } from "@/lib/world/types";
import { CountField } from "../Field";
import { NumBox } from "../NumBox";
import { PickName } from "../PickName";
import styles from "../world.module.css";
import { Segs, Step } from "./parts";
import set from "./set.module.css";

const T = BDT.set;
const AMT = { min: 1, max: 999 } as const;

/** 고를 것의 목록 — 스탯 · 특성 · 블록 · 행동만(게이지 · 상태이상은 이 창에서 안 골라요) */
function picksOf(k: EffectKey, f: WorldFields): { id: string; n: string }[] {
  const kind = pickOf(k);
  if (kind === "stat") return f.stats.map((s) => ({ id: s.id, n: s.n }));
  if (kind === "trait") return f.traits.map((s) => ({ id: s.id, n: s.n }));
  if (kind === "block") return BLOCK_PICKS.map((b) => ({ id: b, n: BLOCK_NAME[b] }));
  if (kind === "act") return ACTS.map((a) => ({ id: a, n: ACT_NAME[a] }));
  return [];
}
const signOf = (e: Effect): 1 | -1 => (e.parts[0]?.sign === -1 ? -1 : 1);
const amtOf = (e: Effect): number => Number(e.parts[0]?.v ?? 0);
const made = (k: EffectKey, pick: string, sign: 1 | -1, v: number, unit: "n" | "p"): Effect => ({ k, pick, tg: "me", parts: unitOf(k) === "x" ? [] : [{ sign, kind: "num", v }], min: null, max: null, unit, dur: "always", cond: "none" });

export function BarEnd({ at, b, f, onChange }: { at: BarKey; b: BarDef; f: WorldFields; onChange: (o: Partial<BarDef>) => void }) {
  const w = fxWorldOf(f);
  const keys = EFFECT_KEYS.filter((k) => durationsOf("mut", k).length > 0 && !effectOff(k, w) && (pickOf(k) === null || picksOf(k, f).length > 0));
  const options = keys.map((k) => ({ id: k, n: effectName(k, f), sub: GROUP_NAME[groupOf(k)] }));
  const one = (i: number, e: Effect) => onChange({ mutE: b.mutE.map((x, j) => (j === i ? e : x)) });
  const start = (k: EffectKey, sign: 1 | -1, v: number): Effect => made(k, picksOf(k, f)[0]?.id ?? "", NO_MINUS.has(k) ? 1 : sign, v, unitOf(k) === "p" ? "p" : "n");
  const name = b.n.trim() || BAR_NAME[at];
  return (
    <>
      <p className={set.lab}>{T.end(name, at === "pol")}</p>
      <Segs label={T.end(name, at === "pol")} items={BAR_END.filter((x) => at !== "hp" || x !== "none").map((x) => [x, T.of[x]] as const)} value={b.end} onPick={(end) => onChange({ end })} testId="rule-bar-end" />
      <p className={styles.small}>{T.note[b.end]}</p>
      {at === "hp" ? <p className={styles.small}>{T.hpNote}</p> : null}
      {b.end === "mut" ? (
        <>
          <CountField label={T.name} value={b.mut} max={MUT.name} placeholder={T.namePh} onChange={(mut) => onChange({ mut })} testId="rule-bar-mut" />
          <Step label={T.grace} value={b.grace} {...MUT.grace} unit={T.hour} onChange={(grace) => onChange({ grace })} testId="rule-bar-grace" />
          <p className={styles.small}>{T.graceNote}</p>
          <p className={set.lab}>{T.eff}</p>
          {b.mutE.length ? null : <p className={styles.small}>{T.effNone}</p>}
          <ul className={set.defs}>
            {b.mutE.map((e, i) => {
              const picks = picksOf(e.k, f);
              const u = unitOf(e.k);
              return (
                <li key={i} className={set.mutRow} data-testid={`rule-mut-eff-${i}`}>
                  <PickName label={T.what(i + 1)} value={e.k} options={options} onPick={(k) => (isEffect(k) ? one(i, start(k, signOf(e), amtOf(e) || 1)) : undefined)} testId="rule-mut-k" />
                  {picks.length ? <PickName label={`${T.what(i + 1)} ${T.target}`} value={e.pick} options={picks} onPick={(pick) => one(i, { ...e, pick })} testId="rule-mut-pick" /> : null}
                  <div className={set.defHead}>
                    {u !== "x" ? (
                      <>
                        {NO_MINUS.has(e.k) ? null : <Segs label={`${T.what(i + 1)} ${T.sign}`} items={[["1", "+"], ["-1", "−"]] as const} value={signOf(e) === 1 ? "1" : "-1"} onPick={(s) => one(i, made(e.k, e.pick, s === "1" ? 1 : -1, amtOf(e), e.unit))} testId="rule-mut-sign" />}
                        <NumBox label={`${T.what(i + 1)} ${T.amt}`} value={amtOf(e)} {...AMT} onSet={(v) => one(i, made(e.k, e.pick, signOf(e), v, e.unit))} />
                        {u === "n" ? <Segs label={`${T.what(i + 1)} ${T.unit}`} items={[["n", T.n], ["p", T.p]] as const} value={e.unit} onPick={(unit) => one(i, { ...e, unit })} testId="rule-mut-unit" /> : u === "p" ? <span>%</span> : null}
                      </>
                    ) : null}
                    <span className={styles.space} />
                    <Button onClick={() => onChange({ mutE: b.mutE.filter((_, j) => j !== i) })} aria-label={T.drop(i + 1)} data-testid="rule-mut-del">
                      {T.del}
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
          {b.mutE.length < MUT.eff && keys[0] ? (
            <Button onClick={() => onChange({ mutE: [...b.mutE, start(keys.includes("stat") ? "stat" : keys[0]!, -1, 1)] })} data-testid="rule-mut-add">
              {T.add}
            </Button>
          ) : null}
        </>
      ) : null}
    </>
  );
}
