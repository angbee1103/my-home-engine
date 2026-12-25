import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { _setHashCostForTests } from "@/lib/server/password";
import { _setStorageForTests } from "@/lib/server/storage";
import type { VoteCard } from "@/lib/world/flowCards";
import type { EntryView, MsgLine, MsgPage, PlayView, RunDone, WorldDetail } from "@/lib/world/types";
import { SHEET } from "../access/sheet";
import { peopleOf, type Person } from "../access/types";
import { PERSON_ID } from "../seed/people";
import { P, R, seedPlay } from "../seed/playSeed";
import { SEED_HASH_LOGN, delegatesOf } from "../seed/seedDb";
import { B, seedState } from "../seed/stateSeed";
import { W, clearWorlds, seedWorlds } from "../seed/worldSeed";
import { browserKit, restoreDb, snapshotDb, type Browser, type LOGIN, type Snap } from "./browser";
import { asOutside, asReader, connect } from "./helpers";
import { canSend, fakeLiveEnv, sentAll } from "./live";
import { memoryStore } from "./memStore";

/**
 * 정답지 + 진짜 문 — 세계형 W4-③(흐름 블록: 투표 · 퍼즐 · 제한시간 · 시간 넘기기 · 엔딩 · 잠깐 멈춤 + 세계 설정 › 시간 · 시스템).
 * 자리와 방은 playSeed(GM = 멤버 1 · 공동 GM = 멤버 2 · 하나 = 공동 작성자 · 두울 = 둘째 공동 작성자 · 세엣(사망) = 세계 전용 멤버).
 * open = 하나 · 두울 · 세엣 / secret = 하나 · 세엣(두울 · 구경꾼은 못 읽음) / gm = 두울 / duo = 하나.
 * 셈은 tests/unit/world-flow.test.ts가 따로 봐요. 표식 낱말: CANARY-ANS(퍼즐 정답) · CANARY-STOP(멈추는 플래그) · CANARY-TIME(제한시간 이름) · CANARY-END(엔딩 이름).
 */
const sql = connect(12);
_setHashCostForTests(SEED_HASH_LOGN);
const { Browser } = browserKit(sql);
const env = fakeLiveEnv();
const NONE = { ok: false, error: "notfound" };
const stop = (reason: string) => ({ ok: false, error: "blocked", reason });
const line = (n: string) => SHEET.find((l) => l.id === n)!;
let seq = 0;
const key = () => `t-flow-${String(++seq).padStart(15, "0")}`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let snap: Snap;
let live = true;
let browsers = new Map<string, Browser>();
async function as(who: Person): Promise<Browser> {
  if (who === "guest" || who === "left") return new Browser();
  const had = browsers.get(who);
  if (had) return had;
  const b = new Browser();
  await b.signIn(who as keyof typeof LOGIN, false);
  browsers.set(who, b);
  return b;
}
const call = async (who: Person, door: string, ...args: unknown[]) => (await (await as(who)).call(door, ...args)).body;
const good = async <T,>(who: Person, door: string, ...args: unknown[]): Promise<T> => {
  const r = await call(who, door, ...args);
  expect(r.ok, `${who} ${door} ${JSON.stringify(r)}`).toBe(true);
  return r.data as T;
};
const inner = async (who: Person, q: string) => {
  const got = await asReader(sql, PERSON_ID[who], (tx) => tx.unsafe(q));
  return got.kind === "rows" ? (got.rows as Record<string, unknown>[]) : [];
};
const page = (who: Person, room: string = R.open) => good<MsgPage>(who, "w_msgs", room, null);
const texts = async (who: Person, room: string = R.open) => (await page(who, room)).lines.map((l) => l.text);
const view = (who: Person, room: string = R.open) => good<EntryView>(who, "w_entries", room);
const play = (who: Person) => good<PlayView>(who, "w_play", W.guest);
/** 누르기 — 일차를 같이 보내요(화면처럼) */
const press = (who: Person, entry: string, char: string | null, room: string = R.open, day: number | null = null) => call(who, "w_press", room, entry, char, day, key());
const answer = (who: Person, block: string, act: unknown, char: string | null, room: string = R.open) => call(who, "w_answer", room, block, act, char, key());
let ord = 0;
async function addEntry(id: string, name: string, blocks: unknown[], data: Record<string, unknown> = {}): Promise<string> {
  await sql`insert into app.w_entries (id, world_id, place_id, name, kind, ord, data) values (${id}, ${W.guest}, null, ${name}, 'act', ${++ord}, ${sql.json({ ...data, blocks } as never)})`;
  return id;
}
const sysOn = (o: Record<string, boolean> = { vote: true, timer: true, puzzle: true }) =>
  sql`update app.w_world_private set rules = coalesce(rules, '{}'::jsonb) || ${sql.json({ sys: o } as never)} where world_id = ${W.guest}`;
