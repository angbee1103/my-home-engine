import "server-only";
import type { Tx } from "@/lib/server/db";
import { readEntry } from "../engine/blocks";
import { cutPlace, type DexOut } from "../engine/dex";
import { readDayRules } from "../day";
import type { DexSpot, InfoDef } from "../engine/types";
import { readInfos } from "../kit/make";
import { DEX } from "../limits";
import type { GrowthView } from "../types";
import type { Raw } from "./common";

/** 도감 · 받은 핸드아웃의 표(W10-①-가 · 0057)를 읽고 적는 곳 — 셈은 engine/dex.ts */

/** 아는 정보 · 받은 핸드아웃의 열쇠(engine/dex.ts handKey와 같은 모양) */
export const handsOf = (tx: Tx, chars: readonly string[]) => tx`
  select character_id, 'info:' || ref_id as k from app.w_dex where character_id = any(${[...chars]}) and kind = 'info'
  union all
  select character_id, 'handout:' || handout_id from app.w_handouts where character_id = any(${[...chars]})`;

/** [얻기 · 정보] 블록의 번호 → 그 정보 — 그 번호가 적힌 진입만 읽어요(덜 채운 진입은 빼고) */
export async function infoDefs(tx: Tx, world: string, blocks: readonly string[]): Promise<Map<string, InfoDef>> {
  const want = blocks.map((b) => `"${b}"`);
  const rows = (await tx`
    select id, data from app.w_entries e
     where world_id = ${world} and data ->> 'draft' is distinct from 'true' and exists (select 1 from unnest(${want}::text[]) q where position(q in e.data::text) > 0)`) as unknown as Raw[];
  const need = new Set(blocks);
  return new Map(rows.flatMap((r) => readInfos(readEntry({ id: r.id as string, place_id: null, name: "x", kind: "act", ord: 0, rev: 1, data: r.data }).blocks)).filter(([id]) => need.has(id)));
}

/** 그 캐릭터에게 그 플래그가 켜져 있나 — 세계의 것 · 그 방의 것 · 그 캐릭터의 것(h = 받은 핸드아웃의 줄 · f = 플래그) */
const flagOn = (tx: Tx, room: string | null) => tx`exists (
  select 1 from app.w_flag_values v where v.flag_id = l.data ->> 'flag' and v.world_id = l.world_id
     and ((v.room_id is null and v.character_id is null) or v.character_id = c.id ${room ? tx`or v.room_id = ${room}` : tx``}))`;

/** 그 방의 장소 이름 · 세계의 일차(일차 표시를 끈 세계는 0) */
export async function spotOf(tx: Tx, world: string, room: string): Promise<DexSpot> {
  const [r] = (await tx`
    select (select p.name from app.w_rooms r join app.w_places p on p.id = r.place_id where r.id = ${room}) as p,
           (select w.rules from app.w_world_private w where w.world_id = ${world}) as rules, coalesce((select s.day from app.w_world_state s where s.world_id = ${world}), 1) as d`) as unknown as Raw[];
  return { p: (r?.p as string | null) ?? "", d: readDayRules((r?.rules ?? {}) as Raw).dayOn ? Number(r?.d ?? 1) : 0 };
}

/**
 * 도감에 적을 것들을 적어요 — 정보(제목이 같으면 처음 것 그대로) · 만난 적과 추적자(물리친 수는 더해요) · 받은 핸드아웃(플래그가 이미 켜져 있으면 공개된 채로).
 * room = 지금 이 방(방 범위 플래그를 볼 때)
 */
export async function saveDex(tx: Tx, world: string, list: readonly DexOut[], now: Date, room: string | null): Promise<void> {
  if (!list.length) return;
  // 가방의 물건을 써서 얻은 것은 판(Board)이 없어서 얻은 곳을 몰라요 — 이 방의 장소와 세계의 일차로
  if (room && list.some((x) => !x.at.p && !x.at.d)) {
    const at = await spotOf(tx, world, room);
    list = list.map((x) => (x.at.p || x.at.d ? x : { ...x, at }));
  }
  const foes = new Map<string, Extract<DexOut, { n: number }>>();
  for (const x of list) {
    if (x.k === "info")
      await tx`
        insert into app.w_dex (world_id, character_id, kind, ref_id, place, day, data, at) values (${world}, ${x.char}, 'info', ${x.id}, ${cutPlace(x.at.p)}, ${x.at.d}, ${tx.json({ t: x.t, b: x.b })}, ${now}::timestamptz)
        on conflict (character_id, kind, ref_id) do nothing`;
    else if (x.k === "handout")
      await tx`
        insert into app.w_handouts (world_id, character_id, handout_id, open, place, day, at)
        select ${world}, c.id, l.id, l.data ->> 'open' = 'flag' and ${flagOn(tx, room)}, ${cutPlace(x.at.p)}, ${x.at.d}, ${now}::timestamptz
          from app.w_characters c join app.w_list_items l on l.world_id = c.world_id and l.id = ${x.id} and l.kind = 'handout' where c.id = ${x.char} and c.world_id = ${world}
        on conflict (character_id, handout_id) do nothing`;
    else {
      const k = `${x.char} ${x.k} ${x.id}`;
      const was = foes.get(k);
      foes.set(k, was ? { ...was, n: was.n + x.n } : x);
    }
  }
  for (const x of foes.values())
    await tx`
      insert into app.w_dex (world_id, character_id, kind, ref_id, n, place, day, at) values (${world}, ${x.char}, ${x.k}, ${x.id}, ${x.n}, ${cutPlace(x.at.p)}, ${x.at.d}, ${now}::timestamptz)
      on conflict (character_id, kind, ref_id) do update set n = least(1000000, app.w_dex.n + excluded.n)`;
}

