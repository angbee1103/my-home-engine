"use client";
/**
 * 편집 화면의 지도(시안 11-5 · 11-6 — W9-③) — 핀을 끌어 놓거나 [핀 옮기기] 뒤 지도를 눌러요. 화살표 1% · 크기 10% · 확대 여덟 배까지.
 * 그림 · 선 · 핀은 노는 화면의 지도 한 판(MapArt)이고 확대 · 옮기기도 같은 훅이에요. 손가락으로는 핀을 끌지 않아요(지도를 옮기려다 핀이 밀리지 않게).
 */
import { useEffect, useMemo, useRef, useState, type MouseEvent, type PointerEvent } from "react";
import { Button } from "@/components/common/Button";
import { useImageUrl } from "@/components/common/media/useImageUrl";
import { useNarrow } from "@/lib/shell/useNarrow";
import { mapFieldsOf } from "@/lib/world/engine/places";
import { MAP_EDIT, MAP_VIEW } from "@/lib/world/limits";
import { ZOOM_1, allLabels, artBox, centerOf, fitFor, pinsInView, viewTo, zoomTo } from "@/lib/world/mapView";
import { reachOf } from "@/lib/world/placeEdit/check";
import { editFace, pinAt, pinSize } from "@/lib/world/placeEdit/face";
import { placeLinksOf, type PlaceOpen } from "@/lib/world/placeEdit/form";
import type { Raw } from "@/lib/world/lists/spec";
import { LT } from "@/lib/world/textList";
import { PE } from "@/lib/world/textPlaceEdit";
import { Guide } from "../Guide";
import { MapArt } from "../play/MapArt";
import { useBox } from "../play/useBox";
import { useMapZoom } from "../play/useMapZoom";
import map from "../play/map.module.css";
import world from "../world.module.css";
import css from "./placeEdit.module.css";
import type { PlaceDraft } from "./usePlaceDraft";

const T = PE.mapT;
const Z = MAP_EDIT.edit;
const NONE: ReadonlySet<string> = new Set();
type At = { x: number; y: number };
export type MapCoreProps = {
  dr: PlaceDraft; /** 보는 겹(바깥 = "") */ layer: string; setLayer: (a: string) => void; /** 고른 장소 */ sel: PlaceOpen | null; onPick: (id: string) => void;
  /** 지금 보는 곳의 가운데(%)가 바뀌면 — 새 장소의 핀이 놓일 자리 */ onView: (at: At) => void;
  big?: boolean; /** 크게 열기 */ onBig?: () => void;
};

