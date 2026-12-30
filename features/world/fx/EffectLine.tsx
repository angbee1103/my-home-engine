"use client";
/**
 * 효과 한 줄을 정하는 칸들(시안 11-4 큰 효과 창 · W9-②) — 목록 관리의 효과 창과 스킬 효과 붙이기 창이 이 하나를 같이 써요.
 * - 고르는 칸에는 그 자리에서 되는 것만 나와요(lib/world/engine/effDraft.ts). 전에 저장된 값이 지금은 못 고르는 것이면 그 값까지 보여 주고, 까닭은 부르는 쪽이 적어요.
 * - 수치는 조각의 합이에요(숫자 · 주사위 · 스탯 × 배수 · 상태의 지금 값 …) + 최소 · 최대.
 */
import { useState, type ReactNode } from "react";
import { Button } from "@/components/common/Button";
import { ALL_GAUGES, anyPick, barsOn, condsFor, effectsFor, freshEff, partKinds, picksOf, targetsOf, PART_0, type EffDraft, type FxPick, type PartDraft } from "@/lib/world/engine/effDraft";
import { EFFECT_GROUPS, NO_MINUS, SLOWS, durationsOf, groupOf, isEffect, pickOf, unitOf, type BlockKey, type EffectCtx, type EffectKey } from "@/lib/world/engine/effects";
import type { ItemWhen } from "@/lib/world/keys";
import { EFFECT as EL } from "@/lib/world/limits";
import { UT } from "@/lib/world/textBond";
import { BLOCK_NAME, GROUP_NAME, effectName } from "@/lib/world/textEffect";
import { LT } from "@/lib/world/textList";
import { ACT_NAME, TT } from "@/lib/world/textTime";
import { NamePick } from "../lists/NamePick";
import world from "../world.module.css";
import styles from "./fx.module.css";

const T = UT.set;
const E = LT.eff;
/** 고르는 목록 — 지금 값이 목록에 없으면(전에 저장한 것) 그것까지 보여 줘요 */
const withNow = <V extends string>(list: readonly V[], now: V): readonly V[] => (list.includes(now) ? list : [...list, now]);
const digits = (s: string, max: number) => s.replace(/[^0-9]/g, "").slice(0, max);
const decimal = (s: string) => s.replace(/[^0-9.]/g, "").replace(/(\..*)\./g, "$1").slice(0, 8);

/** 이름 붙은 고르는 칸 */
export function PickBox({ label, value, onChange, testId, children, off }: { label: string; value: string; onChange: (v: string) => void; testId?: string; children: ReactNode; off?: boolean }) {
  return (
    <label className={styles.f}>
      <small>{label}</small>
      <select className={world.input} value={value} disabled={off} onChange={(e) => onChange(e.target.value)} data-testid={testId}>
        {children}
      </select>
    </label>
  );
}
export function TextNum({ label, value, onChange, testId, max, dec, sign }: { label: string; value: string; onChange: (v: string) => void; testId?: string; max?: number; dec?: boolean; sign?: boolean }) {
  return (
    <label className={styles.f}>
      <small>{label}</small>
      <input
        className={world.input}
        inputMode={dec || sign ? "decimal" : "numeric"}
        autoComplete="off"
        value={value}
        onChange={(e) => onChange(sign ? (/^\s*[-−]/.test(e.target.value) ? "-" : "") + decimal(e.target.value) : dec ? decimal(e.target.value) : digits(e.target.value, max ?? 5))}
        data-testid={testId}
      />
    </label>
  );
}

/** 이 창에서 이름만 만들 수 있는 것 → 목록의 종류 */
const MAKES = { ail: "ailment", gauge: "gauge", recipe: "recipe", pet: "pet", mpc: "mpc", place: "place", flag: "flag" } as const;
const DUR = (d: string): string => (T.durs as Record<string, string>)[d] ?? (TT.fxWhen as unknown as Record<string, string>)[d] ?? d;

