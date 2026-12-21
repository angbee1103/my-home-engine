import "server-only";
import { placeData, readLink, readPlace, tidyAreas, type PlaceDef } from "../engine/places";
import { PLACE } from "../limits";
import { lineText } from "../text-clean";
import type { Raw } from "./common";

/**
 * 홈 백업의 세계 몫 가운데 장소 · 연결(W5-① · D6b 15-5 · D11 4장 7번 "다섯 곳에 한 줄씩").
 * 장소의 칸 묶음은 엔진의 읽기(readPlace)로 다시 읽은 모양으로 들여요(모르는 칸은 떨어져 나가요 — 장소 연습실의 표시 lab_key만 남겨요).
 * 방 · 진입이 가리키는 장소가 백업에 없으면 그 칸은 비워요(장소 없는 방 · 진입 — 바깥 열쇠가 막히지 않게).
 * 지역(W5-② · D11-W5-2 5장 "다섯 곳"): 지역 줄을 먼저 · 안쪽 장소를 뒤에 들여요(area_id 열쇠가 막히지 않게).
 * 지역이 백업에 없으면 안쪽 장소는 바깥 장소가 되고 · 층이 다른 두 곳의 연결은 빠지고 · 지역 줄을 가리키는 방 · 진입은 그 지역의 처음 장소로(없으면 비움).
 */
export const PLACE_TABLES = ["w_places", "w_place_links"] as const;
export type PlaceTable = (typeof PLACE_TABLES)[number];
export type PlaceRows = Record<PlaceTable, Raw[]>;

const okId = (x: unknown): x is string => typeof x === "string" && x.length > 0 && x.length <= 120;
const isObj = (x: unknown) => !!x && typeof x === "object" && !Array.isArray(x);

export const PLACE_ROW_OK: Record<PlaceTable, (r: Raw) => boolean> = {
  w_places: (r) => okId(r.id) && okId(r.world_id) && !!lineText(r.name, PLACE.name) && typeof r.kind === "string" && /^[a-z]{1,12}$/.test(r.kind) && isObj(r.data) && JSON.stringify(r.data).length <= PLACE.data,
  w_place_links: (r) => okId(r.world_id) && okId(r.a) && okId(r.b) && r.a !== r.b && (r.dir === "both" || r.dir === "one"),
};

/** 들여놓을 것: 들이는 세계의 것만 · 장소는 세계마다 PLACE.max까지 · 연결은 같은 세계의 두 장소일 때만(같은 줄은 하나) */
export function planPlaces(rows: PlaceRows, worlds: ReadonlySet<string>): PlaceRows {
  const n = new Map<string, number>();
  const places = rows.w_places.filter((p) => {
    if (!worlds.has(p.world_id as string)) return false;
    const c = (n.get(p.world_id as string) ?? 0) + 1;
    n.set(p.world_id as string, c);
    return c <= PLACE.max;
  });
  const defs = new Map<string, PlaceDef>();
  for (const p of places) defs.set(p.id as string, readPlace({ id: p.id as string, name: p.name as string, kind: p.kind as string, ord: Number(p.ord ?? 0), rev: Number(p.rev ?? 1), data: p.data, is_area: p.is_area, area_id: p.area_id }));
  // 지역은 같은 세계의 지역 줄만 가리켜요(다른 세계 · 없는 지역이면 바깥 장소로 — tidyAreas와 같은 규칙)
  const worldOf = new Map(places.map((p) => [p.id as string, p.world_id as string]));
  for (const [id, d] of defs) if (d.area && worldOf.get(d.area) !== worldOf.get(id)) defs.set(id, { ...d, area: null, canExit: false });
  const at = new Map(places.map((p) => [p.id as string, p.world_id as string]));
  const seen = new Set<string>();
  const raw = rows.w_place_links.filter((l) => {
    const k = `${l.a}\u0000${l.b}`;
    const ok = readLink({ a: l.a as string, b: l.b as string, dir: l.dir as string }) && at.get(l.a as string) === l.world_id && at.get(l.b as string) === l.world_id && worlds.has(l.world_id as string);
    return ok && !seen.has(k) && !!seen.add(k);
  });
  const tidy = tidyAreas([...defs.values()], raw.map((l) => ({ a: l.a as string, b: l.b as string, dir: l.dir === "one" ? "one" : "both" })));
  const fixed = new Map(tidy.list.map((d) => [d.id, d]));
  const kept = new Set(tidy.links.map((l) => `${l.a}\u0000${l.b}`));
  const out = places.map((p) => {
    const d = fixed.get(p.id as string)!;
    const lab = isObj(p.data) && typeof (p.data as Raw).lab_key === "string" ? { lab_key: String((p.data as Raw).lab_key).slice(0, 20) } : {};
    return { ...p, name: d.name, kind: d.kind, is_area: d.isArea, area_id: d.area, data: { ...placeData(d), ...lab } } as Raw;
  });
  // 지역 줄 먼저(안쪽 장소의 area_id 열쇠)
  out.sort((a, b) => Number(b.is_area === true) - Number(a.is_area === true));
  return { w_places: out, w_place_links: raw.filter((l) => kept.has(`${l.a}\u0000${l.b}`)) };
}
/** 방 · 진입이 가리키는 장소 — 같은 세계에 들여놓는 장소가 아니면 비워요 */
export function keepPlace(places: readonly Raw[]): (r: Raw) => Raw {
  const at = new Map(places.map((p) => [p.id as string, p]));
  // 지역 줄을 가리키면 그 지역의 처음 장소로(처음 장소가 같은 지역 안에 없으면 비움 — 방 · 진입은 지역 줄에 앉지 않아요 · W5-②)
  const spot = (id: string, world: unknown): string | null => {
    const p = at.get(id);
    if (!p || p.world_id !== world) return null;
    if (p.is_area !== true) return id;
    const st = isObj(p.data) && typeof (p.data as Raw).area_start === "string" ? ((p.data as Raw).area_start as string) : "";
    const s = at.get(st);
    return s && s.world_id === world && s.area_id === id && s.is_area !== true ? st : null;
  };
  return (r) => {
    const to = r.place_id ? spot(r.place_id as string, r.world_id) : null;
    return to === r.place_id ? r : { ...r, place_id: to };
  };
}
