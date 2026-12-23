import "server-only";
import type { Fail } from "@/lib/data/types";
import type { Tx } from "@/lib/server/db";
import { NOT_FOUND, defineDoor, invalid, type DoorCtx } from "@/lib/server/door";
import { isIdLike, newId } from "@/lib/server/ids";
import { worldCan } from "../../can";
import { freeOf } from "../../engine/bag";
import { moveFree } from "../../engine/quest";
import { pick, put, type Parcel } from "../../engine/trade";
import type { CharBody } from "../../keys";
import { arriveOf, letterSetOf, type LetterSet } from "../../letters";
import { LETTER, TRADE } from "../../limits";
import { bodyText, lineText } from "../../text-clean";
import type { BagDone, LetterFace, LetterSent, LettersView } from "../../types";
import { boundElsewhere } from "../board";
import { done, iso, isFail, onceDoor, peekWorld, refuse, stop, type Raw } from "../common";
import { applyKicks } from "../kick";
import { addLetter, ringDue } from "../letters";
import { lockInOrder } from "../once";
import { lockRoom } from "../rooms";
import { loadSheets, type Loaded } from "../sheet";
import { myChar, settle } from "./bag";
import { seat } from "./sysDoor";

/**
 * 편지의 문(W7-③ · 기획서 10장 "편지" · 시안 World-Sys `sxMailV` `sxCmpV` · D11-W7-3 3장).
 *
 * - 보는 사람 = 받는 캐릭터의 주인(**도착한 것만** — 오는 중인 편지는 있는지도 안 알려요 · Y122) · 보낸 캐릭터의 주인 · GM 쪽. 그 밖에는 없는 캐릭터와 같은 답(P7).
 *   보낸 사람에게는 읽었는지 · 받았는지를 안 보내요(D11-W7-3 6장 5번).
 * - 보내기: 누구에게 · 제목 · 내용 · 가방 줄과 개수 · (보내는 사람이 정하는 세계만) 때. 보낸 이 · 도착하는 때는 서버가 정해요(Y126).
 *   물건은 보내는 순간 가방에서 빠져 편지에 담겨요 — 주기 · 교환과 같은 검사(주고받기 끔 · 퀘스트와 교환이 잠근 것 · 장착 중 — Y9 · Y124 · R36).
 * - 다른 방의 진행에 묶여 있어도 글은 보내요(P14) · 물건은 못 붙여요. 무전 · 편지는 턴에 안 세요.
 */

const setOf = async (tx: Tx, world: string): Promise<LetterSet> => letterSetOf(((await tx`select rules from app.w_world_private where world_id = ${world}`) as unknown as Raw[])[0]?.rules);
const kindOf = (k: unknown): LetterFace["kind"] => (k === "char" || k === "mpc" ? k : "quest");

export const w_letters = defineDoor<{ char: unknown; room: unknown }, LettersView>({
  name: "w_letters",
  mode: "read",
  open: "signed_in",
  // 편지 표는 아무도 직접 못 읽는 표라 서버 그대로 읽고, 그 캐릭터의 주인 · GM 쪽에게 겉만 골라 줘요(P7 · Y122)
  reads: "server",
  input: (args) => ({ ok: true, value: { char: args[0], room: args[1] ?? null } }),
  run: async (ctx, { char, room }) => {
    const { tx, viewer: v, now } = ctx;
    const x = await seat(ctx, char, room, "letter");
    if (isFail(x)) return x;
    const world = x.w.world;
    const [set, own, inRows, outRows, people, busy] = await Promise.all([
      setOf(tx, world),
      tx`select owner_id, body from app.w_characters where id = ${x.id}`,
      tx`
        select l.*, i.name as item_name from app.w_letters l left join app.w_list_items i on i.id = l.item_id
         where l.to_char = ${x.id} order by coalesce(l.arrive_at, l.sent_at) desc, l.id desc limit ${LETTER.list}`,
      tx`
        select l.*, i.name as item_name, c.name as to_name from app.w_letters l join app.w_characters c on c.id = l.to_char left join app.w_list_items i on i.id = l.item_id
         where l.from_char = ${x.id} order by l.sent_at desc, l.id desc limit ${LETTER.list}`,
      tx`select id, name, body from app.w_characters where world_id = ${world} and state = 'ok' and owner_id is not null and id <> ${x.id} order by name, id`,
      x.room ? boundElsewhere(tx, x.id, x.room.id, now) : Promise.resolve(false),
    ]);
    const me = (own as unknown as Raw[])[0]!;
    const mine = v.id !== null && me.owner_id === v.id;
    const face = (r: Raw, side: "in" | "out"): LetterFace => {
      const came = r.arrive_at !== null && (r.arrive_at as Date).getTime() <= now.getTime();
      return {
        id: r.id as string, who: (side === "in" ? r.from_name : r.to_name) as string, kind: side === "in" ? kindOf(r.from_kind) : "char", title: r.title as string, body: r.body as string, at: iso(r.sent_at), came,
        arrive: r.arrive_at === null ? null : iso(r.arrive_at), read: side === "in" ? r.read_at !== null : null, item: r.item_id && r.item_name && r.n !== null ? { n: r.item_name as string, c: Number(r.n) } : null, taken: side === "in" ? r.taken === true : null,
      };
    };
    // 오는 중인 편지는 GM이 **남의** 캐릭터를 볼 때만 — 내 캐릭터에게 오는 것은 GM이어도 미리 안 알려요
    const inbox = (inRows as unknown as Raw[]).map((r) => face(r, "in")).filter((l) => l.came || !mine);
    return done({
      char: { id: x.id, name: x.name }, mine, can: x.can, busy, dead: me.body === "dead", set, tzOn: x.w.dayRules.tzOn, inbox, sent: (outRows as unknown as Raw[]).map((r) => face(r, "out")),
      to: mine ? (people as unknown as Raw[]).map((p) => ({ id: p.id as string, n: p.name as string, dead: p.body === "dead" })) : [],
      bag: mine && set.att
        ? x.s.bag.filter((b) => b.slot === null).sort((a, b) => a.ord - b.ord).flatMap((b) => {
            const it = x.w.kit.item(b.item);
            const c = it?.give ? Math.min(freeOf(x.s, b.id), moveFree(x.s, b.id, x.w.kit)) : 0;
            return it && c > 0 ? [{ row: b.id, n: it.n, c }] : [];
          })
        : [],
    });
  },
});