type Props = { d: EffDraft; set: (d: EffDraft) => void; ctx: EffectCtx; when?: ItemWhen; p: FxPick; /** 협동 스킬이면 "나" = 참여한 사람 모두 */ coop?: boolean };
export function EffectLine({ d, set, ctx, when, p, coop }: Props) {
  const [lim, setLim] = useState(d.min !== "" || d.max !== "");
  const put = (o: Partial<EffDraft>) => set({ ...d, ...o });
  const kind = d.k ? pickOf(d.k) : null;
  const u = d.k ? unitOf(d.k) : "x";
  const keys = effectsFor(ctx, when, p);
  const picks = picksOf(kind, p);
  const pickName = (id: string, n: string) => (kind === "block" ? (BLOCK_NAME[id as BlockKey] ?? id) : kind === "act" ? ACT_NAME[id as keyof typeof ACT_NAME] : n);
  const always = d.dur === "always";
  const aims = d.k ? targetsOf(ctx, d.k, when) : [];
  const pick = (k: string) => set(isEffect(k) ? freshEff(k, ctx, when, p, d.k ? d : undefined) : { ...d, k: "" });
  const durTo = (dur: string) =>
    put({
      dur: dur as EffDraft["dur"], ...((dur === "next") !== (d.dur === "next") ? { durN: dur === "next" ? "1" : "2" } : {}),
      ...(dur === "always" ? { parts: d.parts.map((x) => (x.kind === "dice" ? { ...x, kind: "num" as const, v: "" } : x)) } : {}),
    });
  const conds = withNow(condsFor(p), d.cond);
  return (
    <>
      <div className={styles.grid}>
        <PickBox label={T.k} value={d.k} onChange={pick} testId="eff-k">
          <option value="">{T.choose}</option>
          {EFFECT_GROUPS.map((g) => {
            const list = (d.k && !keys.includes(d.k) ? [...keys, d.k as EffectKey] : keys).filter((k) => groupOf(k) === g);
            return list.length ? (
              <optgroup key={g} label={GROUP_NAME[g]}>
                {list.map((k) => (
                  <option key={k} value={k}>
                    {effectName(k, p.rules)}
                  </option>
                ))}
              </optgroup>
            ) : null;
          })}
        </PickBox>
        {kind && p.make?.[kind] ? (
          <div className={styles.f}>
            <small>{T.pick}</small>
            <NamePick
              label={T.pick}
              value={d.pick === ALL_GAUGES ? "" : d.pick}
              options={[...(d.k && anyPick(d.k) ? [{ id: "", n: kind === "gauge" ? E.allGauges : E.anyAil }] : []), ...picks]}
              onPick={(x) => put({ pick: x })}
              mk={{ kind: MAKES[kind as keyof typeof MAKES], make: p.make[kind]! }}
              testId="eff-pick"
            />
          </div>
        ) : kind ? (
          <PickBox label={T.pick} value={d.pick} onChange={(x) => put({ pick: x })} testId="eff-pick">
            {d.k && anyPick(d.k) ? kind === "gauge" ? <option value={ALL_GAUGES}>{E.allGauges}</option> : <option value="">{E.anyAil}</option> : null}
            {d.pick && d.pick !== ALL_GAUGES && !picks.some((x) => x.id === d.pick) ? <option value={d.pick}>{kind === "block" || kind === "act" ? pickName(d.pick, d.pick) : LT.lost}</option> : null}
            {picks.map((x) => (
              <option key={x.id} value={x.id}>
                {pickName(x.id, x.n)}
              </option>
            ))}
          </PickBox>
        ) : null}
        {d.k ? (
          <PickBox label={T.dur} value={d.dur} onChange={durTo} testId="eff-dur">
            {withNow(durationsOf(ctx, d.k), d.dur).map((x) => (
              <option key={x} value={x}>
                {ctx !== "skill" && x === "always" ? E.whileOn[ctx as keyof typeof E.whileOn] ?? DUR(x) : DUR(x)}
              </option>
            ))}
          </PickBox>
        ) : null}
        {d.k && (d.dur === "turn" || d.dur === "hour" || d.dur === "next" || d.dur === "phour") ? <TextNum label={T.durN[d.dur === "phour" ? "hour" : d.dur]} value={d.durN} max={3} onChange={(durN) => put({ durN })} testId="eff-durn" /> : null}
        {d.k && !(always && ctx === "skill") && (aims.length > 1 || !aims.includes(d.tg)) ? (
          <PickBox label={T.tg} value={d.tg} onChange={(x) => put({ tg: x as EffDraft["tg"] })} testId="eff-tg">
            {withNow(aims, d.tg).map((t) => (
              <option key={t} value={t}>
                {coop && t === "me" ? UT.coopAll : ((T.tgs as Record<string, string>)[t] ?? t)}
              </option>
            ))}
          </PickBox>
        ) : null}
        {d.k && !always && (d.tg === "picks" || d.tg === "foeN") ? <TextNum label={T.tgN[d.tg]} value={d.tgN} max={2} onChange={(tgN) => put({ tgN })} testId="eff-tgn" /> : null}
        {ctx === "enemy" ? <TextNum label="%" value={d.pct} max={3} onChange={(pct) => put({ pct })} testId="eff-pct" /> : null}
      </div>
      {u !== "x" ? (
        <>
          {d.parts.map((x, i) => (
            <PartRow key={i} i={i} x={x} d={d} ctx={ctx} p={p} set={(o) => put({ parts: d.parts.map((y, j) => (j === i ? { ...y, ...o } : y)) })} del={d.parts.length > 1 ? () => put({ parts: d.parts.filter((_, j) => j !== i) }) : undefined}>
              {i === 0 && u === "n" ? (
                <PickBox label={T.unitL} value={d.unit} onChange={(x) => put({ unit: x === "p" ? "p" : "n" })} testId="eff-unit">
                  <option value="n">{T.unit.n}</option>
                  <option value="p">{T.unit.p}</option>
                </PickBox>
              ) : null}
            </PartRow>
          ))}
          <div className={styles.row}>
            {d.parts.length < EL.parts ? (
              <Button onClick={() => put({ parts: [...d.parts, { ...PART_0, sign: d.parts[0]?.sign ?? 1, kind: ctx === "enemy" ? "dice" : "stat", v: ctx === "enemy" ? "1" : (p.rules.stats[0]?.id ?? "") }] })} data-testid="eff-part-add">
                {E.piece}
              </Button>
            ) : null}
            {lim ? null : (
              <Button onClick={() => setLim(true)} data-testid="eff-lim">
                {E.limit}
              </Button>
            )}
          </div>
          {lim ? (
            <div className={styles.grid}>
              <TextNum label={E.min} value={d.min} sign onChange={(min) => put({ min })} testId="eff-min" />
              <TextNum label={E.max} value={d.max} sign onChange={(max) => put({ max })} testId="eff-max" />
            </div>
          ) : null}
        </>
      ) : null}
      {d.k ? (
        <div className={styles.grid}>
          <PickBox label={E.cond} value={d.cond} onChange={(x) => put({ cond: x as EffDraft["cond"], condV: x === "tz" ? "0" : x === "place" ? (p.of.place?.[0]?.id ?? "") : "30", ...((x === "le" || x === "ge") && !p.rules.bars[d.condP].on ? { condP: (barsOn(p)[0]?.id ?? "hp") as EffDraft["condP"] } : {}) })} testId="eff-cond">
            {conds.map((x) => (
              <option key={x} value={x}>
                {E.conds[x]}
              </option>
            ))}
          </PickBox>
          {d.cond === "le" || d.cond === "ge" ? (
            <>
              <PickBox label={E.condP} value={d.condP} onChange={(x) => put({ condP: x as EffDraft["condP"] })} testId="eff-condp">
                {barsOn(p).map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.n}
                  </option>
                ))}
              </PickBox>
              <TextNum label="N" value={d.condV} max={3} onChange={(condV) => put({ condV })} testId="eff-condv" />
            </>
          ) : d.cond === "tz" || d.cond === "place" ? (
            <PickBox label={E.condV} value={d.condV} onChange={(condV) => put({ condV })} testId="eff-condv">
              {(d.cond === "tz" ? p.tz.map((n, i) => ({ id: String(i), n })) : (p.of.place ?? [])).map((x) => (
                <option key={x.id} value={x.id}>
                  {x.n}
                </option>
              ))}
            </PickBox>
          ) : null}
        </div>
      ) : null}
      {d.dur === "turn" ? (
        <p className={world.small} data-testid="eff-turn-say">
          {T.turnSay}
        </p>
      ) : null}
      {d.k && SLOWS.has(d.k) ? <p className={world.small}>{T.slowSay}</p> : null}
    </>
  );
}

