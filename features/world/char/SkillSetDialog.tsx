"use client";
/**
 * GM의 스킬 효과 붙이기 · 고치기 창(W7-⑤ · 시안 World-Char "스킬 효과 붙이기" · D11-W7-4 2장 ② · D11-W7-5) — 주인이 적은 글을 위에 두고, 이름을 다듬고 효과(SKILL.eff줄까지) · 횟수 · 비용을 정해요.
 * - 고르는 목록은 이 세계에서 쓸 수 있는 효과만(꺼진 상태의 효과는 안 나와요). 검사는 서버와 같은 함수(checkSkill)로 미리 하고, 마지막 답은 서버예요(Y140).
 * - 말이 안 되는 조합은 고르는 칸에 처음부터 안 나와요(적에게 못 거는 효과의 "적" · 빼기가 안 먹는 효과의 "− 빼기" · 판정 보너스의 "%" … — W7-⑦ · D11-W7-5 12-7 ⑥). 전에 붙인 것에 그런 값이 있으면 그 값을 보여 주고 고치라고 알려요.
 * - 늘 붙어 있는 효과는 본인에게만 · 횟수와 비용이 없어요. 아래에 "이렇게 돼요" 한 줄로 결과를 보여 줘요.
 */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { useDoor } from "@/lib/data/useDoor";
import { w_items, w_skill_set } from "@/lib/world/data";
import { ACTS, BLOCK_PICKS, EFFECT_GROUPS, EFFECT_KEYS, NO_MINUS, NO_TURN, SLOWS, classOf, durationsOf, groupOf, isEffect, isFoe, pickOf, skillTargets, unitOf, type BlockKey, type EffectCond, type EffectKey } from "@/lib/world/engine/effects";
import { effectText } from "@/lib/world/engine/skillText";
import { effectOff, validEffect, type EffectWorld } from "@/lib/world/engine/valid";
import type { Effect, Part } from "@/lib/world/engine/types";
import { BARS } from "@/lib/world/keys";
import { CHAR_LIMITS, EFFECT as EL, SKILL as L } from "@/lib/world/limits";
import { SKILL_CNT, SKILL_COST, SKILL_USE, checkSkill, outOfBattle, skillFits, skillKind } from "@/lib/world/skills";
import { UT } from "@/lib/world/textBond";
import { BLOCK_NAME, GROUP_NAME, effectName } from "@/lib/world/textEffect";
import { ACT_NAME, partsText } from "@/lib/world/textTime";
import type { CharView, SkillRaw } from "@/lib/world/types";
import { CountField } from "../Field";
import { useAct } from "../useAct";
import world from "../world.module.css";
import styles from "./char.module.css";

const T = UT.set;
const CONDS = ["none", "inBat", "outBat"] as const;
/** 화면의 효과 한 줄 — 수치 = 부호 × ((숫자나 주사위) + (고르면) 스탯) — 빼기면 스탯도 같이 빼요(B7). rest = 이 창에 없는 조각(그대로 남겨요 · 뺄 수도 있어요) */
type Line = { k: EffectKey | ""; pick: string; tg: Effect["tg"]; tgN: string; sign: 1 | -1; kind: "num" | "dice"; v: string; m: number; stat: string; unit: "n" | "p"; dur: Effect["dur"]; durN: string; keep: Partial<Effect>; rest: Part[] };
const LINE_0: Line = { k: "", pick: "", tg: "me", tgN: "3", sign: 1, kind: "num", v: "", m: 6, stat: "", unit: "n", dur: "now", durN: "2", keep: {}, rest: [] };
/** 고르는 목록 — 지금 값이 목록에 없으면(전에 붙인 것) 그것까지 보여 줘요 */
const withNow = <T extends string>(list: readonly T[], now: T): readonly T[] => (list.includes(now) ? list : [...list, now]);
const isMany = (tg: Effect["tg"]): tg is "picks" | "foeN" => tg === "picks" || tg === "foeN";
const digits = (s: string, max: number) => s.replace(/[^0-9]/g, "").slice(0, max);

