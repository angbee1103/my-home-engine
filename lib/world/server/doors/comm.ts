import "server-only";
import { kindsOf } from "../../alarms";
import { NOT_FOUND, defineDoor, invalid, type DoorCtx } from "@/lib/server/door";
import { addNotes } from "@/lib/server/notify/make";
import { queuePush } from "@/lib/server/push/send";
import { isIdLike } from "@/lib/server/ids";
import type { Tx } from "@/lib/server/db";
import { memberish } from "@/lib/auth/can";
import { gmSide, readRoom } from "../../can";
import type { RoomMode } from "../../keys";
import { commSetOf, type CommSet } from "../../comms";
import { payable } from "../../engine/quest";
import { garble, radioFar, radioKey, radioPay, radioWhy } from "../../engine/radio";
import type { RadioCard } from "../../flowCards";
import { COMM, PRESENCE } from "../../limits";
import { lineText } from "../../text-clean";
import { CMT } from "../../textLetter";
import type { RadioView } from "../../types";
import { done, isFail, onceDoor, stop, type Raw } from "../common";
import { applyKicks } from "../kick";
import { addLine } from "../lines";
import { lockInOrder } from "../once";
import { peekRoom, type RoomLock } from "../rooms";
import { noteLocked } from "../locked";
import { seenRooms } from "../places";
import { loadSheets } from "../sheet";
import { myChar, settle } from "./bag";
import { namesIn, seat } from "./sysDoor";

/**
 * 통신(무전)의 문(W7-③ · 기획서 10장 "통신" · 시안 World-Play `radioRule` `sendRadio` · D11-W7-3 4장 · 6장).
 *
 * - 고를 수 있는 방 = 내가 읽을 수 있는, 안 숨긴 열린 방(지금 방 빼고) — 못 보는 방 · 숨긴 방 · 완료한 방은 이름도 수도 없고, 그 번호로 보내도 없는 방과 같은 답(Y127).
 * - 상대 방의 이름은 그 방이 **누구나 볼 수 있는 방일 때만** 줄에 적어요(참여자만 방 → "비공개 대화방" · 숨긴 방과 아직 안 보이는 장소의 방 → "다른 곳" · Y128).
 * - 지지직이면 받는 방에는 가린 글만 저장하고 보내요. 원래 글은 GM 덧칸에만(Y130).
 * - 묶여 있어도 돼요 · 턴에 안 세요(P14). 두 방을 번호 차례로 같이 잠가요.
 */

const setOf = async (tx: Tx, world: string): Promise<CommSet> => commSetOf(((await tx`select rules from app.w_world_private where world_id = ${world}`) as unknown as Raw[])[0]?.rules);
const usedOf = async (tx: Tx, world: string, char: string, now: Date): Promise<number> => Number(((await tx`select n from app.w_counters where world_id = ${world} and k = ${radioKey(char, now.getTime())}`) as unknown as Raw[])[0]?.n ?? 0);
/** 그 방에 든, 보내는 캐릭터가 아닌 살아 있는 캐릭터의 수 · 그 가운데 수단을 가진 수 */
async function others(tx: Tx, r: RoomLock, me: string, set: CommSet): Promise<{ n: number; have: number }> {
  const ids = r.chars.filter((c) => c.id !== me && c.owner !== null && c.body !== "dead").map((c) => c.id);
  if (set.use !== "item" || !ids.length) return { n: ids.length, have: 0 };
  const [x] = (await tx`select count(distinct character_id)::int as n from app.w_inventory where character_id = any(${ids}) and item_id = ${set.item} and n > 0`) as unknown as Raw[];
  return { n: ids.length, have: Number(x!.n) };
}
/**
 * 무전 창의 방 목록 — 방 하나하나를 보는 문(peekRoom)과 같은 셈을 한 번에: 읽을 수 있는 방(열람 · 내 캐릭터가 든 방) 가운데,
 * 장소가 있으면 그 장소가 보이는 방만(늘 보이고 열린 곳 · 볼 수 있는 곳 · 내 캐릭터가 든 방 · GM 쪽은 모두 — Y127)
 */
