import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { _setHashCostForTests } from "@/lib/server/password";
import { _setStorageForTests } from "@/lib/server/storage";
import type { BagDone, CharBag, MsgPage, PlayView, WorldDetail } from "@/lib/world/types";
import { SHEET } from "../access/sheet";
import { peopleOf, type Person } from "../access/types";
import { goodChar } from "../seed/charSeed";
import { PERSON_ID } from "../seed/people";
import { P, R, seedPlay } from "../seed/playSeed";
import { SEED_HASH_LOGN, delegatesOf } from "../seed/seedDb";
import { B, I, RULES_ON, addBag, addFx, addItem, seedState } from "../seed/stateSeed";
import { W, clearWorlds, seedWorlds } from "../seed/worldSeed";
import { browserKit, restoreDb, snapshotDb, type Browser, type LOGIN, type Snap } from "./browser";
import { asReader, connect } from "./helpers";
import { canSend, fakeLiveEnv, sentAll } from "./live";
import { memoryStore } from "./memStore";

/**
 * 정답지 — 세계형 W3-①(수치 · 가방 · 장비 · 화폐 · 효과)의 줄을 서버 문 · 안쪽 읽기 · 실시간 표에 해 봐요.
 * 자리와 방은 playSeed · 가방은 stateSeed. 셈(효과 · 겹치기 · 턴)은 tests/unit/world-engine.test.ts가 따로 봐요.
 */
const sql = connect(12);
_setHashCostForTests(SEED_HASH_LOGN);
const { Browser } = browserKit(sql);
const env = fakeLiveEnv();
const DENY = { ok: false, error: "forbidden" };
const NONE = { ok: false, error: "notfound" };
const stop = (reason: string) => ({ ok: false, error: "blocked", reason });
const line = (n: string) => SHEET.find((l) => l.id === n)!;
let seq = 0;
const key = () => `t-state-${String(++seq).padStart(16, "0")}`;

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
const eat = (who: Person, row: string, to: string | null = null, room: string = R.open, char: string = P.one) => call(who, "w_item_use", room, char, row, to, key());
const eatOk = (who: Person, row: string, to: string | null = null, room: string = R.open, char: string = P.one) => good<BagDone>(who, "w_item_use", room, char, row, to, key());
const bagOf = (who: Person, char: string) => good<CharBag>(who, "w_bag", char);
const play = (who: Person) => good<PlayView>(who, "w_play", W.guest);
const faceOf = async (who: Person, char: string) => (await play(who)).chars.find((c) => c.id === char)!.face;
const state = async (char: string) => (await sql`select hp, pol, men, money from app.w_char_state where character_id = ${char}`)[0];
const counts = async (char: string) => [Number((await sql`select count(*) as n from app.w_inventory where character_id = ${char}`)[0]!.n), Number((await sql`select count(*) as n from app.w_effects where character_id = ${char}`)[0]!.n)];
const lastLine = async (who: Person, room: string = R.open) => (await good<MsgPage>(who, "w_msgs", room, null)).lines.at(-1)!;
/** 표식이 **값으로** 들어 있나 — 무작위 번호 · 때 안에 우연히 섞인 777은 안 세요 */
const says = (text: string, word: string) => new RegExp(`(?<![0-9A-Za-z.])${word}(?![0-9A-Za-z])`).test(text);
/** 하나의 놀이 상태 전부(바뀐 것이 있나 견주기) */
const dump = async () => JSON.stringify([await sql`select * from app.w_char_state order by 1`, await sql`select * from app.w_inventory order by 1`, await sql`select * from app.w_effects order by 1`]);

const hurt = (char: string, hp: number) => sql`insert into app.w_char_state (character_id, world_id, hp, pol, men) values (${char}, ${W.guest}, ${hp}, 0, 100) on conflict (character_id) do update set hp = excluded.hp`;

