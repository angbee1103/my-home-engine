import "server-only";
import type { Tx } from "@/lib/server/db";
import type { CondCtx } from "../engine/cond";
import { inLayer, layerOf, lookIn, nearIds, readBack, readLink, readMapLook, readMapRules, readPlace, type MapLook, stuckPlaces, tidyAreas, type ExitWay, type Look, type MapRules, type PlaceDef, type PlaceLink, inPlay } from "../engine/places";
import { readEntry, type Block } from "../engine/blocks";
import type { Sheet } from "../engine/types";
import { PLACE } from "../limits";
import { tzFit } from "../day";
import { readSys, type SysRules } from "../rollRules";
import type { Raw } from "./common";
import { loadSheets, type Loaded } from "./sheet";

/**
 * 장소를 DB에서 싣는 곳(W5-① · D11-W5-1) — 장소 표는 서버만 읽어요(Y66). 겉은 문이 이 파일의 셈으로 걸러서 줘요.
 * 보이는지 · 갈 수 있는지의 규칙은 엔진(lib/world/engine/places.ts) 하나예요 — 여기서는 싣고 · 조건이 볼 세상을 채워요.
 */
export type PlaceSet = { list: PlaceDef[]; by: Map<string, PlaceDef>; links: PlaceLink[]; map: MapRules; sys: SysRules; /** 지도 그림 · 종류 기본 핀(W5-③-나) */ look: MapLook };

/** 그 세계의 장소 · 연결 · 지도 설정(장소가 없으면 빈 목록). 덜 채운 장소(W9-③)는 노는 화면에 없는 것과 같아요 — draft = 그것까지(편집 화면만) */
export async function placeSet(tx: Tx, world: string, draft = false): Promise<PlaceSet> {
  // 장소 · 연결 · 규칙을 한 번에 보내요(W5-③-나 — 지도 문의 오가는 횟수 줄이기)
  const [rows, linkRows, pRows] = (await Promise.all([
    tx`select id, name, kind, ord, rev, data, is_area, area_id from app.w_places where world_id = ${world} order by ord, id limit ${PLACE.max}`,
    tx`select a, b, dir from app.w_place_links where world_id = ${world} order by a, b`,
    tx`select rules from app.w_world_private where world_id = ${world}`,
  ])) as unknown as [Raw[], Raw[], Raw[]];
  const read = rows.map(rowPlace);
  const raw = draft ? read : inPlay(read);
  const linksRaw = raw.length
    ? linkRows.flatMap((r) => {
        const l = readLink({ a: r.a as string, b: r.b as string, dir: r.dir as string });
        return l ? [l] : [];
      })
    : [];
  // 지역 칸을 맞추고 다른 겹끼리의 연결은 버려요(P24 · W5-②)
  const { list, links } = tidyAreas(raw, linksRaw);
  const [p] = pRows;
  const rules = (p?.rules ?? {}) as Raw;
  return { list, by: new Map(list.map((x) => [x.id, x])), links, map: readMapRules(rules), sys: readSys(rules.sys), look: readMapLook(rules) };
}
/** w_places의 한 줄 → PlaceDef(지역 칸 포함) */
export const rowPlace = (r: Raw): PlaceDef =>
  readPlace({ id: r.id as string, name: r.name as string, kind: r.kind as string, ord: Number(r.ord), rev: Number(r.rev), data: r.data, is_area: r.is_area, area_id: r.area_id ?? null });
/**
 * 장소 몇 곳만(판에 실을 때 — 그 방의 장소 + 블록이 가리키는 곳). 지역(W5-②)을 셈하려고 **같이 실어요**:
 * 안쪽 장소의 지역 줄 · 지역 줄의 처음 장소 · 그 지역의 다른 안쪽 장소(나갈 수 있는 곳 이름 · 처음 장소 — 지역 하나는 작아요)
 */
export async function placesById(tx: Tx, world: string, ids: readonly string[]): Promise<Map<string, PlaceDef>> {
  const want = [...new Set(ids.filter(Boolean))];
  if (!want.length) return new Map();
  const rows = (await tx`
    with w as (select id, area_id, is_area from app.w_places where world_id = ${world} and id = any(${want}))
    select id, name, kind, ord, rev, data, is_area, area_id from app.w_places p
     where p.world_id = ${world} and (
       p.id = any(${want})
       or p.id in (select area_id from w where area_id is not null)
       or p.area_id in (select coalesce(area_id, case when is_area then id end) from w))
     order by ord, id`) as unknown as Raw[];
  return new Map(inPlay(rows.map(rowPlace)).map((p) => [p.id, p]));
}

