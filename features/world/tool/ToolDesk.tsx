"use client";
/**
 * GM 도구(시안 11-7 · 11-8 — W9-⑤) — 주소 `/b/<게시판>/<세계>/tool?s=<칸>&c=<캐릭터>&t=<탭>&r=<대화방>`. GM과 공동 GM만(그 밖에는 "없는 것처럼").
 * - 바꿀 것을 모았다가 [적용] 한 번에. 전부 되거나 전부 안 돼요(문이 지켜요). 준비 중인 세계는 기록 · 점검만, 완결된 세계도 그래요.
 * - PC: 칸 · 고치는 곳 · 바꿀 것 미리보기 / 폰: 칸 목록 → 고치는 곳(미리보기는 적용 창에서).
 */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { DoorGate } from "@/components/common/Gate";
import { replaceQuery, useQueryParam } from "@/components/common/list/useListQuery";
import { Icon } from "@/components/icons/Icon";
import { useDoor } from "@/lib/data/useDoor";
import { ROUTES } from "@/lib/routes";
import { useDocTitle } from "@/lib/shell/title";
import { w_get, w_tool_base, w_tool_char, w_tool_world } from "@/lib/world/data";
import { BAR, TOOL } from "@/lib/world/limits";
import { TL } from "@/lib/world/textTool";
import { TY } from "@/lib/world/textTry";
import type { ToolBase, ToolChar, ToolWorld } from "@/lib/world/tool/form";
import type { WorldDetail } from "@/lib/world/types";
import { GmFrame, SideTabs, type Side } from "../gm/GmFrame";
import gm from "../gm/gm.module.css";
import { Kv, Meter, Pv } from "../gm/Pv";
import set from "../set/set.module.css";
import { useLeaveAsk } from "../set/useLeaveAsk";
import { useTryView } from "../try/TryParts";
import { useTry, type Try } from "../try/useTry";
import { WorldOff } from "../WorldOff";
import { ApplyBar, HeldList } from "./ApplyBar";
import { BulkPane, BulkPv, useBulk } from "./BulkPane";
import { CharPane, CharPick } from "./CharPane";
import { CheckPane } from "./CheckPane";
import { LogPane } from "./LogPane";
import { useToolDraft, type ToolDraft } from "./useToolDraft";
import { WorldPane, worldVals } from "./WorldPane";

const SECS = ["chr", "bulk", "world", "log", "try", "check"] as const;
type Sec = (typeof SECS)[number];
const EDITS: readonly Sec[] = ["chr", "bulk", "world"];

export function ToolDesk({ boardId, worldId }: { boardId: string; worldId: string }) {
  const q = useDoor("w_get", [worldId], () => w_get(worldId), true, true);
  const side = q.data?.ok === true && !!q.data.data.gm_side && q.data.data.board_id === boardId;
  const b = useDoor("w_tool_base", [worldId], () => w_tool_base(worldId), side, true);
  if (!q.data) return null;
  if (!q.data.ok && q.data.error === "blocked") return <WorldOff />;
  if (!q.data.ok || !side || b.data?.ok === false)
    return (
      <main>
        <DoorGate error="notfound" next={ROUTES.worldTool(boardId, worldId)} />
      </main>
    );
  return b.data?.ok ? <Desk d={q.data.data} b={b.data.data} boardId={boardId} /> : null;
}

