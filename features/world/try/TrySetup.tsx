"use client";
/** 시험 플레이를 시작하기 전(시안 11-7 › 시험 플레이) — 시작 · 시험 캐릭터 · 세계 상태 / 오른쪽은 바로 누를 진입과 고른 설정 */
import { useMemo, useState } from "react";
import { Button, ButtonLink } from "@/components/common/Button";
import { ROUTES } from "@/lib/routes";
import { dayLabel, tzName } from "@/lib/world/day";
import type { BarKey } from "@/lib/world/keys";
import { BARS } from "@/lib/world/keys";
import { BAR, FLOW, TOOL, TRY } from "@/lib/world/limits";
import { condSay } from "@/lib/world/lists/more";
import { ENTRY_KIND_NAME } from "@/lib/world/textRun";
import { TY } from "@/lib/world/textTry";
import { JUDGES, LUCKS, ME, WHOS, type TrySetup as Setup } from "@/lib/world/try/form";
import { facsOf } from "@/lib/world/try/panel";
import { startTry } from "@/lib/world/try/state";
import { entryRow, look } from "@/lib/world/try/view";
import gm from "../gm/gm.module.css";
import { Kv, Pv } from "../gm/Pv";
import { PickName } from "../PickName";
import { Segs, Step } from "../set/parts";
import set from "../set/set.module.css";
import { Paged } from "../tool/parts";
import tool from "../tool/tool.module.css";
import world from "../world.module.css";
import type { Try } from "./useTry";

const TABS = ["start", "who", "world"] as const;
type P = { t: Try; s: Setup };

