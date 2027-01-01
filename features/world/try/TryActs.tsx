"use client";
/** 시험에서 할 일(W9-⑤-나) — 진입 누르기 · 장소 옮기기 · 아이템 쓰기 · 시간 보내기와 판정 방식. 막힌 것은 까닭이 보이고, 조건을 무시하고도 할 수 있어요 */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { BT } from "@/lib/world/textBag";
import { TRY } from "@/lib/world/limits";
import { PLACE_KIND_NAME } from "@/lib/world/textPlace";
import { ENTRY_KIND_NAME } from "@/lib/world/textRun";
import { TY } from "@/lib/world/textTry";
import { itemsOf, type TryItem } from "@/lib/world/try/panel";
import { nextDue } from "@/lib/world/try/step";
import type { Shown } from "@/lib/world/try/view";
import gm from "../gm/gm.module.css";
import { PickName } from "../PickName";
import { Segs } from "../set/parts";
import set from "../set/set.module.css";
import { Paged } from "../tool/parts";
import tool from "../tool/tool.module.css";
import world from "../world.module.css";
import css from "./try.module.css";
import { HowPick } from "./TrySetup";
import type { Try } from "./useTry";

const TABS = ["entry", "move", "bag", "time"] as const;
type Tab = (typeof TABS)[number];
type P = { t: Try; v: Shown; who: string; setWho: (id: string) => void };

