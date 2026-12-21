"use client";
/**
 * 지도 · 크게 보기 창(W5-③-나 · 시안 World-Map .mapw2 · World-Map-M — PC는 왼쪽 지도 + 오른쪽 장소 카드 · 폰은 위 지도 + 아래 카드).
 * - 확대 100 ~ 400%(버튼 한 번에 1.4배) · 1배면 안 움직여요 · 끌어서 옮기기 · 두 손가락 벌리기 · 트랙패드 벌리기(Ctrl + 휠)
 * - 첫 화면 = 핀 12개 이하면 전체 · 많으면 지금 장소 + 가까운 곳(시안 "멤버 첫 화면")
 * - 이름표는 보는 칸 안의 핀이 많으면 지금 방 · 고른 핀 · 내 방이 있는 곳만(확정 2026-12-21)
 * 핀 위에서 누른 손가락은 끌기로 잡지 않아요(핀 누르기가 먼저).
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Dialog } from "@/components/common/Dialog";
import { useToast } from "@/components/common/toast/ToastProvider";
import { useNarrow } from "@/lib/shell/useNarrow";
import { MAP_VIEW } from "@/lib/world/limits";
import { ZOOM_1, allLabels, artBox, clampZoom, fitFor, pinsInView, viewTo, zoomTo, type MapZoom } from "@/lib/world/mapView";
import { PLT } from "@/lib/world/textPlace";
import type { MapFace, PlaceFace } from "@/lib/world/types";
import { Guide } from "../Guide";
import { MapArt } from "./MapArt";
import { useBox } from "./useBox";
import css from "./map.module.css";

type Props = {
  onClose: () => void;
  pins: PlaceFace[];
  lines: MapFace["lines"];
  url: string | null;
  ratio: number;
  mine: ReadonlySet<string>;
  gm: boolean;
  /** 연결된 곳만 가는 세계(첫 화면을 갈 수 있는 곳으로) */
  linkOnly: boolean;
  /** 고른 장소의 카드(지도 탭의 장소 카드 그대로) */
  card: (p: PlaceFace) => ReactNode;
  /** 핀 없는 장소까지 — 카드를 찾을 곳 */
  all: PlaceFace[];
};

