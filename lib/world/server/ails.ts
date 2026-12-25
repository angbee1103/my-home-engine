import "server-only";
import type { Tx } from "@/lib/server/db";
import { ailViews } from "../bag";
import { statsOf, traitsOf } from "../char";
import { combatSetOf } from "../battleSet";
import { readAil, type AilDef } from "../ailments";
import { ailRows, ailUse } from "../engine/ail";
import { fxWorldOf } from "../engine/fxWorld";
import { bars0 } from "../engine/sheet";
import type { AilKit, AilRow, FxRow, Kit, Sheet } from "../engine/types";
import type { EffectWorld } from "../engine/valid";
import { readSys } from "../rollRules";
import { readRules, type CharRules } from "../rules";
import type { CharFace } from "../types";
import type { Raw } from "./common";
import { readClock } from "./lively";

/** 상태이상의 DB 쪽(W8-①-나 · D11-W8-1b 4장) — 목록 읽기 · 걸린 줄 읽고 쓰기 · 플레이 화면의 겉. 셈은 engine/ail.ts가 알아요 */

/** 효과를 검사할 때 세계가 아는 것 — 규칙 묶음(raw)과 이 세계의 상태이상 번호로 */
export function seenOf(raw: unknown, rules: CharRules, ails: readonly { id: string }[]): EffectWorld {
  const ids = new Set(ails.map((a) => a.id));
  return fxWorldOf(rules, { ails: readSys((raw as Raw | null)?.sys).ailment ? (id) => ids.has(id) : null, crit: combatSetOf(raw).crEff });
}
/** 목록의 `ailment` 줄 → 엔진이 쓰는 묶음(숨긴 것도 — 이미 걸린 사람은 끝까지) */
export const ailDefs = (rows: readonly Raw[]): AilDef[] => rows.map((r) => readAil(r.id as string, r.name as string, r.data, r.hidden === true)).filter((d) => d.n);
export function ailKit(defs: readonly AilDef[], on: boolean, seen: EffectWorld): AilKit {
  const by = new Map(on ? defs.map((d) => [d.id, ailUse(d, seen)]) : []);
  const [items, cats] = [new Set<string>(), new Set<string>()];
  for (const d of by.values()) for (const c of d.cureI) (c.i.startsWith("cat:") ? cats : items).add(c.i.replace(/^cat:/, ""));
  return { on, get: (id) => by.get(id), curer: (it) => items.has(it.id) || cats.has(it.cat) };
}

const ms = (v: unknown): number => (v instanceof Date ? v.getTime() : new Date(String(v)).getTime());
export const ailRow = (r: Raw): AilRow => ({
  ail: r.ail_id as string, n: Number(r.n), left: r.left_n === null || r.left_n === undefined ? null : Number(r.left_n), until: r.until_at === null || r.until_at === undefined ? null : ms(r.until_at), t: ms(r.tick_at), a: ms(r.auto_at), at: Number(r.ord),
});
export async function saveAils(tx: Tx, world: string, char: string, was: readonly AilRow[], now: readonly AilRow[]): Promise<void> {
  const keep = new Set(now.map((r) => r.ail));
  const gone = was.filter((r) => !keep.has(r.ail)).map((r) => r.ail);
  if (gone.length) await tx`delete from app.w_char_ails where character_id = ${char} and ail_id = any(${gone})`;
  for (const r of now) {
    const o = was.find((x) => x.ail === r.ail);
    if (o && JSON.stringify(o) === JSON.stringify(r)) continue;
    await tx`
      insert into app.w_char_ails (world_id, character_id, ail_id, n, left_n, until_at, tick_at, auto_at, ord)
      values (${world}, ${char}, ${r.ail}, ${r.n}, ${r.left}, ${r.until === null ? null : new Date(r.until)}, ${new Date(r.t)}, ${new Date(r.a)}, ${r.at})
      on conflict (character_id, ail_id) do update set n = excluded.n, left_n = excluded.left_n, until_at = excluded.until_at, tick_at = excluded.tick_at, auto_at = excluded.auto_at, ord = excluded.ord`;
  }
}

/** 플레이 화면을 열 때 캐릭터마다 얹을 상태이상 — 보이는 것과, 걸려 있는 동안의 효과 줄(스탯을 셈하는 데만 쓰고 화면에는 상태이상 한 줄로 나와요). 서버 그대로 읽어요(걸린 줄의 표는 내려가서 못 읽는 표) */
export async function ailFaces(tx: Tx, world: string, now: Date): Promise<Record<string, { ails: NonNullable<CharFace["ails"]>; fx: FxRow[] }>> {
  const rows = (await tx`
    select a.*, c.name, c.stats, c.traits, s.hp, s.pol, s.men from app.w_char_ails a join app.w_characters c on c.id = a.character_id left join app.w_char_state s on s.character_id = c.id
     where a.world_id = ${world} and c.state = 'ok' and c.owner_id is not null and c.body <> 'dead' order by a.character_id, a.ord, a.ail_id`) as unknown as Raw[];
  if (!rows.length) return {};
  const [[p], defs, clock] = await Promise.all([
    tx`select rules from app.w_world_private where world_id = ${world}` as unknown as Promise<Raw[]>,
    tx`select id, name, kind, data, hidden from app.w_list_items where world_id = ${world} and kind in ('ailment', 'gauge') order by ord, name, id` as unknown as Promise<Raw[]>,
    readClock(tx, world, now),
  ]);
  const raw = (p?.rules ?? {}) as Raw;
  if (!readSys(raw.sys).ailment) return {};
  const rules = readRules(raw);
  const list = ailDefs(defs.filter((d) => d.kind === "ailment"));
  const kit = {
    rules, item: () => undefined, method: () => "use", now: now.getTime(), roll: (n: number, m: number) => Math.round((n * (m + 1)) / 2), id: () => "face", battle: false, ails: ailKit(list, true, seenOf(raw, rules, list)),
    live: { gauges: defs.filter((d) => d.kind === "gauge").map((d) => ({ id: d.id as string, n: d.name as string })), petOn: false, ...clock },
  } as unknown as Kit;
  const by = new Map<string, Raw[]>();
  for (const x of rows) by.set(x.character_id as string, [...(by.get(x.character_id as string) ?? []), x]);
  return Object.fromEntries([...by].map(([id, own]) => {
    const x = own[0]!;
    const s: Sheet = {
      id, name: x.name as string, alive: true, stats: statsOf(x.stats, rules), traits: traitsOf(x.traits, rules), bars: x.hp === null ? bars0(rules) : { hp: Number(x.hp), pol: Number(x.pol), men: Number(x.men) },
      money: 0, bag: [], fx: [], held: {}, claims: [], ails: own.map(ailRow),
    };
    return [id, { ails: ailViews(s, kit, rules), fx: ailRows(s, kit) }];
  }));
}