export function MapCore({ dr, layer, setLayer, sel, onPick, onView, big, onBig }: MapCoreProps) {
  const narrow = useNarrow();
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const vp = useBox(el);
  const area = layer ? dr.list.find((o) => o.id === layer) : undefined;
  const file = layer ? (typeof area?.d.area_map === "string" ? area.d.area_map : null) : (dr.mapNow.pic?.file ?? null);
  const pic = useImageUrl(file ? { file } : null);
  const url = pic.status === "ok" ? pic.image.url : null;
  const ratio = pic.status === "ok" && pic.image.w > 0 && pic.image.h > 0 ? pic.image.w / pic.image.h : MAP_VIEW.auto;
  const art = useMemo(() => artBox(vp, ratio), [vp, ratio]);
  const max = Z[Z.length - 1]!;
  const { zoom, cur, setZoom, hands } = useMapZoom(el, vp, art, max);
  useEffect(() => onView(centerOf(zoom, art)), [onView, zoom, art]);
  // 다른 겹을 열면 전체부터
  useEffect(() => setZoom(ZOOM_1), [layer, setZoom]);

  const look = dr.mapNow.pins ?? mapFieldsOf(null).pins;
  const face = useMemo(() => editFace(dr.list, layer, look), [dr.list, layer, look]);
  const [drag, setDrag] = useState<(At & { id: string }) | null>(null);
  const pins = drag ? face.pins.map((p) => (p.id === drag.id ? { ...p, pin: { ...p.pin!, x: drag.x, y: drag.y } } : p)) : face.pins;
  const here = sel && !dr.edits[sel.id]?.del ? sel : null;
  const pin = pins.find((p) => p.id === here?.id)?.pin;
  const movePin = (o: PlaceOpen, x: Raw) => dr.put(o, { d: { ...o.d, pin: { ...(o.d.pin as Raw), ...x } } });

  // [핀 옮기기] — 켠 동안은 지도 어디를 눌러도(다른 핀 위여도) 고른 핀의 새 자리
  const [placing, setPlacing] = useState("");
  const put1 = !!here && placing === here.id && !!pin;
  const down = useRef<At>({ x: 0, y: 0 });
  /** 화면의 자리 → 그림 안의 % */
  const pct = (cx: number, cy: number): At => {
    const r = el!.getBoundingClientRect();
    const m = cur.current;
    return { x: 50 + ((cx - r.left - r.width / 2 - m.x) / (art.w * m.z)) * 100, y: 50 + ((cy - r.top - r.height / 2 - m.y) / (art.h * m.z)) * 100 };
  };
  const place = (e: MouseEvent) => {
    if (!put1 || !here) return;
    e.stopPropagation();
    // 끌어서 지도를 옮긴 것이면 놓지 않아요
    if (Math.hypot(e.clientX - down.current.x, e.clientY - down.current.y) > 6) return;
    const at = pct(e.clientX, e.clientY);
    movePin(here, pinAt(at.x, at.y));
    setPlacing("");
  };
  // 핀 끌기(마우스 · 펜) — 놓을 때 한 번만 고침으로 적어요
  const live = useRef(dr);
  useEffect(() => {
    live.current = dr;
  });
  const grab = (id: string, e: PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === "touch" || e.button !== 0 || put1) return;
    const p = face.pins.find((x) => x.id === id)!.pin!;
    const [sx, sy] = [e.clientX, e.clientY];
    const from = pct(sx, sy);
    let at: At | null = null;
    const move = (x: globalThis.PointerEvent) => {
      if (!at && Math.hypot(x.clientX - sx, x.clientY - sy) < 4) return;
      const to = pct(x.clientX, x.clientY);
      at = pinAt(p.x + to.x - from.x, p.y + to.y - from.y);
      setDrag({ id, ...at });
    };
    const end = (x: globalThis.PointerEvent) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      setDrag(null);
      const o = live.current.list.find((y) => y.id === id);
      if (!at || !o || x.type === "pointercancel") return;
      dropped.current = true;
      setTimeout(() => (dropped.current = false), 0);
      live.current.put(o, { d: { ...o.d, pin: { ...(o.d.pin as Raw), ...at } } });
      onPick(id);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  };

  // 고른 지역의 핀을 한 번 더 누르면 그 안의 지도로(끌어 놓은 뒤에 따라오는 누름은 빼고)
  const dropped = useRef(false);
  const press = (id: string) => {
    if (dropped.current) return;
    if (here?.id === id && here.isArea) setLayer(id);
    else onPick(id);
  };
  const step = (by: 1 | -1) => {
    const z = cur.current.z;
    const to = by > 0 ? Z.find((x) => x > z + 0.01) : [...Z].reverse().find((x) => x < z - 0.01);
    if (to) setZoom(zoomTo(cur.current, to, art, vp, undefined, max));
  };
  const spots = face.pins.map((p) => ({ id: p.id, x: p.pin!.x, y: p.pin!.y }));
  const fit = here && pin && !here.isArea ? fitFor(spots, here.id, ratio, dr.mapNow.linkOnly ? reachOf(here.id, placeLinksOf(dr.list)) : null) : null;
  const full = allLabels(pinsInView(spots, zoom, art, vp).length);
  const nudge = (l: string, s: string, o: Partial<Record<"x" | "y" | "z", number>>) => (
    <Button aria-label={l} title={l} onClick={() => here && pin && movePin(here, { ...pinAt(pin.x + (o.x ?? 0), pin.y + (o.y ?? 0)), z: pinSize(pin.z + (o.z ?? 0)) })} data-testid={`mp-${Object.entries(o).map(([k, n]) => `${k}${n > 0 ? "+" : "-"}`).join("")}`}>
      {s}
    </Button>
  );
  return (
    <div className={css.map} data-big={big ? "1" : undefined} data-testid="place-map">
      <div className={css.bar}>
        <b>{area ? T.path(area.n || LT.noName) : T.toOut}</b>
        {area ? (
          <Button onClick={() => setLayer("")} data-testid="map-to-out">
            {T.toOut}
          </Button>
        ) : here?.isArea ? (
          <Button onClick={() => setLayer(here.id)} data-testid="map-into">
            {T.into}
          </Button>
        ) : null}
        {onBig ? (
          <Button onClick={onBig} data-testid="map-big-open">
            {T.big}
          </Button>
        ) : null}
      </div>
      <div className={css.bar}>
        <Button aria-label={T.out} disabled={zoom.z <= 1.01} onClick={() => step(-1)} data-testid="map-less">
          −
        </Button>
        <output aria-live="polite" data-testid="map-z">
          {T.times(zoom.z)}
        </output>
        <Button aria-label={T.in} disabled={zoom.z >= max - 0.01} onClick={() => step(1)} data-testid="map-more">
          +
        </Button>
        <Button onClick={() => setZoom(ZOOM_1)} data-testid="map-all">
          {T.all}
        </Button>
        {fit ? (
          <Button title={T.fitSay(fit.z)} onClick={() => setZoom(fit.z > 1 ? viewTo(fit.z, fit.cx, fit.cy, art, vp, max) : ZOOM_1)} data-testid="map-fit">
            {T.fit}
          </Button>
        ) : null}
      </div>
      <div ref={setEl} className={`${map.vp} ${css.vp}`} data-pan={zoom.z > 1 && !put1 ? "1" : undefined} data-placing={put1 ? "1" : undefined} {...hands} onPointerDownCapture={(e) => void (down.current = { x: e.clientX, y: e.clientY })} onClickCapture={place} data-testid="map-vp">
        {art.w ? <MapArt pins={pins} lines={face.lines} url={url} ratio={ratio} vp={vp} art={art} zoom={zoom} sel={here?.id ?? null} mine={NONE} gm labels={full} onPick={press} onGrab={grab} /> : null}
      </div>
      {put1 ? (
        <p className={css.placing} role="status">
          {T.placing(here!.n || LT.noName)}
        </p>
      ) : null}
      {here && pin ? (
        <>
          <div className={css.bar}>
            <Button tone={put1 ? "solid" : undefined} aria-pressed={put1} onClick={() => setPlacing(put1 ? "" : here.id)} data-testid="map-move">
              {put1 ? T.moveStop : T.move}
            </Button>
            <span className={css.steps}>
              {nudge(T.left, "←", { x: -MAP_EDIT.nudge })}
              {nudge(T.right, "→", { x: MAP_EDIT.nudge })}
              {nudge(T.up, "↑", { y: -MAP_EDIT.nudge })}
              {nudge(T.down, "↓", { y: MAP_EDIT.nudge })}
              {nudge(`${T.size} ${T.less}`, T.less, { z: -MAP_EDIT.grow })}
              {nudge(`${T.size} ${T.more}`, T.more, { z: MAP_EDIT.grow })}
            </span>
          </div>
          <p className={world.small} data-testid="map-at">
            {here.n || LT.noName} · {T.at(pin.x, pin.y, pin.z)}
          </p>
        </>
      ) : (
        <p className={world.small}>{here ? T.noPinHere : T.noSel}</p>
      )}
      {face.bare.length ? <p className={world.small}>{T.noPins(face.bare.length, face.bare.map((o) => o.n || LT.noName).join(" · "))}</p> : null}
      <Guide>
        {narrow ? T.tap : T.drag} {url ? "" : T.auto} {full ? "" : T.labels}
      </Guide>
    </div>
  );
}
