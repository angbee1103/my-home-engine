import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { _setHashCostForTests } from "@/lib/server/password";
import { RT_TOKEN } from "@/lib/world/limits";
import type { LivePass, LiveProbe, MsgPage } from "@/lib/world/types";
import { SHEET } from "../access/sheet";
import { peopleOf, type Person } from "../access/types";
import { PERSON_ID } from "../seed/people";
import { P, R, seedPlay } from "../seed/playSeed";
import { SEED_HASH_LOGN, delegatesOf } from "../seed/seedDb";
import { W, clearWorlds, seedWorlds } from "../seed/worldSeed";
import { browserKit, restoreDb, snapshotDb, type Browser, type LOGIN, type Snap } from "./browser";
import { asOutside, asReader, connect, rolledBack } from "./helpers";
import { canSend, fakeLiveEnv, readPass, sentAll } from "./live";

/**
 * 정답지 — 세계형 W2-②(실시간 · D11-W2-2). 출입증 · 채널의 잠금 규칙 · 실려 가는 것 · 채널 바꾸기를 DB와 문으로 봐요.
 * 진짜 Supabase 실시간 서비스로 하는 시험은 tests/db/live-real.test.ts, 화면은 tests/screens-real/world4-live.spec.ts.
 */
const sql = connect(8);
_setHashCostForTests(SEED_HASH_LOGN);
const { Browser } = browserKit(sql);
const env = fakeLiveEnv();
const id = (who: Person) => PERSON_ID[who]!;
const NONE = { ok: false, error: "notfound" };
const line = (n: string) => SHEET.find((l) => l.id === n)!;
let seq = 0;
const key = () => `t-live-${String(++seq).padStart(16, "0")}`;

let snap: Snap;
let send = true;
let browsers = new Map<string, Browser>();
async function as(who: Person): Promise<Browser> {
  if (who === "guest" || who === "left") return new Browser();
  const had = browsers.get(who);
  if (had) return had;
  const b = new Browser();
  await b.signIn(who as keyof typeof LOGIN);
  browsers.set(who, b);
  return b;
}
const call = async (who: Person, door: string, ...args: unknown[]) => (await (await as(who)).call(door, ...args)).body;
type On = Extract<LivePass, { on: true }>;
const pass = async (who: Person, room: string = R.open) => {
  const r = await call(who, "w_rt_token", room);
  expect(r.ok, `${who} ${room}`).toBe(true);
  return r.data as On;
};
const say = (who: Person, room: string, as_: unknown, text = "안녕하세요") => call(who, "w_msg_send", room, as_, text, key());
const me = (c: string) => ({ t: "char", id: c });
const rt = async (room: string) => (await sql`select rt_key from app.w_rooms where id = ${room}`)[0]!.rt_key as string;
const sent = async () => (send ? sentAll(sql) : []);

/** 채널에 붙기 · 보내기를 실시간 서비스가 하는 것과 같은 물음으로(그 출입증의 사람이 되어 · 채널 이름을 설정 값에) */
const hears = async (claims: object | null, topic: string) => {
  const r = await asOutside(sql, "authenticated", claims as never, async (tx) => {
    await tx`reset role`;
    await tx`select set_config('realtime.topic', ${topic}, true)`;
    const [m] = await tx`insert into realtime.messages (topic, extension, private, event, payload) values (${topic}, 'broadcast', true, 'x', '{}') returning id`;
    await tx`set local role authenticated`;
    return tx`select id from realtime.messages where id = ${m!.id as string}`;
  });
  return r.kind === "rows" && r.rows.length === 1;
};
const speaks = async (claims: object | null, topic: string) => {
  const r = await asOutside(sql, "authenticated", claims as never, async (tx) => {
    await tx`select set_config('realtime.topic', ${topic}, true)`;
    await tx`insert into realtime.messages (topic, extension, private) values (${topic}, 'broadcast', true)`;
    return [];
  });
  return r.kind === "rows";
};

beforeAll(async () => {
  snap = await snapshotDb(sql);
  send = await canSend(sql);
  if (!send) console.log("[W2-2] 이 DB는 실시간 표에 남기지 못해요 — 실려 가는 것을 보는 줄은 tests/db/live-real.test.ts이 봐요");
});
beforeEach(async () => {
  await restoreDb(sql, snap);
  browsers = new Map();
  await sql`update app.home_private set delegates = ${sql.json(delegatesOf("all"))}`;
  await sql`delete from app.rate_counters`;
  await seedWorlds(sql);
  await seedPlay(sql);
  if (send) await sql`delete from realtime.messages`;
  env.set();
});
afterAll(async () => {
  env.clear();
  await clearWorlds(sql);
  await restoreDb(sql, snap);
  await sql.end();
});