function Desk({ d, b, boardId }: { d: WorldDetail; b: ToolBase; boardId: string }) {
  const dr = useToolDraft(d.id);
  const leave = useLeaveAsk(dr.n);
  useDocTitle(`${d.name} · ${TL.title}`);
  const raw = useQueryParam("s");
  const id = useQueryParam("c");
  const live = d.status === "live";
  const sec: Sec = (SECS as readonly string[]).includes(raw) ? (raw as Sec) : id ? "chr" : live ? "chr" : d.status === "prep" ? "try" : "check";
  const [side, setSide] = useState<Side>("ed");
  const shut = EDITS.includes(sec) && !live;
  const c = useDoor("w_tool_char", [d.id, id], () => w_tool_char(d.id, id), sec === "chr" && live && !!id, true);
  const w = useDoor("w_tool_world", [d.id], () => w_tool_world(d.id), sec === "world" && live, true);
  const bulk = useBulk(d.id, b, sec === "bulk" && live);
  const tr = useTry({ worldId: d.id, on: sec === "try" });
  const toNav = <button type="button" className={`${gm.ib} ${gm.bk}`} onClick={() => replaceQuery({ s: null, c: null, t: null })} aria-label={TL.toNav}><Icon name="arrowLeft" size={18} /></button>;
  const tv = useTryView(tr, { boardId, side, setSide, back: toNav });
  const go = (s: Sec) => (replaceQuery({ s, t: null }), setSide("ed"));
  const sub: Record<Sec, string> = {
    chr: b.chars.length ? TL.sub.chr(b.chars.length) : TL.sub.noChar, bulk: TL.sub.bulk, world: TL.sub.world(TL.dayOf(b.day), b.rooms.length), log: TL.sub.log(b.logs), try: TY.sub(tr.st ? tryPlace(tr) : null), check: TL.sub.check,
  };
  const held: Partial<Record<Sec, number>> = { chr: dr.list.filter((p) => b.chars.some((x) => x.id === p.at)).length, bulk: dr.many.length, world: dr.list.filter((p) => !b.chars.some((x) => x.id === p.at)).length };
  const char = c.data?.ok ? c.data.data : null;
  const pv = !shut && EDITS.includes(sec);
  return (
    <GmFrame boardId={boardId} d={d} here="tool" title={TL.title} testId="world-tool" view={raw || id ? "set-sec" : "set-nav"} side={pv || sec === "try" ? side : "ed"} foot={sec === "try" ? tv.foot : live ? <ApplyBar b={b} dr={dr} /> : null}>
      <nav className={gm.nav} aria-label={TL.nav} data-testid="tool-nav">
        {SECS.map((k) => (
          <button key={k} type="button" className={gm.pick} aria-pressed={k === sec} onClick={() => go(k)} data-testid={`tool-sec-${k}`}>
            <span><b>{TL.sec[k]}</b><small>{sub[k]}</small></span>
            {EDITS.includes(k) && !live ? <em className={gm.mark} data-soft="1">{TL.offBadge}</em> : held[k] ? <em className={gm.mark}>{TL.badge(held[k]!)}</em> : k === "try" && tr.se ? <em className={gm.mark}>{TY.badge}</em> : null}
          </button>
        ))}
      </nav>
      {sec === "try" ? <>{tv.main}{tv.side}</> : <section className={gm.item} aria-label={TL.sec[sec]}>
        <div className={gm.top}>
          {toNav}
          <h2>{TL.sec[sec]}</h2>
          {pv ? <SideTabs side={side} set={setSide} labels={TL.sides} /> : null}
        </div>
        <div className={gm.scroll} data-slim="1">
          <div className={set.form}>
            {shut ? <div className={gm.strip} data-testid="tool-shut"><p>{d.status === "prep" ? TL.prep : TL.done}</p>{d.status === "prep" ? <Button onClick={() => go("try")} data-testid="tool-to-try">{TY.openPrep}</Button> : null}</div>
              : sec === "chr" ? (
                <>
                  {b.chars.length ? <CharPick b={b} id={id} /> : null}
                  {!b.chars.length ? <p className={gm.none}>{TL.sub.noChar}</p> : !id ? <p className={gm.none}>{TL.pickChar}</p> : char ? <CharPane b={b} c={char} dr={dr} /> : c.data ? <p className={gm.none}>{TL.whys.gone}</p> : null}
                </>
              ) : sec === "bulk" ? <BulkPane b={b} dr={dr} bulk={bulk} />
              : sec === "world" ? (w.data?.ok ? <WorldPane worldId={d.id} b={b} w={w.data.data} dr={dr} /> : null)
              : sec === "log" ? <LogPane worldId={d.id} b={b} dr={dr} live={live} />
              : <CheckPane boardId={boardId} worldId={d.id} />}
          </div>
        </div>
      </section>}
      {!pv ? null : sec === "bulk" ? <BulkPv rows={bulk.rows} /> : <After b={b} dr={dr} c={sec === "chr" ? char : null} w={sec === "world" && w.data?.ok ? w.data.data : null} />}
      {leave}
    </GmFrame>
  );
}

/** 시험 중인 방의 장소 이름 */
const tryPlace = (t: Try): string => { const r = t.st!.rooms.find((x) => x.id === t.st!.at); return (r?.place && t.se!.w.allPlaces.get(r.place)?.name) || TY.noPlace; };

/** 적용하면 — 고른 캐릭터의 막대와 상태이상 · 세계의 지금 모습(바꿀 것까지 넣어서) · 모아 둔 바꿀 것 */
function After({ b, dr, c, w }: { b: ToolBase; dr: ToolDraft; c: ToolChar | null; w: ToolWorld | null }) {
  const vals = w ? worldVals(w) : {};
  const ails = c ? b.ails.filter((x) => dr.val({ k: "ail", at: c.id, x: x.id }, c.vals) === true) : [];
  const on = w ? b.flags.filter((f) => f.scope === "world" && dr.val({ k: "flag", at: "", x: f.id }, vals) === true) : [];
  return (
    <Pv where={TL.after} testId="tool-pv">
      {c ? (
        <div className={gm.card}>
          <b>{c.n}</b>
          {b.bars.map((x) => {
            const v = Number(dr.val({ k: "bar", at: c.id, x: x.k }, c.vals));
            return <Meter key={x.k} n={x.n} v={String(v)} pct={((v - BAR.min) / (BAR.max - BAR.min)) * 100} />;
          })}
          {b.ails.length ? <Kv rows={[[TL.ails, ails.map((x) => x.n).join(" · ") || TL.ailOff]]} /> : null}
        </div>
      ) : null}
      {w ? (
        <div className={gm.card}>
          <b>{TL.dayOf(Number(dr.val({ k: "day", at: "", x: "" }, vals)))}</b>
          <Kv
            rows={[
              ...(b.tz.length ? w.rooms.slice(0, TOOL.rows).map((r) => [r.n, b.tz[Number(dr.val({ k: "tz", at: r.id, x: "" }, vals))] ?? ""] as const) : []),
              [TL.flagsOn, [on.slice(0, TOOL.rows).map((f) => f.n).join(" · "), on.length > TOOL.rows ? TL.check.rest(on.length - TOOL.rows) : ""].filter(Boolean).join(" ") || TL.ailOff],
            ]}
          />
        </div>
      ) : null}
      {dr.n ? <HeldList b={b} dr={dr} /> : <p className={gm.none}>{TL.bar.none}</p>}
    </Pv>
  );
}
