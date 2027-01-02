import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { _setHashCostForTests } from "@/lib/server/password";
import { _setStorageForTests } from "@/lib/server/storage";
import { labEntries } from "@/lib/world/labBlocks";
import { labBattleEntries } from "@/lib/world/labBattle";
import { labDexEntries } from "@/lib/world/labDex";
import { labHuntEntries } from "@/lib/world/labHunt";
import { labMutEntries } from "@/lib/world/labMut";
import { labAilEntries } from "@/lib/world/labAil";
import type { EntryView, MsgLine, MsgPage, PlayView, RunDone, WorldDetail } from "@/lib/world/types";
import { SHEET } from "../access/sheet";
import { peopleOf, type Person } from "../access/types";
import { PERSON_ID } from "../seed/people";
import { addChar } from "../seed/charSeed";
import { P, R, seedPlay } from "../seed/playSeed";
import { SEED_HASH_LOGN, delegatesOf } from "../seed/seedDb";
import { B, seedState } from "../seed/stateSeed";
import { W, clearWorlds, seedWorlds } from "../seed/worldSeed";
import { browserKit, restoreDb, snapshotDb, type Browser, type LOGIN, type Snap } from "./browser";
import { asOutside, asReader, connect } from "./helpers";
import { canSend, fakeLiveEnv, sentAll } from "./live";
import { memoryStore } from "./memStore";

/**
 * 정답지 — 세계형 W4-①(블록 엔진 · 진입 · 플래그 · 횟수 · 흐름)의 줄을 서버 문 · 안쪽 읽기 · 실시간 표에 해 봐요.
 * 자리와 방은 playSeed(GM = 멤버 1 · 공동 GM = 멤버 2 · 하나 = 공동 작성자 · 두울 = 둘째 공동 작성자 · 세엣(사망) = 세계 전용 멤버) · 가방은 stateSeed.
 * 주사위는 서버가 굴려서, 결과가 정해진 판정(성공수치 0 = 꼭 성공 · 999 = 꼭 실패)만 써요. 셈은 tests/unit/world-run.test.ts가 따로 봐요.
 * 표식 낱말: CANARY-FLAG(플래그 이름) · CANARY-COND(조건에만 있는 아이템 이름) · CANARY-MEMO(관리용 메모) · CANARY-HIDE(숨긴 진입) · CANARY-NEXT(안 간 갈래) · CANARY-OPT(숨긴 선택지) · CANARY-PROB(확률 갈래).
 */
const sql = connect(12);
_setHashCostForTests(SEED_HASH_LOGN);
const { Browser } = browserKit(sql);
const env = fakeLiveEnv();
const NONE = { ok: false, error: "notfound" };
const stop = (reason: string) => ({ ok: false, error: "blocked", reason });
const line = (n: string) => SHEET.find((l) => l.id === n)!;
let seq = 0;
const key = () => `t-run-${String(++seq).padStart(16, "0")}`;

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
const says = (text: string, word: string) => new RegExp(`(?<![0-9A-Za-z.])${word}(?![0-9A-Za-z])`).test(text);
const page = (who: Person, room: string = R.open) => good<MsgPage>(who, "w_msgs", room, null);
const lastOf = async (who: Person, room: string = R.open): Promise<MsgLine> => (await page(who, room)).lines.at(-1)!;
const view = (who: Person, room: string = R.open) => good<EntryView>(who, "w_entries", room);
const press = (who: Person, entry: string, char: string | null, room: string = R.open) => call(who, "w_press", room, entry, char, key());
const answer = (who: Person, block: string, act: unknown, char: string | null, room: string = R.open) => call(who, "w_answer", room, block, act, char, key());
const T = (id: string, body: string, v: Record<string, unknown> = {}) => ({ id, t: "text", v: { body: [{ t: body }], ...v } });
let ord = 0;
async function addEntry(id: string, name: string, data: Record<string, unknown>, kind = "act", world: string = W.guest): Promise<string> {
  await sql`insert into app.w_entries (id, world_id, place_id, name, kind, ord, data) values (${id}, ${world}, null, ${name}, ${kind}, ${++ord}, ${sql.json(data as never)})`;
  return id;
}
async function addFlag(id: string, name: string, scope: "world" | "room" | "char"): Promise<string> {
  await sql`insert into app.w_flag_defs (id, world_id, name, scope) values (${id}, ${W.guest}, ${name}, ${scope})`;
  return id;
}
const flagOn = (f: string) => ({ what: "flag", name: f, st: "on", cmp: "eq", val: 0 });
const choice = (id: string, who: "presser" | "major" = "presser", extra: Record<string, unknown> = {}) => ({
  id, t: "choice", v: { q: "어디로?", who, opts: [{ t: "왼쪽" }, { t: "오른쪽" }], ...extra },
  br: [{ k: "0", ch: [T(`${id}-l`, "왼쪽으로 갔어요.")] }, { k: "1", ch: [T(`${id}-r`, "오른쪽으로 갔어요.")] }],
});
const runs = async () => Number((await sql`select count(*)::int as n from app.w_runs`)[0]!.n);
const dump = async () => JSON.stringify([await sql`select * from app.w_inventory order by 1`, await sql`select * from app.w_trades order by 1`, await sql`select character_id, hp, money from app.w_char_state order by 1`]);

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

