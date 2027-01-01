import "server-only";
import type { Tx } from "@/lib/server/db";
import { entryOpenOf, type BlockBase, type EntryOpen, type FlagRow, type FlagUse, type FlagUses, type MpcInfo } from "../blockEdit/form";
import { flagSpots } from "../blockEdit/flags";
import { readEntry, type Entry } from "../engine/blocks";
import type { FlagScope, ListKind } from "../keys";
import { BLOCK_EDIT, LIST_VIEW } from "../limits";
import { readMpc } from "../mpcs";
import { readRoll } from "../rollRules";
import type { Raw } from "./common";
import { loadListBase } from "./lists";

/** 블록 편집기의 DB 쪽(W9-④) — 화면의 바탕 · 진입 하나 · 플래그를 쓰는 곳. 읽을 수 있는 사람은 문이 봐요(GM · 공동 GM만) */

const rowEntry = (r: Raw): Entry => readEntry({ id: r.id as string, place_id: (r.place_id as string | null) ?? null, name: r.name as string, kind: r.kind as string, ord: Number(r.ord), rev: Number(r.rev), data: r.data });
export const openRow = (r: Raw): EntryOpen => entryOpenOf(rowEntry(r));

/** 효과가 켜는 플래그 · 여는 장소(목록 · 장소 · 진입의 내용 어디에 있든) — not = 화면이 이미 다 받은 진입(화면이 직접 세요) */
async function onOut(tx: Tx, world: string, lazy: readonly string[], placeFlag: Record<string, string>): Promise<string[]> {
  const rows = (await tx`
    with d as (select data from app.w_list_items where world_id = ${world} union all select data from app.w_places where world_id = ${world} union all select data from app.w_entries where world_id = ${world} and id = any(${[...lazy]}))
    select distinct x.v ->> 'k' as k, x.v ->> 'pick' as id from d, jsonb_path_query(d.data, '$.** ? (@.k == "flag_on" || @.k == "place_open")') x (v)
    union
    select 'flag_on', x.v -> 'v' ->> 'name' from d, jsonb_path_query(d.data, '$.** ? (@.t == "flag")') x (v) where x.v -> 'v' ->> 'on' is distinct from 'false'`) as unknown as Raw[];
  return [...new Set(rows.map((r) => (r.k === "place_open" ? placeFlag[r.id as string] : (r.id as string | null))).filter((x): x is string => !!x))];
}
export async function loadFlags(tx: Tx, world: string): Promise<FlagRow[]> {
  return ((await tx`select id, name, scope from app.w_flag_defs where world_id = ${world} order by name, id`) as unknown as Raw[]).map((r) => ({ id: r.id as string, n: r.name as string, scope: r.scope as FlagScope }));
}
/** 진입 전부 — 글자 수가 BLOCK_EDIT.load를 넘으면 나머지는 블록 없이(lazy — 열 때 w_block_open으로). all = 크기와 상관없이 다 */
export async function loadEntries(tx: Tx, world: string, all = false): Promise<EntryOpen[]> {
  const rows = (await tx`
    select id, place_id, name, kind, ord, rev, case when ${all} or s <= ${BLOCK_EDIT.load} then data else data - 'blocks' end as data, not (${all} or s <= ${BLOCK_EDIT.load}) as lazy
      from (select e.*, sum(length(e.data::text)) over (order by e.place_id nulls first, e.ord, e.id) as s from app.w_entries e where e.world_id = ${world}) x
     order by place_id nulls first, ord, id`) as unknown as Raw[];
  return rows.map((r): EntryOpen => ({ ...openRow(r), ...(r.lazy ? { lazy: true as const } : {}) }));
}
/** all = 크기와 상관없이 다(저장 문 — 켜는 플래그를 셀 때) */
export async function loadBlockBase(tx: Tx, world: string, rules: unknown, all = false): Promise<BlockBase> {
  const [base, entries, flags, extra, places] = await Promise.all([
    loadListBase(tx, world, rules),
    loadEntries(tx, world, all),
    loadFlags(tx, world),
    tx`select id, kind, name, data from app.w_list_items where world_id = ${world} and (kind = 'mpc' or (kind = 'quest' and data ->> 'from' = 'board')) order by ord, name, id` as unknown as Promise<Raw[]>,
    tx`select id, name, case when data ->> 'unlock' = 'flag' then data ->> 'unlock_flag' end as f, data ->> 'draft' = 'true' as draft from app.w_places where world_id = ${world} order by name, id` as unknown as Promise<Raw[]>,
  ]);
  const mpcs: Record<string, MpcInfo> = {};
  const boards: Record<string, string[]> = {};
  for (const r of extra) {
    if (r.kind === "mpc") {
      const m = readMpc(r.id as string, r.name as string, r.data);
      mpcs[m.id] = { love: m.loveOn, shop: m.cShop, edu: m.cEdu, gift: m.cGift, faces: m.faces.map((f) => f.n) };
    } else (boards[String((r.data as Raw).board ?? "")] ??= []).push(r.name as string);
  }
  const placeFlag = Object.fromEntries(places.filter((p) => p.f).map((p) => [p.id as string, p.f as string]));
  return { base, entries, flags, mpcs, boards, crit: readRoll(rules).critOn, placeFlag, drafts: places.filter((p) => p.draft).map((p) => [p.id as string, p.name as string]), onOut: await onOut(tx, world, entries.filter((e) => e.lazy).map((e) => e.id), placeFlag) };
}

export async function flagUsesOf(tx: Tx, world: string, id: string): Promise<FlagUses> {
  const q = `"${id}"`;
  const [rows, set, [n]] = (await Promise.all([
    tx`
      select 'list' as at, kind, id, name, data from app.w_list_items where world_id = ${world} and position(${q} in data::text) > 0
      union all select 'entry', null, id, name, data from app.w_entries where world_id = ${world} and position(${q} in data::text) > 0
      union all select 'place', null, id, name, data from app.w_places where world_id = ${world} and position(${q} in data::text) > 0
      order by 1, 4, 3`,
    tx`select 1 from app.w_world_private where world_id = ${world} and position(${q} in rules::text) > 0`,
    tx`
      select (select count(*)::int from app.w_runs where world_id = ${world} and position(${q} in data::text) > 0) + (select count(*)::int from app.w_timers where world_id = ${world} and position(${q} in data::text) > 0) as run,
             (select count(*)::int from app.w_flag_values where world_id = ${world} and flag_id = ${id}) as now`,
  ])) as unknown as [Raw[], Raw[], Raw[]];
  const refs = rows.flatMap((r): FlagUse[] => {
    const s = flagSpots(r.data, id);
    const one = { at: r.at as FlagUse["at"], ...(r.kind ? { kind: r.kind as ListKind } : {}), id: r.id as string, n: r.name as string };
    return [...(s.on ? [{ ...one, on: true }] : []), ...(s.see ? [{ ...one, on: false }] : [])];
  });
  if (set.length) refs.push({ at: "set", id: "", n: "", on: false });
  return { refs: refs.slice(0, LIST_VIEW.uses), run: Number(n!.run), now: Number(n!.now) };
}
