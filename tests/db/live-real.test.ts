import { readFileSync } from "node:fs";
import { join } from "node:path";
import { RealtimeClient, type RealtimeChannel } from "@supabase/realtime-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { checkLive } from "@/features/world/admin/liveCheck";
import { liveEnv } from "@/lib/server/env";
import { _setHashCostForTests } from "@/lib/server/password";
import { mintPass } from "@/lib/world/server/live";
import type { LiveLine, LivePass, MsgLine } from "@/lib/world/types";
import { PERSON_ID } from "../seed/people";
import { P, R, seedPlay } from "../seed/playSeed";
import { SEED_HASH_LOGN, delegatesOf } from "../seed/seedDb";
import { W, clearWorlds, seedWorlds } from "../seed/worldSeed";
import { browserKit, restoreDb, snapshotDb, type Browser, type LOGIN, type Snap } from "./browser";
import { ROOT, connect } from "./helpers";

/**
 * 진짜 Supabase 실시간 서비스로 하는 시험(W2-② · D11-W2-2) — 자동 시험의 Supabase 묶음에서만 돌아요(REALTIME_TEST=1).
 * 우리 문이 만든 출입증 · 우리 변경 파일이 단 규칙 · 제어판의 [실시간 확인]과 같은 함수를 그대로 써요.
 * 이 묶음의 열쇠는 누구나 아는 연습용 값이고, 서명 열쇠는 돌릴 때마다 새로 만들어요.
 */
const RUN = process.env.REALTIME_TEST === "1";
const sql = connect(6);
_setHashCostForTests(SEED_HASH_LOGN);
const { Browser } = browserKit(sql);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
type On = Extract<LivePass, { on: true }>;

let snap: Snap;
const who = new Map<string, Browser>();
async function call(p: "guest" | keyof typeof LOGIN, door: string, ...args: unknown[]) {
  let b = who.get(p);
  if (!b) {
    b = new Browser();
    if (p !== "guest") await b.signIn(p);
    who.set(p, b);
  }
  return (await b.call(door, ...args)).body;
}
let n = 0;
const key = () => `t-real-${String(++n).padStart(16, "0")}`;
const pass = async (p: "guest" | keyof typeof LOGIN, room: string) => (await call(p, "w_rt_token", room)).data as On;
const say = (text: string, room: string = R.open) => call("co", "w_msg_send", room, { t: "char", id: P.one }, text, key());

const clients: RealtimeClient[] = [];
type Ear = { got: { event: string; payload: LiveLine & { c?: string } }[]; status: string; ch: RealtimeChannel; client: RealtimeClient; closed: () => boolean };
async function listen(url: string, apikey: string, token: string | null, topic: string, priv = true): Promise<Ear> {
  const client = new RealtimeClient(`${url.replace(/^http/, "ws")}/realtime/v1`, { params: { apikey }, reconnectAfterMs: () => 3_600_000 });
  clients.push(client);
  if (token) await client.setAuth(token);
  const got: Ear["got"] = [];
  const states: string[] = [];
  const ch = client.channel(topic, { config: { private: priv, broadcast: { self: false, ack: false } } });
  ch.on("broadcast", { event: "*" }, (m) => got.push({ event: m.event, payload: m.payload as never }));
  const status = await new Promise<string>((r) => {
    setTimeout(() => r("LATE"), 12_000);
    ch.subscribe((s, e) => (states.push(s), r(s === "SUBSCRIBED" ? s : `${s} ${e?.message ?? ""}`)));
  });
  return { got, status, ch, client, closed: () => states.some((s) => s !== "SUBSCRIBED") };
}
const until = async (ok: () => boolean, ms = 8000) => {
  for (let t = 0; t < ms && !ok(); t += 50) await sleep(50);
  return ok();
};

