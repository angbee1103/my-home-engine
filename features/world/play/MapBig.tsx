"use client";
/**
 * 지도 · 크게 보기 창(W5-③-나 · 시안 World-Map .mapw2 · World-Map-M — PC는 왼쪽 지도 + 오른쪽 장소 카드 · 폰은 위 지도 + 아래 카드).
 * - 확대 100 ~ 400%(버튼 한 번에 1.4배) · 1배면 안 움직여요 · 끌어서 옮기기 · 두 손가락 벌리기 · 트랙패드 벌리기(Ctrl + 휠)
 * - 첫 화면 = 핀 12개 이하면 전체 · 많으면 지금 장소 + 가까운 곳(시안 "멤버 첫 화면")
 * - 이름표는 보는 칸 안의 핀이 많으면 지금 방 · 고른 핀 · 내 방이 있는 곳만(확정 2026-12-21)
 * 핀 위에서 누른 손가락은 끌기로 잡지 않아요(핀 누르기가 먼저).
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Dialog } from "@/components/common/Dialog";
import { useToast } from "@/components/common/toast/ToastProvider";
import { useNarrow } from "@/lib/shell/useNarrow";
import { MAP_VIEW } from "@/lib/world/limits";
import { ZOOM_1, allLabels, artBox, fitFor, pinsInView, viewTo, zoomTo } from "@/lib/world/mapView";
import { PLT } from "@/lib/world/textPlace";
import type { MapFace, PlaceFace } from "@/lib/world/types";
import { Guide } from "../Guide";
import { MapArt } from "./MapArt";
import { useBox } from "./useBox";
import { useMapZoom } from "./useMapZoom";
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
  const { zoom, cur, setZoom, hands } = useMapZoom(vpEl, vp, art);
  // 첫 화면 — 칸 크기를 안 뒤 한 번(지금 장소 + 가까운 곳)
  const fitted = useRef(false);
  useEffect(() => {
    if (fitted.current || !art.w) return;
    fitted.current = true;
    const at = pins.map((p) => ({ id: p.id, x: p.pin!.x, y: p.pin!.y }));
    const f = fitFor(at, here?.pin ? here.id : null, ratio, linkOnly ? pins.filter((p) => p.near).map((p) => p.id) : null);
    setZoom(f.z > 1 ? viewTo(f.z, f.cx, f.cy, art, vp) : ZOOM_1);
  }, [art, vp, pins, here, ratio, linkOnly, setZoom]);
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
        <div ref={setVpEl} className={css.vp} data-pan={zoom.z > 1 ? "1" : undefined} {...hands} data-testid="map-vp">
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
