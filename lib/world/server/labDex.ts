import "server-only";
import type { Tx } from "@/lib/server/db";
import { newId } from "@/lib/server/ids";
import { worldNameKey } from "../input";
import type { LabEntry } from "../labBlocks";
import { LAB_HAND_FLAG, labDexEntries, labHands, type LabHandKey } from "../labDex";
import type { Raw } from "./common";

/** 정보 · 핸드아웃 연습실(W10-①-가) — 플래그 하나 · 핸드아웃 셋 · 연습 진입 다섯을 놓아요(시험용 홈만 — 부르는 w_lab이 막아요) */
export async function labDex(tx: Tx, now: Date, world: string): Promise<LabEntry[]> {
  await tx`
    insert into app.w_flag_defs (id, world_id, name, scope, ord, created_at) values (${newId()}, ${world}, ${LAB_HAND_FLAG.name}, ${LAB_HAND_FLAG.scope}, 91, ${now}::timestamptz)
    on conflict (world_id, name) do nothing`;
  const flag = ((await tx`select id from app.w_flag_defs where world_id = ${world} and name = ${LAB_HAND_FLAG.name}`) as unknown as Raw[])[0]!.id as string;
  const ids = new Map<LabHandKey, string>();
  for (const [i, h] of labHands(flag).entries()) {
    const [r] = (await tx`
      insert into app.w_list_items (id, world_id, kind, name, name_key, data, ord, created_at, updated_at)
      values (${newId()}, ${world}, 'handout', ${h.name}, ${worldNameKey(h.name)}, ${tx.json({ ...h.data, lab_key: h.key } as never)}, ${200 + i}, ${now}::timestamptz, ${now}::timestamptz)
      on conflict (world_id, kind, name_key) where owner_char is null do update set data = excluded.data, hidden = false, updated_at = excluded.updated_at returning id`) as unknown as Raw[];
    ids.set(h.key, r!.id as string);
  }
  return labDexEntries({ hand: (k) => ids.get(k) ?? "", flag }, `${newId().slice(0, 8)}-`);
}
