import "server-only";
import type { Tx } from "@/lib/server/db";
import { newId } from "@/lib/server/ids";
import { worldNameKey } from "../input";
import { labAilEntries, labAils, labFightSkills, labMeds, type LabAilKey, type LabMedKey } from "../labAil";
import type { LabEntry } from "../labBlocks";
import { REVIVE } from "../limits";
import { readRules } from "../rules";
import type { Raw } from "./common";

/**
 * 몸 상태 연습실(W8-①-나) — 상태이상 넷 · 약과 폭탄 넷 · 전투 스킬 일곱 · 연습 진입 여섯을 놓아요(시험용 홈만 — 부르는 w_lab이 막아요).
 * 부활을 끈 세계면 "본인도"로, 저절로 회복을 안 정한 세계면 체력 +10으로 켜 둬요(세계 설정에서 바로 바꿀 수 있어요).
 */
export async function labBody(tx: Tx, now: Date, world: string, room: string, x: { stat: string; gauze: string }): Promise<LabEntry[]> {
  const [p] = (await tx`select rules from app.w_world_private where world_id = ${world} for update`) as unknown as Raw[];
  const raw = (p?.rules ?? {}) as Raw;
  const rules = readRules(raw);
  const bars = rules.bars.hp.on && !rules.bars.hp.regen ? { ...rules.bars, hp: { ...rules.bars.hp, regen: REVIVE.regen.min * 2 } } : rules.bars;
  await tx`update app.w_world_private set rules = ${tx.json({ ...raw, bars, ...(rules.revive === "off" ? { revive: "self" } : {}) } as never)} where world_id = ${world}`;
  const put = async (kind: "item" | "ailment", key: string, name: string, data: Raw, ord: number): Promise<string> => {
    await tx`
      insert into app.w_list_items (id, world_id, kind, name, name_key, data, ord, created_at, updated_at)
      values (${newId()}, ${world}, ${kind}, ${name}, ${worldNameKey(name)}, ${tx.json({ ...data, lab_key: key } as never)}, ${ord}, ${now}::timestamptz, ${now}::timestamptz)
      on conflict (world_id, kind, name_key) where owner_char is null do update set data = excluded.data, hidden = false, updated_at = excluded.updated_at`;
    return ((await tx`select id from app.w_list_items where world_id = ${world} and kind = ${kind} and name_key = ${worldNameKey(name)} and owner_char is null`) as unknown as Raw[])[0]!.id as string;
  };
  // 상태이상과 약이 서로를 가리켜서 — 약을 먼저 놓고(효과는 빈 채) → 상태이상 → 약의 효과
  const meds = new Map<LabMedKey, string>();
  const ails = new Map<LabAilKey, string>();
  const ail = (k: LabAilKey) => ails.get(k) ?? "";
  for (const [i, m] of labMeds(ail).entries()) meds.set(m.key, await put("item", m.key, m.name, m.data, 220 + i));
  for (const [i, a] of labAils({ stat: x.stat, gauze: x.gauze, pill: meds.get("pill")! }).entries()) ails.set(a.key, await put("ailment", a.key, a.name, a.data, 200 + i));
  for (const [i, m] of labMeds(ail).entries()) await put("item", m.key, m.name, m.data, 220 + i);
  // 스킬을 쓰는 세계면 이 방의 캐릭터에게 — 스킬 글을 적었는데 아직 하나도 안 붙은 사람은 빼요(GM이 붙이기 전의 모습을 봐야 해서)
  if (rules.skill)
    for (const [i, sk] of labFightSkills({ stat: x.stat, ail }).entries())
      for (const c of (await tx`
        select c.id from app.w_characters c join app.w_room_chars rc on rc.character_id = c.id
         where rc.room_id = ${room} and c.owner_id is not null and (c.skill_req is null or exists (select 1 from app.w_list_items l where l.kind = 'skill' and l.owner_char = c.id))
           and not exists (select 1 from app.w_list_items l where l.kind = 'skill' and l.owner_char = c.id and l.name = ${sk.name}) order by c.id`) as unknown as Raw[])
        await tx`
          insert into app.w_list_items (id, world_id, kind, name, name_key, data, owner_char, ord, created_at, updated_at)
          values (${newId()}, ${world}, 'skill', ${sk.name}, ${worldNameKey(sk.name)}, ${tx.json(sk.data as never)}, ${c.id as string}, ${110 + i}, ${now}::timestamptz, ${now}::timestamptz)`;
  return labAilEntries({ ail, item: (k) => (k === "gauze" ? x.gauze : (meds.get(k) ?? "")) }, `${newId().slice(0, 8)}-`);
}
