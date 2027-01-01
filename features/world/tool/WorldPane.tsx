"use client";
/** 세계 진행(시안 11-7 셋째 칸) — 시간 · 플래그는 바꿀 것에 모이고, 전투 · 제한시간 · 추적자는 누르는 대로 바로 돼요(도는 것이라 모아 두면 이미 지나가요) */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { replaceQuery, useQueryParam } from "@/components/common/list/useListQuery";
import { useDoor } from "@/lib/data/useDoor";
import { w_answer, w_flag_uses, w_timer_stop, w_tool_fix, w_track_stop } from "@/lib/world/data";
import { FLOW, TOOL } from "@/lib/world/limits";
import { BE } from "@/lib/world/textBlocks";
import { KIND_NAME, LT } from "@/lib/world/textList";
import { TL } from "@/lib/world/textTool";
import { keyOf, type ToolBase, type ToolFight, type ToolVal, type ToolWorld } from "@/lib/world/tool/form";
import gm from "../gm/gm.module.css";
import { UseLink } from "../gm/GmWhere";
import lists from "../lists/lists.module.css";
import { NumBox } from "../NumBox";
import { PickName } from "../PickName";
import { Segs } from "../set/parts";
import { useAct } from "../useAct";
import world from "../world.module.css";
import { countRows, Counts } from "./CharPane";
import { NumRow, OnRow, Paged, type Cell } from "./parts";
import css from "./tool.module.css";
import type { ToolDraft } from "./useToolDraft";

const TABS = ["time", "flag", "fight", "etc"] as const;
type Tab = (typeof TABS)[number];
/** 세계의 지금 값 — 일차 · 시간대도 같은 모양으로 */
export const worldVals = (w: ToolWorld): Record<string, ToolVal> => ({ ...w.vals, [keyOf({ k: "day", at: "", x: "" })]: w.day, ...Object.fromEntries(w.rooms.map((r) => [keyOf({ k: "tz", at: r.id, x: "" }), r.tz])) });

export function WorldPane({ worldId, b, w, dr }: { worldId: string; b: ToolBase; w: ToolWorld; dr: ToolDraft }) {
  const raw = useQueryParam("t");
  const tab: Tab = (TABS as readonly string[]).includes(raw) ? (raw as Tab) : "time";
  const cell: Cell = { dr, vals: worldVals(w) };
  return (
    <>
      <div role="group" aria-label={TL.wtabList} data-k="tabs" className={gm.tabs} data-testid="tool-tabs">
        {TABS.map((k) => <button key={k} type="button" aria-pressed={k === tab} onClick={() => replaceQuery({ t: k })}>{TL.wtabs[k]}</button>)}
      </div>
      {tab === "time" ? <Time b={b} w={w} cell={cell} /> : tab === "flag" ? <WorldFlags worldId={worldId} b={b} cell={cell} /> : tab === "fight" ? <Fights w={w} /> : <Etc worldId={worldId} b={b} w={w} cell={cell} />}
    </>
  );
}

function Time({ b, w, cell }: { b: ToolBase; w: ToolWorld; cell: Cell }) {
  return (
    <>
      <h3>{TL.day}</h3>
      <div><NumRow c={cell} p={{ k: "day", at: "", x: "" }} label={TL.day} min={1} max={FLOW.time.dayMax} /></div>
      <p className={world.small}>{TL.daySay}</p>
      <h3>{TL.tz}</h3>
      {b.tz.length ? (
        <Paged
          items={w.rooms} none={TL.rooms}
          each={(r) => {
            const p = { k: "tz", at: r.id, x: "" } as const;
            return (
              <div key={r.id} className={`${css.row} ${css.wrap}`} data-on={cell.dr.puts[keyOf(p)] ? "1" : undefined} data-testid="put-tz">
                <span>{r.n}<small>{[r.place, TL.people(r.people)].filter(Boolean).join(" · ")}</small></span>
                <Segs label={`${r.n} ${TL.tz}`} items={b.tz.map((n, i) => [String(i), n] as const)} value={String(cell.dr.val(p, cell.vals))} onPick={(v) => cell.dr.put(p, cell.vals, Number(v))} />
              </div>
            );
          }}
        />
      ) : <p className={world.small}>{TL.tzOff}</p>}
    </>
  );
}