/** P2의 자료 — 숨긴 것 · 조건 · 메모 · 안 간 갈래가 있는 진입들 */
async function leaky(): Promise<{ open: string; hide: string }> {
  const f = await addFlag("f-canary", "CANARY-FLAG", "world");
  await addEntry("e-hide", "CANARY-HIDE 진입", { conds: [flagOn(f)], hide: "hide", blocks: [T("h1", "숨은 글")] });
  const open = await addEntry("e-open", "문 열기", {
    blocks: [
      { ...T("o1", "문이 삐걱거려요."), v: { body: [{ t: "문이 삐걱거려요." }], memo: "CANARY-MEMO 메모" } },
      { id: "o2", t: "cond", v: { what: "item", name: "i-nothing", st: "", cmp: "ge", val: 1, memo: "CANARY-COND" }, br: [{ k: "yes", ch: [T("o3", "CANARY-NEXT 안 간 갈래")] }] },
      { id: "o4", t: "prob", v: { rows: [{ p: 0 }], memo: "CANARY-PROB" }, br: [{ k: "0", ch: [T("o5", "CANARY-NEXT 0% 갈래")] }] },
      { id: "o6", t: "choice", v: { q: "고르기", who: "presser", hideMode: "hide", opts: [{ t: "보이는 것" }, { t: "CANARY-OPT 숨긴 것", c: flagOn(f) }] }, br: [{ k: "1", ch: [T("o7", "CANARY-NEXT 숨긴 갈래")] }] },
    ],
  });
  return { open, hide: "e-hide" };
}

