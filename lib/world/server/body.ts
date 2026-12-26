import "server-only";
import type { Tx } from "@/lib/server/db";
import { bodyViews } from "../bag";
import { statsOf, traitsOf } from "../char";
import { bodyRows, madUse, mutUse, reachUse } from "../engine/body";
import type { EffectWorld } from "../engine/valid";
import type { FxRow, Kit, MindKit, Sheet } from "../engine/types";
import { bars0 } from "../engine/sheet";
import { readLists } from "../items";
import { BARS } from "../keys";
import { REACH } from "../limits";
import { readMad, readReach, type MadSet } from "../minds";
import { readSys } from "../rollRules";
import { readRules, type CharRules } from "../rules";
import type { CharFace } from "../types";
import { madsIn, metIn, mutOf } from "../mindRows";
import { ailDefs, seenOf } from "./ails";
import type { Raw } from "./common";
import { readClock } from "./lively";

/** 변이 · 광기 · 수치 도달의 DB 쪽(W8-②-나 · D11-W8-2) — 목록 읽기 · 캐릭터 상태 표의 네 칸 · 플레이 화면의 겉. 셈은 engine/body.ts가 알아요 */

/** 목록의 `madness` · `threshold` 줄(목록의 차례) → 엔진이 쓰는 묶음. 숨긴 증상은 새로 안 뽑히고 이미 나온 사람은 끝까지 */
export function mindKit(rows: readonly Raw[], rules: Pick<CharRules, "bars">, set: MadSet, on: boolean, seen: EffectWorld): MindKit {
  const mads = rows.filter((r) => r.kind === "madness").map((r) => readMad(r.id as string, r.name as string, r.data, r.hidden === true)).filter((d) => d.n).map((d) => madUse(d, seen));
  const by = new Map(mads.map((d) => [d.id, d]));
  const reach = rows.filter((r) => r.kind === "threshold" && r.hidden !== true).slice(0, REACH.max).flatMap((r) => { const d = readReach(r.id as string, r.data); return d ? [reachUse(d, seen)] : []; });
  return { on, set, mads: mads.filter((d) => !d.hidden), get: (id) => by.get(id), reach, mut: mutUse(rules.bars, seen) };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** 적을 네 칸(bars_at은 지금 막대와 다를 때만) */
export const bodyCols = (s: Sheet) => ({ mut: s.mut ?? null, mads: s.mads ?? [], met: s.met ?? [], at: s.chk && !BARS.every((k) => s.chk![k] === s.bars[k]) ? s.chk : null });
export const bodyMoved = (a: Sheet, b: Sheet): boolean => !same(bodyCols(a), bodyCols(b));

/** 지금부터 다시 세요 — 광기 증상의 실제 시간(시스템을 다시 켬 · 백업). mut = 변이의 유예도(백업을 들여놓은 때만 — 다른 시스템을 켰다고 유예가 늘면 안 돼요) */
export async function restartBody(tx: Tx, world: string, flow: number, mut: boolean): Promise<void> {
  const rows = (await tx`select character_id, mut, mads from app.w_char_state where world_id = ${world} and (mut is not null or mads <> '[]'::jsonb) order by character_id`) as unknown as Raw[];
  for (const r of rows) {
    const m = mutOf(r.mut);
    const next = mut && m ? { ...m, from: flow, until: flow + (m.until - m.from) } : m;
    const mads = madsIn(r.mads).map((x) => (x.until === null ? { ...x, from: flow } : { ...x, from: flow, until: flow + (x.until - x.from) }));
    await tx`update app.w_char_state set mut = ${next ? tx.json(next as never) : null}, mads = ${tx.json(mads as never)} where character_id = ${r.character_id as string}`;
  }
}
/** 실제 시간이 다 된 광기 증상이 있는 캐릭터(누가 세계를 열 때 — lively.ts의 tickWorld) */
export async function madDueIn(tx: Tx, world: string, flow: number): Promise<string[]> {
  const rows = (await tx`
    select s.character_id as id, s.mads from app.w_char_state s join app.w_characters c on c.id = s.character_id
     where s.world_id = ${world} and s.mads <> '[]'::jsonb and c.state = 'ok' and c.owner_id is not null and c.body <> 'dead' order by 1`) as unknown as Raw[];
  return rows.filter((r) => madsIn(r.mads).some((x) => x.until !== null && x.until <= flow)).map((r) => r.id as string);
}

/** 플레이 화면을 열 때 캐릭터마다 얹을 것 — 변이 · 광기 증상(보이는 것)과 그동안의 효과 줄(스탯을 셈하는 데만). 서버 그대로 읽어요(상태 표는 내려가서 못 읽는 표) */
export async function bodyFaces(tx: Tx, world: string, now: Date): Promise<Record<string, Pick<CharFace, "mut" | "mads"> & { fx: FxRow[] }>> {
  const rows = (await tx`
    select c.id, c.name, c.stats, c.traits, s.hp, s.pol, s.men, s.mut, s.mads, s.met from app.w_characters c join app.w_char_state s on s.character_id = c.id
     where c.world_id = ${world} and c.state = 'ok' and c.owner_id is not null and c.body <> 'dead' and (s.mut is not null or s.mads <> '[]'::jsonb or s.met <> '[]'::jsonb) order by c.id`) as unknown as Raw[];
  if (!rows.length) return {};
  const [[p], defs, clock] = await Promise.all([
    tx`select rules from app.w_world_private where world_id = ${world}` as unknown as Promise<Raw[]>,
    tx`select id, name, kind, data, hidden from app.w_list_items where world_id = ${world} and kind in ('madness', 'threshold', 'ailment', 'gauge') order by ord, name, id` as unknown as Promise<Raw[]>,
    readClock(tx, world, now),
  ]);
  const raw = (p?.rules ?? {}) as Raw;
  const rules = readRules(raw);
  const kit = {
    rules, item: () => undefined, method: () => "use", now: now.getTime(), roll: (n: number, m: number) => Math.round((n * (m + 1)) / 2), id: () => "face", battle: false,
    mind: mindKit(defs, rules, readLists(raw.lists).madness, readSys(raw.sys).madness, seenOf(raw, rules, ailDefs(defs.filter((d) => d.kind === "ailment")))),
    live: { gauges: defs.filter((d) => d.kind === "gauge").map((d) => ({ id: d.id as string, n: d.name as string })), petOn: false, ...clock },
  } as unknown as Kit;
  return Object.fromEntries(rows.map((x) => {
    const s: Sheet = {
      id: x.id as string, name: x.name as string, alive: true, stats: statsOf(x.stats, rules), traits: traitsOf(x.traits, rules), bars: x.hp === null ? bars0(rules) : { hp: Number(x.hp), pol: Number(x.pol), men: Number(x.men) },
      money: 0, bag: [], fx: [], held: {}, claims: [], mut: mutOf(x.mut), mads: madsIn(x.mads), met: metIn(x.met),
    };
    return [s.id, { ...bodyViews(s, kit, rules), fx: bodyRows(s, kit) }];
  }));
}