/** 자료를 받는 중 · 못 받음 */
export function TryWait({ t }: { t: Try }) {
  return t.fail ? (
    <div className={gm.none} data-testid="try-fail"><p>{TY.loadFail}</p><Button onClick={t.again}>{TY.retry}</Button></div>
  ) : <p className={gm.none} role="status">{TY.loading}</p>;
}
export function TrySetup({ t, s }: P) {
  const [tab, setTab] = useState<(typeof TABS)[number]>("start");
  const Body = { start: Start, who: Who, world: World }[tab];
  return (
    <>
      <p className={gm.strip} data-testid="try-banner">{TY.banner} {t.own ? TY.unsaved : TY.saved}</p>
      <div role="group" aria-label={TY.tabList} data-k="tabs" className={gm.tabs} data-testid="try-tabs">
        {TABS.map((k) => <button key={k} type="button" aria-pressed={k === tab} onClick={() => setTab(k)}>{TY.tabs[k]}</button>)}
      </div>
      <Body t={t} s={s} />
    </>
  );
}
function Start({ t, s }: P) {
  const w = t.w!;
  const entries = w.order.map((id) => w.open.get(id)!).filter((e) => e.place === null || e.place === s.place);
  return (
    <>
      <div>
        <p className={set.lab}>{TY.place}</p>
        <PickName label={TY.place} value={s.place} options={[{ id: "", n: TY.placeNo }, ...w.set.list.filter((p) => !p.isArea).map((p) => ({ id: p.id, n: p.name }))]} onPick={(place) => t.edit({ place, entry: w.open.get(s.entry)?.place === null ? s.entry : "" })} testId="try-place" />
      </div>
      <div>
        <p className={set.lab}>{TY.entry}</p>
        <PickName label={TY.entry} value={s.entry} options={[{ id: "", n: TY.entryNo }, ...entries.map((e) => ({ id: e.id, n: e.n, sub: [ENTRY_KIND_NAME[e.kind], e.place === null ? TY.entryAny : "", e.draft ? TY.draft : ""].filter(Boolean).join(" · ") }))]} onPick={(entry) => t.edit({ entry })} testId="try-entry" />
      </div>
      <HowPick t={t} s={s} />
    </>
  );
}
/** 판정 · 확률을 어떻게 — 시험 중에도 같은 칸 */
export function HowPick({ t, s }: P) {
  return (
    <>
      <h3>{TY.judge}</h3>
      <Segs label={TY.judge} items={JUDGES.map((k) => [k, TY.judges[k]] as const)} value={s.judge} onPick={(judge) => t.edit({ judge })} testId="try-judge" />
      <p className={world.small}>{TY.judgeSay[s.judge]}</p>
      <h3>{TY.luck}</h3>
      <Segs label={TY.luck} items={LUCKS.map((k) => [k, TY.lucks[k]] as const)} value={s.luck} onPick={(luck) => t.edit({ luck })} testId="try-luck" />
      <p className={world.small}>{TY.luckSay[s.luck]}</p>
    </>
  );
}
function Who({ t, s }: P) {
  const { rules } = t.w!.defs;
  const can = t.base!.chars.length > 0;
  return (
    <>
      <Step label={TY.mates} value={s.mates} min={0} max={TRY.mates} unit={TY.people} onChange={(mates) => t.edit({ mates })} testId="try-mates" />
      <p className={world.small}>{TY.matesSay}</p>
      <h3>{TY.who}</h3>
      <Segs label={TY.who} items={WHOS.map((k) => [k, TY.whos[k]] as const)} value={s.who} off={(k) => k === "copy" && !can} onPick={(who) => t.edit({ who, ...(who === "copy" && !s.copy ? { copy: t.base!.chars[0]!.id } : {}) })} testId="try-who" />
      <p className={world.small}>{TY.whoSay[s.who]}{can ? "" : ` ${TY.copyOff}`}</p>
      {s.who === "copy" ? <PickName label={TY.copyPick} value={s.copy} options={t.base!.chars.map((c) => ({ id: c.id, n: c.n, sub: [c.by, c.dead ? TY.dead : ""].filter(Boolean).join(" · ") }))} onPick={(copy) => t.edit({ copy })} testId="try-copy" /> : null}
      {s.who === "set" ? (
        <>
          <h3>{TY.stats}</h3>
          <div>{rules.stats.map((x) => <Step key={x.id} label={x.n} value={s.stats[x.id] ?? 1} min={1} max={10} unit="" onChange={(n) => t.edit({ stats: { ...s.stats, [x.id]: n } })} testId="try-stat" />)}</div>
          <h3>{TY.bars}</h3>
          <div>{BARS.filter((k) => rules.bars[k].on).map((k: BarKey) => <Step key={k} label={rules.bars[k].n} value={s.bars[k] ?? rules.bars[k].start} min={BAR.min} max={BAR.max} unit="" step={5} onChange={(n) => t.edit({ bars: { ...s.bars, [k]: n } })} testId={`try-bar-${k}`} />)}</div>
          <Bag t={t} s={s} />
        </>
      ) : null}
    </>
  );
}
function Bag({ t, s }: P) {
  const [item, setItem] = useState("");
  const [g, setG] = useState("0");
  const items = useMemo(() => t.base!.list.filter((r) => r.kind === "item" && !r.draft).map((r) => ({ id: r.id, n: r.name })), [t.base]);
  const nameOf = (id: string) => items.find((x) => x.id === id)?.n ?? "";
  const { craft } = look0(t, s).kit;
  const grades = craft?.craftOn ? craft.craftN.slice(0, look0(t, s).kit.item(item)?.effG?.length ?? 0) : [];
  const put = () => (t.edit({ bag: [...s.bag, { item, g: grades.length ? Number(g) : null, n: 1 }] }), setItem(""), setG("0"));
  return (
    <>
      <h3>{TY.bag}</h3>
      {s.bag.length ? s.bag.map((b, i) => (
        <div key={i} className={tool.row}>
          <span>{nameOf(b.item)}{b.g !== null ? <small>{craft?.craftN[b.g]}</small> : null}</span>
          <Step label={nameOf(b.item)} value={b.n} min={TOOL.give.min} max={TOOL.give.max} unit={TY.unit} onChange={(n) => t.edit({ bag: s.bag.map((x, k) => (k === i ? { ...x, n } : x)) })} />
          <Button aria-label={TY.bagOut(nameOf(b.item))} onClick={() => t.edit({ bag: s.bag.filter((_, k) => k !== i) })}>×</Button>
        </div>
      )) : <p className={world.small}>{TY.bagNone}</p>}
      <PickName label={TY.bagAdd} value={item} options={items} onPick={(id) => (setItem(id), setG("0"))} testId="try-give" />
      {grades.length > 1 ? <Segs label={TY.grade} items={grades.map((n, i) => [String(i), n] as const)} value={g} onPick={setG} /> : null}
      <Button disabled={!item || s.bag.length >= TOOL.puts} onClick={put} data-testid="try-give-go">{TY.bagGo}</Button>
    </>
  );
}
/** 지금 설정으로 막 시작한 모습(보기만) */
const look0 = (t: Try, s: Setup) => look(t.w!, startTry(t.w!, { ...s, who: s.who === "copy" ? "even" : s.who }, null, 0));

