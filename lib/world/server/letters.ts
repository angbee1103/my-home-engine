import "server-only";
import { kindsOf } from "../alarms";
import type { DoorCtx } from "@/lib/server/door";
import type { Db, Tx } from "@/lib/server/db";
import { newId } from "@/lib/server/ids";
import { addNotes } from "@/lib/server/notify/make";
import { queuePush } from "@/lib/server/push/send";
import type { LetterOut } from "../engine/happen";
import type { GrowOut } from "../engine/run";
import type { Parcel } from "../engine/trade";
import { GROWTH, PRESENCE, WAKE } from "../limits";
import { cutText } from "../text-clean";
import type { Raw } from "./common";
import { sendTo } from "./live";
import { dueBattles } from "./battle";
import { tickPets } from "./lively";

/**
 * 편지 · 훈련 기록을 적는 안쪽 일과 **끝난 것의 알림**(W7-③ · D11-W7-3 3장 · 4장).
 *
 * - 도착하는 순간에 하는 일은 하나뿐이에요: `noted`를 한 번만 켜고(둘이 동시에 봐도 하나만 — R37) → 받는 캐릭터의 화면에 "새로 받기" 신호 → 종 · 기기 알림.
 *   누가 부르나: 편지를 보낸 문(바로 도착) · 시간대가 바뀐 문 · 세계를 연 화면(w_due) · 1분 예약(lib/world/server/wake.ts). 모두 이 파일의 noteDue 하나예요.
 * - 알림 줄에는 세계 번호와 수뿐(보낸 이 · 제목 · 무엇이 끝났는지 0 — Y133).
 * - 잠금: 방 · 캐릭터를 잠근 **뒤에** 불러요("그 밖"의 표 — D11 6장).
 */

/** 새 편지 한 통(보내는 문 · 블록 · 퀘스트가 같이 써요) — arrive null = room의 시간대가 바뀌기를 기다려요 */
export type NewLetter = { id: string; world: string; kind: "char" | "mpc" | "quest" | "sys"; from: string | null; fromName: string; to: string; title: string; body: string; item: Parcel | null; arrive: number | null; room: string; day: number };
export async function addLetter(tx: Tx, l: NewLetter, now: Date): Promise<void> {
  await tx`
    insert into app.w_letters (id, world_id, from_kind, from_char, from_name, to_char, title, body, item_id, grade, n, left_n, sent_at, day, arrive_at, wait_room)
    values (${l.id}, ${l.world}, ${l.kind}, ${l.from}, ${cutText(l.fromName, 60)}, ${l.to}, ${cutText(l.title, 60)}, ${cutText(l.body, 2000)}, ${l.item?.item ?? null}, ${l.item?.grade ?? null}, ${l.item?.n ?? null}, ${l.item?.left ?? null},
            ${now}::timestamptz, ${l.day}, ${l.arrive === null ? null : new Date(l.arrive)}, ${l.arrive === null ? l.room : null})`;
}

/** 판이 내놓은 편지 · 훈련과 교육의 기록을 적어요(saveBoard가 불러요). 답 = 바로 도착한 편지가 있나 */
export async function saveLetters(tx: Tx, world: string, x: { letters: readonly LetterOut[]; grow: readonly GrowOut[]; day: number; room: string }, now: Date): Promise<boolean> {
  for (const l of x.letters)
    await addLetter(tx, { id: l.id, world, kind: l.kind, from: null, fromName: l.from, to: l.to, title: l.title, body: l.body, item: l.item ? { ...l.item, grade: null, left: null } : null, arrive: l.arrive, room: x.room, day: x.day }, now);
  for (const g of x.grow) {
    await tx`
      insert into app.w_growth_log (id, world_id, character_id, at, day, kind, name, res, cost)
      values (${newId()}, ${world}, ${g.char}, ${now}::timestamptz, ${x.day}, ${g.k}, ${cutText(g.name, 60)}, ${cutText(g.res, 300)}, ${cutText(g.cost, 120)})`;
    await tx`delete from app.w_growth_log where character_id = ${g.char} and id in (select id from app.w_growth_log where character_id = ${g.char} order by at desc, id desc offset ${GROWTH.log})`;
    // 배울 곳(W10-①-가)의 "지난번 결과"
    await tx`update app.w_dex set data = data || ${tx.json({ r: cutText(g.res, 300) })} where character_id = ${g.char} and kind = ${g.k} and ref_id = ${g.ref}`;
  }
  return x.letters.some((l) => l.arrive <= now.getTime());
}

/** 다음 시간대를 기다리던 편지가 도착해요 — 그 방의 시간대가 바뀜 · 일차가 넘어감(세계) · 방이 완료되거나 지워짐 · 세계 완결. 답 = 도착한 것이 있나 */
export async function arriveBy(tx: Tx, at: { rooms: readonly string[] } | { world: string }, now: Date): Promise<boolean> {
  const rows = await tx`
    update app.w_letters set arrive_at = ${now}::timestamptz, wait_room = null
     where arrive_at is null and ${"world" in at ? tx`world_id = ${at.world}` : tx`wait_room = any(${[...at.rooms]})`} returning id`;
  return rows.length > 0;
}

