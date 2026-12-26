import "server-only";
import type { Tx } from "@/lib/server/db";
import { newId } from "@/lib/server/ids";
import { worldNameKey } from "../input";
import { readLists } from "../items";
import type { LabEntry } from "../labBlocks";
import { LAB_DROP_FOE, LAB_HUNT_AT, LAB_HUNT_FLAG, labDropFoe, labHuntEntries, labTrackers, type LabHuntKey } from "../labHunt";
import type { Raw } from "./common";

/** 추적자 · 드롭 연습실(W8-②-가) — 플래그 하나 · 떨어뜨리는 적 하나 · 추적자 셋 · 연습 진입 다섯을 놓아요(시험용 홈만 — 부르는 w_lab이 막아요). 상태이상 연습실 뒤에(출혈을 가리켜요) */
export async function labHunt(tx: Tx, now: Date, world: string, x: { stat: string; gauze: string }): Promise<LabEntry[]> {
  await tx`
    insert into app.w_flag_defs (id, world_id, name, scope, ord, created_at) values (${newId()}, ${world}, ${LAB_HUNT_FLAG.name}, ${LAB_HUNT_FLAG.scope}, 90, ${now}::timestamptz)
    on conflict (world_id, name) do nothing`;
  const flag = ((await tx`select id from app.w_flag_defs where world_id = ${world} and name = ${LAB_HUNT_FLAG.name}`) as unknown as Raw[])[0]!.id as string;
  const put = async (kind: "enemy" | "tracker", key: string, name: string, data: Raw, ord: number): Promise<string> => {
    await tx`
      insert into app.w_list_items (id, world_id, kind, name, name_key, data, ord, created_at, updated_at)
      values (${newId()}, ${world}, ${kind}, ${name}, ${worldNameKey(name)}, ${tx.json({ ...data, lab_key: key } as never)}, ${ord}, ${now}::timestamptz, ${now}::timestamptz)
      on conflict (world_id, kind, name_key) where owner_char is null do update set data = excluded.data, hidden = false, updated_at = excluded.updated_at`;
    return ((await tx`select id from app.w_list_items where world_id = ${world} and kind = ${kind} and name_key = ${worldNameKey(name)} and owner_char is null`) as unknown as Raw[])[0]!.id as string;
  };
  const [p] = (await tx`select rules -> 'lists' as lists from app.w_world_private where world_id = ${world}`) as unknown as Raw[];
  const ammo = readLists(p?.lists).cats.find((c) => c.m === "ammo")?.id ?? "";
  const [ail] = (await tx`select id from app.w_list_items where world_id = ${world} and kind = 'ailment' and data ->> 'lab_key' = 'bleed' and owner_char is null`) as unknown as Raw[];
  const foe = await put("enemy", "drop", LAB_DROP_FOE, labDropFoe({ gauze: x.gauze, ammo }), 203);
  const ids = new Map<LabHuntKey, string>();
  for (const [i, t] of labTrackers({ flag, stat: x.stat, foe, bleed: (ail?.id as string | undefined) ?? "" }).entries()) ids.set(t.key, await put("tracker", t.key, t.name, t.data, 200 + i));
  await tieHunt(tx, world);
  return labHuntEntries({ tk: (k) => ids.get(k) ?? "", foe, flag }, `${newId().slice(0, 8)}-`);
}
/** 고른 장소 · 끌려갈 곳을 장소 연습실의 곳으로 — 두 연습실 가운데 뒤에 여는 쪽이 이어요 */
export async function tieHunt(tx: Tx, world: string): Promise<void> {
  const at = new Map(((await tx`select id, data ->> 'lab_key' as k from app.w_places where world_id = ${world} and data ? 'lab_key'`) as unknown as Raw[]).map((r) => [r.k as string, r.id as string]));
  if (!at.size) return;
  for (const [k, v] of Object.entries(LAB_HUNT_AT)) {
    const set = { places: v.places.map((x) => at.get(x)).filter((x) => x), ...(v.to ? { fPl: at.get(v.to) ?? "" } : {}) };
    await tx`update app.w_list_items set data = data || ${tx.json(set as never)} where world_id = ${world} and kind = 'tracker' and data ->> 'lab_key' = ${k} and owner_char is null`;
  }
}
