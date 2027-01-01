import "server-only";
import type { Tx } from "@/lib/server/db";
import { ACT_SYS } from "../engine/acts";
import { dayKey } from "../engine/dayKey";
import { ACTS } from "../engine/effects";
import { favorOn } from "../engine/mpc";
import type { BattleWait } from "../engine/battle";
import { usedSlots } from "../engine/bag";
import { tzFit } from "../day";
import { BARS, type BarKey, type FlagScope } from "../keys";
import { ACT_NAME } from "../textTime";
import { TL } from "../textTool";
import { freeSlots, valsOf } from "../tool/apply";
import { keyOf, type ToolBase, type ToolChar, type ToolFight, type ToolLine, type ToolVal, type ToolWorld } from "../tool/form";
import { iso, type Raw } from "./common";
import { readPet } from "../pets";
import { loadSheets, worldKit } from "./sheet";

/**
 * GM 도구가 읽는 것(W9-⑤ · D11-W9-5) — 모두 GM 쪽에게만(문이 먼저 봐요). 캐릭터 상태 · 횟수 · 흐름은 아무도 직접 못 읽는 표라 서버 그대로 읽어요.
 */
type Named = { id: string; n: string };

/** 세계의 승인된, 주인이 있는 캐릭터 */
export const charRows = async (tx: Tx, world: string): Promise<{ id: string; n: string; owner: string; dead: boolean; by: string }[]> =>
  ((await tx`
    select c.id, c.name, c.owner_id, c.body, m.nickname from app.w_characters c left join app.members m on m.id = c.owner_id
     where c.world_id = ${world} and c.state = 'ok' and c.owner_id is not null order by c.approved_at, c.id`) as unknown as Raw[]).map((r) => ({
    id: r.id as string, n: r.name as string, owner: r.owner_id as string, dead: r.body === "dead", by: (r.nickname as string | null) ?? "",
  }));
export const openRooms = async (tx: Tx, world: string): Promise<{ id: string; n: string; place: string; tz: number; chars: string[] }[]> =>
  ((await tx`
    select r.id, r.name, r.tz, p.name as place, coalesce((select array_agg(rc.character_id order by rc.added_at, rc.character_id) from app.w_room_chars rc where rc.room_id = r.id), '{}') as chars
      from app.w_rooms r left join app.w_places p on p.id = r.place_id
     where r.world_id = ${world} and r.done_at is null and r.deleted_at is null order by r.created_at, r.id`) as unknown as Raw[]).map((r) => ({
    id: r.id as string, n: r.name as string, place: (r.place as string | null) ?? "", tz: Number(r.tz ?? 0), chars: r.chars as string[],
  }));
/** 캐릭터가 지금 있는 열린 방 — 마지막으로 행동한 방 · 없으면 가장 나중에 들어간 방(where.ts와 같은 차례) */
export async function roomsNow(tx: Tx, chars: readonly string[]): Promise<Map<string, Named>> {
  if (!chars.length) return new Map();
  const rows = (await tx`
    select distinct on (rc.character_id) rc.character_id, r.id, r.name from app.w_room_chars rc join app.w_rooms r on r.id = rc.room_id left join app.w_char_state s on s.character_id = rc.character_id
     where rc.character_id = any(${[...chars]}) and r.done_at is null and r.deleted_at is null
     order by rc.character_id, (s.at_room = r.id) desc nulls last, rc.added_at desc, r.id`) as unknown as Raw[];
  return new Map(rows.map((r) => [r.character_id as string, { id: r.id as string, n: r.name as string }]));
}
/** 이 세계에서 도는 전투들 */
export type FightRow = { room: string; n: string; w: BattleWait };
export const fightRows = async (tx: Tx, world: string): Promise<FightRow[]> =>
  ((await tx`select u.room_id, r.name, u.data -> 'wait' as w from app.w_runs u join app.w_rooms r on r.id = u.room_id where u.world_id = ${world} and u.data #>> '{wait,t}' = 'battle' order by r.created_at, r.id`) as unknown as Raw[]).map((r) => ({
    room: r.room_id as string, n: r.name as string, w: r.w as BattleWait,
  }));
/** 그 전투에 든 캐릭터 — 쓰러진 사람 · 적 자리에 선 캐릭터까지 */
export const inBattleOf = (f: FightRow): string[] => [...f.w.who, ...(f.w.mut ? [f.w.mut.id] : []), ...f.w.foes.flatMap((x) => (x.ch ? [x.ch] : []))];

/* ── 바탕 ── */

