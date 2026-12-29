"use client";
/**
 * GM의 스킬 효과 붙이기 · 고치기 창(W7-⑤ · 시안 World-Char "스킬 효과 붙이기" · D11-W7-4 2장 ② · D11-W7-5) — 주인이 적은 글을 위에 두고, 이름을 다듬고 효과(SKILL.eff줄까지) · 횟수 · 비용을 정해요.
 * - 고르는 목록은 이 세계에서 쓸 수 있는 효과만(꺼진 상태의 효과는 안 나와요). 검사는 서버와 같은 함수(checkSkill)로 미리 하고, 마지막 답은 서버예요(Y140).
 * - 효과 한 줄의 칸은 목록 관리의 큰 효과 창과 같은 부품이에요(fx/EffectLine.tsx — W9-②에서 바꿈). 켜지는 때는 효과마다 따로.
 * - 말이 안 되는 조합은 고르는 칸에 처음부터 안 나와요(적에게 못 거는 효과의 "적" · 빼기가 안 먹는 효과의 "− 빼기" · 판정 보너스의 "%" … — W7-⑦ · D11-W7-5 12-7 ⑥). 전에 붙인 것에 그런 값이 있으면 그 값을 보여 주고 고치라고 알려요.
 * - 늘 붙어 있는 효과는 본인에게만 · 횟수와 비용이 없어요. 아래에 "이렇게 돼요" 한 줄로 결과를 보여 줘요.
 */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { useDoor } from "@/lib/data/useDoor";
import { w_items, w_skill_set } from "@/lib/world/data";
import { EFF_0, draftOf, effectOf, type EffDraft, type FxPick } from "@/lib/world/engine/effDraft";
import { ACTS, classOf, isFoe } from "@/lib/world/engine/effects";
import { effectText } from "@/lib/world/engine/skillText";
import { validEffect, type EffectWorld } from "@/lib/world/engine/valid";
import { BARS } from "@/lib/world/keys";
import { CHAR_LIMITS, SKILL as L } from "@/lib/world/limits";
import { SKILL_CNT, SKILL_COST, SKILL_USE, checkSkill, outOfBattle, skillKind } from "@/lib/world/skills";
import { UT } from "@/lib/world/textBond";
import { LT } from "@/lib/world/textList";
import { ACT_NAME } from "@/lib/world/textTime";
import type { CharView, SkillRaw } from "@/lib/world/types";
import { CountField } from "../Field";
import { EffectLine, PickBox as Pick, TextNum as Num } from "../fx/EffectLine";
import { useAct } from "../useAct";
import world from "../world.module.css";
import styles from "./char.module.css";

const T = UT.set;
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
  const [eff, setEff] = useState<EffDraft[]>(() => (raw?.eff.length ? raw.eff.map(draftOf) : [EFF_0]));
  const [use, setUse] = useState<Omit<SkillRaw, "n" | "eff" | "cntN" | "costN" | "stack"> & { cntN: string; costN: string; stack: string }>(() => ({ cnt: raw?.cnt ?? "inf", cntN: String(raw?.cntN ?? 1), cost: raw?.cost ?? "none", costB: raw?.costB ?? "hp", costI: raw?.costI ?? "", costA: raw?.costA ?? "explore", costN: String(raw?.costN ?? 5), use: raw?.use ?? "any", stack: String(raw?.stack ?? L.stack0) }));
  const [dirty, setDirty] = useState(false);
  const put = (i: number, o: EffDraft) => (setDirty(true), setEff((a) => a.map((x, j) => (j === i ? o : x))));
  const set = (o: Partial<typeof use>) => (setDirty(true), setUse((x) => ({ ...x, ...o })));
  const w: EffectWorld = { stats: c.rules.stats, traits: c.rules.traits, bars: c.rules.bars, has: { gauge: (id) => gauges.some((g) => g.id === id), ail: (id) => ails.some((a) => a.id === id) }, ...(got && { revive: got.revive, mutates: got.mut, crit: got.crit, ails: got.ails !== null }) };
  const p: FxPick = { rules: c.rules, w, of: { gauge: gauges, ail: ails }, tz: [] };
  const always = eff.length > 0 && eff.every((e) => e.k && e.dur === "always");
  // 이어지는 효과가 있어야 겹쳐요(체력 ± 처럼 한 번 바뀌는 것은 겹과 상관없어요)
  const lasts = !always && eff.some((e) => e.k && classOf(e.k) !== "one");
  const effects = eff.map((e) => effectOf(e, "skill"));
  const send = { n: n.trim(), eff: effects, cnt: always ? "inf" : use.cnt, cntN: Number(use.cntN) || 1, cost: always ? "none" : use.cost, costB: use.costB, costI: use.costI, costA: use.costA, costN: Number(use.costN), use: always ? "any" : use.use, stack: lasts ? Number(use.stack) : (raw?.stack ?? L.stack0) } as SkillRaw;
  const checked = checkSkill(send, w, { item: (id) => items.some((x) => x.id === id) });
  const read = effects.map((e) => (e ? validEffect(e, { ctx: "skill" }, w) : null));
  const good = read.flatMap((r) => (r?.ok ? [r.value] : []));
  const nameOf = (id: string) => gauges.find((g) => g.id === id)?.n ?? "";
  const sum = good.map((e) => effectText(e, c.rules, nameOf, (id) => ails.find((a) => a.id === id)?.n ?? "")).join(" + ");
  // 효과 줄에서 걸린 까닭 — 줄이 아직 덜 채워졌으면 그 안내가 먼저
  const fault = !checked.ok && checked.fault ? ((T.why as Partial<Record<string, string>>)[checked.fault] ?? LT.eff.fault[checked.fault]) : undefined;
  const kind = checked.ok ? skillKind(checked.value, checked.value.eff) : null;
  const noBat = !always && good.length > 0 && good.every((e) => outOfBattle(e.k)) && (use.cnt === "bat" || use.use === "bat" || good.some((e) => e.cond === "inBat"));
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
        {eff.map((e, i) => (
          <fieldset key={i} className={styles.effLine} data-testid={`skill-eff-${i}`}>
            <legend>{T.line(i + 1)}</legend>
            <EffectLine d={e} set={(o) => put(i, o)} ctx="skill" p={p} />
            {eff.length > 1 ? (
              <Button onClick={() => (setDirty(true), setEff((a) => a.filter((_, j) => j !== i)))} data-testid="eff-del">
                {T.del}
              </Button>
            ) : null}
          </fieldset>
        ))}
        {eff.length < L.eff ? (
          <Button onClick={() => (setDirty(true), setEff((a) => [...a, EFF_0]))} data-testid="eff-add">
            {T.add}
          </Button>
        ) : null}
        <div className={styles.effGrid}>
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
