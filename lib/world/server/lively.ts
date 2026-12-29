import "server-only";
import type { Tx } from "@/lib/server/db";
import { faceOf } from "../bag";
import { statsOf, traitsOf } from "../char";
import { gaugeFaces, liveDue, liveRows, nextNews, splitZero, syncPets } from "../engine/lively";
import { bars0 } from "../engine/sheet";
import type { FxRow, GaugeRow, GaugeUse, Kit, PetRow, Sheet } from "../engine/types";
import type { EffectWorld } from "../engine/valid";
import { ailDue, ailUse } from "../engine/ail";
import { ailDefs, ailRow, seenOf } from "./ails";
import { madDueIn, restartBody } from "./body";
import { GAUGE, WAKE } from "../limits";
import { readGauge, readPet, type PetDef } from "../pets";
import { readRules } from "../rules";
import { readSys } from "../rollRules";
import type { CharFace, FaceNews } from "../types";
import type { Raw } from "./common";
import { sendFaces } from "./live";
import { loadSheets, saveSheets } from "./sheet";

/**
 * 생존 게이지 · 펫의 DB 쪽(W7-④ · D11-W7-4 3장 · 4장) — 세계의 흐르는 시계 · 펫 줄 읽고 쓰기 · 안 실린 캐릭터의 밀린 몫. 셈은 engine/lively.ts가 알아요.
 */

const ms = (v: unknown): number => (v instanceof Date ? v.getTime() : new Date(String(v)).getTime());
const msOr = (v: unknown): number | null => (v === null || v === undefined ? null : ms(v));

/** 세계의 흐르는 시계 — 쉬는 중 · 준비 중 · 완결이면 멈춰 있어요. 멈춘 때를 모르면(그 앞에 멈춘 세계) 지금부터만 세요 */
export type Clock = { flow: number; dayN: number; from: number };
export function clockOf(r: Raw | undefined, now: Date): Clock {
  const rest = Number(r?.rest_ms ?? 0);
  const live = r?.status === "live";
  const at = msOr(r?.rest_at);
  const flow = (live || at === null ? now.getTime() : at) - rest;
  const from = live || at !== null ? (msOr(r?.live_from) ?? 0) : flow;
  return { flow, dayN: Number(r?.day_n ?? 0), from };
}
export async function readClock(tx: Tx, world: string, now: Date): Promise<Clock> {
  const [r] = (await tx`select w.status, s.day_n, s.rest_at, s.rest_ms, s.live_from from app.w_worlds w left join app.w_world_state s on s.world_id = w.id where w.id = ${world}`) as unknown as Raw[];
  return clockOf(r, now);
}
/** 진행 상태가 바뀌기 **전에** 불러요 — 멈추면 멈춘 때를 적고, 다시 시작하면 쉰 만큼 시계를 뒤로(D11 2장 ③) */
export async function turnClock(tx: Tx, world: string, to: string, now: Date): Promise<void> {
  const [w] = (await tx`select status from app.w_worlds where id = ${world}`) as unknown as Raw[];
  if (!w || (w.status === "live") === (to === "live")) return;
  if (to === "live")
    await tx`
      insert into app.w_world_state as s (world_id, live_from, updated_at) values (${world}, ${now}::timestamptz, ${now}::timestamptz)
      on conflict (world_id) do update set
        rest_ms = s.rest_ms + case when s.rest_at is null then 0 else greatest(0, floor(extract(epoch from (${now}::timestamptz - s.rest_at)) * 1000))::bigint end,
        live_from = case when s.rest_at is null then ${now}::timestamptz - s.rest_ms * interval '1 millisecond' else s.live_from end, rest_at = null, updated_at = ${now}::timestamptz`;
  else
    await tx`
      insert into app.w_world_state (world_id, rest_at, updated_at) values (${world}, ${now}::timestamptz, ${now}::timestamptz)
      on conflict (world_id) do update set rest_at = ${now}::timestamptz, updated_at = ${now}::timestamptz`;
}
/**
 * 지금부터 다시 세요 — 게이지 · 펫 · 상태이상 시스템을 다시 켬 · 백업을 들여놓음(며칠 치가 한꺼번에 깎이지 않게). 값은 그대로 두고 "어디까지 셈했나"만 지금으로 옮겨요.
 * 세계의 시계는 안 건드려요(장소 효과의 머문 시간은 그대로 흘러요). 캐릭터를 번호 차례로 잠그고 고쳐요
 */
