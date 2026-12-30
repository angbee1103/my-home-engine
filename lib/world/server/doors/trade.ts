import "server-only";
import type { Fail } from "@/lib/data/types";
import { NOT_FOUND, defineDoor, invalid, type DoorCtx } from "@/lib/server/door";
import { isIdLike, newId } from "@/lib/server/ids";
import { gmSide, worldCan } from "../../can";
import { dropClaims, giveTo, pick, swap, takeClaim } from "../../engine/trade";
import type { CharBody } from "../../keys";
import { BAG, TRADE } from "../../limits";
import { lineText } from "../../text-clean";
import { TT } from "../../textTrade";
import type { TradeCard } from "../../trade";
import type { BagDone } from "../../types";
import { done, isFail, onceDoor, peekWorld, refuse, stop, type Raw } from "../common";
import { addLine } from "../lines";
import { lockInOrder } from "../once";
import { noteLine } from "../roomNotes";
import { boundElsewhere } from "../board";
import { lockRoom, type RoomLock } from "../rooms";
import { applyKicks } from "../kick";
import { loadSheets } from "../sheet";
import { cardOf, closeTrade } from "../trades";
import { myChar, outOf, settle } from "./bag";

/**
 * 주기 · 교환 · 받을 것의 문(W3-② · 기획서 E장 · D6b 10장 · 11장 · 12장 · 18장 ③ · D11 8-7).
 *
 * - 무엇을(가방 줄의 번호) · 몇 개 · 누구에게만 받아요. 물건의 이름 · 남은 횟수 · 받는 쪽 가방의 자리는 서버가 DB의 것으로 세요(P16).
 * - 잠금의 차례: 세계(나눠 쥠) → 방 → 캐릭터(번호 차례 — 두 사람 같이). 두 기기에서 같이 눌러도 한 번만이고, 양쪽 가방은 한 거래에서 같이 바뀌어요(R12).
 * - 교환 카드 · 결과 줄은 **두 캐릭터에게만 간 줄**이라 귓속말과 같은 길(읽기 규칙 · 실시간 · 알림)로 걸러져요(N7-trade · Y51). 주기 줄은 방 전체가 봐요.
 */

const count = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= TRADE.count.min && v <= TRADE.count.max;
const inRoom = (r: RoomLock, id: unknown) => r.chars.find((c) => c.id === id && c.owner !== null);

/** 주기 — to = 같은 방의 다른 캐릭터(내 다른 캐릭터도 됨) */
export const w_give = defineDoor<{ room: unknown; char: unknown; row: unknown; to: unknown; n: number; key: unknown }, BagDone>({
  name: "w_give",
  mode: "write",
  open: "signed_in",
  input: (args) => (count(args[4]) ? { ok: true, value: { room: args[0], char: args[1], row: args[2], to: args[3], n: args[4], key: args[5] } } : { ok: false, fail: invalid("n") }),
  run: (ctx, input) =>
    onceDoor<BagDone>(ctx, "w_give", input.key, async () => {
      const r = await lockRoom(ctx, input.room);
      if (isFail(r)) return r;
      const me = await myChar(ctx, r, input.char, "item.give");
      if (isFail(me)) return me;
      const to = inRoom(r, input.to);
      if (!to || to.id === me.id || to.body === "dead") return stop("target_gone");
      await lockInOrder(ctx.tx, { chars: [me.id, to.id] });
      if (await boundElsewhere(ctx.tx, me.id, r.id, ctx.now)) return stop("char_busy");
      const l = await loadSheets(ctx.tx, r.w.id, [me.id, to.id], ctx.now);
      const got = giveTo(l.now.get(me.id)!, l.now.get(to.id)!, String(input.row), input.n, l.w.kit);
      if (!got.ok) return stop(got.why);
      await addLine(ctx.tx, r.id, ctx.now, { kind: "sys", by: null, text: TT.line.give(got.from.name, got.to.name, got.it.n, input.n) });
      const res = await settle(ctx, l, new Map(l.now).set(me.id, got.from).set(to.id, got.to), me.id);
      await applyKicks(ctx, r.w.id, [me.id], r.chars.map((c) => c.id)); // 준 사람의 아이템이 줄었어요 — 내보내기(W5-② · 잠근 방만 · 다른 방은 미뤄요)
      return done(res);
    }, { keep: false }),
});

