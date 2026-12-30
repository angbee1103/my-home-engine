"use client";
/**
 * 세계 설정 › 캐릭터 규칙(시안 11-1 chr) — 주스탯 / 특성 / 만들기 / 프로필과 시작. 저장을 눌러야 돼요. 상태 · 소지 · 시작 아이템 · 특성의 효과는 CharState.tsx.
 * 캐릭터가 있는 세계에서는 잠긴 칸이 있어요(이미 만든 캐릭터의 점수 · 글과 어긋나지 않게 — 서버도 같은 함수로 막아요: lib/world/rules.ts lockedChange).
 * 행동 횟수 · 사망 칸은 그 기능의 묶음이 더해요.
 */
import { useState, type ReactNode } from "react";
import { Button } from "@/components/common/Button";
import { Pager } from "@/components/common/list/Pager";
import { WORLD_APPROVE, TRAIT_MODES } from "@/lib/world/keys";
import { CHAR_PER, RULE_LIMITS as R, SKILL } from "@/lib/world/limits";
import { ruleId, totalRange, type PfDef, type StatDef, type TraitDef } from "@/lib/world/rules";
import { SAY_SKILL, SAY_WHO, skillHead } from "@/lib/world/skillSay";
import { CT, TRAIT_MODE_NAME } from "@/lib/world/textChar";
import type { WorldDetail } from "@/lib/world/types";
import { Toggle } from "@/features/admin/home/parts";
import { CountField } from "../Field";
import styles from "../world.module.css";
import { StartSub, TraitEffect } from "./CharState";
import { Segs, Step } from "./parts";
import set from "./set.module.css";
import type { WorldDraft } from "./useWorldDraft";

const S = CT.set;
type P = { dr: WorldDraft; d: WorldDetail };

/** 줄 목록의 쪽 — 줄을 더하면 마지막 쪽으로 */
function usePages(n: number) {
  const [at, setAt] = useState(1);
  const pages = Math.max(1, Math.ceil(n / CHAR_PER.set));
  const page = Math.min(at, pages);
  const from = (page - 1) * CHAR_PER.set;
  return { page, pages, from, to: from + CHAR_PER.set, setAt, last: (count: number) => setAt(Math.ceil(count / CHAR_PER.set)) };
}
const title = (n: string, i: number) => n.trim() || S.unnamed(i + 1);

type DefProps<T extends StatDef> = {
  rows: T[]; kind: "s" | "t"; max: number; nameMax: number; text: { name: string; desc: string; add: string }; keep: (id: string) => boolean; canAdd: boolean; move?: boolean; onChange: (r: T[]) => void;
  /** 새 줄 · 줄마다 더 그릴 것(특성의 효과) */
  blank: (id: string) => T; more?: (x: T, i: number, put: (o: Partial<T>) => void) => ReactNode;
};
/** 주스탯 · 특성의 줄(이름 + 설명). move = 차례 바꾸기(주스탯만 — 시안) · keep = 이 줄은 못 지움 */
function DefList<T extends StatDef>({ rows, kind, max, nameMax, text, keep, canAdd, move, onChange, blank, more }: DefProps<T>) {
  const pg = usePages(rows.length);
  const put = (i: number, o: Partial<T>) => onChange(rows.map((x, j) => (j === i ? { ...x, ...o } : x)));
  const swap = (i: number, j: number) => {
    const next = [...rows];
    [next[i], next[j]] = [next[j]!, next[i]!];
    onChange(next);
  };
  return (
    <>
      <ul className={set.defs}>
        {rows.slice(pg.from, pg.to).map((x, k) => {
          const i = pg.from + k;
          const n = title(x.n, i);
          return (
            <li key={x.id} data-testid="rule-row">
              <div className={set.defHead}>
                <b>{i + 1}</b>
                <span className={styles.space} />
                {move ? (
                  <>
                    <Button aria-label={S.up(n)} disabled={i === 0} onClick={() => swap(i, i - 1)}>
                      ↑
                    </Button>
                    <Button aria-label={S.down(n)} disabled={i === rows.length - 1} onClick={() => swap(i, i + 1)}>
                      ↓
                    </Button>
                  </>
                ) : null}
                {keep(x.id) ? null : (
                  <Button aria-label={S.drop(n)} onClick={() => onChange(rows.filter((_, j) => j !== i))}>
                    {S.del}
                  </Button>
                )}
              </div>
              <div className={set.defPair}>
                <CountField label={text.name} value={x.n} max={nameMax} onChange={(v) => put(i, { n: v } as Partial<T>)} testId={`rule-${kind}-name`} />
                <CountField label={text.desc} value={x.d} max={R.desc} onChange={(v) => put(i, { d: v } as Partial<T>)} />
              </div>
              {more?.(x, i, (o) => put(i, o))}
            </li>
          );
        })}
      </ul>
      <Pager page={pg.page} pages={pg.pages} onGo={pg.setAt} />
      {canAdd && rows.length < max ? (
        <Button
          onClick={() => {
            onChange([...rows, blank(ruleId(kind, rows))]);
            pg.last(rows.length + 1);
          }}
          data-testid={`rule-${kind}-add`}
        >
          {text.add}
        </Button>
      ) : null}
    </>
  );
}