export async function restartClock(tx: Tx, worlds: readonly string[], now: Date, o: { /** 백업을 들여놓음 — 변이의 유예도(W8-②-나) */ all?: boolean } = {}): Promise<void> {
  for (const world of [...worlds].sort()) {
    const c = await readClock(tx, world, now);
    await tx`select id from app.w_characters where world_id = ${world} order by id for update`;
    await tx`
      update app.w_char_state set gauges = (select jsonb_object_agg(g.k, g.v || jsonb_build_object('t', ${c.flow}::bigint, 'd', ${c.dayN}::integer)) from jsonb_each(gauges) g(k, v))
       where world_id = ${world} and gauges <> '{}'::jsonb`;
    await tx`
      update app.w_pets set alert_at = alert_at + (${new Date(c.flow)}::timestamptz - hung_at), alert_day = alert_day + ${c.dayN}::integer - hung_day, hung_at = ${new Date(c.flow)}::timestamptz, hung_day = ${c.dayN}::integer
       where world_id = ${world} and hp > 0`;
    // 상태이상(W8-①-나) — 남은 시간은 그대로 두고 셈하던 자리만 지금으로
    await tx`
      update app.w_char_ails set until_at = until_at + (${new Date(c.flow)}::timestamptz - greatest(tick_at, auto_at)), tick_at = ${new Date(c.flow)}::timestamptz, auto_at = ${new Date(c.flow)}::timestamptz where world_id = ${world}`;
    await restartBody(tx, world, c.flow, o.all === true);
    // 옛 백업의 "다음 스토리까지"에는 일차 수가 없어요 — 지금부터 다음 일차까지로(W7-⑥)
    await tx`update app.w_effects set day_n = ${c.dayN}::integer where world_id = ${world} and ends = 'story' and day_n is null`;
  }
}

/** 게이지 목록(숨기지 않은 것 · 목록의 차례) — 0이 되면 나는 효과를 갈라서 */
export const gaugeUses = (rows: readonly Raw[], seen: EffectWorld): GaugeUse[] =>
  rows.slice(0, GAUGE.max).map((r) => { const g = readGauge(r.id as string, r.name as string, r.data); return { ...g, ...splitZero(g.zeroE, seen) }; });

/* ── 펫 줄 ── */