const PROBES: Record<string, () => Promise<void>> = {
  P1: async () => {
    await leaky();
    for (const who of peopleOf(line("P1"))) expect(await inner(who, "select * from app.w_entries"), who).toEqual([]);
    const out = await asOutside(sql, "authenticated", { sub: PERSON_ID.co }, (tx) => tx`select * from app.w_entries`);
    expect(out.kind === "denied" || out.rows.length === 0).toBe(true);
  },
  "P1-flag": async () => {
    await leaky();
    for (const who of peopleOf(line("P1-flag"))) expect(await inner(who, "select * from app.w_flag_defs"), who).toEqual([]);
    const out = await asOutside(sql, "anon", null, (tx) => tx`select * from app.w_flag_defs`);
    expect(out.kind === "denied" || out.rows.length === 0).toBe(true);
  },
  "P1-gm": async () => {
    await leaky();
    await addEntry("e-other", "다른 세계", { blocks: [] }, "act", W.orphan);
    for (const who of peopleOf(line("P1-gm"))) {
      const got = await inner(who, "select id, world_id from app.w_entries order by id");
      expect(got.map((r) => r.id), who).toEqual(["e-hide", "e-open"]);
      expect((await inner(who, "select name from app.w_flag_defs")).map((r) => r.name)).toEqual(["CANARY-FLAG"]);
    }
  },
  P2: async () => {
    const e = await leaky();
    await good<RunDone>("co", "w_press", R.open, e.open, P.one, key());
    for (const who of peopleOf(line("P2"))) {
      const seen = JSON.stringify([await call(who, "w_entries", R.open), await call(who, "w_msgs", R.open, null), await call(who, "w_play", W.guest)]);
      for (const no of line("P2").leak!) expect(says(seen, no), `${who} ${no}`).toBe(false);
    }
    // 내 진입 줄은 버튼 글 · 남은 횟수 · 잠긴 문구만(칸 이름까지 견줘요)
    const v = await view("co");
    expect(Object.keys(v.chips[P.one]![0]!).sort()).toEqual(["daily", "id", "kind", "left", "lock", "name"]);
    expect(v.gm).toBeNull();
    expect(v.run).toBeNull();
    // GM에게도 이 문으로는 조건의 내용 · 블록이 안 가요(붙었나 · 숨김 / 잠김만)
    const g = JSON.stringify(await view("member1"));
    for (const no of ["CANARY-FLAG", "CANARY-MEMO", "CANARY-COND", "CANARY-NEXT", "CANARY-OPT"]) expect(says(g, no), no).toBe(false);
  },
  P3: async () => {
    await addEntry("e-n", "한 번", { cnt: "n", cntN: 1, blocks: [] });
    await addEntry("e-c", "고르기", { blocks: [choice("c1")] });
    await good("co", "w_press", R.open, "e-n", P.one, key());
    await good("co", "w_press", R.open, "e-c", P.one, key());
    expect([(await sql`select count(*)::int as n from app.w_counters`)[0]!.n, await runs()]).toEqual([1, 1]);
    for (const who of ["guest", "co", "co2", "member1", "member2", "owner"] as const) {
      expect(await inner(who, "select * from app.w_counters"), who).toEqual([]);
      expect(await inner(who, "select * from app.w_runs"), who).toEqual([]);
    }
    // 본인에게는 남은 수만
    const chip = (await view("co")).chips[P.one]!.find((c) => c.id === "e-n")!;
    expect(chip.left).toBe(0);
  },
  "P3-flag": async () => {
    const f = await addFlag("f-1", "연습", "world");
    await sql`insert into app.w_flag_values (world_id, flag_id) values (${W.guest}, ${f})`;
    for (const who of peopleOf(line("P3-flag"))) expect(await inner(who, "select * from app.w_flag_values"), who).toEqual([]);
    expect((await inner("member1", "select flag_id from app.w_flag_values")).length).toBe(1);
  },
  P14: async () => {
    // 하나가 다른 방(secret)에서 선택지를 기다리는 동안
    await addEntry("e-c", "고르기", { blocks: [choice("c1")] });
    await addEntry("e-t", "글", { blocks: [T("t1", "글")] });
    await good("co", "w_press", R.secret, "e-c", P.one, key());
    const was = await dump();
    expect(await call("co", "w_item_use", R.open, P.one, B.band, null, key())).toEqual(stop("char_busy"));
    expect(await call("co", "w_item_drop", R.open, P.one, B.herb, 1, key())).toEqual(stop("char_busy"));
    expect(await call("co", "w_give", R.open, P.one, B.band, P.two, 1, key())).toEqual(stop("char_busy"));
    expect(await call("co", "w_trade_offer", R.open, P.one, B.band, P.two, 1, "", key())).toEqual(stop("char_busy"));
    expect(await press("co", "e-t", P.one)).toEqual(stop("char_busy"));
    expect(await dump()).toBe(was);
    // 대화 · 주사위는 돼요
    await good("co", "w_msg_send", R.open, { t: "char", id: P.one }, "말은 돼요", key());
    await good("co", "w_dice", R.open, { t: "char", id: P.one }, { t: "num", n: 1, s: 6, m: 0 }, false, key());
    expect((await view("co")).chars.find((c) => c.id === P.one)!.busy).toBe(true);
    // 진행이 끝나면 풀려요
    await good("co", "w_answer", R.secret, "c1", { t: "pick", n: 0 }, P.one, key());
    expect((await call("co", "w_item_use", R.open, P.one, B.band, null, key())).ok).toBe(true);
  },
  P15: async () => {
    await addEntry("e-s", "조사하기", { blocks: [T("s1", "찾았어요")] }, "search");
    await addEntry("e-flee", "도망치기", { blocks: [{ id: "r1", t: "roll", v: { kind: "flee", dc: 0 } }, T("n1", "다음")] });
    await addEntry("e-q", "퀘스트 조건", { conds: [{ what: "quest", name: "q1", st: "done", cmp: "ge", val: 0 }], hide: "lock", lock: "퀘스트를 끝내야 해요", blocks: [] });
    await sql`update app.w_world_private set rules = rules || ${sql.json({ sys: { search: false, battle: false } } as never)} where world_id = ${W.guest}`;
    const v = await view("co");
    expect(v.chips[P.one]!.map((c) => c.id)).toEqual(["e-flee", "e-q"]);
    for (const who of peopleOf(line("P15"))) expect(await press(who, "e-s", who === "co" ? P.one : null), who).toEqual(NONE);
    expect(await press("co", "e-q", P.one)).toEqual(stop("entry_locked"));
    await good("co", "w_press", R.open, "e-flee", P.one, key());
    const gm = (await page("member1")).lines.slice(-2).map((l) => [l.scope, l.text]);
    expect(gm).toEqual([["gm", "시스템 꺼짐 — 판정 건너뜀"], ["room", "다음"]]);
    expect((await page("co")).lines.some((l) => l.text.includes("건너뜀")), "참여자에게는 줄 자체가 없어요").toBe(false);
  },
  R9: async () => {
    // 한 방에서 두 사람이 다른 진입을 동시에
    await addEntry("e-a", "가", { cnt: "n", cntN: 1, blocks: [choice("ca")] });
    await addEntry("e-b", "나", { cnt: "n", cntN: 1, blocks: [choice("cb")] });
    const two = await Promise.all([press("co", "e-a", P.one), press("co2", "e-b", P.two)]);
    expect(two.filter((x) => x.ok).length).toBe(1);
    expect(two.find((x) => !x.ok)).toEqual(stop("room_busy"));
    expect(Number((await sql`select count(*)::int as n from app.w_counters`)[0]!.n), "늦은 쪽 횟수는 안 깎여요").toBe(1);
    // 세계에 하나인 횟수를 두 방이 동시에(겹치는 캐릭터 없음)
    await sql`delete from app.w_runs`;
    await addEntry("e-w", "세계 하나", { cnt: "n", cntN: 1, cntBy: "world", blocks: [T("w1", "됐어요")] });
    const both = await Promise.all([press("co", "e-w", P.one, R.secret), press("co2", "e-w", P.two, R.gm)]);
    expect(both.filter((x) => x.ok).length).toBe(1);
    expect(["late", "count_end"]).toContain(both.find((x) => !x.ok)!.reason);
    expect((await sql`select n from app.w_counters where k = 'e:e-w:w'`)[0]!.n).toBe(1);
  },
  R10: async () => {
    await addEntry("e-c", "고르기", { blocks: [choice("c1")] });
    const two = await Promise.all([press("co", "e-c", P.one, R.open), press("co", "e-c", P.one, R.secret)]);
    expect(two.filter((x) => x.ok).length).toBe(1);
    expect(two.find((x) => !x.ok)).toEqual(stop("char_busy"));
    expect(await runs()).toBe(1);
  },
  "P13-run": async () => {
    await addEntry("e-c", "고르기", { blocks: [choice("c1"), { id: "j1", t: "roll", v: { kind: "search", stat: "s1", dc: 0, who: "each" } }] });
    await good("co", "w_press", R.open, "e-c", P.one, key());
    const was = JSON.stringify(await sql`select data from app.w_runs`);
    for (const who of peopleOf(line("P13-run"))) {
      const r = await answer(who, "c1", { t: "pick", n: 0 }, P.one);
      expect(r.ok, who).toBe(false);
      expect(["forbidden", "notfound"]).toContain(r.error);
    }
    expect(await answer("co2", "c1", { t: "pick", n: 0 }, P.two), "누를 차례가 아닌 사람").toEqual(stop("not_yours"));
    expect(await answer("member1", "c1", { t: "pick", n: 0 }, null), "GM도 남이 누른 선택지는 못 골라요").toEqual(stop("not_yours"));
    expect(JSON.stringify(await sql`select data from app.w_runs`)).toBe(was);
  },
  "P13-end": async () => {
    await addEntry("e-c", "고르기", { blocks: [choice("c1")] });
    await good("co", "w_press", R.open, "e-c", P.one, key());
    for (const who of peopleOf(line("P13-end"))) expect(await call(who, "w_run_end", R.open, key()), who).toMatchObject({ ok: false });
    for (const who of ["co", "co2", "world_only", "owner"] as const) expect(await call(who, "w_run_end", R.open, key()), who).toEqual(NONE);
    expect(await runs()).toBe(1);
  },
  "R9-tick": async () => {
    await addEntry("e-m", "다 같이", { blocks: [choice("m1", "major", { lim: 1, limU: "s", tdef: 1 })] });
    await good("co", "w_press", R.open, "e-m", P.one, key());
    await new Promise((ok) => setTimeout(ok, 1200));
    const many = await Promise.all([...Array(6)].map((_, i) => call((["co", "co2", "member1"] as const)[i % 3]!, "w_tick", R.open, key())));
    expect(many.every((x) => x.ok)).toBe(true);
    expect(many.filter((x) => (x.data as RunDone).settled).length, "계산은 한 번").toBe(1);
    const lines = (await page("co")).lines;
    expect(lines.filter((l) => l.text === "오른쪽으로 갔어요.").length).toBe(1);
    expect(await runs()).toBe(0);
  },
  "N8-gm": async () => {
    await addEntry("e-j", "숨긴 판정", { blocks: [{ id: "j1", t: "roll", v: { kind: "search", stat: "s1", dc: 0, hide: true, hmsg: "이상한 기분" } }] }, "search");
    await good("co", "w_press", R.open, "e-j", P.one, key());
    for (const who of peopleOf(line("N8-gm"))) {
      expect(await inner(who, "select * from app.w_message_gm"), who).toEqual([]);
      const lines = (await call(who, "w_msgs", R.open, null)).data as MsgPage | undefined;
      const card = lines?.lines.find((l) => l.kind === "judge");
      if (!card) continue;
      expect(card.gm ?? null, who).toBeNull();
      expect([card.judge!.dc, card.judge!.res, card.judge!.rolls[0]!.dice], who).toEqual([null, null, null]);
    }
    const g = (await page("member1")).lines.find((l) => l.kind === "judge")!;
    expect(g.gm).toMatchObject({ t: "judge", judge: { dc: 0, res: "ok" } });
    expect((await page("co")).lines.at(-1)!.text, "판정한 사람에게는 감춘 문구").toBe("이상한 기분");
    expect((await page("co2")).lines.some((l) => l.text === "이상한 기분")).toBe(false);
    if (live) {
      const sent = JSON.stringify(await sentAll(sql));
      expect(sent.includes('"gm"'), "실시간에는 GM 덧칸이 안 실려요").toBe(false);
    }
  },
};