/** 받는 캐릭터의 화면에 "새로 받기" 신호 — 그 캐릭터만 듣는 채널로(방의 다른 사람은 편지가 온 줄도 몰라요) · 내용 0 */
async function letterNews(tx: Tx, chars: readonly string[]): Promise<void> {
  if (!chars.length) return;
  const rows = (await tx`
    select r.rt_key, rc.character_id from app.w_room_chars rc join app.w_rooms r on r.id = rc.room_id
     where rc.character_id = any(${[...chars]}) and r.done_at is null and r.deleted_at is null order by r.id, rc.character_id`) as unknown as Raw[];
  for (const r of rows) await sendTo(tx, `w:${r.rt_key as string}:c:${r.character_id as string}`, "room", {});
}

type Sum = { owner: string; world: string; done: number; hand: number; pet: number; fight: number };
/**
 * 그 세계들에서 그때까지 끝난 것(제작 · 수확 · 도착한 편지) 가운데 아직 안 알린 것을 한 번에 집어 표시하고, 캐릭터의 주인에게 알려요.
 * 알릴 수 없는 세계(완결 · 지움 · 꺼진 시스템)의 것은 그대로 둬요(DB의 w_due_worlds와 같은 뜻 — 다르면 1분 예약이 영영 불러요).
 * skip = 이 일을 한 사람(자기에게는 안 가요). 답 = 알림을 받은 사람들(기기 알림은 부르는 쪽이)
 */
export async function noteDue(tx: Tx, worlds: readonly string[], now: Date, skip: string | null): Promise<string[]> {
  const ring: string[] = [];
  for (const world of [...new Set(worlds)].sort()) {
    const [w] = (await tx`
      select coalesce(p.rules -> 'sys' -> 'letter', 'true'::jsonb) <> 'false'::jsonb as letter, coalesce(p.rules -> 'sys' -> 'craft', 'true'::jsonb) <> 'false'::jsonb as craft,
             coalesce(p.rules -> 'sys' -> 'farm', 'true'::jsonb) <> 'false'::jsonb as farm, p.rules -> 'sys' -> 'pet' = 'true'::jsonb as pet, w.status
        from app.w_worlds w join app.w_world_private p on p.world_id = w.id
       where w.id = ${world} and w.deleted_at is null and w.status in ('live', 'rest')`) as unknown as Raw[];
    if (!w) continue;
    // 다른 화면 · 예약이 같은 줄을 집고 있으면 건너뛰어요(그쪽이 알려요 — R37)
    const pick = async (table: "app.w_crafting" | "app.w_farm_slots") =>
      ((await tx`
        with d as (select id from ${tx(table)} where world_id = ${world} and not noted and ends_at <= ${now}::timestamptz order by id limit ${WAKE.each} for update skip locked)
        update ${tx(table)} t set noted = true from d where t.id = d.id returning t.character_id as char`) as unknown as Raw[]).map((r) => r.char as string);
    const done = [...(w.craft ? await pick("app.w_crafting") : []), ...(w.farm ? await pick("app.w_farm_slots") : [])];
    const mail = w.letter
      ? ((await tx`
          with d as (select id from app.w_letters where world_id = ${world} and not noted and arrive_at <= ${now}::timestamptz order by id limit ${WAKE.each} for update skip locked)
          update app.w_letters t set noted = true from d where t.id = d.id returning t.to_char as char`) as unknown as Raw[]).map((r) => r.char as string)
      : [];
    // 펫(W7-④) — 알릴 때가 된 펫의 배고픔을 셈한 뒤, 새로 생긴 일(배고픔 · 떠남)을 한 번만. 끌 수 없는 알림이에요(D11 13-7)
    if (w.pet && w.status === "live") await tickPets(tx, world, now);
    const pets = w.pet
      ? ((await tx`
          with d as (select id from app.w_pets where world_id = ${world} and note is not null order by id limit ${WAKE.each} for update skip locked)
          update app.w_pets t set note = null from d where t.id = d.id returning t.character_id as char`) as unknown as Raw[]).map((r) => r.char as string)
      : [];
    // 전투(W8-①) — 라운드가 끝나기 2분 전, 아직 행동을 안 낸 사람에게
    const fights = await dueBattles(tx, world, now);
    if (!done.length && !mail.length && !pets.length && !fights.length) continue;
    await letterNews(tx, [...new Set(mail)]);
    // 받는 사람: 주인이 있는 캐릭터 — 사망했으면 제작 · 수확은 안 가고 편지는 가요(읽을 수 있어서). 지금 그 세계를 보고 있는 사람은 딱지로 봐요
    const rows = (await tx`
      select c.id, c.owner_id, c.body, p.kinds, (select rules -> 'al' from app.w_world_private where world_id = ${world}) as al, coalesce(p.here_room in (select id from app.w_rooms where world_id = ${world}) and p.here_at > ${new Date(now.getTime() - PRESENCE.keepSec * 1000)}::timestamptz, false) as here
        from app.w_characters c left join app.w_prefs p on p.world_id = ${world} and p.member_id = c.owner_id
       where c.id = any(${[...new Set([...done, ...mail, ...pets, ...fights])]}) and c.state = 'ok' and c.owner_id is not null order by c.owner_id, c.id`) as unknown as Raw[];
    const sums = new Map<string, Sum>();
    for (const c of rows) {
      const owner = c.owner_id as string;
      if (owner === skip || c.here === true) continue;
      const kinds = kindsOf(c.al, c.kinds);
      const s = sums.get(owner) ?? { owner, world, done: 0, hand: 0, pet: 0, fight: 0 };
      if (kinds.w_done && c.body !== "dead") s.done += done.filter((x) => x === c.id).length;
      if (kinds.w_hand) s.hand += mail.filter((x) => x === c.id).length;
      if (kinds.w_battle && c.body !== "dead") s.fight += fights.filter((x) => x === c.id).length;
      s.pet += pets.filter((x) => x === c.id).length;
      sums.set(owner, s);
    }
    for (const s of [...sums.values()].sort((a, b) => (a.owner < b.owner ? -1 : 1)))
      for (const [kind, n] of [["w_done", s.done], ["w_hand", s.hand], ["w_pet", s.pet], ["w_battle", Math.min(1, s.fight)]] as const)
        if (n > 0) ring.push(...(await addNotes(tx, [s.owner], { kind, ref_kind: "world", ref_id: world, group_key: `${kind}:${world}`, actor_id: null, count: n }, now)));
  }
  return [...new Set(ring)];
}
/** 문 안에서 — 알리고 기기 알림까지 차례에 넣어요 */
export async function ringDue(ctx: DoorCtx, world: string): Promise<void> {
  const ring = await noteDue(ctx.tx, [world], ctx.now, ctx.viewer.id);
  if (ring.length) queuePush(ctx, ring);
}
/** 1분 예약이 볼 세계들 — 끝났는데 아직 안 알린 것이 있는 곳 */
export const dueWorlds = async (tx: Tx | Db, now: Date): Promise<string[]> => ((await (tx as Tx)`select id from app.w_due_worlds(${now}::timestamptz, ${WAKE.worlds}) as id`) as unknown as Raw[]).map((r) => r.id as string);

