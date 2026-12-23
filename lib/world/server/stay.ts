import "server-only";
import type { Tx } from "@/lib/server/db";
import { statsOf, traitsOf } from "../char";
import { readDayRules, tzFit } from "../day";
import { bars0 } from "../engine/sheet";
import { stayRows } from "../engine/placeFx";
import { facRows } from "../engine/base";
import type { FxRow, Kit, Sheet } from "../engine/types";
import { readRules } from "../rules";
import { readSys } from "../rollRules";
import { baseKit } from "./base";
import type { Raw } from "./common";
import { placesById } from "./places";

/**
 * 플레이 화면의 겉(상태 칸 · 캐릭터 카드)에 얹을 장소 효과 "머무는 동안"(W5-③-가)과 시설 효과(W7-②) — 캐릭터마다 지금 있는 방의 장소 것.
 * 서버 그대로 읽어요(w_char_state · w_places는 내려가서 못 읽는 표). 판을 싣지 않고 가볍게(가방 · 걸린 효과 없이 — 값은 주스탯 · 특성 · 상태로) —
 * 화면에 보이는 것만이고, 판정 · 효과 셈은 판이 따로 해요. 효과 이름은 "장소 효과" · "시설 효과"뿐이라 장소 · 시설 이름은 안 나가요.
 */
export async function stayFaces(tx: Tx, world: string): Promise<Record<string, FxRow[]>> {
  const at = (await tx`
    select c.id, c.name, c.stats, c.traits, s.hp, s.pol, s.men, r.place_id, r.tz
      from app.w_characters c join app.w_char_state s on s.character_id = c.id join app.w_rooms r on r.id = s.at_room
     where c.world_id = ${world} and c.state = 'ok' and c.owner_id is not null and c.body <> 'dead' and r.place_id is not null and r.deleted_at is null`) as unknown as Raw[];
  if (!at.length) return {};
  const places = await placesById(tx, world, [...new Set(at.map((x) => x.place_id as string))]);
  const camp = [...places.values()].some((p) => p.kind === "camp");
  if (!camp && ![...places.values()].some((p) => p.eff.on)) return {};
  const [p] = (await tx`select rules from app.w_world_private where world_id = ${world}`) as unknown as Raw[];
  const raw = (p?.rules ?? {}) as Raw;
  const rules = readRules(raw);
  // 시설 효과(W7-②) — 베이스캠프에 있는 사람이 있을 때만 물어요
  const base = await baseKit(tx, world, camp && readSys(raw.sys).base);
  const dr = readDayRules(raw);
  const where = new Map(at.map((x) => [x.id as string, { tz: dr.tzOn ? tzFit(dr, Number(x.tz ?? 0)) : null, place: x.place_id as string }]));
  const kit = { rules, item: () => undefined, method: () => undefined, now: Date.now(), roll: (n: number, m: number) => Math.round((n * (m + 1)) / 2), id: () => "stay", battle: false, where, base } as unknown as Kit;
  const out: Record<string, FxRow[]> = {};
  for (const x of at) {
    const s: Sheet = {
      id: x.id as string, name: x.name as string, alive: true, stats: statsOf(x.stats, rules), traits: traitsOf(x.traits, rules),
      bars: x.hp === null ? bars0(rules) : { hp: Number(x.hp), pol: Number(x.pol), men: Number(x.men) }, money: 0, bag: [], fx: [], held: {}, claims: [],
    };
    const rows = [...stayRows(places.get(x.place_id as string), s, kit), ...facRows(kit, x.place_id as string, s)];
    if (rows.length) out[s.id] = rows;
  }
  return out;
}
