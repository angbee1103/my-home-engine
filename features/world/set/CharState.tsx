"use client";
/**
 * 세계 설정 › 캐릭터 규칙의 상태 / 소지 / 시작 아이템과 화폐 / 특성의 효과(W3-① · 시안 11-1 chr — bar · bag · pf · trait). 저장을 눌러야 돼요.
 * 캐릭터가 있는 세계에서 잠기는 칸(상태 켜고 끄기 · 장비칸의 수)은 서버도 같은 함수로 막아요(lib/world/rules.ts lockedChange).
 * 저절로 회복(잠자기마다) · 사망과 부활은 W8-①-나 · "끝에 닿으면"(사망 · 변이)은 BarEnd.tsx(W8-②-나).
 */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Toggle } from "@/features/admin/home/parts";
import { useDoor } from "@/lib/data/useDoor";
import { w_items } from "@/lib/world/data";
import { TRAIT_EFFECTS, groupOf, unitOf, type EffectKey } from "@/lib/world/engine/effects";
import { BARS, EQ_KINDS, type BarKey } from "@/lib/world/keys";
import { BAG, BAR, EFFECT, REVIVE } from "@/lib/world/limits";
import { AT } from "@/lib/world/textAil";
import { BAR_NAME, REVIVES, barsOn, ruleId, type EqDef, type TraitDef } from "@/lib/world/rules";
import { BT, EQ_KIND_NAME } from "@/lib/world/textBag";
import { CT } from "@/lib/world/textChar";
import { GROUP_NAME, effectName, signed } from "@/lib/world/textEffect";
import type { WorldDetail, WorldFields } from "@/lib/world/types";
import { CountField } from "../Field";
import { PickName } from "../PickName";
import styles from "../world.module.css";
import { BarEnd } from "./BarEnd";
import { Segs, Step } from "./parts";
import set from "./set.module.css";
import type { WorldDraft } from "./useWorldDraft";

const S = BT.set;
type P = { dr: WorldDraft; d: WorldDetail };

export function BarSub({ dr, d }: P) {
  const { now: f, set: put, errors } = dr;
  const lock = d.gm_side?.locked === true;
  const [at, setAt] = useState<BarKey>("hp");
  const b = f.bars[at];
  // 정신력을 끄면 〈정신력 · 광기〉 시스템도 같이 꺼요 — 그 시스템은 정신력 상태가 켜져 있어야 해요(서버도 같은 것을 봐요 · D11-review-9 3장)
  const madToo = at === "men" && f.sys.madness;
  const one = (o: Partial<typeof b>) => put({ bars: { ...f.bars, [at]: { ...b, ...o } }, ...(madToo && o.on === false ? { sys: { ...f.sys, madness: false } } : {}) });
  const last = b.on && barsOn(f).length === 1;
  // 오염도는 줄어드는 쪽이 회복이에요
  const dir = at === "pol" ? -1 : 1;
  return (
    <>
      <Segs label={S.bar.pick} items={BARS.map((k) => [k, `${f.bars[k].n || BAR_NAME[k]} · ${f.bars[k].on ? S.bar.on : S.bar.off}`] as const)} value={at} onPick={setAt} testId="rule-bar" />
      {lock ? <p className={styles.small}>{S.bar.lock}</p> : <Toggle on={b.on} label={S.bar.toggle(BAR_NAME[at])} sub={last ? S.bar.last : madToo && b.on ? S.bar.madOff : S.bar.sub} onChange={(on) => (last ? undefined : one({ on }))} testId="rule-bar-on" />}
      {b.on ? (
        <>
          <CountField label={S.bar.name} value={b.n} max={BAR.name} onChange={(n) => one({ n })} testId="rule-bar-name" />
          <Step label={S.bar.start} value={b.start} min={BAR.min} max={BAR.max} unit="" onChange={(start) => one({ start })} testId="rule-bar-start" />
          <p className={styles.small}>{S.bar.startNote}</p>
          <p className={set.lab}>{AT.set.regen}</p>
          <Segs label={AT.set.regen} items={[["off", AT.set.regenOf.off], ["on", AT.set.regenOf.on]] as const} value={b.regen ? "on" : "off"} onPick={(x) => one({ regen: x === "off" ? 0 : b.regen || REVIVE.regen.min * dir })} testId="rule-bar-regen" />
          {b.regen ? <Step label={`${AT.set.regenN} ${dir < 0 ? "−" : "+"}`} value={Math.abs(b.regen)} min={REVIVE.regen.min} max={REVIVE.regen.max} step={REVIVE.regen.step} unit="" onChange={(n) => one({ regen: n * dir })} testId="rule-bar-regen-n" /> : null}
          <BarEnd at={at} b={b} f={f} onChange={one} />
        </>
      ) : null}
      {errors.bars ? <p className={styles.err}>{errors.bars}</p> : null}
    </>
  );
}