/** 교환 신청 — to = 같은 방의 **다른 사람의** 캐릭터 · want = 받고 싶은 것(안 써도 돼요). 건 물건은 가방에 그대로 두고 그 개수만큼 잠가요 */
export const w_trade_offer = defineDoor<{ room: unknown; char: unknown; row: unknown; to: unknown; n: number; want: string; key: unknown }, BagDone>({
  name: "w_trade_offer",
  mode: "write",
  open: "signed_in",
  input: (args) => {
    const want = args[5] === "" || args[5] === null || args[5] === undefined ? "" : lineText(args[5], TRADE.want);
    if (!count(args[4])) return { ok: false, fail: invalid("n") };
    if (want === null) return { ok: false, fail: invalid("want") };
    return { ok: true, value: { room: args[0], char: args[1], row: args[2], to: args[3], n: args[4], want, key: args[6] } };
  },
  run: (ctx, input) =>
    onceDoor<BagDone>(ctx, "w_trade_offer", input.key, async () => {
      const { tx, now } = ctx;
      const r = await lockRoom(ctx, input.room);
      if (isFail(r)) return r;
      const me = await myChar(ctx, r, input.char, "trade.offer");
      if (isFail(me)) return me;
      const to = inRoom(r, input.to);
      if (!to || to.id === me.id || to.body === "dead") return stop("target_gone");
      if (to.owner === ctx.viewer.id) return stop("trade_own");
      await lockInOrder(tx, { chars: [me.id] });
      if (await boundElsewhere(tx, me.id, r.id, ctx.now)) return stop("char_busy");
      const [many] = (await tx`select count(*)::int as n from app.w_trades where from_char = ${me.id}`) as unknown as Raw[];
      if (Number(many!.n) >= TRADE.wait) return stop("trade_many");
      const l = await loadSheets(tx, r.w.id, [me.id], now);
      const s = l.now.get(me.id)!;
      // 떼어 낼 수 있나만 봐요(장착 중 · 잠김 · 주고받기 끔) — 실제로 옮기는 것은 수락할 때
      const can = pick(s, String(input.row), input.n, l.w.kit);
      if (!can.ok) return stop(can.why);
      const id = newId();
      const card: TradeCard = { v: 1, id, st: "wait", from: { id: me.id, n: s.name }, to: { id: to.id, n: to.name }, item: can.it.n, n: input.n, want: input.want, got: null };
      const line = { kind: "trade", by: "char" as const, char: me.id, name: s.name, author: ctx.viewer.id, text: TT.line.offer(s.name, to.name, can.it.n, input.n) + (input.want ? ` · ${TT.card.want(input.want)}` : ""), scope: "chars" as const, to: [me.id, to.id], trade: card };
      const at = await addLine(tx, r.id, now, line);
      await tx`
        insert into app.w_trades (id, world_id, room_id, message_id, from_char, to_char, row_id, n, created_at)
        values (${id}, ${r.w.id}, ${r.id}, ${at.id}, ${me.id}, ${to.id}, ${String(input.row)}, ${input.n}, ${now}::timestamptz)`;
      await noteLine(ctx, r, { id: at.id, scope: "chars", to: [me.id, to.id], calls: [] });
      l.now = new Map(l.now).set(me.id, { ...s, held: { ...s.held, [String(input.row)]: (s.held[String(input.row)] ?? 0) + input.n } });
      return done({ bag: await outOf(tx, l, me.id, true), news: [] });
    }, { keep: false }),
});

/**
 * 교환에 답하기 — line = 교환 카드의 줄 번호 · act = ok(받는 쪽 · back = 돌려줄 것 · 없으면 null) / no(받는 쪽) / cancel(보낸 쪽).
 * 카드를 못 보는 사람에게는 없는 줄과 같은 답(P7) · 보는데 내 차례가 아니면(GM 쪽 · 반대쪽) 거절(P7-gm)
 */