const runs = async () => Number((await sql`select count(*)::int as n from app.w_runs`)[0]!.n);
const count = async (room: string, text: string) => Number((await sql`select count(*)::int as n from app.w_messages where room_id = ${room} and body = ${text}`)[0]!.n);
const cardOf = async (who: Person, kind: string, room: string = R.open): Promise<MsgLine> => (await page(who, room)).lines.filter((l) => l.kind === kind).at(-1)!;
const V = (id: string, v: Record<string, unknown>, br: unknown[] = []) => ({ id, t: "vote", v: { q: "어디로", opts: ["북", "남"], closeBy: "all", ...v }, br });
const T = (id: string, body: string) => ({ id, t: "text", v: { body: [{ t: body }] } });

beforeAll(async () => {
  snap = await snapshotDb(sql);
  live = await canSend(sql);
  _setStorageForTests(memoryStore());
});
beforeEach(async () => {
  await restoreDb(sql, snap);
  browsers = new Map();
  ord = 0;
  await sql`update app.home_private set delegates = ${sql.json(delegatesOf("all"))}`;
  await sql`delete from app.rate_counters`;
  await seedWorlds(sql);
  await seedPlay(sql);
  await seedState(sql);
  await sysOn();
  if (live) await sql`delete from realtime.messages`;
  env.set();
  delete process.env.WORLD_LAB;
});
afterAll(async () => {
  env.clear();
  delete process.env.WORLD_LAB;
  await clearWorlds(sql);
  await restoreDb(sql, snap);
  await sql.end();
});

/** 익명 투표 — 하나가 "남"(1)에 내고 기다려요 */
async function anonVote(): Promise<string> {
  await addEntry("e-v", "투표", [V("v1", { open: false }, [{ k: "1", ch: [T("v1-1", "남으로 갔어요")] }])]);
  await good<RunDone>("co", "w_press", R.open, "e-v", P.one, 1, key());
  await good<RunDone>("co", "w_answer", R.open, "v1", { t: "vote", n: 1 }, P.one, key());
  return (await cardOf("co", "vote")).id;
}