function WorldFlags({ worldId, b, cell }: { worldId: string; b: ToolBase; cell: Cell }) {
  const [scope, setScope] = useState<"world" | "room">("world");
  const r0 = useQueryParam("r");
  const [room, setRoom] = useState(b.rooms.some((r) => r.id === r0) ? r0 : (b.rooms[0]?.id ?? ""));
  const [open, setOpen] = useState("");
  const at = scope === "world" ? "" : room;
  const rows = b.flags.filter((f) => f.scope === scope);
  const on = rows.filter((f) => cell.dr.val({ k: "flag", at, x: f.id }, cell.vals) === true).length;
  return (
    <>
      <Segs label={TL.scope} items={(["world", "room"] as const).map((k) => [k, TL.scopes[k]] as const)} value={scope} onPick={setScope} testId="tool-scope" />
      {scope === "room" && b.rooms.length ? <PickName label={TL.toRoom} value={room} options={b.rooms.map((r) => ({ id: r.id, n: r.n, sub: r.place }))} onPick={setRoom} testId="tool-room" /> : null}
      {scope === "room" && !b.rooms.length ? <p className={world.small}>{TL.rooms}</p> : (
        <>
          <p className={world.small}>{TL.flagOn(on, rows.length)}</p>
          <Paged
            key={at} items={rows} none={TL.flagNo} find={TL.flagFind}
            each={(f) => (
              <div key={f.id}>
                <OnRow c={cell} p={{ k: "flag", at, x: f.id }} label={f.n} say={[TL.say.on, TL.say.off]}>
                  <Button aria-expanded={open === f.id} aria-label={`${f.n} ${TL.uses}`} onClick={() => setOpen(open === f.id ? "" : f.id)}>{TL.uses}</Button>
                </OnRow>
                {open === f.id ? <Uses worldId={worldId} flag={f.id} /> : null}
              </div>
            )}
          />
        </>
      )}
    </>
  );
}
/** 그 플래그를 켜고 끄는 곳 · 보는 곳 */
function Uses({ worldId, flag }: { worldId: string; flag: string }) {
  const q = useDoor("w_flag_uses", [worldId, flag], () => w_flag_uses(worldId, flag), true, true);
  if (!q.data?.ok) return null;
  const T = BE.flags;
  const refs = q.data.data.refs;
  return (
    <div className={css.uses} data-testid="tool-uses">
      {([true, false] as const).map((on) => {
        const list = refs.filter((x) => x.on === on);
        return (
          <div key={String(on)}>
            <p className={lists.lab}>{on ? T.on : T.see}</p>
            {list.length ? (
              <ul className={lists.uses}>
                {list.map((x) => {
                  const n = x.at === "set" ? T.at.set : x.at === "list" ? `${KIND_NAME[x.kind!]} · ${x.n || LT.noName}` : `${T.at[x.at]} · ${x.n || LT.noName}`;
                  return <li key={`${x.at}${x.id}`}>{x.at === "entry" || x.at === "place" ? <UseLink at={x.at} id={x.id}>{n}</UseLink> : <span>{n}</span>}</li>;
                })}
              </ul>
            ) : <p className={world.small}>{T.nobody}</p>}
          </div>
        );
      })}
    </div>
  );
}

