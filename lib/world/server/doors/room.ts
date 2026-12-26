import "server-only";
import { defineDoor, invalid } from "@/lib/server/door";
import type { Tx } from "@/lib/server/db";
import { isIdLike, newId } from "@/lib/server/ids";
import { gmSide, worldCan } from "../../can";
import { ROOM_MODES, type RoomMode } from "../../keys";
import { ROOM_LIMITS } from "../../limits";
import { lineText } from "../../text-clean";
import { PT } from "../../textPlay";
import { done, isFail, lockWorld, onceDoor, refuse, stop, type Raw } from "../common";
import { arriveBy, ringDue } from "../letters";
import { cut, sendRoomNews } from "../live";
import { sysLine } from "../lines";
import { dropRoomNotes } from "../roomNotes";
import { voidWaits } from "../asks";
import { voidRuns, voidTimers } from "../board";
import { huntLater, regroupLater } from "../regroup";
import { lockRoom, namesOf, type RoomLock } from "../rooms";
import { placeSet, seerFor, type PlaceSet } from "../places";
import { whereIs } from "../where";
import { lockInOrder } from "../once";
import { saveSheets, loadSheets } from "../sheet";
import { boundElsewhere } from "../board";
import { moveCheck, payCost, type ActCtx, type PlaceDef } from "../../engine/places";
import { ACT_SYS } from "../../engine/acts";
import { tzFit } from "../../day";
import { hourOn, placeEffects, placeOn } from "../../engine/placeFx";
import { TT } from "../../textTime";
import { endOf, stunned } from "../../engine/sheet";
import { turnOver } from "../../engine/lively";
import type { Sheet } from "../../engine/types";
import { moveFail } from "./place";
import { addLine } from "../lines";
import type { DoorCtx } from "@/lib/server/door";
import type { Fail } from "@/lib/data/types";

/**
 * 대화방 만들기 · 관리의 문(W2-① · D6a 10-2 · 6-1). 관리 = 만든 사람 · GM 쪽(GM이 만든 방은 GM 쪽만 — can의 room.manage).
 * 방의 일은 모두 방 안에 시스템 줄로 남아요(방을 읽을 수 있는 사람만 봐요).
 */

/** 번호 목록 — 겹친 것은 하나로. 모양이 틀리거나 한 방의 끝보다 많으면 null */
function idList(raw: unknown): string[] | null {
  if (!Array.isArray(raw) || raw.length > ROOM_LIMITS.chars || !raw.every(isIdLike)) return null;
  return [...new Set(raw as string[])];
}
type Cand = { id: string; name: string; owner: string };
/** 방에 넣을 수 있는 캐릭터인가: 이 세계의 승인된 · 살아 있는 · 주인이 있는 캐릭터. 하나라도 아니면 null. 답은 받은 차례 그대로 */
async function candidates(tx: Tx, world: string, ids: readonly string[]): Promise<Cand[] | null> {
  if (!ids.length) return [];
  const rows = (await tx`
    select id, name, owner_id from app.w_characters
     where id = any(${ids as string[]}) and world_id = ${world} and state = 'ok' and owner_id is not null and body <> 'dead' order by id for share`) as unknown as Raw[];
  const by = new Map(rows.map((r) => [r.id as string, { id: r.id as string, name: r.name as string, owner: r.owner_id as string }]));
  return by.size === ids.length ? ids.map((id) => by.get(id)!) : null;
}
async function putChars(tx: Tx, room: string, chars: readonly Cand[], at: Date): Promise<void> {
  // 넣은 차례가 그대로 남게 1ms씩 뒤로(얼굴 줄의 차례)
  for (const [i, c] of chars.entries())
    await tx`insert into app.w_room_chars (room_id, character_id, added_at) values (${room}, ${c.id}, ${new Date(at.getTime() + i)}::timestamptz) on conflict do nothing`;
}
const openRooms = async (tx: Tx, world: string): Promise<number> =>
  Number(((await tx`select count(*)::int as n from app.w_rooms where world_id = ${world} and done_at is null`) as unknown as Raw[])[0]!.n);