export async function toolBase(tx: Tx, world: string, now: Date): Promise<ToolBase> {
  const [w, chars, rooms, rows, flags, entries, [n]] = await Promise.all([
    worldKit(tx, world, now, []), charRows(tx, world), openRooms(tx, world),
    tx`
      select id, kind, name, data ->> 'cat' as cat, case when jsonb_typeof(data -> 'effG') = 'array' then jsonb_array_length(data -> 'effG') end as g, case when kind = 'pet' then data end as pet from app.w_list_items
       where world_id = ${world} and not draft and kind in ('item', 'ailment', 'madness', 'quest', 'pet') order by ord, name, id` as unknown as Promise<Raw[]>,
    tx`select id, name, scope from app.w_flag_defs where world_id = ${world} order by name, id` as unknown as Promise<Raw[]>,
    tx`select id, name from app.w_entries where world_id = ${world} order by place_id nulls first, ord, id` as unknown as Promise<Raw[]>,
    tx`select (select count(*)::int from app.w_gm_log where world_id = ${world}) as logs, coalesce((select day from app.w_world_state where world_id = ${world}), 1) as day` as unknown as Promise<Raw[]>,
  ]);
  const { kit, rules, lists, sys } = w;
  const of = (k: string): Named[] => rows.filter((r) => r.kind === k).map((r) => ({ id: r.id as string, n: r.name as string }));
  return {
    chars: chars.map((c) => ({ id: c.id, n: c.n, by: c.by, dead: c.dead })),
    rooms: rooms.map((r) => ({ id: r.id, n: r.n, place: r.place, chars: r.chars })),
    bars: BARS.filter((k) => rules.bars[k].on).map((k) => ({ k, n: rules.bars[k].n, end: rules.bars[k].end })),
    stats: rules.stats.map((s) => ({ id: s.id, n: s.n })), traits: rules.traits.map((s) => ({ id: s.id, n: s.n })), total: rules.total,
    coin: lists.coin, bag: rules.bag, revive: Math.max(1, rules.reviveV),
    gauges: (kit.live?.gauges ?? []).map((g) => ({ id: g.id, n: g.n })), ails: sys.ailment ? of("ailment") : [], mads: sys.madness ? of("madness") : [],
    items: rows.filter((r) => r.kind === "item").map((r) => ({ id: r.id as string, n: r.name as string, cat: lists.cats.find((c) => c.id === r.cat)?.n ?? "", ...(Number(r.g) > 1 ? { g: Number(r.g) } : {}) })),
    grades: kit.craft?.craftOn ? [...kit.craft.craftN] : [],
    mpcs: (kit.mpcs ?? []).filter((m) => favorOn(m, kit.loveW)).map((m) => ({ id: m.id, n: m.n, st: m.stages.map((s) => ({ n: s.n, a: s.a })) })),
    bond: sys.bond ? { n: kit.bond!.set.name, max: kit.bond!.set.max, st: kit.bond!.stages.map((s) => ({ n: s.n, at: s.at })) } : null,
    quests: sys.quest ? of("quest") : null,
    pets: sys.pet ? rows.filter((r) => r.kind === "pet").map((r) => ({ id: r.id as string, n: r.name as string, hp: readPet(r.id as string, r.name as string, r.pet).hp })) : null,
    acts: ACTS.filter((k) => sys[ACT_SYS[k]] && (rules.acts[k] ?? 0) > 0).map((k) => ({ k, n: ACT_NAME[k], max: rules.acts[k] })),
    flags: flags.map((f) => ({ id: f.id as string, n: f.name as string, scope: f.scope as FlagScope })),
    entries: entries.map((e) => ({ id: e.id as string, n: e.name as string })),
    tz: w.dayRules.tzOn ? [...w.dayRules.tzN] : [], day: Number(n!.day), logs: Number(n!.logs),
  };
}

/* ── 지금 값 ── */

/** 지금 세는 횟수의 열쇠인가 — "하루 N번"은 오늘(실제 하루 · 세계 일차)의 것만. 지난날의 줄은 돌려줄 것이 없어요 */
const live = (v: Record<string, ToolVal>, h: number, now: number, day: number): Record<string, ToolVal> =>
  Object.fromEntries(Object.entries(v).filter(([k]) => !k.startsWith("cnt|") || (!/:dd?:/.test(k) || k.endsWith(`:d:${dayKey(now, h)}`) || k.endsWith(`:dd:${day}`))));
/** 켜진 플래그 · 쓴 진입 횟수 — 캐릭터들의 것(chars) · 방과 세계의 것(rooms) */
export async function marksNow(tx: Tx, world: string, at: { chars?: readonly string[]; rooms?: readonly string[] }): Promise<Record<string, ToolVal>> {
  const chars = [...(at.chars ?? [])];
  const rooms = at.rooms ? [...at.rooms] : null;
  const [flags, cnts] = (await Promise.all([
    tx`select flag_id, room_id, character_id from app.w_flag_values where world_id = ${world} and (character_id = any(${chars}::text[]) ${rooms ? tx`or (character_id is null and (room_id is null or room_id = any(${rooms}::text[])))` : tx``})`,
    tx`select k, n, room_id, character_id from app.w_counters where world_id = ${world} and n > 0 and starts_with(k, 'e:') and (character_id = any(${chars}::text[]) ${rooms ? tx`or (character_id is null and (room_id is null or room_id = any(${rooms}::text[])))` : tx``}) order by at desc, k`,
  ])) as unknown as [Raw[], Raw[]];
  const who = (r: Raw) => (r.character_id as string | null) ?? (r.room_id as string | null) ?? "";
  return Object.fromEntries([
    ...flags.map((f): [string, ToolVal] => [keyOf({ k: "flag", at: who(f), x: f.flag_id as string }), true]),
    ...cnts.map((c): [string, ToolVal] => [keyOf({ k: "cnt", at: who(c), x: c.k as string }), Number(c.n)]),
  ]);
}