/** fold = 처음에 접어 둬요(전투 중 — 행동 줄이 위에 있어서) */
export function TryActs(p: P & { fold: boolean }) {
  const [tab, setTab] = useState<Tab | null>(p.fold ? null : "entry");
  const Body = tab && { entry: Entries, move: Move, bag: Items, time: Time }[tab];
  return (
    <>
      <div role="group" aria-label={TY.actList} data-k="tabs" className={`${gm.tabs} ${css.acts}`} data-testid="try-acts">
        {TABS.map((k) => <button key={k} type="button" aria-pressed={k === tab} aria-expanded={k === tab} onClick={() => setTab(k === tab ? null : k)}>{TY.acts[k]}</button>)}
      </div>
      {Body ? <div className={css.act}><Body {...p} /></div> : null}
    </>
  );
}
/** 누구로 — 여럿일 때만 */
function As({ v, who, setWho }: Omit<P, "t">) {
  return v.chars.length > 1 ? <div><p className={set.lab}>{TY.as}</p><Segs label={TY.as} items={v.chars.map((c) => [c.id, c.name] as const)} value={who} off={(id) => v.chars.find((c) => c.id === id)?.body === "dead"} onPick={setWho} testId="try-as" /></div> : null;
}
function Entries({ t, v, who, setWho }: P) {
  const mut = v.chars.find((c) => c.body === "mutated");
  const rest = mut ? v.chars.filter((c) => c.id !== mut.id && c.body === "ok").map((c) => c.id) : [];
  if (v.run)
    return (
      <div className={css.busy} data-testid="try-busy">
        <span>{TY.busy(v.run.n)}</span>
        <Button onClick={() => t.act({ t: "end" })} data-testid="try-end">{TY.endRun}</Button>
      </div>
    );
  return (
    <>
      <As v={v} who={who} setWho={setWho} />
      {mut && rest.length ? <div className={css.busy}><span>{TY.mut}</span><Button onClick={() => t.act({ t: "mut", me: mut.id, to: rest, gm: true })} data-testid="try-mut">{TY.mutGo(mut.name)}</Button></div> : null}
      <Paged
        items={v.rows} none={TY.entNone} find={TY.entFind}
        each={(r) => {
          const open = r.st === "open";
          return (
            <div key={r.id} className={`${tool.row} ${css.ent}`} data-testid="try-ent" data-st={r.st}>
              <span>
                {r.n} <em className={gm.mark} data-soft={open ? undefined : "1"}>{TY.st[r.st]}</em>
                <small>{[ENTRY_KIND_NAME[r.kind], r.here ? "" : TY.entryAny, r.left !== null && r.left > 0 ? TY.left(r.left) : ""].filter(Boolean).join(" · ")}</small>
                {r.why.length ? <small data-testid="try-why">{r.why.join(" · ")}</small> : null}
              </span>
              <Button tone={open ? "solid" : "plain"} disabled={t.busy} aria-label={`${r.n} ${open ? TY.press : TY.force}`} onClick={() => t.press(r.id, who, !open)} data-testid="try-press">{open ? TY.press : TY.force}</Button>
            </div>
          );
        }}
      />
    </>
  );
}
function Move({ t, v }: P) {
  const [to, setTo] = useState("");
  const d = v.dests.find((x) => x.id === to);
  if (!v.dests.length) return <p className={world.small}>{TY.noMove}</p>;
  return (
    <>
      <PickName label={TY.to} value={d ? to : ""} options={v.dests.map((x) => ({ id: x.id, n: x.n, sub: x.why ?? PLACE_KIND_NAME[x.kind as keyof typeof PLACE_KIND_NAME] }))} onPick={setTo} testId="try-to" />
      {d?.why ? <p className={gm.strip} data-testid="try-move-why">{d.why}</p> : null}
      <Button tone={d && !d.why ? "solid" : "plain"} disabled={!d} onClick={() => { if (d && t.act({ t: "move", to: d.id, ...(d.why ? { force: true } : {}) })) setTo(""); }} data-testid="try-move">{d?.why ? TY.goForce : TY.go}</Button>
    </>
  );
}
function Items({ t, v, who, setWho }: P) {
  const [row, setRow] = useState("");
  const items = itemsOf(v.x, who).map((x) => ({ ...x, n: x.i.n }));
  return (
    <>
      <As v={v} who={who} setWho={setWho} />
      <Paged items={items} none={TY.bagNone} find={TY.itemFind} each={(x) => <Item key={`${who}${x.i.id}`} t={t} x={x} who={who} open={row === x.i.id} onOpen={() => setRow(row === x.i.id ? "" : x.i.id)} />} />
    </>
  );
}
function Item({ t, x, who, open, onOpen }: { t: Try; x: TryItem; who: string; open: boolean; onOpen: () => void }) {
  const { i, can, to, max } = x;
  const [aim, setAim] = useState<string[]>([]);
  const picked = aim.length ? aim : to.some((p) => p.id === who) && max === 1 ? [who] : [];
  const go = () => {
    if (can === "equip") t.act({ t: "equip", char: who, row: i.id });
    else if (can === "off") t.act({ t: "off", char: who, row: i.id });
    else if (max && !open) onOpen();
    else t.act({ t: "use", char: who, row: i.id, to: max ? picked : [], n: 1 });
  };
  return (
    <div className={`${tool.row} ${css.ent}`} data-testid="try-item">
      <span>{i.n}<small>{[i.cat, BT.count(i.c), i.when === "bat" ? TY.batOnly : ""].filter(Boolean).join(" · ")}</small></span>
      {can ? <Button tone={can === "use" ? "solid" : "plain"} disabled={open && max > 0 && !picked.length} aria-label={`${i.n} ${can === "use" ? TY.use : can === "equip" ? TY.equip : TY.unequip}`} onClick={go} data-testid="try-use">{can === "use" ? TY.use : can === "equip" ? TY.equip : TY.unequip}</Button> : null}
      {i.slot && can === "off" ? null : <Button aria-label={`${i.n} ${TY.toss}`} onClick={() => t.act({ t: "toss", char: who, row: i.id, n: 1 })}>{TY.toss}</Button>}
      {open && max > 0 ? (
        <div className={`${world.segs} ${css.aims}`} role="group" aria-label={TY.aim(max)}>
          {to.map((p) => <button key={p.id} type="button" aria-pressed={picked.includes(p.id)} onClick={() => setAim(max === 1 ? [p.id] : picked.includes(p.id) ? picked.filter((k) => k !== p.id) : [...picked, p.id].slice(-max))}>{p.n}</button>)}
        </div>
      ) : null}
    </div>
  );
}
function Time({ t }: P) {
  const st = t.st!;
  const due = nextDue(st);
  return (
    <>
      <h3>{TY.time}</h3>
      <div className={css.btns}>
        {due && due.ms > 0 ? <Button tone="solid" onClick={() => t.act({ t: "wait", ms: due.ms })} data-testid="try-due">{due.what === "letter" ? TY.dueLetter(due.ms) : TY.dueGo(TY.due[due.what], due.ms)}</Button> : null}
        {TRY.wait.map((m) => <Button key={m} onClick={() => t.act({ t: "wait", ms: m * 60_000 })} data-testid={`try-wait-${m}`}>{TY.waits(m)}</Button>)}
      </div>
      <p className={world.small}>{TY.timeSay} {st.now > st.from ? TY.passed(st.now - st.from) : ""}</p>
      <HowPick t={t} s={t.set!} />
    </>
  );
}