export const w_room_make = defineDoor<{ world: unknown; name: string; mode: RoomMode; hidden: boolean; chars: string[]; place: string | null; key: unknown }, { id: string }>({
  name: "w_room_make",
  mode: "write",
  open: "signed_in",
  input: (args) => {
    const r = (args[1] && typeof args[1] === "object" ? args[1] : {}) as Raw;
    const name = lineText(r.name, ROOM_LIMITS.name);
    const mode = ROOM_MODES.find((m) => m === r.mode);
    const chars = idList(r.chars);
    // 장소(W5-①) — 안 적으면 내 캐릭터가 있는 장소(GM 쪽은 처음 장소)
    const place = r.place === undefined || r.place === null ? null : isIdLike(r.place) ? (r.place as string) : undefined;
    if (!name || !mode || !chars || typeof r.hidden !== "boolean" || place === undefined)
      return { ok: false, fail: invalid(...(name ? [] : ["name"]), ...(mode && typeof r.hidden === "boolean" ? [] : ["mode"]), ...(chars ? [] : ["chars"]), ...(place === undefined ? ["place"] : [])) };
    return { ok: true, value: { world: args[0], name, mode, hidden: mode === "members" && r.hidden, chars, place, key: args[2] } };
  },
  run: async (ctx, input) =>
    onceDoor<{ id: string }>(ctx, "w_room_make", input.key, async () => {
      const { tx, viewer: v } = ctx;
      const w = await lockWorld(ctx, input.world); // 방 수를 세니까 세계 줄을 잠가요
      if (isFail(w)) return w;
      const gm = gmSide(w.t.seat);
      const [mine] = (await tx`select count(*)::int as n from app.w_characters where world_id = ${w.id} and owner_id = ${v.id} and state = 'ok' and body <> 'dead'`) as unknown as Raw[];
      const can = worldCan(v, "room.create", { ...w.t, alive: Number(mine!.n) });
      if (can.result !== "ok") return w.t.status === "done" && (gm || w.t.joined) ? stop("world_done") : refuse(can);
      const chars = await candidates(tx, w.id, input.chars);
      if (!chars) return invalid("chars");
      const me = chars.find((c) => c.owner === v.id);
      if (!gm && !me) return invalid("mine");
      if ((await openRooms(tx, w.id)) >= ROOM_LIMITS.open) return stop("rooms_full");
      // 장소(W5-① · D11 9-2 · 2장 ⑦ · Y2 · Y68): 장소가 있는 세계면 새 방은 늘 어느 장소에 있어요.
      // 참여자는 내 캐릭터가 지금 있는 장소에만 · 넣는 캐릭터 모두 그 장소에 있어야(다른 장소의 남의 캐릭터 = 막힘) · GM 쪽은 어디든(검사 없이)
      const set = await placeSet(tx, w.id);
      let place: string | null = null;
      if (set.list.length) {
        const at = await whereIs(tx, w.id, chars.map((c) => c.id), set);
        const start = set.by.has(set.map.start) ? set.map.start : set.list[0]!.id;
        place = input.place ?? (gm ? start : at.get(me!.id)?.place ?? start);
        if (!set.by.has(place)) return gm ? invalid("place") : stop("no_place");
        if (!gm) {
          if (chars.some((c) => c.owner === v.id && at.get(c.id)?.place !== place)) return stop("no_place");
          if (chars.some((c) => c.owner !== v.id && at.get(c.id)?.place !== place)) return stop("other_place");
        }
      }
      const id = newId();
      await tx`
        insert into app.w_rooms (id, world_id, name, made_by, by_gm, mode, hidden, place_id, created_at)
        values (${id}, ${w.id}, ${input.name}, ${v.id}, ${gm}, ${input.mode}, ${input.hidden}, ${place}, ${ctx.now}::timestamptz)`;
      await putChars(tx, id, chars, ctx.now);
      if (place) {
        // 방이 그 장소에 왔어요(첫 방문 기록 — 이미 있던 곳이라 지문은 안 띄워요) · 넣은 캐릭터의 지금 있는 방
        await tx`insert into app.w_room_marks (room_id, world_id, visited, updated_at) values (${id}, ${w.id}, ${[place]}, ${ctx.now}::timestamptz) on conflict (room_id) do nothing`;
        await tx`update app.w_char_state set at_room = ${id} where character_id = any(${chars.map((c) => c.id)})`;
      }
      const L = PT.line;
      await sysLine(tx, id, ctx.now, L.made(gm ? "GM" : me!.name, L.modeName[input.hidden ? "hidden" : input.mode], chars.length));
      return done({ id });
    }),
});