export function StatSub({ dr, d }: P) {
  const { now: f, set: put, errors } = dr;
  const lock = d.gm_side?.locked === true;
  return (
    <>
      <p className={styles.small}>{lock ? S.stat.lock : S.stat.note}</p>
      <DefList rows={f.stats} kind="s" max={R.stats.max} nameMax={R.statName} text={S.stat} keep={() => lock || f.stats.length <= R.stats.min} canAdd={!lock} move blank={(id) => ({ id, n: "", d: "" })} onChange={(stats) => put({ stats })} />
      {errors.stats ? <p className={styles.err}>{errors.stats}</p> : null}
    </>
  );
}

export function TraitSub({ dr, d }: P) {
  const { now: f, saved, set: put, errors } = dr;
  const lock = d.gm_side?.locked === true;
  return (
    <>
      <p className={styles.small}>{S.trait.note}</p>
      {lock ? <p className={styles.small}>{S.trait.lock}</p> : null}
      {f.traits.length ? null : <p className={styles.small}>{S.trait.none}</p>}
      {/* 이번에 새로 더한 줄(저장 전)은 잠긴 세계에서도 지울 수 있어요 */}
      <DefList rows={f.traits} kind="t" max={R.traits.max} nameMax={R.traitName} text={S.trait} keep={(id) => lock && saved.traits.some((x) => x.id === id)} canAdd blank={(id): TraitDef => ({ id, n: "", d: "", e: "", u: "n", v: 1 })} more={(t, i, one) => <TraitEffect t={t} f={f} i={i} onChange={one} />} onChange={(traits) => put({ traits })} />
      {errors.traits ? <p className={styles.err}>{errors.traits}</p> : null}
    </>
  );
}

