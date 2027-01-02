import "server-only";
import type { Tx } from "@/lib/server/db";
import type { DoorCtx } from "@/lib/server/door";
import { walk, type Block } from "../engine/blocks";
import { DT } from "../textDex";
import { PLT } from "../textPlace";
import { type Raw } from "./common";
import { openByFlag } from "./dex";
import { addLine } from "./lines";
import { lockedRooms } from "./locked";
import { lookFrom, placesById, seerFor } from "./places";

/**
 * 해금 알림 줄(W5-② · 시안 10-13 `unlockB1` "새 장소가 지도에 나타났어요: ○○" · D11-W5-1 6장 9번 · D11-W5-2 6장 2번).
 *
 * - 해금 플래그가 **새로 켜진** 순간 · 그 장소가 **그 방의 캐릭터에게 이제 보이는 방**에 한 줄(지도 탭이 "그 방의 캐릭터 가운데 하나라도"로 보이니 같은 셈 — Y72).
 * - 세계 범위 플래그면 그 세계의 열린 방 모두(문이 그 흐름을 보고 열린 방을 모두 먼저 잠가요 — needsNotice) · 방 범위면 그 방 · 캐릭터 범위면 그 일이 일어난 방.
 * - 잠근 방에만 적어요(lockedRooms). 이미 켜져 있었으면 줄이 없어요.
 */

/** 세계 범위 해금 플래그(어느 장소의 해금 플래그이면서 범위가 세계) · 장소 → 그 해금 플래그(효과 "장소 열기"가 가리키는 곳) */
export type WorldUnlocks = { flags: Set<string>; places: Map<string, string> };
export async function worldUnlocks(tx: Tx, world: string): Promise<WorldUnlocks> {
  const rows = (await tx`
    select p.id, p.data ->> 'unlock_flag' as f from app.w_places p join app.w_flag_defs d on d.id = (p.data ->> 'unlock_flag')
     where p.world_id = ${world} and (p.data ->> 'unlock') = 'flag' and d.scope = 'world'`) as unknown as Raw[];
  return { flags: new Set(rows.map((r) => r.f as string)), places: new Map(rows.map((r) => [r.id as string, r.f as string])) };
}
/** 그 흐름이 세계 범위 해금 플래그를 켤 수 있나 — [플래그 · 켜기] · [효과: 플래그 켜기 · 장소 열기] */
export function opensWorldPlace(list: readonly Block[], u: WorldUnlocks): boolean {
  if (!u.flags.size) return false;
  let hit = false;
  walk(list, (b) => {
    if (b.t === "flag" && b.v.on && u.flags.has(b.v.name)) hit = true;
    if (b.t === "effect")
      for (const e of b.v.list) {
        const x = e as { k?: unknown; pick?: unknown };
        if (typeof x.pick !== "string") continue;
        if ((x.k === "flag_on" && u.flags.has(x.pick)) || (x.k === "place_open" && u.places.has(x.pick))) hit = true;
      }
  });
  return hit;
}

/**
 * 새로 켜진 해금 플래그의 알림 줄을 적어요. before = 실을 때 켜져 있던 열쇠(세계 = 플래그 / 잠근 방 = 플래그@r / 캐릭터 = 플래그@캐릭터)
 * out = 이 요청이 켜고 끈 것(플래그@r = 흐름이 지금 있는 방 · 플래그@r:방 = 흐름이 떠나기 전 방) · room = 흐름이 지금 있는 방 · from = 잠근 방
 */
