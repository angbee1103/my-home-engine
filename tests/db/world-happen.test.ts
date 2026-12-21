import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { _setHashCostForTests } from "@/lib/server/password";
import { _setStorageForTests } from "@/lib/server/storage";
import type { EntryView, MsgLine, MsgPage, PlayView, RunDone, WorldDetail } from "@/lib/world/types";
import { SHEET } from "../access/sheet";
import { peopleOf, type Person } from "../access/types";
import { PERSON_ID } from "../seed/people";
import { addChar } from "../seed/charSeed";
import { P, R, seedPlay } from "../seed/playSeed";
import { SEED_HASH_LOGN, delegatesOf } from "../seed/seedDb";
import { I, eff, seedState } from "../seed/stateSeed";
import { W, clearWorlds, seedWorlds } from "../seed/worldSeed";
import { browserKit, restoreDb, snapshotDb, type Browser, type LOGIN, type Snap } from "./browser";
import { asOutside, asReader, connect } from "./helpers";
import { canSend, fakeLiveEnv, sentAll } from "./live";
import { memoryStore } from "./memStore";

/**
 * 정답지 + 진짜 문 — 세계형 W4-②(일어나는 일 블록: 효과 · 얻기 · 잃기 · 플래그 · 브금 · 받을 사람 정하기).
 * 자리와 방은 playSeed(GM = 멤버 1 · 공동 GM = 멤버 2 · 하나 = 공동 작성자 · 두울 = 둘째 공동 작성자 · 세엣(사망) = 세계 전용 멤버) · 가방은 stateSeed(하나: 화폐 777 · 체력 50).
 * 주사위 개수(1d3)는 서버가 굴려서 범위만 봐요. 셈은 tests/unit/world-happen.test.ts가 따로 봐요.
 * 표식 낱말: CANARY-FLAG(플래그 이름) · CANARY-BGM(블록 브금의 제목).
 */
const sql = connect(12);
_setHashCostForTests(SEED_HASH_LOGN);
const { Browser } = browserKit(sql);
const env = fakeLiveEnv();
const NONE = { ok: false, error: "notfound" };
const stop = (reason: string) => ({ ok: false, error: "blocked", reason });
const line = (n: string) => SHEET.find((l) => l.id === n)!;
let seq = 0;
const key = () => `t-hap-${String(++seq).padStart(16, "0")}`;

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
const texts = async (who: Person, room: string = R.open) => (await page(who, room)).lines.map((l) => l.text);
const view = (who: Person, room: string = R.open) => good<EntryView>(who, "w_entries", room);
const play = (who: Person) => good<PlayView>(who, "w_play", W.guest);
const press = (who: Person, entry: string, char: string | null, room: string = R.open) => call(who, "w_press", room, entry, char, key());
const answer = (who: Person, block: string, act: unknown, char: string | null, room: string = R.open) => call(who, "w_answer", room, block, act, char, key());
let ord = 0;
async function addEntry(id: string, name: string, blocks: unknown[], data: Record<string, unknown> = {}): Promise<string> {
  await sql`insert into app.w_entries (id, world_id, place_id, name, kind, ord, data) values (${id}, ${W.guest}, null, ${name}, 'act', ${++ord}, ${sql.json({ ...data, blocks } as never)})`;
  return id;
}
async function addFlag(id: string, name: string, scope: "world" | "room" | "char"): Promise<string> {
  await sql`insert into app.w_flag_defs (id, world_id, name, scope) values (${id}, ${W.guest}, ${name}, ${scope})`;
  return id;
}
const flags = async () => (await sql`select flag_id, coalesce(room_id, '') as room, coalesce(character_id, '') as ch from app.w_flag_values order by 1, 2, 3`).map((r) => `${r.flag_id}${r.room ? `@${r.room}` : ""}${r.ch ? `@${r.ch}` : ""}`);
const state = async (char: string) => (await sql`select hp, money from app.w_char_state where character_id = ${char}`)[0] as { hp: number; money: number } | undefined;
const bagOf = async (char: string) => (await sql`select item_id, n from app.w_inventory where character_id = ${char} order by ord, id`).map((r) => [r.item_id, r.n]);
const runs = async () => Number((await sql`select count(*)::int as n from app.w_runs`)[0]!.n);
const giveOf = (l: MsgLine | undefined) => l?.give ?? null;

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