beforeAll(async () => {
  if (!RUN) return;
  process.env.SUPABASE_URL = process.env.API_URL;
  process.env.SUPABASE_PUBLISHABLE_KEY = process.env.PUBLISHABLE_KEY || process.env.ANON_KEY;
  process.env.REALTIME_SIGNING_KEY = JSON.stringify(JSON.parse(readFileSync(join(ROOT, "tests/supabase/supabase/signing_keys.json"), "utf8"))[0]);
  snap = await snapshotDb(sql);
  await sql`update app.home_private set delegates = ${sql.json(delegatesOf("all"))}`;
  await seedWorlds(sql);
  await seedPlay(sql);
  console.log(`[실시간] 규칙 달기: ${(await sql`select app.w_rt_setup() as r`)[0]!.r} · 열쇠: ${process.env.PUBLISHABLE_KEY ? "공개 열쇠(sb_publishable_)" : "옛 열쇠(anon)"}`);
  // 서비스가 잠에서 깰 때까지(처음 붙을 때 실시간 표의 그날 자리도 생겨요)
  for (let i = 0; i < 20; i++) {
    const p = await pass("guest", R.open);
    const e = await listen(p.url, p.key, p.token, p.hear[0]!);
    console.log(`[실시간] 첫 붙기 ${i + 1}번째: ${e.status}`);
    if (e.status === "SUBSCRIBED") break;
    await sleep(3000);
  }
}, 180_000);
afterAll(async () => {
  for (const c of clients) void c.disconnect();
  if (RUN) {
    await clearWorlds(sql);
    await restoreDb(sql, snap);
    for (const k of ["SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY", "REALTIME_SIGNING_KEY"]) delete process.env[k];
  }
  await sql.end();
});