type Answer = { line: unknown; act: "ok" | "no" | "cancel"; back: { row: string; n: number } | null; key: unknown };
export const w_trade_answer = defineDoor<Answer, BagDone>({
  name: "w_trade_answer",
  mode: "write",
  open: "signed_in",
  input: (args) => {
    const act = args[1];
    if (act !== "ok" && act !== "no" && act !== "cancel") return { ok: false, fail: invalid("act") };
    const b = args[2];
    if (b !== null && b !== undefined) {
      const o = b as Raw;
      if (act !== "ok" || !o || typeof o !== "object" || !isIdLike(o.row) || !count(o.n)) return { ok: false, fail: invalid("back") };
      return { ok: true, value: { line: args[0], act, back: { row: o.row, n: o.n }, key: args[3] } };
    }
    return { ok: true, value: { line: args[0], act, back: null, key: args[3] } };
  },
  run: (ctx, input) =>
    onceDoor<BagDone>(ctx, "w_trade_answer", input.key, async () => {
      const { tx, now, viewer: v } = ctx;
      const [m] = isIdLike(input.line) ? ((await tx`select room_id from app.w_messages where id = ${input.line} and kind = 'trade'`) as unknown as Raw[]) : [];
      if (!m) return NOT_FOUND;
      const r = await lockRoom(ctx, m.room_id);
      if (isFail(r)) return r;
      const card = await cardOf(tx, input.line as string);
      if (!card) return NOT_FOUND;
      // 그 카드를 보는 사람인가: 두 캐릭터의 주인 · GM 쪽(그 밖에는 줄 자체가 없어서 "없음")
      const owners = (await tx`select id, owner_id, body from app.w_characters where id = any(${[card.from.id, card.to.id]})`) as unknown as Raw[];
      const ownerOf = (id: string) => owners.find((o) => o.id === id);
      const side = ownerOf(card.to.id)?.owner_id === v.id && v.id !== null ? "to" : ownerOf(card.from.id)?.owner_id === v.id && v.id !== null ? "from" : null;
      if (side === null && !gmSide(r.w.t.seat)) return NOT_FOUND;
      const mine = side === "to" ? card.to.id : side === "from" ? card.from.id : null;
      const here = mine ? r.chars.find((c) => c.id === mine) : undefined;
      const can = worldCan(v, "trade.answer", {
        ...r.w.t, done: r.done, own: side !== null, in_room: here !== undefined, body: (here?.body ?? (ownerOf(mine ?? "")?.body as CharBody | undefined) ?? "ok") as CharBody, side, act: input.act,
      });
      if (can.result !== "ok") return refuse(can);
      const [t] = (await tx`select * from app.w_trades where message_id = ${input.line as string}`) as unknown as Raw[];
      if (!t || card.st !== "wait") return stop("trade_gone");
      const row = { id: t.id as string, world: t.world_id as string, room: t.room_id as string, message: t.message_id as string, from: t.from_char as string, to: t.to_char as string, row: t.row_id as string, n: Number(t.n) };

      if (input.act !== "ok") {
        await lockInOrder(tx, { chars: [mine!] });
        await closeTrade(tx, row, input.act, now);
        await addLine(tx, r.id, now, { kind: "sys", by: null, text: input.act === "no" ? TT.line.no(card.to.n) : TT.line.cancel(card.from.n), scope: "chars", to: [row.from, row.to] });
        const l = await loadSheets(tx, r.w.id, [mine!], now);
        return done({ bag: await outOf(tx, l, mine!, true), news: [] });
      }

      // 수락: 두 캐릭터가 다 그 방에 있어야(살아 있는 채로) · 양쪽 가방을 한 번에
      const from = r.chars.find((c) => c.id === row.from);
      if (!from) return stop("trade_apart");
      if (from.body === "dead") return stop("target_gone");
      await lockInOrder(tx, { chars: [row.from, row.to] });
      if (await boundElsewhere(tx, row.to, r.id, ctx.now)) return stop("char_busy");
      const l = await loadSheets(tx, r.w.id, [row.from, row.to], now);
      const a0 = l.now.get(row.from)!;
      // 이 교환이 잠근 개수는 이 교환으로 옮기니까 빼고 셈해요
      const a = { ...a0, held: { ...a0.held, [row.row]: Math.max(0, (a0.held[row.row] ?? 0) - row.n) } };
      const got = swap(a, row.row, row.n, l.now.get(row.to)!, input.back, l.w.kit);
      if (!got.ok) return stop(got.why === "to_full" ? "no_room" : got.why === "no_room" ? "to_full" : got.why);
      const back = got.got ? { item: got.got.n, n: input.back!.n } : null;
      await closeTrade(tx, row, "ok", now, back);
      await addLine(tx, r.id, now, { kind: "sys", by: null, text: TT.line.done(card.from.n, card.item, card.n, card.to.n, back), scope: "chars", to: [row.from, row.to] });
      const after = new Map(l.now).set(row.from, { ...got.a, held: a.held }).set(row.to, got.b);
      const res = await settle(ctx, l, after, row.to);
      await applyKicks(ctx, r.w.id, [row.from, row.to], r.chars.map((c) => c.id)); // 주고받은 아이템이 줄었어요 — 내보내기(W5-②)
      return done(res);
    }, { keep: false }),
});

