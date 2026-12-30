"use client";
/** "참여자에게 보이는 장소 카드"(시안 11-5) — 고치는 중 값 그대로 */
import { condsSay } from "@/lib/world/lists/more";
import { effectSay } from "@/lib/world/lists/sum";
import { reachOf } from "@/lib/world/placeEdit/check";
import { areaOf, placeDefOf, placeLinksOf, type PlaceOpen } from "@/lib/world/placeEdit/form";
import { LT } from "@/lib/world/textList";
import { PLACE_KIND_NAME, PLT } from "@/lib/world/textPlace";
import { PE } from "@/lib/world/textPlaceEdit";
import { ACT_NAME } from "@/lib/world/textTime";
import { FitPic } from "../FitPic";
import { Kv, type KvRow } from "../gm/Pv";
import gm from "../gm/gm.module.css";
import world from "../world.module.css";
import type { PlaceDraft } from "./usePlaceDraft";

const T = PE.card;
/** 카드에 이름을 적는 끝 — 넘으면 "외 N곳" */
const NAMES = 6;

export function PlaceCard({ o, dr }: { o: PlaceOpen; dr: PlaceDraft }) {
  const p = placeDefOf(o);
  const c = dr.ctx;
  const nameOf = (id: string) => dr.list.find((x) => x.id === id)?.n || LT.noName;
  const names = (ids: readonly string[]) => (ids.length ? `${ids.slice(0, NAMES).map(nameOf).join(" · ")}${ids.length > NAMES ? T.more(ids.length - NAMES) : ""}` : T.no);
  const cost = p.cost.rows.flatMap((r): string[] => {
    const n = r.k === "coin" ? c.lists.coin : r.k === "act" ? (r.x in ACT_NAME ? T.act(ACT_NAME[r.x as keyof typeof ACT_NAME]) : "") : (c.names[r.k === "gauge" ? "gauge" : "item"].get(r.x)?.n ?? LT.lost);
    return n ? [`${n} ${r.n}`] : [];
  });
  const flag = p.unlock === "flag";
  const kv: KvRow[] = [[T.unlock, flag ? T.flag(c.flags.find((f) => f.id === p.unlockFlag)?.n ?? LT.lost) : T.open]];
  kv.push([T.conds, p.conds.length ? `${condsSay(p.conds, c)}${p.conds.length ? ` (${p.who === "all" ? T.all : T.any})` : ""}` : T.no]);
  if (p.isArea) {
    kv.push([T.start, p.areaStart ? nameOf(p.areaStart) : T.no], [T.inner, names(dr.list.filter((x) => areaOf(x) === o.id).map((x) => x.id))]);
  } else {
    kv.push([T.cost, p.cost.on && cost.length ? `${cost.join(" · ")} (${T.each})` : T.no]);
    if (p.eff.on) kv.push([T.eff, p.eff.list.map((e) => effectSay(e, c)).join(" / ") || T.no]);
  }
  kv.push([T.reach, names(reachOf(o.id, placeLinksOf(dr.list)))]);
  if (p.pin.m === "cond") kv.push([T.pin, condsSay(p.pin.conds, c) || T.no]);
  return (
    <section aria-label={T.head} data-testid="place-card-pv">
      <h2 className={gm.pvh}>{flag ? T.headQ : T.head}</h2>
      <div className={gm.card}>
        {p.pic ? <FitPic file={p.pic} fit={p.picFit} max={180} className={gm.pvPic} /> : null}
        <b>{o.n || LT.noName}</b>
        <div className={gm.chips}>
          <span className={gm.chip}>{PLACE_KIND_NAME[p.kind]}</span>
          {p.isArea ? <span className={gm.chip}>{PLT.areaTag}</span> : null}
          {flag ? <span className={gm.chip}>{T.q}</span> : null}
          {p.pin.m === "none" ? <span className={gm.chip}>{T.none}</span> : p.pin.m === "cond" ? <span className={gm.chip}>{T.cond}</span> : null}
        </div>
        {p.isArea ? null : <p>{p.text || T.noText}</p>}
        <Kv rows={kv} />
        {p.conds.length ? <p className={world.small}>{T.lock(p.lock)}</p> : null}
      </div>
    </section>
  );
}