/**
 * 장소를 보는 세상 — 캐릭터들의 놀이 상태 · 플래그(세계 · 고른 방들 · 그 캐릭터들) · 일차 · 본 엔딩.
 * cond(char, room, roomN, place) = 그 캐릭터 · 그 방에서 조건을 볼 때의 세상(조건 엔진의 CondCtx)
 */
export type Seer = {
  l: Loaded;
  sheets: Map<string, Sheet>;
  sys: SysRules;
  scope: (flag: string) => "world" | "room" | "char" | undefined;
  cond: (char: Sheet | null, room: string | null, roomN: number, place: string | null) => CondCtx;
};
export async function seerFor(tx: Tx, world: string, chars: readonly string[], rooms: readonly string[], now: Date, pre?: Loaded): Promise<Seer> {
  const ids = [...new Set(chars)];
  // 서로 기다릴 것 없는 물음은 한 번에 보내요(W5-③-나 — 결과는 그대로) · pre = 이미 실은 캐릭터 한 벌(같은 문이 판을 실었으면 다시 안 읽어요 — chars가 그 안에 다 든 것일 때만 넘겨요)
  const [l, pRows, defs, vals, wsRows, tzRows, seenRows] = await Promise.all([
    pre ?? loadSheets(tx, world, ids, now),
    tx`select rules from app.w_world_private where world_id = ${world}`,
    tx`select id, scope from app.w_flag_defs where world_id = ${world}`,
    tx`
      select flag_id, room_id, character_id from app.w_flag_values
       where world_id = ${world} and ((room_id is null and character_id is null) or room_id = any(${[...rooms]}) or character_id = any(${ids}))`,
    tx`select day from app.w_world_state where world_id = ${world}`,
    rooms.length ? tx`
      select id, tz, array(select rc.character_id from app.w_room_chars rc join app.w_characters y on y.id = rc.character_id where rc.room_id = w_rooms.id and y.owner_id is not null and y.body <> 'dead') as mates
        from app.w_rooms where id = any(${[...rooms]}) and world_id = ${world}` : Promise.resolve([]),
    ids.length ? tx`select character_id, ending_id from app.w_endings where character_id = any(${ids})` : Promise.resolve([]),
  ]);
  const [p] = pRows as unknown as Raw[];
  const sys = readSys(((p?.rules ?? {}) as Raw).sys);
  const scope = new Map((defs as unknown as Raw[]).map((d) => [d.id as string, d.scope as "world" | "room" | "char"]));
  const on = new Set((vals as unknown as Raw[]).map((v) => (v.room_id ? `${v.flag_id}@r:${v.room_id}` : v.character_id ? `${v.flag_id}@${v.character_id}` : (v.flag_id as string))));
  const [ws] = wsRows as unknown as Raw[];
  const day = Number(ws?.day ?? 1);
  // 방의 시간대(W5-③-가 — 조건 "시간대"는 그 방의 것 · 시간대를 끈 세계는 안 맞음)
  const tzOf = new Map(l.w.dayRules.tzOn ? (tzRows as unknown as Raw[]).map((r) => [r.id as string, tzFit(l.w.dayRules, Number(r.tz ?? 0))]) : []);
  // 그 방의 살아 있는 캐릭터들(조건 "유대" — W7-⑤)
  const matesOf = new Map((tzRows as unknown as Raw[]).map((r) => [r.id as string, r.mates as string[]]));
  const seen = new Set((seenRows as unknown as Raw[]).map((r) => `${r.character_id as string}:${r.ending_id as string}`));
  const flagOn = (room: string | null) => (flag: string, char: string | null): boolean => {
    const sc = scope.get(flag);
    if (sc === "world") return on.has(flag);
    if (sc === "room") return room !== null && on.has(`${flag}@r:${room}`);
    if (sc === "char") return char !== null && on.has(`${flag}@${char}`);
    return false;
  };
  return {
    l, sheets: l.now, sys, scope: (f) => scope.get(f),
    cond: (char, room, roomN, place) => ({ char, flagOn: flagOn(room), roomN, sysOn: (k) => sys[k], kit: l.w.kit, day, seen: (e, c) => seen.has(`${c}:${e}`), place, tz: room !== null ? (tzOf.get(room) ?? null) : null, mates: room !== null ? (matesOf.get(room) ?? []) : [] }),
  };
}
/** 그 방(장소)에서 이 캐릭터들로 장소가 보이나 — spectator = 구경꾼 · 캐릭터 없는 사람(좁은 쪽) · by = 지역 줄을 찾을 곳(안쪽 장소는 지역도 보여야 — W5-②) */
export function lookFrom(s: Seer, p: PlaceDef, chars: readonly string[], room: string | null, roomN: number, place: string | null, spectator: boolean, by: ReadonlyMap<string, PlaceDef>): Look {
  const list = chars.flatMap((id) => (s.sheets.get(id) ? [s.sheets.get(id)!] : []));
  return lookIn(p, by, { chars: list, cond: (c) => s.cond(c, room, roomN, place) }, spectator || !list.length, s.scope);
}