export async function unlockLines(ctx: DoorCtx, world: string, before: ReadonlySet<string>, out: ReadonlyMap<string, boolean>, room: string, from: string): Promise<void> {
  const { tx, now } = ctx;
  const turned: { flag: string; rooms: string[] | "world" }[] = [];
  for (const [k, on] of out) {
    if (!on) continue;
    const [flag, at] = k.split("@") as [string, string | undefined];
    if (at === undefined) {
      if (!before.has(flag)) turned.push({ flag, rooms: "world" });
    } else if (at === "r") {
      if (!(room === from && before.has(k))) turned.push({ flag, rooms: [room] });
    } else if (at.startsWith("r:")) {
      if (!(at.slice(2) === from && before.has(`${flag}@r`))) turned.push({ flag, rooms: [at.slice(2)] });
    } else if (!before.has(k)) turned.push({ flag, rooms: [room] });
  }
  if (!turned.length) return;
  const flags = [...new Set(turned.map((t) => t.flag))];
  const rows = (await tx`select id from app.w_places where world_id = ${world} and (data ->> 'unlock') = 'flag' and (data ->> 'unlock_flag') = any(${flags}::text[]) order by ord, id`) as unknown as Raw[];
  if (!rows.length) return;
  const by = await placesById(tx, world, rows.map((r) => r.id as string));
  const locked = lockedRooms(ctx);
  const open = ((await tx`select id from app.w_rooms where world_id = ${world} and done_at is null and deleted_at is null order by id`) as unknown as Raw[]).map((r) => r.id as string);
  // 방마다 든 사람 · 장소 · 보는 눈을 한 번에 읽어요(방 30개면 방마다 읽던 물음이 수백 번 — 큰 세계 재기에서 찾음 · 12-20)
  const want = [...new Set(turned.flatMap((t) => (t.rooms === "world" ? open : t.rooms).filter((r) => locked.has(r) && open.includes(r))))];
  if (!want.length) return;
  const rc = (await tx`
    select rc.room_id, c.id from app.w_room_chars rc join app.w_characters c on c.id = rc.character_id
     where rc.room_id = any(${want}) and c.owner_id is not null and c.body <> 'dead' order by rc.room_id, c.id`) as unknown as Raw[];
  const charsOf = new Map<string, string[]>();
  for (const x of rc) charsOf.set(x.room_id as string, [...(charsOf.get(x.room_id as string) ?? []), x.id as string]);
  const placeOf = new Map(((await tx`select id, place_id from app.w_rooms where id = any(${want})`) as unknown as Raw[]).map((x) => [x.id as string, (x.place_id as string | null) ?? null]));
  const seer = await seerFor(tx, world, rc.map((x) => x.id as string), want, now);
  const said = new Set<string>();
  for (const t of turned) {
    const places = rows.map((r) => by.get(r.id as string)!).filter((p) => p && p.unlock === "flag" && p.unlockFlag === t.flag);
    const targets = (t.rooms === "world" ? open : t.rooms).filter((r) => locked.has(r) && open.includes(r));
    for (const r of targets) {
      const chars = charsOf.get(r) ?? [];
      if (!chars.length) continue;
      for (const p of places) {
        const key = `${r}:${p.id}`;
        if (said.has(key)) continue;
        if (lookFrom(seer, p, chars, r, chars.length, placeOf.get(r) ?? null, false, by) !== "yes") continue;
        said.add(key);
        await addLine(tx, r, now, { kind: "sys", by: null, text: PLT.line.unlock(p.name) });
      }
    }
  }
}

/**
 * 쓰는 아이템의 장소 열기 · 플래그 켜기(W5-② · D11-W5-2 6장 5번) — 범위대로: 세계 = 세계에 하나 · 방 = 쓴 방 · 캐릭터 = 효과의 대상.
 * 처음부터 열린 장소 · 없는 장소 · 목록에 없는 플래그는 건너뛰어요(Y73). 새로 켜진 해금 플래그는 알림 줄.
 */
export async function itemFlags(ctx: DoorCtx, world: string, room: string, uses: readonly { k: "place_open" | "flag_on"; pick: string; who: readonly string[] }[]): Promise<void> {
  const { tx, now } = ctx;
  const out = new Map<string, boolean>();
  for (const u of uses) {
    let flag = u.pick;
    if (u.k === "place_open") {
      const [p] = (await tx`select data ->> 'unlock' as un, data ->> 'unlock_flag' as f from app.w_places where id = ${u.pick} and world_id = ${world}`) as unknown as Raw[];
      if (!p || p.un !== "flag" || !p.f) continue;
      flag = p.f as string;
    }
    const [d] = (await tx`select scope from app.w_flag_defs where id = ${flag} and world_id = ${world}`) as unknown as Raw[];
    if (!d) continue;
    if (d.scope === "world") out.set(flag, true);
    else if (d.scope === "room") out.set(`${flag}@r`, true);
    else for (const c of u.who) out.set(`${flag}@${c}`, true);
  }
  if (!out.size) return;
  const flags = [...new Set([...out.keys()].map((k) => k.split("@")[0]!))];
  const vals = (await tx`
    select flag_id, room_id, character_id from app.w_flag_values
     where world_id = ${world} and flag_id = any(${flags}::text[]) and (room_id is null or room_id = ${room})`) as unknown as Raw[];
  const before = new Set(vals.map((v) => (v.room_id ? `${v.flag_id}@r` : v.character_id ? `${v.flag_id}@${v.character_id}` : (v.flag_id as string))));
  for (const k of [...out.keys()].sort()) {
    const [flag, at] = k.split("@") as [string, string | undefined];
    await tx`
      insert into app.w_flag_values (world_id, flag_id, room_id, character_id, at)
      values (${world}, ${flag}, ${at === "r" ? room : null}, ${at && at !== "r" ? at : null}, ${now}::timestamptz)
      on conflict (flag_id, coalesce(room_id, ''), coalesce(character_id, '')) do nothing`;
  }
  // 이 플래그로 공개되는 비밀 핸드아웃(W10-①-가)
  for (const n of await openByFlag(tx, world, room, out)) await addLine(tx, room, now, { kind: "sys", by: null, text: DT.line.flag(n) });
  await unlockLines(ctx, world, before, out, room, room);
}