describe.skipIf(!RUN)("W2-② — 진짜 실시간 서비스", () => {
  it("우리 출입증으로 붙고 · 보낸 글이 바로 와요(읽기 문과 같은 칸) · 빠르기", { timeout: 60_000 }, async () => {
    const [g, c] = [await pass("guest", R.open), await pass("co2", R.open)];
    const ears = [await listen(g.url, g.key, g.token, g.hear[0]!), await listen(c.url, c.key, c.token, c.hear[0]!)];
    expect(ears.map((e) => e.status)).toEqual(["SUBSCRIBED", "SUBSCRIBED"]);
    const times: number[] = [];
    for (let i = 0; i < 12; i++) {
      const t = Date.now();
      expect((await say(`빠르기 ${i}`)).ok).toBe(true);
      const saved = Date.now() - t;
      expect(await until(() => ears.every((e) => e.got.filter((m) => m.event === "line").length > i)), `${i}번째 글`).toBe(true);
      times.push(Date.now() - t);
      void saved;
    }
    const lines = ears[0]!.got.map((m) => m.payload);
    expect(lines.map((l) => l.l.text)).toEqual(Array.from({ length: 12 }, (_, i) => `빠르기 ${i}`));
    for (let i = 1; i < lines.length; i++) expect(lines[i]!.prev).toBe(lines[i - 1]!.l.at);
    const read = ((await call("guest", "w_msgs", R.open, null)).data as { lines: MsgLine[] }).lines.at(-1);
    expect(lines.at(-1)!.l).toEqual(read);
    const s = times.slice(2).sort((a, b) => a - b);
    console.log(`[실시간] 보내기를 누른 때 → 두 사람에게 닿기: 가운데 ${s[5]}ms · 가장 느림 ${s.at(-1)}ms(같은 컴퓨터 안)`);
  });

  it("막힐 것: 출입증 없이 · 다른 방 · GM 채널 · 남의 캐릭터 · 다른 열쇠로 서명한 것 · 끝난 것", { timeout: 120_000 }, async () => {
    const g = await pass("guest", R.open);
    const k = g.hear[0]!.split(":")[1];
    const other = (await sql`select rt_key from app.w_rooms where id = ${R.secret}`)[0]!.rt_key;
    const env = liveEnv();
    if (!env.ok) throw new Error(env.why);
    const { generateKeyPairSync } = await import("node:crypto");
    const fake = { ...(generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export({ format: "jwk" }) as typeof env.env.jwk), kid: env.env.jwk.kid };
    const tries: [string, string | null, string][] = [
      ["출입증 없이", null, g.hear[0]!],
      ["다른 방", g.token, `w:${other}:a`],
      ["GM 채널", g.token, `w:${k}:g`],
      ["남의 캐릭터", g.token, `w:${k}:c:${P.one}`],
      ["다른 열쇠", mintPass({ ...env.env, jwk: fake }, g.hear, null, new Date(), 300), g.hear[0]!],
      ["끝난 출입증", mintPass(env.env, g.hear, null, new Date(Date.now() - 600_000), 300), g.hear[0]!],
    ];
    for (const [name, token, topic] of tries) expect((await listen(g.url, g.key, token, topic)).status, name).not.toBe("SUBSCRIBED");
  });

  it("꾸며 보내기는 글 채널에 안 가고 · 쓰는 중은 쓸 수 있는 사람만", { timeout: 60_000 }, async () => {
    const [g, c] = [await pass("guest", R.open), await pass("co", R.open)];
    const main = await listen(g.url, g.key, g.token, g.hear[0]!);
    const typ = await listen(g.url, g.key, g.token, g.hear[1]!);
    const cMain = await listen(c.url, c.key, c.token, c.hear[0]!);
    await cMain.ch.send({ type: "broadcast", event: "line", payload: { l: { text: "꾸민 글" } } });
    const gTyp = typ.ch;
    const cTyp = await listen(c.url, c.key, c.token, c.hear[1]!);
    await gTyp.send({ type: "broadcast", event: "typing", payload: { c: P.one, on: true } });
    await sleep(2000);
    expect([main.got, cTyp.got], "글 채널 · 구경꾼의 쓰는 중").toEqual([[], []]);
    await cTyp.ch.send({ type: "broadcast", event: "typing", payload: { c: P.one, on: true } });
    expect(await until(() => typ.got.length === 1), "쓸 수 있는 사람의 쓰는 중").toBe(true);
    expect(typ.got[0]).toMatchObject({ event: "typing", payload: { c: P.one, on: true } });
  });

  it("방에서 빠진 사람: 이어져 있던 옛 출입증으로 그 뒤의 글이 하나도 안 와요 · 남은 사람은 새 출입증으로 이어져요", { timeout: 60_000 }, async () => {
    expect((await call("member1", "w_room_chars", R.secret, { add: [P.two] }, key())).ok).toBe(true);
    const out = await pass("co2", R.secret);
    const ear = await listen(out.url, out.key, out.token, out.hear[0]!);
    expect(ear.status).toBe("SUBSCRIBED");
    expect((await call("member1", "w_room_chars", R.secret, { remove: [P.two] }, key())).ok).toBe(true);
    const stay = await pass("co", R.secret);
    const kept = await listen(stay.url, stay.key, stay.token, stay.hear[0]!);
    expect((await say("빠진 뒤의 글", R.secret)).ok).toBe(true);
    expect(await until(() => kept.got.some((m) => m.payload.l?.text === "빠진 뒤의 글"))).toBe(true);
    await sleep(1000);
    expect(ear.got.map((m) => m.event)).toEqual(["room"]);
  });

  it("새 출입증으로 바꿔 끼우면 이어진 채로 · 출입증이 끝나면 끊겨요", { timeout: 60_000 }, async () => {
    const env = liveEnv();
    if (!env.ok) throw new Error(env.why);
    const g = await pass("guest", R.open);
    const short = () => mintPass(env.env, g.hear, null, new Date(), 8);
    const [a, b] = [await listen(g.url, g.key, short(), g.hear[0]!), await listen(g.url, g.key, short(), g.hear[0]!)];
    await sleep(3000);
    await a.client.setAuth(g.token);
    await sleep(9000);
    expect((await say("바꿔 끼운 뒤")).ok).toBe(true);
    expect(await until(() => a.got.length === 1), "새것으로 바꾼 사람").toBe(true);
    expect([b.got.length, b.closed()], "끝난 사람").toEqual([0, true]);
  });

  it("[실시간 확인]과 같은 함수: 공개 채널 줄만 빼고 모두 됨(이 묶음은 공개 채널을 끌 수 없어서 — 켜져 있다는 것을 알아채는지를 봐요)", { timeout: 120_000 }, async () => {
    const rows = await checkLive({ probe: () => call("owner", "w_rt_probe") as never, ping: (w) => call("owner", "w_rt_ping", w) as never }, RealtimeClient);
    console.log(`[실시간] 확인: ${Array.isArray(rows) ? rows.map((r) => `${r.key}=${r.ok}${r.key === "arrive" ? `(${r.note})` : ""}`).join(" · ") : rows}`);
    const by = Object.fromEntries((rows as { key: string; ok: boolean | null }[]).map((r) => [r.key, r.ok]));
    expect(by).toEqual({ env: true, rule: true, join: true, arrive: true, other: true, bare: true, forge: true, typing: true, open: false, sweep: true });
    void PERSON_ID;
    void W;
  });
});