/** 한 줄 읽기 — together = 버프 줄 사람이 살아서 주인과 같은 방에 있나 · owner_ok = 주인이 살아 있나 */
export type PetLine = { char: string; row: PetRow; together: boolean; ok: boolean };
const petOf = (r: Raw): PetLine => ({
  char: r.character_id as string, together: r.together === true, ok: r.owner_ok === true,
  row: {
    id: r.id as string, pet: r.pet_id as string, name: r.name as string, hp: Number(r.hp), grow: Number(r.grow), buff: (r.buff_to as string | null) ?? null, at: ms(r.got_at), t: ms(r.hung_at), d: Number(r.hung_day),
    low: r.low === true, note: (r.note as PetRow["note"]) ?? null, alertT: msOr(r.alert_at), alertD: r.alert_day === null || r.alert_day === undefined ? null : Number(r.alert_day),
  },
});
/** 그 캐릭터들의 펫 + 그 캐릭터들에게 버프를 주는 남의 펫(world면 그 세계 전부) */
export async function petLines(tx: Tx, at: { chars: readonly string[] } | { world: string }): Promise<PetLine[]> {
  const rows = (await tx`
    select p.*, c.owner_id is not null and c.state = 'ok' and c.body <> 'dead' as owner_ok,
           p.buff_to is not null and exists (
             select 1 from app.w_room_chars a join app.w_room_chars b on b.room_id = a.room_id join app.w_rooms r on r.id = a.room_id join app.w_characters t on t.id = b.character_id
               left join app.w_char_state os on os.character_id = a.character_id left join app.w_char_state ts on ts.character_id = b.character_id
              where a.character_id = p.character_id and b.character_id = p.buff_to and r.done_at is null and r.deleted_at is null and t.owner_id is not null and t.body <> 'dead'
                and (os.at_room is null or os.at_room = a.room_id) and (ts.at_room is null or ts.at_room = a.room_id)) as together
      from app.w_pets p join app.w_characters c on c.id = p.character_id
     where ${"world" in at ? tx`p.world_id = ${at.world}` : tx`p.character_id = any(${[...at.chars]}) or p.buff_to = any(${[...at.chars]})`} order by p.character_id`) as unknown as Raw[];
  return rows.map(petOf);
}
/** DB의 게이지 묶음(모양이 다른 칸은 버려요) */
export function gaugesOf(v: unknown): Record<string, GaugeRow> {
  if (!v || typeof v !== "object" || Array.isArray(v)) return {};
  const out: Record<string, GaugeRow> = {};
  for (const [k, x] of Object.entries(v as Raw).slice(0, 50)) {
    const r = x as Raw | null;
    if (/^[A-Za-z0-9_-]{1,64}$/.test(k) && r && typeof r.v === "number" && typeof r.t === "number" && typeof r.d === "number") out[k] = { v: Math.min(GAUGE.v.max, Math.max(GAUGE.v.min, Math.round(r.v))), t: r.t, d: r.d };
  }
  return out;
}
export async function savePet(tx: Tx, world: string, char: string, was: PetRow | null, p: PetRow | null): Promise<void> {
  if (!p) {
    if (was) await tx`delete from app.w_pets where character_id = ${char}`;
    return;
  }
  // 새 펫이면(떠난 펫의 자리에) 줄을 통째로 바꿔요
  if (was && was.id !== p.id) await tx`delete from app.w_pets where character_id = ${char}`;
  await tx`
    insert into app.w_pets (id, world_id, character_id, pet_id, name, hp, grow, buff_to, got_at, hung_at, hung_day, low, note, alert_at, alert_day)
    values (${p.id}, ${world}, ${char}, ${p.pet}, ${p.name}, ${p.hp}, ${p.grow}, ${p.buff}, ${new Date(p.at)}, ${new Date(p.t)}, ${p.d}, ${p.low}, ${p.note}, ${p.alertT === null ? null : new Date(p.alertT)}, ${p.alertD})
    on conflict (character_id) do update set name = excluded.name, hp = excluded.hp, grow = excluded.grow, buff_to = excluded.buff_to, hung_at = excluded.hung_at, hung_day = excluded.hung_day,
      low = excluded.low, note = excluded.note, alert_at = excluded.alert_at, alert_day = excluded.alert_day`;
}

/** 목록 관리에서 펫의 배고픔 · 체력을 바꿨어요(W9-②-나) — 그 펫들의 배고픔을 지금부터 다시 세고 다음에 알릴 때를 새로 정해요(그동안 밀린 몫이 한꺼번에 깎이지 않게) */
export async function replanPets(tx: Tx, world: string, defs: readonly PetDef[], now: Date): Promise<void> {
  const c = await readClock(tx, world, now);
  for (const def of defs) {
    const rows = (await tx`select id, hp, low from app.w_pets where world_id = ${world} and pet_id = ${def.id} and hp > 0 order by character_id for update`) as unknown as Raw[];
    for (const r of rows) {
      const n = nextNews({ hp: Math.min(def.hp, Number(r.hp)), low: r.low === true, t: c.flow, d: c.dayN }, def);
      await tx`update app.w_pets set hung_at = ${new Date(c.flow)}, hung_day = ${c.dayN}, alert_at = ${n.alertT === null ? null : new Date(n.alertT)}, alert_day = ${n.alertD} where id = ${r.id as string}`;
    }
  }
}

/* ── 안 실린 캐릭터의 밀린 몫 ── */