type Send = { room: unknown; char: unknown; to: unknown; title: string; body: string; row: string | null; n: number; at: number | null; key: unknown };
/** 편지 보내기 — at = 도착할 때("보내는 사람이 정함"인 세계에서만 봐요 · 없으면 바로) */
export const w_letter_send = defineDoor<Send, LetterSent>({
  name: "w_letter_send",
  mode: "write",
  open: "signed_in",
  input: (args) => {
    const o = (args[2] && typeof args[2] === "object" && !Array.isArray(args[2]) ? args[2] : {}) as Raw;
    const title = lineText(o.title, LETTER.title);
    const body = bodyText(o.body, LETTER.body);
    const row = o.row ?? null;
    const n = o.n ?? 1;
    const at = o.at === null || o.at === undefined ? null : typeof o.at === "string" && o.at.length <= 40 ? Date.parse(o.at) : NaN;
    const bad = [...(title ? [] : ["title"]), ...(body ? [] : ["body"]), ...(row === null || isIdLike(row) ? [] : ["row"]), ...(typeof n === "number" && Number.isInteger(n) && n >= TRADE.count.min && n <= TRADE.count.max ? [] : ["n"]), ...(at !== null && Number.isNaN(at) ? ["at"] : [])];
    if (bad.length) return { ok: false, fail: invalid(...bad) };
    return { ok: true, value: { room: args[0], char: args[1], to: o.to, title: title!, body: body!, row: row as string | null, n: n as number, at, key: args[3] } };
  },
  run: (ctx, input) =>
    onceDoor<LetterSent>(ctx, "w_letter_send", input.key, async () => {
      const { tx, now } = ctx;
      const r = await lockRoom(ctx, input.room);
      if (isFail(r)) return r;
      const me = await myChar(ctx, r, input.char, "letter.act");
      if (isFail(me)) return me;
      const world = r.w.id;
      await lockInOrder(tx, { chars: [me.id] });
      const [to] = isIdLike(input.to) ? ((await tx`select id, body from app.w_characters where id = ${input.to} and world_id = ${world} and state = 'ok' and owner_id is not null`) as unknown as Raw[]) : [];
      if (!to || to.id === me.id) return stop("letter_to");
      const l = await loadSheets(tx, world, [me.id], now);
      if (!l.w.sys.letter) return stop("letter_off");
      const set = await setOf(tx, world);
      const arrive = arriveOf(set, now.getTime(), input.at, l.w.dayRules.tzOn);
      if (arrive === "bad") return stop("letter_when");
      const [many] = (await tx`select count(*)::int as n from app.w_letters where from_char = ${me.id} and sent_at > ${new Date(now.getTime() - 86_400_000)}::timestamptz`) as unknown as Raw[];
      if (Number(many!.n) >= LETTER.day) return stop("letter_many");
      const s = l.now.get(me.id)!;
      let item: Parcel | null = null;
      if (input.row !== null) {
        if (!set.att) return stop("letter_att");
        if (to.body === "dead") return stop("target_gone");
        // 다른 방의 진행에 묶인 캐릭터는 물건을 못 옮겨요(글은 돼요 — P14)
        if (await boundElsewhere(tx, me.id, r.id, now)) return stop("char_busy");
        const got = pick(s, input.row, input.n, l.w.kit);
        if (!got.ok) return stop(got.why);
        item = got.p;
        await settle(ctx, l, new Map(l.now).set(me.id, got.s), me.id);
      }
      const [ws] = (await tx`select day from app.w_world_state where world_id = ${world}`) as unknown as Raw[];
      await addLetter(tx, { id: newId(), world, kind: "char", from: me.id, fromName: s.name, to: to.id as string, title: input.title, body: input.body, item, arrive, room: r.id, day: Number(ws?.day ?? 1) }, now);
      if (item) await applyKicks(ctx, world, [me.id], r.chars.map((c) => c.id)); // 가방의 물건이 줄었어요 — 내보내기(W5-②)
      if (arrive !== null && arrive <= now.getTime()) await ringDue(ctx, world);
      return done({ arrive: arrive === null ? null : new Date(arrive).toISOString() });
    }),
});

