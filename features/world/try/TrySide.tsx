"use client";
/** 시험 상태(시안 11-7 › 시험 플레이 오른쪽) — 상태(GM 도구의 캐릭터 칸 그대로) · 플래그와 세계 · 지나온 블록. 누르는 대로 바로 바뀌고, 되돌리기로 돌아가요 */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Pager } from "@/components/common/list/Pager";
import { ROUTES } from "@/lib/routes";
import type { EBlock } from "@/lib/world/blockEdit/form";
import { sumBlock } from "@/lib/world/blockEdit/say";
import { FLOW, TRY } from "@/lib/world/limits";
import { BLOCK_NAME } from "@/lib/world/textBlocks";
import { TL } from "@/lib/world/textTool";
import { TY } from "@/lib/world/textTry";
import { facsOf, toolCharOf, toolOf, worldVals } from "@/lib/world/try/panel";
import type { Shown } from "@/lib/world/try/view";
import gm from "../gm/gm.module.css";
import { Segs, Step } from "../set/parts";
import set from "../set/set.module.css";
import { CharPane, countRows, Counts } from "../tool/CharPane";
import { NumRow, OnRow, Paged, type Cell } from "../tool/parts";
import world from "../world.module.css";
import css from "./try.module.css";
import type { Try } from "./useTry";

const TABS = ["chr", "world", "trail"] as const;
type P = { t: Try; v: Shown; who: string; setWho: (id: string) => void; boardId: string };

export function TrySide(p: P) {
  const [tab, setTab] = useState<(typeof TABS)[number]>("chr");
  const Body = { chr: Chr, world: World, trail: Trail }[tab];
  return (
    <aside className={`${gm.pv} ${css.side}`} data-wide="1" aria-label={TY.side} data-testid="try-side">
      <h2 className={gm.pvh}>{TY.side}</h2>
      <div role="group" aria-label={TY.sideList} data-k="tabs" className={gm.tabs} data-testid="try-side-tabs">
        {TABS.map((k) => <button key={k} type="button" aria-pressed={k === tab} onClick={() => setTab(k)}>{TY.sideTabs[k]}</button>)}
      </div>
      <div className={set.form}><Body {...p} /></div>
    </aside>
  );
}
function Chr({ t, v, who, setWho }: P) {
  const b = toolOf(t.se!.w, t.st!, v.x);
  const c = toolCharOf(t.st!, v.x, who);
  const busy = t.st!.rooms.some((r) => r.run);
  const n = [...t.st!.sheets.keys()].length - 1;
  return (
    <>
      <p className={world.small}>{TY.sideSay}</p>
      {v.chars.length > 1 ? <Segs label={TY.chr} items={v.chars.map((x) => [x.id, x.name] as const)} value={who} onPick={setWho} testId="try-chr" /> : null}
      {c ? <CharPane b={b} c={c} dr={t.putTo} /> : null}
      <h3>{TY.mates}</h3>
      {busy ? <p className={world.small}>{TY.matesBusy}</p> : <Step label={TY.mates} value={n} min={0} max={TRY.mates} unit={TY.people} onChange={(k) => t.act({ t: "mates", n: k })} testId="try-mates" />}
    </>
  );
}
function World({ t, v }: P) {
  const st = t.st!;
  const w = t.se!.w;
  const b = toolOf(w, st, v.x);
  const cell: Cell = { dr: t.putTo, vals: worldVals(st, v.x) };
  const facs = facsOf(w, st, v.x);
  const ids = [...st.sheets.keys()];
  const pairs = v.x.wk.sys.pair ? ids.flatMap((x, i) => ids.slice(i + 1).map((y) => ({ x, y, on: st.pairs.some((p) => p.includes(x) && p.includes(y)), n: `${st.sheets.get(x)!.name} · ${st.sheets.get(y)!.name}` }))) : [];
  const flag = (scope: "world" | "room", at: string) => (
    <Paged items={b.flags.filter((f) => f.scope === scope)} none={TY.flagNone} find={TL.flagFind} each={(f) => <OnRow key={f.id} c={cell} p={{ k: "flag", at, x: f.id }} label={f.n} say={[TY.on, TY.off]} />} />
  );
  return (
    <>
      <div><NumRow c={cell} p={{ k: "day", at: "", x: "" }} label={TY.day} min={1} max={FLOW.time.dayMax} /></div>
      {b.tz.length ? <><p className={set.lab}>{TY.tz}</p><Segs label={TY.tz} items={b.tz.map((n, i) => [String(i), n] as const)} value={String(cell.dr.val({ k: "tz", at: st.at, x: "" }, cell.vals))} onPick={(z) => cell.dr.put({ k: "tz", at: st.at, x: "" }, cell.vals, Number(z))} testId="try-side-tz" /></> : null}
      {facs.length ? <><h3>{TY.facs}</h3><div>{facs.map((f) => <Step key={f.id} label={f.n} value={f.lv} min={0} max={f.max} unit="" onChange={(to) => t.act({ t: "lv", fac: f.id, to }, `lv|${f.id}`)} testId="try-side-fac" />)}</div><p className={world.small}>{TY.facSay}</p></> : null}
      <h3>{TY.flags}</h3>
      {flag("world", "")}
      {b.flags.some((f) => f.scope === "room") ? <><h3>{TY.roomFlags}</h3>{flag("room", st.at)}</> : null}
      {pairs.length ? <h3>{TY.pairs}</h3> : null}
      {pairs.map((p) => <Button key={p.n} aria-pressed={p.on} onClick={() => t.act({ t: "pair", a: p.x, b: p.y, on: !p.on })} data-testid="try-pair">{p.n} · {p.on ? TY.pairOn : TY.pairOff}</Button>)}
      <h3>{TY.cnts}</h3>
      <Counts b={b} cell={cell} rows={countRows(b, cell.vals)} />
    </>
  );
}
const find = (l: readonly EBlock[], id: string): EBlock | undefined => { for (const b of l) { const got = b.id === id ? b : b.br.map((x) => find(x.ch, id)).find(Boolean); if (got) return got; } return undefined; };
function Trail({ t, boardId }: P) {
  const st = t.st!;
  const { w, c } = t.se!;
  const [at, setAt] = useState(1);
  const pages = Math.max(1, Math.ceil(st.trail.length / TRY.per));
  const page = Math.min(at, pages);
  const rows = [...st.trail].reverse().slice((page - 1) * TRY.per, page * TRY.per);
  if (!rows.length) return <p className={world.small}>{TY.trailNone}</p>;
  return (
    <>
      <p className={world.small}>{t.onBlock ? TY.trailSay : TY.trailSayNew}</p>
      <ol className={css.trail}>
        {rows.map((r) => {
          const b = find(w.open.get(r.entry)?.blocks ?? [], r.block);
          const body = <><b>{b ? BLOCK_NAME[b.t][0] : TY.mark}</b><small>{[r.n, b ? sumBlock(b, c) : ""].filter(Boolean).join(" · ")}</small></>;
          return <li key={r.k} data-testid="try-trail">{t.onBlock ? <button type="button" onClick={() => t.onBlock!(r.entry, r.block)}>{body}</button> : <a href={ROUTES.worldBlocks(boardId, t.worldId, r.entry, r.block)} target="_blank" rel="noopener">{body}</a>}</li>;
        })}
      </ol>
      <Pager page={page} pages={pages} onGo={setAt} />
    </>
  );
}