/**
 * 이 사람이 볼 수 있는 장소의 방(D11 9-2 · D11-W5-1 6장 2번 · 3번) — DB의 읽기 규칙(app.w_seen_rooms)에 넘겨요.
 * 셈할 방 = 장소가 있고 그 장소가 "늘 보이고 처음부터 열린" 곳이 아닌 방(그런 곳 · 장소 없는 방은 DB가 바로 봐요). GM 쪽 · 내 캐릭터가 든 방도 DB가 바로 봐요.
 * 보임 = 내 캐릭터 가운데 하나라도 그 방의 장소를 볼 수 있음(해금 플래그의 범위가 방이면 그 방의 값). 구경꾼 · 캐릭터 없는 사람 = 늘 보이고 처음부터 열렸거나 세계 플래그로 해금된 곳만.
 */
export async function seenRooms(tx: Tx, world: string, viewer: string | null, now: Date): Promise<string[]> {
  const [rows, mineRows] = (await Promise.all([
    tx`
      select r.id, r.place_id, (select count(*)::int from app.w_room_chars rc where rc.room_id = r.id) as n
        from app.w_rooms r join app.w_places p on p.id = r.place_id left join app.w_places a on a.id = p.area_id
       where r.world_id = ${world} and r.deleted_at is null and not app.w_place_open2(p.data, p.area_id, a.data, a.is_area)
       order by r.last_at desc nulls last, r.id
       limit ${PLACE.seenMax}`,
    viewer ? tx`select id from app.w_characters where world_id = ${world} and owner_id = ${viewer} and state = 'ok' and body <> 'dead' order by id` : Promise.resolve([]),
  ])) as unknown as [Raw[], Raw[]];
  if (!rows.length) return [];
  const mine = mineRows.map((r) => r.id as string);
  const [places, s] = await Promise.all([placesById(tx, world, rows.map((r) => r.place_id as string)), seerFor(tx, world, mine, rows.map((r) => r.id as string), now)]);
  return rows.flatMap((r) => {
    const p = places.get(r.place_id as string);
    return p && lookFrom(s, p, mine, r.id as string, Number(r.n), p.id, mine.length === 0, places) === "yes" ? [r.id as string] : [];
  });
}
/** 문의 내려가기 전 걸음(prep)이 넘기는 설정 — 볼 수 있는 장소의 방 */
export async function seenSetting(tx: Tx, world: string | null, viewer: string | null, now: Date): Promise<Record<string, string>> {
  if (!world) return {};
  const ids = await seenRooms(tx, world, viewer, now);
  return ids.length ? { "app.w_seen": ids.join(",") } : {};
}

/** 방 하나가 이 사람에게 보이나(문이 방을 읽을 때 — peekRoom · DB 규칙의 "문이 셈해 넘긴 목록"과 같은 셈) */
export async function roomSeen(tx: Tx, world: string, viewer: string | null, room: string, place: string, roomN: number, now: Date): Promise<boolean> {
  const by = await placesById(tx, world, [place]);
  const p = by.get(place);
  if (!p) return false;
  const mine = viewer
    ? ((await tx`select id from app.w_characters where world_id = ${world} and owner_id = ${viewer} and state = 'ok' and body <> 'dead' order by id`) as unknown as Raw[]).map((r) => r.id as string)
    : [];
  const s = await seerFor(tx, world, mine, [room], now);
  return lookFrom(s, p, mine, room, roomN, place, mine.length === 0, by) === "yes";
}

/** 방의 위치 줄에 쓰는 것 — 장소의 이름 · 그 방에 깔 배경의 칸(시간대마다 — W9-③) */
export type PlaceName = { name: string; back: ReturnType<typeof readBack> };
/**
 * 읽기 문(w_play · w_msgs · w_rt_token)이 내려가기 전에 — 볼 수 있는 장소의 방(DB 규칙에 넘김) + 이 사람에게 이름을 보여도 되는 장소(방의 위치 줄)
 * 이름을 보여도 되는 장소 = GM 쪽은 전부 · 그 밖은 늘 보이고 처음부터 열린 곳 + 볼 수 있는 장소의 방의 장소 + 내 캐릭터가 든 방의 장소
 */
