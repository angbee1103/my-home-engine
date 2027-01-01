"use client";
/** 캐릭터 고치기(시안 11-7 첫 칸) — 캐릭터를 고르고 다섯 탭(상태 · 스탯과 특성 · 아이템과 화폐 · 플래그와 횟수 · 관계와 퀘스트) */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { replaceQuery, useQueryParam } from "@/components/common/list/useListQuery";
import { w_answer } from "@/lib/world/data";
import { bondPair } from "@/lib/world/bonds";
import { BAG, BAR, FAVOR, MUT, TOOL } from "@/lib/world/limits";
import { TL } from "@/lib/world/textTool";
import { TY } from "@/lib/world/textTry";
import { inFight, keyOf, onDead, QUEST_ST, type ToolBase, type ToolChar, type ToolKind, type ToolVal } from "@/lib/world/tool/form";
import gm from "../gm/gm.module.css";
import { PickName } from "../PickName";
import { Segs, Step } from "../set/parts";
import set from "../set/set.module.css";
import { useAct } from "../useAct";
import world from "../world.module.css";
import { NumRow, OnRow, Paged, type Cell } from "./parts";
import css from "./tool.module.css";
import type { PutTo } from "./useToolDraft";

const TABS = ["bar", "st", "bag", "flag", "rel"] as const;
type Tab = (typeof TABS)[number];
type Props = { b: ToolBase; c: ToolChar; dr: PutTo };
type Part = Props & { cell: Cell; /** 그 칸을 지금 못 고치나 */ off: (k: ToolKind) => boolean };

/** 누구를 — 이름을 쓰거나 ▾로 */
export function CharPick({ b, id }: { b: ToolBase; id: string }) {
  const r0 = useQueryParam("r");
  // 대화방에서 왔으면(?r=) 그 방의 캐릭터부터
  const here = b.rooms.find((r) => r.id === r0)?.chars ?? [];
  return (
    <div>
      <p className={set.lab}>{TL.who}</p>
      <PickName label={TL.who} value={id} options={[...b.chars].sort((x, y) => Number(here.includes(y.id)) - Number(here.includes(x.id))).map((x) => ({ id: x.id, n: x.n, sub: [x.by, x.dead ? TL.dead : ""].filter(Boolean).join(" · ") }))} onPick={(c) => replaceQuery({ c })} testId="tool-who" />
    </div>
  );
}

export function CharPane({ b, c, dr }: Props) {
  const raw = useQueryParam("t");
  const tab: Tab = (TABS as readonly string[]).includes(raw) ? (raw as Tab) : "bar";
  const cell: Cell = { dr, vals: c.vals };
  const dead = c.dead && dr.val({ k: "life", at: c.id, x: "" }, c.vals) !== true;
  const busy = !!c.fight && !c.fight.paused;
  const off = (k: ToolKind) => (dead && !onDead(k)) || (busy && inFight(k));
  const Body = { bar: Bars, st: Stats, bag: Bag, flag: Flags, rel: Bonds }[tab];
  return (
    <>
      <div className={css.chips}>
        {dr.now ? null : <span>{TL.by(c.by)}</span>}
        <span>{c.room ? TL.room(c.room.n) : TL.noRoom}</span>
        {c.dead ? <span data-bad="1">{TL.dead}</span> : null}
      </div>
      <div role="group" aria-label={TL.tabList} data-k="tabs" className={gm.tabs} data-testid="tool-tabs">
        {TABS.map((k) => <button key={k} type="button" aria-pressed={k === tab} onClick={() => replaceQuery({ t: k })}>{TL.tabs[k]}</button>)}
      </div>
      {c.fight && (tab === "bar" || tab === "st") ? <Fighting f={c.fight} /> : null}
      {dead && (tab === "bar" || tab === "st" || tab === "rel") ? <p className={gm.strip} data-testid="tool-dead">{TL.deadSay}</p> : null}
      <Body key={c.id} b={b} c={c} dr={dr} cell={cell} off={off} />
    </>
  );
}

/** 전투 중인 캐릭터 — 여기서 바로 멈추고 다시 이어요(바꿀 것에 안 들어가고 바로 돼요) */
function Fighting({ f }: { f: NonNullable<ToolChar["fight"]> }) {
  const act = useAct();
  const [busy, setBusy] = useState(false);
  const label = f.paused ? TL.resume : TL.pause;
  const go = async () => {
    setBusy(true);
    await act(() => w_answer(f.id, f.block, { t: "pause", on: !f.paused }, null), f.paused ? TL.resumed : TL.paused);
    setBusy(false);
  };
  return (
    <div className={css.alert} data-testid="tool-fighting">
      <span>{TL.fight(f.n, f.paused)}</span>
      <Button disabled={busy} onClick={() => void go()} data-testid="tool-pause">{label}</Button>
    </div>
  );
}