export function MakeSub({ dr, d }: P) {
  const { now: f, set: put, errors } = dr;
  const lock = d.gm_side?.locked === true;
  const lim = totalRange(f.stats.length);
  return (
    <>
      <h3>{S.make.total}</h3>
      <Step label={S.make.total} value={f.total} min={lock ? f.total : lim.min} max={lock ? f.total : lim.max} unit={S.point} onChange={(total) => put({ total })} testId="rule-total" />
      <p className={styles.small}>{lock ? S.make.totalLock : S.make.totalNote(f.stats.length)}</p>
      {errors.total ? (
        <>
          <p className={styles.err}>{errors.total}</p>
          <Button onClick={() => put({ total: Math.min(lim.max, Math.max(lim.min, f.total)) })}>{S.make.fit(Math.min(lim.max, Math.max(lim.min, f.total)))}</Button>
        </>
      ) : null}
      <h3>{S.make.traits}</h3>
      <Segs label={S.make.traits} items={TRAIT_MODES.map((m) => [m, TRAIT_MODE_NAME[m]] as const)} value={f.trMode} onPick={(trMode) => put({ trMode })} testId="rule-trmode" />
      {f.trMode === "give" ? <Step label={S.make.give} value={f.trN} {...R.trN} unit={S.point} onChange={(trN) => put({ trN })} testId="rule-trn" /> : null}
      {f.trMode === "give" && !f.traits.length ? <p className={styles.small}>{S.make.noTraits}</p> : null}
      <h3>{S.make.approve}</h3>
      <Segs label={S.make.approve} items={WORLD_APPROVE.map((a) => [a, S.make.approveName[a]] as const)} value={f.approve} onPick={(approve) => put({ approve })} testId="rule-approve" />
      <h3>{S.make.skill}</h3>
      <Toggle on={f.skill} label={S.make.skill} sub={f.skill ? S.make.skillOn : S.make.skillOff} onChange={(skill) => put({ skill })} testId="rule-skill" />
      {f.skill ? (
        <>
          <Toggle on={f.skillOpen} label={S.make.open} sub={f.skillOpen ? S.make.openOn : S.make.openOff} onChange={(skillOpen) => put({ skillOpen })} testId="rule-skillopen" />
          <CountField label={S.make.say} value={f.skillSay} max={SKILL.head} placeholder={S.make.sayPh} hint={S.make.sayHint} onChange={(skillSay) => put({ skillSay })} testId="rule-skillsay" />
          <div className={styles.btns}>
            {([[SAY_WHO, S.make.sayWho], [SAY_SKILL, S.make.saySkill]] as const).map(([t, label]) => (
              <Button key={t} disabled={[...(f.skillSay + t)].length > SKILL.head} onClick={() => put({ skillSay: f.skillSay + t })} data-testid={t === SAY_WHO ? "say-who" : "say-skill"}>
                {label}
              </Button>
            ))}
          </div>
          <p data-testid="skillsay-see">
            <span className={styles.small}>{S.make.saySee}: </span>
            <b>{skillHead(f.skillSay, S.make.sayWhoEx, S.make.saySkillEx)}</b>
          </p>
        </>
      ) : null}
      {lock ? <p className={styles.small}>{S.make.live}</p> : null}
      <p className={styles.small}>{S.later}</p>
    </>
  );
}

export function PfSub({ dr, d }: P) {
  const { now: f, saved, set: put, errors } = dr;
  const lock = d.gm_side?.locked === true;
  const pg = usePages(f.pf.length);
  const kept = (id: string) => lock && saved.pf.some((x) => x.id === id);
  const one = (i: number, o: Partial<PfDef>) => put({ pf: f.pf.map((x, j) => (j === i ? { ...x, ...o } : x)) });
  return (
    <>
      <p className={styles.small}>{S.pf.note}</p>
      {lock ? <p className={styles.small}>{S.pf.lock}</p> : null}
      <div className={styles.tags}>
        {S.pf.fixed.map((t) => (
          <span key={t}>{t}</span>
        ))}
      </div>
      <ul className={set.defs}>
        {f.pf.slice(pg.from, pg.to).map((x, k) => {
          const i = pg.from + k;
          return (
            <li key={x.id} data-testid="rule-row">
              <CountField label={S.pf.name} value={x.n} max={R.pfName} onChange={(n) => one(i, { n })} testId="rule-p-name" />
              <div className={set.defHead}>
                <Segs label={title(x.n, i)} items={[["one", S.pf.one], ["multi", S.pf.multi]] as const} value={x.ml ? "multi" : "one"} off={() => kept(x.id)} onPick={(v) => one(i, { ml: v === "multi" })} />
                <span className={styles.space} />
                {kept(x.id) ? null : (
                  <Button aria-label={S.drop(title(x.n, i))} onClick={() => put({ pf: f.pf.filter((_, j) => j !== i) })}>
                    {S.del}
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <Pager page={pg.page} pages={pg.pages} onGo={pg.setAt} />
      {f.pf.length < R.pf.max ? (
        <Button
          onClick={() => {
            put({ pf: [...f.pf, { id: ruleId("p", f.pf), n: "", ml: false }] });
            pg.last(f.pf.length + 1);
          }}
          data-testid="rule-p-add"
        >
          {S.pf.add}
        </Button>
      ) : null}
      {errors.pf ? <p className={styles.err}>{errors.pf}</p> : null}
      <StartSub dr={dr} d={d} />
    </>
  );
}
