/**
 * 장소 · 지도 편집이 고치는 모양(W9-③) — 화면 · 저장 문이 같이 써요. DB의 칸 묶음(data)은 엔진의 읽기(readPlace)와 쓰기(placeData) 하나로만 드나들어요.
 * 연결은 적은 쪽 장소의 칸(`links`)이에요 — 상대 쪽에서는 "이어 온 길"로 보여요.
 */
import { placeData, readPlace, type ExitWay, type PlaceDef, type PlaceLink } from "../engine/places";
import type { ListBase, PlaceName, Raw } from "../lists/spec";
import type { ListKind } from "../keys";
import type { WorldFields } from "../types";

/** 장소 하나 — d = 칸 묶음(★ 열쇠는 엔진의 것 · 종류 `kind` · 지역 `area` · 연결 `links`는 표의 칸이라 여기에 같이 얹어요) */
export type PlaceOpen = { id: string; n: string; isArea: boolean; d: Raw; rev: number; draft: boolean };
export type PlacePut = PlaceOpen & { del?: true };
export type MapSet = WorldFields["map"];
/** 화면이 한 번에 받는 것 — GM 쪽에게만(300곳까지라 통째로) */
export type PlaceBase = {
  base: ListBase; places: PlaceOpen[]; /** 진입의 [이동] 블록(갈 방법 · 나가는 길 점검) */ ways: ExitWay[]; /** 효과 "장소 열기"가 여는 장소 */ opened: string[]; map: MapSet;
};
export type PlaceSave = { items: PlacePut[]; map?: { from: MapSet; to: MapSet }; /** 새 플래그(임시 번호 · 이름 — 세계 전체 범위) */ flags?: { id: string; n: string }[] };
export type PlaceProblem = { id: string; k: string; why: string };
export type PlaceSaved =
  | { saved: true; ids: Record<string, string> }
  | { saved: false; clash: { id: string; now: PlaceOpen | null }[]; map?: MapSet; problems: PlaceProblem[] };
/** 쓰는 곳 — entry 여기 달린 진입 · move 이 장소를 가리키는 진입 · list 목록 · set 세계 설정 · link 연결 · area 안쪽 장소 · place 다른 장소의 조건 · start 처음 장소 */
export type PlaceUse = { at: "entry" | "move" | "list" | "set" | "link" | "area" | "place" | "start"; kind?: ListKind; id: string; n: string };
export type PlaceUses = { refs: PlaceUse[]; /** 대화방(끝난 방 · 지운 방까지) */ rooms: number; built: number; run: number };

export type LinkRow = { p: string; d: "both" | "one" };
export const linksOf = (o: PlaceOpen): LinkRow[] => (Array.isArray(o.d.links) ? (o.d.links as LinkRow[]) : []);
const str = (x: unknown): string => (typeof x === "string" ? x : "");
export const areaOf = (o: PlaceOpen): string => (o.isArea ? "" : str(o.d.area));