const PROBES: Record<string, () => Promise<void>> = {
  Y21: async () => {
    for (const who of peopleOf(line("Y21"))) for (const room of [R.duo, R.hide, R.done, R.shut, "no-such", null, 3]) {
      if (who === "co2" && room === R.shut) continue; // 닫힌 세계의 참여자예요
      expect(await call(who, "w_rt_token", room), `${who} ${room}`).toEqual(NONE);
    }
  },
  "Y21-topics": async () => {
    const k = await rt(R.open);
    const base = [`w:${k}:a`, `w:${k}:t`];
    const want: Partial<Record<Person, string[]>> = { guest: base, owner: base, co: [...base, `w:${k}:c:${P.one}`], co2: [...base, `w:${k}:c:${P.two}`], world_only: [...base, `w:${k}:c:${P.dead}`], member1: [...base, `w:${k}:g`] };
    for (const who of peopleOf(line("Y21-topics"))) {
      const p = await pass(who);
      expect(p.hear, who).toEqual(want[who]);
      const { head, claims, good } = readPass(p.token, env.jwk);
      expect([good, head], who).toEqual([true, { alg: "ES256", typ: "JWT", kid: "test-kid" }]);
      expect(claims, who).toEqual({ role: "authenticated", aud: "authenticated", iat: expect.any(Number), exp: claims.iat + RT_TOKEN.ttlSec, w_t: [...p.hear, ...p.rooms.map((r) => r.topic)], ...(p.say ? { w_s: p.say } : {}) });
      expect(JSON.stringify(claims), `${who} 사람 번호는 표시에 없어요`).not.toContain(id(who) ?? "guest");
      // 안쪽 읽기로 물어도 같은 답
      const got = await asReader(sql, id(who), (tx) => tx`select hear from app.w_rt_topics(${R.open})`);
      expect(got.kind === "rows" && got.rows[0]!.hear, who).toEqual(want[who]);
      for (const room of [R.duo, R.hide]) {
        const r = await asReader(sql, id(who), (tx) => tx`select 1 from app.w_rt_topics(${room})`);
        expect(r.kind === "rows" && r.rows.length, `${who} ${room}`).toBe(who === "co" || who === "member1" ? 1 : 0);
      }
    }
  },
  Y23: async () => {
    if (!send) return;
    const p = await pass("co");
    const { claims } = readPass(p.token, env.jwk);
    for (const t of p.hear) expect(await hears(claims, t), `듣기 ${t}`).toBe(true);
    for (const t of p.hear) expect(await speaks(claims, t), `보내기 ${t}`).toBe(t === p.say);
    const other = await rt(R.gm);
    for (const t of [`w:${other}:a`, `w:${await rt(R.open)}:g`, `w:${await rt(R.open)}:c:${P.two}`, "w:", "", "public"]) expect([await hears(claims, t), await speaks(claims, t)], t).toEqual([false, false]);
    for (const c of [null, {}, { role: "authenticated" }, { role: "authenticated", w_t: [] }]) expect([await hears(c, p.hear[0]!), await speaks(c, p.hear[1]!)], JSON.stringify(c)).toEqual([false, false]);
    for (const role of ["anon", "authenticated"] as const) {
      const r = await asOutside(sql, role, null, (tx) => tx`select 1 from realtime.messages`);
      expect(r.kind === "denied" || r.rows.length === 0, role).toBe(true);
    }
  },
  Y24: async () => {
    expect((await call("member1", "w_room_chars", R.secret, { add: [P.two] }, key())).ok).toBe(true);
    const p = await pass("co2", R.secret);
    expect(p.ttl).toBe(RT_TOKEN.ttlSec);
    const { claims } = readPass(p.token, env.jwk);
    expect(claims.exp - claims.iat).toBe(300);
    expect((await call("member1", "w_room_chars", R.secret, { remove: [P.two] }, key())).ok).toBe(true);
    expect(await call("co2", "w_rt_token", R.secret)).toEqual(NONE);
  },
  Y26: async () => {
    /** 옛 출입증의 채널로 간 것 — 바꾼 뒤의 글이 하나도 없어야 해요 */
    const late = async (why: string, old: string[], room: string) => {
      expect((await rt(room)), `${why} 열쇠`).not.toBe(old[0]!.split(":")[1]);
      await say("member1", room, { t: "acct" }, "CANARY-LATE");
      for (const s of await sent()) if (old.includes(s.topic)) expect(JSON.stringify(s.payload), `${why}`).not.toContain("CANARY-LATE");
    };
    expect((await call("member1", "w_room_chars", R.secret, { add: [P.two] }, key())).ok).toBe(true);
    let old = (await pass("co2", R.secret)).hear;
    expect((await say("co", R.secret, me(P.one), "빠지기 전의 글")).ok).toBe(true);
    await call("member1", "w_room_chars", R.secret, { remove: [P.two] }, key());
    if (send) {
      // 옛 채널에 남은 것은 '새로 받아요' 신호 하나뿐 — 보관된 글은 지우고(다시 받기로도 못 봄) · 빠졌다는 줄도 새 채널로만
      expect((await sentAll(sql)).filter((s) => old.includes(s.topic)).map((s) => s.event)).toEqual(["room"]);
    }
    await late("방에서 뺌", old, R.secret);
    // 세계에서 나감 — 그 세계의 열린 방 모두
    const duo = await rt(R.duo);
    old = (await pass("co2", R.open)).hear;
    expect((await call("co2", "w_leave", W.guest, key())).ok).toBe(true);
    await late("세계에서 나감", old, R.open);
    expect(await rt(R.duo)).not.toBe(duo);
    // 공동 GM에서 내림
    old = (await pass("member2", R.hide)).hear;
    expect((await call("member1", "w_cogm_set", W.guest, id("member2"), false, key())).ok).toBe(true);
    await late("공동 GM에서 내림", old, R.hide);
    // 구경을 좁힘
    old = (await pass("guest", R.open)).hear;
    const r = await call("member1", "w_save", W.guest, { spec: { from: "guest", to: "no" } }, key());
    expect(r.ok, JSON.stringify(r)).toBe(true);
    await late("구경을 좁힘", old, R.open);
    // 홈에서 내보냄
    old = (await pass("co", R.duo)).hear;
    expect((await call("owner", "member_kick", id("co"))).ok).toBe(true);
    await late("홈에서 내보냄", old, R.duo);
  },
  Y27: async () => {
    // 공개 채널에 붙어 보는 일은 브라우저가 해요(features/world/admin/liveCheck.ts · tests/db/live-real.test.ts). 여기서는 문이 확인에 필요한 것을 다 주는지만
    const p = (await call("owner", "w_rt_probe")).data as Extract<LiveProbe, { ok: true }>;
    expect(p).toMatchObject({ ok: true, rule: true, url: "http://127.0.0.1:54399", key: process.env.SUPABASE_PUBLISHABLE_KEY });
    expect(readPass(p.token, env.jwk).claims).toMatchObject({ w_t: [p.topic, `${p.topic}:t`], w_s: `${p.topic}:t` });
    if (send) expect(await hears(readPass(p.token, env.jwk).claims, `w:${await rt(R.open)}:a`), "세계의 글은 안 들려요").toBe(false);
  },
  Y38: async () => {
    if (!send) return;
    const before = (await call("guest", "w_msgs", R.open, null)).data as MsgPage;
    expect((await say("co", R.open, me(P.one), "하나의 새 글")).ok).toBe(true);
    const all = await sentAll(sql);
    const k = await rt(R.open);
    expect(all.map((s) => [s.topic, s.event, s.private])).toEqual([[`w:${k}:a`, "line", true], [`w:${k}:b`, "new", true]]);
    // 실려 간 줄 = 읽기 문이 주는 줄과 글자까지 같아요
    const now = ((await call("guest", "w_msgs", R.open, null)).data as MsgPage).lines.at(-1);
    expect(all[0]!.payload).toMatchObject({ l: now, prev: before.lines.at(-1)!.at });
    expect(Object.keys(all[0]!.payload).filter((x) => x !== "id").sort()).toEqual(["l", "prev"]);
    const text = JSON.stringify(all);
    for (const no of [id("co"), "author", "seq", "rt_key", "CANARY-WH", "CANARY-GO"]) expect(text, no).not.toContain(no);
    // 저장이 없던 일이 되면 안 가요
    await rolledBack(sql, async (tx) => tx`select app.w_rt_send(${`w:${k}:a`}, 'line', '{}'::jsonb)`);
    expect((await sentAll(sql)).length).toBe(2);
  },
  Y39: async () => {
    for (const who of peopleOf(line("Y39"))) expect((await pass(who)).say, who).toBeNull();
    const can = await pass("co");
    expect(can.say).toBe(can.hear[1]);
    expect((await pass("co", R.done)).say, "완료한 방").toBeNull();
    const { claims } = readPass((await pass("guest")).token, env.jwk);
    if (send) for (const t of claims.w_t) expect(await speaks(claims, t), `구경꾼이 ${t}`).toBe(false);
    await sql`update app.w_worlds set status = 'done' where id = ${W.guest}`;
    expect((await pass("co")).say, "완결 세계").toBeNull();
  },
  Y40: async () => {
    for (const who of peopleOf(line("Y40"))) expect((await asReader(sql, id(who), (tx) => tx`select rt_key from app.w_rooms`)).kind, who).toBe("denied");
  },
  Y41: async () => {
    await sql`update app.home_private set delegates = delegates || '{"world": false}'::jsonb`;
    for (const who of peopleOf(line("Y41"))) expect(await call(who, "w_rt_probe"), who).toMatchObject({ ok: false, error: who === "member1" || who === "co" ? "forbidden" : expect.any(String) });
    await sql`update app.home_private set delegates = ${sql.json(delegatesOf("all"))}`;
    for (const who of ["owner", "co"] as const) {
      const r = await call(who, "w_rt_probe");
      expect(r.ok, who).toBe(true);
      for (const no of [env.jwk.d!, "REALTIME_SIGNING_KEY"]) expect(JSON.stringify(r), who).not.toContain(no);
    }
    const [a, b] = [(await call("owner", "w_rt_probe")).data as { topic: string }, (await call("co", "w_rt_probe")).data as { topic: string }];
    expect(a.topic, "확인 채널은 사람마다 따로").not.toBe(b.topic);
  },
  "Y41-ping": async () => {
    await sql`update app.home_private set delegates = delegates || '{"world": false}'::jsonb`;
    for (const who of peopleOf(line("Y41-ping"))) for (const what of ["send", "sweep"]) expect((await call(who, "w_rt_ping", what)).ok, who).toBe(false);
    expect(await sent()).toEqual([]);
    for (const x of [null, "x", {}]) expect(await call("owner", "w_rt_ping", x)).toEqual({ ok: false, error: "invalid", fields: ["what"] });
    expect((await call("owner", "w_rt_ping", "send")).ok).toBe(true);
    if (!send) return;
    const p = (await call("owner", "w_rt_probe")).data as { topic: string };
    expect((await sentAll(sql)).map((s) => [s.topic, s.event])).toEqual([[p.topic, "probe"]]);
    await sql`select app.w_rt_send('w:남의 것', 'line', '{}'::jsonb)`;
    expect(await call("owner", "w_rt_ping", "sweep")).toEqual({ ok: true, data: { n: 1 } });
    expect((await sentAll(sql)).length, "남의 줄은 그대로").toBe(1);
  },
};