beforeAll(async () => {
  snap = await snapshotDb(sql);
  live = await canSend(sql);
  _setStorageForTests(memoryStore());
});
beforeEach(async () => {
  await restoreDb(sql, snap);
  browsers = new Map();
  await sql`update app.home_private set delegates = ${sql.json(delegatesOf("all"))}`;
  await sql`delete from app.rate_counters`;
  await sql`delete from app.files where state = 'w_mat'`;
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
  await sql`delete from app.files where state = 'w_mat'`;
  await clearWorlds(sql);
  await restoreDb(sql, snap);
  await sql.end();
});

const PROBES: Record<string, () => Promise<void>> = {
  P5: async () => {
    const l = line("P5");
    for (const who of peopleOf(l)) {
      const r = await call(who, "w_bag", P.one);
      if (who !== "guest" && who !== "pending" && who !== "rejected") expect(r, who).toEqual(NONE);
      else expect(r.ok, who).toBe(false);
      expect(r, `${who} 없는 캐릭터와 같은 답`).toEqual(await call(who, "w_bag", "no-such"));
      const all = JSON.stringify([await call(who, "w_play", W.guest), await call(who, "w_char_get", P.one), await call(who, "w_get", W.guest), await call(who, "w_msgs", R.open, null), await call(who, "w_char_desk", W.guest, null)]);
      for (const no of l.leak!) expect(says(all, no), `${who} ${no}`).toBe(false);
      const seen = (await call(who, "w_play", W.guest)) as { data?: PlayView };
      for (const c of seen.data?.chars ?? []) {
        expect(Object.keys(c.face).sort(), who).toEqual(["bars", "end", "fx", "stats", "traits", "worn"]);
        for (const x of c.face.worn) expect(Object.keys(x).sort(), "장비의 남은 횟수 0").toEqual(["at", "n", "pic", "slot"]);
      }
    }
  },
  "P5-own": async () => {
    for (const who of peopleOf(line("P5-own"))) {
      const b = await bagOf(who, P.one);
      expect([b.money, b.coin, b.used, b.max, b.mine], who).toEqual([777, "코인", 5, 10, who === "co"]);
      expect(b.bag.map((i) => [i.n, i.c])).toEqual([["붕대", 10], ["CANARY-BAG 구급상자", 2], ["힘의 물약", 1], ["식칼", 1], ["약초", 3]]);
      expect(b.worn.map((i) => [i.n, i.slot, i.left])).toEqual([["쇠파이프", "e1", 2]]);
    }
    expect((await bagOf("co2", P.two)).bag, "상태 줄이 없던 캐릭터도 열려요").toEqual([]);
  },
  P6: async () => {
    for (const who of peopleOf(line("P6"))) {
      const c = (await play(who)).chars.find((x) => x.id === P.one)!;
      expect([c.face.bars, c.face.worn, c.face.end], who).toEqual([{ hp: 50, pol: 30 }, [{ slot: "e1", at: 0, n: "쇠파이프", pic: I.picPipe }], null]);
      expect(c.face.fx.map((f) => [f.from, f.amt, f.ends, f.left, f.good]).sort(), `${who}: 수치와 남은 턴까지`).toEqual([["묘한 기운", 5, "turn", 4, true], ["쇠파이프", 2, "worn", null, true]].sort());
      expect([c.face.stats.s1, c.face.stats.s2], "걸린 효과까지 더한 값").toEqual([9, 11]);
      expect([c.stats.s1, c.stats.s2], "원래 점수").toEqual([7, 6]);
      expect(await faceOf(who, P.two), "상태 줄이 없으면 시작값").toMatchObject({ bars: { hp: 100, pol: 0 }, worn: [], fx: [], end: null });
    }
    for (const who of ["guest", "owner", "pending"] as const) expect(await inner(who, `select * from app.w_char_faces('${W.closed}')`), `${who} 구경이 '안 됨'인 세계`).toEqual([]);
  },
  P13: async () => {
    const was = await dump();
    for (const who of peopleOf(line("P13"))) for (const row of [B.band, B.kit]) expect((await eat(who, row)).ok, who).toBe(false);
    expect(await eat("co2", B.band), "든 방의 남의 캐릭터 = 없는 캐릭터").toEqual(await eat("co2", B.band, null, R.open, "no-such"));
    expect(await eat("co2", B.band)).toEqual(DENY);
    expect(await eat("co2", B.band, null, R.open, P.two), "내 캐릭터로 남의 가방 줄").toEqual(stop("item_gone"));
    expect(await dump()).toBe(was);
  },
  "P13-equip": async () => {
    const was = await dump();
    for (const who of peopleOf(line("P13-equip"))) expect((await call(who, "w_item_equip", R.open, P.one, B.knife, null, key())).ok, who).toBe(false);
    expect(await dump()).toBe(was);
  },
  "P13-off": async () => {
    const was = await dump();
    for (const who of peopleOf(line("P13-off"))) expect((await call(who, "w_item_unequip", R.open, P.one, B.pipe, key())).ok, who).toBe(false);
    expect(await dump()).toBe(was);
  },
  "P13-drop": async () => {
    const was = await dump();
    for (const who of peopleOf(line("P13-drop"))) expect((await call(who, "w_item_drop", R.open, P.one, B.herb, 1, key())).ok, who).toBe(false);
    expect(await dump()).toBe(was);
  },
  "P13-seat": async () => {
    const was = await dump();
    expect(await eat("co", B.band, null, R.done)).toEqual(stop("room_done"));
    expect(await eat("co", B.band, null, R.gm)).toEqual(stop("not_in_room"));
    await addBag(sql, "b-dead", P.dead, I.band);
    expect(await eat("world_only", "b-dead", null, R.open, P.dead)).toEqual(stop("char_dead"));
    await sql`delete from app.w_inventory where id = 'b-dead'`;
    await sql`update app.w_worlds set status = 'done' where id = ${W.guest}`;
    expect(await eat("co", B.band)).toEqual(stop("world_done"));
    expect(await dump()).toBe(was);
  },
  P16: async () => {
    // 값을 같이 보내도 무시
    const r = await call("co", "w_item_use", R.open, P.one, B.band, null, key(), { hp: 9999, n: 99, amt: 500 });
    expect([r.ok, (r.data as BagDone).bag.bag[0]!.c]).toEqual([true, 9]);
    expect(await state(P.one)).toEqual({ hp: 60, pol: 30, men: 100, money: 777 });
    // 같은 번호표로 두 번
    const k = key();
    await good("co", "w_item_use", R.open, P.one, B.band, null, k);
    expect(await call("co", "w_item_use", R.open, P.one, B.band, null, k), "둘째는 일을 안 하고 '이미 됐어요'").toEqual({ ok: true, data: null });
    expect((await state(P.one))!.hp).toBe(70);
    // 두 기기에서 마지막 하나를 같이
    await sql`update app.w_inventory set n = 1 where id = ${B.band}`;
    const two = await Promise.all([eat("co", B.band), eat("co", B.band)]);
    expect(two.map((x) => x.ok).sort()).toEqual([false, true]);
    expect(two.find((x) => !x.ok)).toEqual(stop("item_gone"));
    expect((await state(P.one))!.hp).toBe(80);
    // 버릴 개수는 가진 만큼만
    for (const n of [0, -1, 1.5, "3", null]) expect((await call("co", "w_item_drop", R.open, P.one, B.herb, n, key())).error, String(n)).toBe("invalid");
    expect(await call("co", "w_item_drop", R.open, P.one, B.herb, 4, key())).toEqual(stop("item_gone"));
  },
  "P19-state": async () => PROBES.P19!(),
  "P19-fx": async () => PROBES.P19!(),
  P19: async () => {
    for (const who of ["guest", "co", "co2", "member1", "member2", "owner"] as const)
      for (const t of ["w_char_state", "w_inventory", "w_effects"]) expect(await inner(who, `select * from app.${t}`), `${who} ${t}`).toEqual([]);
  },
  Y15: async () => {
    for (const who of peopleOf(line("Y15"))) {
      expect(await call(who, "file_url", I.pic), who).toEqual(await call(who, "file_url", "no-such"));
      expect(await inner(who, `select id from app.files where id = '${I.pic}'`), who).toEqual([]);
    }
    for (const who of ["co", "member1", "member2"] as const) expect((await inner(who, `select id from app.files where id = '${I.pic}'`)).length, `${who}(가진 사람 · GM 쪽)`).toBe(1);
    for (const who of ["guest", "co2", "owner"] as const) expect((await inner(who, `select id from app.files where id = '${I.picPipe}'`)).length, `${who} — 누가 장착한 것`).toBe(1);
    // 다 써도 도감에 남아서 그대로 열려요(W10-①-가) · 도감에도 없으면 안 열려요
    await sql`delete from app.w_inventory where id = ${B.kit}`;
    expect((await inner("co", `select id from app.files where id = '${I.pic}'`)).length).toBe(1);
    await sql`delete from app.w_dex where character_id = ${P.one}`;
    expect(await inner("co", `select id from app.files where id = '${I.pic}'`)).toEqual([]);
  },
  Y47: async () => {
    const was = await dump();
    const none = await call("member1", "w_lab", "no-such", "give", null, key());
    expect(none, "진짜 홈에서는 GM에게도 없는 문").toEqual(NONE);
    expect(await call("member1", "w_lab", R.open, "give", null, key())).toEqual(NONE);
    process.env.WORLD_LAB = "1";
    for (const who of peopleOf(line("Y47"))) for (const op of ["give", "turn", "hour", "reset"]) expect((await call(who, "w_lab", R.open, op, P.one, key())).ok, `${who} ${op}`).toBe(false);
    expect([(await play("co")).lab, (await play("member1")).lab]).toEqual([false, true]);
    // 진짜 홈(production)에서는 값을 넣어도 닫혀 있어요
    process.env.VERCEL_ENV = "production";
    expect([(await play("member1")).lab, await call("member1", "w_lab", R.open, "give", null, key())]).toEqual([false, NONE]);
    delete process.env.VERCEL_ENV;
    expect(await dump()).toBe(was);
  },
  Y48: async () => {
    const l = line("Y48");
    for (const who of peopleOf(l)) {
      const r = await call(who, "w_items", W.guest);
      expect(r.ok, who).toBe(false);
      expect(JSON.stringify(r)).not.toContain("CANARY");
      expect(await inner(who, "select id from app.w_list_items"), who).toEqual([]);
    }
    const got = await good<{ items: { n: string; cat: string }[]; coin: string }>("member1", "w_items", W.guest);
    expect(got.items.find((i) => i.n === "쇠파이프")).toMatchObject({ cat: "장비" });
    expect((await inner("member2", "select id from app.w_list_items")).length).toBe(10);
  },
  Y49: async () => {
    await hurt(P.two, 10);
    await eatOk("co", B.band);
    await eatOk("co", B.power);
    await eatOk("co", B.kit, P.two);
    if (live) {
      const got = (await sentAll(sql)).filter((x) => x.event === "char");
      expect(got.length).toBeGreaterThan(0);
      const text = JSON.stringify(got.map((x) => x.payload));
      for (const no of line("Y49").leak!) expect(says(text, no), no).toBe(false);
      for (const x of got) {
        expect(x.topic.endsWith(":a")).toBe(true);
        for (const c of x.payload.c as { face: object; stats: Record<string, number> }[]) {
          expect(Object.keys(c).sort()).toEqual(["dead", "face", "id", "stats", "traits"]);
          expect(Object.keys(c.face).sort()).toEqual(["bars", "end", "fx", "stats", "traits", "worn"]);
          expect(c.stats.s1, "원래 점수도 같이").toBe(7);
        }
      }
      // 다른 세계의 방 채널에는 0
      const other = (await sql`select rt_key from app.w_rooms where world_id <> ${W.guest}`).map((r) => r.rt_key as string);
      expect(got.some((x) => other.some((k) => x.topic.includes(k)))).toBe(false);
    }
    const lines = (await good<MsgPage>("guest", "w_msgs", R.open, null)).lines.slice(-3).map((m) => m.text);
    expect(lines[0]).toBe("하나 — 붕대 사용 · 붕대를 감았다 · 체력 +10 (60 / 100)");
    expect(lines[1], "걸린 버프도 — 상태 칸에서 모두가 보는 것과 같은 만큼(확정 2026-12-30)").toBe("하나 — 힘의 물약 사용 · 힘 +2 · 3턴 동안");
    expect(lines[2]).toContain("두울 체력");
  },
  Y50: async () => {
    const save = async (patch: Record<string, unknown>) => {
      const now = (await good<WorldDetail>("member1", "w_get", W.guest)).gm_side!.rules as unknown as Record<string, unknown>;
      return call("member1", "w_save", W.guest, Object.fromEntries(Object.entries(patch).map(([k, to]) => [k, { from: now[k], to }])), key());
    };
    const bars = RULES_ON.bars;
    const was = (await sql`select rules from app.w_world_private where world_id = ${W.guest}`)[0]!.rules;
    expect((await save({ bars: { ...bars, men: { ...bars.men, on: true } } })).reason).toBe("rules_locked");
    expect((await save({ eq: [{ id: "e1", n: "무기", c: 1, k: "txt" }] })).reason).toBe("rules_locked");
    expect((await save({ bag: 4 })).reason).toBe("bag_held");
    expect((await sql`select rules from app.w_world_private where world_id = ${W.guest}`)[0]!.rules).toEqual(was);
    expect((await save({ bag: 5 })).ok, "지금 든 만큼은 됨").toBe(true);
    expect((await save({ bars: { ...bars, hp: { ...bars.hp, n: "생명", start: 80 } } })).ok, "이름 · 시작값은 됨").toBe(true);
    expect((await play("guest")).rules.bars.hp.n).toBe("생명");
  },
};

