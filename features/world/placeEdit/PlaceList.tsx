"use client";
/** 장소 목록(시안 11-5 왼쪽 칸) — 지역 아래에 안쪽 장소를 들여 써요. 찾기 · 거르기를 쓰는 동안은 한 줄로 */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Pager } from "@/components/common/list/Pager";
import { useNarrow } from "@/lib/shell/useNarrow";
import { worldNameKey } from "@/lib/world/input";
import { LIST_VIEW as V, PLACE } from "@/lib/world/limits";
import { areaOf, type PlaceOpen } from "@/lib/world/placeEdit/form";
import { LT } from "@/lib/world/textList";
import { PLACE_KIND_NAME } from "@/lib/world/textPlace";
import { PE } from "@/lib/world/textPlaceEdit";
import gm from "../gm/gm.module.css";
import css from "./placeEdit.module.css";
import type { PlaceDraft } from "./usePlaceDraft";

const FLT = ["all", "bad", "draft", "stuck", "area"] as const;
type Flt = (typeof FLT)[number];
/** 지역 다음에 그 안쪽 장소 — 지역이 지워지는 중이면 바깥 줄로 */
export function treeOf(rows: readonly PlaceOpen[]): PlaceOpen[] {
  const areas = new Set(rows.filter((o) => o.isArea).map((o) => o.id));
  return rows.flatMap((o) => (areaOf(o) && areas.has(areaOf(o)) ? [] : o.isArea ? [o, ...rows.filter((x) => areaOf(x) === o.id)] : [o]));
}

export function PlaceList({ dr, it, go, onAdd }: { dr: PlaceDraft; it: string; go: (id: string) => void; onAdd: (isArea: boolean) => void }) {
  const narrow = useNarrow();
  const [q, setQ] = useState("");
  const [flt, setFlt] = useState<Flt>("all");
  const [at, setAt] = useState(1);
  const key = worldNameKey(q);
  const start = dr.mapNow.start || dr.list.find((o) => !o.isArea && !areaOf(o) && !o.draft)?.id || "";
  const hit: Record<Flt, (o: PlaceOpen) => boolean> = { all: () => true, bad: (o) => dr.faults.has(o.id), draft: (o) => o.draft, stuck: (o) => dr.marks.has(o.id), area: (o) => o.isArea || !!areaOf(o) };
  const tree = !key && (flt === "all" || flt === "area");
  const rows = (tree ? treeOf(dr.rows) : dr.rows).filter((o) => hit[flt](o) && (!key || worldNameKey(o.n).includes(key)));
  const per = narrow ? V.mobile : V.pc;
  const pages = Math.max(1, Math.ceil(rows.length / per));
  // 고른 장소가 있는 쪽으로 — 새로 만들었을 때 · 지도에서 골랐을 때 · 저장해서 번호가 바뀌었을 때
  const [seen, setSeen] = useState("");
  if (seen !== it) {
    setSeen(it);
    const i = rows.findIndex((o) => o.id === it);
    if (i >= 0) setAt(Math.floor(i / per) + 1);
  }
  const page = Math.min(at, pages);
  const turn = <T,>(f: (v: T) => void) => (v: T) => (f(v), setAt(1));
  const full = dr.list.length >= PLACE.max;
  const subOf = (o: PlaceOpen) =>
    [
      o.isArea ? PE.areaOf(dr.list.filter((x) => areaOf(x) === o.id).length) : PLACE_KIND_NAME[(o.d.kind as keyof typeof PLACE_KIND_NAME) ?? "normal"],
      !tree && areaOf(o) ? dr.rows.find((x) => x.id === areaOf(o))?.n : "",
      o.id === start ? PE.start : "", o.d.can_exit === true ? PE.exit : "", (o.d.pin as { m?: string }).m === "none" ? PE.noPin : "",
    ].filter(Boolean).join(" · ");
  return (
    <section className={gm.list} aria-label={PE.list}>
      <div className={gm.top}>
        <h2>{PE.list}</h2>
        <small>{PE.countOf(dr.list.length, PLACE.max)}</small>
      </div>
      <div className={gm.find}>
        <input type="search" value={q} placeholder={PE.search} aria-label={PE.search} onChange={(e) => turn(setQ)(e.target.value)} data-testid="place-q" />
        <select aria-label={PE.fltOf} value={flt} onChange={(e) => turn(setFlt)(e.target.value as Flt)} data-testid="place-flt">
          {FLT.map((x) => {
            const n = x === "all" || x === "area" ? 0 : dr.list.filter(hit[x]).length;
            return (
              <option key={x} value={x}>
                {PE.flt[x]}
                {n ? ` ${n}` : ""}
              </option>
            );
          })}
        </select>
      </div>
      <div className={gm.top}>
        <Button tone="solid" disabled={full} onClick={() => onAdd(false)} data-testid="place-add">
          {PE.add}
        </Button>
        <Button disabled={full} onClick={() => onAdd(true)} data-testid="place-add-area">
          {PE.addArea}
        </Button>
        <Button aria-pressed={it === "cfg"} onClick={() => go("cfg")} data-testid="place-cfg">
          {PE.cfg}
        </Button>
      </div>
      {full ? <p className={gm.strip}>{PE.full(PLACE.max)}</p> : null}
      <ul className={gm.lines} data-testid="place-rows">
        {rows.slice((page - 1) * per, page * per).map((o) => {
          const e = dr.edits[o.id];
          const mark = e?.del ? undefined : dr.marks.get(o.id);
          return (
            <li key={o.id} className={tree && areaOf(o) ? css.inner : undefined}>
              <button type="button" className={gm.pick} aria-pressed={o.id === it} onClick={() => go(o.id)} data-testid="place-item" data-off={e?.del ? "1" : undefined}>
                <span>
                  <b>{o.n || LT.why.empty}</b>
                  <small>{subOf(o)}</small>
                </span>
                <span className={gm.marks}>
                  {dr.faults.has(o.id) ? (
                    <em className={gm.mark} data-bad="1">
                      {PE.badge.bad}
                    </em>
                  ) : null}
                  {e ? <em className={gm.mark}>{e.del ? PE.badge.gone : e.was ? PE.badge.moved : PE.badge.fresh}</em> : null}
                  {o.draft ? (
                    <em className={gm.mark} data-soft="1">
                      {PE.badge.draft}
                    </em>
                  ) : null}
                  {mark ? (
                    <em className={gm.mark} data-soft="1" data-testid="place-mark">
                      {PE.badge[mark]}
                    </em>
                  ) : null}
                </span>
              </button>
            </li>
          );
        })}
        {rows.length ? null : <li className={gm.none}>{key || flt !== "all" ? LT.noHit : PE.empty}</li>}
      </ul>
      <Pager page={page} pages={pages} onGo={setAt} />
    </section>
  );
}
