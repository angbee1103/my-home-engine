"use client";
/** 목록 설정 — 아이템의 분류 · 희귀도 / 광기 표를 뽑는 때 / 퀘스트의 게시판 / 유대 설정(시안 11-3 `cfg`). 세계 설정과 같은 규칙 묶음에 저장돼요 */
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/common/Button";
import type { BoardDef, CatDef, RarDef } from "@/lib/world/items";
import { METHODS, RAR_COLORS, type ListKind, type Method, type RarColor } from "@/lib/world/keys";
import { BOARDS, BOND, ITEM_LIMITS as I, MAD } from "@/lib/world/limits";
import { MAD_WHEN, type MadSet } from "@/lib/world/minds";
import { cfgName, type CfgKind } from "@/lib/world/lists/preview";
import type { CfgKey, ListUses } from "@/lib/world/lists/types";
import { rowAt } from "@/lib/world/lists/uses";
import { LK } from "@/lib/world/textKinds";
import { LT } from "@/lib/world/textList";
import { CountField } from "../Field";
import type { Side } from "../gm/GmFrame";
import gm from "../gm/gm.module.css";
import { PickBox } from "../fx/EffectLine";
import { Segs, Step } from "../set/parts";
import world from "../world.module.css";
import { BackBar } from "./EditPane";
import styles from "./lists.module.css";
import { UseList } from "./UseList";
import type { ListDraft } from "./useListDraft";

const C = LT.cfg;
const CFG_OF: Record<CfgKind, readonly CfgKey[]> = { item: ["cats", "rars"], quest: ["boards"], bond_stage: ["bond"], madness: ["madness"] };
type Go = (k: ListKind, it: string) => void;
const K = LK.cfg;
/** 안 쓰는 번호 하나(배포 뒤 못 바꾸는 이름이라 지운 번호도 되도록 안 겹치게 큰 쪽으로) */
const nextId = (l: readonly { id: string }[], p: string) => `${p}${l.reduce((a, x) => Math.max(a, Number(/^[a-z]+(\d+)$/.exec(x.id)?.[1] ?? 0)), 0) + 1}`;
const freshName = (l: readonly { n: string }[], f: (n: number) => string) => {
  let i = 1;
  while (l.some((x) => x.n === f(i))) i++;
  return f(i);
};

export function CfgPane({ kind, dr, go, back, side, setSide }: { kind: CfgKind; dr: ListDraft; go: Go; back: () => void; side: Side; setSide: (s: Side) => void }) {
  const { cats, rars, madness, boards, bond } = dr.ctx.lists;
  const bad = dr.cfgBad?.why;
  const mine = CFG_OF[kind].filter((k) => dr.cfg[k]);
  return (
    <>
      <BackBar title={cfgName(kind)} back={back} side={side} setSide={setSide}>
        {mine.length ? (
          <Button onClick={() => mine.forEach(dr.undoCfg)} data-testid="list-cfg-undo">
            {LT.undoOne}
          </Button>
        ) : null}
      </BackBar>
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
              ask={(x) => dr.whoUses(rowAt({ k: "cats", id: x.id }), dr.base.lists.cats.some((y) => y.id === x.id))}
              go={go}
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
              ask={(x) => dr.whoUses(rowAt({ k: "rars", id: x.id }), dr.base.lists.rars.some((y) => y.id === x.id))}
              go={go}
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
        ) : kind === "quest" ? (
          <>
            <Rows<BoardDef>
              list={boards}
              set={(l) => dr.setCfg("boards", l)}
              ask={(x) => dr.whoUses(rowAt({ k: "boards", id: x.id }), dr.base.lists.boards.some((y) => y.id === x.id))}
              go={go}
              max={BOARDS.max}
              min={0}
              name={BOARDS.name}
              label={K.boardN}
              add={K.addBoard}
              make={(l) => ({ id: nextId(l, "b"), n: freshName(l, K.newBoard), m: "gm", c: 3, h: 24 })}
              testId="cfg-boards"
            >
              {(x, put) => (
                <>
                  <PickBox label={K.m} value={x.m} onChange={(m) => put({ m: m as BoardDef["m"] })} testId="cfg-m">
                    <option value="gm">{K.ms.gm}</option>
                    <option value="rand">{K.ms.rand}</option>
                  </PickBox>
                  {x.m === "rand" ? (
                    <>
                      <Step label={K.c} value={x.c} {...BOARDS.n} unit={LK.u.ea} onChange={(c) => put({ c })} />
                      <Step label={K.h} value={x.h} {...BOARDS.h} unit={LK.u.hour} onChange={(h) => put({ h })} />
                    </>
                  ) : null}
                </>
              )}
            </Rows>
            <p className={world.small}>{K.boardSay}</p>
          </>
        ) : kind === "bond_stage" ? (
          <>
            <CountField label={K.bondN} value={bond.name} max={BOND.name} placeholder={K.bondPh} onChange={(name) => dr.setCfg("bond", { ...bond, name })} err={bond.name.trim() ? undefined : LT.why.name} testId="cfg-bond-name" />
            <Step label={K.max} value={bond.max} {...BOND.max} unit="" onChange={(max) => dr.setCfg("bond", { ...bond, max })} testId="cfg-bond-max" />
            {(["upChk", "upBat", "upHeal"] as const).map((k) => (
              <Step key={k} label={K[k]} value={bond[k]} {...BOND.up} unit="+" onChange={(n) => dr.setCfg("bond", { ...bond, [k]: n })} testId={`cfg-bond-${k}`} />
            ))}
            <p className={world.small}>{K.bondSay}</p>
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

type RowsProps<T> = { list: T[]; set: (l: T[]) => void; /** 빼기 전에 — 쓰는 곳 */ ask: (x: T) => Promise<ListUses>; go: Go; max: number; /** 남아 있어야 하는 줄(처음 값 1) */ min?: number; name: number; label: string; add: string; make: (l: T[]) => T; testId: string; children: (x: T, put: (o: Partial<T>) => void) => React.ReactNode };
function Rows<T extends { id: string; n: string }>({ list, set, ask, go, max, min = 1, name, label, add, make, testId, children }: RowsProps<T>) {
  /** 못 뺀 줄 — 그 줄 바로 아래에 쓰는 곳을 보여요 */
  const [stop, setStop] = useState<{ id: string; u: ListUses } | null>(null);
  // 묻는 사이에 다른 줄을 고쳤거나 뺐어도 그것까지 그대로
  const now = useRef(list);
  useEffect(() => {
    now.current = list;
  }, [list]);
  const cut = async (x: T) => {
    const u = await ask(x);
    if (u.n) return setStop({ id: x.id, u });
    setStop(null);
    set(now.current.filter((y) => y.id !== x.id));
  };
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
                <Button aria-label={`${x.n} ${LT.eff.del}`} disabled={list.length <= min} onClick={() => void cut(x)}>
                  {LT.eff.del}
                </Button>
              </span>
              {stop?.id === x.id ? (
                <div className={styles.stop} role="alert" data-testid="cfg-stop">
                  <p className={gm.strip} data-bad="1">
                    {LT.uses.stopRow(x.n)}
                  </p>
                  <UseList refs={stop.u.refs} go={go} />
                  {stop.u.refs.some((u) => u.at === "entry") ? <p className={world.small}>{LT.uses.stopTogo}</p> : null}
                </div>
              ) : null}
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
