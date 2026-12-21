/**
 * [실시간 확인](W2-② · D11-W2-2) — **이 브라우저가 진짜 Supabase 실시간에 붙어 보고** 되는 것과 막히는 것을 하나씩 봐요.
 * 채널은 확인하는 사람의 확인 채널뿐이라 세계의 글은 안 걸려요. 자동 시험(tests/db/live-real.test.ts)도 같은 함수를 진짜 서비스에 돌려요.
 */
import type { RealtimeChannel, RealtimeClient } from "@supabase/realtime-js";
import type { Result } from "@/lib/data/types";
import { LIVE_CHECK as T } from "@/lib/world/limits";
import { LV } from "@/lib/world/textLive";
import type { LiveProbe } from "@/lib/world/types";

export type CheckKey = keyof typeof LV.row;
/** ok = 됨 · false = 안 됨 · null = 앞 줄이 안 돼서 못 봄 */
export type CheckRow = { key: CheckKey; ok: boolean | null; note?: string };
type Doors = { probe: () => Promise<Result<LiveProbe>>; ping: (what: "send" | "sweep") => Promise<Result<{ n: number }>> };
type Make = typeof RealtimeClient;

const wait = (sec: number) => new Promise<void>((r) => setTimeout(r, sec * 1000));
const within = <V,>(p: Promise<V>, sec: number, late: V) => Promise.race([p, wait(sec).then(() => late)]);

/** 한 번 붙어 보기 — 붙으면 채널, 거절 · 늦으면 null(자리는 치워요) */
async function joinOnce(c: RealtimeClient, topic: string, priv: boolean, hear: (event: string) => void = () => {}): Promise<RealtimeChannel | null> {
  const ch = c.channel(topic, { config: { private: priv, broadcast: { self: false, ack: false } } });
  ch.on("broadcast", { event: "*" }, (m: { event: string }) => hear(m.event));
  const ok = await within(new Promise<boolean>((r) => void ch.subscribe((s) => r(s === "SUBSCRIBED"))), T.joinSec, false);
  if (!ok) void c.removeChannel(ch);
  return ok ? ch : null;
}
/**
 * 붙어야 하는 채널은 몇 번 해 봐요 — 한동안 안 쓴 실시간 서비스는 깨어나는 데 시간이 걸려서 처음 한 번은 늦을 수 있어요(늦은 것을 "안 됨"으로 말하지 않게).
 * 막혀야 하는 채널은 한 번만 봐요(tries = 1).
 */
async function joins(c: RealtimeClient, topic: string, priv: boolean, hear?: (event: string) => void, tries: number = T.joinTries): Promise<RealtimeChannel | null> {
  for (let i = 0; i < tries; i++) {
    const ch = await joinOnce(c, topic, priv, hear);
    if (ch) return ch;
  }
  return null;
}

/** null = 이 홈은 실시간 값을 안 넣었어요 · "failed" = 문이 답하지 않음 */
export async function checkLive(doors: Doors, Client: Make): Promise<CheckRow[] | null | "failed"> {
  const r = await doors.probe().catch(() => null);
  if (!r?.ok) return "failed";
  const p = r.data;
  if (!p.ok) return p.why === "none" ? null : [{ key: "env", ok: false, note: LV.fix[p.why] }];
  const rows: CheckRow[] = [{ key: "env", ok: true }, p.rule ? { key: "rule", ok: true } : { key: "rule", ok: false, note: LV.fix.rule }];
  const put = (key: CheckKey, ok: boolean | null, note?: string) => rows.push({ key, ok, ...(note ? { note } : {}) });

  const all: RealtimeClient[] = [];
  const open = async (token: string | null) => {
    const c = new Client(`${p.url.replace(/^http/, "ws")}/realtime/v1`, { params: { apikey: p.key }, reconnectAfterMs: () => 3_600_000 });
    all.push(c);
    if (token) await c.setAuth(token);
    return c;
  };
  try {
    // ① 붙기 · 서버가 보낸 글 받기
    const heard: string[] = [];
    let got: (() => void) | null = null;
    const ear = await open(p.token);
    const main = await joins(ear, p.topic, true, (e) => {
      heard.push(e);
      if (e === "probe") got?.();
    });
    put("join", !!main, main ? undefined : LV.fix.join);
    let arrived = false;
    if (main) {
      const t0 = Date.now();
      const come = new Promise<boolean>((ok) => (got = () => ok(true)));
      const sent = await doors.ping("send").catch(() => null);
      arrived = !!sent?.ok && (await within(come, T.arriveSec, false));
      put("arrive", arrived, arrived ? LV.ms(Date.now() - t0) : LV.fix.arrive);
    } else put("arrive", null);

    // ② 막혀야 하는 것 — 붙기가 안 되면 "막혔다"고 말할 수 없어서 못 봄으로
    if (main) {
      put(...deny("other", !(await joins(await open(p.token), `${p.topic}x`, true, undefined, 1))));
      put(...deny("bare", !(await joins(await open(null), p.topic, true, undefined, 1))));
      const mouth = await open(p.token);
      const talk = await joins(mouth, p.topic, true);
      await talk?.send({ type: "broadcast", event: "forged", payload: {} });
      await wait(T.quietSec);
      put(...deny("forge", !!talk && !heard.includes("forged")));
      // ③ 쓰는 중 — 이 채널에만 브라우저가 보낼 수 있어요
      let typed: (() => void) | null = null;
      const come = new Promise<boolean>((ok) => (typed = () => ok(true)));
      const a = await joins(ear, `${p.topic}:t`, true, (e) => e === "typing" && typed?.());
      const b = await joins(mouth, `${p.topic}:t`, true);
      if (a && b) await b.send({ type: "broadcast", event: "typing", payload: {} });
      const ok = !!a && !!b && (await within(come, T.arriveSec, false));
      put("typing", ok, ok ? undefined : LV.fix.typing);
    } else for (const k of ["other", "bare", "forge", "typing"] as const) put(k, null);

    // ④ 공개 채널 — 꺼져 있어야 해요
    const pub = await joins(await open(p.token), `${p.topic}:open`, false, undefined, 1);
    put("open", main ? !pub : pub ? false : null, pub ? LV.fix.open : undefined);

    // ⑤ 실시간 표에 남은 글을 지울 수 있나(귓속말을 지우는 W2-③이 써요)
    const sweep = await doors.ping("sweep").catch(() => null);
    put("sweep", arrived ? !!sweep?.ok && sweep.data.n > 0 : null, arrived && !(sweep?.ok && sweep.data.n > 0) ? LV.fix.sweep : undefined);
  } finally {
    for (const c of all) void c.disconnect();
  }
  return rows;
}
const deny = (key: CheckKey, ok: boolean): [CheckKey, boolean, string | undefined] => [key, ok, ok ? undefined : LV.fix.danger];
