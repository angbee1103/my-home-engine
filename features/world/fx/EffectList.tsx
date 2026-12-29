"use client";
/** 효과 줄들 — 한 줄에 글로 보여 주고, 더하기 · 고치기는 큰 효과 창에서(시안 11-4). 넣기 전에 화면이 먼저 검사해서 틀린 효과는 안 들어가요 */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { EFF_0, draftOf, effectOf, type EffDraft, type FxPick } from "@/lib/world/engine/effDraft";
import type { EffectCtx } from "@/lib/world/engine/effects";
import { effectLater } from "@/lib/world/engine/apply";
import type { Effect } from "@/lib/world/engine/types";
import { validEffect } from "@/lib/world/engine/valid";
import type { ItemWhen } from "@/lib/world/keys";
import { LT } from "@/lib/world/textList";
import { UT } from "@/lib/world/textBond";
import world from "../world.module.css";
import { EffectLine } from "./EffectLine";
import styles from "./fx.module.css";

const E = LT.eff;
type Props = { label: string; list: readonly unknown[]; set: (l: unknown[]) => void; ctx: EffectCtx; when?: ItemWhen; self: string; max: number; p: FxPick; say: (e: unknown) => string; coop?: boolean; testId?: string };

export function EffectList({ label, list, set, ctx, when, self, max, p, say, coop, testId }: Props) {
  const [at, setAt] = useState<number | null>(null); // null = 닫힘 · list.length = 새로
  const check = (e: unknown) => validEffect(e, { ctx, when, self, save: true }, p.w);
  const move = (i: number, d: number) => {
    const l = [...list];
    [l[i], l[i + d]] = [l[i + d], l[i]];
    set(l);
  };
  return (
    <div className={styles.win} role="group" aria-label={label} data-testid={testId}>
      {list.length ? (
        <ul className={styles.list}>
          {list.map((e, i) => {
            const r = check(e);
            const later = r.ok && effectLater(r.value as Effect) && !["flag_on", "place_open"].includes(r.value.k);
            return (
              <li key={i} data-bad={r.ok ? undefined : "1"} data-testid="eff-row">
                <span>
                  {say(e)}
                  {r.ok ? null : <small>{E.fault[r.why[0]!]}</small>}
                  {later ? <small>{E.later}</small> : null}
                </span>
                {list.length > 1 ? (
                  <>
                    <Button aria-label={`${say(e)} ${LT.up}`} disabled={i === 0} onClick={() => move(i, -1)}>
                      ↑
                    </Button>
                    <Button aria-label={`${say(e)} ${LT.down}`} disabled={i === list.length - 1} onClick={() => move(i, 1)}>
                      ↓
                    </Button>
                  </>
                ) : null}
                <Button onClick={() => setAt(i)} data-testid="eff-row-edit">
                  {E.edit}
                </Button>
                <Button onClick={() => set(list.filter((_, j) => j !== i))} data-testid="eff-row-del">
                  {E.del}
                </Button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className={world.small}>{E.none}</p>
      )}
      {list.length < max ? (
        <div>
          <Button onClick={() => setAt(list.length)} data-testid="eff-new">
            {E.add}
          </Button>
        </div>
      ) : null}
      {at !== null ? (
        <EffectDialog
          key={at}
          title={at < list.length ? E.winEdit : E.winNew}
          raw={at < list.length ? list[at] : null}
          ctx={ctx}
          when={when}
          p={p}
          say={say}
          coop={coop}
          check={check}
          onClose={() => setAt(null)}
          onDone={(e) => (set(at < list.length ? list.map((x, j) => (j === at ? e : x)) : [...list, e]), setAt(null))}
        />
      ) : null}
    </div>
  );
}

type WinProps = Pick<Props, "ctx" | "when" | "p" | "say" | "coop"> & { title: string; raw: unknown; check: (e: unknown) => ReturnType<typeof validEffect>; onClose: () => void; onDone: (e: Effect) => void };
function EffectDialog({ title, raw, ctx, when, p, say, coop, check, onClose, onDone }: WinProps) {
  const [d, setD] = useState<EffDraft>(() => (raw ? draftOf(raw) : EFF_0));
  const [dirty, setDirty] = useState(false);
  const r = check(effectOf(d, ctx));
  return (
    <Dialog
      open
      onClose={onClose}
      title={title}
      wide
      keepOnOutside={dirty}
      testId="eff-win"
      footer={
        <>
          <Button onClick={onClose}>{E.stop}</Button>
          <Button tone="solid" disabled={!r.ok} onClick={() => r.ok && onDone(r.value)} data-testid="eff-ok">
            {raw ? E.save : E.ok}
          </Button>
        </>
      }
    >
      <div className={styles.win}>
        <EffectLine d={d} set={(x) => (setDirty(true), setD(x))} ctx={ctx} when={when} p={p} coop={coop} />
        <p data-testid="eff-sum">{r.ok ? UT.set.sum(say(r.value)) : null}</p>
        {r.ok ? null : (
          <p className={world.err} data-testid="eff-why">
            {E.fault[r.why[0]!]}
          </p>
        )}
      </div>
    </Dialog>
  );
}