/** Y53의 자료 — 화폐를 받고 내고 · 가방이 넘치게 받아요(하나: 777 → 797 → 757) */
async function money(): Promise<void> {
  await addEntry("e-coin", "보상", [
    { id: "g1", t: "gain", v: { kind: "coin", cnt: "20", to: "presser" } },
    { id: "l1", t: "lose", v: { kind: "coin", cnt: "40", who: "presser" } },
    { id: "g2", t: "gain", v: { kind: "item", name: I.key, cnt: "30", to: "presser" } },
  ]);
  await good<RunDone>("co", "w_press", R.open, "e-coin", P.one, key());
}
const CLAIM = /받을 것에 맡아/;

const PROBES: Record<string, () => Promise<void>> = {
  Y53: async () => {
    await money();
    expect(await state(P.one)).toMatchObject({ money: 757 });
    for (const who of peopleOf(line("Y53"))) {
      const seen = JSON.stringify(await call(who, "w_msgs", R.open, null));
      for (const no of line("Y53").leak!) expect(says(seen, no), `${who} ${no}`).toBe(false);
      expect(CLAIM.test(seen), `${who} 맡아 둔 줄`).toBe(who === "co" || who === "member1");
    }
    const t = await texts("co2");
    expect(t).toContain("하나가 20코인을 받았어요.");
    expect(t).toContain("하나가 40코인을 냈어요.");
    // 가방 칸 수(쓴 칸 / 모든 칸)도 줄에는 없어요
    expect(JSON.stringify(await page("co")).match(/\d+ ?\/ ?10\b/), "가방 칸 수").toBeNull();
  },
  "Y53-live": async () => {
    if (!live) return;
    await money();
    const sent = await sentAll(sql);
    const tail = (t: string) => t.split(":").slice(2).join(":");
    for (const s of sent) for (const no of line("Y53-live").leak!) expect(says(JSON.stringify(s.payload), no), `${s.topic} ${no}`).toBe(false);
    const claims = sent.filter((s) => CLAIM.test(JSON.stringify(s.payload)));
    expect(claims.length, "맡아 둔 줄이 실제로 나갔어요").toBeGreaterThan(0);
    for (const s of claims) expect([`c:${P.one}`, "g"]).toContain(tail(s.topic));
  },
  Y54: async () => {
    await addFlag("f-w", "CANARY-FLAG", "world");
    await addEntry("e-f", "스위치", [
      { id: "f1", t: "flag", v: { name: "f-w", on: true } },
      { id: "s1", t: "board", v: { board: "b-1" } },
      { id: "q1", t: "quest", v: { mode: "start", quest: "q-1" } },
    ]);
    await good<RunDone>("co", "w_press", R.open, "e-f", P.one, key());
    expect(await flags()).toEqual(["f-w"]);
    for (const who of peopleOf(line("Y54"))) {
      const seen = JSON.stringify(await call(who, "w_msgs", R.open, null));
      for (const no of line("Y54").leak!) expect(says(seen, no), `${who} ${no}`).toBe(false);
      expect(seen.includes("건너뛰었어요"), `${who} 건너뛴 까닭`).toBe(false);
      expect(JSON.stringify(await inner(who, "select body from app.w_messages")).includes("CANARY-FLAG"), `${who} 표 직접`).toBe(false);
    }
    const g = (await texts("member1")).slice(-3);
    expect(g).toEqual(['플래그 "CANARY-FLAG" 켜짐 (세계 전체)', "아직 이 세계에서 돌지 않는 블록이라 건너뛰었어요(board)", "아직 이 세계에서 돌지 않는 블록이라 건너뛰었어요(quest)"]);
    expect((await texts("member2")).slice(-3)).toEqual(g);
    if (live) for (const s of await sentAll(sql)) if (!s.topic.endsWith(":g")) expect(JSON.stringify(s.payload).includes("CANARY-FLAG"), s.topic).toBe(false);
  },
  Y55: async () => {
    // 하나가 비공개 방(secret — 두울 · 구경꾼은 못 읽음)에서 브금을 바꿔요
    await addEntry("e-m", "음악", [{ id: "m1", t: "bgm", v: { mode: "set", yt: "dQw4w9WgXcQ", title: "CANARY-BGM", scope: "room" } }]);
    await good<RunDone>("co", "w_press", R.secret, "e-m", P.one, key());
    for (const who of peopleOf(line("Y55"))) {
      const r = await call(who, "w_play", W.guest);
      const seen = JSON.stringify(r);
      expect(says(seen, "CANARY-BGM"), who).toBe(false);
      if (r.ok) expect(Object.keys((r.data as PlayView).bgm.rooms), who).not.toContain(R.secret);
    }
    for (const who of ["co", "member1", "member2"] as const) expect((await play(who)).bgm.rooms[R.secret], who).toMatchObject({ yt: "dQw4w9WgXcQ", title: "CANARY-BGM" });
    expect((await play("member2")).bgm.rooms[R.secret], "공동 GM은 읽는 방 모두").toBeDefined();
    for (const who of ["co", "co2", "member1", "member2", "owner", "guest"] as const) {
      expect(await inner(who, "select * from app.w_room_marks"), who).toEqual([]);
      expect(await inner(who, "select * from app.w_world_state"), who).toEqual([]);
    }
    for (const t of ["w_room_marks", "w_world_state"]) {
      const out = await asOutside(sql, "authenticated", { sub: PERSON_ID.co }, (tx) => tx.unsafe(`select * from app.${t}`));
      expect(out.kind === "denied" || out.rows.length === 0, t).toBe(true);
      const anon = await asOutside(sql, "anon", null, (tx) => tx.unsafe(`select * from app.${t}`));
      expect(anon.kind === "denied" || anon.rows.length === 0, t).toBe(true);
    }
    if (live) for (const s of await sentAll(sql)) if (!s.topic.endsWith(":g")) expect(says(JSON.stringify(s.payload), "CANARY-BGM"), s.topic).toBe(false); // GM 채널에는 GM 쪽 기록 줄
  },
  "Y55-set": async () => {
    const save = (who: Person, patch: Record<string, unknown>) =>
      call(who, "w_save", W.guest, Object.fromEntries(Object.entries(patch).map(([k, to]) => [k, { from: k === "bgmOn" ? false : k === "bgmVol" ? 60 : "", to }])), key());
    const was = (await sql`select design from app.w_worlds where id = ${W.guest}`)[0]!.design;
    for (const who of peopleOf(line("Y55-set"))) expect((await save(who, { bgmOn: true, bgmYt: "dQw4w9WgXcQ" })).ok, who).toBe(false);
    expect(await save("member1", { bgmYt: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" })).toMatchObject({ ok: false, error: "invalid" });
    expect(await save("member1", { bgmVol: 101 })).toMatchObject({ ok: false, error: "invalid" });
    expect(await save("member1", { bgmT: "x".repeat(31) })).toMatchObject({ ok: false, error: "invalid" });
    expect(await save("member1", { bgmVol: 0 })).toMatchObject({ ok: false, error: "invalid" });
    expect((await sql`select design from app.w_worlds where id = ${W.guest}`)[0]!.design).toEqual(was);
    await good("member1", "w_save", W.guest, { bgmOn: { from: false, to: true }, bgmYt: { from: "", to: "dQw4w9WgXcQ" }, bgmT: { from: "", to: "세계 곡" }, bgmVol: { from: 60, to: 40 } }, key());
    expect((await play("co")).world.design).toMatchObject({ bgmOn: true, bgmYt: "dQw4w9WgXcQ", bgmList: "", bgmT: "세계 곡", bgmVol: 40 });
    // 공동 GM도 고쳐요
    await good("member2", "w_save", W.guest, { bgmVol: { from: 40, to: 50 } }, key());
    const d = (await good<WorldDetail>("guest", "w_get", W.guest));
    expect(d.gm_side, "손님에게는 GM 칸 없음").toBeNull();
  },
  Y56: async () => {
    await addEntry("e-p", "나눠 주기", [{ id: "g1", t: "gain", v: { kind: "item", name: I.herb, cnt: "2", to: "picked" } }]);
    await good<RunDone>("co", "w_press", R.open, "e-p", P.one, key());
    const was = JSON.stringify([await sql`select data from app.w_runs`, await bagOf(P.two)]);
    const pick = (char: string) => ({ t: "choose", char });
    expect(await answer("guest", "g1", pick(P.two), null)).toMatchObject({ ok: false });
    expect(await answer("owner", "g1", pick(P.two), null)).toMatchObject({ ok: false });
    expect(await answer("world_only", "g1", pick(P.two), P.dead)).toEqual(stop("char_dead"));
    expect(await answer("co2", "g1", pick(P.dead), P.two), "사망한 캐릭터").toEqual(stop("bad_pick"));
    expect(await answer("co2", "g1", pick(P.shut), P.two), "남의 세계 · 그 방에 없는 캐릭터").toEqual(stop("bad_pick"));
    expect(await answer("co2", "g1", { t: "pick", n: 0 }, P.two), "고르는 모양이 다름").toEqual(stop("bad_pick"));
    expect(await answer("co2", "g1", pick(P.two), P.two, R.gm), "다른 방").toMatchObject({ ok: false });
    expect(JSON.stringify([await sql`select data from app.w_runs`, await bagOf(P.two)])).toBe(was);
    await good("co2", "w_answer", R.open, "g1", pick(P.two), P.two, key());
    expect(await bagOf(P.two)).toEqual([[I.herb, 2]]);
    expect(await runs()).toBe(0);
  },
  "Y47-bgm": async () => {
    const SONG = "https://youtu.be/M7lc1UVf-VE";
    // 진짜 홈(연습실 꺼짐) — GM에게도 없는 문
    expect(await call("member1", "w_lab_bgm", R.open, SONG, key())).toEqual(NONE);
    process.env.WORLD_LAB = "1";
    await good("member1", "w_lab", R.open, "blocks", null, key());
    for (const who of peopleOf(line("Y47-bgm"))) {
      const r = await call(who, "w_lab_bgm", R.open, SONG, key());
      if (who === "guest") expect(["notfound", "forbidden"], who).toContain(r.error); // 로그인 전에는 문 틀이 먼저 거절
      else expect(r, who).toEqual(NONE);
    }
    expect(await call("member1", "w_lab_bgm", R.open, "https://example.com/x", key())).toMatchObject({ ok: false, error: "invalid" });
    const mine = await addEntry("e-mine", "내 진입", [{ id: "mm", t: "bgm", v: { mode: "set", yt: "dQw4w9WgXcQ", scope: "room" } }]);
    expect((await good<{ n: number }>("member1", "w_lab_bgm", R.open, SONG, key())).n).toBe(1);
    const lab = (await sql`select data from app.w_entries where data ->> 'lab' = 'true' and data::text like '%"bgm"%' and data::text like '%"set"%'`).map((r) => JSON.stringify(r.data));
    expect(lab.length).toBe(1);
    expect(lab[0]).toContain("M7lc1UVf-VE");
    expect(JSON.stringify((await sql`select data from app.w_entries where id = ${mine}`)[0]!.data), "GM이 만든 진입은 안 바뀌어요").toContain("dQw4w9WgXcQ");
    // 블록 연습실을 다시 열어도 넣은 곡은 그대로
    await good("member1", "w_lab", R.open, "blocks", null, key());
    expect(JSON.stringify(await sql`select data from app.w_entries where data ->> 'lab' = 'true'`)).toContain("M7lc1UVf-VE");
  },
  R28: async () => {
    // 하나 · 두울이 든 방에서 [같은 방 전원 켜기]를 누르는 순간 GM이 하나를 빼요 — 몇 번을 해도 "그 순간 방에 든 캐릭터"로만
    await addFlag("f-c", "열쇠", "char");
    await addEntry("e-on", "모두 켜기", [{ id: "f1", t: "flag", v: { name: "f-c", on: true, to: "room" } }]);
    for (let i = 0; i < 6; i++) {
      await sql`delete from app.w_flag_values`;
      await sql`insert into app.w_room_chars (room_id, character_id, added_at) values (${R.open}, ${P.one}, now()) on conflict do nothing`;
      const [p, out] = await Promise.all([press("co2", "e-on", P.two), call("member1", "w_room_chars", R.open, { remove: [P.one] }, key())]);
      expect([p.ok, out.ok], JSON.stringify([p, out])).toEqual([true, true]);
      const order = (await sql`select body from app.w_messages where room_id = ${R.open} and (body like '%모두 켜기%' or body like '%나갔어요%') order by seq desc limit 2`).map((r) => r.body as string).reverse();
      const pressedFirst = order[0]!.includes("모두 켜기");
      expect(await flags(), `${i}: ${order.join(" → ")}`).toEqual(pressedFirst ? [`f-c@${P.one}`, `f-c@${P.two}`] : [`f-c@${P.two}`]);
    }
  },
};

describe("정답지 — 세계형 W4-②", () => {
  for (const l of SHEET.filter((x) => x.since === "W4-2")) it(`${l.id}: ${l.say}`, async () => {
    const probe = PROBES[l.id];
    expect(probe, `${l.id}를 해 볼 길이 없어요`).toBeDefined();
    await probe!();
  });
});

describe("일어나는 일 블록 — 진짜 문으로", () => {
  it("효과: 누른 사람 · 같은 방 전원 — 줄은 방 모두에게 · 체력이 바뀌고 실시간 겉도", async () => {
    await addEntry("e-e", "가시덤불", [
      { id: "e1", t: "effect", v: { list: [eff("hp", -10)], who: "presser" } },
      { id: "e2", t: "effect", v: { list: [eff("hp", 5)], who: "room" } },
    ]);
    await good<RunDone>("co", "w_press", R.open, "e-e", P.one, key());
    expect((await state(P.one))!.hp).toBe(45);
    expect((await state(P.two))?.hp ?? 100, "두울은 처음 100에서 +5(끝 100)").toBe(100);
    expect((await state(P.dead))?.hp ?? null, "사망은 안 받아요").not.toBe(105);
    expect((await texts("guest")).slice(-2)).toEqual(["하나 체력 −10 (40 / 100)", "하나 체력 +5 (45 / 100)"]); // 이미 꽉 찬 두울은 바뀐 것이 없어 줄에서 빠져요
  });

  it("얻기: 아이템 1d3 · 같은 방 전원 — 카드 하나 · 사람마다 따로 굴려요", async () => {
    await addEntry("e-g", "보급 상자", [{ id: "g1", t: "gain", v: { kind: "item", name: I.herb, cnt: "1d3", to: "room" } }]);
    await good<RunDone>("co", "w_press", R.open, "e-g", P.one, key());
    const card = giveOf((await page("co2")).lines.at(-1));
    expect(card).toMatchObject({ act: "gain", head: "[얻기] 약초 ×1d3", st: "done", cands: [] });
    expect(card!.rows.map((r) => r.id)).toEqual([P.one, P.two]);
    const herb = (await bagOf(P.one)).find(([i]) => i === I.herb)![1] as number;
    expect(herb - 3).toBeGreaterThanOrEqual(1);
    expect(herb - 3).toBeLessThanOrEqual(3);
    expect(card!.rows[0]!.t).toBe(`${herb - 3}개`);
  });

  it("잃기: 가진 만큼만 · 장착한 것을 가져가면 그 효과도 끝", async () => {
    await addEntry("e-l", "도둑", [
      { id: "l1", t: "lose", v: { kind: "item", name: I.band, cnt: "99", who: "presser" } },
      { id: "l2", t: "lose", v: { kind: "item", name: I.pipe, cnt: "1", who: "presser" } },
      { id: "l3", t: "lose", v: { kind: "item", name: I.tea, cnt: "1", who: "presser" } },
    ]);
    await good<RunDone>("co", "w_press", R.open, "e-l", P.one, key());
    expect((await bagOf(P.one)).map(([i]) => i)).toEqual([I.kit, I.power, I.knife, I.herb]);
    expect((await sql`select id from app.w_effects where character_id = ${P.one} order by id`).map((r) => r.id)).toEqual(["x-odd"]);
    expect((await texts("co")).slice(-2)).toEqual(["하나가 붕대 10개를 잃었어요.", "하나가 쇠파이프 1개를 잃었어요."]);
    expect((await texts("member1")).at(-1), "없는 것은 GM에게만").toMatch(/건너뛰었어요|가진 것이 없어/);
  });

  it("받을 사람 정하기: 기다리는 카드 · GM이 정해도 돼요 · 강제로 끝내면 '끝난 진행'", async () => {
    await addEntry("e-p", "치료", [{ id: "e1", t: "effect", v: { list: [eff("hp", 20)], who: "picked" } }]);
    await good<RunDone>("co", "w_press", R.open, "e-p", P.one, key());
    const card = giveOf((await page("guest")).lines.at(-1))!;
    expect(card).toMatchObject({ st: "wait", head: "[효과]", cands: [{ id: P.one }, { id: P.two }] });
    expect((await view("member1")).run).toMatchObject({ name: "치료", wait: "pick" });
    await good("member1", "w_answer", R.open, "e1", { t: "choose", char: P.one }, null, key());
    expect((await state(P.one))!.hp).toBe(70);
    await good<RunDone>("co", "w_press", R.open, "e-p", P.one, key());
    await good("member1", "w_run_end", R.open, key());
    expect(giveOf((await page("co")).lines.find((l) => l.give?.st === "void"))).not.toBeNull();
    expect(await runs()).toBe(0);
  });

  it("플래그: 세계 · 이 대화방 · 그 캐릭터만 — 켜고 끄기 · 조건 진입에서 바로 보여요", async () => {
    await addFlag("f-w", "전기", "world");
    await addFlag("f-r", "불", "room");
    await addFlag("f-c", "열쇠", "char");
    await addEntry("e-f", "스위치", [
      { id: "f1", t: "flag", v: { name: "f-w", on: true } },
      { id: "f2", t: "flag", v: { name: "f-r", on: true } },
      { id: "f3", t: "flag", v: { name: "f-c", on: true, to: "presser" } },
    ]);
    await addEntry("e-see", "불 켜진 방에서만", [], { conds: [{ what: "flag", name: "f-r", st: "on", cmp: "eq", val: 0 }], hide: "hide" });
    await good<RunDone>("co", "w_press", R.open, "e-f", P.one, key());
    expect(await flags()).toEqual(["f-c@" + P.one, "f-r@" + R.open, "f-w"]);
    expect((await view("co")).chips[P.one]!.map((c) => c.id)).toContain("e-see");
    expect((await view("co", R.secret)).chips[P.one]!.map((c) => c.id), "다른 방에서는 꺼짐").not.toContain("e-see");
    await addEntry("e-off", "끄기", [{ id: "o1", t: "flag", v: { name: "f-c", on: false, to: "presser" } }, { id: "o2", t: "flag", v: { name: "f-w", on: false } }]);
    await good<RunDone>("co", "w_press", R.open, "e-off", P.one, key());
    expect(await flags()).toEqual(["f-r@" + R.open]);
  });

  it("브금: 이 방 → 세계 전체 끄기 → 세계 브금으로 — 플레이 화면의 값 · 들리는 차례", async () => {
    await addEntry("e-m", "음악", [
      { id: "m1", t: "bgm", v: { mode: "set", yt: "dQw4w9WgXcQ", title: "방 곡", scope: "room", fade: "slow" } },
      { id: "m2", t: "bgm", v: { mode: "off", scope: "world", fade: "now" } },
    ]);
    await addEntry("e-back", "되돌리기", [{ id: "m3", t: "bgm", v: { mode: "world", scope: "room" } }, { id: "m4", t: "bgm", v: { mode: "world", scope: "world" } }]);
    await good<RunDone>("co", "w_press", R.open, "e-m", P.one, key());
    const v = (await play("co2")).bgm;
    expect(v.rooms[R.open]).toEqual({ yt: "dQw4w9WgXcQ", list: "", title: "방 곡", by: "음악", fade: "slow" });
    expect(v.world).toEqual({ off: true, by: "음악", fade: "now" });
    expect((await texts("co2")).some((t) => t.includes("곡")), "대화창에는 카드가 없어요").toBe(false);
    await good<RunDone>("co", "w_press", R.open, "e-back", P.one, key());
    expect((await play("co2")).bgm).toEqual({ world: null, rooms: {} });
  });

  it("장면 12(R28): 같은 방 전원 켜기 — 그 순간 방에 있던 캐릭터만 · 새 방에서도 남음 · 끄기도 같음", async () => {
    await addChar(sql, { id: "p-four", owner: PERSON_ID.co2!, name: "네엣", world: W.guest });
    await addFlag("f-c", "열쇠", "char");
    await addEntry("e-on", "모두 켜기", [{ id: "a1", t: "flag", v: { name: "f-c", on: true, to: "room" } }]);
    await addEntry("e-off", "모두 끄기", [{ id: "b1", t: "flag", v: { name: "f-c", on: false, to: "room" } }]);
    await addEntry("e-chk", "열쇠 확인", [{ id: "c1", t: "cond", v: { what: "flag", name: "f-c", st: "on", cmp: "eq", val: 0 }, br: [{ k: "yes", ch: [{ id: "c2", t: "text", v: { body: [{ t: "열쇠가 있어요." }] } }] }, { k: "no", ch: [{ id: "c3", t: "text", v: { body: [{ t: "열쇠가 없어요." }] } }] }] }]);
    await good<RunDone>("co", "w_press", R.open, "e-on", P.one, key());
    expect(await flags(), "사망한 세엣은 빠져요").toEqual([`f-c@${P.one}`, `f-c@${P.two}`]);
    // 늦게 든 네엣은 안 켜져요
    await good("member1", "w_room_chars", R.open, { add: ["p-four"] }, key());
    await good<RunDone>("co2", "w_press", R.open, "e-chk", "p-four", key());
    expect((await texts("co2")).at(-1)).toBe("열쇠가 없어요.");
    // 두울은 다른 방(GM의 방)에서도 켜져 있어요
    await good<RunDone>("co2", "w_press", R.gm, "e-chk", P.two, key());
    expect((await texts("co2", R.gm)).at(-1)).toBe("열쇠가 있어요.");
    // 끄기도 그 순간 방에 든 사람만(GM의 방에서 끄면 두울만)
    await good<RunDone>("co2", "w_press", R.gm, "e-off", P.two, key());
    expect(await flags()).toEqual([`f-c@${P.one}`]);
  });
});