function Bars({ b, c, dr, cell, off }: Part) {
  const at = c.id;
  const life = { k: "life", at, x: "" } as const;
  const up = c.dead && dr.val(life, c.vals) === true;
  const mut = { k: "mut", at, x: "" } as const;
  const has = Number(c.vals[keyOf(mut)] ?? 0);
  const mads = b.mads.filter((m) => c.vals[keyOf({ k: "mad", at, x: m.id })] === true);
  return (
    <>
      {c.dead ? (
        <div>
          <Button aria-pressed={up} onClick={() => dr.put(life, c.vals, !up)} data-testid="tool-revive">{up ? TL.reviveBack : TL.revive(b.revive)}</Button>
          <p className={world.small}>{TL.reviveSay}</p>
        </div>
      ) : null}
      <h3>{TL.bars}</h3>
      <div>{b.bars.map((x) => <NumRow key={x.k} c={cell} p={{ k: "bar", at, x: x.k }} label={x.n} min={BAR.min} max={BAR.max} off={off("bar")} />)}</div>
      {has ? (
        <>
          <h3>{TL.mut}</h3>
          <div>
            {dr.val(mut, c.vals) === 0 ? null : <NumRow c={cell} p={mut} label={TL.grace} min={1} max={MUT.grace.max} off={off("mut")} />}
            <p className={world.small}>{TL.mutSay(has)}</p>
            <Button disabled={off("mut")} aria-pressed={dr.val(mut, c.vals) === 0} onClick={() => dr.put(mut, c.vals, dr.val(mut, c.vals) === 0 ? has : 0)} data-testid="tool-cure">{dr.val(mut, c.vals) === 0 ? TL.mutBack : TL.mutCure}</Button>
          </div>
        </>
      ) : null}
      {b.gauges.length ? <><h3>{TL.gauges}</h3><div>{b.gauges.map((x) => <NumRow key={x.id} c={cell} p={{ k: "gauge", at, x: x.id }} label={x.n} min={BAR.min} max={BAR.max} off={off("gauge")} />)}</div></> : null}
      {b.ails.length ? <><h3>{TL.ails}</h3><Paged items={b.ails} none="" each={(x) => <OnRow key={x.id} c={cell} p={{ k: "ail", at, x: x.id }} label={x.n} say={[TL.ailOn, TL.ailOff]} off={off("ail")} />} /></> : null}
      {mads.length ? (
        <>
          <h3>{TL.mads}</h3>
          <div>
            {mads.map((x) => {
              const p = { k: "mad", at, x: x.id } as const;
              const gone = dr.val(p, c.vals) === false;
              return (
                <div key={x.id} className={css.row} data-on={gone ? "1" : undefined}>
                  <span>{x.n}</span>
                  <Button disabled={off("mad")} aria-label={`${x.n} ${gone ? TL.back : TL.madDel}`} onClick={() => dr.put(p, c.vals, gone)}>{gone ? TL.back : TL.madDel}</Button>
                </div>
              );
            })}
          </div>
          <p className={world.small}>{TL.madSay}</p>
        </>
      ) : null}
    </>
  );
}

function Stats({ b, c, dr, cell, off }: Part) {
  const at = c.id;
  const sum = (k: "stat" | "trait", l: ToolBase["stats"]) => l.reduce((n, x) => n + Number(dr.val({ k, at, x: x.id }, c.vals)), 0);
  const total = sum("stat", b.stats) + sum("trait", b.traits);
  return (
    <>
      <h3>{TL.stats}</h3>
      <div>{b.stats.map((x) => <NumRow key={x.id} c={cell} p={{ k: "stat", at, x: x.id }} label={x.n} min={1} max={10} off={off("stat")} />)}</div>
      {b.traits.length ? <><h3>{TL.traits}</h3><div>{b.traits.map((x) => <NumRow key={x.id} c={cell} p={{ k: "trait", at, x: x.id }} label={x.n} min={0} max={10} off={off("trait")} />)}</div></> : null}
      <p className={world.small}>{[TL.sum(total, b.total), total === b.total ? "" : TL.sumSay].filter(Boolean).join(" · ")}</p>
    </>
  );
}

