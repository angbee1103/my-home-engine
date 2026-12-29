"use client";
/** 수치 조각 — 숫자 · 주사위만(적과 펫의 공격력 · 추적자의 피해). 조각은 차례대로 더하고 빼요 */
import { Button } from "@/components/common/Button";
import { EFFECT } from "@/lib/world/limits";
import type { Raw } from "@/lib/world/lists/spec";
import { LK } from "@/lib/world/textKinds";
import { PickBox, TextNum } from "../fx/EffectLine";
import fx from "../fx/fx.module.css";
import styles from "./lists.module.css";

const T = LK.parts;
export function PartsField({ label, v, set, testId }: { label: string; v: unknown; set: (x: unknown) => void; testId: string }) {
  const list = Array.isArray(v) ? (v as Raw[]) : [];
  const put = (i: number, o: Raw) => set(list.map((x, j) => (j === i ? { ...x, ...o } : x)));
  return (
    <div data-testid={testId}>
      <p className={styles.lab}>{label}</p>
      <ul className={styles.rows}>
        {list.map((x, i) => (
          <li key={i}>
            <div className={fx.grid}>
              <PickBox label={T.sign} value={String(x.sign ?? 1)} onChange={(s) => put(i, { sign: Number(s) })}>
                <option value="1">{T.plus}</option>
                <option value="-1">{T.minus}</option>
              </PickBox>
              <PickBox label={T.how} value={String(x.kind)} onChange={(k) => set(list.map((y, j) => (j === i ? (k === "dice" ? { sign: x.sign, kind: "dice", v: 1, m: 6 } : { sign: x.sign, kind: "num", v: 1 }) : y)))} testId={`${testId}-how`}>
                <option value="num">{T.num}</option>
                <option value="dice">{T.dice}</option>
              </PickBox>
              <TextNum label={x.kind === "dice" ? T.n : T.v} value={typeof x.v === "number" ? String(x.v) : ""} max={x.kind === "dice" ? 2 : 5} onChange={(s) => put(i, { v: s === "" ? null : Number(s) })} testId={`${testId}-v`} />
              {x.kind === "dice" ? (
                <PickBox label={T.m} value={String(x.m)} onChange={(m) => put(i, { m: Number(m) })} testId={`${testId}-m`}>
                  {EFFECT.sides.map((m) => (
                    <option key={m} value={m}>
                      D{m}
                    </option>
                  ))}
                </PickBox>
              ) : null}
            </div>
            {list.length > 1 ? <Button onClick={() => set(list.filter((_, j) => j !== i))}>{T.del}</Button> : null}
          </li>
        ))}
      </ul>
      {list.length < EFFECT.parts ? (
        <Button onClick={() => set([...list, { sign: 1, kind: "num", v: 1 }])} data-testid={`${testId}-add`}>
          {T.add}
        </Button>
      ) : null}
    </div>
  );
}
