"use client";
/** 〈지도 · 공통〉(시안 World-Place "지도 · 공통" — 세계 설정에서 옮겨 옴 W9-③ · D11-W9-3 2장) — 처음 장소 · 연결된 곳만 · 지도 그림 · 종류 기본 핀 */
import { Button, ButtonLink } from "@/components/common/Button";
import { Toggle } from "@/features/admin/home/parts";
import { ROUTES } from "@/lib/routes";
import { PIN_KIND_0, PIN_SHAPES, PLACE_KINDS, mapFieldsOf } from "@/lib/world/engine/places";
import { areaOf } from "@/lib/world/placeEdit/form";
import { LT } from "@/lib/world/textList";
import { PLACE_KIND_NAME, PLT } from "@/lib/world/textPlace";
import { PE } from "@/lib/world/textPlaceEdit";
import type { Side } from "../gm/GmFrame";
import gm from "../gm/gm.module.css";
import { BackBar } from "../lists/EditPane";
import lists from "../lists/lists.module.css";
import { NamePick } from "../lists/NamePick";
import { PicField } from "../set/parts";
import set from "../set/set.module.css";
import world from "../world.module.css";
import type { PlaceDraft } from "./usePlaceDraft";

const T = PE.cfgT;
export function MapCfg({ boardId, worldId, dr, back, side, setSide }: { boardId: string; worldId: string; dr: PlaceDraft; back: () => void; side: Side; setSide: (s: Side) => void }) {
  const m = dr.mapNow;
  const starts = dr.list.filter((o) => !o.isArea && !areaOf(o) && !o.draft).map((o) => ({ id: o.id, n: o.n }));
  return (
    <>
      <BackBar title={PE.cfg} back={back} side={side} setSide={setSide} labels={[PE.sideEd, PE.map]}>
        {dr.map ? (
          <Button onClick={dr.undoMap} data-testid="place-cfg-undo">
            {LT.undoOne}
          </Button>
        ) : null}
      </BackBar>
      {dr.cfgBad ? (
        <p className={gm.strip} data-bad="1">
          {dr.cfgBad}
        </p>
      ) : null}
      <div className={`${gm.scroll} ${lists.form}`} data-testid="map-cfg">
        <div>
          <p className={lists.lab}>{T.start}</p>
          <NamePick label={T.start} value={m.start} options={starts} onPick={(start) => dr.setMap({ start })} clear none={T.startNone} testId="cfg-start" />
          <p className={world.small}>{T.startSub}</p>
        </div>
        <Toggle on={m.linkOnly} label={T.link} sub={T.linkSub} onChange={(linkOnly) => dr.setMap({ linkOnly })} testId="cfg-link" />
        <Toggle on={m.nearOnly} label={T.near} sub={T.nearSub} onChange={(nearOnly) => dr.setMap({ nearOnly })} testId="cfg-near" />
        <PicField label={T.pic} hint={T.picHint} empty={PE.noPic} value={m.pic ?? null} slots={[{ key: "map", label: T.pic, ratio: null }]} crops={{}} onPick={(img) => ("file" in img ? dr.setMap({ pic: { file: img.file } }) : undefined)} onDrop={() => dr.setMap({ pic: null })} testId="cfg-pic" />
        <PinKinds dr={dr} />
        <div>
          <p className={world.small}>{T.onOff}</p>
          <ButtonLink href={`${ROUTES.edit(boardId, worldId)}?sec=sys&sub=on`}>{T.toSys}</ButtonLink>
        </div>
      </div>
    </>
  );
}

/** 종류마다 기본 핀 — 색 · 모양 · 미리보기 */
function PinKinds({ dr }: { dr: PlaceDraft }) {
  const pins = dr.mapNow.pins ?? mapFieldsOf(null).pins;
  const P = PLT.set;
  const same = PLACE_KINDS.every((k) => pins[k].c === PIN_KIND_0[k].c && pins[k].s === PIN_KIND_0[k].s);
  const put = (k: (typeof PLACE_KINDS)[number], x: Partial<(typeof pins)[typeof k]>) => dr.setMap({ pins: { ...pins, [k]: { ...pins[k], ...x } } });
  return (
    <div data-testid="cfg-pins">
      <p className={lists.lab}>{T.pins}</p>
      <div className={set.pinKinds}>
        {PLACE_KINDS.map((k) => (
          <div key={k} className={set.pinKind}>
            <i className={set.pinDot} data-s={pins[k].s} style={{ backgroundColor: pins[k].c }} aria-hidden="true" />
            <b>{PLACE_KIND_NAME[k]}</b>
            <input type="color" value={pins[k].c} aria-label={P.pinColor(PLACE_KIND_NAME[k])} onChange={(e) => put(k, { c: e.target.value.toLowerCase() })} data-testid={`cfg-pin-c-${k}`} />
            <select className={world.input} value={pins[k].s} aria-label={P.pinShape(PLACE_KIND_NAME[k])} onChange={(e) => put(k, { s: e.target.value as (typeof PIN_SHAPES)[number] })} data-testid={`cfg-pin-s-${k}`}>
              {PIN_SHAPES.map((x) => (
                <option key={x} value={x}>
                  {PLT.shapeName[x]}
                </option>
              ))}
            </select>
          </div>
        ))}
      </div>
      <p className={world.small}>{T.pinsSub}</p>
      {same ? null : <Button onClick={() => dr.setMap({ pins: { ...PIN_KIND_0 } })}>{P.pinBack}</Button>}
    </div>
  );
}