/** 저장된 장소 → 고치는 모양 */
export function placeOpenOf(p: PlaceDef, links: readonly PlaceLink[]): PlaceOpen {
  const { draft: _d, pin, bg_at, bg_tz_at, ...d } = placeData(p) as Raw & { pin: Raw };
  void _d;
  return {
    id: p.id, n: p.name, isArea: p.isArea, rev: p.rev, draft: p.draft,
    d: {
      ...d, bg_at: bg_at ?? {}, bg_tz_at: bg_tz_at ?? {}, kind: p.kind, ...(p.isArea ? {} : { area: p.area ?? "" }), pin: { ...pin, s: pin.s ?? "" }, area_map: p.areaMap,
      links: links.filter((l) => l.a === p.id).map((l): LinkRow => ({ p: l.b, d: l.dir })),
    },
  };
}
/** 고치는 모양 → 엔진의 장소(미리보기 · 점검 · 저장) */
export const placeDefOf = (o: PlaceOpen, ord = 0): PlaceDef => {
  const pin = (o.d.pin ?? {}) as Raw;
  return readPlace({ id: o.id, name: o.n, kind: str(o.d.kind), ord, rev: o.rev, data: { ...o.d, pin: { ...pin, s: pin.s === "" ? null : pin.s }, draft: o.draft }, is_area: o.isArea, area_id: areaOf(o) || null });
};
export const placeDataOf = (o: PlaceOpen): Raw => placeData(placeDefOf(o));
export const placeLinksOf = (list: readonly PlaceOpen[]): PlaceLink[] => list.flatMap((o) => linksOf(o).filter((l) => l.p && l.p !== o.id).map((l) => ({ a: o.id, b: l.p, dir: l.d === "one" ? ("one" as const) : ("both" as const) })));
/** 겹(바깥 · 지역)이 달라진 연결 떼기 — 장소의 지역을 바꾸면 서버도 이렇게 떼요. 아직 안 고른 줄 · 없는 장소를 가리키는 줄은 〈고칠 것〉으로 보이게 그대로 */
export function tidyLinks(list: readonly PlaceOpen[]): PlaceOpen[] {
  const layer = new Map(list.map((o) => [o.id, areaOf(o)]));
  return list.map((o) => {
    const l = linksOf(o);
    const ok = l.filter((x) => !x.p || !layer.has(x.p) || layer.get(x.p) === areaOf(o));
    return ok.length === l.length ? o : { ...o, d: { ...o.d, links: ok } };
  });
}
export const placeName = (o: PlaceOpen): PlaceName => ({ id: o.id, n: o.n, area: areaOf(o), isArea: o.isArea, draft: o.draft });

/** 그 장소에 붙는 그림들(칸의 이름 · 파일) */
export function placePics(o: PlaceOpen): { k: string; file: string }[] {
  const out: { k: string; file: string }[] = [];
  const add = (k: string, x: unknown) => typeof x === "string" && x && out.push({ k, file: x });
  if (o.isArea) add("area_map", o.d.area_map);
  else {
    add("bg", o.d.bg);
    add("pic", o.d.pic);
    for (const x of Object.values((o.d.bg_tz ?? {}) as Raw)) add("bg_tz", x);
  }
  return out;
}
/** 복제 · 다시 만들기 — 그림은 그 장소에만 붙어서 같이 안 가요 */
export const noPlacePics = (d: Raw): Raw => {
  const { pic_fit: _f, ...rest } = d;
  void _f;
  return { ...rest, bg: null, bg_at: {}, bg_tz: {}, bg_tz_at: {}, pic: null, area_map: null };
};

/** 지역의 처음 장소 — 비워 두면 안쪽 첫 장소(노는 화면의 startOf와 같은 셈) */
export const startIn = (a: PlaceOpen, list: readonly PlaceOpen[]): PlaceOpen | undefined => {
  const inner = list.filter((o) => areaOf(o) === a.id);
  return inner.find((o) => o.id === a.d.area_start) ?? inner.find((o) => !o.draft && (o.d.pin as { m?: string } | undefined)?.m !== "none");
};

/** 다른 장소 · 지도 설정이 이 장소를 쓰는 곳 — 고치는 중까지 얹은 목록에서(저장 문도 같은 셈) */
export function placeUsesIn(id: string, list: readonly PlaceOpen[], start: string): PlaceUse[] {
  const out: PlaceUse[] = start === id ? [{ at: "start", id: "", n: "" }] : [];
  for (const o of list) {
    if (o.id === id) continue;
    if (areaOf(o) === id) out.push({ at: "area", id: o.id, n: o.n });
    if (linksOf(o).some((l) => l.p === id)) out.push({ at: "link", id: o.id, n: o.n });
    const { links: _l, area: _a, ...d } = o.d;
    void _l;
    void _a;
    if (JSON.stringify(d).includes(`"${id}"`)) out.push({ at: "place", id: o.id, n: o.n });
  }
  return out;
}
