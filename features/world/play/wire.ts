/** Supabase 실시간에 붙는 곳(W2-② · ③) — 이 파일만 @supabase/realtime-js를 알아요. 쓰는 홈의 플레이 화면에서만 내려받아요(따로 나눈 묶음) */
import type { RealtimeChannel } from "@supabase/realtime-js";
import type { LivePass } from "@/lib/world/types";
import type { Wire, WireOn } from "./liveLink";

type On = Extract<LivePass, { on: true }>;
const PRIVATE = { config: { private: true, broadcast: { self: false, ack: false } } };
/** 채널마다 듣는 소식 — "캐릭터의 겉이 바뀜"은 방 전체(a)만 · "새로 받기"(room)는 방 전체와 그 캐릭터만의 채널(편지가 도착함 — W7-③) */
const EVENTS = { a: ["line", "fix", "room", "char"], own: ["line", "fix", "room"], t: ["typing"], b: ["new"] } as const;

export async function openWire(p: On, on: WireOn): Promise<Wire> {
  const { RealtimeClient } = await import("@supabase/realtime-js");
  const client = new RealtimeClient(`${p.url.replace(/^http/, "ws")}/realtime/v1`, { params: { apikey: p.key }, reconnectAfterMs: () => 3_600_000 });
  await client.setAuth(p.token);
  let closed = false;
  let typing: RealtimeChannel | null = null;
  let talking = false;
  const down = () => {
    if (!closed) on.down();
  };
  const join = (topic: string, events: readonly string[], got: (event: string, payload: unknown) => void, ok: () => void, bad: () => void): RealtimeChannel => {
    const ch = client.channel(topic, PRIVATE);
    for (const event of events) ch.on("broadcast", { event }, (m: { payload?: unknown }) => !closed && got(event, m.payload));
    return ch.subscribe((s) => (closed ? undefined : s === "SUBSCRIBED" ? ok() : bad()));
  };
  /** 채널 이름의 끝(w:열쇠: 뒤) = 갈래 */
  const tail = (topic: string) => topic.split(":").slice(2).join(":");
  const talk = p.hear.filter((x) => tail(x) !== "t");
  const t = p.hear.find((x) => tail(x) === "t");
  if (!talk.some((x) => tail(x) === "a") || !t) throw new Error("topics");
  // 글 채널 모두에 붙은 다음에야 "붙었어요" — 그때 놓친 글을 받아서 귓속말도 사이에 빠지지 않게
  const wait = new Set(talk);
  typing = join(t, EVENTS.t, (e, x) => on.got(e, x, "t"), () => (talking = true), down);
  for (const topic of talk) {
    const s = tail(topic);
    join(topic, s === "a" ? EVENTS.a : EVENTS.own, (e, x) => on.got(e, x, s), () => wait.delete(topic) && !wait.size && on.joined(), down);
  }
  // 다른 방의 신호 — 못 붙어도 대화에는 지장이 없어서 끊지 않아요
  const others = new Map<string, RealtimeChannel>();
  const follow = (rooms: On["rooms"]) => {
    const want = new Map(rooms.map((r) => [r.topic, r.id]));
    for (const [topic, ch] of others) {
      if (want.has(topic)) continue;
      others.delete(topic);
      void client.removeChannel(ch);
    }
    for (const [topic, room] of want) if (!others.has(topic)) others.set(topic, join(topic, EVENTS.b, () => on.bump(room), () => undefined, () => undefined));
  };
  follow(p.rooms);
  return {
    auth: (next) => void client.setAuth(next.token).then(() => !closed && follow(next.rooms)).catch(down),
    // 붙기 전에 보내면 라이브러리가 다른 길(HTTP)로 보내려 해서, 붙은 뒤에만
    say: (event, payload) => {
      if (talking && !closed) void typing?.send({ type: "broadcast", event, payload });
    },
    close: () => {
      closed = true;
      void client.disconnect();
    },
  };
}
