import "server-only";
import { can, isOk } from "@/lib/auth/can";
import { FORBIDDEN, NOT_FOUND, defineDoor, invalid } from "@/lib/server/door";
import { roomPrep } from "./play";
import type { Tx } from "@/lib/server/db";
import { liveEnv } from "@/lib/server/env";
import { isIdLike } from "@/lib/server/ids";
import { LIVE_CHECK, RT_ROOMS, RT_TOKEN } from "../../limits";
import type { LivePass, LiveProbe } from "../../types";
import { WORLD_OFF, done, isFail, iso, peekWorld, readWorldHome, type Raw } from "../common";
import { mintPass, probeTopic, sendTo } from "../live";

/** 지금 채널마다의 마지막 줄의 때(a 방 전체 · g GM · c:캐릭터) — 받은 쪽이 "빠진 줄이 없나"를 채널마다 봐요. 그 사람으로 내려가서 읽어서 못 보는 줄은 안 걸려요 */
async function marksOf(tx: Tx, room: string, hear: readonly string[]): Promise<Record<string, string | null>> {
  const ends = hear.map((x) => x.split(":").slice(2).join(":")).filter((x) => x !== "t");
  const out: Record<string, string | null> = Object.fromEntries(ends.map((e) => [e, null]));
  const last = async (own: boolean) =>
    ((await tx`select created_at from app.w_messages where room_id = ${room} and ${own ? tx`scope <> 'room'` : tx`scope = 'room'`} order by created_at desc, id desc limit 1`) as unknown as Raw[])[0];
  const a = await last(false);
  if (a) out.a = iso(a.created_at);
  if (ends.includes("g")) {
    const g = await last(true);
    if (g) out.g = iso(g.created_at);
  }
  const chars = ends.flatMap((e) => (e.startsWith("c:") ? [e.slice(2)] : []));
  if (chars.length)
    for (const r of (await tx`
      select t.character_id, max(m.created_at) as at from app.w_message_targets t join app.w_messages m on m.id = t.message_id
       where t.room_id = ${room} and t.character_id = any(${chars}) and m.scope = 'chars' group by t.character_id`) as unknown as Raw[])
      out[`c:${r.character_id as string}`] = iso(r.at);
  return out;
}

/**
 * 실시간의 문(W2-② · D11-W2-2) — 방의 출입증(w_rt_token) · [실시간 확인](w_rt_probe · w_rt_ping).
 * 출입증의 채널은 "그 사람으로 내려가서" DB의 함수(0024 ② app.w_rt_topics · 다른 방의 신호 채널은 0025 ⑥ app.w_rt_rooms)에 물어요: 못 읽는 방 = 지운 방 = 없는 방 → 같은 "없음".
 */
export const w_rt_token = defineDoor<{ room: unknown }, LivePass>({
  name: "w_rt_token",
  mode: "read",
  open: "anyone",
  input: (args) => ({ ok: true, value: { room: args[0] } }),
  // 볼 수 있는 장소의 방(W5-①) — 볼 수 없는 장소의 방은 출입증도 없음 · 다른 방 신호 채널도 그 방들만(Y4)
  prep: (ctx, { room }) => roomPrep(ctx, room),
  run: async (ctx, { room }) => {
    const { tx } = ctx;
    const [r] = isIdLike(room) ? ((await tx`select id, world_id from app.w_rooms where id = ${room}`) as unknown as Raw[]) : [];
    const w = await peekWorld(ctx, r?.world_id ?? null);
    if (isFail(w)) return w;
    if (!r) return NOT_FOUND;
    const live = liveEnv();
    if (!live.ok) return done({ on: false as const });
    const id = r.id as string;
    const [t] = (await tx`select hear, say from app.w_rt_topics(${id})`) as unknown as { hear: string[]; say: string | null }[];
    if (!t) return NOT_FOUND;
    const hear = t.hear.slice(0, RT_TOKEN.topicsMax);
    const marks = await marksOf(tx, id, hear);
    const [turn] = (await tx`select changed_at from app.w_messages where room_id = ${id} and changed_at is not null order by changed_at desc limit 1`) as unknown as Raw[];
    const rooms = ((await tx`select room_id, topic from app.w_rt_rooms(${id}, ${RT_ROOMS})`) as unknown as Raw[]).map((x) => ({ id: x.room_id as string, topic: x.topic as string }));
    const { url, key } = live.env;
    return done({ on: true as const, url, key, token: mintPass(live.env, [...hear, ...rooms.map((x) => x.topic)], t.say, ctx.now, RT_TOKEN.ttlSec), ttl: RT_TOKEN.ttlSec, hear, say: t.say, marks, touch: turn ? iso(turn.changed_at) : null, rooms });
  },
});

/**
 * [실시간 확인]의 출입증 — 주인 · "세계형 홈 설정"을 맡은 공동 작성자. 붙어 보고 받아 보는 일은 **브라우저**가 해요(진짜 Supabase에 · features/world/admin/liveCheck.ts).
 * 채널은 그 사람의 확인 채널 하나뿐이라 세계의 글은 하나도 안 걸려요. 서명 열쇠는 답에 없어요.
 */
export const w_rt_probe = defineDoor<null, LiveProbe>({
  name: "w_rt_probe",
  mode: "read",
  open: "signed_in",
  reads: "server", // 실시간 표의 규칙 목록(pg_policies) — 사람마다 다른 것은 없어요
  input: () => ({ ok: true, value: null }),
  run: async (ctx) => {
    if (!isOk(can(ctx.viewer, "home.world_config"))) return FORBIDDEN;
    if (!(await readWorldHome(ctx.tx)).on) return WORLD_OFF;
    const live = liveEnv();
    if (!live.ok) return done({ ok: false as const, why: live.why });
    const [p] = (await ctx.tx`
      select count(*)::int as n from pg_catalog.pg_policies where schemaname = 'realtime' and tablename = 'messages' and policyname in ('w_listen', 'w_typing')`) as unknown as Raw[];
    const topic = probeTopic(live.env, ctx.viewer.id!);
    const { url, key } = live.env;
    return done({ ok: true as const, rule: Number(p!.n) === 2, url, key, topic, token: mintPass(live.env, [topic, `${topic}:t`], `${topic}:t`, ctx.now, LIVE_CHECK.ttlSec) });
  },
});

/** 확인용 글 하나 보내기(send) · 실시간 표에 남은 내 확인용 줄 지우기(sweep — 지운 글을 지울 수 있나도 같이 봐요: W2-③이 써요) */
export const w_rt_ping = defineDoor<{ what: unknown }, { n: number }>({
  name: "w_rt_ping",
  mode: "write",
  open: "signed_in",
  input: (args) => (args[0] === "send" || args[0] === "sweep" ? { ok: true, value: { what: args[0] } } : { ok: false, fail: invalid("what") }),
  run: async (ctx, { what }) => {
    if (!isOk(can(ctx.viewer, "home.world_config"))) return FORBIDDEN;
    if (!(await readWorldHome(ctx.tx)).on) return WORLD_OFF;
    const live = liveEnv();
    if (!live.ok) return done({ n: 0 });
    const topic = probeTopic(live.env, ctx.viewer.id!);
    if (what === "send") {
      await sendTo(ctx.tx, topic, "probe", { at: ctx.now.toISOString() });
      return done({ n: 1 });
    }
    const gone = await ctx.tx`delete from realtime.messages where topic = ${topic} returning 1`;
    return done({ n: gone.length });
  },
});
