"use client";
/**
 * 지도의 확대 · 옮기기(W5-③-나의 크게 보기에서 떼어 냄 — W9-③의 편집 지도와 같이 써요) — 끌어서 옮기기 · 두 손가락 벌리기 · 트랙패드 벌리기(Ctrl + 휠).
 * 핀 위에서 누른 손가락은 끌기로 잡지 않아요(핀 누르기 · 핀 끌기가 먼저). max = 가장 크게(처음 값은 노는 화면의 4배)
 */
import { useCallback, useEffect, useRef, useState, type PointerEvent, type RefObject } from "react";
import { MAP_VIEW } from "@/lib/world/limits";
import { ZOOM_1, clampZoom, zoomTo, type Box, type MapZoom } from "@/lib/world/mapView";

type Hand = (e: PointerEvent<HTMLDivElement>) => void;
export type MapHands = { onPointerDown: Hand; onPointerMove: Hand; onPointerUp: Hand; onPointerCancel: Hand };
export function useMapZoom(vpEl: HTMLDivElement | null, vp: Box, art: Box, max: number = MAP_VIEW.zoom.max): { zoom: MapZoom; cur: RefObject<MapZoom>; setZoom: (m: MapZoom) => void; hands: MapHands } {
  const [zoom, setZoomState] = useState<MapZoom>(ZOOM_1);
  // 손가락이 움직이는 동안은 화면 값보다 이 값을 기준으로(이벤트가 몰려 와도 어긋나지 않게 — 시안 this.mz)
  const cur = useRef<MapZoom>(ZOOM_1);
  const setZoom = useCallback((m: MapZoom) => {
    cur.current = m;
    setZoomState(m);
  }, []);
  // 칸 크기가 바뀌면(창 크기 · 폰 돌리기) 옮긴 만큼을 다시 맞춰요
  useEffect(() => {
    if (art.w) setZoom(clampZoom(cur.current, art, vp, max));
  }, [art, vp, max, setZoom]);
  const pts = useRef(new Map<number, { x: number; y: number }>());
  const rel = (cx: number, cy: number) => {
    const r = vpEl?.getBoundingClientRect();
    return r ? { px: cx - r.left - r.width / 2, py: cy - r.top - r.height / 2 } : { px: 0, py: 0 };
  };
  const down: Hand = (e) => {
    if ((e.target as HTMLElement).closest("[data-pin]")) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* 잡을 수 없는 포인터면 그대로 */
    }
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  const move: Hand = (e) => {
    const was = pts.current.get(e.pointerId);
    if (!was) return;
    const prev = new Map(pts.current);
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const m = cur.current;
    if (pts.current.size >= 2) {
      const [a, b] = [...pts.current.keys()];
      const d = (p: Map<number, { x: number; y: number }>) => Math.hypot(p.get(a!)!.x - p.get(b!)!.x, p.get(a!)!.y - p.get(b!)!.y) || 1;
      const mid = rel((pts.current.get(a!)!.x + pts.current.get(b!)!.x) / 2, (pts.current.get(a!)!.y + pts.current.get(b!)!.y) / 2);
      setZoom(zoomTo(m, (m.z * d(pts.current)) / d(prev), art, vp, mid, max));
      return;
    }
    if (m.z > 1) setZoom(clampZoom({ z: m.z, x: m.x + e.clientX - was.x, y: m.y + e.clientY - was.y }, art, vp, max));
  };
  const up: Hand = (e) => {
    pts.current.delete(e.pointerId);
  };
  // 트랙패드 벌리기(브라우저가 Ctrl + 휠로 보내요) — 화면 전체 확대를 막으려고 수동 듣기(passive 아님)
  useEffect(() => {
    if (!vpEl) return;
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      const r = vpEl.getBoundingClientRect();
      setZoom(zoomTo(cur.current, cur.current.z * Math.exp(-e.deltaY * 0.01), art, vp, { px: e.clientX - r.left - r.width / 2, py: e.clientY - r.top - r.height / 2 }, max));
    };
    vpEl.addEventListener("wheel", wheel, { passive: false });
    return () => vpEl.removeEventListener("wheel", wheel);
  }, [vpEl, art, vp, max, setZoom]);
  return { zoom, cur, setZoom, hands: { onPointerDown: down, onPointerMove: move, onPointerUp: up, onPointerCancel: up } };
}