function PartRow({ i, x, d, ctx, p, set, del, children }: { i: number; x: PartDraft; d: EffDraft; ctx: EffectCtx; p: FxPick; set: (o: Partial<PartDraft>) => void; del?: () => void; children?: ReactNode }) {
  // 첫 조각은 eff-… · 더한 조각은 eff2-… eff3-…
  const id = (s: string) => `eff${i ? i + 1 : ""}-${s}`;
  const noMinus = d.k !== "" && NO_MINUS.has(d.k) && i === 0 && d.parts.length === 1;
  const to = (kind: PartDraft["kind"]) => set({ ...PART_0, sign: x.sign, kind, v: kind === "stat" ? (p.rules.stats[0]?.id ?? "") : kind === "bar" ? (barsOn(p)[0]?.id ?? "hp") : ["dmg", "bond", "foes"].includes(kind) ? "0" : "" });
  const names: Record<PartDraft["kind"], string> = { num: T.num, dice: T.dice, stat: E.stat, bar: E.bar, dmg: E.dmg, bond: E.bond, foes: E.foes };
  return (
    <div className={styles.grid} data-testid={`eff-part-${i}`}>
      <PickBox label={T.val} value={String(x.sign)} onChange={(v) => set({ sign: v === "-1" ? -1 : 1 })} testId={id("sign")}>
        <option value="1">{T.plus}</option>
        {noMinus && x.sign === 1 ? null : <option value="-1">{T.minus}</option>}
      </PickBox>
      <PickBox label={T.how} value={x.kind} onChange={(k) => to(k as PartDraft["kind"])} testId={id("kind")}>
        {withNow(partKinds(ctx, d), x.kind).map((k) => (
          <option key={k} value={k}>
            {names[k]}
          </option>
        ))}
      </PickBox>
      {x.kind === "num" ? <TextNum label={T.num} value={x.v} dec onChange={(v) => set({ v })} testId={id("v")} /> : null}
      {x.kind === "dice" ? (
        <>
          <TextNum label={T.diceN} value={x.v} max={2} onChange={(v) => set({ v })} testId={id("v")} />
          <PickBox label={T.sides} value={String(x.m)} onChange={(m) => set({ m: Number(m) })} testId={id("m")}>
            {EL.sides.map((m) => (
              <option key={m} value={m}>
                D{m}
              </option>
            ))}
          </PickBox>
        </>
      ) : null}
      {x.kind === "stat" ? (
        <>
          <PickBox label={E.what} value={x.v} onChange={(v) => set({ v })} testId={id("stat")}>
            {[...p.rules.stats, ...p.rules.traits].map((s) => (
              <option key={s.id} value={s.id}>
                {s.n}
              </option>
            ))}
          </PickBox>
          <TextNum label={E.mul} value={x.mul} dec onChange={(mul) => set({ mul })} testId={id("mul")} />
        </>
      ) : null}
      {x.kind === "bar" ? (
        <PickBox label={E.what} value={x.v} onChange={(v) => set({ v })} testId={id("bar")}>
          {barsOn(p).map((s) => (
            <option key={s.id} value={s.id}>
              {s.n}
            </option>
          ))}
        </PickBox>
      ) : null}
      {(x.kind === "stat" || x.kind === "bar") && (ctx === "skill" || ctx === "item") ? (
        <PickBox label={E.who} value={x.who} onChange={(w) => set({ who: w as PartDraft["who"] })} testId={id("who")}>
          {withNow(x.kind === "stat" && ctx === "skill" ? (["me", "tg", "sum", "hi"] as const) : (["me", "tg"] as const), x.who).map((w) => (
            <option key={w} value={w}>
              {E.whos[w]}
            </option>
          ))}
        </PickBox>
      ) : null}
      {children}
      {del ? (
        <Button onClick={del} className={styles.del} data-testid={id("part-del")}>
          {E.pieceDel}
        </Button>
      ) : null}
    </div>
  );
}
