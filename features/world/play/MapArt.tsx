"use client";
/**
 * 지도 그림 한 판 — 그림(지도 그림 또는 자동 지도 모눈) · 연결 선 · 핀(W5-③-나 · 시안 World-Map .mapart · .zpln · .pin).
 * 작은 지도(지도 탭)와 크게 보기가 같이 써요. 자리 · 확대는 부르는 쪽이 셈해서 넘겨요(lib/world/mapView.ts).
 * 핀의 겉(이름 · 색 · 모양 · "?")은 서버가 걸러 준 것 그대로예요(w_places — Y65 · Y82).
 */
import type { CSSProperties, PointerEvent } from "react";
import { lineOf, pinPx, type Box, type MapZoom } from "@/lib/world/mapView";
import { PLT } from "@/lib/world/textPlace";
import type { MapFace, PlaceFace } from "@/lib/world/types";
import css from "./map.module.css";

type Props = {
  /** 핀이 있는 장소(서버가 준 차례 그대로) */
  pins: PlaceFace[];
  lines: MapFace["lines"];
  /** 지도 그림 주소(없으면 자동 지도) · 그림 비율(가로 ÷ 세로) */
  url: string | null;
  ratio: number;
  /** 보는 칸 · 그 안의 그림 크기 · 확대 */
  vp: Box;
  art: Box;
  zoom: MapZoom;
  /** 고른 핀 · 내 캐릭터가 든 다른 방이 있는 곳 · GM 쪽(플레이어에게 안 보이는 핀을 흐리게) */
  sel?: string | null;
  mine: ReadonlySet<string>;
  gm?: boolean;
  /** 이름표를 다 보여 줄까(아니면 지금 방 · 고른 핀 · 내 방이 있는 곳만 — 확정 2026-12-21) · 작은 지도면 이름표 없음 */
  labels: boolean | "none";
  /** 핀을 누르면(없으면 누를 수 없는 작은 지도) */
  onPick?: (id: string) => void;
  /** 핀을 잡으면(편집 화면의 끌어 놓기 — W9-③) */
  onGrab?: (id: string, e: PointerEvent<HTMLButtonElement>) => void;
};

export function MapArt({ pins, lines, url, ratio, vp, art, zoom, sel = null, mine, gm = false, labels, onPick, onGrab }: Props) {
  const at = new Map(pins.map((p) => [p.id, p.pin!]));
  const box: CSSProperties & Record<"--mz", string> = {
    left: (vp.w - art.w) / 2,
    top: (vp.h - art.h) / 2,
    width: art.w,
    height: art.h,
    transform: `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.z})`,
    "--mz": String(zoom.z),
    ...(url ? { backgroundImage: `url("${url.replace(/"/g, "%22")}")` } : {}),
  };
  return (
    <div className={css.art} data-auto={url ? undefined : "1"} style={box} data-testid="map-art">
      {url
        ? null
        : lines.map((l) => {
            const a = at.get(l.a);
            const b = at.get(l.b);
            if (!a || !b) return null;
            const g = lineOf(a, b, ratio);
            return (
              <i
                key={`${l.a}-${l.b}`}
                className={css.line}
                data-one={l.one ? "1" : undefined}
                data-unk={l.unk ? "1" : undefined}
                style={{ left: `${g.left}%`, top: `${g.top}%`, width: `${g.len}%`, transform: `rotate(${g.deg}deg)` }}
                aria-hidden="true"
                data-testid="map-line"
              />
            );
          })}
      {pins.map((p) => {
        const pin = p.pin!;
        const q = p.name === null;
        const px = q ? 20 : pinPx(pin.z);
        const on = sel === p.id;
        const isMine = mine.has(p.id);
        const showLab = labels !== "none" && (labels || p.here || on || isMine);
        const style = { left: `${pin.x}%`, top: `${pin.y}%`, "--ph": `${px}px` } as CSSProperties;
        const marks = {
          "data-cur": p.here ? "1" : undefined,
          "data-on": on ? "1" : undefined,
          "data-q": q ? "1" : undefined,
          "data-dim": gm && p.seen && p.seen !== "yes" ? "1" : undefined,
          "data-area": p.area ? "1" : undefined,
        };
        const inner = (
          <>
            <i className={css.shape} data-k="mpin" data-s={q ? "q" : (pin.s ?? "circle")} style={q ? undefined : { backgroundColor: pin.c ?? undefined }} aria-hidden="true">
              {q ? "?" : null}
              {p.area ? <i className={css.ring} /> : null}
            </i>
            {isMine && !p.here ? <i className={css.mine} aria-hidden="true" /> : null}
            {showLab ? (
              <span className={css.lab} data-k="chip" aria-hidden="true">
                {p.name ?? PLT.unknown}
              </span>
            ) : null}
            {showLab && p.rooms > 0 ? (
              <span className={css.rm} aria-hidden="true">
                {PLT.mv.rooms(p.here, p.rooms)}
              </span>
            ) : null}
          </>
        );
        return onPick ? (
          <button
            key={p.id}
            type="button"
            className={css.pin}
            style={style}
            {...marks}
            data-pin=""
            aria-pressed={on}
            aria-label={PLT.mv.pinAria(p.name, p.here, p.rooms)}
            onClick={() => onPick(p.id)}
            onPointerDown={onGrab ? (e) => onGrab(p.id, e) : undefined}
            data-testid="map-pin"
          >
            {inner}
          </button>
        ) : (
          <span key={p.id} className={css.pin} style={style} {...marks} data-testid="map-dot">
            {inner}
          </span>
        );
      })}
    </div>
  );
}