async function roomsFor(ctx: DoorCtx, from: RoomLock, me: string, set: CommSet): Promise<RadioView["rooms"]> {
  const { tx, viewer: v, now } = ctx;
  const world = from.w.id;
  const gm = gmSide(from.w.t.seat) && memberish(v);
  const [rows, seen] = await Promise.all([
    tx`
      select r.id, r.name, r.mode, r.place_id, (r.place_id is null or app.w_place_open2(p.data, p.area_id, a.data, a.is_area)) as open,
             exists (select 1 from app.w_room_chars rc join app.w_characters c on c.id = rc.character_id where rc.room_id = r.id and c.owner_id = ${v.id}) as mine,
             (select count(*)::int from app.w_room_chars rc join app.w_characters c on c.id = rc.character_id where rc.room_id = r.id and c.id <> ${me} and c.owner_id is not null and c.body <> 'dead') as n,
             (select count(distinct c.id)::int from app.w_room_chars rc join app.w_characters c on c.id = rc.character_id join app.w_inventory i on i.character_id = c.id
               where rc.room_id = r.id and c.id <> ${me} and c.owner_id is not null and c.body <> 'dead' and i.item_id = ${set.item} and i.n > 0) as have
        from app.w_rooms r left join app.w_places p on p.id = r.place_id left join app.w_places a on a.id = p.area_id
       where r.world_id = ${world} and r.id <> ${from.id} and r.done_at is null and r.deleted_at is null and not r.hidden order by r.last_at desc nulls last, r.id`,
    gm ? Promise.resolve([]) : seenRooms(tx, world, v.id, now),
  ]);
  return (rows as unknown as Raw[])
    .filter((r) => readRoom(v, { ...from.w.t, mode: r.mode as RoomMode, in: r.mine === true }) && (gm || r.mine === true || r.open === true || seen.includes(r.id as string)))
    .map((r) => ({ id: r.id as string, name: r.name as string, far: radioFar(set, (r.place_id as string | null) ?? null, { n: Number(r.n), have: Number(r.have) }) }));
}
/** 무전을 보낼 수 있는 방인가(방 자체 — 닿는지는 따로) */
const openTo = (r: RoomLock, world: string, from: string): boolean => r.w.id === world && r.id !== from && !r.done && !r.hidden;

export const w_radio = defineDoor<{ char: unknown; room: unknown }, RadioView>({
  name: "w_radio",
  mode: "read",
  open: "signed_in",
  // 규칙 묶음 · 가방 · 횟수는 아무도 직접 못 읽는 표라 서버 그대로 읽고, 방은 하나하나 "읽을 수 있나"를 본 것만 줘요(Y127)
  reads: "server",
  input: (args) => ({ ok: true, value: { char: args[0], room: args[1] ?? null } }),
  run: async (ctx, { char, room }) => {
    const { tx, viewer: v, now } = ctx;
    const x = await seat(ctx, char, room, "comm");
    if (isFail(x)) return x;
    // 무전은 자기 캐릭터로만 — 남의 캐릭터의 화폐 · 배터리는 GM에게도 이 창으로는 안 보여요
    const [me] = (await tx`select owner_id from app.w_characters where id = ${x.id}`) as unknown as Raw[];
    if (v.id === null || me?.owner_id !== v.id || !x.room) return NOT_FOUND;
    const world = x.w.world;
    const set = await setOf(tx, world);
    const l = await loadSheets(tx, world, [x.id], now, [set.item, set.bat].filter((y) => y));
    const s = l.now.get(x.id)!;
    const used = set.lim === "day" ? await usedOf(tx, world, x.id, now) : 0;
    const rooms = await roomsFor(ctx, x.room, x.id, set);
    const names = await namesIn(ctx, world, [set.item, set.bat]);
    // 닿는 장소의 이름은 이 사람이 볼 수 있는 방의 장소만(아직 못 본 장소의 이름이 새지 않게)
    const seen = set.use === "place" ? new Set((((await tx`select p.name from app.w_places p where p.id = ${x.place ?? ""} and p.id = any(${set.pl})`) as unknown as Raw[]).map((p) => p.name as string))) : new Set<string>();
    if (set.use === "place")
      for (const p of (await tx`
        select p.name from app.w_places p left join app.w_places a on a.id = p.area_id
         where p.world_id = ${world} and p.id = any(${set.pl}) and app.w_place_open2(p.data, p.area_id, a.data, a.is_area)
           and coalesce(p.data ->> 'draft', a.data ->> 'draft', '') <> 'true' order by p.ord, p.id`) as unknown as Raw[])
        seen.add(p.name as string);
    const { pl: _pl, ...rest } = set;
    void _pl;
    return done({
      char: { id: x.id, name: x.name }, can: x.can, set: rest, names: { item: names.get(set.item) ?? "", bat: names.get(set.bat) ?? "", places: [...seen] }, coin: x.w.lists.coin,
      why: radioWhy(set, s, x.place, used, l.w.kit), used, have: set.lim === "coin" ? s.money : set.lim === "bat" ? payable(s, set.bat, l.w.kit) : 0, rooms,
    });
  },
});

