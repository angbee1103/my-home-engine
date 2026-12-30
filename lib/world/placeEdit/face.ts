/** 편집 화면의 지도가 그리는 모습(W9-③) — 고치는 중의 장소에서 바로 셈해요. 핀 · 선의 모양은 노는 화면의 지도(play/MapArt.tsx)와 같은 자료예요 */
import { pinLookOf, type MapLook, type PlaceDef, type PlaceLink } from "../engine/places";
import { MAP_EDIT, PLACE } from "../limits";
import { LT } from "../textList";
import type { MapFace, PlaceFace } from "../types";
import { areaOf, placeDefOf, placeLinksOf, type PlaceOpen } from "./form";

const clamp = (n: number, k: "x" | "y" | "z") => Math.min(PLACE.pin[k].max, Math.max(PLACE.pin[k].min, Math.round(n)));
export const pinAt = (x: number, y: number) => ({ x: clamp(x, "x"), y: clamp(y, "y") });
export const pinSize = (z: number) => clamp(z, "z");

export type EditFace = { pins: PlaceFace[]; lines: MapFace["lines"]; /** 이 겹에 있는데 핀을 안 찍은 장소 */ bare: PlaceOpen[] };
/** 그 겹(바깥 = "")의 핀 · 연결 선. 참여자에게 처음부터 보이지는 않는 핀(덜 채움 · 해금 · 핀 조건)은 흐리게(seen "q") */
export function editFace(list: readonly PlaceOpen[], layer: string, look: MapLook["pins"]): EditFace {
  const mine = list.filter((o) => areaOf(o) === layer);
  const defs = new Map(mine.map((o) => [o.id, placeDefOf(o)]));
  const on = (d: PlaceDef | undefined): d is PlaceDef => !!d && d.pin.m !== "none";
  const pins = mine.flatMap((o): PlaceFace[] => {
    const d = defs.get(o.id)!;
    if (!on(d)) return [];
    const inner = o.isArea ? list.filter((x) => areaOf(x) === o.id) : [];
    return [{
      id: o.id, name: o.n || LT.noName, kind: d.kind, here: false, text: "", when: null, go: null, lock: null, cost: "", lack: [], rooms: 0, near: false,
      seen: d.draft || d.unlock === "flag" || d.pin.m === "cond" ? "q" : "yes",
      ...(o.isArea ? { area: { inner: inner.length, start: inner.find((x) => x.id === d.areaStart)?.n ?? null } } : {}),
      pin: { x: d.pin.x, y: d.pin.y, z: d.pin.z, ...pinLookOf(d, look) },
    }];
  });
  const lines = linesOf(placeLinksOf(mine).filter((l) => on(defs.get(l.a)) && on(defs.get(l.b))), defs);
  return { pins, lines, bare: mine.filter((o) => !on(defs.get(o.id))) };
}
/** 두 장소 사이의 줄은 하나로 — 서로 한쪽씩 적었거나 한쪽이 "오가기"면 오가기 */
function linesOf(links: readonly PlaceLink[], defs: ReadonlyMap<string, PlaceDef>): MapFace["lines"] {
  const out = new Map<string, MapFace["lines"][number]>();
  for (const l of links) {
    const key = [l.a, l.b].sort().join(" ");
    const was = out.get(key);
    const unk = defs.get(l.a)!.unlock === "flag" || defs.get(l.b)!.unlock === "flag";
    if (!was) out.set(key, { a: l.a, b: l.b, one: l.dir === "one", unk });
    else if (l.dir === "both" || was.a !== l.a) was.one = false;
  }
  return [...out.values()];
}

/** 새 핀의 자리 — 보던 곳 가운데에서 가장 가까운 빈자리(다른 핀과 겹치지 않게). 빈자리가 없으면 그 자리 그대로 */
export function freeSpot(at: { x: number; y: number }, taken: readonly { x: number; y: number }[]): { x: number; y: number } {
  const step = MAP_EDIT.off;
  const spots: { x: number; y: number; d: number }[] = [];
  for (let i = -12; i <= 12; i++)
    for (let j = -12; j <= 12; j++) {
      const [x, y] = [at.x + i * step, at.y + j * step];
      if (x >= PLACE.pin.x.min && x <= PLACE.pin.x.max && y >= PLACE.pin.y.min && y <= PLACE.pin.y.max) spots.push({ ...pinAt(x, y), d: i * i + j * j });
    }
  spots.sort((a, b) => a.d - b.d);
  // 이름표까지 안 겹치게 넉넉히 — 핀이 많아 그런 자리가 없으면 핀끼리만
  const far = (n: number) => spots.find((s) => taken.every((t) => Math.hypot(t.x - s.x, t.y - s.y) >= step * n));
  const got = far(1.5) ?? far(0.75);
  return got ? { x: got.x, y: got.y } : pinAt(at.x, at.y);
}