describe("정답지 — 세계형 W3-①", () => {
  for (const l of SHEET.filter((x) => x.since === "W3-1")) it(`${l.id}: ${l.say}`, async () => {
    const probe = PROBES[l.id];
    expect(probe, `${l.id}를 해 볼 길이 없어요`).toBeDefined();
    await probe!();
  });
});

describe("가방 · 장비 — 진짜 문으로", () => {
  it("쓰기: 고른 사람에게 걸리고 · 바뀔 것이 없으면 물건이 그대로 · 재료는 못 써요", async () => {
    expect(await eat("co", B.kit, P.two), "두울은 이미 100이라 안 써져요").toEqual(stop("no_change"));
    expect((await bagOf("co", P.one)).bag.find((i) => i.id === B.kit)!.c).toBe(2);
    await hurt(P.two, 10);
    const r = await eatOk("co", B.kit, P.two);
    expect([(await state(P.two))!.hp, r.news.map((n) => n.id).sort(), r.bag.char]).toEqual([30, [P.one, P.two], P.one]);
    expect(await eat("co", B.herb)).toEqual(stop("item_kind"));
    await addBag(sql, "b-kit2", P.one, I.kit, { ord: 9 });
    expect(await eat("co", "b-kit2"), "누구에게 쓸지 안 고름").toEqual(stop("need_target"));
    expect(await eat("co", "b-kit2", P.dead), "사망한 사람").toEqual(stop("target_gone"));
    expect(await eat("co", "b-kit2", P.shut), "다른 세계의 캐릭터").toEqual(stop("target_gone"));
    await sql`update app.w_char_state set hp = 100 where character_id = ${P.one}`;
    expect(await eat("co", "b-kit2", P.one)).toEqual(stop("no_change"));
    expect((await counts(P.one))[0]).toBe(7);
  });

  it("장착 · 바꾸기 · 해제: 남은 횟수가 그대로 이어지고 · 효과가 따라와요", async () => {
    const r = await good<BagDone>("co", "w_item_equip", R.open, P.one, B.knife, null, key());
    expect(r.bag.worn.map((i) => i.n)).toEqual(["식칼"]);
    expect(r.bag.bag.find((i) => i.n === "쇠파이프")!.left, "쓰던 2턴 그대로").toBe(2);
    const s1 = (d: BagDone) => d.news.find((n) => n.id === P.one)!.face.stats.s1;
    expect(s1(r)).toBe(8);
    expect((await lastLine("guest")).text).toBe("하나 — 식칼 장착 (무기 · 쇠파이프는 가방으로)");
    expect((await faceOf("guest", P.one)).worn.map((w) => w.n)).toEqual(["식칼"]);
    const off = await good<BagDone>("co", "w_item_unequip", R.open, P.one, r.bag.worn[0]!.id, key());
    expect([off.bag.worn, s1(off), (await faceOf("guest", P.one)).fx.some((f) => f.ends === "worn")]).toEqual([[], 7, false]);
    expect((await lastLine("guest")).text).toBe("하나 — 식칼 장착 해제");
    // 가방이 가득이면 못 벗어요
    await good("co", "w_item_equip", R.open, P.one, off.bag.bag.find((i) => i.n === "쇠파이프")!.id, null, key());
    for (let i = 0; (await counts(P.one))[0]! < 11; i++) await addBag(sql, `b-full-${i}`, P.one, I.key, { ord: 20 + i });
    const worn = (await bagOf("co", P.one)).worn[0]!;
    expect(await call("co", "w_item_unequip", R.open, P.one, worn.id, key())).toEqual(stop("bag_full"));
  });

  it("시간제 장비 · 시간제 효과: 때가 지나면 겉에서도 안에서도 사라져요", async () => {
    await sql`delete from app.w_inventory where id = ${B.pipe}`;
    await addBag(sql, "b-old", P.one, I.knife, { slot: "e1", left: 60, until: new Date(Date.now() - 1000) });
    await addFx(sql, "x-old", P.one, { amt: 1, from: "식칼", ctx: "equip", ref: "b-old", ends: "worn" });
    await addFx(sql, "x-time", P.one, { amt: 5, from: "지난 기운", ends: "time", until: new Date(Date.now() - 1000) });
    const f = await faceOf("guest", P.one);
    expect([f.worn, f.fx.map((x) => x.from), f.stats.s1]).toEqual([[], ["묘한 기운"], 7]);
    expect((await bagOf("co", P.one)).worn).toEqual([]);
    const soon = new Date(Date.now() + 600_000);
    await addFx(sql, "x-soon", P.one, { amt: 1, from: "곧 끝", ends: "time", until: soon });
    expect((await faceOf("guest", P.one)).end, "다음에 끝나는 때").toBe(soon.toISOString());
    await eatOk("co", B.band); // 다음에 무엇을 하면 DB에서도 치워져요
    expect((await sql`select 1 from app.w_effects where id in ('x-old', 'x-time')`).length).toBe(0);
    expect((await sql`select 1 from app.w_inventory where id = 'b-old'`).length).toBe(0);
  });

  it("행동 못 함: 쓰기 · 장착이 안 되고 한 턴이 지나요 · 버리기는 돼요", async () => {
    await addBag(sql, "b-sleep", P.one, I.sleep, { ord: 9 });
    await eatOk("co", "b-sleep");
    const was = (await bagOf("co", P.one)).bag.find((i) => i.n === "붕대")!.c;
    expect((await good<BagDone>("co", "w_item_drop", R.open, P.one, B.herb, 1, key())).stuck).toBeUndefined();
    const r = await eatOk("co", B.band);
    expect([r.stuck, r.bag.bag.find((i) => i.n === "붕대")!.c, (await faceOf("co", P.one)).fx.some((f) => f.k === "stun")]).toEqual([true, was, false]);
    expect((await eatOk("co", B.band)).stuck).toBeUndefined();
  });

  it("같은 방 전원: 그 방의 살아 있는 사람 모두에게 · 둘이 서로에게 같이 써도 멈추지 않아요", async () => {
    await addBag(sql, "b-tea", P.one, I.tea, { n: 5, ord: 9 });
    await addBag(sql, "b-kit-two", P.two, I.kit, { n: 5 });
    await sql`insert into app.w_char_state (character_id, world_id, hp, pol, men) values (${P.two}, ${W.guest}, 10, 100, 100), (${P.dead}, ${W.guest}, 0, 100, 100)`;
    const all = await Promise.all([eat("co", "b-tea"), eat("co2", "b-kit-two", P.one, R.open, P.two), eat("co", B.kit, P.two), eat("co2", "b-kit-two", P.one, R.open, P.two)]);
    expect(all.map((r) => r.ok)).toEqual([true, true, true, true]);
    expect([(await state(P.one))!.pol, (await state(P.two))!.pol, (await state(P.dead))!.pol, (await state(P.one))!.hp, (await state(P.two))!.hp]).toEqual([20, 90, 100, 90, 30]);
  });

  it("한 캐릭터가 든 두 방에서 마지막 하나를 같이 써도 한 번만(캐릭터 잠금)", async () => {
    for (let i = 0; i < 6; i++) {
      await sql`update app.w_char_state set hp = 10 where character_id = ${P.one}`;
      await addBag(sql, `b-last-${i}`, P.one, I.band, { ord: 40 + i });
      const got = await Promise.all([R.open, R.secret, R.duo].map((r) => eat("co", `b-last-${i}`, null, r)));
      expect(got.filter((x) => x.ok).length, `${i}번째`).toBe(1);
      expect((await state(P.one))!.hp).toBe(20);
    }
  });

  it("승인되는 순간 시작값 · 시작 화폐 · 시작 아이템을 한 번만 받아요(바로 참여 · GM 승인)", async () => {
    await sql`update app.w_worlds set approve = 'auto' where id = ${W.guest}`;
    await sql`update app.w_world_private set rules = ${sql.json({ ...RULES_ON, money: 50, items: [{ item: I.band, n: 12 }, { item: "gone", n: 1 }], bars: { ...RULES_ON.bars, hp: { on: true, n: "체력", start: 70 } } })} where world_id = ${W.guest}`;
    const made = await call("owner", "w_char_make", W.guest, null, goodChar("새이"), key());
    expect(made.ok, JSON.stringify(made)).toBe(true);
    const [c] = await sql`select id, state from app.w_characters where name = '새이'`;
    expect(c!.state).toBe("ok");
    expect(await state(c!.id as string)).toEqual({ hp: 70, pol: 0, men: 100, money: 50 });
    expect((await sql`select n from app.w_inventory where character_id = ${c!.id as string} order by ord`).map((r) => r.n), "한 칸에 10개씩").toEqual([10, 2]);
  });

  it("세계에서 나가면 놀이 상태가 지워지고 · 세계를 진짜 지우면 같이 사라져요", async () => {
    await good("co", "w_leave", W.guest, key());
    expect([await state(P.one), await counts(P.one)]).toEqual([undefined, [0, 0]]);
    await addItem(sql, "i-closed", "다른 세계 물건", { cat: "c3" }, W.closed);
    await sql`delete from app.files where world_id = ${W.guest}`;
    await sql`delete from app.w_worlds where id = ${W.guest}`;
    expect((await sql`select id from app.w_list_items`).map((r) => r.id)).toEqual(["i-closed"]);
  });

  it("연습실: 물건을 한 벌씩 주고 · 한 턴 · 한 시간 · 처음 상태로", async () => {
    process.env.WORLD_LAB = "1";
    await good("member1", "w_lab", R.open, "give", null, key());
    const b = await bagOf("co2", P.two);
    expect(b.bag.length).toBeGreaterThanOrEqual(20);
    expect([b.money, Object.keys((await play("guest")).chars[0]!.face.bars).length]).toEqual([100, 3]);
    await good("member1", "w_lab", R.open, "give", null, key());
    // 여러 번 눌러도 가방 칸 수를 안 넘어요 — 못 들어간 것은 〈받을 것〉으로(12-20 확인에서 찾음: 예전에는 넘겨 넣었어요)
    for (let i = 0; i < 4; i++) await good("member1", "w_lab", R.open, "give", null, key());
    const full = await bagOf("co2", P.two);
    expect(full.max).toBeGreaterThan(0);
    expect(full.used, "가방 칸 수").toBeLessThanOrEqual(full.max);
    expect((await sql`select count(*)::int as n from app.w_claims where character_id = ${P.two}`)[0]!.n, "받을 것").toBeGreaterThan(0);
    expect((await sql`select count(*)::int as n from app.w_list_items where world_id = ${W.guest}`)[0]!.n, "물건의 종류는 안 늘어요").toBe((await sql`select count(distinct name_key)::int as n from app.w_list_items where world_id = ${W.guest}`)[0]!.n);
    const left = async () => (await faceOf("guest", P.one)).fx.find((f) => f.from === "묘한 기운")?.left;
    await good("member1", "w_lab", R.open, "turn", P.one, key());
    expect(await left()).toBe(3);
    await addFx(sql, "x-h", P.one, { amt: 1, from: "한 시간", ends: "time", until: new Date(Date.now() + 3_000_000) });
    await good("member1", "w_lab", R.open, "hour", P.one, key());
    expect((await sql`select 1 from app.w_effects where id = 'x-h'`).length).toBe(0);
    await good("member1", "w_lab", R.open, "reset", P.one, key());
    expect([await state(P.one), await counts(P.one)]).toEqual([{ hp: 100, pol: 0, men: 100, money: 0 }, [0, 0]]);
  });

  it("가방이 꽉 차고 걸린 것이 많아도 쓰기가 돼요(번호표에 남기는 답의 크기에 안 걸려요)", async () => {
    await sql`update app.w_world_private set rules = ${sql.json({ ...RULES_ON, bag: 60 })} where world_id = ${W.guest}`;
    for (let i = 0; i < 55; i++) await addBag(sql, `b-many-${i}`, P.one, I.key, { ord: 30 + i });
    for (let i = 0; i < 40; i++) await addFx(sql, `x-many-${i}`, P.one, { amt: 1, from: `기운 ${i}`, ends: "turn", left: 9 });
    expect((await eatOk("co", B.band)).bag.used).toBe(60);
    expect((await sql`select 1 from app.w_requests where result is not null and door = 'w_item_use'`).length).toBe(0);
  });

  it("겉은 DB의 함수와 서버의 셈이 같은 답이에요", async () => {
    await addBag(sql, "b-x", P.one, I.power, { n: 2, ord: 8 });
    const done = await eatOk("co", "b-x");
    await sql`update app.w_effects set until_at = now() + interval '40 minutes 7 seconds', left_n = null, ends = 'time' where character_id = ${P.one} and ends = 'turn'`;
    const two = await eatOk("co", B.band);
    for (const d of [two]) expect(d.news.find((n) => n.id === P.one)!.face).toEqual(await faceOf("guest", P.one));
    expect([two.news[0]!.face.end !== null, done.news[0]!.face.fx.length]).toEqual([true, 3]);
  });

  it("주사위 물약은 서버가 굴려요(1 ~ 6)", async () => {
    await addBag(sql, "b-dice", P.one, I.dice, { n: 5, ord: 8 });
    await sql`update app.w_char_state set hp = 10 where character_id = ${P.one}`;
    for (let i = 0; i < 5; i++) {
      const was = (await state(P.one))!.hp as number;
      await eatOk("co", "b-dice");
      const by = ((await state(P.one))!.hp as number) - was;
      expect(by >= 1 && by <= 6).toBe(true);
    }
  });
});
