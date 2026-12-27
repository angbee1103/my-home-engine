import "server-only";
import { createHash, createPrivateKey, sign, type KeyObject } from "node:crypto";
import type { Tx } from "@/lib/server/db";
import { liveEnv, type LiveEnv, type SigningJwk } from "@/lib/server/env";
import type { FaceNews, LiveEvent, MsgLine } from "../types";

/**
 * 실시간(W2-② · D11-W0-3 6장 · D11-W2-2) — 서버 쪽의 전부: 출입증 만들기 · 채널로 보내기 · 채널 바꾸기.
 *
 * - **출입증** = 우리 서버만 서명할 수 있는 5분짜리 표시. 들을 채널(w_t)과 보낼 수 있는 "쓰는 중" 채널(w_s)만 적혀 있어요 — 사람 번호 · 이름 0.
 *   Supabase의 잠금 규칙(0024 ③)이 "표시에 적힌 채널인가"만 봐요. 누가 무엇을 듣나는 DB의 app.w_rt_topics(0024 ②)가 정해요.
 * - **보내기**는 글을 저장하는 거래 안에서 DB가 해요(0024 ④) — 저장이 끝나야 가고, 없던 일이 되면 안 가요. 값을 안 넣은 홈이면 아무것도 안 보내요.
 * - **채널 바꾸기**(cut): 누가 못 읽게 되는 일에는 그 방들의 채널 열쇠를 바꿔요 → 옛 출입증으로는 그 뒤의 글이 안 와요(Y26).
 *   남은 사람은 옛 채널로 온 "room" 신호를 받고 새 출입증으로 다시 붙어요.
 */

let cached: { d: string; key: KeyObject } | null = null;
function keyOf(jwk: SigningJwk): KeyObject {
  if (cached?.d !== jwk.d) cached = { d: jwk.d, key: createPrivateKey({ key: jwk as never, format: "jwk" }) };
  return cached!.key;
}
const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");

/** 출입증 하나(ES256) — hear = 들을 채널 · say = 보낼 수 있는 쓰는 중 채널(없으면 null) */
export function mintPass(env: LiveEnv, hear: readonly string[], say: string | null, now: Date, ttlSec: number): string {
  const iat = Math.floor(now.getTime() / 1000);
  const head = b64({ alg: "ES256", typ: "JWT", kid: env.jwk.kid });
  const body = b64({ role: "authenticated", aud: "authenticated", iat, exp: iat + ttlSec, w_t: hear, ...(say ? { w_s: say } : {}) });
  const sig = sign("sha256", Buffer.from(`${head}.${body}`), { key: keyOf(env.jwk), dsaEncoding: "ieee-p1363" }).toString("base64url");
  return `${head}.${body}.${sig}`;
}

/** [실시간 확인]의 채널 — 사람마다 자기 것 하나(서명 열쇠에서 만들어 남이 짐작할 수 없어요) */
export const probeTopic = (env: LiveEnv, memberId: string): string => `w:probe:${createHash("sha256").update(`${env.jwk.d}:${memberId}`).digest("hex").slice(0, 32)}`;

export async function sendTo(tx: Tx, topic: string, event: LiveEvent | "probe", payload: Record<string, unknown>): Promise<void> {
  await tx`select app.w_rt_send(${topic}, ${event}, ${tx.json(payload as never)})`;
}
const on = () => liveEnv().ok;

/** 그 줄을 들을 수 있는 채널 — 방 전체 = a / 고른 캐릭터에게만 = 그 캐릭터마다의 c와 GM의 g / GM만 = g. 한 줄이 방 채널과 다른 채널에 같이 실리는 일은 없어요(Y22) */
type Ear = { topic: string; l: MsgLine; stream: "a" | "g" | string };
function earsOf(rtKey: string, l: MsgLine): Ear[] {
  const to = (end: string, line: MsgLine = l): Ear => ({ topic: `w:${rtKey}:${end}`, l: line, stream: end });
  if (l.scope === "room") return [to("a")];
  // 받은 사람에게는 자기 캐릭터만 — 또 누가 받았는지는 GM 쪽만 봐요(읽는 문과 같은 답)
  return [...(l.scope === "chars" ? l.to.map((c) => to(`c:${c}`, { ...l, to: [c] })) : []), to("g")];
}

/** 그 채널의 바로 앞 줄의 때(없으면 null) — 받은 쪽이 그 줄을 안 갖고 있으면 빠진 글이 있는 거예요 */
async function prevAt(tx: Tx, room: string, stream: string, at: string): Promise<string | null> {
  const [r] = (stream.startsWith("c:")
    ? await tx`
        select max(m.created_at) as at from app.w_message_targets t join app.w_messages m on m.id = t.message_id
         where t.character_id = ${stream.slice(2)} and t.room_id = ${room} and m.scope = 'chars' and m.created_at < ${at}::timestamptz`
    : await tx`
        select created_at as at from app.w_messages where room_id = ${room} and ${stream === "a" ? tx`scope = 'room'` : tx`scope <> 'room'`} and created_at < ${at}::timestamptz
         order by created_at desc, id desc limit 1`) as unknown as { at: Date | null }[];
  return r?.at ? r.at.toISOString() : null;
}