/** 방을 잠그고 관리해도 되나까지 */
const manage = (v: Parameters<typeof worldCan>[0], r: RoomLock) => worldCan(v, "room.manage", { ...r.w.t, made: r.made, by_gm: r.by_gm });

export const w_room_name = defineDoor<{ room: unknown; name: string; key: unknown }, { done: true }>({
  name: "w_room_name",
  mode: "write",
  open: "signed_in",
  input: (args) => {
    const name = lineText(args[1], ROOM_LIMITS.name);
    return name ? { ok: true, value: { room: args[0], name, key: args[2] } } : { ok: false, fail: invalid("name") };
  },
  run: async (ctx, input) =>
    onceDoor<{ done: true }>(ctx, "w_room_name", input.key, async () => {
      const r = await lockRoom(ctx, input.room);
      if (isFail(r)) return r;
      const can = manage(ctx.viewer, r);
      if (can.result !== "ok") return refuse(can);
      await ctx.tx`update app.w_rooms set name = ${input.name} where id = ${r.id}`;
      await sendRoomNews(ctx.tx, { room: r.id });
      return done({ done: true });
    }),
});

/** 참여자 넣고 빼기 — 들어간 · 나간 사람을 한 줄씩 남겨요. 이미 든 사람을 넣거나 없는 사람을 빼는 것은 그냥 지나가요(두 사람이 같이 눌러도) */
export const w_room_chars = defineDoor<{ room: unknown; add: string[]; remove: string[]; key: unknown }, { n: number }>({
  name: "w_room_chars",
  mode: "write",
  open: "signed_in",
  input: (args) => {
    const r = (args[1] && typeof args[1] === "object" ? args[1] : {}) as Raw;
    const [add, remove] = [idList(r.add ?? []), idList(r.remove ?? [])];
    if (!add || !remove || !(add.length + remove.length) || add.some((x) => remove.includes(x))) return { ok: false, fail: invalid("chars") };
    return { ok: true, value: { room: args[0], add, remove, key: args[2] } };
  },
  run: async (ctx, input) =>
    onceDoor<{ n: number }>(ctx, "w_room_chars", input.key, async () => {
      const { tx, viewer: v, now } = ctx;
      const r = await lockRoom(ctx, input.room);
      if (isFail(r)) return r;
      const can = manage(v, r);
      if (can.result !== "ok") return refuse(can);
      if (r.done) return stop("room_done");
      const add = await candidates(tx, r.w.id, input.add.filter((id) => !r.chars.some((c) => c.id === id)));
      if (!add) return invalid("chars");
      const out = r.chars.filter((c) => input.remove.includes(c.id));
      const left = r.chars.filter((c) => !input.remove.includes(c.id));
      if (left.length + add.length > ROOM_LIMITS.chars) return invalid("too_many");
      // 만든 참여자는 자기 방에서 자기를 다 뺄 수 없어요 — 비공개 방이면 만든 사람이 못 들어가는 방이 돼요
      if (!gmSide(r.w.t.seat) && ![...left, ...add].some((c) => c.owner === v.id)) return invalid("mine");
      if (out.length) {
        // 빠진 캐릭터가 이 방에 걸어 둔 · 받은 교환은 저절로 취소돼요(잠긴 물건이 남지 않게 — W3-②)
        await voidWaits(tx, { room: r.id, chars: out.map((c) => c.id) }, now);
        await voidRuns(tx, { room: r.id, chars: out.map((c) => c.id) }, now); // 누른 캐릭터가 빠지면 그 방의 진행은 결과 없이 끝나요(W4-①)
        await tx`delete from app.w_room_chars where room_id = ${r.id} and character_id = any(${out.map((c) => c.id)})`;
        await dropRoomNotes(tx, [r.id], out.flatMap((c) => c.owner ?? []));
        await cut(tx, { room: r.id }); // 빠진 사람의 옛 출입증으로는 이 뒤의 글이 안 와요(Y26)
        await sysLine(tx, r.id, now, PT.line.out(namesOf(out.map((c) => c.name))));
      }
      // 장소가 있는 방(W5-① · D11 9-2 · 2장 ②): 같은 장소의 캐릭터는 그대로 · 다른 장소의 내 캐릭터는 혼자 이동하는 것과 같은 검사 · 비용 · 1턴 ·
      // 다른 장소의 남의 캐릭터는 막힘(Y68) · GM 쪽이 넣으면 검사 없이(손댄 기록)
      const came = r.place && add.length ? await joinPlace(ctx, r, add) : { ok: true as const, far: [] as string[] };
      if (!came.ok) return came.fail;
      if (add.length) {
        await putChars(tx, r.id, add, now);
        await sysLine(tx, r.id, now, PT.line.in(namesOf(add.map((c) => c.name))));
        if (came.far.length && gmSide(r.w.t.seat))
          await tx`insert into app.w_gm_log (id, world_id, at, actor_id, what, data) values (${newId()}, ${r.w.id}, ${now}::timestamptz, ${v.id}, 'room_add', ${tx.json({ room: r.id, chars: came.far } as never)})`;
        if (came.text) await addLine(tx, r.id, now, { kind: "acct", by: "acct", name: (r.w.row.sys_name as string) || "", text: came.text, card: { v: 1, rich: [{ t: came.text }] } });
        if (came.ok && came.fx) await sysLine(tx, r.id, now, came.fx);
        if (r.place) await tx`update app.w_char_state set at_room = ${r.id} where character_id = any(${add.map((c) => c.id)})`;
        await sendRoomNews(tx, { room: r.id });
      }
      if (came.far.length && !gmSide(r.w.t.seat)) huntLater(ctx, r.id); // 다른 장소에서 들어온 사람이 있으면 추적자를 굴려요(GM 쪽이 넣은 것은 턴이 아니라서 안 굴림 — W8-②-가)
      if (out.length || add.length) regroupLater(ctx, [r.id]); // 기다리던 판정 · 투표를 지금 있는 사람으로 바로 다시 세요
      return done({ n: left.length + add.length });
    }),
});