function Bag({ b, c, dr, cell }: Part) {
  const [x, setX] = useState("");
  const [g, setG] = useState("0");
  const [n, setN] = useState(1);
  const it = b.items.find((i) => i.id === x);
  const grades = it?.g ? b.grades.slice(0, it.g) : [];
  const give = () => {
    if (!dr.give(c.id, x, grades.length ? Number(g) : null, n)) return;
    setX("");
    setN(1);
    setG("0");
  };
  return (
    <>
      <h3>{TL.coin}</h3>
      <div><NumRow c={cell} p={{ k: "coin", at: c.id, x: "" }} label={b.coin} min={0} max={BAG.moneyMax} step={10} /></div>
      <h3>{TL.give}</h3>
      <PickName label={TL.give} value={x} options={b.items.map((i) => ({ id: i.id, n: i.n, sub: i.cat }))} onPick={(id) => (setX(id), setG("0"))} testId="tool-give" />
      {grades.length ? <Segs label={TL.giveG} items={grades.map((l, i) => [String(i), l] as const)} value={g} onPick={setG} testId="tool-give-g" /> : null}
      <Step label={TL.giveN} value={n} min={TOOL.give.min} max={TOOL.give.max} unit={TL.unit} onChange={setN} testId="tool-give-n" />
      {b.bag && c.used >= b.bag ? <p className={world.err}>{TL.full}</p> : null}
      <Button disabled={!it} onClick={give} data-testid="tool-give-go">{dr.now ? TY.give : TL.giveGo}</Button>
      <h3>{TL.bag(c.used, b.bag)}</h3>
      <Paged items={c.bag} none={TL.bagNone} each={(r) => <div key={r.id} className={css.row}><span>{r.n}{r.sub ? <small>{r.sub}</small> : null}</span><b>{r.c.toLocaleString("ko-KR")}</b></div>} />
      {c.claims.length ? <><h3>{TL.claims}</h3><div>{c.claims.map((r, i) => <div key={i} className={css.row}><span>{r.n}</span><b>{r.c.toLocaleString("ko-KR")}</b></div>)}</div></> : null}
      {dr.now ? null : <p className={world.small}>{TL.noTake}</p>}
    </>
  );
}

/** 쓴 진입 횟수 — 세계 진행의 칸도 같이 써요 */
export function Counts({ b, cell, rows }: { b: ToolBase; cell: Cell; rows: { at: string; x: string; n: string }[] }) {
  return (
    <Paged
      items={rows}
      none={TL.cntNone}
      each={(r) => {
        const p = { k: "cnt", at: r.at, x: r.x } as const;
        const gone = cell.dr.val(p, cell.vals) === 0;
        return (
          <div key={`${r.at}${r.x}`} className={css.row} data-on={gone ? "1" : undefined} data-testid="put-cnt">
            <span>{r.n}<small>{[r.at && b.rooms.find((x) => x.id === r.at)?.n, TL.cntN(Number(cell.dr.was(p, cell.vals)))].filter(Boolean).join(" · ")}</small></span>
            <Button aria-label={`${r.n} ${gone ? TL.cntBack : TL.cntGo}`} onClick={() => cell.dr.put(p, cell.vals, gone ? cell.dr.was(p, cell.vals) : 0)}>{gone ? TL.cntBack : TL.cntGo}</Button>
          </div>
        );
      }}
    />
  );
}
export const countRows = (b: ToolBase, vals: Record<string, ToolVal>) =>
  Object.keys(vals).flatMap((k) => {
    const [t, at, x] = k.split("|");
    return t === "cnt" ? [{ at: at!, x: x!, n: b.entries.find((e) => e.id === x!.split(":")[1])?.n || TL.noEntry }] : [];
  });