/**
 * 캐릭터가 놀이 상태를 잃을 때(세계에서 나감) — 아직 **오는 중이던** 편지의 물건은 보낸 사람에게 돌아가요(〈받을 것〉에 · 반쯤 쓴 장비는 남은 횟수 그대로 가방에 — D11-W7-3 6장 4번).
 * 그 캐릭터가 받은 편지는 지우고, 그 캐릭터가 보낸 편지는 받은 사람 것이라 남아요
 */
export async function dropLetters(tx: Tx, ids: readonly string[], now: Date): Promise<void> {
  const list = [...ids];
  const back = (await tx`
    select l.id, l.world_id, l.from_char, l.item_id, l.grade, l.n, l.left_n from app.w_letters l join app.w_characters c on c.id = l.from_char
     where l.to_char = any(${list}) and not l.taken and l.item_id is not null and l.n is not null and (l.arrive_at is null or l.arrive_at > ${now}::timestamptz)
       and c.state = 'ok' and c.owner_id is not null and not (l.from_char = any(${list})) order by l.from_char, l.id`) as unknown as Raw[];
  for (const l of back) {
    if (l.left_n === null)
      await tx`
        insert into app.w_claims (id, world_id, character_id, item_id, grade, n, src, ord, created_at)
        select ${newId()}, ${l.world_id as string}, ${l.from_char as string}, ${l.item_id as string}, ${l.grade as number | null}, ${l.n as number}, 'letter', coalesce(max(ord), 0) + 1, ${now}::timestamptz from app.w_claims where character_id = ${l.from_char as string}`;
    else
      await tx`
        insert into app.w_inventory (id, world_id, character_id, item_id, grade, n, left_n, slot_at, ord)
        select ${newId()}, ${l.world_id as string}, ${l.from_char as string}, ${l.item_id as string}, ${l.grade as number | null}, ${l.n as number}, ${l.left_n as number}, 0, coalesce(max(ord), 0) + 1 from app.w_inventory where character_id = ${l.from_char as string}`;
  }
  await tx`delete from app.w_letters where to_char = any(${list})`;
  await tx`delete from app.w_growth_log where character_id = any(${list})`;
}
