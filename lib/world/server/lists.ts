import "server-only";
import type { Tx } from "@/lib/server/db";
import { combatSetOf } from "../battleSet";
import { craftSetOf } from "../crafts";
import { readDayRules } from "../day";
import { readLists } from "../items";
import type { ListKind } from "../keys";
import { LIST_VIEW } from "../limits";
import type { ListBase, NameRow } from "../lists/spec";
import type { ListOpen, ListUse, ListUses } from "../lists/types";
import type { RowRef } from "../lists/uses";
import { readSys } from "../rollRules";
import { readRules } from "../rules";
import type { Raw } from "./common";

/** 목록 관리의 DB 쪽(W9-② · D6b 5-5 · 13장) — 화면의 바탕 · 항목 열기 · 쓰는 곳. 읽을 수 있는 사람은 문이 봐요(GM · 공동 GM만) */

export function listBaseOf(rules0: unknown, o: { skills: number; names: readonly Raw[]; flags: readonly Raw[]; places: readonly Raw[]; chars: readonly Raw[] }): ListBase {
  const raw = (rules0 && typeof rules0 === "object" ? rules0 : {}) as Raw;
  const names: ListBase["names"] = {};
  for (const r of o.names) {
    const row: NameRow = [r.id as string, r.name as string, (r.draft === true ? 1 : 0) + (r.hidden === true ? 2 : 0) + (r.by_g === true ? 4 : 0), ...(typeof r.cat === "string" ? ([r.cat] as const) : [])] as unknown as NameRow;
    (names[r.kind as ListKind] ??= []).push(row);
  }
  const craft = craftSetOf(raw);
  const day = readDayRules(raw);
  const two = (l: readonly Raw[]) => l.map((r) => ({ id: r.id as string, n: r.name as string }));
  return {
    rules: readRules(raw), lists: readLists(raw.lists), sys: readSys(raw.sys), crit: combatSetOf(raw).crEff, craft: craft.craftHow, grades: craft.craftOn ? [...craft.craftN] : [],
    names, skills: o.skills, flags: two(o.flags), places: o.places.map((r) => ({ id: r.id as string, n: r.name as string, ...(r.is_area === true ? { k: "a" as const } : r.kind === "camp" ? { k: "c" as const } : r.kind === "danger" ? { k: "d" as const } : {}) })), tz: day.tzOn ? [...day.tzN] : [], chars: two(o.chars),
  };
}
export async function loadListBase(tx: Tx, world: string, rules?: unknown): Promise<ListBase> {
  const [p, names, flags, places, chars, sk] = await Promise.all([
    rules === undefined ? (tx`select rules from app.w_world_private where world_id = ${world}` as unknown as Promise<Raw[]>) : Promise.resolve([{ rules }] as Raw[]),
    tx`select id, kind, name, draft, hidden, case when kind = 'item' then data ->> 'cat' end as cat, coalesce(kind = 'item' and jsonb_typeof(data -> 'effG') = 'array', false) as by_g from app.w_list_items where world_id = ${world} and kind <> 'skill' order by kind, ord, name, id` as unknown as Promise<Raw[]>,
    tx`select id, name from app.w_flag_defs where world_id = ${world} order by name, id` as unknown as Promise<Raw[]>,
    tx`select id, name, kind, is_area from app.w_places where world_id = ${world} order by name, id` as unknown as Promise<Raw[]>,
    tx`select id, name from app.w_characters where world_id = ${world} and owner_id is not null and state in ('ok', 'wait') order by name, id` as unknown as Promise<Raw[]>,
    tx`select count(*)::int as n from app.w_list_items where world_id = ${world} and kind = 'skill'` as unknown as Promise<Raw[]>,
  ]);
  return listBaseOf(p[0]?.rules, { skills: Number(sk[0]?.n ?? 0), names, flags, places, chars });
}

/** 저장된 한 줄 → 화면이 고치는 모양(스킬의 주인은 내용 묶음의 owner로 얹어요 · 연습실의 표시는 안 실어요) */
export function openOf(r: Raw): ListOpen {
  const { lab_key: _lab, ...d } = (r.data ?? {}) as Raw;
  void _lab;
  return { id: r.id as string, kind: r.kind as ListKind, n: r.name as string, d: r.kind === "skill" ? { ...d, owner: (r.owner_char as string | null) ?? "" } : d, rev: Number(r.rev), draft: r.draft === true, hidden: r.hidden === true };
}