const PROBES: Record<string, () => Promise<void>> = {
  P4: async () => {
    const card = await anonVote();
    // 내 표는 나에게만(진입 버튼 줄의 문)
    expect((await view("co")).votes).toEqual([{ card, char: P.one, pick: 1 }]);
    for (const who of peopleOf(line("P4"))) {
      const p = await call(who, "w_msgs", R.open, null);
      if (p.ok) {
        const l = (p.data as MsgPage).lines.find((x) => x.id === card)!;
        const c = l.flow as VoteCard;
        expect(c.picks, who).toEqual([]);
        expect(c.tally, who).toEqual([0, 1]);
        expect(l.gm ?? null, `${who} GM 덧칸`).toBeNull();
      }
      if (who !== "co") {
        const e = await call(who, "w_entries", R.open);
        if (e.ok) expect((e.data as EntryView).votes, who).toEqual([]);
      }
    }
    expect((await sql`select 1 from app.w_message_gm where message_id = ${card}`).length, "GM 덧칸 표").toBe(0);
    if (live) for (const s of await sentAll(sql)) expect(JSON.stringify(s.payload).includes('"votes"'), s.topic).toBe(false);
  },
  P20: async () => {
    const card = await anonVote();
    await good("co2", "w_answer", R.open, "v1", { t: "vote", n: 1 }, P.two, key());
    expect(await runs(), "흐름 줄이 사라짐").toBe(0);
    expect(await texts("co")).toContain("남으로 갔어요");
    const c = (await cardOf("member1", "vote")).flow as VoteCard;
    expect([c.st, c.picks, c.tally, c.win]).toEqual(["done", [], [0, 2], [1]]);
    expect((await view("co")).votes, "마감 뒤 내 표도 사라짐").toEqual([]);
    // 저장된 카드에도 "누가 무엇을"이 없어요(낼 수 있던 사람 명단과 개수만)
    const stored = (await sql`select card from app.w_messages where id = ${card}`)[0]!.card as VoteCard;
    expect(stored.picks).toEqual([]);
    for (const who of ["co", "co2", "member1", "member2", "owner", "guest"] as const) expect(await inner(who, "select * from app.w_runs"), who).toEqual([]);
  },
  R7: async () => {
    await addEntry("e-d", "다음 날", [{ id: "d1", t: "time", v: { mode: "day" } }]);
    const got = await Promise.all([press("co", "e-d", P.one, R.open, 1), press("co2", "e-d", P.two, R.gm, 1)]);
    for (const r of got) expect(r.ok, JSON.stringify(r)).toBe(true);
    expect((await sql`select day from app.w_world_state where world_id = ${W.guest}`)[0]!.day).toBe(2);
    for (const room of [R.open, R.gm]) expect(await count(room, "2일차가 시작됐어요"), room).toBe(1);
    const gm = [...(await texts("member1", R.open)), ...(await texts("member1", R.gm))];
    expect(gm.filter((t) => t === "이미 2일차라 일차를 넘기지 않았어요").length).toBe(1);
    // 옛 일차를 보고 누른 것은 넘기지 않아요
    await press("co", "e-d", P.one, R.open, 1);
    expect((await sql`select day from app.w_world_state where world_id = ${W.guest}`)[0]!.day).toBe(2);
    expect((await play("co")).day.n).toBe(2);
  },
  R14: async () => {
    // ① 마지막 표와 [시간 끝]이 겹침
    await addEntry("e-v", "투표", [V("v1", {}, [{ k: "0", ch: [T("v1-0", "CANARY-R14V")] }])]);
    await good("co", "w_press", R.open, "e-v", P.one, 1, key());
    await good("co", "w_answer", R.open, "v1", { t: "vote", n: 0 }, P.one, key());
    await Promise.all([answer("co2", "v1", { t: "vote", n: 0 }, P.two), call("member1", "w_tick", R.open, key()), call("co", "w_tick", R.open, key())]);
    expect(await count(R.open, "CANARY-R14V")).toBe(1);
    // ② 동시에 낸 퍼즐 답 — 기회 1번
    await addEntry("e-p", "퍼즐", [{ id: "z1", t: "puzzle", v: { q: "?", ans: ["정답"], tries: 1 }, br: [{ k: "fail", ch: [T("z1-f", "CANARY-R14P")] }] }]);
    await good("co", "w_press", R.open, "e-p", P.one, 1, key());
    await Promise.all([answer("co", "z1", { t: "guess", a: "가" }, P.one), answer("co2", "z1", { t: "guess", a: "나" }, P.two)]);
    expect([await count(R.open, "기회를 다 썼어요."), await count(R.open, "CANARY-R14P")]).toEqual([1, 1]);
    // ③ 여러 사람이 한꺼번에 보낸 제한시간 끝
    await addEntry("e-t", "시계", [{ id: "w1", t: "timer", v: { label: "짧은 시계", min: 1, minU: "s" }, br: [{ k: "after", ch: [T("w1-a", "CANARY-R14T")] }] }]);
    await good("co", "w_press", R.open, "e-t", P.one, 1, key());
    await sleep(1100);
    await Promise.all(["co", "co2", "member1"].map((w) => call(w as Person, "w_tick", R.open, key())));
    expect([await count(R.open, '"짧은 시계" — 시간이 끝났어요.'), await count(R.open, "CANARY-R14T")]).toEqual([1, 1]);
    expect((await sql`select 1 from app.w_timers`).length).toBe(0);
  },
  Y57: async () => {
    const card = await anonVote();
    for (const who of peopleOf(line("Y57"))) {
      const e = await call(who, "w_entries", R.open);
      if (e.ok) expect((e.data as EntryView).votes, who).toEqual([]);
      const p = await call(who, "w_msgs", R.open, null);
      if (p.ok) expect(((p.data as MsgPage).lines.find((l) => l.id === card)!.flow as VoteCard).picks, who).toEqual([]);
    }
    if (live) for (const s of await sentAll(sql)) expect(/"votes"|"pick":1,"char"/.test(JSON.stringify(s.payload)), s.topic).toBe(false);
    // 공개 투표의 줄은 그 방을 읽는 사람에게만(두울은 secret을 못 읽어요) — 앞 투표는 GM이 끝내요(하나가 묶여 있어서)
    await good("member1", "w_run_end", R.open, key());
    await addEntry("e-o", "공개", [V("v2", { open: true })]);
    await good("co", "w_press", R.secret, "e-o", P.one, 1, key());
    await good("co", "w_answer", R.secret, "v2", { t: "vote", n: 0 }, P.one, key());
    expect(((await cardOf("member1", "vote", R.secret)).flow as VoteCard).picks).toEqual([{ id: P.one, n: "하나", pick: 0 }]);
    for (const who of ["co2", "guest", "owner"] as const) {
      const r = await call(who, "w_msgs", R.secret, null);
      expect(r.ok, who).toBe(false);
    }
  },
  Y58: async () => {
    await sql`insert into app.w_flag_defs (id, world_id, name, scope) values ('f-s', ${W.guest}, 'CANARY-STOP', 'world')`;
    await addEntry("e-y", "금고", [
      { id: "w1", t: "timer", v: { label: "금고 시계", min: 5, stop: "flag", stopFlag: "f-s" }, br: [] },
      { id: "z1", t: "puzzle", v: { q: "비밀번호", ans: ["CANARY-ANS"], tries: 3 }, br: [] },
    ]);
    await good("co", "w_press", R.open, "e-y", P.one, 1, key());
    for (const who of peopleOf(line("Y58"))) {
      const seen = JSON.stringify([await call(who, "w_msgs", R.open, null), await call(who, "w_entries", R.open)]);
      for (const no of line("Y58").leak!) expect(seen.includes(no), `${who} ${no}`).toBe(false);
    }
    const gm = JSON.stringify(await page("member1"));
    expect([gm.includes("CANARY-ANS"), gm.includes("CANARY-STOP")]).toEqual([true, true]);
    if (live) for (const s of await sentAll(sql)) if (!s.topic.endsWith(":g")) for (const no of line("Y58").leak!) expect(JSON.stringify(s.payload).includes(no), `${s.topic} ${no}`).toBe(false);
  },
  Y59: async () => {
    await addEntry("e-v", "투표", [V("v1", { abst: true })]);
    await good("co", "w_press", R.open, "e-v", P.one, 1, key());
    const was = JSON.stringify(await sql`select data from app.w_runs`);
    for (const who of ["guest", "owner"] as const) expect((await answer(who, "v1", { t: "vote", n: 0 }, null)).ok, who).toBe(false);
    expect(await answer("world_only", "v1", { t: "vote", n: 0 }, P.dead)).toEqual(stop("char_dead"));
    expect((await answer("co2", "v1", { t: "vote", n: 0 }, P.one)).ok, "남의 캐릭터").toBe(false);
    expect((await answer("co", "v1", { t: "vote", n: 0 }, P.shut)).ok, "남의 세계 캐릭터").toBe(false);
    expect((await answer("co", "v1", { t: "vote", n: 9 }, P.one)).ok, "없는 후보").toBe(false);
    expect(JSON.stringify(await sql`select data from app.w_runs`)).toBe(was);
    // 한 캐릭터는 마지막 표 하나
    await good("co", "w_answer", R.open, "v1", { t: "vote", n: 0 }, P.one, key());
    await good("co", "w_answer", R.open, "v1", { t: "vote", n: -1 }, P.one, key());
    const c = (await cardOf("co", "vote")).flow as VoteCard;
    expect([c.voted, c.abstN, c.tally]).toEqual([1, 1, [0, 0]]);
    await good("member1", "w_run_end", R.open, key());
    // 퍼즐 — GM은 답을 못 내요(정답을 알아서)
    await addEntry("e-p", "퍼즐", [{ id: "z1", t: "puzzle", v: { q: "?", ans: ["a"] }, br: [] }]);
    await good("co", "w_press", R.open, "e-p", P.one, 1, key());
    expect((await answer("member1", "z1", { t: "guess", a: "a" }, null)).ok, "GM").toBe(false);
    expect((await answer("guest", "z1", { t: "guess", a: "a" }, null)).ok).toBe(false);
    expect(await answer("world_only", "z1", { t: "guess", a: "a" }, P.dead)).toEqual(stop("char_dead"));
    expect(await answer("co", "z1", { t: "guess", a: "  " }, P.one)).toMatchObject({ ok: false });
    expect(await runs()).toBe(1);
  },
  Y60: async () => {
    await addEntry("e-t", "시계", [{ id: "w1", t: "timer", v: { label: "탈출", min: 10 }, br: [] }]);
    await addEntry("e-x", "글", [T("x1", "글")]);
    await good("co", "w_press", R.secret, "e-t", P.one, 1, key());
    expect(await runs(), "제한시간은 흐름이 아니에요").toBe(0);
    expect(await call("co", "w_item_use", R.open, P.one, B.band, null, key())).toEqual(stop("char_busy"));
    expect(await call("co", "w_give", R.open, P.one, B.band, P.two, 1, key())).toEqual(stop("char_busy"));
    expect(await call("co", "w_trade_offer", R.open, P.one, B.band, P.two, 1, "", key())).toEqual(stop("char_busy"));
    expect(await press("co", "e-x", P.one)).toEqual(stop("char_busy"));
    // 그 방 안에서는 돼요 · 대화 · 주사위도 돼요
    await good("co", "w_press", R.secret, "e-x", P.one, 1, key());
    await good("co", "w_msg_send", R.open, { t: "char", id: P.one }, "말은 돼요", key());
    await good("co", "w_dice", R.open, { t: "char", id: P.one }, { t: "num", n: 1, s: 6, m: 0 }, false, key());
    expect((await view("co")).chars.find((c) => c.id === P.one)!.busy).toBe(true);
    // GM이 멈추면 풀려요(참여자는 멈출 수 없어요)
    expect((await call("co", "w_timer_stop", R.secret, key())).ok).toBe(false);
    await good("member1", "w_timer_stop", R.secret, key());
    expect(await texts("member1", R.secret)).toContain('GM이 제한시간 "탈출"을 멈췄어요.');
    expect((await call("co", "w_item_use", R.open, P.one, B.band, null, key())).ok).toBe(true);
  },
  "Y60-stop": async () => {
    await addEntry("e-t", "시계", [{ id: "w1", t: "timer", v: { label: "탈출", min: 10 }, br: [] }]);
    await good("co", "w_press", R.open, "e-t", P.one, 1, key());
    // 로그인 안 한 사람은 문 앞에서(forbidden) · 로그인한 참여자 · 홈 주인은 없는 문과 같은 답
    for (const who of peopleOf(line("Y60-stop"))) expect(await call(who, "w_timer_stop", R.open, key()), who).toMatchObject({ ok: false });
    for (const who of ["co", "co2", "world_only", "owner"] as const) expect(await call(who, "w_timer_stop", R.open, key()), who).toEqual(NONE);
    expect((await sql`select 1 from app.w_timers`).length).toBe(1);
    await good("member2", "w_timer_stop", R.open, key());
    expect(await call("member2", "w_timer_stop", R.open, key()), "멈출 것이 없으면").toMatchObject({ ok: false });
  },
  Y61: async () => {
    await sql`insert into app.w_list_items (id, world_id, kind, name, name_key, data) values ('n-1', ${W.guest}, 'ending', '엔딩', '엔딩', '{}'::jsonb)`;
    await addEntry("e-t", "시계", [{ id: "w1", t: "timer", v: { min: 10 }, br: [] }, { id: "n1", t: "ending", v: { name: "n-1", to: "room" } }, { id: "d1", t: "time", v: { mode: "day" } }]);
    await good("co", "w_press", R.open, "e-t", P.one, 1, key());
    expect((await sql`select 1 from app.w_timers`).length + (await sql`select 1 from app.w_endings`).length).toBeGreaterThan(1);
    for (const t of ["w_timers", "w_endings", "w_world_state"]) {
      for (const who of ["co", "co2", "member1", "member2", "owner", "guest", "world_only"] as const) expect(await inner(who, `select * from app.${t}`), `${who} ${t}`).toEqual([]);
      const out = await asOutside(sql, "authenticated", { sub: PERSON_ID.co }, (tx) => tx.unsafe(`select * from app.${t}`));
      expect(out.kind === "denied" || out.rows.length === 0, t).toBe(true);
      const anon = await asOutside(sql, "anon", null, (tx) => tx.unsafe(`select * from app.${t}`));
      expect(anon.kind === "denied" || anon.rows.length === 0, t).toBe(true);
    }
  },
  Y62: async () => {
    await sql`insert into app.w_list_items (id, world_id, kind, name, name_key, data) values ('n-1', ${W.guest}, 'ending', 'CANARY-END', 'canary-end', '{}'::jsonb)`;
    await addEntry("e-s", "비밀", [{ id: "w1", t: "timer", v: { label: "CANARY-TIME", min: 10 }, br: [] }, { id: "n1", t: "ending", v: { name: "n-1", to: "room" } }]);
    await good("co", "w_press", R.secret, "e-s", P.one, 1, key());
    for (const who of peopleOf(line("Y62"))) {
      const seen = JSON.stringify([await call(who, "w_play", W.guest), await call(who, "w_msgs", R.open, null), await call(who, "w_entries", R.open), await call(who, "w_msgs", R.secret, null)]);
      for (const no of line("Y62").leak!) expect(seen.includes(no), `${who} ${no}`).toBe(false);
    }
    // 그 방을 읽는 사람은 봐요
    expect(JSON.stringify(await page("co", R.secret)).includes("CANARY-TIME")).toBe(true);
    // 못 읽는 세계의 일차는 문째로 없음
    await sql`insert into app.w_world_state (world_id, day) values (${W.closed}, 7) on conflict (world_id) do update set day = 7`;
    expect(await call("guest", "w_play", W.closed)).toEqual(NONE);
    // 실시간: 그 방(secret)의 채널 · GM 채널 밖으로는 0
    const secretKey = (await sql`select rt_key from app.w_rooms where id = ${R.secret}`)[0]!.rt_key as string;
    if (live) for (const s of await sentAll(sql)) if (!s.topic.startsWith(`w:${secretKey}:`) && !s.topic.endsWith(":g")) expect(JSON.stringify(s.payload).includes("CANARY-TIME"), s.topic).toBe(false);
  },
  Y63: async () => {
    const g = (await good<WorldDetail>("member1", "w_get", W.guest)).gm_side!;
    const save = (who: Person, patch: Record<string, unknown>) => call(who, "w_save", W.guest, Object.fromEntries(Object.entries(patch).map(([k, to]) => [k, { from: k === "sys" ? g.sys : (g.time as Record<string, unknown>)[k], to }])), key());
    for (const who of peopleOf(line("Y63"))) expect((await save(who, { dayFmt: "day" })).ok, who).toBe(false);
    expect(await save("member1", { dayOwn: "막" })).toMatchObject({ ok: false, error: "invalid" });
    expect(await save("member1", { sys: { ...g.sys, nope: true } })).toMatchObject({ ok: false, error: "invalid" });
    expect(await save("member1", { sys: { ...g.sys, battle: false, spar: true } })).toMatchObject({ ok: false, error: "invalid" });
    expect(await save("member1", { sys: { ...g.sys, madness: true } }), "정신력 상태가 꺼진 세계").toMatchObject({ ok: false, error: "invalid" });
    expect(await save("member1", { sys: { ...g.sys, vote: "yes" } })).toMatchObject({ ok: false, error: "invalid" });
    // GM · 공동 GM은 고쳐요
    await good("member1", "w_save", W.guest, { dayFmt: { from: g.time.dayFmt, to: "own" }, dayOwn: { from: g.time.dayOwn, to: "제N장" } }, key());
    await good("member2", "w_save", W.guest, { sys: { from: g.sys, to: { ...g.sys, gacha: true } } }, key());
    const p = await play("co");
    expect([p.day.rules.dayFmt, p.day.rules.dayOwn]).toEqual(["own", "제N장"]);
    expect((await good<WorldDetail>("member1", "w_get", W.guest)).gm_side!.sys.gacha).toBe(true);
    // 규칙 묶음의 다른 칸은 플레이 화면에 안 실려요(일차 칸 셋 + 시간대 두 칸 — W5-③-가)
    expect(Object.keys(p.day.rules).sort()).toEqual(["dayFmt", "dayOn", "dayOwn", "tzN", "tzOn"]);
  },
};