describe("정답지 — 세계형 W2-②", () => {
  const mine = SHEET.filter((l) => l.since === "W2-2");
  it("정답지의 줄과 해 보는 일이 하나도 빠짐없이 맞아요", () => {
    expect(Object.keys(PROBES).sort()).toEqual(mine.map((l) => l.id).sort());
  });
  it.each(mine.map((l) => [l.id, l.say] as const))("%s: %s", async (n) => {
    await PROBES[n]!();
  });
});

describe("W2-② — 실시간", () => {
  it("값을 안 넣은 홈: 출입증은 '안 써요' · 아무것도 안 보내고 · 채널 바꾸기는 그대로 해요(나중에 켜도 옛 이름이 안 남게)", async () => {
    env.clear();
    expect(await call("co", "w_rt_token", R.open)).toEqual({ ok: true, data: { on: false } });
    expect(await call("co2", "w_rt_token", R.duo)).toEqual(NONE);
    expect(await call("owner", "w_rt_probe")).toEqual({ ok: true, data: { ok: false, why: "none" } });
    const k = await rt(R.open);
    expect((await say("co", R.open, me(P.one))).ok).toBe(true);
    expect((await call("co", "w_room_chars", R.open, { remove: [P.two] }, key())).ok).toBe(true);
    expect(await sent()).toEqual([]);
    expect(await rt(R.open)).not.toBe(k);
  });

  it("값이 틀린 홈: 무엇이 틀렸는지 말하고 · 비밀 열쇠를 공개 자리에 넣으면 안 내보내요", async () => {
    const why = async () => (await call("owner", "w_rt_probe")).data;
    process.env.SUPABASE_PUBLISHABLE_KEY = ["sb", "secret", "0".repeat(24)].join("_");
    expect(await why()).toEqual({ ok: false, why: "key" });
    process.env.SUPABASE_PUBLISHABLE_KEY = `x.${Buffer.from('{"role":"service_role"}').toString("base64url")}.y`;
    expect(await why()).toEqual({ ok: false, why: "key" });
    env.set();
    for (const bad of ["", "{}", "x", JSON.stringify({ ...env.jwk, d: "short" }), JSON.stringify({ ...env.jwk, kid: "" })]) {
      process.env.REALTIME_SIGNING_KEY = bad;
      expect(await why(), bad.slice(0, 10)).toEqual({ ok: false, why: "sign" });
      expect(await call("co", "w_rt_token", R.open)).toEqual({ ok: true, data: { on: false } });
    }
    env.set();
    delete process.env.SUPABASE_URL;
    const had = process.env.POSTGRES_URL;
    process.env.POSTGRES_URL = "postgres://postgres.abcdefghijklmnopqrst:pw@aws-0-x.pooler.supabase.com:6543/postgres";
    expect(await why()).toMatchObject({ ok: true, url: "https://abcdefghijklmnopqrst.supabase.co" });
    process.env.POSTGRES_URL = "postgres://x:y@127.0.0.1:5432/z";
    expect(await why()).toEqual({ ok: false, why: "url" });
    if (had === undefined) delete process.env.POSTGRES_URL;
    else process.env.POSTGRES_URL = had;
  });

  it("방의 소식: 이름 · 넣기 · 완료 · 다시 열기 · 세계의 상태가 바뀌면 'room' 신호 · 내용은 안 실어요 · 완료한 방에는 안 가요", async () => {
    if (!send) return;
    const events = async (room: string, fn: () => Promise<unknown>) => {
      await sql`delete from realtime.messages`;
      const k = await rt(room);
      expect(((await fn()) as { ok: boolean }).ok).toBe(true);
      const all = await sentAll(sql);
      for (const s of all) if (s.event === "room") expect(Object.keys(s.payload).filter((x) => x !== "id")).toEqual([]);
      return all.filter((s) => s.topic === `w:${k}:a`).map((s) => s.event).sort();
    };
    expect(await events(R.open, () => call("co", "w_room_name", R.open, "CANARY-NAME", key()))).toEqual(["room"]);
    expect(await events(R.duo, () => call("co", "w_room_chars", R.duo, { add: [P.two] }, key()))).toEqual(["line", "room"]);
    expect(await events(R.duo, () => call("co", "w_room_done", R.duo, true, key()))).toEqual(["line", "room"]);
    expect(await events(R.open, () => call("member1", "w_status", W.guest, "live", "rest", key()))).toEqual(["room"]);
    const gone = await rt(R.done);
    expect((await sentAll(sql)).some((s) => s.topic.includes(gone))).toBe(false);
    expect((await call("member1", "w_status", W.guest, "rest", "live", key())).ok).toBe(true);
    const k = await rt(R.duo);
    expect((await call("co", "w_room_done", R.duo, false, key())).ok).toBe(true);
    expect(await rt(R.duo), "다시 열면 새 채널").not.toBe(k);
  });

  it("같은 방에 열이 한꺼번에 써도: 앞 글의 때(prev)가 빈틈없이 이어져요", async () => {
    if (!send) return;
    const got = await Promise.all(Array.from({ length: 10 }, (_, i) => say(i % 2 ? "co" : "member1", R.open, i % 2 ? me(P.one) : { t: "acct" }, `글 ${i}`)));
    expect(got.every((r) => r.ok)).toBe(true);
    const all = (await sentAll(sql)).filter((s) => s.event === "line").map((s) => s.payload as { l: { at: string }; prev: string }).sort((a, b) => (a.l.at < b.l.at ? -1 : 1));
    expect(all.length).toBe(10);
    for (let i = 1; i < all.length; i++) expect(all[i]!.prev).toBe(all[i - 1]!.l.at);
  });

  it("실시간이 고장 나도 글은 저장돼요(보내기의 오류는 삼켜요)", async () => {
    await sql.begin(async (tx) => {
      await tx`select app.w_rt_send(null, 'line', '{}'::jsonb)`;
      await tx`select 1`;
    });
    const [p] = await sql`select app.w_rt_setup() as r`;
    expect(p!.r).toBe("ok");
  });

  it("휴지통에 넣으면 옛 출입증의 채널에는 신호 하나뿐 · 새 출입증은 없는 방", async () => {
    const old = (await pass("guest")).hear;
    expect((await call("member1", "w_delete", W.guest, (await sql`select name from app.w_worlds where id = ${W.guest}`)[0]!.name, key())).ok).toBe(true);
    if (send) expect((await sentAll(sql)).filter((s) => old.includes(s.topic)).map((s) => s.event)).toEqual(["room"]);
    for (const who of ["guest", "co", "member1", "owner"] as const) expect(await call(who, "w_rt_token", R.open), who).toEqual(NONE);
  });
});
