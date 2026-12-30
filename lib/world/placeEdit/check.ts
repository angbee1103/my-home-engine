/**
 * 장소 하나의 검사 · 점검(W9-③ · 시안 11-5 `errsOf` · D6c 3장) — 화면이 미리 보고, 서버가 저장하기 전에 **같은 함수로 한 번 더** 봐요.
 * 〈고칠 것〉은 저장을 막고(덜 채움이면 빈 칸은 빼고), 점검(나가는 길 · 안쪽이 빈 지역)은 알리기만 해요.
 */
import { stuckPlaces, tidyAreas, type ExitWay, type PlaceDef, type PlaceLink, type Stuck } from "../engine/places";
import { worldNameKey } from "../input";
import { PLACE } from "../limits";
import { blocks, checkFields, fillAll, type Fault } from "../lists/check";
import type { ListBase, ListCtx, Raw } from "../lists/spec";
import { ctxOf } from "../lists/check";
import { lineText } from "../text-clean";
import { LT } from "../textList";
import { PE } from "../textPlaceEdit";
import { areaOf, linksOf, placeDefOf, placeLinksOf, placeName, type PlaceOpen } from "./form";
import { placeFields } from "./spec";

const W = PE.why;
/** 장소를 볼 때의 세계 — list = 고치는 중까지 얹은 장소 모두 */
export type PlaceWorld = { list: readonly PlaceOpen[]; ways: readonly ExitWay[]; opened: ReadonlySet<string>; /** 지도를 끈 세계이거나 "연결된 곳만" */ linkOnly: boolean; mapOn: boolean };

/** 목록의 바탕에 고치는 중의 장소를 얹은 것 — 고르는 칸 · 조건이 이 장소들을 봐요 */
export function placeBaseCtx(base: ListBase, list: readonly PlaceOpen[], flags: readonly { id: string; n: string }[] = []): ListCtx {
  const places = list.map((o) => ({ id: o.id, n: o.n || LT.noName, ...(o.isArea ? { k: "a" as const } : o.d.kind === "camp" ? { k: "c" as const } : o.d.kind === "danger" ? { k: "d" as const } : {}) }));
  return { ...ctxOf({ ...base, places, flags: [...base.flags, ...flags] }), pl: { id: "", isArea: false, rows: list.map(placeName) } };
}
export const placeCtx = (c: ListCtx, o: Pick<PlaceOpen, "id" | "isArea">): ListCtx => ({ ...c, pl: { id: o.id, isArea: o.isArea, rows: c.pl!.rows } });
/** 새 장소의 내용 — 지금 보이는 칸의 처음 값들 */
export const newPlace = (isArea: boolean, c: ListCtx): Raw => fillAll(placeFields(isArea), { kind: "normal", ...(isArea ? {} : { area: "" }), links: [], cost: { on: false, rows: [] }, eff: { on: false, list: [] }, pin: { m: "always", conds: [], x: 50, y: 50, c: null, s: "", z: 100 }, bg_at: {}, bg_tz: {}, bg_tz_at: {}, area_start: "", area_map: null }, c);

/** 여기서 갈 수 있는 곳(내가 정한 길 + "오가기"로 이어 온 길) · 다른 장소에서 이어 온 길 */
export function reachOf(id: string, links: readonly PlaceLink[]): string[] {
  return [...new Set(links.flatMap((l) => (l.a === id ? [l.b] : l.dir === "both" && l.b === id ? [l.a] : [])))];
}
export const comeTo = (id: string, links: readonly PlaceLink[]): PlaceLink[] => links.filter((l) => l.b === id);

export function checkPlace(o: PlaceOpen, c0: ListCtx, w: PlaceWorld): { n: string; d: Raw; faults: Fault[] } {
  const c = placeCtx(c0, o);
  const { out, faults, add } = checkFields(placeFields(o.isArea), o.id, o.d, c);
  const n = lineText(o.n, PLACE.name);
  if (!n) add("", "n", n === null ? LT.why.long : LT.why.name);
  else if (w.list.some((x) => x.id !== o.id && worldNameKey(x.n) === worldNameKey(n))) add("", "n", LT.why.taken);
  const d: Raw = { ...(o.isArea ? { kind: "normal" } : {}), ...out };
  const pin = d.pin as Raw;
  if (pin.m === "cond" && !(pin.conds as unknown[] | undefined)?.length) add("pin", "pin.conds", W.pinConds, true);
  const conds = (Array.isArray(d.conds) ? d.conds : []) as Raw[];
  if (d.unlock === "flag" && d.unlock_flag && conds.some((x) => x.what === "flag" && x.name === d.unlock_flag && x.st === "off")) add("open", "conds", W.never);
  if (d.unlock === "open" && w.opened.has(o.id)) add("open", "unlock", W.opened);
  if (o.isArea && !d.area_start && w.list.some((x) => areaOf(x) === o.id)) add("base", "area_start", W.start, true);
  // 갈 방법 — 같은 겹의 다른 장소가 하나라도 있을 때만 따져요(첫 장소는 이을 곳이 없으니까)
  const links = placeLinksOf(w.list);
  const layer = o.isArea ? "" : areaOf(o);
  const alone = !w.list.some((x) => x.id !== o.id && (x.isArea ? "" : areaOf(x)) === layer);
  const tied = linksOf(o).some((l) => l.p) || links.some((l) => l.b === o.id);
  const door = w.ways.some((x) => x.to === o.id) || (!o.isArea && w.list.some((x) => x.isArea && x.d.area_start === o.id));
  if (!alone && !tied && !door) {
    if (w.linkOnly) add("move", "links", W.noLink, true);
    else if (pin.m === "none") add("pin", "pin.m", W.noWay, true);
  }
  return { n: n ?? o.n, d, faults };
}
export const placeBlocks = (faults: readonly Fault[], draft: boolean): Fault[] => blocks(faults, draft);

/** 점검 — 나가는 길(노는 화면에 나오는 장소끼리만 셈) + 안쪽이 빈 지역 */
export type PlaceMark = Stuck["kind"] | "empty";
export function placeMarks(w: PlaceWorld): Map<string, PlaceMark> {
  const { list, links } = playSet(w.list);
  const out = new Map<string, PlaceMark>();
  for (const s of list.length > 1 ? stuckPlaces(list, links, w.linkOnly, w.ways) : []) if (!out.has(s.id)) out.set(s.id, s.kind);
  for (const a of list) if (a.isArea && !list.some((p) => p.area === a.id)) out.set(a.id, "empty");
  return out;
}
/** 고치는 중의 장소들 → 노는 화면이 볼 모습(덜 채운 곳은 빼고) */
export const playSet = (list: readonly PlaceOpen[]): { list: PlaceDef[]; links: PlaceLink[] } => tidyAreas(list.filter((o) => !o.draft).map(placeDefOf), placeLinksOf(list));