/** 완료 · 다시 열기 — 이미 그 상태면 그대로(두 사람이 같이 눌러도 줄은 하나) */
export const w_room_done = defineDoor<{ room: unknown; done: boolean; key: unknown }, { done: true }>({
  name: "w_room_done",
  mode: "write",
  open: "signed_in",
  input: (args) => (typeof args[1] === "boolean" ? { ok: true, value: { room: args[0], done: args[1], key: args[2] } } : { ok: false, fail: invalid("done") }),
  run: async (ctx, input) =>
    onceDoor<{ done: true }>(ctx, "w_room_done", input.key, async () => {
      const { tx, now } = ctx;
      const r = await lockRoom(ctx, input.room);
      if (isFail(r)) return r;
      const can = manage(ctx.viewer, r);
      if (can.result !== "ok") return refuse(can);
      if (r.done === input.done) return done({ done: true });
      if (!input.done && (await openRooms(tx, r.w.id)) >= ROOM_LIMITS.open) return stop("rooms_full");
      if (input.done) await voidWaits(tx, { room: r.id }, now); // 완료한 방에서는 교환을 끝낼 수 없어서 저절로 취소돼요(W3-②)
      if (input.done) await voidRuns(tx, { room: r.id }, now); // 완료한 방의 진행도 결과 없이 끝나요(W4-①)
      if (input.done) await voidTimers(tx, { room: r.id }, now); // 제한시간도 — 그 방 캐릭터가 다른 방에서 계속 묶이지 않게(D11-review-4 3장 ⑥)
      await tx`update app.w_rooms set done_at = ${input.done ? now : null}::timestamptz where id = ${r.id}`;
      if (input.done && (await arriveBy(tx, { rooms: [r.id] }, now))) await ringDue(ctx, r.w.id); // 이 방의 다음 시간대를 기다리던 편지는 바로 도착해요(W7-③)
      if (!input.done) await cut(tx, { room: r.id }); // 닫혀 있던 동안 나간 사람의 출입증이 남아 있지 않게
      await sysLine(tx, r.id, now, input.done ? PT.line.done : PT.line.reopened);
      await sendRoomNews(tx, { room: r.id });
      return done({ done: true });
    }),
});