/** 그 캐릭터들을 잠가(다른 문이 쥐고 있으면 건너뛰어요 — 기다리지 않아서 서로 멈추지 않아요) 밀린 게이지 · 배고픔을 셈하고 적어요 */
async function catchUp(tx: Tx, world: string, ids: readonly string[], now: Date): Promise<{ got: string[]; news: FaceNews[] }> {
  if (!ids.length) return { got: [], news: [] };
  const got = ((await tx`select id from app.w_characters where id = any(${[...ids]}) order by id for update skip locked`) as unknown as Raw[]).map((r) => r.id as string);
  if (!got.length) return { got, news: [] };
  const l = await loadSheets(tx, world, got, now);
  const moved = await saveSheets(tx, world, l.before, l.now, now);
  return { got, news: moved.map((id): FaceNews => { const s = l.now.get(id)!; return { id, face: faceOf(s, l.w.kit, l.w.rules), stats: s.stats, traits: s.traits, dead: !s.alive }; }) };
}
/** 알릴 일이 생길 때가 된 펫(1분 예약 · 세계를 열 때 — letters.ts의 noteDue가 불러요) */
export async function tickPets(tx: Tx, world: string, now: Date): Promise<void> {
  const c = await readClock(tx, world, now);
  const ids = ((await tx`
    select p.character_id as id from app.w_pets p join app.w_characters c on c.id = p.character_id
     where p.world_id = ${world} and p.hp > 0 and c.owner_id is not null and c.body <> 'dead' and (p.alert_at <= ${new Date(c.flow)} or p.alert_day <= ${c.dayN}) order by 1 limit ${WAKE.each}`) as unknown as Raw[]).map((r) => r.id as string);
  const { got, news } = await catchUp(tx, world, ids, now);
  // 셈했는데도 때가 남아 있으면(펫의 배고픔이 바뀜) 지워요 — 안 그러면 1분 예약이 영영 불러요. 다음에 볼 때 새로 정해져요
  if (got.length) await tx`update app.w_pets set alert_at = null, alert_day = null where character_id = any(${got}) and (alert_at <= ${new Date(c.flow)} or alert_day <= ${c.dayN})`;
  await sendFaces(tx, news);
}
/** 그 세계의 캐릭터 모두의 밀린 상태이상 · 게이지 · 배고픔 · 일차가 넘어가 끝난 효과 — 누가 세계를 열 때 · 일차가 넘어간 뒤. 밀린 것이 있는 캐릭터만 실어요 */
export async function tickWorld(tx: Tx, world: string, now: Date): Promise<void> {
  const [w] = (await tx`select w.status, p.rules -> 'sys' as sys, p.rules from app.w_worlds w join app.w_world_private p on p.world_id = w.id where w.id = ${world}`) as unknown as Raw[];
  const sys = readSys(w?.sys);
  if (w?.status !== "live") return;
  const clock = await readClock(tx, world, now);
  // 일차가 넘어가 끝난 효과를 치우고 보는 사람들의 화면에도(W7-⑥ — 게이지 · 펫을 끈 세계도)
  const over = ((await tx`
    select distinct e.character_id as id from app.w_effects e join app.w_characters c on c.id = e.character_id
     where e.world_id = ${world} and e.ends = 'story' and e.day_n < ${clock.dayN} and c.state = 'ok' and c.owner_id is not null order by 1 limit ${WAKE.each}`) as unknown as Raw[]).map((r) => r.id as string);
  // 실제 시간으로 밀린 상태이상(W8-①-나)
  if (sys.ailment) {
    const held = (await tx`
      select a.* from app.w_char_ails a join app.w_characters c on c.id = a.character_id where a.world_id = ${world} and c.state = 'ok' and c.owner_id is not null and c.body <> 'dead' order by a.character_id, a.ord limit ${WAKE.each * 10}`) as unknown as Raw[];
    if (held.length) {
      const defs = ailDefs((await tx`select id, name, data, hidden from app.w_list_items where id = any(${[...new Set(held.map((h) => h.ail_id as string))]})`) as unknown as Raw[]);
      const seen = seenOf(w.rules, readRules(w.rules), defs);
      const use = new Map(defs.map((d) => [d.id, ailUse(d, seen)]));
      over.push(...[...new Set(held.filter((h) => ailDue([ailRow(h)], (id) => use.get(id), clock.flow)).map((h) => h.character_id as string))].filter((id) => !over.includes(id)).slice(0, WAKE.each));
    }
  }
  if (sys.madness) over.push(...(await madDueIn(tx, world, clock.flow)).filter((id) => !over.includes(id)).slice(0, WAKE.each)); // 실제 시간이 다 된 광기 증상(W8-②-나)
  if (!sys.gauge && !sys.pet) return sendFaces(tx, (await catchUp(tx, world, over, now)).news);
  const defs = (await tx`select id, name, kind, data from app.w_list_items where world_id = ${world} and kind in ('gauge', 'pet') and (kind = 'pet' or not hidden) order by ord, name, id`) as unknown as Raw[];
  const gauges = sys.gauge ? defs.filter((d) => d.kind === "gauge").slice(0, GAUGE.max).map((d) => readGauge(d.id as string, d.name as string, d.data)) : [];
  const pets = new Map(sys.pet ? defs.filter((d) => d.kind === "pet").map((d): [string, PetDef] => [d.id as string, readPet(d.id as string, d.name as string, d.data)]) : []);
  const rows = (await tx`
    select c.id, s.gauges, p.pet_id, p.hp, p.hung_at, p.hung_day from app.w_characters c join app.w_char_state s on s.character_id = c.id left join app.w_pets p on p.character_id = c.id
     where c.world_id = ${world} and c.state = 'ok' and c.owner_id is not null and c.body <> 'dead' order by c.id limit ${WAKE.each}`) as unknown as Raw[];
  const ids = rows.filter((r) => liveDue(gaugesOf(r.gauges), gauges, r.pet_id && Number(r.hp) > 0 ? { def: pets.get(r.pet_id as string), t: ms(r.hung_at), d: Number(r.hung_day) } : null, clock)).map((r) => r.id as string);
  await sendFaces(tx, (await catchUp(tx, world, [...new Set([...ids, ...over])], now)).news);
}

