import "server-only";
import type { DoorCtx } from "@/lib/server/door";
import type { Tx } from "@/lib/server/db";
import { newId } from "@/lib/server/ids";
import { readFacility } from "../bases";
import type { FarmKind } from "../crafts";
import { lvKey } from "../engine/facLv";
import type { StoreRow } from "../engine/store";
import type { BaseKit } from "../engine/types";
import { STORE } from "../limits";
import type { StoreLog } from "../types";
import { iso, type Raw } from "./common";
import { sendRoomNews } from "./live";

/**
 * 거점 · 공동 창고를 DB에서 싣고 · 바뀐 것만 적는 곳(W7-② · D11-W7-2 9장). 규칙은 engine/base.ts · store.ts가 알고, 여기는 표만 알아요.
 *
 * 잠금: 짓기 · 넣기 · 꺼내기는 방 → 캐릭터를 잠근 **뒤에** 그 세계의 상태 줄(w_world_state — "그 밖"의 표) 하나를 잠가요(lockBase).
 * 세계에 하나인 창고의 칸 수 · 마지막 하나 · 시설의 레벨이 어느 방에서 눌러도 하나씩 셈해지게(R13 · R33 · R34). 잠근 뒤에 레벨 · 창고를 **다시** 읽어요.
 */

/** 그 세계의 거점 한 벌(판마다 실어요 — 조건 "시설 레벨" · 시설 효과가 봐요). 한 물음으로 */
/** box = 공동 창고를 켠 세계(거점을 껐어도 "베이스캠프에서만"을 보려면 어디가 베이스캠프인지 알아야 해요) */
export async function baseKit(tx: Tx, world: string, on: boolean, box = false): Promise<BaseKit> {
  if (!on && !box) return { on, facs: [], lv: new Map(), camps: new Set(), farmFacs: new Map(), craftFacs: new Set() };
  const [r] = (await tx`
    select coalesce((select jsonb_agg(jsonb_build_array(id, name, data, hidden) order by ord, name, id) from app.w_list_items where world_id = ${world} and kind = 'facility'), '[]') as facs,
           coalesce((select jsonb_agg(jsonb_build_array(facility_id, place_id, lv)) from app.w_facility_levels where world_id = ${world}), '[]') as lvs,
           coalesce((select jsonb_agg(id) from app.w_places where world_id = ${world} and kind = 'camp' and not is_area), '[]') as camps,
           coalesce((select jsonb_agg(distinct jsonb_build_array(kind, data ->> 'fac', data ->> 'fk')) from app.w_list_items
                      where world_id = ${world} and kind in ('farm', 'recipe') and not hidden and data ->> 'where' = 'fac' and data ->> 'fac' is not null), '[]') as uses`) as unknown as Raw[];
  const farmFacs = new Map<string, Set<FarmKind>>();
  const craftFacs = new Set<string>();
  for (const [kind, fac, fk] of r!.uses as [string, string, string | null][]) {
    if (kind === "recipe") craftFacs.add(fac);
    else farmFacs.set(fac, (farmFacs.get(fac) ?? new Set<FarmKind>()).add(fk === "ani" ? "ani" : "crop"));
  }
  return {
    on, facs: (r!.facs as [string, string, unknown, boolean][]).map(([id, name, data, hidden]) => readFacility(id, name, data, hidden)),
    lv: new Map((r!.lvs as [string, string, number][]).map(([f, p, lv]) => [lvKey(f, p), Number(lv)])), camps: new Set(r!.camps as string[]), farmFacs, craftFacs,
  };
}

