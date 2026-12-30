"use client";
/** 오른쪽 칸(폰은 [지도]) — 지도 · 크게 열기 창(장소 찾기) · 지도를 끈 세계의 표 · 참여자에게 보이는 장소 카드(시안 11-5) */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { Pager } from "@/components/common/list/Pager";
import { worldNameKey } from "@/lib/world/input";
import { reachOf } from "@/lib/world/placeEdit/check";
import { areaOf, placeDefOf, placeLinksOf } from "@/lib/world/placeEdit/form";
import { LT } from "@/lib/world/textList";
import { PE } from "@/lib/world/textPlaceEdit";
import gm from "../gm/gm.module.css";
import world from "../world.module.css";
import { MapCore, type MapCoreProps } from "./MapCore";
import { PlaceCard } from "./PlaceCard";
import css from "./placeEdit.module.css";

const T = PE.mapT;
/** 크게 연 창의 장소 찾기 — 한 쪽의 줄 */
const FIND = 9;

export function MapView(p: Omit<MapCoreProps, "big" | "onBig">) {
  const { dr, sel } = p;
  const [big, setBig] = useState(false);
  return (
    <aside className={`${gm.pv} ${css.pane}`} aria-label={PE.map} data-testid="place-side">
      {!dr.mapOn ? (
        <Table {...p} />
      ) : big ? (
        <Dialog open onClose={() => setBig(false)} title={PE.map} className={css.bigBox} testId="place-map-big" footer={<Button onClick={() => setBig(false)}>{T.small}</Button>}>
          <div className={css.bigRow}>
            <MapCore {...p} big />
            <Finder {...p} />
          </div>
        </Dialog>
      ) : (
        <MapCore {...p} onBig={() => setBig(true)} />
      )}
      {sel && !dr.edits[sel.id]?.del ? <PlaceCard o={sel} dr={dr} /> : null}
    </aside>
  );
}

/** 장소 찾기 — 그 겹의 장소. 누르면 골라요 */
function Finder({ dr, layer, sel, onPick }: MapCoreProps) {
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const key = worldNameKey(q);
  const all = dr.list.filter((o) => (key ? worldNameKey(o.n).includes(key) : areaOf(o) === layer));
  const pages = Math.max(1, Math.ceil(all.length / FIND));
  const at = Math.min(page, pages);
  return (
    <div className={css.finder} data-testid="map-finder">
      <input type="search" className={world.input} value={q} placeholder={T.find} aria-label={T.find} onChange={(e) => (setQ(e.target.value), setPage(1))} data-testid="map-find" />
      <ul className={gm.lines}>
        {all.slice((at - 1) * FIND, at * FIND).map((o) => (
          <li key={o.id}>
            <button type="button" className={gm.pick} aria-pressed={o.id === sel?.id} onClick={() => onPick(o.id)}>
              <span>
                <b>{o.n || LT.noName}</b>
                {areaOf(o) !== layer ? <small>{dr.list.find((a) => a.id === areaOf(o))?.n ?? PE.outer}</small> : null}
              </span>
            </button>
          </li>
        ))}
        {all.length ? null : <li className={gm.none}>{LT.noHit}</li>}
      </ul>
      <Pager page={at} pages={pages} onGo={setPage} />
    </div>
  );
}

/** 지도를 끈 세계 — 장소마다 갈 수 있는 곳(조건이 걸린 곳은 표시) */
function Table({ dr, layer, setLayer, sel, onPick }: MapCoreProps) {
  const [page, setPage] = useState(1);
  const links = placeLinksOf(dr.list);
  const area = dr.list.find((o) => o.id === layer);
  const rows = dr.list.filter((o) => areaOf(o) === layer);
  const pages = Math.max(1, Math.ceil(rows.length / FIND));
  const at = Math.min(page, pages);
  const name = (id: string) => {
    const o = dr.list.find((x) => x.id === id);
    if (!o) return LT.lost;
    const d = placeDefOf(o);
    return `${o.n || LT.noName}${d.conds.length || d.unlock === "flag" || d.cost.on ? T.cond : ""}`;
  };
  return (
    <div className={css.map} data-testid="place-table">
      <p className={world.small}>{T.off}</p>
      <div className={css.bar}>
        <b>{area ? T.path(area.n || LT.noName) : T.offHead}</b>
        {area ? <Button onClick={() => setLayer("")}>{T.toOut}</Button> : sel?.isArea ? <Button onClick={() => setLayer(sel.id)}>{T.into}</Button> : null}
      </div>
      <ul className={gm.lines}>
        {rows.slice((at - 1) * FIND, at * FIND).map((o) => (
          <li key={o.id}>
            <button type="button" className={`${gm.pick} ${css.row}`} aria-pressed={o.id === sel?.id} onClick={() => onPick(o.id)}>
              <span>
                <b>{o.n || LT.noName}</b>
                <small>→ {reachOf(o.id, links).map(name).join(" · ") || T.offNone}</small>
              </span>
            </button>
          </li>
        ))}
      </ul>
      <Pager page={at} pages={pages} onGo={setPage} />
    </div>
  );
}