export async function toolChar(tx: Tx, world: string, id: string, now: Date): Promise<ToolChar | null> {
  const c = (await charRows(tx, world)).find((x) => x.id === id);
  if (!c) return null;
  const [l, marks, at, fights, [ws]] = await Promise.all([loadSheets(tx, world, [id], now), marksNow(tx, world, { chars: [id] }), roomsNow(tx, [id]), fightRows(tx, world), tx`select day from app.w_world_state where world_id = ${world}` as unknown as Promise<Raw[]>]);
  const s = l.now.get(id);
  if (!s) return null;
  const { kit } = l.w;
  const f = fights.find((x) => inBattleOf(x).includes(id));
  const grade = (g: number | null) => (g === null ? "" : (kit.craft?.craftN[g] ?? ""));
  const nameOf = (i: string) => kit.item(i)?.n ?? kit.live?.pet(i)?.n ?? "";
  return {
    id, n: c.n, by: c.by, dead: c.dead, vals: { ...valsOf(s, kit), ...live(marks, kit.dayH ?? 5, now.getTime(), Number(ws?.day ?? 1)) }, room: at.get(id) ?? null,
    fight: f ? { id: f.room, n: f.n, block: f.w.block, paused: f.w.left !== null } : null,
    bag: [...s.bag].sort((a, b) => Number(b.slot !== null) - Number(a.slot !== null) || a.ord - b.ord).map((b) => ({
      id: b.id, n: nameOf(b.item), c: b.n, sub: [kit.catName?.(kit.item(b.item)?.cat ?? "") ?? "", grade(b.grade), b.slot !== null ? TL.worn : ""].filter(Boolean).join(" · "),
    })),
    used: usedSlots(s), claims: s.claims.map((x) => ({ n: nameOf(x.item), c: x.n })),
  };
}

/** 한꺼번에 주기의 미리보기 — 캐릭터마다 겉만 */
export async function toolLines(tx: Tx, world: string, now: Date): Promise<ToolLine[]> {
  const ids = (await charRows(tx, world)).map((c) => c.id);
  const [l, fights] = await Promise.all([loadSheets(tx, world, ids, now), fightRows(tx, world)]);
  const busy = new Set(fights.filter((f) => f.w.left === null).flatMap(inBattleOf));
  return ids.flatMap((id): ToolLine[] => {
    const s = l.now.get(id);
    if (!s) return [];
    const has: Record<string, number> = {};
    for (const b of s.bag) if (b.slot === null) has[b.item] = (has[b.item] ?? 0) + b.n;
    return [{ id, dead: !s.alive, fight: busy.has(id), coin: s.money, bars: Object.fromEntries(BARS.filter((k) => l.w.rules.bars[k].on).map((k) => [k, s.bars[k]])) as Partial<Record<BarKey, number>>, free: freeSlots(s, l.w.kit), has }];
  });
}

export async function toolWorld(tx: Tx, world: string, now: Date): Promise<ToolWorld> {
  const rooms = await openRooms(tx, world);
  const [w, vals, fights, timers, [ws]] = await Promise.all([
    worldKit(tx, world, now, []), marksNow(tx, world, { rooms: rooms.map((r) => r.id) }), fightRows(tx, world),
    tx`select t.room_id, r.name, t.data ->> 'label' as label, t.ends from app.w_timers t join app.w_rooms r on r.id = t.room_id where t.world_id = ${world} and r.done_at is null order by t.ends, r.id` as unknown as Promise<Raw[]>,
    tx`select (select day from app.w_world_state where world_id = ${world}) as day, (select hunt_off from app.w_world_state where world_id = ${world}) as hunt_off, exists (select 1 from app.w_list_items where world_id = ${world} and kind = 'tracker' and not hidden) as tk` as unknown as Promise<Raw[]>,
  ]);
  const max = w.kit.fight!.set.turn * 60;
  return {
    day: Number(ws?.day ?? 1),
    rooms: rooms.map((r) => ({ id: r.id, n: r.n, place: r.place, tz: tzFit(w.dayRules, r.tz), people: r.chars.length })),
    vals: live(vals, w.kit.dayH ?? 5, now.getTime(), Number(ws?.day ?? 1)),
    fights: fights.map(({ room, n, w: f }): ToolFight => ({
      room, n, block: f.block, round: f.round, paused: f.left !== null, spar: !!f.spar, left: f.left, ends: f.ends === null ? null : new Date(f.ends).toISOString(), max,
      foes: f.foes.map((x) => ({ id: x.id, n: x.n, hp: x.hp, max: x.d.hp, ch: !!x.ch })),
    })),
    timers: timers.map((t) => ({ id: t.room_id as string, n: t.name as string, label: (t.label as string | null) ?? "", ends: iso(t.ends) })),
    hunt: ws?.hunt_off !== true, huntOn: ws?.tk === true && w.sys.battle && w.rules.bars.hp.on,
  };
}
