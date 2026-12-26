import "server-only";
import type { Tx } from "@/lib/server/db";
import { newId } from "@/lib/server/ids";
import { worldNameKey } from "../input";
import type { LabEntry } from "../labBlocks";
import { LAB_MAD_SET, labMads, labMutEnd, labMutEntries, labMutMeds, labReaches, type LabMutMed } from "../labMut";
import { readRules } from "../rules";
import type { Raw } from "./common";

/**
 * 변이 · 광기 · 수치 도달 문구 연습실(W8-②-나) — 광기 표 넷 · 도달 문구 셋 · 약 둘 · 연습 진입 다섯을 놓아요(시험용 홈만 — 부르는 w_lab이 막아요).
 * 오염도와 정신력을 켜고, 오염도의 끝을 안 정한 세계면 "변이"로 · 정신력 · 광기 시스템을 켜고 · 뽑는 때를 안 정한 세계면 "30 이하 · 0 둘 다"로 둬요.
 */
export async function labMut(tx: Tx, now: Date, world: string, x: { stat: string }): Promise<LabEntry[]> {
  const [p] = (await tx`select rules from app.w_world_private where world_id = ${world} for update`) as unknown as Raw[];
  const raw = (p?.rules ?? {}) as Raw;
  const { bars } = readRules(raw);
  const lists = (raw.lists as Raw | undefined) ?? {};
  const next = { ...bars, pol: { ...bars.pol, on: true, ...(bars.pol.end === "none" ? labMutEnd(x.stat) : {}) }, men: { ...bars.men, on: true } };
  await tx`update app.w_world_private set rules = ${tx.json({ ...raw, bars: next, sys: { ...((raw.sys as Raw | undefined) ?? {}), madness: true }, lists: { ...lists, madness: lists.madness ?? LAB_MAD_SET } } as never)} where world_id = ${world}`;
  const put = async (kind: "item" | "madness" | "threshold", key: string, name: string, data: Raw, ord: number): Promise<string> => {
    await tx`
      insert into app.w_list_items (id, world_id, kind, name, name_key, data, ord, created_at, updated_at)
      values (${newId()}, ${world}, ${kind}, ${name}, ${worldNameKey(name)}, ${tx.json({ ...data, lab_key: key } as never)}, ${ord}, ${now}::timestamptz, ${now}::timestamptz)
      on conflict (world_id, kind, name_key) where owner_char is null do update set data = excluded.data, hidden = false, updated_at = excluded.updated_at`;
    return ((await tx`select id from app.w_list_items where world_id = ${world} and kind = ${kind} and name_key = ${worldNameKey(name)} and owner_char is null`) as unknown as Raw[])[0]!.id as string;
  };
  for (const [i, m] of labMads(x.stat).entries()) await put("madness", m.key, m.name, m.data, 200 + i);
  for (const [i, m] of labReaches(x.stat).entries()) await put("threshold", m.key, m.name, m.data, 200 + i);
  const meds = new Map<LabMutMed, string>();
  for (const [i, m] of labMutMeds().entries()) meds.set(m.key, await put("item", m.key, m.name, m.data, 230 + i));
  return labMutEntries((k) => meds.get(k) ?? "", `${newId().slice(0, 8)}-`);
}
