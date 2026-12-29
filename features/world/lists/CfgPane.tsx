"use client";
/** 목록 설정 — 아이템의 분류 · 희귀도 / 광기 표를 뽑는 때(시안 11-3 `cfg`). 세계 설정과 같은 규칙 묶음에 저장돼요 */
import { Button } from "@/components/common/Button";
import type { CatDef, RarDef } from "@/lib/world/items";
import { METHODS, RAR_COLORS, type Method, type RarColor } from "@/lib/world/keys";
import { ITEM_LIMITS as I, MAD } from "@/lib/world/limits";
import { MAD_WHEN, type MadSet } from "@/lib/world/minds";
import { LT } from "@/lib/world/textList";
import { CountField } from "../Field";
import type { Side } from "../gm/GmFrame";
import gm from "../gm/gm.module.css";
import { PickBox } from "../fx/EffectLine";
import { Segs, Step } from "../set/parts";
import world from "../world.module.css";
import { BackBar } from "./EditPane";
import styles from "./lists.module.css";
import type { ListDraft } from "./useListDraft";

const C = LT.cfg;
/** 안 쓰는 번호 하나(배포 뒤 못 바꾸는 이름이라 지운 번호도 되도록 안 겹치게 큰 쪽으로) */
const nextId = (l: readonly { id: string }[], p: string) => `${p}${l.reduce((a, x) => Math.max(a, Number(/^[a-z]+(\d+)$/.exec(x.id)?.[1] ?? 0)), 0) + 1}`;
const freshName = (l: readonly { n: string }[], f: (n: number) => string) => {
  let i = 1;
  while (l.some((x) => x.n === f(i))) i++;
  return f(i);
};

export function CfgPane({ kind, dr, back, side, setSide }: { kind: "item" | "madness"; dr: ListDraft; back: () => void; side: Side; setSide: (s: Side) => void }) {
  const { cats, rars, madness } = dr.ctx.lists;
  const bad = dr.cfgBad?.why;
  return (
    <>
      <BackBar title={C[kind]} back={back} side={side} setSide={setSide} />
      {bad ? (
        <p className={gm.strip} data-bad="1">
          {bad}
        </p>
      ) : null}
      <div className={`${gm.scroll} ${styles.form}`} data-testid="list-cfg-pane">
        {kind === "item" ? (
          <>
            <h3>{C.cats}</h3>
            <Rows<CatDef>
              list={cats}
              set={(l) => dr.setCfg("cats", l)}
              max={I.cats.max}
              name={I.catName}
              label={C.catN}
              add={C.addCat}
              make={(l) => ({ id: nextId(l, "c"), n: freshName(l, C.newCat), m: "use", a: "" })}
              testId="cfg-cats"
            >
              {(x, put) => (
                <>
                  <PickBox label={C.m} value={x.m} onChange={(m) => put({ m: m as Method, ...(m === "equip" ? {} : { a: "" }) })} testId="cfg-m">
                    {METHODS.map((m) => (
                      <option key={m} value={m}>
                        {LT.method[m][0]}
                      </option>
                    ))}
                  </PickBox>
                  {x.m === "equip" ? (
                    <PickBox label={C.a} value={x.a} onChange={(a) => put({ a })}>
                      <option value="">{C.a0}</option>
                      {dr.base.rules.stats.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.n}
                        </option>
                      ))}
                    </PickBox>
                  ) : null}
                  <p className={world.small}>{LT.method[x.m][1]}</p>
                </>
              )}
            </Rows>
            <h3>{C.rars}</h3>
            <Rows<RarDef>
              list={rars}
              set={(l) => dr.setCfg("rars", l)}
              max={I.rars.max}
              name={I.rarName}
              label={C.rarN}
              add={C.addRar}
              make={(l) => ({ id: nextId(l, "r"), n: freshName(l, C.newRar), c: "gray", w: 1 })}
              testId="cfg-rars"
            >
              {(x, put) => (
                <>
                  <PickBox label={C.c} value={x.c} onChange={(c) => put({ c: c as RarColor })}>
                    {RAR_COLORS.map((c) => (
                      <option key={c} value={c}>
                        {C.colors[c]}
                      </option>
                    ))}
                  </PickBox>
                  <Step label={C.w} value={x.w} {...I.weight} unit="" onChange={(w) => put({ w })} />
                </>
              )}
            </Rows>
            <p className={world.small}>{C.wSay}</p>
            <p className={world.small}>{C.catSay}</p>
          </>
        ) : (
          <>
            <p className={styles.lab}>{C.when}</p>
            <Segs label={C.when} items={C.whens.filter(([k]) => (MAD_WHEN as readonly string[]).includes(k)) as readonly (readonly [MadSet["when"], string])[]} value={madness.when} onPick={(when) => dr.setCfg("madness", { ...madness, when })} testId="cfg-when" />
            {madness.when === "zero" ? null : <Step label={C.n} value={madness.n} {...MAD.n} unit="" onChange={(n) => dr.setCfg("madness", { ...madness, n })} testId="cfg-n" />}
            <p className={world.small}>{C.whenSay}</p>
          </>
        )}
      </div>
    </>
  );
}

type RowsProps<T> = { list: T[]; set: (l: T[]) => void; max: number; name: number; label: string; add: string; make: (l: T[]) => T; testId: string; children: (x: T, put: (o: Partial<T>) => void) => React.ReactNode };
function Rows<T extends { id: string; n: string }>({ list, set, max, name, label, add, make, testId, children }: RowsProps<T>) {
  const move = (i: number, d: number) => {
    const l = [...list];
    [l[i], l[i + d]] = [l[i + d]!, l[i]!];
    set(l);
  };
  return (
    <div data-testid={testId}>
      <ul className={`${styles.rows} ${styles.cfgRows}`}>
        {list.map((x, i) => {
          const put = (o: Partial<T>) => set(list.map((y, j) => (j === i ? { ...y, ...o } : y)));
          const dup = list.some((y, j) => j !== i && y.n.trim() === x.n.trim());
          return (
            <li key={x.id}>
              <CountField label={label} value={x.n} max={name} onChange={(n) => put({ n } as Partial<T>)} err={!x.n.trim() ? LT.why.name : dup ? LT.why.taken : undefined} />
              {children(x, put)}
              <span className={styles.btns}>
                <Button aria-label={`${x.n} ${LT.up}`} disabled={i === 0} onClick={() => move(i, -1)}>
                  ↑
                </Button>
                <Button aria-label={`${x.n} ${LT.down}`} disabled={i === list.length - 1} onClick={() => move(i, 1)}>
                  ↓
                </Button>
                <Button aria-label={`${x.n} ${LT.eff.del}`} disabled={list.length <= 1} onClick={() => set(list.filter((_, j) => j !== i))}>
                  {LT.eff.del}
                </Button>
              </span>
            </li>
          );
        })}
      </ul>
      {list.length < max ? (
        <Button onClick={() => set([...list, make(list)])} data-testid={`${testId}-add`}>
          {add}
        </Button>
      ) : null}
    </div>
  );
}
