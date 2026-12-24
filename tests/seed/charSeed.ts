import type { Sql } from "postgres";
import { worldNameKey } from "@/lib/world/input";
import { PERSON_ID } from "./people";
import { W } from "./worldSeed";

/**
 * 캐릭터 시험의 자료(W1-③) — 세계 자료(worldSeed) 위에 얹어요. 모두 구경이 '안 됨'인 세계(W.closed · GM = 멤버 1)의 것이고, 이름은 지어낸 것이에요.
 * 자리: GM = 멤버 1 · 공동 GM = 공동 작성자(worldSeed의 멤버 2 자리를 바꿔요) · 참여 중 = 둘째 공동 작성자
 *
 *   wait 승인 기다림 · rej 거절됨 · draft 만드는 중 = 모두 멤버 2의 것 / ok 승인됨 = 둘째 공동 작성자의 것
 */
export const C = { wait: "c-wait", rej: "c-rej", ok: "c-ok", waitPic: "f-c-wait", rejPic: "f-c-rej", okPic: "f-c-ok", draftPic: "f-c-draft" } as const;
const STATS = { s1: 7, s2: 6, s3: 6, s4: 6 };
const TRAITS = { t1: 1, t2: 1, t3: 1 };

type Over = Partial<{ id: string; world: string; owner: string | null; name: string; state: "wait" | "rejected" | "ok"; why: string; pic: string; asked: Date }>;
/** 캐릭터 하나 — 승인됨이면 그 사람의 참여 줄도 같이 */
export async function addChar(sql: Sql, o: Over & { id: string; owner: string | null; name: string }): Promise<void> {
  const state = o.state ?? "ok";
  const world = o.world ?? W.closed;
  const at = o.asked ?? new Date(Date.UTC(2026, 10, 3));
  await sql`
    insert into app.w_characters (id, world_id, owner_id, name, name_key, pic, profile, stats, traits, skill_req, state, reject_reason, asked_at, approved_at, created_at, updated_at)
    values (${o.id}, ${world}, ${o.owner}, ${o.name}, ${worldNameKey(o.name)}, ${o.pic ? sql.json({ file: o.pic }) : null}, ${sql.json({ p1: "180cm", p2: `${o.name} 특징` })}, ${sql.json(STATS)}, ${sql.json(TRAITS)},
            ${sql.json({ n: "응급처치", d: `${o.name} 스킬` })}, ${state}, ${state === "rejected" ? (o.why ?? "이유") : null}, ${at}, ${state === "ok" ? at : null}, ${at}, ${at})`;
  if (o.pic) await addPic(sql, o.pic, o.id, o.owner, world);
  if (state === "ok" && o.owner)
    await sql`
      insert into app.w_world_people (world_id, member_id, part, joined_at, created_at) values (${world}, ${o.owner}, 'in', ${at}, ${at})
      on conflict (world_id, member_id) do update set part = 'in', joined_at = excluded.joined_at`;
}
/** 승인 받는 세계에서 승인할 수 있게 — GM이 스킬 효과를 붙여 둔 모습(W7-⑤ · 붙이기 문은 tests/db/world-bond.test.ts가 봐요). 이미 붙였으면 그대로 */
export async function readySkill(sql: Sql, char: string): Promise<void> {
  const data = { eff: [{ k: "hp", pick: "", tg: "me", parts: [{ sign: 1, kind: "num", v: 5 }], min: null, max: null, unit: "n", dur: "now", cond: "none" }], cnt: "day", cntN: 1, cost: "none" };
  await sql`
    insert into app.w_list_items (id, world_id, kind, name, name_key, data, owner_char)
    select ${`sk-${char}`}, world_id, 'skill', '응급처치', '응급처치', ${sql.json(data)}, id from app.w_characters where id = ${char}
    on conflict do nothing`;
}
export async function addPic(sql: Sql, id: string, ref: string, owner: string | null, world: string = W.closed): Promise<void> {
  await sql`insert into app.files (id, owner_id, state, world_id, w_ref, type, bytes, w, h, name, variants) values (${id}, ${owner}, 'w_char', ${world}, ${ref}, 'image/png', 100, 10, 10, '사진', ${["orig", "view", "thumb"]})`;
}
export async function tempPic(sql: Sql, id: string, owner: string, type = "image/png"): Promise<void> {
  await sql`insert into app.files (id, owner_id, state, type, bytes, w, h, name, variants) values (${id}, ${owner}, 'temp', ${type}, 100, 10, 10, '사진', ${["orig", "view", "thumb"]})`;
}

export async function seedChars(sql: Sql): Promise<void> {
  const [m2, co, co2] = [PERSON_ID.member2!, PERSON_ID.co!, PERSON_ID.co2!];
  await sql`delete from app.w_world_people where member_id = ${m2}`;
  await sql`insert into app.w_world_people (world_id, member_id, co_gm, co_at) values (${W.closed}, ${co}, true, now())`;
  await sql`delete from app.w_world_people where world_id = ${W.closed} and member_id = ${co2}`;
  await addChar(sql, { id: C.wait, owner: m2, name: "CANARY-CW", state: "wait", pic: C.waitPic });
  await addChar(sql, { id: C.rej, owner: m2, name: "CANARY-CR", state: "rejected", why: "CANARY-CR-WHY", pic: C.rejPic });
  await addChar(sql, { id: C.ok, owner: co2, name: "CANARY-CO", pic: C.okPic });
  await sql`insert into app.w_char_drafts (world_id, member_id, data) values (${W.closed}, ${m2}, ${sql.json({ name: "CANARY-CD", pic: { file: C.draftPic } })})`;
  await addPic(sql, C.draftPic, "draft", m2);
}

/** 빈 세계의 처음 규칙에 맞는 캐릭터(총점 25 · 특성 포인트 없음 · 스킬 켬) */
export const goodChar = (name: string, o: Record<string, unknown> = {}) => ({ name, pic: null, profile: { p1: "180cm" }, stats: STATS, traits: TRAITS, skill: { n: "응급처치", d: "다친 사람을 붕대로 감아 줘요" }, ...o });