/** 사망 · 부활(W8-①-나 · 시안 11-1 chr "사망") — 부활 버튼 · 부활하면 체력 · 사망한 뒤 새 캐릭터 */
export function DeadSub({ dr }: { dr: WorldDraft }) {
  const { now: f, set: put } = dr;
  return (
    <>
      {!f.bars.hp.on ? <p className={styles.small}>{AT.set.hpOff}</p> : null}
      <p className={set.lab}>{AT.set.button}</p>
      <Segs label={AT.set.button} items={REVIVES.map((k) => [k, AT.set.of[k]] as const)} value={f.revive} onPick={(revive) => put({ revive })} testId="rule-revive" />
      <p className={styles.small}>{AT.set.note[f.revive]}</p>
      {f.revive !== "off" ? <Step label={AT.set.hp} value={f.reviveV} min={REVIVE.hp.min} max={REVIVE.hp.max} unit="" onChange={(reviveV) => put({ reviveV })} testId="rule-revive-hp" /> : null}
      <Toggle on={f.newChar} label={AT.set.newChar} sub={f.newChar ? AT.set.newNote.on : AT.set.newNote.off} onChange={(newChar) => put({ newChar })} testId="rule-new-char" />
    </>
  );
}

/** 특성 한 줄의 효과 · 단위 · 1점당 값 */
export function TraitEffect({ t, f, onChange, i }: { t: TraitDef; f: WorldFields; onChange: (o: Partial<TraitDef>) => void; i: number }) {
  const [text, setText] = useState<string | null>(null);
  const label = t.n.trim() || CT.set.unnamed(i + 1);
  // 꺼진 상태의 "덜 오르기 · 덜 깎이기"는 안 보여요 — 이미 고른 것은 보여 줘요
  const shown = (k: EffectKey) => k === t.e || !((k === "pol_slow" && !f.bars.pol.on) || (k === "men_slow" && !f.bars.men.on));
  const options = [{ id: "", n: S.trait.none }, ...TRAIT_EFFECTS.filter(shown).map((k) => ({ id: k, n: effectName(k, f), sub: GROUP_NAME[groupOf(k)] }))];
  const only = t.e ? unitOf(t.e) : null;
  return (
    <div className={set.traitFx}>
      <PickName label={`${label} ${S.trait.effect}`} value={t.e} options={options} onPick={(e) => onChange(e ? { e: e as EffectKey, u: unitOf(e as EffectKey) === "p" ? "p" : "n" } : { e: "" })} testId="rule-t-effect" />
      {t.e ? (
        <>
          <Segs label={`${label} ${S.trait.unit}`} items={[["n", S.trait.n], ["p", S.trait.p]] as const} value={t.u} off={(u) => (only === "p" && u === "n") || (only === "N" && u === "p")} onPick={(u) => onChange({ u })} />
          <label className={set.per}>
            <span>{S.trait.per}</span>
            <input
              className={styles.num}
              type="text"
              inputMode="decimal"
              autoComplete="off"
              aria-label={`${label} ${S.trait.per}`}
              value={text ?? String(t.v)}
              data-testid="rule-t-per"
              onChange={(e) => {
                const v = e.target.value.replace(/[^0-9.]/g, "").slice(0, 6);
                setText(v);
                onChange({ v: /^\d+(\.\d{1,2})?$/.test(v) ? Number(v) : 0 });
              }}
              onBlur={() => setText(null)}
            />
          </label>
          <p className={t.v >= EFFECT.per.min ? styles.small : styles.err}>{t.v >= EFFECT.per.min ? S.trait.ex(`${effectName(t.e, f)} ${signed(Math.round(t.v * 300) / 100, t.u)}`) : S.trait.err}</p>
        </>
      ) : null}
    </div>
  );
}