/* ── 플레이 화면의 겉 ── */

/**
 * 플레이 화면을 열 때 캐릭터마다 얹을 것 — 게이지 막대 · 0인 동안의 효과 · 펫 버프(걸린 효과 줄로). 서버 그대로 읽어요(펫 · 상태 표는 내려가서 못 읽는 표).
 * 펫의 이름 · 종류는 안 실어요(출처는 "펫 효과"로만)
 */
export async function liveFaces(tx: Tx, world: string, now: Date): Promise<Record<string, { gauges: CharFace["gauges"]; fx: FxRow[] }>> {
  const [p] = (await tx`select rules from app.w_world_private where world_id = ${world}`) as unknown as Raw[];
  const raw = (p?.rules ?? {}) as Raw;
  const sys = readSys(raw.sys);
  if (!sys.gauge && !sys.pet) return {};
  const rules = readRules(raw);
  const [defs, states, lines, clock] = await Promise.all([
    tx`select id, name, kind, data from app.w_list_items where world_id = ${world} and kind in ('gauge', 'pet') and (kind = 'pet' or not hidden) order by ord, name, id`,
    tx`select c.id, c.name, c.stats, c.traits, s.hp, s.pol, s.men, s.gauges from app.w_characters c left join app.w_char_state s on s.character_id = c.id where c.world_id = ${world} and c.state = 'ok' and c.owner_id is not null`,
    sys.pet ? petLines(tx, { world }) : Promise.resolve([] as PetLine[]),
    readClock(tx, world, now),
  ]);
  const list = defs as unknown as Raw[];
  const pets = new Map(list.filter((d) => d.kind === "pet").map((d): [string, PetDef] => [d.id as string, readPet(d.id as string, d.name as string, d.data)]));
  const kit = {
    rules, item: () => undefined, method: () => "use", now: now.getTime(), roll: (n: number, m: number) => Math.round((n * (m + 1)) / 2), id: () => "face", battle: false,
    live: {
      gauges: sys.gauge ? gaugeUses(list.filter((d) => d.kind === "gauge"), seenOf(raw, rules, [])) : [], petOn: sys.pet, pet: (id: string) => pets.get(id), ...clock,
      mates: new Map(lines.map((x) => [x.char, x.together])), far: [], petFx: new Map(),
    },
  } as unknown as Kit;
  const sheets = new Map((states as unknown as Raw[]).map((x): [string, Sheet] => [x.id as string, {
    id: x.id as string, name: x.name as string, alive: true, stats: statsOf(x.stats, rules), traits: traitsOf(x.traits, rules), bars: x.hp === null ? bars0(rules) : { hp: Number(x.hp), pol: Number(x.pol), men: Number(x.men) },
    money: 0, bag: [], fx: [], held: {}, claims: [], gauges: gaugesOf(x.gauges), pet: lines.find((y) => y.char === x.id && y.ok)?.row ?? null,
  }]));
  syncPets(kit, sheets);
  return Object.fromEntries([...sheets].map(([id, s]) => [id, { gauges: gaugeFaces(s, kit), fx: [...liveRows(s, kit)] }]));
}

/** 새 알림(배고픔 · 떠남)이 생긴 펫이 있나 — 적은 뒤 바로 알리려고 */
export const petNews = (sheets: Iterable<Sheet>): boolean => [...sheets].some((s) => !!s.pet?.note);
