import "server-only";
import type { Tx } from "@/lib/server/db";
import type { DoorCtx } from "@/lib/server/door";
import { newId } from "@/lib/server/ids";
import { ROOM_LIMITS } from "../limits";
import { condsOk, kickDest, kickedOut, lookIn, type PlaceDef } from "../engine/places";
import type { Sheet } from "../engine/types";
import { PLT } from "../textPlace";
import { type Raw } from "./common";
import { addLine } from "./lines";
import { cut, sendRoomNews } from "./live";
import { placeSet, seerFor } from "./places";
import { dropRoomNotes } from "./roomNotes";
import { loadSheets } from "./sheet";
import { lockedRooms } from "./locked";
export { noteLocked, lockedRooms } from "./locked";
import { voidWaits } from "./asks";
import { regroupLater } from "./regroup";

/**
 * 장소에서 내보내기(W5-② · D11 9-3 · 2장 ⑧ · D11-W5-2 6장 3번 · 4번).
 *
 * - 내보내기를 켠 장소에서, 그 캐릭터의 **플래그(그 캐릭터만) · 아이템 보유** 조건이 안 맞게 되면 그 장소의 방(여럿이면 전부)에서 빼서
 *   내보낼 곳에 혼자 든 새 방으로(방에 혼자였으면 방째 옮겨요). 셈은 엔진(lib/world/engine/places.ts의 kickedOut · kickDest) 하나예요.
 * - **잠근 방만** 고쳐요. 문이 방을 잠글 때 "이 방에 든 캐릭터가 함께 든, 내보내기를 켠 장소의 다른 열린 방"을 같이 잠가요(lockRun).
 *   잠그지 못한 방 · 그 캐릭터가 진입 · 전투 · 제한시간에 묶여 있으면 미뤄 두고(kick_due) 그 캐릭터의 방을 다음에 잠근 문이 다시 봐요(풀릴 때).
 */

/** 그 캐릭터들이 든, 내보내기를 켠 장소의 열린 방(문이 같이 잠가요). 그런 장소가 없는 세계면 물음 하나로 끝나요 */
export async function kickRoomsFor(tx: Tx, world: string, chars: readonly string[]): Promise<string[]> {
  if (!chars.length) return [];
  const rows = (await tx`
    select distinct r.id from app.w_rooms r
      join app.w_places p on p.id = r.place_id
      join app.w_room_chars rc on rc.room_id = r.id
     where r.world_id = ${world} and r.done_at is null and r.deleted_at is null
       and (p.data ->> 'kick') = 'true' and rc.character_id = any(${[...chars]}::text[])
     order by r.id`) as unknown as Raw[];
  return rows.map((r) => r.id as string);
}

/**
 * 이 요청에서 플래그(그 캐릭터만)가 바뀌었거나 아이템이 줄어든 캐릭터 — 내보내기를 볼 사람(D11 9-3 "언제").
 * 플래그가 **켜진** 것도 봐요(W6-① 장면 10 — 들어가는 조건이 "추방 플래그 꺼져 있음"이면 켜질 때 안 맞게 돼요)
 */
export function changedChars(before: ReadonlyMap<string, Sheet>, after: ReadonlyMap<string, Sheet>, flags: ReadonlyMap<string, boolean>): string[] {
  const out = new Set<string>();
  const total = (s: Sheet) => {
    const m = new Map<string, number>();
    for (const b of s.bag) m.set(b.item, (m.get(b.item) ?? 0) + b.n);
    return m;
  };
  for (const [id, s] of after) {
    const b = before.get(id);
    if (!b || b === s) continue;
    const t0 = total(b);
    const t1 = total(s);
    for (const [item, n] of t0) if ((t1.get(item) ?? 0) < n) out.add(id);
  }
  for (const k of flags.keys()) {
    const at = k.split("@")[1];
    if (at && at !== "r" && !at.startsWith("r:")) out.add(at);
  }
  return [...out];
}