/**
 * 방금 켜진 플래그로 공개되는 비밀 핸드아웃(공개 방법 "플래그가 켜지면") — 이미 받은 사람이 있는 것만. 한 번 공개되면 플래그를 꺼도 그대로예요.
 * 세계의 플래그 = 받은 것 모두 · 방의 플래그 = 그 방에 든 캐릭터가 받은 것 · 캐릭터의 플래그 = 그 캐릭터가 받은 것. 돌려주는 것 = 새로 공개된 핸드아웃의 이름들(대화방의 줄로)
 */
export async function openByFlag(tx: Tx, world: string, room: string, flags: ReadonlyMap<string, boolean>): Promise<string[]> {
  const names = new Map<string, string>();
  for (const [key, on] of [...flags].sort(([a], [b]) => (a < b ? -1 : 1))) {
    if (!on) continue;
    const [flag, at] = key.split("@") as [string, string | undefined];
    const inRoom = at === "r" ? room : at?.startsWith("r:") ? at.slice(2) : null;
    const rows = (await tx`
      update app.w_handouts h set open = true from app.w_list_items l
       where l.id = h.handout_id and h.world_id = ${world} and l.world_id = ${world} and not h.open and l.data ->> 'open' = 'flag' and l.data ->> 'flag' = ${flag}
         ${inRoom !== null ? tx`and h.character_id in (select character_id from app.w_room_chars where room_id = ${inRoom})` : at ? tx`and h.character_id = ${at}` : tx``}
      returning l.id, l.name, l.hidden`) as unknown as Raw[];
    for (const r of rows) if (r.hidden !== true) names.set(r.id as string, r.name as string);
  }
  return [...names.values()];
}

/* ── 배울 곳(28 문서 8-7) ── */

/** 적어 둘 모습 하나 — n 이름 · a 쓰는 훈련 횟수 · by MPC의 이름 · u 오르는 것 · c 값(교육) */
export type Learned = { ref: string; place: string; n: string; a?: number; by?: string; u?: string; c?: string };
/** 이 캐릭터가 그 자리에서 본 훈련 · 교육 — 전에 본 것이면 마지막으로 본 모습으로(지난번 결과 `r`은 그대로). 너무 많으면 가장 오래된 것부터 빼요 */
export async function seeLearn(tx: Tx, world: string, char: string, kind: "train" | "edu", list: readonly Learned[], day: number, now: Date): Promise<void> {
  for (const x of list)
    await tx`
      insert into app.w_dex (world_id, character_id, kind, ref_id, place, day, data, at)
      values (${world}, ${char}, ${kind}, ${x.ref}, ${cutPlace(x.place)}, ${day}, ${tx.json({ n: x.n, ...(x.a ? { a: x.a } : {}), ...(x.by ? { by: x.by } : {}), ...(x.u ? { u: x.u } : {}), ...(x.c ? { c: x.c } : {}) })}, ${now}::timestamptz)
      on conflict (character_id, kind, ref_id) do update set place = excluded.place, data = (app.w_dex.data - 'a' - 'by' - 'u' - 'c') || excluded.data, at = excluded.at`;
  if (list.length)
    await tx`
      delete from app.w_dex where character_id = ${char} and kind in ('train', 'edu') and (kind, ref_id) in (
        select kind, ref_id from app.w_dex where character_id = ${char} and kind in ('train', 'edu') order by at desc, ref_id offset ${DEX.learn})`;
}
const str = (x: unknown): string => (typeof x === "string" ? x : "");
export function learnOf(r: Raw): GrowthView["learn"][number] {
  const d = (r.data ?? {}) as Raw;
  const edu = r.kind === "edu";
  return { k: edu ? "edu" : "train", place: r.place as string, by: str(d.by), name: str(d.n), n: edu ? 1 : Number(d.a) || 1, up: edu ? str(d.u) : str(d.r), price: str(d.c) };
}