/**
 * 장소가 있는 방에 캐릭터 넣기(W5-① · D11 9-2 · D11-W5-1 2장 ② (다)) — far = 다른 장소에서 온 캐릭터 · text = 들어갈 때 지문(매번 나오는 장소만 — 방은 이미 그 장소에 와 있어서)
 * 내 캐릭터가 다른 장소에서 오면: 보임 · 해금 · 연결 · 들어가는 조건(그 캐릭터 혼자) · 비용 · 다른 방에 묶임 · 행동 못 함(이동)을 보고, 통과하면 비용을 내고 1턴.
 */
async function joinPlace(ctx: DoorCtx, r: RoomLock, add: readonly Cand[]): Promise<{ ok: true; far: string[]; text?: string; fx?: string } | { ok: false; fail: Fail }> {
  const { tx, viewer: v, now } = ctx;
  const set = await placeSet(tx, r.w.id);
  const to = set.by.get(r.place!);
  if (!to) return { ok: true, far: [] };
  const at = await whereIs(tx, r.w.id, add.map((c) => c.id), set);
  const far = add.filter((c) => at.get(c.id)?.place !== to.id);
  const gm = gmSide(r.w.t.seat);
  const text = to.when === "every" && to.text ? { text: to.text } : {};
  if (!far.length) return { ok: true, far: [], ...text };
  if (!gm && far.some((c) => c.owner !== v.id)) return { ok: false, fail: stop("other_place") };
  await lockInOrder(tx, { chars: far.map((c) => c.id) });
  const items = to.cost.rows.filter((x) => x.k === "item").map((x) => x.x);
  const l = await loadSheets(tx, r.w.id, far.map((c) => c.id), now, items);
  const after = new Map<string, Sheet>(l.now);
  // 행동 횟수 비용(W5-③-가) — 그 종류의 시스템이 켜진 세계에서만
  const act: ActCtx = { kit: l.w.kit, on: (k) => set.sys[ACT_SYS[k]] === true };
  if (!gm) {
    // 다른 장소에서 온 내 캐릭터 = 혼자 이동하는 것과 같은 검사 · 비용 · 1턴(GM 쪽이 넣으면 검사 없이 — 손댄 기록)
    const seer = await seerFor(tx, r.w.id, far.map((c) => c.id), [r.id], now);
    for (const c of far) {
      const s = l.now.get(c.id);
      if (!s) return { ok: false, fail: stop("char_dead") };
      if (await boundElsewhere(tx, c.id, r.id, now)) return { ok: false, fail: stop("char_busy") };
      if (stunned(s, "move", l.w.kit)) return { ok: false, fail: stop("char_stun") };
      const got = moveCheck({ from: at.get(c.id)?.place ?? null, to, links: set.links, linkOnly: !set.sys.map || set.map.linkOnly, look: { chars: [s], cond: (x) => seer.cond(x, r.id, r.chars.length + 1, to.id) }, movers: [s], by: set.by, act });
      if (!got.ok) return { ok: false, fail: moveFail(got) };
      after.set(c.id, endOf(turnOver(payCost(to, s, act), l.w.kit), "move"));
    }
  }
  // 장소 효과 "들어올 때 한 번"(W5-③-가 · 들어온 캐릭터마다) · "실제 N시간마다"는 지금부터 세요
  // 들어온 뒤의 자리로 셈해요(조건 "시간대 · 장소")
  const dr = l.w.dayRules;
  Object.assign(l.w.kit, { where: new Map(far.map((c) => [c.id, { tz: dr.tzOn ? tzFit(dr, r.tz) : null, place: to.id }])) });
  const { list } = placeEffects(to, l.w.kit, "enter");
  const texts: string[] = [];
  for (const c of far) {
    const s = after.get(c.id);
    if (!s || !s.alive) continue;
    const got = list.length ? placeOn(to, list, s, l.w.kit) : { s, text: "" };
    after.set(c.id, hourOn(to, got.s, l.w.kit, false).s);
    if (got.text) texts.push(got.text);
  }
  await saveSheets(tx, r.w.id, l.before, after, now);
  return { ok: true, far: far.map((c) => c.id), ...text, ...(texts.length ? { fx: TT.fxLine(to.name, texts.join(" · ")) } : {}) };
}
export type { PlaceDef, PlaceSet };