function lineOf(raw: unknown): Line {
  const e = raw as Effect;
  if (!e || !isEffect(e.k)) return LINE_0;
  const base = e.parts.find((p) => p.kind === "num" || p.kind === "dice");
  // 전에 "− 숫자 + 스탯"으로 저장된 것의 스탯은 부호가 달라서 이 창에 없는 조각으로 남아요(값은 그대로 — B7)
  const stat = e.parts.find((p) => p.kind === "stat" && (!base || p.sign === base.sign) && (p.mul ?? 1) === 1 && (p.who ?? "me") === "me");
  return {
    k: e.k, pick: e.pick, tg: e.tg, tgN: String(e.tgN ?? 3), sign: base?.sign ?? stat?.sign ?? 1, kind: base?.kind === "dice" ? "dice" : "num", v: base ? String(base.v) : "", m: base?.m ?? 6, stat: stat ? String(stat.v) : "", unit: e.unit,
    // 전에 "N턴"으로 붙인 제작 · 상점 효과는 서버가 읽는 대로 "다음 N번"으로 보여요
    ...(e.dur === "turn" && NO_TURN.has(e.k) ? { dur: "next" as const, durN: String(Math.min(EL.uses.max, e.durN ?? 1)) } : { dur: e.dur, durN: String(e.durN ?? (e.dur === "next" ? 1 : 2)) }),
    keep: { min: e.min, max: e.max }, rest: e.parts.filter((p) => p !== base && p !== stat),
  };
}
function effectOfLine(l: Line, cond: EffectCond): unknown {
  if (!l.k) return null;
  const parts: Part[] = unitOf(l.k) === "x" ? [] : [...(l.v ? [l.kind === "dice" ? { sign: l.sign, kind: "dice" as const, v: Number(l.v), m: l.m } : { sign: l.sign, kind: "num" as const, v: Number(l.v) }] : []), ...(l.stat ? [{ sign: l.sign, kind: "stat" as const, v: l.stat, mul: 1, who: "me" as const }] : []), ...l.rest];
  return { k: l.k, pick: pickOf(l.k) ? l.pick : "", tg: l.dur === "always" ? "me" : l.tg, ...(l.dur !== "always" && isMany(l.tg) ? { tgN: Number(l.tgN) } : {}), parts, min: l.keep.min ?? null, max: l.keep.max ?? null, unit: unitOf(l.k) === "p" ? "p" : unitOf(l.k) === "n" ? l.unit : "n", dur: l.dur, ...(l.dur === "turn" || l.dur === "hour" || l.dur === "next" ? { durN: Number(l.durN) } : {}), cond };
}

/** 이름 붙은 고르는 칸 */
function Pick({ label, value, onChange, testId, children }: { label: string; value: string; onChange: (v: string) => void; testId: string; children: React.ReactNode }) {
  return (
    <label className={styles.effField}>
      <small>{label}</small>
      <select className={world.input} value={value} onChange={(e) => onChange(e.target.value)} data-testid={testId}>
        {children}
      </select>
    </label>
  );
}
function Num({ label, value, max, onChange, testId }: { label: string; value: string; max: number; onChange: (v: string) => void; testId: string }) {
  return (
    <label className={styles.effField}>
      <small>{label}</small>
      <input className={world.input} inputMode="numeric" autoComplete="off" value={value} onChange={(e) => onChange(digits(e.target.value, max))} data-testid={testId} />
    </label>
  );
}