describe("정답지 — 세계형 W4-①", () => {
  for (const l of SHEET.filter((x) => x.since === "W4-1")) it(`${l.id}: ${l.say}`, async () => {
    const probe = PROBES[l.id];
    expect(probe, `${l.id}를 해 볼 길이 없어요`).toBeDefined();
    await probe!();
  });
});

describe("블록 엔진 — 진짜 문으로", () => {
  it("누르기: 누른 줄 · 글 · 턴 하나 · 남은 횟수 · 하루 N번", async () => {
    await addEntry("e-1", "창문 보기", { cnt: "daily", cntN: 2, blocks: [T("t1", "비가 와요."), T("t2", "당신만 봐요.", { to: "presser" })] });
    const r = await good<RunDone>("co", "w_press", R.open, "e-1", P.one, key());
    expect(r).toEqual({ settled: false, run: null });
    const texts = (await page("co")).lines.slice(-3).map((l) => [l.kind, l.text]);
    expect(texts).toEqual([["sys", '하나 — "창문 보기" 선택'], ["acct", "비가 와요."], ["acct", "당신만 봐요."]]);
    expect((await page("co2")).lines.some((l) => l.text === "당신만 봐요."), "누른 사람에게만").toBe(false);
    expect((await view("co")).chips[P.one]![0]).toMatchObject({ left: 1, daily: true });
    await good("co", "w_press", R.open, "e-1", P.one, key());
    expect(await press("co", "e-1", P.one)).toEqual(stop("count_end"));
    // 남의 캐릭터 · 사망 · 없는 진입
    expect(await press("co2", "e-1", P.one)).toMatchObject({ ok: false });
    expect(await press("world_only", "e-1", P.dead)).toEqual(stop("char_dead"));
    expect(await press("co", "e-none", P.one)).toEqual(NONE);
    expect(await press("guest", "e-1", P.one)).toMatchObject({ ok: false });
  });

  it("선택지(누른 사람): 다른 사람은 못 고르고 · 고르면 그 갈래 · 카드는 그 자리에 결과", async () => {
    await addEntry("e-c", "갈림길", { blocks: [choice("c1"), T("after", "합류했어요.")] });
    await good("co", "w_press", R.open, "e-c", P.one, key());
    const card = (await page("co2")).lines.find((l) => l.kind === "choice")!;
    expect(card.choice).toMatchObject({ st: "wait", who: "presser", by: { id: P.one }, opts: [{ n: 0, t: "왼쪽" }, { n: 1, t: "오른쪽" }] });
    expect(await answer("co2", "c1", { t: "pick", n: 0 }, P.two)).toEqual(stop("not_yours"));
    expect(await answer("co", "nope", { t: "pick", n: 0 }, P.one)).toEqual(stop("late"));
    expect((await view("member1")).run).toMatchObject({ name: "갈림길", by: "하나", wait: "choice" });
    await good("co", "w_answer", R.open, "c1", { t: "pick", n: 1 }, P.one, key());
    const lines = (await page("co")).lines;
    expect(lines.slice(-2).map((l) => l.text)).toEqual(["오른쪽으로 갔어요.", "합류했어요."]);
    expect(lines.find((l) => l.id === card.id)!.choice).toMatchObject({ st: "done", pick: 1 });
    expect(await runs()).toBe(0);
  });

  it("다수결 · 제한시간: 시간이 끝나면 낸 표로(없으면 정해 둔 것) · 볼 때 계산", async () => {
    await addEntry("e-m", "다 같이", { blocks: [choice("m1", "major", { lim: 1, limU: "s", tdef: 1 })] });
    await good("co", "w_press", R.open, "e-m", P.one, key());
    const card = (await page("co")).lines.find((l) => l.kind === "choice")!;
    expect(card.choice!.voters.map((v) => v.id).sort()).toEqual([P.one, P.two].sort());
    await good("co", "w_answer", R.open, "m1", { t: "pick", n: 0 }, P.one, key());
    await new Promise((ok) => setTimeout(ok, 1300));
    expect(await good<RunDone>("co2", "w_tick", R.open, key())).toMatchObject({ settled: true });
    const after = (await page("co")).lines;
    expect(after.find((l) => l.id === card.id)!.choice).toMatchObject({ st: "time", pick: 0 });
    expect(after.at(-1)!.text).toBe("왼쪽으로 갔어요.");
  });

  it("판정(전원 각자 · 꼭 성공): 각자 굴리면 결과 · 갈래의 사람에게만", async () => {
    await addEntry("e-e", "다 같이 굴려요", { blocks: [{ id: "j1", t: "roll", v: { kind: "search", stat: "s1", dc: 0, who: "each", rule: "all" }, br: [{ k: "ok", ch: [T("ok", "모두 성공!", { to: "branch" })] }] }] }, "search");
    await good("co", "w_press", R.open, "e-e", P.one, key());
    const card = (await page("co")).lines.find((l) => l.kind === "judge")!;
    expect(card.judge!.need.map((x) => x.id).sort()).toEqual([P.one, P.two].sort());
    await good("co", "w_answer", R.open, "j1", { t: "roll" }, P.one, key());
    expect(await answer("co", "j1", { t: "roll" }, P.one)).toEqual(stop("not_yours"));
    await good("co2", "w_answer", R.open, "j1", { t: "roll" }, P.two, key());
    const done = (await page("co")).lines.find((l) => l.id === card.id)!.judge!;
    expect([done.st, done.res, done.rolls.length, done.dc]).toEqual(["done", "ok", 2, 0]);
    expect((await page("co2")).lines.at(-1)!.text).toBe("모두 성공!");
  });

  it("판정(방에서 정한 사람 · 협동): GM이 고르면 바로 굴려요 · 협동은 정한 수가 모이면", async () => {
    await addEntry("e-p", "누가 갈래", { blocks: [{ id: "p1", t: "roll", v: { kind: "search", stat: "s1", dc: 0, who: "picked" }, br: [{ k: "ok", ch: [T("pok", "갔어요.", { to: "roller" })] }] }] }, "search");
    await good("member1", "w_press", R.open, "e-p", null, key());
    expect(await answer("member1", "p1", { t: "choose", char: P.dead }, null), "사망한 캐릭터는 못 골라요").toEqual(stop("bad_pick"));
    await good("member1", "w_answer", R.open, "p1", { t: "choose", char: P.two }, null, key());
    expect((await page("co2")).lines.at(-1)!.text).toBe("갔어요.");
    await addEntry("e-co", "같이 밀기", { blocks: [{ id: "q1", t: "roll", v: { kind: "search", stat: "s1", dc: 0, who: "coop", coop: 2 } }] }, "search");
    await good("co", "w_press", R.open, "e-co", P.one, key());
    await good("co", "w_answer", R.open, "q1", { t: "join" }, P.one, key());
    expect(await runs()).toBe(1);
    await good("co2", "w_answer", R.open, "q1", { t: "join" }, P.two, key());
    const j = (await page("co")).lines.filter((l) => l.kind === "judge").at(-1)!.judge!;
    expect([j.st, j.res, j.joined.length]).toEqual(["done", "ok", 2]);
    expect(await runs()).toBe(0);
  });

  it("GM이 누르면 횟수 · 턴 · 누른 줄이 없고 · [강제로 끝내기]는 결과 없이 끝내요", async () => {
    await addEntry("e-g", "GM의 진입", { cnt: "n", cntN: 1, blocks: [choice("g1")] });
    await good("member1", "w_press", R.open, "e-g", null, key());
    expect((await page("co")).lines.some((l) => l.text.endsWith("\" 선택"))).toBe(false);
    expect(Number((await sql`select count(*)::int as n from app.w_counters`)[0]!.n)).toBe(0);
    expect(await answer("co", "g1", { t: "pick", n: 0 }, P.one), "GM이 누른 것은 GM의 선택").toEqual(stop("not_yours"));
    expect(await call("co", "w_run_end", R.open, key()), "참여자는 못 끝내요").toEqual(NONE);
    await good("member2", "w_run_end", R.open, key());
    const lines = (await page("co")).lines;
    expect(lines.find((l) => l.kind === "choice")!.choice!.st).toBe("void");
    expect(lines.at(-1)!.text).toBe('GM — 진행 중이던 "GM의 진입" 종료');
    expect(await runs()).toBe(0);
  });

  it("누른 사람이 방에서 빠지면 결과 없이 끝나요(방이 영영 잠기지 않게) · 방 완료도", async () => {
    await addEntry("e-c", "고르기", { blocks: [choice("c1")] });
    await good("co", "w_press", R.open, "e-c", P.one, key());
    await good("member1", "w_room_chars", R.open, { remove: [P.one] }, key());
    expect(await runs()).toBe(0);
    expect((await page("member1")).lines.find((l) => l.kind === "choice")!.choice!.st).toBe("void");
    await good("co2", "w_press", R.open, "e-c", P.two, key());
    await good("member1", "w_room_done", R.open, true, key());
    expect(await runs()).toBe(0);
  });

  it("공지: 세계의 열린 방 모두에 한 줄", async () => {
    await addEntry("e-n", "알리기", { blocks: [T("n1", "정전이에요.", { dest: "all" })] });
    await good("co", "w_press", R.open, "e-n", P.one, key());
    for (const room of [R.open, R.secret, R.gm]) expect((await lastOf("member1", room)).text, room).toBe("정전이에요.");
    expect((await lastOf("member1", R.open)).notice).toBe(true);
    expect((await lastOf("member1", R.done)).text, "완료한 방에는 안 가요").not.toBe("정전이에요.");
  });

  it("한 번만 실행 · 플래그 조건 · 세계에서 나가면 그 캐릭터의 플래그 · 횟수도 지워져요", async () => {
    const f = await addFlag("f-c", "열쇠", "char");
    await addEntry("e-o", "문", { cnt: "n", cntN: 5, blocks: [T("o1", "처음만", { once: "char" }), { id: "k1", t: "cond", v: flagOn(f), br: [{ k: "yes", ch: [T("y", "열쇠가 있어요")] }, { k: "no", ch: [T("n", "열쇠가 없어요")] }] }] });
    await good("co", "w_press", R.open, "e-o", P.one, key());
    expect((await page("co")).lines.slice(-2).map((l) => l.text)).toEqual(["처음만", "열쇠가 없어요"]);
    await sql`insert into app.w_flag_values (world_id, flag_id, character_id) values (${W.guest}, ${f}, ${P.one})`;
    await good("co", "w_press", R.open, "e-o", P.one, key());
    expect((await page("co")).lines.slice(-2).map((l) => l.text)).toEqual(['하나 — "문" 선택', "열쇠가 있어요"]);
    await good("co", "w_leave", W.guest, key());
    expect(Number((await sql`select count(*)::int as n from app.w_flag_values where character_id = ${P.one}`)[0]!.n)).toBe(0);
    expect(Number((await sql`select count(*)::int as n from app.w_counters where character_id = ${P.one}`)[0]!.n)).toBe(0);
  });

  it("세계 설정 › 판정 · 주사위: 저장 · 읽기 · 대성공의 끝은 주사위 안에서", async () => {
    const d0 = await good<WorldDetail>("member1", "w_get", W.guest);
    expect(d0.gm_side!.roll).toMatchObject({ dieN: 1, dieM: 10, succ: 10, show: "calc", critOn: false, coop: "a" });
    await good("member1", "w_save", W.guest, { dieN: { from: 1, to: 2 }, dieM: { from: 10, to: 6 }, show: { from: "calc", to: "res" }, perKind: { from: {}, to: { craft: { n: 1, m: 20 } } } }, key());
    const d1 = await good<WorldDetail>("member1", "w_get", W.guest);
    expect(d1.gm_side!.roll).toMatchObject({ dieN: 2, dieM: 6, show: "res", perKind: { craft: { n: 1, m: 20 } } });
    expect((await call("member1", "w_save", W.guest, { critHi: { from: 10, to: 13 } }, key())).error, "2D6의 최고값은 12").toBe("invalid");
    expect((await call("member1", "w_save", W.guest, { dieN: { from: 2, to: 9 } }, key())).error).toBe("invalid");
    expect(await call("co", "w_save", W.guest, { succ: { from: 10, to: 5 } }, key())).toMatchObject({ ok: false });
    // "결과만"이면 판정 카드에 숫자가 없어요(GM 덧칸에만)
    await addEntry("e-j", "판정", { blocks: [{ id: "j1", t: "roll", v: { kind: "search", stat: "s1", dc: 0 } }] }, "search");
    await good("co", "w_press", R.open, "e-j", P.one, key());
    const j = (await page("co2")).lines.find((l) => l.kind === "judge")!.judge!;
    expect([j.dc, j.die, j.rolls[0]!.total, j.res]).toEqual([null, null, null, "ok"]);
  });

  it("블록 연습실: 시험용 홈의 GM만 · 연습 진입이 버튼 줄에 · 연습 플래그로 숨김 진입이 보여요", async () => {
    expect(await call("member1", "w_lab", R.open, "blocks", null, key()), "진짜 홈에서는 없는 문").toEqual(NONE);
    process.env.WORLD_LAB = "1";
    expect(await call("co", "w_lab", R.open, "blocks", null, key())).toEqual(NONE);
    const n = await good<{ n: number }>("member1", "w_lab", R.open, "blocks", null, key());
    expect(n.n).toBe(labEntries({ fw: "a", fc: "b" }, "x", "p-").length + labBattleEntries({ foe: () => "f", item: () => "i" }, "p-", "s1").length + labAilEntries({ ail: () => "a", item: () => "i" }, "p-").length + labHuntEntries({ tk: () => "t", foe: "f", flag: "h" }, "p-").length + labMutEntries(() => "i", "p-").length + labDexEntries({ hand: () => "h", flag: "o" }, "p-").length);
    const chips = (await view("co")).chips[P.one]!;
    expect(chips.some((c) => c.name.startsWith("숨김 진입")), "플래그가 꺼져 있으면 숨김").toBe(false);
    expect(chips.find((c) => c.name === "잠긴 진입")!.lock).toBe("캐릭터의 연습 플래그를 켜야 눌러요");
    await good("member1", "w_lab", R.open, "flag", P.one, key());
    const after = (await view("co")).chips[P.one]!;
    expect(after.some((c) => c.name.startsWith("숨김 진입"))).toBe(true);
    expect(after.find((c) => c.name === "잠긴 진입")!.lock).toBeNull();
    // 다시 열면 연습 진입만 새로(겹치지 않아요)
    await good("member1", "w_lab", R.open, "blocks", null, key());
    expect(Number((await sql`select count(*)::int as n from app.w_entries where world_id = ${W.guest}`)[0]!.n)).toBe(n.n);
    // 연습 진입은 다 눌러지고(기다리는 것은 GM이 끝내요) 돌지 않는 블록이 없어요
    for (const c of (await view("member1")).gm!) {
      const r = await press("member1", c.id, null);
      expect(r.ok, `${c.name} ${JSON.stringify(r)}`).toBe(true);
      if (await runs()) await good("member1", "w_run_end", R.open, key());
    }
    expect((await page("member1")).lines.some((l) => l.text.includes("아직 지원하지 않는 블록"))).toBe(false);
  });

  it("GM 쪽 버튼 줄: 숨김 진입도 보이고(붙었나 · 숨김 / 잠김만) · 진행 중 표시", async () => {
    await leaky();
    const g = await view("member1");
    expect(g.gm!.map((c) => [c.name, c.cond, c.hide])).toEqual([["CANARY-HIDE 진입", true, "hide"], ["문 열기", false, "hide"]]);
    expect((await view("co")).chips[P.one]!.map((c) => c.name)).toEqual(["문 열기"]);
    expect(await view("guest")).toEqual({ chars: [], chips: {}, gm: null, run: null, busy: null, day: 1, timer: null, votes: [], invs: {}, due: {}, dueNext: null, battle: null, late: false });
  });

  it("플레이 화면이 받는 세계에도 진입 표가 생긴 뒤의 모습이 그대로예요", async () => {
    const v = await good<PlayView>("co", "w_play", W.guest);
    expect(v.rooms.length).toBeGreaterThan(0);
  });
});