/* ── 쓰는 곳 ── */

/** 이 번호가 내용 묶음 안 어딘가에 적혀 있나 — 번호는 짐작할 수 없는 무작위 글자라 따옴표째 찾으면 다른 글과 안 겹쳐요 */
export const mentions = (text: string, ids: readonly string[]): string | undefined => ids.find((id) => text.includes(`"${id}"`));

/** 목록 · 진입 · 장소 · 세계 설정에서 이 번호들을 쓰는 곳(자기 자신은 빼고). ids에는 `cat:분류`도 돼요 */
export async function refsOf(tx: Tx, world: string, ids: readonly string[]): Promise<(ListUse & { ref: string })[]> {
  if (!ids.length) return [];
  const want = ids.map((id) => `"${id}"`);
  const rows = (await tx`
    with want as (select unnest(${want}::text[]) as q)
    select 'list' as at, l.kind, l.id, l.name, (select q from want where position(q in l.data::text) > 0 and q <> '"' || l.id || '"' limit 1) as q from app.w_list_items l
     where l.world_id = ${world} and exists (select 1 from want where position(q in l.data::text) > 0 and q <> '"' || l.id || '"')
    union all
    select 'entry', null, e.id, e.name, (select q from want where position(q in e.data::text) > 0 limit 1) from app.w_entries e where e.world_id = ${world} and exists (select 1 from want where position(q in e.data::text) > 0)
    union all
    select 'place', null, p.id, p.name, (select q from want where position(q in p.data::text) > 0 limit 1) from app.w_places p where p.world_id = ${world} and exists (select 1 from want where position(q in p.data::text) > 0)
    union all
    select 'set', null, '', '', q from app.w_world_private w, want where w.world_id = ${world} and position(q in (w.rules - 'lists')::text) > 0
    order by 1, 4, 3`) as unknown as Raw[];
  return rows.map((r) => ({ at: r.at as ListUse["at"], ...(r.kind ? { kind: r.kind as ListKind } : {}), id: r.id as string, n: r.name as string, ref: String(r.q).slice(1, -1) }));
}
/** 목록 설정의 한 줄(분류 · 희귀도 · 게시판)을 쓰는 곳 — 화면의 셈(lists/uses.ts `usesIt`)과 짝 */
export async function cfgRefs(tx: Tx, world: string, { k, id }: RowRef): Promise<ListUse[]> {
  const out = k === "cats" ? (await refsOf(tx, world, [`cat:${id}`])).map(({ ref: _r, ...x }): ListUse => (void _r, x)) : [];
  const own =
    k === "boards"
      ? tx`l.kind = 'quest' and l.data ->> 'from' = 'board' and l.data ->> 'board' = ${id}`
      : k === "rars"
        ? tx`(l.kind = 'item' and l.data ->> 'rar' = ${id}) or (l.kind = 'gacha' and l.data ->> 'ceilR' = ${id})`
        : // 드롭 · 탐색 표의 분류 줄은 { kind: "cat", ref }로 적혀 있어요
          tx`(l.kind = 'item' and l.data ->> 'cat' = ${id}) or (l.kind in ('enemy', 'explore') and jsonb_path_exists(l.data, '$.** ? (@.kind == "cat" && @.ref == $c)', ${tx.json({ c: id } as never)}))`;
  const rows = (await tx`select l.id, l.kind, l.name from app.w_list_items l where l.world_id = ${world} and (${own}) order by l.kind, l.ord, l.name, l.id`) as unknown as Raw[];
  for (const r of rows) if (!out.some((x) => x.at === "list" && x.id === r.id)) out.push({ at: "list", kind: r.kind as ListKind, id: r.id as string, n: r.name as string });
  if (k === "boards") for (const r of (await tx`select id, name from app.w_entries where world_id = ${world} and position(${`"board": "${id}"`}::text in data::text) > 0 order by name, id`) as unknown as Raw[]) out.push({ at: "entry", id: r.id as string, n: r.name as string });
  return out;
}
/** 그것을 가졌거나 진행하는 캐릭터 수(공동 창고에 든 것은 1로) — 지우면 그 진행이 같이 사라져서 막아요 */
export async function heldOf(tx: Tx, world: string, kind: ListKind, id: string): Promise<number> {
  const n = async (q: Promise<unknown>) => Number(((await q) as Raw[])[0]?.n ?? 0);
  switch (kind) {
    case "item":
      return n(tx`
        select (select count(distinct c) from (
                 select character_id as c from app.w_inventory where item_id = ${id} union select character_id from app.w_claims where item_id = ${id}
                 union select character_id from app.w_crafting where item_id = ${id}) x)::int
             + (select count(*) from app.w_storage where world_id = ${world} and item_id = ${id})::int + (select count(*) from app.w_letters where item_id = ${id} and not taken)::int as n` as unknown as Promise<unknown>);
    case "ailment":
      return n(tx`select count(*)::int as n from app.w_char_ails where world_id = ${world} and ail_id = ${id}` as unknown as Promise<unknown>);
    case "madness":
      return n(tx`select count(*)::int as n from app.w_char_state where world_id = ${world} and position(${`"${id}"`} in mads::text) > 0` as unknown as Promise<unknown>);
    case "gauge":
      return n(tx`select count(*)::int as n from app.w_char_state where world_id = ${world} and gauges ? ${id}` as unknown as Promise<unknown>);
    case "recipe":
      return n(tx`select count(*)::int as n from (select character_id from app.w_recipes where recipe_id = ${id} union select character_id from app.w_crafting where recipe_id = ${id}) x` as unknown as Promise<unknown>);
    case "gacha":
      return n(tx`select count(*)::int as n from app.w_gacha_pity where world_id = ${world} and table_id = ${id} and n > 0` as unknown as Promise<unknown>);
    case "pet":
      return n(tx`select count(*)::int as n from (select character_id from app.w_pets where pet_id = ${id} union select character_id from app.w_claims where pet and item_id = ${id}) x` as unknown as Promise<unknown>);
    case "mpc":
      return n(tx`select count(*)::int as n from app.w_favor where mpc_id = ${id} and n > 0` as unknown as Promise<unknown>);
    case "quest":
      return n(tx`select count(*)::int as n from app.w_quests where quest_id = ${id}` as unknown as Promise<unknown>);
    case "farm":
      return n(tx`select count(distinct character_id)::int as n from app.w_farm_slots where farm_id = ${id}` as unknown as Promise<unknown>);
    // 시설은 지어 둔 베이스캠프의 수(승인을 기다리는 부탁도)
    case "facility":
      return n(tx`select count(*)::int as n from (select place_id from app.w_facility_levels where facility_id = ${id} union select place_id from app.w_asks where facility_id = ${id}) x` as unknown as Promise<unknown>);
    case "ending":
      return n(tx`select count(*)::int as n from app.w_endings where ending_id = ${id}` as unknown as Promise<unknown>);
    default:
      return 0;
  }
}
/** 지금 도는 흐름 · 제한시간 · 따라붙은 추적자가 가리키나 — 전투 중인 적이나 열린 뽑기를 지우면 그 흐름이 길을 잃어서(W9-②-나) */
async function runningOf(tx: Tx, world: string, id: string): Promise<number> {
  const q = `"${id}"`;
  const [r] = (await tx`
    select (select count(*) from app.w_runs where world_id = ${world} and position(${q} in data::text) > 0)::int
         + (select count(*) from app.w_timers where world_id = ${world} and position(${q} in data::text) > 0)::int
         + (select count(*) from app.w_room_marks where world_id = ${world} and position(${q} in hunt::text) > 0)::int as n`) as unknown as Raw[];
  return Number(r?.n ?? 0);
}
/** 지우는 것을 막는 진행 — 가진 캐릭터 + 지금 도는 흐름 */
export const busyOf = async (tx: Tx, world: string, kind: ListKind, id: string): Promise<number> => (await heldOf(tx, world, kind, id)) || (await runningOf(tx, world, id));
export async function usesOf(tx: Tx, world: string, kind: ListKind, id: string): Promise<ListUses> {
  const refs = await refsOf(tx, world, [id]);
  return { refs: refs.slice(0, LIST_VIEW.uses).map(({ ref: _r, ...x }) => (void _r, x)), n: refs.length, held: await heldOf(tx, world, kind, id), run: await runningOf(tx, world, id) };
}