export function StartSub({ dr, d }: P) {
  const { now: f, set: put, errors } = dr;
  const q = useDoor("w_items", [d.id], () => w_items(d.id));
  const got = q.data?.ok ? q.data.data : null;
  const all = got?.items ?? [];
  const free = all.find((x) => !f.items.some((y) => y.item === x.id));
  const name = (id: string) => all.find((x) => x.id === id)?.n ?? S.start.gone;
  return (
    <>
      <h3>{S.start.items}</h3>
      <p className={styles.small}>{S.start.note}</p>
      {got && !all.length ? <p className={styles.small}>{S.start.noItems}</p> : !f.items.length ? <p className={styles.small}>{S.start.none}</p> : null}
      <ul className={set.defs}>
        {f.items.map((x, i) => (
          <li key={x.item} data-testid="rule-item">
            <PickName
              label={S.start.item(i + 1)}
              value={x.item}
              options={all.map((o) => ({ id: o.id, n: o.n, sub: o.cat, off: o.id !== x.item && f.items.some((y) => y.item === o.id) }))}
              onPick={(item) => put({ items: f.items.map((y, j) => (j === i ? { ...y, item } : y)) })}
            />
            <div className={set.defHead}>
              <Step label={S.start.count} value={x.n} {...BAG.itemN} unit="개" onChange={(n) => put({ items: f.items.map((y, j) => (j === i ? { ...y, n } : y)) })} />
              <span className={styles.space} />
              <Button aria-label={S.start.drop(name(x.item))} onClick={() => put({ items: f.items.filter((_, j) => j !== i) })}>
                {CT.set.del}
              </Button>
            </div>
          </li>
        ))}
      </ul>
      {free && f.items.length < BAG.items.max ? (
        <Button onClick={() => put({ items: [...f.items, { item: free.id, n: 1 }] })} data-testid="rule-item-add">
          {S.start.add}
        </Button>
      ) : null}
      {errors.items ? <p className={styles.err}>{errors.items}</p> : null}
      <h3>{S.start.money}</h3>
      <Step label={S.start.money} value={f.money} {...BAG.money} unit={got?.coin ?? ""} onChange={(money) => put({ money })} testId="rule-money" />
    </>
  );
}

export function BagSub({ dr, d }: P) {
  const { now: f, set: put, errors } = dr;
  const lock = d.gm_side?.locked === true;
  const held = d.gm_side?.held ?? 0;
  const min = Math.min(BAG.bag.max, Math.max(BAG.bag.min, held));
  const one = (i: number, o: Partial<EqDef>) => put({ eq: f.eq.map((x, j) => (j === i ? { ...x, ...o } : x)) });
  return (
    <>
      <Toggle on={f.bag === 0} label={S.bag.free} sub={S.bag.freeSub} onChange={(on) => put({ bag: on ? 0 : Math.max(BAG.bag0, min) })} testId="rule-bag-free" />
      {f.bag > 0 ? <Step label={S.bag.slots} value={f.bag} min={min} max={BAG.bag.max} unit={S.bag.unit} onChange={(bag) => put({ bag })} testId="rule-bag" /> : null}
      {f.bag > 0 && held > 0 && f.bag <= held ? <p className={styles.small}>{S.bag.held(held)}</p> : null}
      <h3>{S.bag.gear}</h3>
      {lock ? <p className={styles.small}>{S.bag.lock}</p> : null}
      {f.eq.length ? null : <p className={styles.small}>{S.bag.gearNone}</p>}
      <ul className={set.defs}>
        {f.eq.map((x, i) => (
          <li key={x.id} data-testid="rule-eq">
            <div className={set.defPair}>
              <CountField label={S.bag.name} value={x.n} max={BAG.eqName} onChange={(n) => one(i, { n })} testId="rule-eq-name" />
              <Segs label={`${x.n} ${S.bag.kind}`} items={EQ_KINDS.map((k) => [k, EQ_KIND_NAME[k]] as const)} value={x.k} onPick={(k) => one(i, { k })} />
            </div>
            <div className={set.defHead}>
              <Step label={S.bag.count} value={x.c} min={lock ? x.c : BAG.eqN.min} max={lock ? x.c : BAG.eqN.max} unit={S.bag.unit} onChange={(c) => one(i, { c })} />
              <span className={styles.space} />
              {lock ? null : (
                <Button aria-label={CT.set.drop(x.n.trim() || CT.set.unnamed(i + 1))} onClick={() => put({ eq: f.eq.filter((_, j) => j !== i) })}>
                  {CT.set.del}
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>
      {!lock && f.eq.length < BAG.eq.max ? (
        <Button onClick={() => put({ eq: [...f.eq, { id: ruleId("e", f.eq), n: "", c: 1, k: "txt" }] })} data-testid="rule-eq-add">
          {S.bag.add}
        </Button>
      ) : null}
      {errors.eq ? <p className={styles.err}>{errors.eq}</p> : null}
    </>
  );
}