function World({ t, s }: P) {
  const w = t.w!;
  const x = look0(t, s);
  const facs = facsOf(w, startTry(w, { ...s, who: "even", mates: 0 }, null, 0), x);
  return (
    <>
      <Step label={TY.day} value={s.day} min={1} max={FLOW.time.dayMax} unit="" onChange={(day) => t.edit({ day })} testId="try-day" />
      {x.wk.dayRules.tzOn ? <><p className={set.lab}>{TY.tz}</p><Segs label={TY.tz} items={x.wk.dayRules.tzN.map((n, i) => [String(i), n] as const)} value={String(s.tz)} onPick={(v) => t.edit({ tz: Number(v) })} testId="try-tz" /></> : null}
      {facs.length ? <><h3>{TY.facs}</h3><div>{facs.map((f) => <Step key={f.id} label={f.n} value={f.lv} min={0} max={f.max} unit="" onChange={(n) => t.edit({ lv: { ...s.lv, [f.id]: n } })} testId="try-fac" />)}</div><p className={world.small}>{TY.facSay}</p></> : null}
      <h3>{TY.flagsIn}</h3>
      <Paged
        items={w.flags} none={TY.flagNone} find={TY.flagsIn}
        each={(f) => {
          const on = s.on.includes(f.id);
          return (
            <div key={f.id} className={tool.row} data-testid="try-flag">
              <button type="button" role="switch" aria-checked={on} aria-label={f.n} className={tool.sw} onClick={() => t.edit({ on: on ? s.on.filter((i) => i !== f.id) : [...s.on, f.id] })}>
                <i aria-hidden="true" /><span>{f.n}<small>{on ? TY.on : TY.off}</small></span>
              </button>
            </div>
          );
        }}
      />
    </>
  );
}

/** 바로 누를 진입 · 고른 설정 */
export function TrySetupPv({ t, s, boardId }: P & { boardId: string }) {
  const w = t.w!;
  const c = t.c!;
  const x = look0(t, s);
  const o = s.entry ? w.open.get(s.entry) : undefined;
  const e = o && w.entry(s.entry);
  const row = e ? entryRow(w, x, e, ME, c) : null;
  const copy = t.base!.chars.find((k) => k.id === s.copy)?.n ?? "";
  return (
    <Pv where={TY.pre} testId="try-pre">
      {o && e && row ? (
        <div className={gm.card}>
          <b>{o.n}</b>
          <p>{ENTRY_KIND_NAME[o.kind]}</p>
          <h3>{TY.conds}</h3>
          {e.conds.length ? <div className={gm.chips}>{e.conds.map((k, i) => <span key={i} className={gm.chip}>{condSay(k, c)}</span>)}</div> : <p>{TY.condNone}</p>}
          {row.st !== "open" ? <p className={gm.strip} data-testid="try-pre-why">{TY.preShut(TY.seen[row.st])} {row.why.join(" · ")}</p> : null}
          {t.onBlock ? null : <ButtonLink href={ROUTES.worldBlocks(boardId, t.worldId, o.id)}>{TY.ed}</ButtonLink>}
        </div>
      ) : <p className={world.small}>{TY.preNone}</p>}
      <h3>{TY.sum}</h3>
      <Kv
        rows={[
          [TY.sumK.start, [w.set.by.get(s.place)?.name ?? TY.noPlace, o?.n].filter(Boolean).join(" › ")],
          [TY.sumK.who, s.who === "copy" ? TY.copied(copy) : TY.whos[s.who]],
          [TY.sumK.mates, s.mates ? `${s.mates}${TY.people}` : TY.alone],
          [TY.sumK.judge, TY.judges[s.judge]], [TY.sumK.luck, TY.lucks[s.luck]],
          [TY.sumK.world, [dayLabel(x.wk.dayRules, s.day), tzName(x.wk.dayRules, s.tz), TY.flagN(s.on.length)].filter(Boolean).join(" · ")],
        ]}
      />
    </Pv>
  );
}
export function TryStart({ t, s }: P) {
  const e = s.entry ? t.w!.open.get(s.entry) : undefined;
  return (
    <div className={gm.foot} role="region" aria-label={TY.sec}>
      <small>{TY.banner.split(" — ")[0]}</small>
      <span className={world.space} />
      <Button tone="solid" disabled={t.busy || (s.who === "copy" && !s.copy)} onClick={t.start} data-testid="try-start">{TY.start(e?.n ?? t.w!.set.by.get(s.place)?.name ?? "", !!e)}</Button>
    </div>
  );
}