/** 그 세계의 거점 · 창고를 잠가요(방 · 캐릭터를 잠근 뒤에만) */
export async function lockBase(tx: Tx, world: string, now: Date): Promise<void> {
  await tx`insert into app.w_world_state (world_id, updated_at) values (${world}, ${now}::timestamptz) on conflict (world_id) do nothing`;
  await tx`select 1 from app.w_world_state where world_id = ${world} for update`;
}
/** 잠근 뒤의 레벨 — 기다리는 동안 다른 방에서 올렸을 수 있어서 다시 읽어요 */
export async function levelsNow(tx: Tx, world: string): Promise<Map<string, number>> {
  return new Map(((await tx`select facility_id, place_id, lv from app.w_facility_levels where world_id = ${world}`) as unknown as Raw[]).map((r) => [lvKey(r.facility_id as string, r.place_id as string), Number(r.lv)]));
}
export async function saveLevel(tx: Tx, world: string, fac: string, place: string, lv: number, now: Date): Promise<void> {
  await tx`
    insert into app.w_facility_levels (world_id, facility_id, place_id, lv, updated_at) values (${world}, ${fac}, ${place}, ${lv}, ${now}::timestamptz)
    on conflict (facility_id, place_id) do update set lv = excluded.lv, updated_at = excluded.updated_at`;
}
/** 그 베이스캠프에 있는 열린 방들의 화면이 새로 받게(다른 방의 진입 · 시설 효과가 바뀌었어요) */
export async function campNews(tx: Tx, world: string, place: string): Promise<void> {
  for (const r of (await tx`select id from app.w_rooms where world_id = ${world} and place_id = ${place} and done_at is null and deleted_at is null order by id`) as unknown as Raw[]) await sendRoomNews(tx, { room: r.id as string });
}

/* ── 창고 ── */

export async function storeRows(tx: Tx, world: string): Promise<StoreRow[]> {
  return ((await tx`select id, item_id, grade, n, left_n, ord from app.w_storage where world_id = ${world} order by ord, id`) as unknown as Raw[]).map((r) => ({
    id: r.id as string, item: r.item_id as string, grade: r.grade === null ? null : Number(r.grade), n: Number(r.n), left: r.left_n === null ? null : Number(r.left_n), ord: Number(r.ord),
  }));
}
/** 그 세계의 창고에 든 물건 번호(판에 그 물건의 정의를 같이 실으려고) */
export const storeItems = async (tx: Tx, world: string): Promise<string[]> => ((await tx`select distinct item_id from app.w_storage where world_id = ${world}`) as unknown as Raw[]).map((r) => r.item_id as string);
/** 바뀐 줄만 적어요 */
export async function saveStore(tx: Tx, world: string, before: readonly StoreRow[], after: readonly StoreRow[]): Promise<void> {
  const was = new Map(before.map((r) => [r.id, r]));
  const keep = new Set(after.map((r) => r.id));
  const gone = before.filter((r) => !keep.has(r.id)).map((r) => r.id);
  if (gone.length) await tx`delete from app.w_storage where id = any(${gone})`;
  for (const r of after) {
    const o = was.get(r.id);
    if (!o) await tx`insert into app.w_storage (id, world_id, item_id, grade, n, left_n, ord) values (${r.id}, ${world}, ${r.item}, ${r.grade}, ${r.n}, ${r.left}, ${r.ord})`;
    else if (o.n !== r.n) await tx`update app.w_storage set n = ${r.n} where id = ${r.id}`;
  }
}
/** 기록 한 줄(늘) — 최근 것만 남겨요 */
export async function storeLog(ctx: DoorCtx, world: string, l: { day: number; char: string; kind: StoreLog["k"]; items: { n: string; c: number }[]; fac?: string }): Promise<void> {
  const { tx, now } = ctx;
  await tx`
    insert into app.w_storage_log (id, world_id, at, day, char_name, kind, items, fac_name)
    values (${newId()}, ${world}, ${now}::timestamptz, ${l.day}, ${l.char}, ${l.kind}, ${tx.json(l.items as never)}, ${l.fac ?? ""})`;
  await tx`delete from app.w_storage_log where world_id = ${world} and id in (select id from app.w_storage_log where world_id = ${world} order by at desc, id desc offset ${STORE.log})`;
}
export async function storeLogs(tx: Tx, world: string): Promise<StoreLog[]> {
  return ((await tx`select at, day, char_name, kind, items, fac_name from app.w_storage_log where world_id = ${world} order by at desc, id desc limit ${STORE.log}`) as unknown as Raw[]).map((r) => ({
    at: iso(r.at), day: Number(r.day), who: r.char_name as string, k: r.kind as StoreLog["k"], items: (Array.isArray(r.items) ? r.items : []).slice(0, STORE.logItems).map((x: Raw) => ({ n: String(x.n ?? ""), c: Number(x.c ?? 0) })), fac: r.fac_name as string,
  }));
}
