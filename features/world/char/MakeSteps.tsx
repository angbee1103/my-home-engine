"use client";
/** 만들기의 단계마다 칸(시안 10-7/8) — 프로필 · 주스탯 · 특성 · 스킬 · 확인 */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Pager } from "@/components/common/list/Pager";
import { pfMax, statLeft, traitLeft } from "@/lib/world/char";
import type { CharStep } from "@/lib/world/keys";
import { CHAR_LIMITS as L, CHAR_PER, RULE_LIMITS as R } from "@/lib/world/limits";
import { hasTraits, type CharRules } from "@/lib/world/rules";
import { CT } from "@/lib/world/textChar";
import type { CharDesk, CharDraft } from "@/lib/world/types";
import { CountField } from "../Field";
import { NumBox } from "../NumBox";
import world from "../world.module.css";
import { CharPicButtons, Face } from "./parts";
import styles from "./char.module.css";

type Props = { d: CharDraft; desk: CharDesk; taken: boolean; set: (o: Partial<CharDraft>) => void };

export function StepBody({ step, ...p }: Props & { step: CharStep }) {
  switch (step) {
    case "pf":
      return <PfStep {...p} />;
    case "stat":
      return <StatStep {...p} />;
    case "trait":
      return <TraitStep {...p} />;
    case "skill":
      return <SkillStep {...p} />;
    default:
      return <OkStep {...p} />;
  }
}

function PfStep({ d, desk, taken, set }: Props) {
  return (
    <>
      <div className={styles.picRow}>
        <Face name={d.name} pic={d.pic} />
        <div>
          <CharPicButtons pic={d.pic} onPick={(pic) => set({ pic })} />
          <p className={world.small}>{CT.picHint}</p>
        </div>
      </div>
      <CountField label={CT.name} value={d.name} max={L.name} placeholder={CT.namePh} err={taken ? CT.whyText({ k: "taken" }) : null} onChange={(name) => set({ name })} testId="char-name" />
      {desk.rules.pf.length ? <p className={world.small}>{CT.pfNote}</p> : null}
      <PfFields rules={desk.rules} value={d.profile} onChange={(profile) => set({ profile })} />
    </>
  );
}

/** GM이 더한 프로필 칸 — 만들기와 [프로필 고치기]가 같이 써요 */
export function PfFields({ rules, value, onChange }: { rules: CharRules; value: Record<string, string>; onChange: (v: Record<string, string>) => void }) {
  return (
    <>
      {rules.pf.map((f) => (
        <CountField key={f.id} label={f.n} value={value[f.id] ?? ""} max={pfMax(f)} rows={f.ml ? 3 : undefined} onChange={(t) => onChange({ ...value, [f.id]: t })} testId={`char-pf-${f.id}`} />
      ))}
    </>
  );
}

/** 점수 한 줄 — 1씩 올리고 내리거나 숫자를 바로 적어요(남은 점수보다 많이 적으면 남은 만큼만) */
function ScoreRow({ n, sub, v, min, max, left, onSet }: { n: string; sub: string; v: number; min: number; max: number; left: number; onSet: (v: number) => void }) {
  return (
    <li>
      <span>
        <b>{n}</b>
        {sub ? <small>{sub}</small> : null}
      </span>
      <Button aria-label={CT.less(n)} disabled={v <= min} onClick={() => onSet(v - 1)}>
        −
      </Button>
      <NumBox label={CT.scoreOf(n)} value={v} min={min} max={Math.min(max, v + Math.max(0, left))} onSet={onSet} />
      <Button aria-label={CT.more(n)} disabled={v >= max || left <= 0} onClick={() => onSet(v + 1)}>
        +
      </Button>
    </li>
  );
}
const Left = ({ label, n }: { label: string; n: number }) => (
  <span className={styles.left} data-zero={n === 0 ? "1" : undefined} aria-live="polite" data-testid="char-left">
    {label} {n}
  </span>
);

function StatStep({ d, desk: { rules }, set }: Props) {
  const left = statLeft(d.stats, rules);
  return (
    <>
      <div className={styles.sum}>
        <b>{CT.statHead(rules.total)}</b>
        <Left label={CT.statLeft} n={left} />
      </div>
      <ul className={styles.scores}>
        {rules.stats.map((s) => (
          <ScoreRow key={s.id} n={s.n} sub={s.d} v={d.stats[s.id]!} {...R.stat} left={left} onSet={(x) => set({ stats: { ...d.stats, [s.id]: x } })} />
        ))}
      </ul>
      <p className={world.small}>{CT.typeNote}</p>
      <p className={world.small}>{CT.statNote}</p>
    </>
  );
}

function TraitStep({ d, desk: { rules }, set }: Props) {
  const left = traitLeft(d.traits, rules);
  const [at, setAt] = useState(1);
  const pages = Math.ceil(rules.traits.length / CHAR_PER.traits);
  const page = Math.min(at, pages);
  return (
    <>
      <div className={styles.sum}>
        <b>{CT.traitHead(rules.trN)}</b>
        <Left label={CT.traitLeft} n={left} />
      </div>
      <ul className={styles.scores}>
        {rules.traits.slice((page - 1) * CHAR_PER.traits, page * CHAR_PER.traits).map((t) => (
          <ScoreRow key={t.id} n={t.n} sub={t.d} v={d.traits[t.id]!} {...R.trait} left={left} onSet={(x) => set({ traits: { ...d.traits, [t.id]: x } })} />
        ))}
      </ul>
      <Pager page={page} pages={pages} onGo={setAt} />
      <p className={world.small}>{CT.typeNote}</p>
    </>
  );
}

function SkillStep({ d, set }: Props) {
  return (
    <>
      <p className={world.small}>{CT.skillNote}</p>
      <CountField label={CT.skillN} value={d.skill.n} max={L.skill.n} placeholder={CT.skillNPh} onChange={(n) => set({ skill: { ...d.skill, n } })} testId="char-skill-n" />
      <CountField label={CT.skillD} value={d.skill.d} max={L.skill.d} rows={4} placeholder={CT.skillDPh} onChange={(x) => set({ skill: { ...d.skill, d: x } })} testId="char-skill-d" />
    </>
  );
}

/** 확인 — 시작할 때의 상태 · 아이템 · 화폐는 그 값이 생기는 묶음(W3)이 여기에 더해요 */
function OkStep({ desk: { world: w, rules } }: Props) {
  return (
    <>
      <p className={styles.say}>{w.approve === "need" ? (w.instant ? CT.okGm : CT.okAppr) : CT.okAuto}</p>
      {rules.traits.length && !hasTraits(rules) ? <p className={world.small}>{CT.okTrait}</p> : null}
      {rules.skill ? <p className={world.small}>{CT.okSkill}</p> : null}
      <p className={`${styles.say} ${styles.warn}`}>{CT.okLock}</p>
    </>
  );
}