/** 〈받을 것〉의 [받기] · [버리기] — 그 캐릭터의 주인만 · 어느 방에 있든(방을 안 받아요) */
type ClaimIn = { char: unknown; claims: string[]; key: unknown };
async function claimDoor(ctx: DoorCtx, act: "claim.take" | "claim.drop", input: ClaimIn): Promise<BagDone | Fail> {
  const { tx, viewer: v, now } = ctx;
  const [c] = isIdLike(input.char) ? ((await tx`select id, world_id, owner_id from app.w_characters where id = ${input.char} and state = 'ok'`) as unknown as Raw[]) : [];
  // 남의 캐릭터(GM 쪽 포함) = 없는 캐릭터와 같은 답(P13-claim) — 받을 것은 그 주인만 다뤄요
  if (!c || v.id === null || c.owner_id !== v.id) return NOT_FOUND;
  const w = await peekWorld(ctx, c.world_id as string);
  if (isFail(w)) return w;
  await tx`select 1 from app.w_worlds where id = ${w.id} for share`;
  await lockInOrder(tx, { chars: [c.id as string] });
  const [b] = (await tx`select body from app.w_characters where id = ${c.id as string}`) as unknown as Raw[];
  const can = worldCan(v, act, { ...w.t, own: true, body: b!.body as CharBody });
  if (can.result !== "ok") return refuse(can);
  const l = await loadSheets(tx, w.id, [c.id as string], now);
  const s = l.now.get(c.id as string)!;
  const got = act === "claim.take" ? takeClaim(s, input.claims[0]!, l.w.kit) : dropClaims(s, input.claims);
  if (!got.ok) return stop(got.why);
  return settle(ctx, l, new Map(l.now).set(s.id, got.s), s.id);
}
/** 버리기는 고른 줄들의 목록도(W9-②-다 — 하나라도 없어졌으면 아무것도 안 버려요) */
const claimInput = (many: boolean) => (args: unknown[]) => {
  const list = many && Array.isArray(args[1]) ? (args[1] as unknown[]) : [args[1]];
  return list.length && list.length <= BAG.safe && new Set(list).size === list.length && (list.length === 1 || list.every(isIdLike)) ? { ok: true as const, value: { char: args[0], claims: list.map(String), key: args[2] } } : { ok: false as const, fail: invalid("claims") };
};
export const w_claim_take = defineDoor<ClaimIn, BagDone>({
  name: "w_claim_take",
  mode: "write",
  open: "signed_in",
  input: claimInput(false),
  run: (ctx, input) => onceDoor<BagDone>(ctx, "w_claim_take", input.key, async () => {
    const out = await claimDoor(ctx, "claim.take", input);
    return isFail(out) ? out : done(out);
  }, { keep: false }),
});
export const w_claim_drop = defineDoor<ClaimIn, BagDone>({
  name: "w_claim_drop",
  mode: "write",
  open: "signed_in",
  input: claimInput(true),
  run: (ctx, input) => onceDoor<BagDone>(ctx, "w_claim_drop", input.key, async () => {
    const out = await claimDoor(ctx, "claim.drop", input);
    return isFail(out) ? out : done(out);
  }, { keep: false }),
});