describe("정답지 — 세계형 W4-③", () => {
  for (const l of SHEET.filter((x) => x.since === "W4-3")) it(`${l.id}: ${l.say}`, async () => {
    const probe = PROBES[l.id];
    expect(probe, `${l.id}를 해 볼 길이 없어요`).toBeDefined();
    await probe!();
  });
});

describe("흐름 블록 — 진짜 문으로", () => {
  it("캐릭터 투표: 뽑힌 캐릭터에게만 · 투표 알림이 방의 참여자에게", async () => {
    await addEntry("e-c", "보초", [V("v1", { cand: "chars", opts: [] }, [{ k: "picked", ch: [{ id: "p1", t: "text", v: { body: [{ t: "보초가 됐어요" }], to: "presser" } }] }])]);
    await good("co", "w_press", R.open, "e-c", P.one, 1, key());
    const c = (await cardOf("co", "vote")).flow as VoteCard;
    expect(c.opts.map((o) => o.t)).toEqual(["하나", "두울"]);
    expect(Number((await sql`select count(*)::int as n from app.notifications where kind = 'w_vote'`)[0]!.n)).toBeGreaterThan(0);
    await good("co", "w_answer", R.open, "v1", { t: "vote", n: 1 }, P.one, key());
    await good("co2", "w_answer", R.open, "v1", { t: "vote", n: 1 }, P.two, key());
    const l = (await page("co2")).lines.find((x) => x.text === "보초가 됐어요")!;
    expect(l.to).toEqual([P.two]);
    expect((await page("co")).lines.some((x) => x.text === "보초가 됐어요"), "뽑히지 않은 하나에게는 안 보여요").toBe(false);
  });

  it("동점 · GM이 정함: 마감을 알린 화면이 GM이어도 GM 쪽 모두에게 종 알림(확인 12-19) · 둘 중 먼저면 모두 내는 순간 마감", async () => {
    await addEntry("e-g", "동점", [V("v1", { closeBy: "time", close: 1, tie: "gm" })]);
    await good("co", "w_press", R.open, "e-g", P.one, 1, key());
    await good("co", "w_answer", R.open, "v1", { t: "vote", n: 0 }, P.one, key());
    await good("co2", "w_answer", R.open, "v1", { t: "vote", n: 1 }, P.two, key());
    expect(((await cardOf("co", "vote")).flow as VoteCard).st, "시간 마감은 모두 내도 기다려요").toBe("wait");
    // 마감 시간이 지났다고 치고 GM의 화면이 알림
    await sql`update app.w_runs set deadline = now() - interval '1 second', data = jsonb_set(data, '{wait,ends}', to_jsonb(0))`;
    await good("member1", "w_tick", R.open, key());
    expect(((await cardOf("member1", "vote")).flow as VoteCard).st).toBe("gm");
    const to = (await sql`select to_id from app.notifications where kind = 'w_vote' and group_key like 'w_vote:gm:%' order by to_id`).map((x) => x.to_id);
    expect(to).toEqual([PERSON_ID.member1, PERSON_ID.member2].sort());
    await good("member1", "w_run_end", R.open, key());
    // 둘 중 먼저(시간 · 모두 투표하면) — 모두 내면 시간을 안 기다려요
    await addEntry("e-f", "먼저", [V("v2", { closeBy: "first", close: 1 }, [{ k: "1", ch: [T("v2-1", "모두 냈어요")] }])]);
    await good("co", "w_press", R.open, "e-f", P.one, 1, key());
    await good("co", "w_answer", R.open, "v2", { t: "vote", n: 1 }, P.one, key());
    await good("co2", "w_answer", R.open, "v2", { t: "vote", n: 1 }, P.two, key());
    expect(await texts("co")).toContain("모두 냈어요");
  });

  it("퍼즐: 틀린 답 줄 · 힌트 · 맞히면 갈래 · 너무 빨리 다시 내면 막힘", async () => {
    await addEntry("e-p", "퍼즐", [{ id: "z1", t: "puzzle", v: { q: "숫자", ans: ["365"], tries: 3, hint: "1년", hintWhen: "after", hintN: 1 }, br: [{ k: "ok", ch: [T("z1-o", "풀렸어요")] }] }]);
    await good("co", "w_press", R.open, "e-p", P.one, 1, key());
    expect(((await cardOf("co", "puzzle")).flow as { hint: string | null }).hint).toBeNull();
    await good("co", "w_answer", R.open, "z1", { t: "guess", a: "100" }, P.one, key());
    expect(await answer("co", "z1", { t: "guess", a: "200" }, P.one)).toEqual(stop("too_fast"));
    expect(((await cardOf("co2", "puzzle")).flow as { hint: string | null; left: number }).hint).toBe("1년");
    await good("co2", "w_answer", R.open, "z1", { t: "guess", a: " 3 6 5 " }, P.two, key());
    const t = await texts("guest");
    expect(t).toEqual(expect.arrayContaining(['하나: "100" — 틀렸어요 (남은 2번)', "두울이 정답을 맞혔어요!", "풀렸어요"]));
  });

  it("제한시간: 끝나면 갈래가 기다리던 흐름을 이겨요 · 멈추는 플래그를 켜면 그 거래에서 멈춰요", async () => {
    await addEntry("e-t", "탈출", [
      { id: "w1", t: "timer", v: { label: "붕괴", min: 1, minU: "s" }, br: [{ k: "after", ch: [T("w1-a", "천장이 무너졌어요")] }] },
      { id: "c1", t: "choice", v: { q: "어디로?", who: "presser", opts: [{ t: "왼쪽" }, { t: "오른쪽" }] }, br: [] },
    ]);
    await good("co", "w_press", R.open, "e-t", P.one, 1, key());
    expect((await view("co")).timer).toMatchObject({ label: "붕괴" });
    await sleep(1100);
    await good("co2", "w_tick", R.open, key());
    expect((await texts("co")).slice(-3)).toEqual(['"붕괴" — 시간이 끝났어요.', '시간이 끝나 "탈출"이 멈췄어요.', "천장이 무너졌어요"]);
    expect(((await page("co")).lines.find((l) => l.kind === "choice")!.choice!).st).toBe("void");
    // 플래그
    await sql`insert into app.w_flag_defs (id, world_id, name, scope) values ('f-s', ${W.guest}, '안전', 'world')`;
    await addEntry("e-f", "해독", [{ id: "w2", t: "timer", v: { label: "해독", min: 5, stop: "flag", stopFlag: "f-s" }, br: [{ k: "after", ch: [T("w2-a", "실패")] }] }]);
    await addEntry("e-s", "스위치", [{ id: "s1", t: "flag", v: { name: "f-s", on: true } }]);
    await good("co", "w_press", R.open, "e-f", P.one, 1, key());
    await good("co2", "w_press", R.open, "e-s", P.two, 1, key());
    expect(await texts("co")).toContain('"해독" — 시간이 멈췄어요.');
    expect((await sql`select 1 from app.w_timers`).length).toBe(0);
  });

  it("엔딩: 카드 · 본 엔딩 기록 · 조건 '본 엔딩' · 나간 캐릭터의 기록은 지워져요", async () => {
    await sql`insert into app.w_list_items (id, world_id, kind, name, name_key, data) values ('n-1', ${W.guest}, 'ending', '탈출 엔딩', '탈출 엔딩', ${sql.json({ body: "모두 빠져나왔다." } as never)})`;
    await addEntry("e-n", "엔딩", [{ id: "n1", t: "ending", v: { name: "n-1", to: "presser" } }]);
    await addEntry("e-2", "2회차", [T("x", "두 번째예요")], { conds: [{ what: "end", name: "n-1", st: "", cmp: "eq", val: 0 }], hide: "hide" });
    expect((await view("co")).chips[P.one]!.some((c) => c.id === "e-2")).toBe(false);
    await good("co", "w_press", R.open, "e-n", P.one, 1, key());
    expect(((await cardOf("guest", "ending")).flow as { name: string; card: string }).card).toBe("모두 빠져나왔다.");
    expect((await sql`select character_id from app.w_endings`).map((r) => r.character_id)).toEqual([P.one]);
    expect((await view("co")).chips[P.one]!.some((c) => c.id === "e-2")).toBe(true);
    // 엔딩 수집을 끈 세계는 카드만
    await sysOn({ endings: false, vote: true });
    await sql`delete from app.w_endings`;
    await good("co", "w_press", R.open, "e-n", P.one, 1, key());
    expect((await sql`select 1 from app.w_endings`).length).toBe(0);
  });

  it("잠깐 멈춤: 빈 표시 줄 하나 · 서버는 기다리지 않아요 · 시스템을 끈 세계는 투표를 건너뛰어요", async () => {
    await addEntry("e-z", "멈춤", [T("a", "가"), { id: "z", t: "pause", v: { sec: 3 } }, T("b", "나")]);
    const t0 = Date.now();
    await good("co", "w_press", R.open, "e-z", P.one, 1, key());
    expect(Date.now() - t0).toBeLessThan(2500);
    const l = (await page("co")).lines.slice(-3);
    expect(l.map((x) => [x.kind, x.text])).toEqual([["acct", "가"], ["pause", ""], ["acct", "나"]]);
    await sysOn({ vote: false });
    await addEntry("e-v", "투표", [V("v1", {}), T("n", "다음")]);
    await good("co", "w_press", R.open, "e-v", P.one, 1, key());
    expect((await texts("member1")).slice(-2)).toEqual(["시스템이 꺼져 있어서 투표를 건너뛰었어요", "다음"]);
    expect(await runs()).toBe(0);
  });

  it("블록 연습실: 흐름 시스템을 켜고 연습 엔딩을 놓아요 · 연습 진입은 다 눌러져요", async () => {
    process.env.WORLD_LAB = "1";
    await sql`update app.w_world_private set rules = rules - 'sys' where world_id = ${W.guest}`;
    await good("member1", "w_lab", R.open, "blocks", null, key());
    const g = (await good<WorldDetail>("member1", "w_get", W.guest)).gm_side!;
    expect([g.sys.vote, g.sys.timer, g.sys.puzzle]).toEqual([true, true, true]);
    expect((await sql`select name from app.w_list_items where world_id = ${W.guest} and kind = 'ending'`).map((r) => r.name)).toEqual(["연습 엔딩"]);
    for (const c of (await view("member1")).gm!) {
      const r = await press("member1", c.id, null, R.open, 1);
      expect(r.ok, `${c.name} ${JSON.stringify(r)}`).toBe(true);
      if (await runs()) await good("member1", "w_run_end", R.open, key());
    }
    const all = (await page("member1")).lines.map((l) => l.text);
    expect(all.some((t) => t.includes("아직 돌릴 수 없는 블록"))).toBe(false);
    // 연습 진입이 많아져서 첫 쪽에는 안 남을 수 있어요
    expect((await sql`select 1 from app.w_messages where room_id = ${R.open} and body = '2일차가 시작됐어요'`).length).toBeGreaterThan(0);
  });
});