/**
 * 새 줄 하나를 들을 수 있는 채널로. l = **읽기 문이 주는 것과 같은 모양**(lineOf) — 여기서 칸을 더하지 않아요.
 * 방 전체 줄이면 "다른 방에 새 글이 왔어요" 신호(b)도 — 내용은 하나도 안 실어요(시스템 줄은 신호 없음 · Y44).
 */
export async function sendLine(tx: Tx, room: string, rtKey: string, l: MsgLine): Promise<void> {
  if (!on()) return;
  for (const e of earsOf(rtKey, l)) await sendTo(tx, e.topic, "line", { l: e.l, prev: await prevAt(tx, room, e.stream, l.at) });
  if (l.scope === "room" && l.kind !== "sys") await sendTo(tx, `w:${rtKey}:b`, "new", {});
}
/** 있던 줄이 바뀌었어요(고침 · 지움 · 공개) — 새 모습 통째로. 지운 줄에는 글 · 카드 · 사진이 이미 비어 있어요 */
export async function sendFix(tx: Tx, rtKey: string, l: MsgLine): Promise<void> {
  if (!on()) return;
  for (const e of earsOf(rtKey, l)) await sendTo(tx, e.topic, "fix", { l: e.l });
}
/** 실시간 표에 보관된 그 줄의 옛 모습을 지워요(0025 ⑦ — "지난 글 다시 받기"로 안 나오게 · Y25). 값을 안 넣은 홈이어도 불러요(예전에 켜 뒀을 수 있어서) */
export const dropLine = async (tx: Tx, rtKey: string, id: string): Promise<void> => void (await tx`select app.w_rt_drop(${rtKey}, ${id})`);

type Where = { room: string } | { world: string };
const pick = (tx: Tx, at: Where) => ("room" in at ? tx`id = ${at.room}` : tx`world_id = ${at.world} and done_at is null`);

/** 방의 모습이 바뀌었어요(이름 · 사람 · 완료 · 세계의 상태) — 듣는 사람은 화면의 자료와 출입증을 새로 받아요. 내용은 안 실어요 */
export async function sendRoomNews(tx: Tx, at: Where): Promise<void> {
  if (!on()) return;
  for (const r of (await tx`select rt_key from app.w_rooms where ${pick(tx, at)} order by id`) as unknown as { rt_key: string }[]) await sendTo(tx, `w:${r.rt_key}:a`, "room", {});
}

/**
 * 캐릭터의 겉이 바뀌었어요(막대 · 장착 · 걸린 효과 · 점수) — 그 캐릭터가 든 **열린 방**의 방 전체 채널로.
 * 싣는 것은 세계 안을 읽는 사람 모두가 이미 보는 겉뿐이에요(가방 · 화폐 0 — P5). 받은 쪽이 서버에 다시 안 물어도 되게 겉을 통째로 실어요
 */
export async function sendFaces(tx: Tx, news: readonly FaceNews[]): Promise<void> {
  if (!on() || !news.length) return;
  const rows = (await tx`
    select r.rt_key, array_agg(rc.character_id order by rc.character_id) as chars from app.w_room_chars rc join app.w_rooms r on r.id = rc.room_id
     where rc.character_id = any(${news.map((n) => n.id)}) and r.done_at is null group by r.id, r.rt_key order by r.id`) as unknown as { rt_key: string; chars: string[] }[];
  for (const r of rows) await sendTo(tx, `w:${r.rt_key}:a`, "char", { c: news.filter((n) => r.chars.includes(n.id)) });
}

/** 그 캐릭터의 **주인에게만** 화면의 자료를 새로 받으라는 신호(페어 신청 — W8-③-가 · Y177). 내용은 안 실어요 · 같은 방의 다른 사람에게는 신호도 안 가요 */
export async function sendCharNews(tx: Tx, chars: readonly string[]): Promise<void> {
  if (!on()) return;
  const rows = (await tx`
    select r.rt_key, rc.character_id as c from app.w_room_chars rc join app.w_rooms r on r.id = rc.room_id
     where rc.character_id = any(${[...chars]}) and r.done_at is null order by r.id, rc.character_id`) as unknown as { rt_key: string; c: string }[];
  for (const r of rows) await sendTo(tx, `w:${r.rt_key}:c:${r.c}`, "room", {});
}
/** 맺어졌거나 풀린 페어 — 두 사람이 든 열린 방 모두에(맺은 페어는 모두가 보는 것) */
export async function sendPairNews(tx: Tx, chars: readonly string[]): Promise<void> {
  if (!on()) return;
  const rows = (await tx`select distinct r.id from app.w_room_chars rc join app.w_rooms r on r.id = rc.room_id where rc.character_id = any(${[...chars]}) and r.done_at is null order by r.id`) as unknown as { id: string }[];
  for (const r of rows) await sendRoomNews(tx, { room: r.id });
}

/** 채널 열쇠를 바꿔요 — 누가 빠진 **바로 뒤**, 그 뒤의 줄을 쓰기 전에 불러요(세계 또는 방을 잠근 채로). 옛 채널에 보관된 글은 지우고 "room" 신호만 남겨요 */
export async function cut(tx: Tx, at: Where): Promise<void> {
  await tx`select 1 from app.w_rooms where ${pick(tx, at)} order by id for update`;
  await tx`select app.w_rt_wipe(rt_key) from app.w_rooms where ${pick(tx, at)}`;
  await sendRoomNews(tx, at);
  await tx`update app.w_rooms set rt_key = replace(gen_random_uuid()::text, '-', '') where ${pick(tx, at)}`;
}