/** 그 방의 이름을 다른 방 사람에게 보여도 되나 — 모두가 볼 수 있는 방(장소까지)일 때만 */
async function nameFor(tx: Tx, r: RoomLock): Promise<Pick<RadioCard, "room" | "kind">> {
  if (r.hidden) return { room: "", kind: "hidden" };
  if (r.mode !== "all") return { room: "", kind: "closed" };
  if (!r.place) return { room: r.name, kind: "open" };
  const [p] = (await tx`select app.w_place_open2(p.data, p.area_id, a.data, a.is_area) as open from app.w_places p left join app.w_places a on a.id = p.area_id where p.id = ${r.place}`) as unknown as Raw[];
  return p?.open === true ? { room: r.name, kind: "open" } : { room: "", kind: "hidden" };
}
const say = (x: Pick<RadioCard, "room" | "kind">): string => (x.kind === "open" ? CMT.line.room(x.room) : x.kind === "closed" ? CMT.line.closed : CMT.line.hidden);

/** 무전 보내기 — 받는 방 · 할 말. 이름 · 가리기 · 값 치르기는 서버가 */
export const w_radio_send = defineDoor<{ room: unknown; char: unknown; to: unknown; text: string; key: unknown }, { done: true }>({
  name: "w_radio_send",
  mode: "write",
  open: "signed_in",
  input: (args) => {
    const text = lineText(args[3], COMM.text);
    return text ? { ok: true, value: { room: args[0], char: args[1], to: args[2], text, key: args[4] } } : { ok: false, fail: invalid("text") };
  },
  run: (ctx, input) =>
    onceDoor<{ done: true }>(ctx, "w_radio_send", input.key, async () => {
      const { tx, now } = ctx;
      if (!isIdLike(input.room) || !isIdLike(input.to)) return NOT_FOUND;
      const [at] = (await tx`select world_id from app.w_rooms where id = ${input.room}`) as unknown as Raw[];
      if (!at) return NOT_FOUND;
      await tx`select 1 from app.w_worlds where id = ${at.world_id as string} for share`;
      // 두 방을 번호 차례로 같이(다른 세계의 방 번호면 잠그지 않아요)
      const pair = ((await tx`select id from app.w_rooms where id = any(${[input.room, input.to]}) and world_id = ${at.world_id as string}`) as unknown as Raw[]).map((r) => r.id as string);
      const got = await lockInOrder(tx, { rooms: pair });
      noteLocked(ctx, got.rooms);
      const r = await peekRoom(ctx, input.room);
      if (isFail(r)) return r;
      const me = await myChar(ctx, r, input.char, "comm.act");
      if (isFail(me)) return me;
      await lockInOrder(tx, { chars: [me.id] });
      const set = await setOf(tx, r.w.id);
      const l = await loadSheets(tx, r.w.id, [me.id], now, [set.item, set.bat].filter((y) => y));
      if (!l.w.sys.comm) return stop("comm_off");
      const to = got.rooms.includes(input.to) ? await peekRoom(ctx, input.to, r.w) : NOT_FOUND;
      if (isFail(to) || !openTo(to, r.w.id, r.id)) return NOT_FOUND;
      const s = l.now.get(me.id)!;
      const why = radioWhy(set, s, r.place, set.lim === "day" ? await usedOf(tx, r.w.id, me.id, now) : 0, l.w.kit);
      if (why) return stop(why);
      const far = radioFar(set, to.place, await others(tx, to, me.id, set));
      if (far) return stop(far);
      if (set.lim === "day")
        await tx`
          insert into app.w_counters (world_id, k, n, room_id, character_id, at) values (${r.w.id}, ${radioKey(me.id, now.getTime())}, 1, null, ${me.id}, ${now}::timestamptz)
          on conflict (world_id, k) do update set n = app.w_counters.n + 1, at = excluded.at`;
      const paid = radioPay(set, s);
      if (paid !== s) await settle(ctx, l, new Map(l.now).set(me.id, paid), me.id);
      const who = { id: me.id, n: s.name };
      const [here, there] = [await nameFor(tx, r), await nameFor(tx, to)];
      const fx = set.fx === "static";
      const heard = fx ? garble(input.text, l.w.kit.roll) : input.text;
      const card = (dir: RadioCard["dir"], x: Pick<RadioCard, "room" | "kind">, text: string): RadioCard => ({ v: 1, t: "radio", dir, who, ...x, text, fx: fx && dir === "in" });
      const line = await addLine(tx, to.id, now, { kind: "radio", by: null, text: `${CMT.line.in(s.name, say(here))} · ${heard}`, card: card("in", here, heard) });
      if (fx) await tx`insert into app.w_message_gm (message_id, world_id, data) values (${line.id}, ${r.w.id}, ${tx.json({ t: "note", entry: "", block: "", text: CMT.line.gm(input.text) } as never)}) on conflict (message_id) do nothing`;
      await addLine(tx, r.id, now, { kind: "radio", by: null, text: `${CMT.line.out(s.name, say(there))} · ${input.text}`, card: card("out", there, input.text) });
      await noteRadio(ctx, to, me.id);
      if (set.lim === "bat") await applyKicks(ctx, r.w.id, [me.id], r.chars.map((c) => c.id)); // 가방의 물건이 줄었어요 — 내보내기(W5-②)
      return done({ done: true as const });
    }),
});