const leftOf = (f: ToolFight) => Math.max(0, Math.ceil((f.left ?? 0) / 1000));
function Fights({ w }: { w: ToolWorld }) {
  return (
    <>
      <p className={gm.strip}>{TL.now}</p>
      {w.fights.length ? w.fights.map((f) => <OneFight key={`${f.room}${f.paused}${f.round}${f.left}${f.foes.map((x) => x.hp).join()}`} f={f} />) : <p className={gm.none}>{TL.fightNone}</p>}
      {w.fights.length ? <p className={world.small}>{TL.fightSay}</p> : null}
    </>
  );
}
function OneFight({ f }: { f: ToolFight }) {
  const act = useAct();
  const [busy, setBusy] = useState(false);
  const [hp, setHp] = useState<Record<string, number>>({});
  const [round, setRound] = useState(f.round);
  const [left, setLeft] = useState(leftOf(f));
  const can = f.paused && !f.spar;
  const foes = Object.fromEntries(Object.entries(hp).filter(([id, n]) => f.foes.find((x) => x.id === id)?.hp !== n));
  const n = Object.keys(foes).length + (round !== f.round ? 1 : 0) + (left !== leftOf(f) ? 1 : 0);
  const run = async (go: () => Promise<boolean>) => (setBusy(true), await go(), setBusy(false));
  const num = (label: string, value: number, min: number, max: number, on: (n: number) => void, was: number) => (
    <div className={css.row} data-on={value !== was ? "1" : undefined} key={label}>
      <span>{label}{value !== was ? <small>{TL.was(String(was))}</small> : null}</span>
      <Button aria-label={TL.less(label)} disabled={!can || value <= min} onClick={() => on(value - 1)}>−</Button>
      {can ? <NumBox label={label} value={value} min={min} max={max} onSet={on} /> : <b className={css.fixed}>{value}</b>}
      <Button aria-label={TL.more(label)} disabled={!can || value >= max} onClick={() => on(value + 1)}>+</Button>
    </div>
  );
  return (
    <section className={css.fight} data-testid="tool-fight">
      <div className={css.fightHead}>
        <span><b>{f.n}</b><small>{TL.fightAt(f.round, f.paused)}</small></span>
        <Button disabled={busy} onClick={() => void run(() => act(() => w_answer(f.room, f.block, { t: "pause", on: !f.paused }, null), f.paused ? TL.resumed : TL.paused))} data-testid="tool-fight-pause">{f.paused ? TL.resume : TL.pause}</Button>
      </div>
      {f.spar ? <p className={world.small}>{TL.spar}</p> : (
        <>
          {f.foes.map((x, i) => x.ch || x.hp <= 0
            ? <div key={x.id} className={css.row}><span>{x.n}</span><small>{x.ch ? TL.foeCh : TL.foeOut}</small></div>
            : num(f.foes.filter((y) => y.n === x.n).length > 1 ? `${x.n} (${i + 1})` : x.n, hp[x.id] ?? x.hp, 1, x.max, (v) => setHp((s) => ({ ...s, [x.id]: v })), x.hp))}
          {num(TL.round, round, 1, TOOL.round, setRound, f.round)}
          {f.paused ? num(TL.leftMin, left, 1, f.max, setLeft, leftOf(f)) : null}
          <Button tone="solid" disabled={!can || !n || busy} onClick={() => void run(() => act(() => w_tool_fix(f.room, { t: "battle", ...(Object.keys(foes).length ? { foes } : {}), ...(round !== f.round ? { round } : {}), ...(left !== leftOf(f) ? { left } : {}) }), TL.fixed))} data-testid="tool-fight-fix">{TL.fix}</Button>
        </>
      )}
    </section>
  );
}

function Etc({ worldId, b, w, cell }: { worldId: string; b: ToolBase; w: ToolWorld; cell: Cell }) {
  const act = useAct();
  const [busy, setBusy] = useState(false);
  const run = async (go: () => Promise<boolean>) => (setBusy(true), await go(), setBusy(false));
  return (
    <>
      <h3>{TL.timers}</h3>
      {w.timers.length ? w.timers.map((t) => <OneTimer key={`${t.id}${t.ends}`} t={t} />) : <p className={world.small}>{TL.timerNone}</p>}
      <h3>{TL.hunt}</h3>
      {w.huntOn ? (
        <div>
          <div className={css.row} data-testid="tool-hunt">
            <span>{w.hunt ? TL.huntOn : TL.huntStop}</span>
            <Button disabled={busy} onClick={() => void run(() => act(() => w_track_stop(worldId, w.hunt), w.hunt ? TL.huntStop : TL.huntOn))}>{w.hunt ? TL.huntOffGo : TL.huntOnGo}</Button>
          </div>
          <p className={world.small}>{TL.huntSay}</p>
        </div>
      ) : <p className={world.small}>{TL.huntOff}</p>}
      <p className={world.small}>{TL.nowTwo}</p>
      <h3>{TL.cntRooms}</h3>
      <Counts b={b} cell={cell} rows={countRows(b, cell.vals)} />
    </>
  );
}
function OneTimer({ t }: { t: ToolWorld["timers"][number] }) {
  const act = useAct();
  const [busy, setBusy] = useState(false);
  const [secs, setSecs] = useState(() => Math.max(1, Math.ceil((Date.parse(t.ends) - Date.now()) / 1000)));
  const run = async (go: () => Promise<boolean>) => (setBusy(true), await go(), setBusy(false));
  return (
    <div className={`${css.row} ${css.wrap}`} data-testid="tool-timer">
      <span>{t.label || TL.timers}<small>{t.n}</small></span>
      <label className={css.secs}><small>{TL.secs}</small><NumBox label={`${t.label || TL.timers} ${TL.secs}`} value={secs} min={1} max={FLOW.timer.n.max * 60} onSet={setSecs} /></label>
      <Button disabled={busy} onClick={() => void run(() => act(() => w_tool_fix(t.id, { t: "timer", secs }), TL.fixed))} data-testid="tool-timer-fix">{TL.fix}</Button>
      <Button tone="danger" disabled={busy} onClick={() => void run(() => act(() => w_timer_stop(t.id), TL.timerStopped))}>{TL.timerStop}</Button>
    </div>
  );
}