/**
 * 내보내기 — changed = 이 요청에서 바뀐 캐릭터 · room = 잠근 방에 든 캐릭터(미뤄 둔 사람을 다시 봐요).
 * 부르는 쪽이 캐릭터 상태 · 플래그를 다 적은 뒤에 불러요(같은 거래 안).
 */
export async function applyKicks(ctx: DoorCtx, world: string, changed: readonly string[], room: readonly string[] = []): Promise<void> {
  const { tx, now } = ctx;
  const [any] = (await tx`select 1 from app.w_places where world_id = ${world} and (data ->> 'kick') = 'true' limit 1`) as unknown as Raw[];
  const due = room.length ? ((await tx`select character_id from app.w_char_state where kick_due and character_id = any(${[...room]}::text[])`) as unknown as Raw[]).map((r) => r.character_id as string) : [];
  if (!any) {
    if (due.length) await tx`update app.w_char_state set kick_due = false where character_id = any(${due}::text[])`;
    return;
  }
  const cands = [...new Set([...changed, ...due])].sort();
  if (!cands.length) return;
  const set = await placeSet(tx, world);
  const locked = lockedRooms(ctx);
  const [wr] = (await tx`select sys_name from app.w_worlds where id = ${world}`) as unknown as Raw[];
  const sysName = (wr?.sys_name as string | null) || "";
  for (const c of cands) {
    const rooms = (await tx`
      select r.id, r.place_id, r.mode, r.hidden,
             (select count(*)::int from app.w_room_chars x join app.w_characters y on y.id = x.character_id where x.room_id = r.id and y.owner_id is not null and y.body <> 'dead') as n
        from app.w_rooms r join app.w_room_chars rc on rc.room_id = r.id join app.w_places p on p.id = r.place_id
       where r.world_id = ${world} and r.done_at is null and r.deleted_at is null and rc.character_id = ${c} and (p.data ->> 'kick') = 'true'
       order by r.id`) as unknown as Raw[];
    const setDue = (v: boolean) => tx`update app.w_char_state set kick_due = ${v} where character_id = ${c}`;
    if (!rooms.length) {
      if (due.includes(c)) await setDue(false);
      continue;
    }
    // 묶여 있으면(진입 · 전투 · 제한시간 — 어느 방이든) 풀릴 때 다시 봐요
    const bound = (await tx`select 1 from app.w_runs where ${c} = any(bound) limit 1`).length > 0
      || (await tx`select 1 from app.w_timers t join app.w_room_chars rc on rc.room_id = t.room_id where rc.character_id = ${c} and t.ends > ${now}::timestamptz limit 1`).length > 0;
    if (bound) {
      await setDue(true);
      continue;
    }
    const l = await loadSheets(tx, world, [c], now);
    const s = l.now.get(c);
    if (!s || !s.alive) {
      await setDue(false);
      continue;
    }
    const seer = await seerFor(tx, world, [c], rooms.map((r) => r.id as string), now);
    const charFlag = (f: string) => seer.scope(f) === "char";
    const out = rooms.filter((r) => {
      const p = set.by.get(r.place_id as string);
      return !!p && kickedOut(p, seer.cond(s, r.id as string, Number(r.n), p.id), charFlag);
    });
    if (!out.length) {
      await setDue(false);
      continue;
    }
    // 잠그지 못한 방은 미뤄요(다른 요청이 그 방을 쓰는 중일 수 있어요)
    if (out.some((r) => !locked.has(r.id as string))) {
      await setDue(true);
      continue;
    }
    const from = set.by.get(out[0]!.place_id as string)!;
    const enter = (q: PlaceDef) =>
      lookIn(q, set.by, { chars: [s], cond: (x) => seer.cond(x, null, 1, q.id) }) === "yes" &&
      condsOk(q, { chars: [s], cond: (x) => seer.cond(x, null, 1, q.id) }) &&
      !kickedOut(q, seer.cond(s, null, 1, q.id), charFlag);
    const dest = kickDest(from, set.by, set.links, set.map.start, enter);
    const name = s.name;
    let placed: string | null = null;
    for (const r of out) {
      const id = r.id as string;
      const p = set.by.get(r.place_id as string)!;
      if (Number(r.n) <= 1 && dest && placed === null) {
        // 방에 혼자였으면 방째 옮겨요
        await tx`update app.w_rooms set place_id = ${dest.id} where id = ${id}`;
        await addLine(tx, id, now, { kind: "sys", by: null, text: PLT.line.kickRoom(name, p.name, dest.name) });
        const first = await visit(tx, world, id, dest.id, now);
        if (dest.text && (dest.when === "every" || first)) await addLine(tx, id, now, { kind: "acct", by: "acct", name: sysName, text: dest.text, card: { v: 1, rich: [{ t: dest.text }] } });
        await cut(tx, { room: id });
        await sendRoomNews(tx, { room: id });
        placed = id;
        continue;
      }
      await voidWaits(tx, { room: id, chars: [c] }, now);
      await tx`delete from app.w_room_chars where room_id = ${id} and character_id = ${c}`;
      await addLine(tx, id, now, { kind: "sys", by: null, text: PLT.line.kickOut(name, p.name) });
      const owner = l.owner.get(c) ?? null;
      if (owner) await dropRoomNotes(tx, [id], [owner]);
      await cut(tx, { room: id });
      await sendRoomNews(tx, { room: id });
      regroupLater(ctx, [id]); // 그 방이 이 사람을 기다리고 있었으면 바로 다시 세요
    }
    if (placed === null && dest) {
      const [open] = (await tx`select count(*)::int as n from app.w_rooms where world_id = ${world} and done_at is null`) as unknown as Raw[];
      if (Number(open?.n ?? 0) < ROOM_LIMITS.open) {
        const id = newId();
        const r0 = out[0]!;
        await tx`
          insert into app.w_rooms (id, world_id, name, made_by, by_gm, mode, hidden, place_id, tz, created_at)
          values (${id}, ${world}, ${dest.name}, ${l.owner.get(c) ?? null}, false, ${r0.mode as string}, ${r0.mode === "members" && r0.hidden === true}, ${dest.id},
                  coalesce((select tz from app.w_rooms where id = ${r0.id as string}), 0), ${now}::timestamptz)`;
        await tx`insert into app.w_room_chars (room_id, character_id, added_at) values (${id}, ${c}, ${now}::timestamptz) on conflict do nothing`;
        await addLine(tx, id, now, { kind: "sys", by: null, text: PLT.line.kickIn(name, dest.name) });
        await visit(tx, world, id, dest.id, now);
        if (dest.text) await addLine(tx, id, now, { kind: "acct", by: "acct", name: sysName, text: dest.text, card: { v: 1, rich: [{ t: dest.text }] } });
        await sendRoomNews(tx, { room: id });
        placed = id;
      } else await addLine(tx, out[0]!.id as string, now, { kind: "sys", by: null, text: PLT.line.kickFull(name), scope: "gm" });
    }
    await tx`update app.w_char_state set at_room = ${placed}, kick_due = false where character_id = ${c}`;
  }
}

/** 방이 와 본 장소에 더해요 — 처음 왔으면 true */
async function visit(tx: Tx, world: string, room: string, place: string, now: Date): Promise<boolean> {
  const [mk] = (await tx`select visited from app.w_room_marks where room_id = ${room}`) as unknown as Raw[];
  const first = !((mk?.visited as string[] | undefined) ?? []).includes(place);
  await tx`
    insert into app.w_room_marks (room_id, world_id, visited, updated_at) values (${room}, ${world}, ${[place]}, ${now}::timestamptz)
    on conflict (room_id) do update set visited = (select coalesce(array_agg(distinct x), '{}') from unnest(app.w_room_marks.visited || excluded.visited) x), updated_at = excluded.updated_at`;
  return first;
}