export async function prepPlaces(tx: Tx, world: string, viewer: string | null, gm: boolean, now: Date): Promise<{ set: Record<string, string>; names: Record<string, PlaceName> }> {
  const [any] = (await tx`select 1 from app.w_places where world_id = ${world} limit 1`) as unknown as Raw[];
  if (!any) return { set: {}, names: {} };
  const seen = gm ? [] : await seenRooms(tx, world, viewer, now);
  const rows = (await tx`
    select distinct p.id, p.name, jsonb_build_object('bg', p.data -> 'bg', 'bg_at', p.data -> 'bg_at', 'bg_tz', p.data -> 'bg_tz', 'bg_tz_at', p.data -> 'bg_tz_at') as back from app.w_places p left join app.w_places a on a.id = p.area_id
     where p.world_id = ${world} and coalesce(p.data ->> 'draft', '') <> 'true' and (
       ${gm} or app.w_place_open2(p.data, p.area_id, a.data, a.is_area)
       or p.id in (select r.place_id from app.w_rooms r where r.id = any(${seen}))
       or p.id in (select r.place_id from app.w_rooms r join app.w_room_chars rc on rc.room_id = r.id join app.w_characters c on c.id = rc.character_id
                    where r.world_id = ${world} and c.owner_id = ${viewer ?? ""}))`) as unknown as Raw[];
  return { set: seen.length ? { "app.w_seen": seen.join(",") } : {}, names: Object.fromEntries(rows.map((r) => [r.id as string, { name: r.name as string, back: readBack(r.back) }])) };
}

/** 갇힘 검사의 재료 — 이 세계의 진입마다 [이동] 블록(D11-W5-1 11장). 갈래 안에 있거나 진입에 조건 · 횟수가 있으면 cond */
export async function entryMoves(tx: Tx, world: string): Promise<ExitWay[]> {
  const rows = (await tx`select id, place_id, name, kind, ord, rev, data from app.w_entries where world_id = ${world} and data ->> 'draft' is distinct from 'true'`) as unknown as Raw[];
  const out: ExitWay[] = [];
  for (const r of rows) {
    const e = readEntry({ id: r.id as string, place_id: (r.place_id as string | null) ?? null, name: r.name as string, kind: r.kind as string, ord: Number(r.ord), rev: Number(r.rev), data: r.data });
    const gated = e.conds.length > 0 || e.cnt !== "none";
    const go = (list: readonly Block[], deep: boolean): void => {
      for (const b of list) {
        if (b.t === "move" && b.v.place) out.push({ from: e.place, to: b.v.place, cond: gated || deep });
        for (const br of b.br) go(br.ch, true);
      }
    };
    go(e.blocks, false);
  }
  return out;
}
/** 갇힘 검사(GM 지도 탭에 띄움) */
export function stuckOf(set: PlaceSet, ways: readonly ExitWay[]) {
  return stuckPlaces(set.list, set.links, !set.sys.map || set.map.linkOnly, ways);
}

/**
 * 연결된 곳만 지도에(W5-② · D11 9-5 · Y7) — 그 사람에게 그 장소가 지도에 떠도 되나. 그 겹(바깥 = 세계 설정 · 지역 안 = 그 지역의 칸)이 켜져 있을 때만 걸러요.
 * 보임 = 그 겹의 지금 장소(지역 안의 방이 바깥을 보면 그 지역) + 거기서 갈 수 있게 이어진 곳 + 내 방이 있는 곳. 지도 탭 · 지도 이동이 같은 셈을 써요(GM 쪽은 부르지 않아요)
 */
export async function nearCheck(tx: Tx, world: string, set: PlaceSet, viewer: string | null, here: PlaceDef | undefined): Promise<(p: PlaceDef) => boolean> {
  if (!set.map.nearOnly && !set.list.some((p) => p.isArea && p.nearOnly)) return () => true;
  const mine = ((await tx`
    select distinct r.place_id from app.w_rooms r join app.w_room_chars rc on rc.room_id = r.id join app.w_characters c on c.id = rc.character_id
     where r.world_id = ${world} and r.done_at is null and r.deleted_at is null and r.place_id is not null and c.owner_id = ${viewer ?? ""}`) as unknown as Raw[]).map((r) => set.by.get(r.place_id as string));
  const cache = new Map<string | null, Set<string>>();
  return (p) => {
    const layer = layerOf(p);
    if (!(layer === null ? set.map.nearOnly : set.by.get(layer)?.nearOnly === true)) return true;
    let s = cache.get(layer);
    if (!s) {
      s = nearIds(inLayer(here, layer), set.links, mine.flatMap((m) => {
        const id = inLayer(m, layer);
        return id ? [id] : [];
      }));
      cache.set(layer, s);
    }
    return s.has(p.id);
  };
}