/** 받는 방에 든 캐릭터의 주인에게 알림(`w_hand`) — 그 방을 보고 있거나 음소거했거나 이 종류를 껐으면 0 · 내가 보낸 것은 나에게 0 · 줄에는 세계 번호뿐 */
async function noteRadio(ctx: DoorCtx, r: RoomLock, me: string): Promise<void> {
  const { tx, now, viewer: v } = ctx;
  const ids = [...new Set(r.chars.flatMap((c) => (c.id !== me && c.owner !== null && c.owner !== v.id && c.body !== "dead" ? [c.owner] : [])))];
  if (!ids.length) return;
  const rows = (await tx`
    select m.id, coalesce(p.mutes, '{}') as mutes, p.kinds, (select rules -> 'al' from app.w_world_private where world_id = ${r.w.id}) as al, p.here_room = ${r.id} and p.here_at > ${new Date(now.getTime() - PRESENCE.keepSec * 1000)}::timestamptz as here
      from unnest(${ids}::text[]) as m(id) left join app.w_prefs p on p.world_id = ${r.w.id} and p.member_id = m.id order by m.id`) as unknown as Raw[];
  const want = rows.filter((p) => p.here !== true && !(p.mutes as string[]).includes(r.id) && kindsOf(p.al, p.kinds).w_hand).map((p) => p.id as string);
  const ring = await addNotes(tx, want, { kind: "w_hand", ref_kind: "world", ref_id: r.w.id, group_key: `w_hand:${r.w.id}`, actor_id: null }, now);
  if (ring.length) queuePush(ctx, ring);
}
