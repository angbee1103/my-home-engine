import type { Sql } from "postgres";
import { worldNameKey } from "@/lib/world/input";
import { P } from "./playSeed";
import { W } from "./worldSeed";

/**
 * 놀이 상태 시험의 자료(W3-①) — 대화방 자료(playSeed) 위에 얹어요. 모두 W.guest의 것 · 이름은 지어낸 것이에요.
 *
 * 하나(p-one · 공동 작성자)의 가방: 붕대 12 · CANARY-BAG 구급상자 2 · 힘의 물약 1 · 식칼(새것) · 약초 3 / 무기칸 = 쇠파이프(2턴 남음 · 힘 +2) / 걸린 것 = "묘한 기운"(민첩 +5 · 4턴) / 화폐 777
 * 두울(p-two)에게는 상태 줄이 없어요(이 변경 전에 승인된 캐릭터 — 시작값으로 보여요).
 * 표식 낱말: CANARY-BAG(가방 속 이름) · CANARY-D(설명) · 777(화폐). 쇠파이프 · 묘한 기운과 그 수치 · 남은 턴은 모두에게 보여요.
 */
export const I = { band: "i-band", kit: "i-kit", power: "i-power", pipe: "i-pipe", knife: "i-knife", herb: "i-herb", key: "i-key", tea: "i-tea", dice: "i-dice", sleep: "i-sleep", pic: "f-item-kit", picPipe: "f-item-pipe" } as const;
export const B = { band: "b-band", kit: "b-kit", power: "b-power", pipe: "b-pipe", knife: "b-knife", herb: "b-herb" } as const;
export const eff = (k: string, v: number, o: Record<string, unknown> = {}) => ({ k, pick: "", tg: "me", parts: [{ sign: v < 0 ? -1 : 1, kind: "num", v: Math.abs(v) }], min: null, max: null, unit: "n", dur: "now", cond: "none", ...o });

export const RULES_ON = { v: 1, bars: { hp: { on: true, n: "체력", start: 100 }, pol: { on: true, n: "오염도", start: 0 }, men: { on: false, n: "정신력", start: 100 } }, bag: 10 };

export async function addItem(sql: Sql, id: string, name: string, data: Record<string, unknown>, world: string = W.guest): Promise<void> {
  await sql`insert into app.w_list_items (id, world_id, kind, name, name_key, data) values (${id}, ${world}, 'item', ${name}, ${worldNameKey(name)}, ${sql.json({ rar: "r1", d: "", say: "", eff: [], when: "any", stack: 10, ...data } as never)})`;
}
type Bag = Partial<{ n: number; left: number | null; until: Date | null; slot: string | null; at: number; ord: number }>;
export async function addBag(sql: Sql, id: string, char: string, item: string, o: Bag = {}): Promise<void> {
  await sql`insert into app.w_inventory (id, world_id, character_id, item_id, n, left_n, until_at, slot, slot_at, ord)
    values (${id}, ${W.guest}, ${char}, ${item}, ${o.n ?? 1}, ${o.left ?? null}, ${o.until ?? null}, ${o.slot ?? null}, ${o.at ?? 0}, ${o.ord ?? 0})`;
}
export async function addFx(sql: Sql, id: string, char: string, o: { k?: string; pick?: string; amt: number; unit?: string; from: string; ctx?: string; ref?: string | null; ends: string; left?: number | null; until?: Date | null }): Promise<void> {
  await sql`insert into app.w_effects (id, world_id, character_id, k, pick, amt, unit, ctx, from_name, ref_id, ends, left_n, until_at)
    values (${id}, ${W.guest}, ${char}, ${o.k ?? "stat"}, ${o.pick ?? "s1"}, ${o.amt}, ${o.unit ?? "n"}, ${o.ctx ?? "item"}, ${o.from}, ${o.ref ?? null}, ${o.ends}, ${o.left ?? null}, ${o.until ?? null})`;
}
async function itemPic(sql: Sql, id: string, item: string): Promise<void> {
  await sql`insert into app.files (id, owner_id, state, world_id, w_ref, type, bytes, w, h, name, variants) values (${id}, ${null}, 'w_mat', ${W.guest}, ${item}, 'image/png', 100, 10, 10, '그림', ${["orig", "view", "thumb"]})`;
}

export async function seedState(sql: Sql): Promise<void> {
  await sql`update app.w_world_private set rules = ${sql.json(RULES_ON)} where world_id = ${W.guest}`;
  await addItem(sql, I.band, "붕대", { cat: "c1", eff: [eff("hp", 10)], say: "붕대를 감았다" });
  await addItem(sql, I.kit, "CANARY-BAG 구급상자", { cat: "c1", d: "CANARY-D 설명", eff: [eff("hp", 20, { tg: "pick" })], pic: I.pic });
  await addItem(sql, I.power, "힘의 물약", { cat: "c1", eff: [eff("stat", 2, { pick: "s1", dur: "turn", durN: 3 })] });
  await addItem(sql, I.pipe, "쇠파이프", { cat: "c2", stack: 1, left: 5, unit: "turn", slot: "e1", eff: [eff("stat", 2, { pick: "s1", dur: "always" })], pic: I.picPipe });
  await addItem(sql, I.knife, "식칼", { cat: "c2", stack: 1, left: 5, unit: "hour", slot: "e1", eff: [eff("stat", 1, { pick: "s1", dur: "always" })] });
  await addItem(sql, I.herb, "약초", { cat: "c3" });
  await addItem(sql, I.key, "낡은 열쇠", { cat: "c4", stack: 1 });
  await addItem(sql, I.tea, "따뜻한 차", { cat: "c1", eff: [eff("pol", -10, { tg: "room" })] });
  await addItem(sql, I.dice, "주사위 물약", { cat: "c1", eff: [eff("hp", 0, { parts: [{ sign: 1, kind: "dice", v: 1, m: 6 }] })] });
  await addItem(sql, I.sleep, "수면제", { cat: "c1", eff: [eff("stun", 0, { parts: [], pick: "item", dur: "turn", durN: 1 })] });
  await itemPic(sql, I.pic, I.kit);
  await itemPic(sql, I.picPipe, I.pipe);
  await sql`insert into app.w_char_state (character_id, world_id, hp, pol, men, money) values (${P.one}, ${W.guest}, 50, 30, 100, 777)`;
  await addBag(sql, B.band, P.one, I.band, { n: 10, ord: 1 });
  await addBag(sql, B.kit, P.one, I.kit, { n: 2, ord: 2 });
  await addBag(sql, B.power, P.one, I.power, { ord: 3 });
  await addBag(sql, B.knife, P.one, I.knife, { ord: 4 });
  await addBag(sql, B.herb, P.one, I.herb, { n: 3, ord: 5 });
  await addBag(sql, B.pipe, P.one, I.pipe, { left: 2, slot: "e1", ord: 6 });
  await addFx(sql, "x-pipe", P.one, { amt: 2, from: "쇠파이프", ctx: "equip", ref: B.pipe, ends: "worn" });
  await addFx(sql, "x-odd", P.one, { pick: "s2", amt: 5, from: "묘한 기운", ends: "turn", left: 4 });
}
