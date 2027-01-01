import "server-only";
import type { Tx } from "@/lib/server/db";
import type { WorldStatus } from "../keys";
import { TRY } from "../limits";
import type { TryBase, TryChar, TryRow } from "../try/form";
import { loadEntries, loadFlags } from "./blockEdit";
import type { Raw } from "./common";
import { loadSheets } from "./sheet";
import { charRows } from "./tool";

/**
 * 시험 플레이의 자료(W9-⑤-나 · D11-W9-5 5장) — GM의 브라우저가 엔진을 돌릴 수 있게 그 세계의 줄을 **읽기만** 해서 한 벌로 줘요. GM 쪽에게만(문이 먼저 봐요 · Y212).
 * 시험에서 일어난 일은 서버로 안 와요 — 받는 문이 아예 없어요(P17).
 */

/** 목록의 줄 — 크기가 TRY.load를 넘으면 거기서 끊고 이어 받을 자리를 줘요 */
async function listRows(tx: Tx, world: string, from: number): Promise<Pick<TryBase, "list" | "next">> {
  const rows = (await tx`
    select id, kind, name, data, hidden, draft, n from (
      select l.*, row_number() over (order by kind, ord, name, id) as n, sum(octet_length(data::text)) over (order by kind, ord, name, id rows unbounded preceding) as s from app.w_list_items l where world_id = ${world} and kind <> 'skill') x
     where n > ${from} and (n = ${from + 1} or s - coalesce((select sum(octet_length(data::text)) from (select data from app.w_list_items where world_id = ${world} and kind <> 'skill' order by kind, ord, name, id limit ${from}) y), 0) <= ${TRY.load})
     order by n`) as unknown as Raw[];
  const [all] = (await tx`select count(*)::int as n from app.w_list_items where world_id = ${world} and kind <> 'skill'`) as unknown as Raw[];
  const last = rows.length ? Number(rows[rows.length - 1]!.n) : from;
  return { list: rows.map((r): TryRow => ({ id: r.id as string, kind: r.kind as TryRow["kind"], name: r.name as string, data: r.data, hidden: r.hidden === true, draft: r.draft === true })), next: last < Number(all!.n) ? last : null };
}
export const tryMore = listRows;

/** entries = 진입 · 플래그까지(블록 편집기는 고치는 중인 것을 이미 가지고 있어서 안 받아요) */
export async function tryBase(tx: Tx, w: { id: string; status: WorldStatus; sysName: string }, entries: boolean): Promise<TryBase> {
  const play = w.status === "live" || w.status === "rest";
  const [list, [p], places, links, ents, flags, on, lvs, [ws], chars] = await Promise.all([
    listRows(tx, w.id, 0),
    tx`select rules from app.w_world_private where world_id = ${w.id}` as unknown as Promise<Raw[]>,
    tx`select id, name, kind, ord, rev, data, is_area, area_id from app.w_places where world_id = ${w.id} order by ord, id` as unknown as Promise<Raw[]>,
    tx`select a, b, dir from app.w_place_links where world_id = ${w.id} order by a, b` as unknown as Promise<Raw[]>,
    entries ? loadEntries(tx, w.id) : Promise.resolve([]),
    entries ? loadFlags(tx, w.id) : Promise.resolve([]),
    tx`select flag_id from app.w_flag_values where world_id = ${w.id} and room_id is null and character_id is null order by flag_id` as unknown as Promise<Raw[]>,
    tx`select facility_id, place_id, lv from app.w_facility_levels where world_id = ${w.id}` as unknown as Promise<Raw[]>,
    tx`select day from app.w_world_state where world_id = ${w.id}` as unknown as Promise<Raw[]>,
    play ? charRows(tx, w.id) : Promise.resolve([]),
  ]);
  return {
    id: w.id, status: w.status, sysName: w.sysName, day: Number(ws?.day ?? 1), rules: p?.rules ?? {}, ...list, places, links, entries: ents, flags,
    on: on.map((r) => r.flag_id as string), lvs: lvs.map((r) => [r.facility_id as string, r.place_id as string, Number(r.lv)]), chars: chars.map((c) => ({ id: c.id, n: c.n, by: c.by, dead: c.dead })),
  };
}
/** 복사할 캐릭터 한 명의 지금 값 — 이 세계의 승인된 캐릭터만(아니면 null) */
export async function tryChar(tx: Tx, world: string, id: string, now: Date): Promise<TryChar | null> {
  if (!(await charRows(tx, world)).some((c) => c.id === id)) return null;
  const [l, skills, flags] = await Promise.all([
    loadSheets(tx, world, [id], now),
    tx`select id, kind, name, data, hidden, owner_char from app.w_list_items where kind = 'skill' and owner_char = ${id} and world_id = ${world} order by ord, name, id` as unknown as Promise<Raw[]>,
    tx`select flag_id from app.w_flag_values where world_id = ${world} and character_id = ${id} order by flag_id` as unknown as Promise<Raw[]>,
  ]);
  const sheet = l.now.get(id);
  return sheet ? { sheet, skills, flow: l.w.kit.live!.flow, dayN: l.w.kit.live!.dayN, flags: flags.map((f) => f.flag_id as string) } : null;
}