export function MapBig({ onClose, pins, lines, url, ratio, mine, gm, linkOnly, card, all }: Props) {
  const toast = useToast();
  const narrow = useNarrow();
  const [vpEl, setVpEl] = useState<HTMLDivElement | null>(null);
  const vp = useBox(vpEl);
  const art = useMemo(() => artBox(vp, ratio), [vp, ratio]);
  const here = all.find((p) => p.here && !p.area) ?? all.find((p) => p.here) ?? null;
  const [sel, setSel] = useState<string | null>(here?.id ?? pins[0]?.id ?? null);
  const [zoom, setZoomState] = useState<MapZoom>(ZOOM_1);
  // 손가락이 움직이는 동안은 화면 값보다 이 값을 기준으로(이벤트가 몰려 와도 어긋나지 않게 — 시안 this.mz)
  const cur = useRef<MapZoom>(ZOOM_1);
  const setZoom = useCallback((m: MapZoom) => {
    cur.current = m;
    setZoomState(m);
  }, []);
  // 첫 화면 — 칸 크기를 안 뒤 한 번(지금 장소 + 가까운 곳)
  const fitted = useRef(false);
  useEffect(() => {
    if (fitted.current || !art.w) return;
    fitted.current = true;
    const at = pins.map((p) => ({ id: p.id, x: p.pin!.x, y: p.pin!.y }));
    const f = fitFor(at, here?.pin ? here.id : null, ratio, linkOnly ? pins.filter((p) => p.near).map((p) => p.id) : null);
    setZoom(f.z > 1 ? viewTo(f.z, f.cx, f.cy, art, vp) : ZOOM_1);
  }, [art, vp, pins, here, ratio, linkOnly, setZoom]);
  // 칸 크기가 바뀌면(창 크기 · 폰 돌리기) 옮긴 만큼을 다시 맞춰요
  useEffect(() => {
    if (art.w) setZoom(clampZoom(cur.current, art, vp));
  }, [art, vp, setZoom]);

  // 끌기 · 두 손가락
  const pts = useRef(new Map<number, { x: number; y: number }>());
  const rel = (cx: number, cy: number) => {
    const r = vpEl?.getBoundingClientRect();
    return r ? { px: cx - r.left - r.width / 2, py: cy - r.top - r.height / 2 } : { px: 0, py: 0 };
  };
  const down = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("[data-pin]")) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* 잡을 수 없는 포인터면 그대로 */
    }
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  const move = (e: React.PointerEvent<HTMLDivElement>) => {
    const was = pts.current.get(e.pointerId);
    if (!was) return;
    const prev = new Map(pts.current);
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const m = cur.current;
    if (pts.current.size >= 2) {
      const [a, b] = [...pts.current.keys()];
      const d = (p: Map<number, { x: number; y: number }>) => Math.hypot(p.get(a!)!.x - p.get(b!)!.x, p.get(a!)!.y - p.get(b!)!.y) || 1;
      const mid = rel((pts.current.get(a!)!.x + pts.current.get(b!)!.x) / 2, (pts.current.get(a!)!.y + pts.current.get(b!)!.y) / 2);
      setZoom(zoomTo(m, (m.z * d(pts.current)) / d(prev), art, vp, mid));
      return;
    }
    if (m.z > 1) setZoom(clampZoom({ z: m.z, x: m.x + e.clientX - was.x, y: m.y + e.clientY - was.y }, art, vp));
  };
  const up = (e: React.PointerEvent<HTMLDivElement>) => {
    pts.current.delete(e.pointerId);
  };
  // 트랙패드 벌리기(브라우저가 Ctrl + 휠로 보내요) — 화면 전체 확대를 막으려고 수동 듣기(passive 아님)
  useEffect(() => {
    if (!vpEl) return;
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      const r = vpEl.getBoundingClientRect();
      setZoom(zoomTo(cur.current, cur.current.z * Math.exp(-e.deltaY * 0.01), art, vp, { px: e.clientX - r.left - r.width / 2, py: e.clientY - r.top - r.height / 2 }));
    };
    vpEl.addEventListener("wheel", wheel, { passive: false });
    return () => vpEl.removeEventListener("wheel", wheel);
  }, [vpEl, art, vp, setZoom]);

  const step = (k: number) => setZoom(zoomTo(cur.current, cur.current.z * k, art, vp));
  const goHere = () => {
    if (!here?.pin) {
      toast.show(PLT.mv.noPin);
      return;
    }
    setZoom(viewTo(Math.max(2, cur.current.z), here.pin.x, here.pin.y, art, vp));
    setSel(here.id);
  };
  const inView = pinsInView(
    pins.map((p) => ({ id: p.id, x: p.pin!.x, y: p.pin!.y })),
    zoom,
    art,
    vp,
  ).length;
  const full = allLabels(inView);
  const picked = all.find((p) => p.id === sel) ?? here;
  return (
    <Dialog open onClose={onClose} title={PLT.mv.title} className={css.big} testId="map-big">
      <div className={css.bar}>
        <b data-testid="map-zoom">{PLT.mv.zoom(Math.round(zoom.z * 100))}</b>
        <button type="button" aria-label={PLT.mv.out} disabled={zoom.z <= MAP_VIEW.zoom.min} onClick={() => step(1 / MAP_VIEW.zoom.step)} data-testid="map-out-z">
          −
        </button>
        <button type="button" aria-label={PLT.mv.in} disabled={zoom.z >= MAP_VIEW.zoom.max} onClick={() => step(MAP_VIEW.zoom.step)} data-testid="map-in-z">
          +
        </button>
        <button type="button" aria-label={PLT.mv.hereAria} onClick={goHere} data-testid="map-here-z">
          {PLT.mv.here}
        </button>
        <button type="button" aria-label={PLT.mv.resetAria} onClick={() => setZoom(ZOOM_1)} data-testid="map-reset-z">
          {PLT.mv.reset}
        </button>
      </div>
      <div className={css.body}>
        <div ref={setVpEl} className={css.vp} data-pan={zoom.z > 1 ? "1" : undefined} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} data-testid="map-vp">
          {art.w ? <MapArt pins={pins} lines={lines} url={url} ratio={ratio} vp={vp} art={art} zoom={zoom} sel={sel} mine={mine} gm={gm} labels={full} onPick={setSel} /> : null}
        </div>
        <div className={css.side} data-testid="map-side">
          {picked ? card(picked) : <Guide>{PLT.mv.pick}</Guide>}
        </div>
      </div>
      <Guide className={css.help}>
        {narrow ? PLT.mv.helpMob : PLT.mv.helpPc}
        {url ? "" : ` ${PLT.mv.helpAuto}`} {PLT.mv.helpTail}
        {full ? "" : ` ${PLT.mv.fewLabels}`}
      </Guide>
    </Dialog>
  );
}
