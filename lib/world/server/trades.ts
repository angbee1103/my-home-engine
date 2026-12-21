import "server-only";
import type { Tx } from "@/lib/server/db";
import { readTrade, type TradeCard, type TradeSt } from "../trade";
import type { MyTrade } from "../types";
import type { Raw } from "./common";
import { changeLine } from "./lines";

/**
 * 걸려 있는 교환의 안쪽 일(W3-② · D6b 12장) — 교환 표(app.w_trades)는 **기다리는 동안에만** 줄이 있고, 끝난 모습은 그 방의 카드에 남아요.
 * 카드의 상태를 바꾸는 곳은 여기 하나(cardTo)라, 실시간으로 다시 보내기 · 보관된 옛 줄 지우기를 빠뜨릴 수 없어요(changeLine).
 */

/** 교환 한 줄 — 서버 그대로 읽은 것 */
export type TradeRow = { id: string; world: string; room: string; message: string; from: string; to: string; row: string; n: number };
const rowOf = (r: Raw): TradeRow => ({
  id: r.id as string, world: r.world_id as string, room: r.room_id as string, message: r.message_id as string,
  from: r.from_char as string, to: r.to_char as string, row: r.row_id as string, n: Number(r.n),
});

export async function readTradeRow(tx: Tx, id: string): Promise<TradeRow | null> {
  const [r] = (await tx`select * from app.w_trades where id = ${id}`) as unknown as Raw[];
  return r ? rowOf(r) : null;
}

/** 그 교환의 카드(지금 모습) — 없거나 틀린 카드면 null */
export async function cardOf(tx: Tx, message: string): Promise<TradeCard | null> {
  const [m] = (await tx`select card from app.w_messages where id = ${message} and kind = 'trade' and deleted_at is null`) as unknown as Raw[];
  return m ? readTrade(m.card) : null;
}

/** 카드의 상태를 바꾸고 교환 줄을 지워요(끝) — 부르기 전에 그 방을 잠가 둬요 */
export async function closeTrade(tx: Tx, t: TradeRow, st: Exclude<TradeSt, "wait">, now: Date, got: TradeCard["got"] = null): Promise<TradeCard | null> {
  await tx`delete from app.w_trades where id = ${t.id}`;
  const card = await cardOf(tx, t.message);
  if (!card) return null;
  const next: TradeCard = { ...card, st, got: st === "ok" ? got : null };
  await changeLine(tx, t.room, t.message, now, { t: "card", trade: next });
  return next;
}

/**
 * 저절로 취소(카드에 "저절로 취소됨") — 둘 중 하나가 그 방에서 빠짐(room + chars) · 방이 완료됨(room) · 세계에서 나감 · 놀이 상태를 지움(chars).
 * 잠긴 물건이 영영 안 풀리는 일이 없게요. 방 번호 차례로 하나씩 · 이미 끝난 것은 그냥 지나가요
 */
export async function voidTrades(tx: Tx, at: { room?: string; chars?: readonly string[] }, now: Date): Promise<number> {
  const chars = at.chars ? [...at.chars] : null;
  if (chars && !chars.length) return 0;
  const rows = (await tx`
    select * from app.w_trades
     where ${at.room === undefined ? tx`true` : tx`room_id = ${at.room}`}
       and ${chars === null ? tx`true` : tx`(from_char = any(${chars}) or to_char = any(${chars}))`}
     order by room_id, id`) as unknown as Raw[];
  for (const r of rows) await closeTrade(tx, rowOf(r), "void", now);
  return rows.length;
}

/** 이 캐릭터가 걸어 둔 교환(기다리는 중) — 가방 화면의 잠긴 물건 옆 [교환 신청 취소]에 써요. 받는 캐릭터의 이름만 */
export async function myTrades(tx: Tx, char: string): Promise<MyTrade[]> {
  const rows = (await tx`
    select t.id, t.row_id, t.n, t.room_id, t.message_id, c.name from app.w_trades t join app.w_characters c on c.id = t.to_char
     where t.from_char = ${char} order by t.created_at, t.id`) as unknown as Raw[];
  return rows.map((r) => ({ id: r.id as string, row: r.row_id as string, c: Number(r.n), to: r.name as string, room: r.room_id as string, line: r.message_id as string }));
}