/**
 * 기능 테스트 세계의 장면 6 · 16(tests/world/feature/scenes.ts의 SCENES — 진짜 엔진 · 진짜 문 위에서). 대본의 뜻은 실험 엔진 대본과 같고,
 * 장면 16의 [이동] 부분(지도 이동도 잠김)은 W5-①에서 켰어요. 한꺼번에 누르는 것은 위의 R9 · R10이 봐요.
 */
describe("기능 테스트 세계 — 장면 6 · 16(진짜 엔진 · 진짜 문)", () => {
  const NURI = "p-nuri";
  it("장면 6: 둘이 거의 동시에 누름 → 흐름 하나만 · 다른 하나는 진행 중으로 막힘 · 늦은 쪽은 횟수 · 턴 · 줄이 안 남아요 · 끝나면 다시 눌려요", async () => {
    await addEntry("e_breath", "입김 검사", { cnt: "n", cntN: 3, blocks: [choice("b1")] });
    await addEntry("e_pass", "통행 허가", { cnt: "n", cntN: 3, blocks: [T("p1", "허가")] });
    expect(await good<RunDone>("co", "w_press", R.open, "e_breath", P.one, key())).toMatchObject({ run: expect.any(String) });
    expect(await press("co2", "e_breath", P.two)).toEqual(stop("room_busy"));
    expect(await press("co2", "e_pass", P.two)).toEqual(stop("room_busy"));
    const v2 = await view("co2");
    expect(v2.chips[P.two]!.map((c) => [c.id, c.left])).toEqual([["e_breath", 3], ["e_pass", 3]]);
    expect(v2.busy).toEqual({ name: "입김 검사" });
    expect((await page("co")).lines.filter((l) => l.text.endsWith("\" 선택")).map((l) => l.text)).toEqual(['하나 — "입김 검사" 선택']);
    await good("co", "w_answer", R.open, "b1", { t: "pick", n: 0 }, P.one, key());
    expect((await press("co2", "e_breath", P.two)).ok).toBe(true);
  });

  it("장면 16: 내 다른 캐릭터로 바꿔 눌러도 같은 방은 잠김 · 누른 캐릭터 이름이 맞음 · 다른 방에서는 묶인 캐릭터만 막힘", async () => {
    await addChar(sql, { id: NURI, owner: PERSON_ID.co!, name: "누리", world: W.guest });
    await sql`insert into app.w_room_chars (room_id, character_id, added_at) values (${R.open}, ${NURI}, now())`;
    await sql`insert into app.w_room_chars (room_id, character_id, added_at) values (${R.secret}, ${P.two}, now())`;
    await addEntry("e_door", "문 두드리기", { blocks: [choice("d1")] });
    await addEntry("e_rest", "쉬기", { blocks: [T("r1", "쉬었어요.")] });
    // 하나(co)가 열린 방에서 기다리는 진입을 누름
    await good("co", "w_press", R.open, "e_door", P.one, key());
    // 같은 사람의 둘째 캐릭터 누리로 바꿔 눌러도 같은 방은 잠겨요 · 지도 이동도(W5-①)
    expect(await press("co", "e_rest", NURI)).toEqual(stop("room_busy"));
    await sql`insert into app.w_places (id, world_id, name) values ('pl-16a', ${W.guest}, '마당'), ('pl-16b', ${W.guest}, '문 앞')`;
    await sql`update app.w_rooms set place_id = 'pl-16a' where id = ${R.open}`;
    expect(await call("co", "w_move", R.open, "pl-16b", "pl-16a", key())).toEqual(stop("room_busy"));
    // 다른 방(secret): 묶인 하나는 막히고, 같은 방의 두울은 눌려요
    expect(await press("co", "e_rest", P.one, R.secret)).toEqual(stop("char_busy"));
    await good("co2", "w_press", R.secret, "e_rest", P.two, key());
    // 누른 캐릭터 이름: 두울이 눌렀으면 줄도 두울
    expect((await page("co2", R.secret)).lines.filter((l) => l.text.endsWith("\" 선택")).map((l) => l.text)).toEqual(['두울 — "쉬기" 선택']);
    // 끝나면 하나도 다른 방에서 눌려요
    await good("co", "w_answer", R.open, "d1", { t: "pick", n: 1 }, P.one, key());
    expect((await press("co", "e_rest", P.one, R.secret)).ok).toBe(true);
  });
});
