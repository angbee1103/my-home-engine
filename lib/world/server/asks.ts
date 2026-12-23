import "server-only";
import type { Tx } from "@/lib/server/db";
import type { AskCard } from "../flowCards";
import { readFlow } from "../flowCards";
import { ET } from "../textBase";
import type { Raw } from "./common";
import { changeLine } from "./lines";
import { voidTrades } from "./trades";

/**
 * GM의 승인을 기다리는 부탁의 안쪽 일(W7-② · D11-W7-2 2장 ②) — 표(app.w_asks)는 **기다리는 동안에만** 줄이 있고, 끝난 모습은 그 방의 카드에 남아요(걸어 둔 교환과 같은 방식).
 * 부탁하는 동안 아무것도 안 잠기고 안 나가요 — 비용 · 물건은 승인하는 순간 다시 세고 빼요.
 */
export type AskRow = { id: string; world: string; room: string; message: string; char: string } & (
  | { kind: "build"; fac: string; place: string; lv: number; pay: "inv" | "box" }
  | { kind: "take"; row: string; n: number }
);
const rowOf = (r: Raw): AskRow => {
  const base = { id: r.id as string, world: r.world_id as string, room: r.room_id as string, message: r.message_id as string, char: r.character_id as string };
  return r.kind === "take"
    ? { ...base, kind: "take", row: r.row_id as string, n: Number(r.n) }
    : { ...base, kind: "build", fac: r.facility_id as string, place: r.place_id as string, lv: Number(r.lv), pay: r.pay === "box" ? "box" : "inv" };
};
/** 카드의 줄 번호 → 부탁(이미 끝났으면 null) — 부르기 전에 그 방을 잠가 둬요 */
export async function askOf(tx: Tx, message: string): Promise<AskRow | null> {
  const [r] = (await tx`select * from app.w_asks where message_id = ${message}`) as unknown as Raw[];
  return r ? rowOf(r) : null;
}
export async function addAsk(tx: Tx, a: AskRow, now: Date): Promise<void> {
  const b = a.kind === "build" ? a : null;
  const t = a.kind === "take" ? a : null;
  await tx`
    insert into app.w_asks (id, world_id, room_id, message_id, character_id, kind, facility_id, place_id, lv, pay, row_id, n, created_at)
    values (${a.id}, ${a.world}, ${a.room}, ${a.message}, ${a.char}, ${a.kind}, ${b?.fac ?? null}, ${b?.place ?? null}, ${b?.lv ?? null}, ${b?.pay ?? null}, ${t?.row ?? null}, ${t?.n ?? null}, ${now}::timestamptz)`;
}
/** 그 베이스캠프의 그 시설에 걸린 부탁(누가) */
export async function waitingBuilds(tx: Tx, world: string, place: string): Promise<Map<string, string>> {
  const rows = (await tx`select a.facility_id, c.name from app.w_asks a join app.w_characters c on c.id = a.character_id where a.world_id = ${world} and a.kind = 'build' and a.place_id = ${place}`) as unknown as Raw[];
  return new Map(rows.map((r) => [r.facility_id as string, r.name as string]));
}
export const askCount = async (tx: Tx, char: string): Promise<number> => Number(((await tx`select count(*)::int as n from app.w_asks where character_id = ${char}`) as unknown as Raw[])[0]!.n);

/** 카드의 상태를 바꾸고 줄을 지워요(끝) — 부르기 전에 그 방을 잠가 둬요 */
export async function closeAsk(tx: Tx, a: Pick<AskRow, "id" | "room" | "message">, st: Exclude<AskCard["st"], "wait">, now: Date): Promise<void> {
  await tx`delete from app.w_asks where id = ${a.id}`;
  const [m] = (await tx`select card from app.w_messages where id = ${a.message} and kind = 'ask' and deleted_at is null`) as unknown as Raw[];
  const card = m ? readFlow("ask", m.card) : null;
  if (card?.t === "ask") await changeLine(tx, a.room, a.message, now, { t: "run", card: { ...card, st }, text: ET.ask.head(card.what, card.who.n, card.name, card.n) });
}
/** 카드만 "기다리는 중"으로 남은 것(시설 · 캐릭터 · 장소가 지워져서 부탁 줄이 같이 사라졌을 때) — 눌러 보면 저절로 취소로 고쳐요. 고쳤으면 true */
export async function sweepAsk(tx: Tx, room: string, message: string, now: Date): Promise<boolean> {
  const [m] = (await tx`select card from app.w_messages where id = ${message} and kind = 'ask' and deleted_at is null`) as unknown as Raw[];
  const card = m ? readFlow("ask", m.card) : null;
  if (card?.t !== "ask" || card.st !== "wait") return false;
  await closeAsk(tx, { id: "", room, message }, "void", now);
  return true;
}
/** 저절로 취소 — 부탁한 캐릭터가 그 방에서 빠짐(room + chars) · 방이 완료되거나 지워짐(room) · 세계에서 나감 · 놀이 상태를 지움(chars). 방 번호 차례로 하나씩 */
export async function voidAsks(tx: Tx, at: { room?: string; chars?: readonly string[] }, now: Date): Promise<void> {
  const chars = at.chars ? [...at.chars] : null;
  if (chars && !chars.length) return;
  const rows = (await tx`
    select id, room_id, message_id from app.w_asks
     where ${at.room === undefined ? tx`true` : tx`room_id = ${at.room}`} and ${chars === null ? tx`true` : tx`character_id = any(${chars})`} order by room_id, id`) as unknown as Raw[];
  for (const r of rows) await closeAsk(tx, { id: r.id as string, room: r.room_id as string, message: r.message_id as string }, "void", now);
}
/** 기다리던 것 모두(걸어 둔 교환 · 승인 부탁)를 저절로 취소 — 방에서 빠지거나 방이 끝나는 곳은 모두 이 함수 하나를 불러요 */
export async function voidWaits(tx: Tx, at: { room?: string; chars?: readonly string[] }, now: Date): Promise<void> {
  await voidTrades(tx, at, now);
  await voidAsks(tx, at, now);
}
