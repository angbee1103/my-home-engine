/** 장소의 줄 → 엔진이 쓰는 모양(W5-①). 서버와 시험 플레이가 같이 써요 */
import { inPlay, readLink, readMapLook, readMapRules, readPlace, tidyAreas, type MapLook, type MapRules, type PlaceDef, type PlaceLink } from "../engine/places";
import { readSys, type SysRules } from "../rollRules";
import type { Raw } from "./raw";

/** w_places의 한 줄 → PlaceDef(지역 칸 포함) */
export const rowPlace = (r: Raw): PlaceDef =>
  readPlace({ id: r.id as string, name: r.name as string, kind: r.kind as string, ord: Number(r.ord), rev: Number(r.rev), data: r.data, is_area: r.is_area, area_id: r.area_id ?? null });

export type PlaceSet = { list: PlaceDef[]; by: Map<string, PlaceDef>; links: PlaceLink[]; map: MapRules; sys: SysRules; /** 지도 그림 · 종류 기본 핀(W5-③-나) */ look: MapLook };
/** 장소 · 연결 · 규칙의 줄로 그 세계의 지도 한 벌 — draft = 덜 채운 장소까지(편집 화면 · 시험 플레이) */
export function placeSetOf(rows: readonly Raw[], linkRows: readonly Raw[], raw: unknown, draft = false): PlaceSet {
  const read = rows.map(rowPlace);
  const all = draft ? read : inPlay(read);
  const linksRaw = all.length ? linkRows.flatMap((r) => { const l = readLink({ a: r.a as string, b: r.b as string, dir: r.dir as string }); return l ? [l] : []; }) : [];
  // 지역 칸을 맞추고 다른 겹끼리의 연결은 버려요(P24 · W5-②)
  const { list, links } = tidyAreas(all, linksRaw);
  const rules = (raw ?? {}) as Raw;
  return { list, by: new Map(list.map((x) => [x.id, x])), links, map: readMapRules(rules), sys: readSys(rules.sys), look: readMapLook(rules) };
}