/** raw = 고칠 스킬(없으면 새로 붙여요) */
export function SkillSetDialog({ c, raw, onClose }: { c: CharView; raw: SkillRaw | null; onClose: () => void }) {
  const act = useAct();
  const [busy, setBusy] = useState(false);
  const q = useDoor("w_items", [c.world.id], () => w_items(c.world.id));
  const items = q.data?.ok ? q.data.data.items : [];
  const gauges = q.data?.ok ? q.data.data.gauges : [];
  const ails = q.data?.ok ? (q.data.data.ails ?? []) : [];
  const got = q.data?.ok ? q.data.data : null;
  const [n, setN] = useState(raw?.n || (c.skillRaws.length ? "" : c.skill?.n) || "");
  const [eff, setEff] = useState<Line[]>(() => (raw?.eff.length ? raw.eff.map(lineOf) : [LINE_0]));
  const [cond, setCond] = useState<EffectCond>(() => (raw?.eff[0] as Effect | undefined)?.cond ?? "none");
  const [use, setUse] = useState<Omit<SkillRaw, "n" | "eff" | "cntN" | "costN" | "stack"> & { cntN: string; costN: string; stack: string }>(() => ({ cnt: raw?.cnt ?? "inf", cntN: String(raw?.cntN ?? 1), cost: raw?.cost ?? "none", costB: raw?.costB ?? "hp", costI: raw?.costI ?? "", costA: raw?.costA ?? "explore", costN: String(raw?.costN ?? 5), use: raw?.use ?? "any", stack: String(raw?.stack ?? L.stack0) }));
  const [dirty, setDirty] = useState(false);
  const put = (i: number, o: Partial<Line>) => (setDirty(true), setEff((a) => a.map((x, j) => (j === i ? { ...x, ...o } : x))));
  const set = (o: Partial<typeof use>) => (setDirty(true), setUse((x) => ({ ...x, ...o })));
  const w: EffectWorld = { stats: c.rules.stats, traits: c.rules.traits, bars: c.rules.bars, has: { gauge: (id) => gauges.some((g) => g.id === id), ail: (id) => ails.some((a) => a.id === id) }, ...(got && { revive: got.revive, mutates: got.mut, crit: got.crit, ails: got.ails !== null }) };
  const keys = EFFECT_KEYS.filter((k) => skillFits(k) && !effectOff(k, w) && durationsOf("skill", k).length && (groupOf(k) !== "live" || pickOf(k) !== "gauge" || gauges.length) && (pickOf(k) !== "ail" || ails.length));
  // 효과를 바꾸면 그 효과에 맞는 처음 값으로
  const kindTo = (i: number, k: string) => {
    if (!isEffect(k)) return put(i, LINE_0);
    const kind = pickOf(k);
    const durs = durationsOf("skill", k);
    put(i, {
      k, pick: kind === "stat" ? (c.rules.stats[0]?.id ?? "") : kind === "trait" ? (c.rules.traits[0]?.id ?? "") : kind === "block" ? BLOCK_PICKS[0]! : kind === "act" ? "explore" : kind === "gauge" ? (gauges[0]?.id ?? "") : kind === "ail" ? (ails[0]?.id ?? "") : "",
      unit: unitOf(k) === "p" ? "p" : "n", dur: durs[0]!, durN: durs[0] === "next" ? "1" : "2", rest: [], keep: {}, tg: k === "hp" ? "pick" : skillTargets(k)[0]!, ...(NO_MINUS.has(k) ? { sign: 1 } : {}),
    });
  };
  const always = eff.length > 0 && eff.every((e) => e.k && e.dur === "always");
  // 이어지는 효과가 있어야 겹쳐요(체력 ± 처럼 한 번 바뀌는 것은 겹과 상관없어요)
  const lasts = !always && eff.some((e) => e.k && classOf(e.k) !== "one");
  const effects = eff.map((e) => effectOfLine(e, cond));
  const send = { n: n.trim(), eff: effects, cnt: always ? "inf" : use.cnt, cntN: Number(use.cntN) || 1, cost: always ? "none" : use.cost, costB: use.costB, costI: use.costI, costA: use.costA, costN: Number(use.costN), use: always ? "any" : use.use, stack: lasts ? Number(use.stack) : (raw?.stack ?? L.stack0) } as SkillRaw;
  const checked = checkSkill(send, w, { item: (id) => items.some((x) => x.id === id) });
  const read = effects.map((e) => (e ? validEffect(e, { ctx: "skill" }, w) : null));
  const good = read.flatMap((r) => (r?.ok ? [r.value] : []));
  const nameOf = (id: string) => gauges.find((g) => g.id === id)?.n ?? "";
  const sum = good.map((e) => effectText(e, c.rules, nameOf, (id) => ails.find((a) => a.id === id)?.n ?? "")).join(" + ");
  // 효과 줄에서 걸린 까닭 — 줄이 아직 덜 채워졌으면 그 안내가 먼저
  const fault = !checked.ok && checked.fault ? (T.why as Partial<Record<string, string>>)[checked.fault] : undefined;
  const kind = checked.ok ? skillKind(checked.value, checked.value.eff) : null;
  const noBat = !always && good.length > 0 && good.every((e) => outOfBattle(e.k)) && (use.cnt === "bat" || use.use === "bat" || cond === "inBat");
  const why = checked.ok ? "" : checked.why === "n" ? T.why.n : checked.why === "mix" ? T.why.mix : checked.why === "aim" ? T.why.aim : checked.why === "cost" ? (use.use === "out" && (use.cnt === "bat" || good.some((e) => isFoe(e.tg))) ? T.why.use : use.cost === "item" && !use.costI ? T.why.item : T.why.val) : eff.some((e) => !e.k) ? T.why.k : fault ?? T.why.val;
  const go = async () => {
    if (busy || !checked.ok) return;
    setBusy(true);
    const ok = await act(() => w_skill_set(c.id, raw?.id ?? null, send), raw ? T.saved : T.done, T.fail);
    setBusy(false);
    if (ok) onClose();
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={raw ? T.edit : T.open}
      wide
      keepOnOutside={dirty}
      testId="skill-set"
      footer={
        <>
          <Button onClick={onClose}>{T.stop}</Button>
          <Button tone="solid" disabled={busy || !checked.ok} onClick={() => void go()} data-testid="skill-set-go">
            {raw ? T.save : T.go}
          </Button>
        </>
      }
    >
      <div className={styles.eff}>
        {c.skill ? (
          <p className={world.small} data-testid="skill-wish">
            {T.wish(c.name)}: <b>{c.skill.n}</b> — {c.skill.d}
          </p>
        ) : null}
        <CountField label={T.n} value={n} max={CHAR_LIMITS.skill.n} onChange={(x) => (setDirty(true), setN(x))} testId="skill-set-n" />
        {eff.map((e, i) => {
          const kind = e.k ? pickOf(e.k) : null;
          const u = e.k ? unitOf(e.k) : "x";
          const picks = kind === "stat" ? c.rules.stats.map((s) => [s.id, s.n]) : kind === "trait" ? c.rules.traits.map((s) => [s.id, s.n]) : kind === "block" ? withNow(BLOCK_PICKS, (e.pick || "all") as BlockKey).map((b) => [b, BLOCK_NAME[b]]) : kind === "act" ? ACTS.map((a) => [a, ACT_NAME[a]]) : kind === "gauge" ? gauges.map((g) => [g.id, g.n]) : kind === "ail" ? ails.map((g) => [g.id, g.n]) : [];
          return (
            <fieldset key={i} className={styles.effLine} data-testid={`skill-eff-${i}`}>
              <legend>{T.line(i + 1)}</legend>
              <div className={styles.effGrid}>
                <Pick label={T.k} value={e.k} onChange={(k) => kindTo(i, k)} testId="eff-k">
                  <option value="">{T.choose}</option>
                  {EFFECT_GROUPS.map((g) => {
                    const list = keys.filter((k) => groupOf(k) === g);
                    return list.length ? (
                      <optgroup key={g} label={GROUP_NAME[g]}>
                        {list.map((k) => (
                          <option key={k} value={k}>
                            {effectName(k, c.rules)}
                          </option>
                        ))}
                      </optgroup>
                    ) : null;
                  })}
                </Pick>
                {kind ? (
                  <Pick label={T.pick} value={e.pick} onChange={(pick) => put(i, { pick })} testId="eff-pick">
                    {picks.map(([id, name]) => (
                      <option key={id} value={id}>
                        {name}
                      </option>
                    ))}
                  </Pick>
                ) : null}
                {e.k ? (
                  <Pick label={T.dur} value={e.dur} onChange={(dur) => put(i, { dur: dur as Effect["dur"], ...(dur === "always" && e.kind === "dice" ? { kind: "num", v: "" } : {}), ...((dur === "next") !== (e.dur === "next") ? { durN: dur === "next" ? "1" : "2" } : {}) })} testId="eff-dur">
                    {withNow(durationsOf("skill", e.k), e.dur).map((d) => (
                      <option key={d} value={d}>
                        {T.durs[d as keyof typeof T.durs]}
                      </option>
                    ))}
                  </Pick>
                ) : null}
                {e.dur === "turn" || e.dur === "hour" || (e.k && e.dur === "next") ? <Num label={T.durN[e.dur]} value={e.durN} max={2} onChange={(durN) => put(i, { durN })} testId="eff-durn" /> : null}
                {e.k && e.dur !== "always" ? (
                  <Pick label={T.tg} value={e.tg} onChange={(tg) => put(i, { tg: tg as Effect["tg"] })} testId="eff-tg">
                    {withNow(skillTargets(e.k), e.tg).map((t) => (
                      <option key={t} value={t}>
                        {T.tgs[t as keyof typeof T.tgs] ?? t}
                      </option>
                    ))}
                  </Pick>
                ) : null}
                {e.k && e.dur !== "always" && isMany(e.tg) ? <Num label={T.tgN[e.tg]} value={e.tgN} max={2} onChange={(tgN) => put(i, { tgN })} testId="eff-tgn" /> : null}
                {u !== "x" ? (
                  <>
                    <Pick label={T.val} value={String(e.sign)} onChange={(x) => put(i, { sign: x === "-1" ? -1 : 1 })} testId="eff-sign">
                      <option value="1">{T.plus}</option>
                      {e.k && NO_MINUS.has(e.k) && e.sign === 1 ? null : <option value="-1">{T.minus}</option>}
                    </Pick>
                    <Pick label={T.how} value={e.kind} onChange={(x) => put(i, { kind: x === "dice" ? "dice" : "num", v: "" })} testId="eff-kind">
                      <option value="num">{T.num}</option>
                      {e.dur === "always" && e.kind !== "dice" ? null : <option value="dice">{T.dice}</option>}
                    </Pick>
                    <Num label={e.kind === "dice" ? T.diceN : T.num} value={e.v} max={e.kind === "dice" ? 2 : 3} onChange={(v) => put(i, { v })} testId="eff-v" />
                    {e.kind === "dice" ? (
                      <Pick label={T.sides} value={String(e.m)} onChange={(m) => put(i, { m: Number(m) })} testId="eff-m">
                        {EL.sides.map((m) => (
                          <option key={m} value={m}>
                            D{m}
                          </option>
                        ))}
                      </Pick>
                    ) : null}
                    {u === "n" ? (
                      <Pick label={T.unitL} value={e.unit} onChange={(x) => put(i, { unit: x === "p" ? "p" : "n" })} testId="eff-unit">
                        <option value="n">{T.unit.n}</option>
                        <option value="p">{T.unit.p}</option>
                      </Pick>
                    ) : null}
                    <Pick label={e.sign < 0 ? T.statMinus : T.stat} value={e.stat} onChange={(stat) => put(i, { stat })} testId="eff-stat">
                      <option value="">{e.sign < 0 ? T.noStatMinus : T.noStat}</option>
                      {c.rules.stats.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.n}
                        </option>
                      ))}
                    </Pick>
                  </>
                ) : null}
              </div>
              {e.dur === "turn" ? <p className={world.small} data-testid="eff-turn-say">{T.turnSay}</p> : null}
              {e.k && SLOWS.has(e.k) ? <p className={world.small}>{T.slowSay}</p> : null}
              {e.rest.length ? (
                <p className={world.small} data-testid="eff-rest">
                  {T.rest(partsText({ parts: e.rest, unit: e.unit }, c.rules))}{" "}
                  <Button onClick={() => put(i, { rest: [] })} data-testid="eff-rest-del">
                    {T.restDel}
                  </Button>
                </p>
              ) : null}
              {eff.length > 1 ? (
                <Button onClick={() => (setDirty(true), setEff((a) => a.filter((_, j) => j !== i)))} data-testid="eff-del">
                  {T.del}
                </Button>
              ) : null}
            </fieldset>
          );
        })}
        {eff.length < L.eff ? (
          <Button onClick={() => (setDirty(true), setEff((a) => [...a, LINE_0]))} data-testid="eff-add">
            {T.add}
          </Button>
        ) : null}
        <div className={styles.effGrid}>
          <Pick label={T.cond} value={cond} onChange={(x) => (setDirty(true), setCond(x as EffectCond))} testId="skill-cond">
            {CONDS.map((x) => (
              <option key={x} value={x}>
                {T.conds[x]}
              </option>
            ))}
          </Pick>
          {always ? null : (
            <>
              <Pick label={T.use} value={use.use ?? "any"} onChange={(x) => set({ use: x as SkillRaw["use"] })} testId="skill-use-when">
                {SKILL_USE.map((x) => (
                  <option key={x} value={x}>
                    {T.uses[x]}
                  </option>
                ))}
              </Pick>
              <Pick label={T.cnt} value={use.cnt} onChange={(x) => set({ cnt: x as SkillRaw["cnt"] })} testId="skill-cnt">
                {SKILL_CNT.map((x) => (
                  <option key={x} value={x}>
                    {T.cnts[x]}
                  </option>
                ))}
              </Pick>
              {use.cnt === "day" ? <Num label={T.cntN} value={use.cntN} max={2} onChange={(cntN) => set({ cntN })} testId="skill-cntn" /> : null}
              <Pick label={T.cost} value={use.cost} onChange={(x) => set({ cost: x as SkillRaw["cost"] })} testId="skill-cost">
                {SKILL_COST.map((x) => (
                  <option key={x} value={x}>
                    {T.costs[x]}
                  </option>
                ))}
              </Pick>
              {use.cost === "bar" ? (
                <Pick label={T.costB} value={use.costB} onChange={(x) => set({ costB: x as SkillRaw["costB"] })} testId="skill-costb">
                  {BARS.filter((b) => c.rules.bars[b].on).map((b) => (
                    <option key={b} value={b}>
                      {c.rules.bars[b].n}
                    </option>
                  ))}
                </Pick>
              ) : use.cost === "item" ? (
                <Pick label={T.costI} value={use.costI} onChange={(costI) => set({ costI })} testId="skill-costi">
                  <option value="">{T.choose}</option>
                  {items.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.n}
                    </option>
                  ))}
                </Pick>
              ) : use.cost === "act" ? (
                <Pick label={T.costA} value={use.costA} onChange={(x) => set({ costA: x as SkillRaw["costA"] })} testId="skill-costa">
                  {ACTS.map((a) => (
                    <option key={a} value={a}>
                      {ACT_NAME[a]}
                    </option>
                  ))}
                </Pick>
              ) : null}
              {use.cost !== "none" ? <Num label={T.costN} value={use.costN} max={3} onChange={(costN) => set({ costN })} testId="skill-costn" /> : null}
              {lasts ? <Num label={T.stack} value={use.stack} max={2} onChange={(stack) => set({ stack })} testId="skill-stack" /> : null}
            </>
          )}
        </div>
        {always ? <p className={world.small}>{T.always}</p> : null}
        {lasts && Number(use.stack) ? <p className={world.small} data-testid="skill-stack-say">{T.stackSay(Number(use.stack))}</p> : null}
        <p className={styles.say} data-testid="skill-sum">
          {sum ? T.sum(sum) : T.sumNone}
        </p>
        {kind === "later" || kind === "bat" ? (
          <p className={world.small} data-testid="skill-set-kind">
            {kind === "later" ? T.later : T.bat}
          </p>
        ) : null}
        {noBat ? (
          <p className={world.small} data-testid="skill-set-nobat">
            {T.noBat}
          </p>
        ) : null}
        {why ? (
          <p className={world.err} data-testid="skill-set-why">
            {why}
          </p>
        ) : null}
        <p className={world.small}>{T.foot}</p>
      </div>
    </Dialog>
  );
}