/** 그 편지를 받은 캐릭터의 주인인가 — 아니면 · 아직 안 왔으면 없는 편지와 같은 답(Y122 · Y125) */
async function mailOf(ctx: DoorCtx, id: unknown, act: "letter.read" | "letter.take"): Promise<{ l: Raw; world: string; char: string } | Fail> {
  const { tx, viewer: v, now } = ctx;
  const find = async () => (isIdLike(id) ? ((await tx`select l.*, c.owner_id, c.body as char_body from app.w_letters l join app.w_characters c on c.id = l.to_char where l.id = ${id}`) as unknown as Raw[])[0] : undefined);
  const seen = (l: Raw | undefined) => !!l && v.id !== null && l.owner_id === v.id && l.arrive_at !== null && (l.arrive_at as Date).getTime() <= now.getTime();
  const l0 = await find();
  if (!l0 || !seen(l0)) return NOT_FOUND;
  const w = await peekWorld(ctx, l0.world_id as string);
  if (isFail(w)) return w;
  await tx`select 1 from app.w_worlds where id = ${w.id} for share`;
  await lockInOrder(tx, { chars: [l0.to_char as string] });
  // 잠근 뒤에 다시 — 두 기기에서 같이 받아도 한 번만(R35)
  const l = await find();
  if (!l || !seen(l)) return NOT_FOUND;
  const can = worldCan(v, act, { ...w.t, own: true, body: l.char_body as CharBody });
  return can.result === "ok" ? { l, world: w.id, char: l.to_char as string } : refuse(can);
}

/** 읽음 표시 — 두 번 닿아도 같은 답(번호표 없음) */
export const w_letter_read = defineDoor<{ id: unknown }, { done: true }>({
  name: "w_letter_read",
  mode: "write",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { id: args[0] } }),
  run: async (ctx, { id }) => {
    const m = await mailOf(ctx, id, "letter.read");
    if (isFail(m)) return m;
    await ctx.tx`update app.w_letters set read_at = ${ctx.now}::timestamptz where id = ${m.l.id as string} and read_at is null`;
    return done({ done: true as const });
  },
});

/** 같이 온 것 받기 — 가방에 다 들어가야 받아요(반만 받기 없음). 못 받으면 물건은 편지에 그대로(Y125) */
export const w_letter_take = defineDoor<{ id: unknown; key: unknown }, BagDone>({
  name: "w_letter_take",
  mode: "write",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { id: args[0], key: args[1] } }),
  run: (ctx, input) =>
    onceDoor<BagDone>(ctx, "w_letter_take", input.key, async () => {
      const m = await mailOf(ctx, input.id, "letter.take");
      if (isFail(m)) return m;
      const { l, world, char } = m;
      if (l.taken === true || !l.item_id || l.n === null) return stop("letter_gone");
      const x: Loaded = await loadSheets(ctx.tx, world, [char], ctx.now, [l.item_id as string]);
      if (!x.w.sys.letter) return stop("letter_off");
      const it = x.w.kit.item(l.item_id as string);
      if (!it) return stop("letter_gone");
      const next = put(x.now.get(char)!, { item: it.id, grade: l.grade === null ? null : Number(l.grade), n: Number(l.n), left: l.left_n === null ? null : Number(l.left_n) }, it, x.w.kit);
      if (!next) return stop("no_room");
      await ctx.tx`update app.w_letters set taken = true, read_at = coalesce(read_at, ${ctx.now}::timestamptz) where id = ${l.id as string}`;
      return done(await settle(ctx, x, new Map(x.now).set(char, next), char));
    }, { keep: false }),
});