function Flags({ b, c, dr, cell, off }: Part) {
  const acts = b.acts.map((a) => ({ ...a, p: { k: "act", at: c.id, x: a.k } as const, used: Number(c.vals[keyOf({ k: "act", at: c.id, x: a.k })] ?? 0) }));
  return (
    <>
      <h3>{TL.acts}</h3>
      {acts.length ? (
        <div>
          {acts.map((a) => {
            const on = a.used > 0 && dr.val(a.p, c.vals) === 0;
            return (
              <div key={a.k} className={css.row} data-on={on ? "1" : undefined} data-testid="put-act">
                <span>{a.n}<small>{TL.left(Math.max(0, a.max - a.used), a.max)}{a.used ? "" : ` · ${TL.actFull}`}</small></span>
                <Button disabled={!a.used || off("act")} aria-label={`${a.n} ${on ? TL.fillBack : TL.fill}`} onClick={() => dr.put(a.p, c.vals, on ? a.used : 0)}>{on ? TL.fillBack : TL.fill}</Button>
              </div>
            );
          })}
        </div>
      ) : <p className={world.small}>{TL.actNone}</p>}
      <h3>{TL.flags}</h3>
      <Paged items={b.flags.filter((f) => f.scope === "char")} none={TL.flagNone} find={TL.flagFind} each={(f) => <OnRow key={f.id} c={cell} p={{ k: "flag", at: c.id, x: f.id }} label={f.n} say={[TL.say.on, TL.say.off]} />} />
      {dr.now ? null : <p className={world.small}>{TL.flagSay} {TL.flagSecret}</p>}
      <h3>{TL.cnts}</h3>
      <Counts b={b} cell={cell} rows={countRows(b, c.vals)} />
    </>
  );
}

function Bonds({ b, c, dr, cell, off }: Part) {
  const at = c.id;
  const petk = { k: "petk", at, x: "" } as const;
  const own = String(c.vals[keyOf(petk)] ?? "");
  const pet = b.pets?.find((p) => p.id === own);
  const next = String(dr.val(petk, c.vals));
  const others = b.chars.filter((x) => x.id !== at && !x.dead);
  if (!b.mpcs.length && !b.bond && !b.quests && !b.pets) return <p className={gm.none}>{TL.relNone}</p>;
  return (
    <>
      {b.mpcs.length ? <><h3>{TL.favor}</h3><Paged items={b.mpcs} none="" find={TL.favorFind} each={(m) => <NumRow key={m.id} c={cell} p={{ k: "favor", at, x: m.id }} label={m.n} min={FAVOR.min} max={FAVOR.max} off={off("favor")} />} /></> : null}
      {b.bond && others.length ? (
        <>
          <h3>{TL.bond(b.bond.n)}</h3>
          <Paged
            items={others} none="" find={TL.whoFind}
            each={(o) => {
              const [x, y] = bondPair(at, o.id);
              return <NumRow key={o.id} c={cell} p={{ k: "bond", at: x, x: y }} label={o.n} min={0} max={b.bond!.max} off={off("bond")} />;
            }}
          />
          <p className={world.small}>{TL.bondSay}</p>
        </>
      ) : null}
      {b.quests?.length ? (
        <>
          <h3>{TL.quests}</h3>
          <Paged
            items={b.quests} none="" find={TL.questFind}
            each={(q) => {
              const p = { k: "quest", at, x: q.id } as const;
              return (
                <div key={q.id} className={`${css.row} ${css.wrap}`} data-on={dr.puts[keyOf(p)] ? "1" : undefined} data-testid="put-quest">
                  <span>{q.n}</span>
                  <Segs label={q.n} items={QUEST_ST.map((s) => [s, TL.qst[s]!] as const)} value={dr.val(p, c.vals) as (typeof QUEST_ST)[number]} off={() => off("quest")} onPick={(v) => dr.put(p, c.vals, v)} />
                </div>
              );
            }}
          />
          <p className={world.small}>{TL.questSay}</p>
        </>
      ) : null}
      {b.pets ? (
        <>
          <h3>{TL.pet}</h3>
          {pet ? (
            <div>
              <NumRow c={cell} p={{ k: "pet", at, x: "" }} label={TL.petHp(pet.n)} min={1} max={pet.hp} off={off("pet") || next === ""} />
              <p />
              <Button disabled={off("petk")} aria-pressed={next === ""} onClick={() => (dr.drop(keyOf({ k: "pet", at, x: "" })), dr.put(petk, c.vals, next === "" ? own : ""))} data-testid="tool-pet-drop">{next === "" ? TL.petBack : TL.petDrop}</Button>
            </div>
          ) : (
            <>
              <p className={world.small}>{TL.petNone}</p>
              {b.pets.length && !off("petk") ? (
                <div className={css.chips}>
                  <PickName label={TL.petGive} value={next} options={b.pets} onPick={(id) => dr.put(petk, c.vals, id)} testId="tool-pet" />
                  {next ? <Button onClick={() => dr.put(petk, c.vals, "")}>{TL.petPick}</Button> : null}
                </div>
              ) : null}
            </>
          )}
        </>
      ) : null}
    </>
  );
}
