import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { _setHashCostForTests } from "@/lib/server/password";
import { _setStorageForTests } from "@/lib/server/storage";
import { _setRollForTests } from "@/lib/world/server/sheet";
import type { EntryView, MpcDone, MpcView, MsgPage } from "@/lib/world/types";
import { SHOP } from "@/lib/world/limits";
import { SHEET } from "../access/sheet";
import { type Person } from "../access/types";
import { P, R, addRoom, seedPlay } from "../seed/playSeed";
import { SEED_HASH_LOGN, delegatesOf } from "../seed/seedDb";
import { B, I, addBag, seedState } from "../seed/stateSeed";
import { PERSON_ID } from "../seed/people";
import { W, clearWorlds, seedWorlds } from "../seed/worldSeed";
import { browserKit, restoreDb, snapshotDb, type Browser, type LOGIN, type Snap } from "./browser";
import { connect } from "./helpers";
import { canSend, fakeLiveEnv } from "./live";
import { memoryStore } from "./memStore";

/**
 * 정답지 + 진짜 문 — 세계형 W6-① "상점 · 호감도 · 선물"(D11-W6-1).
 * 세계는 W.guest(GM = 멤버 1 · 공동 GM = 멤버 2) · 참여자: 하나(co) · 두울(co2) · 세엣(사망). 장소 연습실을 열면 장터 · 연습 MPC 넷(상인 할머니 · 경비원 · 밤 손님 · 벙커 관리인)이 놓여요.
 * 열린 방(R.open)을 장터에 두고 시작해요.
 */
const sql = connect(12);
_setHashCostForTests(SEED_HASH_LOGN);
const { Browser } = browserKit(sql);
const env = fakeLiveEnv();
const NONE = { ok: false, error: "notfound" };
const FORBID = { ok: false, error: "forbidden" };
const stop = (reason: string) => ({ ok: false, error: "blocked", reason });
let seq = 0;
const key = () => `t-shop-${String(++seq).padStart(14, "0")}`;

let snap: Snap;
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
const line = (id: string) => SHEET.find((l) => l.id === id)!;
const peopleOf = (l: (typeof SHEET)[number]): Person[] => (Array.isArray(l.who) ? (l.who as Person[]) : [l.who as Person]);
const texts = async (who: Person, room: string = R.open) => (await good<MsgPage>(who, "w_msgs", room, null)).lines.map((l) => l.text);
const press = (who: Person, entry: string, char: string | null, room: string = R.open) => call(who, "w_press", room, entry, char, 1, key());
const entries = (who: Person, room: string = R.open) => good<EntryView>(who, "w_entries", room);
const placeOf = async (k: string) => (await sql`select id from app.w_places where world_id = ${W.guest} and data ->> 'lab_key' = ${k}`)[0]!.id as string;
const entryOf = async (name: string) => (await sql`select id from app.w_entries where world_id = ${W.guest} and name = ${name}`)[0]!.id as string;
const mpcOf = async (name: string) => (await sql`select id from app.w_list_items where world_id = ${W.guest} and kind = 'mpc' and name = ${name}`)[0]!.id as string;
const itemOf = async (name: string) => (await sql`select id from app.w_list_items where world_id = ${W.guest} and kind = 'item' and name = ${name}`)[0]!.id as string;
const flagOf = async (name: string) => (await sql`select id from app.w_flag_defs where world_id = ${W.guest} and name = ${name}`)[0]!.id as string;
const moneyOf = async (char: string) => Number((await sql`select money from app.w_char_state where character_id = ${char}`)[0]?.money ?? 0);
const favorOf = async (char: string, mpc: string) => Number((await sql`select n from app.w_favor where character_id = ${char} and mpc_id = ${mpc}`)[0]?.n ?? 0);
const countOf = async (char: string, item: string) => Number((await sql`select coalesce(sum(n), 0)::int as n from app.w_inventory where character_id = ${char} and item_id = ${item}`)[0]!.n);
const bagOf = async (char: string) => (await sql`select id, item_id, n, slot from app.w_inventory where character_id = ${char} order by id`) as unknown as { id: string; item_id: string; n: number; slot: string | null }[];
const rowOf = async (char: string, item: string) => (await sql`select id from app.w_inventory where character_id = ${char} and item_id = ${item} and slot is null order by id limit 1`)[0]!.id as string;
const setState = (char: string, o: { money?: number; hp?: number }) =>
  sql`insert into app.w_char_state (character_id, world_id, hp, pol, men, money) values (${char}, ${W.guest}, ${o.hp ?? 100}, 0, 100, ${o.money ?? 0})
      on conflict (character_id) do update set money = ${o.money ?? 0}, hp = ${o.hp ?? 100}`;
const putAt = (room: string, place: string) => sql`update app.w_rooms set place_id = ${place} where id = ${room}`;
const setTz = (room: string, tz: number) => sql`update app.w_rooms set tz = ${tz} where id = ${room}`;
const rules = async () => (await sql`select rules from app.w_world_private where world_id = ${W.guest}`)[0]!.rules as Record<string, unknown>;
const setRules = async (o: Record<string, unknown>) => sql`update app.w_world_private set rules = ${sql.json({ ...(await rules()), ...o } as never)} where world_id = ${W.guest}`;
const setDay = (day: number) => sql`insert into app.w_world_state (world_id, day, updated_at) values (${W.guest}, ${day}, now()) on conflict (world_id) do update set day = excluded.day`;
/** 장터의 상인 할머니 진입을 눌러 카드를 남겨요(하나로) */
async function openGran(who: Person = "co", char: string = P.one, room: string = R.open): Promise<string> {
  const r = await press(who, await entryOf("상인 할머니"), char, room);
  expect(r.ok, JSON.stringify(r)).toBe(true);
  return mpcOf("상인 할머니");
}
const view = (who: Person, mpc: string, char: string | null = null, room: string = R.open) => good<MpcView>(who, "w_mpc", room, mpc, char);
const buy = (who: Person, mpc: string, char: string, item: string, n: unknown, room: string = R.open) => call(who, "w_shop_buy", room, mpc, char, item, n, key());
const sell = (who: Person, mpc: string, char: string, row: string, room: string = R.open) => call(who, "w_shop_sell", room, mpc, char, row, key());
const gift = (who: Person, mpc: string, char: string, row: string, room: string = R.open) => call(who, "w_gift", room, mpc, char, row, key());
/** 바뀐 것이 없나(화폐 · 가방 · 재고 · 호감도 · 줄 수) */
async function still(f: () => Promise<unknown>): Promise<void> {
  const shot = async () => JSON.stringify([await moneyOf(P.one), await moneyOf(P.two), await bagOf(P.one), await bagOf(P.two), await sql`select * from app.w_shop_stock order by mpc_id, item_id`, await sql`select character_id, mpc_id, n from app.w_favor order by 1, 2`, (await sql`select count(*)::int as n from app.w_messages where room_id = ${R.open}`)[0]!.n]);
  const before = await shot();
  await f();
  expect(await shot()).toBe(before);
}

beforeAll(async () => {
  snap = await snapshotDb(sql);
  await canSend(sql);
  _setStorageForTests(memoryStore());
});
beforeEach(async () => {
  await restoreDb(sql, snap);
  browsers = new Map();
  await sql`update app.home_private set delegates = ${sql.json(delegatesOf("all"))}`;
  await sql`delete from app.rate_counters`;
  await seedWorlds(sql);
  await seedPlay(sql);
  await seedState(sql);
  await setState(P.one, { money: 50 });
  await setState(P.two, { money: 50 });
  env.set();
  _setRollForTests(null);
  process.env.WORLD_LAB = "1";
  await good("member1", "w_lab", R.open, "places", null, key());
  await putAt(R.open, await placeOf("market"));
  await setTz(R.open, 0);
});
afterAll(async () => {
  env.clear();
  delete process.env.WORLD_LAB;
  _setRollForTests(null);
  await clearWorlds(sql);
  await restoreDb(sql, snap);
  await sql.end();
});

const PROBES: Record<string, () => Promise<void>> = {
  "P5-favor": async () => {
    const gran = await openGran();
    await sql`insert into app.w_favor (world_id, character_id, mpc_id, n) values (${W.guest}, ${P.one}, ${gran}, 777)`;
    // 하나의 주인에게만 · 두울의 주인이 열면 두울 몫 · 주인 · 손님 · 사망 관전은 창이 없음
    expect((await view("co", gran)).me!.favor!.n).toBe(777);
    for (const who of peopleOf(line("P5-favor"))) {
      const r = await call(who, "w_mpc", R.open, gran, P.one);
      // 무작위 번호 속에 우연히 "777"이 들 수 있어서(확인 2026-12-28) 값인 칸만 봐요 — 숫자 777 · 글 속의 777(번호는 빈칸 없는 한 낱말)
      const values: unknown[] = [];
      JSON.stringify(r, (_, x) => (typeof x === "object" || (typeof x === "string" && /^[a-z0-9]{20}$/.test(x)) ? x : (values.push(x), x)));
      expect(values.filter((x) => String(x).includes("777")), who).toEqual([]);
      if (who === "co2") expect([(r.data as MpcView).me!.char, (r.data as MpcView).me!.favor!.n]).toEqual([P.two, 0]);
      else expect(r, who).toEqual(who === "guest" ? FORBID : NONE);
    }
  },
  Y86: async () => {
    const gran = await openGran();
    const candy = await itemOf("사탕");
    await setState(P.one, { money: 777 });
    // 사탕을 사서 선물 — 호감도 줄은 하나에게만 · 방 줄에는 금액만(잔액 0)
    await good<MpcDone>("co", "w_shop_buy", R.open, gran, P.one, candy, 2, key());
    await good<MpcDone>("co", "w_gift", R.open, gran, P.one, await rowOf(P.one, candy), key());
    await good("co", "w_press", R.open, await entryOf("할머니 심부름"), P.one, 1, key());
    const mine = await texts("co");
    expect(mine.some((t) => t.includes("상인 할머니 호감도 +10"))).toBe(true);
    expect(mine.some((t) => t.includes("상인 할머니 호감도 +15 (25)") && t.includes("단골"))).toBe(true);
    expect(mine).toContain("하나 — 상인 할머니에게서 사탕 ×2 구매 (−6코인)");
    for (const who of peopleOf(line("Y86"))) {
      const got = who === "co2" ? await texts("co2") : [];
      expect(got.filter((t) => t.includes("호감도") || t.includes("단골") || t.includes("771")), who).toEqual([]);
      const r = await call(who, "w_mpc", R.open, gran, P.one);
      expect(JSON.stringify(r), who).not.toMatch(/771|"n":25/);
    }
    // 사망 관전(세엣의 주인)도 창 없음 · GM 쪽은 줄을 봐요
    expect(await call("world_only", "w_mpc", R.open, gran, null)).toEqual(NONE);
    expect((await texts("member1")).some((t) => t.includes("상인 할머니 호감도 +15"))).toBe(true);
  },
  Y87: async () => {
    const gran = await openGran();
    const candy = await itemOf("사탕");
    // 카드가 없는 방(장터에 둔 다른 방)
    await addRoom(sql, "r-mk2", "장터 둘째 방", { made_by: PERSON_ID.co!, chars: [P.one] });
    await putAt("r-mk2", await placeOf("market"));
    await still(async () => {
      expect(await buy("co", gran, P.one, candy, 1, "r-mk2")).toEqual(stop("mpc_gone"));
      expect(await call("co", "w_mpc", "r-mk2", gran, P.one)).toEqual(stop("mpc_gone"));
      // 남의 캐릭터 · GM 모드(캐릭터 없음) · 사망 · 손님
      expect(await buy("co", gran, P.two, candy, 1)).toEqual(FORBID);
      expect(await buy("member1", gran, null as unknown as string, candy, 1)).toEqual(FORBID);
      expect((await buy("world_only", gran, P.dead, candy, 1)).ok).toBe(false);
      expect((await buy("guest", gran, P.one, candy, 1)).ok).toBe(false);
      // 숨긴 MPC · 없는 MPC
      expect(await buy("co", "nobody", P.one, candy, 1)).toEqual(stop("mpc_gone"));
    });
    // 다른 방의 진행에 묶임
    await sql`insert into app.w_runs (id, world_id, room_id, entry_id, presser, bound, data, created_at, updated_at) values ('run-x', ${W.guest}, ${R.duo}, ${await entryOf("할머니 심부름")}, ${P.one}, ${[P.one]}, '{}'::jsonb, now(), now())`;
    await still(async () => expect(await buy("co", gran, P.one, candy, 1)).toEqual(stop("char_busy")));
    await sql`delete from app.w_runs where id = 'run-x'`;
    // MPC가 그 장소에 없음(방이 마당으로 옮겨 감) — 사고팔 때마다 다시 봐요
    await putAt(R.open, await placeOf("yard"));
    await still(async () => {
      expect(await buy("co", gran, P.one, candy, 1)).toEqual(stop("mpc_gone"));
      expect(await call("co", "w_mpc", R.open, gran, P.one)).toEqual(stop("mpc_gone"));
    });
    await putAt(R.open, await placeOf("market"));
    // 상점을 끈 세계
    await setRules({ sys: { ...((await rules()).sys as object), shop: false } });
    await still(async () => {
      expect(await buy("co", gran, P.one, candy, 1)).toEqual(stop("shop_off"));
      expect((await view("co", gran, P.one)).tabs).toEqual(["talk", "gift"]);
    });
    await setRules({ sys: { ...((await rules()).sys as object), shop: true } });
    // 방 카드를 GM이 지우면 닫혀요
    const card = (await sql`select id from app.w_messages where room_id = ${R.open} and kind = 'mpc'`)[0]!.id as string;
    await good("member1", "w_msg_delete", card, key());
    expect(await buy("co", gran, P.one, candy, 1)).toEqual(stop("mpc_gone"));
  },
  Y88: async () => {
    const gran = await openGran();
    const [ledger, pill] = [await itemOf("낡은 장부"), await itemOf("각성제")];
    await good("co", "w_press", R.open, await entryOf("낡은 장부를 줍는다"), P.one, 1, key());
    await addBag(sql, "b-pill", P.one, pill, { n: 2, ord: 9 });
    // 장착 중인 것(시간제 식칼 — 두 번 누르는 사이에 쇠파이프는 닳아 없어졌어요)
    await sql`delete from app.w_inventory where character_id = ${P.one} and slot is not null`;
    await addBag(sql, "b-worn", P.one, I.knife, { slot: "e1", until: new Date(Date.now() + 3_600_000), ord: 12 });
    await still(async () => {
      // 사는 물건에 없음 · 중요 아이템(장부는 가격을 적어 둬도 못 팔아요) · 장착 중 · 없는 줄
      expect(await sell("co", gran, P.one, "b-pill")).toEqual(stop("not_bought"));
      expect(await sell("co", gran, P.one, await rowOf(P.one, ledger))).toEqual(stop("not_bought"));
      expect(await sell("co", gran, P.one, "b-worn")).toEqual(stop("item_worn"));
      expect(await sell("co", gran, P.one, "b-nothing")).toEqual(stop("item_gone"));
      // 선물: 중요 아이템 · 장착 중
      expect(await gift("co", gran, P.one, await rowOf(P.one, ledger))).toEqual(stop("gift_no"));
      expect(await gift("co", gran, P.one, "b-worn")).toEqual(stop("item_worn"));
      // 남의 가방 줄
      expect(await gift("co2", gran, P.two, "b-pill")).toEqual(stop("item_gone"));
    });
    // 교환에 건 것은 그 개수만큼 잠겨요
    await good("co", "w_trade_offer", R.open, P.one, "b-pill", P.two, 2, "", key());
    await still(async () => expect(await gift("co", gran, P.one, "b-pill")).toEqual(stop("item_held")));
    // 선물은 팔 수 없음 · 주고받기 끔이어도 돼요(입김 확인 도장 — 주고받기 끔)
    await addBag(sql, "b-stamp", P.one, await itemOf("입김 확인 도장"), { ord: 10 });
    const got = await good<MpcDone>("co", "w_gift", R.open, gran, P.one, "b-stamp", key());
    expect(got.settled).toBe(false);
    expect(await countOf(P.one, await itemOf("입김 확인 도장"))).toBe(0);
    expect(await favorOf(P.one, gran)).toBe(1);
  },
  Y89: async () => {
    const gran = await openGran();
    const band = await itemOf("깨끗한 붕대");
    await still(async () => {
      for (const n of [0, SHOP.buy.max + 1, -1, 1.5, "2", null]) expect(await buy("co", gran, P.one, band, n), String(n)).toEqual(stop("bad_count"));
      // 화폐 모자람(15 × 4 = 60 > 50)
      expect(await buy("co", gran, P.one, band, 4)).toEqual(stop("no_money"));
      // 파는 물건에 없는 것
      expect(await buy("co", gran, P.one, await itemOf("낡은 장부"), 1)).toEqual(stop("item_gone"));
    });
    // 가격은 서버가 — 화면이 값을 덧붙여 보내도(뒤 칸) 15 × 2
    const r = await call("co", "w_shop_buy", R.open, gran, P.one, band, 2, key(), 1);
    expect(r.ok).toBe(true);
    expect(await moneyOf(P.one)).toBe(20);
    expect(await countOf(P.one, band)).toBe(2);
    // 가방 자리 모자람(가방 10칸 — 하나는 이미 일곱 칸을 써요)
    await setState(P.one, { money: 9999 });
    await sql`update app.w_world_private set rules = jsonb_set(rules, '{bag}', '6') where world_id = ${W.guest}`;
    await still(async () => expect(await buy("co", gran, P.one, await itemOf("사탕"), 1)).toEqual(stop("no_room")));
  },
  Y90: async () => {
    const gran = await openGran();
    const v = await view("co", gran, P.one);
    const json = JSON.stringify(v);
    // GM 칸이 겉에 없어요 — 좋아하는 · 싫어하는 선물 · 단계 기준 · 다른 단계 · 시간대 대사 · 나타나는 조건 · 단계 가격 %
    for (const k of ["likes", "hates", "stages", "adj", "conds", "place", "other", "lab_key"]) expect(json, k).not.toContain(`"${k}"`);
    for (const t of ["단골", "손주 같음", "밤엔 위험하니", "우리 손주"]) expect(json, t).not.toContain(t);
    expect(v.lines.map((l) => l.t).sort()).toEqual(["어서 와. 필요한 거 있으면 골라 봐.", "요즘은 붕대가 잘 팔려."]);
    expect(v.me!.favor).toEqual({ n: 0, stage: "낯섦", bar: 0, top: false });
    // 밤이 되면 그 시간대 대사만 더해져요(다른 단계는 여전히 0)
    await setTz(R.open, 1);
    expect((await view("co", gran, P.one)).lines.map((l) => l.t)).toEqual(["밤엔 위험하니 일찍 들어가.", "어서 와. 필요한 거 있으면 골라 봐.", "요즘은 붕대가 잘 팔려."]);
    // 선물 목록에는 "좋아하는 물건"이 안 적혀요 · 중요 아이템은 빠져요
    await good("co", "w_press", R.open, await entryOf("낡은 장부를 줍는다"), P.one, 1, key());
    const g = (await view("co", gran, P.one)).gift;
    expect(g.map((x) => x.n)).not.toContain("낡은 장부");
    expect(JSON.stringify(g)).not.toMatch(/좋아|싫어/);
  },
  Y91: async () => {
    const gran = await openGran();
    await sql`insert into app.w_favor (world_id, character_id, mpc_id, n) values (${W.guest}, ${P.one}, ${gran}, 25)`;
    expect((await view("co", gran, P.one)).me!.pct).toBe(-10);
    await setRules({ lists: { ...((await rules()).lists as object), loveW: false } });
    const v = await view("co", gran, P.one);
    expect([v.tabs, v.me!.favor, v.me!.pct]).toEqual([["talk", "buy", "sell"], null, 0]);
    expect(v.buy.find((x) => x.n === "깨끗한 붕대")!.price).toBe(15);
    await still(async () => expect(await gift("co", gran, P.one, B.band)).toEqual(stop("mpc_gone")));
    // 효과 "호감도"는 안 바뀌고 GM 한 줄 · 조건 "호감도"는 0으로
    await good("co", "w_press", R.open, await entryOf("할머니 심부름"), P.one, 1, key());
    expect(await favorOf(P.one, gran)).toBe(25);
    expect((await texts("member1")).some((t) => t.includes("호감도를 쓰지 않는 세계"))).toBe(true);
    await good("co", "w_press", R.open, await entryOf("할머니와 이야기한다"), P.one, 1, key());
    expect((await texts("co")).at(-1)).toBe("처음 보는 얼굴이구먼.");
    // [선물 받기] 블록도 GM 한 줄만(카드 0)
    const n0 = Number((await sql`select count(*)::int as n from app.w_messages where room_id = ${R.open} and kind = 'mpc'`)[0]!.n);
    await good("co", "w_press", R.open, await entryOf("할머니께 선물하기"), P.one, 1, key());
    expect(Number((await sql`select count(*)::int as n from app.w_messages where room_id = ${R.open} and kind = 'mpc'`)[0]!.n)).toBe(n0);
  },
  Y92: async () => {
    const guard = await entryOf("경비원");
    const names = async (who: Person, char: string) => (await entries(who)).chips[char]!.map((c) => c.name);
    for (const who of peopleOf(line("Y92"))) {
      const char = who === "co" ? P.one : P.two;
      expect(await names(who, char), who).not.toContain("경비원");
      expect(await names(who, char), who).not.toContain("보따리 상인");
      expect(await press(who, guard, char), who).toEqual(NONE);
    }
    // GM의 진입 칩에는 그대로 · 밤이 되면 보이고 눌러져요
    expect((await entries("member1")).gm!.map((c) => c.name)).toContain("경비원");
    await setTz(R.open, 1);
    expect(await names("co", P.one)).toEqual(expect.arrayContaining(["경비원", "보따리 상인"]));
    expect((await press("co", guard, P.one)).ok).toBe(true);
    expect((await texts("co")).at(-1)).toBe("[선물] 경비원");
  },
  R13: async () => {
    const gran = await openGran();
    const candy = await itemOf("사탕");
    await good("co", "w_shop_buy", R.open, gran, P.one, candy, 2, key());
    expect((await view("co", gran, P.one)).buy.find((x) => x.item === candy)!.left).toBe(1);
    // 같은 번호표로 두 번 = 한 번
    const k = key();
    const [a, b] = await Promise.all([call("co", "w_shop_buy", R.open, gran, P.one, candy, 1, k), call("co", "w_shop_buy", R.open, gran, P.one, candy, 1, k)]);
    expect([a.ok, b.ok]).toEqual([true, true]);
    expect(await countOf(P.one, candy)).toBe(3);
    // 다 팔림 — 두울은 늦어요 · 화폐 · 가방 그대로
    await still(async () => expect(await buy("co2", gran, P.two, candy, 1)).toEqual(stop("sold_out")));
    // 다른 방의 카드로 같은 MPC를 동시에 사도 재고는 한 줄(R13)
    await sql`delete from app.w_shop_stock`;
    await addRoom(sql, "r-mk2", "장터 둘째 방", { made_by: PERSON_ID.co2!, chars: [P.two] });
    await putAt("r-mk2", await placeOf("market"));
    await openGran("co2", P.two, "r-mk2");
    await good("co", "w_shop_buy", R.open, gran, P.one, candy, 2, key());
    const [x, y] = await Promise.all([buy("co", gran, P.one, candy, 1), buy("co2", gran, P.two, candy, 1, "r-mk2")]);
    expect([x, y].filter((r) => r.ok).length).toBe(1);
    expect([x, y].filter((r) => !r.ok)).toEqual([stop("sold_out")]);
    expect(Number((await sql`select sold from app.w_shop_stock where item_id = ${candy}`)[0]!.sold)).toBe(3);
  },
};

describe("정답지 — W6-①(상점 · 호감도 · 선물)", () => {
  for (const l of SHEET.filter((x) => x.since === "W6-1")) it(`${l.id}: ${l.say}`, async () => {
    const probe = PROBES[l.id];
    expect(probe, `${l.id}를 해 볼 길이 없어요`).toBeDefined();
    await probe!();
  });
});

describe("상점 연습실", () => {
  it("사기 · 단계 가격 · 팔기 · 선물 · 재고(N개 · 하루마다) · 분류 전체 줄", async () => {
    const gran = await openGran();
    const [band, candy, pill, bar, rot] = (await Promise.all(["깨끗한 붕대", "사탕", "각성제", "에너지 바", "썩은 통조림"].map(itemOf))) as [string, string, string, string, string];
    let v = await view("co", gran, P.one);
    expect(v.tabs).toEqual(["talk", "buy", "sell", "gift"]);
    expect(v.buy.map((x) => [x.n, x.price, x.left, x.k])).toEqual([["깨끗한 붕대", 15, null, "inf"], ["사탕", 3, 3, "n"], ["각성제", 20, 2, "day"], ["에너지 바", 12, null, "inf"]]);
    expect(v.me).toMatchObject({ char: P.one, name: "하나", money: 50, pct: 0 });
    // 사기
    v = (await good<Extract<MpcDone, { settled: false }>>("co", "w_shop_buy", R.open, gran, P.one, band, 2, key())).view;
    expect([v.me!.money, await countOf(P.one, band)]).toEqual([20, 2]);
    // 심부름(+15) · 사탕 선물(좋아하는 물건 +10) → 25 = 단골 → 붕대 14
    await good("co", "w_press", R.open, await entryOf("할머니 심부름"), P.one, 1, key());
    await good("co", "w_shop_buy", R.open, gran, P.one, candy, 1, key());
    v = (await good<Extract<MpcDone, { settled: false }>>("co", "w_gift", R.open, gran, P.one, await rowOf(P.one, candy), key())).view;
    expect(v.me!.favor).toMatchObject({ n: 25, stage: "단골", top: false });
    expect([v.me!.pct, v.buy[0]!.price, v.buy[0]!.base]).toEqual([-10, 14, 15]);
    expect(v.lines.map((l) => l.t)).toEqual(["단골 왔네! 오늘은 뭘 줄까?", "어서 와. 필요한 거 있으면 골라 봐.", "요즘은 붕대가 잘 팔려."]);
    // 팔기 — 보정 없이 팔 때 가격 · 싫어하는 선물은 호감도가 내려가요
    v = (await good<Extract<MpcDone, { settled: false }>>("co", "w_shop_sell", R.open, gran, P.one, await rowOf(P.one, band), key())).view;
    expect(v.me!.money).toBe(50 - 30 - 3 + 5);
    await addBag(sql, "b-rot", P.one, rot, { n: 1, ord: 11 });
    await good("co", "w_gift", R.open, gran, P.one, "b-rot", key());
    expect(await favorOf(P.one, gran)).toBe(20);
    expect((await texts("co")).some((t) => t.startsWith("싫어하는 물건 · 상인 할머니 호감도 −5 (20)"))).toBe(true);
    // 하루마다 2개 — 세계 일차 기준으로 바꾸고 다음 날 다시
    await setState(P.one, { money: 500 });
    await setRules({ refillBase: "day" });
    await good("co", "w_shop_buy", R.open, gran, P.one, pill, 2, key());
    expect(await buy("co", gran, P.one, pill, 1)).toEqual(stop("sold_out"));
    await setDay(2);
    expect((await view("co", gran, P.one)).buy.find((x) => x.item === pill)!.left).toBe(2);
    expect((await buy("co", gran, P.one, pill, 1)).ok).toBe(true);
    // 분류 전체 줄(에너지 바)
    expect((await buy("co", gran, P.one, bar, 1)).ok).toBe(true);
    expect(await countOf(P.one, bar)).toBe(1);
    // 대화방 줄
    const t = await texts("co2");
    expect(t).toContain("하나 — 상인 할머니에게서 깨끗한 붕대 ×2 구매 (−30코인)");
    expect(t).toContain("하나 — 상인 할머니에게 깨끗한 붕대 1개 판매 (+5코인)");
    expect(t).toContain("하나 — 상인 할머니에게 사탕 선물");
  });
  it("진입 종류 \"상점\"(밤 손님) — 블록이 끝나면 사기 탭 카드 · 다른 MPC의 창은 카드가 있어야", async () => {
    await setTz(R.open, 1);
    const night = await mpcOf("밤 손님");
    expect(await call("co", "w_mpc", R.open, night, P.one)).toEqual(stop("mpc_gone"));
    await good("co", "w_press", R.open, await entryOf("보따리 상인"), P.one, 1, key());
    expect((await texts("co")).slice(-2)).toEqual(["밤에만 문을 열지.", "[상점] 밤 손님의 상점"]);
    const v = await view("co", night, P.one);
    expect([v.tabs, v.buy.map((x) => [x.n, x.price])]).toEqual([["talk", "buy", "sell"], [["에너지 바", 8]]]);
    // 낮이 되면 사라져요
    await setTz(R.open, 0);
    expect(await call("co", "w_mpc", R.open, night, P.one)).toEqual(stop("mpc_gone"));
  });
  it("세계에서 나가면 호감도가 같이 지워져요 · 세계를 지우면 두 표 모두", async () => {
    const gran = await openGran();
    await good("co", "w_press", R.open, await entryOf("할머니 심부름"), P.one, 1, key());
    expect(await favorOf(P.one, gran)).toBe(15);
    await good("co", "w_leave", W.guest, key());
    expect(Number((await sql`select count(*)::int as n from app.w_favor where character_id = ${P.one}`)[0]!.n)).toBe(0);
    await sql`insert into app.w_shop_stock (world_id, mpc_id, item_id, sold) values (${W.guest}, ${gran}, ${await itemOf("사탕")}, 1)`;
    await sql`delete from app.w_worlds where id = ${W.guest}`;
    expect(Number((await sql`select count(*)::int as n from app.w_shop_stock`)[0]!.n)).toBe(0);
  });
});

describe("장면 10 — 벙커를 떠나는 방식(호감도 높음 · 보통 · 낮음 = 추방)", () => {
  async function inBunker(): Promise<{ bunker: string; gate: string; keeper: string }> {
    const [bunker, gate] = [await placeOf("bunker"), await placeOf("gate")];
    const keeper = await mpcOf("벙커 관리인");
    const stamp = await itemOf("입김 확인 도장");
    // 하나 · 두울은 벙커의 두 방에(도장 · 통행 허가 · 추방 아님 — 들어가는 조건이 맞는 채로)
    await addRoom(sql, "r-bk1", "벙커 방 하나", { made_by: PERSON_ID.co!, chars: [P.one, P.two] });
    await addRoom(sql, "r-bk2", "벙커 방 둘", { made_by: PERSON_ID.co!, chars: [P.one] });
    for (const r of ["r-bk1", "r-bk2"]) {
      await putAt(r, bunker);
      await sql`insert into app.w_flag_values (world_id, flag_id, room_id) values (${W.guest}, ${await flagOf("통행 허가")}, ${r})`;
    }
    await addBag(sql, "b-st1", P.one, stamp, { ord: 20 });
    await addBag(sql, "b-st2", P.two, stamp, { ord: 20 });
    await addBag(sql, "b-permit", P.one, await itemOf("거주증"), { ord: 21 });
    return { bunker, gate, keeper };
  }
  const roomsOf = async (char: string) => ((await sql`select room_id from app.w_room_chars where character_id = ${char} order by room_id`) as unknown as { room_id: string }[]).map((r) => r.room_id);
  const exiled = async (char: string) => (await sql`select 1 from app.w_flag_values v join app.w_flag_defs d on d.id = v.flag_id where d.name = '벙커 추방' and v.character_id = ${char}`).length > 0;

  it("높음 = 허락 · 보급품(각성제 2) · 검문소로", async () => {
    const p = await inBunker();
    await sql`insert into app.w_favor (world_id, character_id, mpc_id, n) values (${W.guest}, ${P.one}, ${p.keeper}, 30)`;
    await good("co", "w_press", "r-bk1", await entryOf("허락받고 떠난다"), P.one, 1, key());
    expect(await countOf(P.one, await itemOf("각성제"))).toBe(2);
    expect(await exiled(P.one)).toBe(false);
    expect((await texts("co", "r-bk1")).some((t) => t === "몸 조심해. 이거 가져가.")).toBe(true);
  });
  it("보통 = 거절(버튼은 남음) · 몰래 떠나면 거주증을 잃어요", async () => {
    const p = await inBunker();
    await good("co", "w_press", "r-bk1", await entryOf("관리인을 돕는다"), P.one, 1, key());
    expect(await favorOf(P.one, p.keeper)).toBe(10);
    await good("co", "w_press", "r-bk1", await entryOf("허락받고 떠난다"), P.one, 1, key());
    expect((await texts("co", "r-bk1")).at(-1)).toBe("아직은 안 돼.");
    expect((await entries("co", "r-bk1")).chips[P.one]!.map((c) => c.name)).toContain("허락받고 떠난다");
    expect((await roomsOf(P.one)).filter((r) => r.startsWith("r-bk"))).toEqual(["r-bk1", "r-bk2"]);
    await good("co", "w_press", "r-bk1", await entryOf("몰래 떠난다"), P.one, 1, key());
    expect(await countOf(P.one, await itemOf("거주증"))).toBe(0);
    expect(await exiled(P.one)).toBe(false);
  });
  it("낮음 = 추방 → 벙커 안 다른 방에서도 내보내져요 · 다시 못 들어가요 · 추방을 풀면 돼요", async () => {
    const p = await inBunker();
    await good("co", "w_press", "r-bk1", await entryOf("관리인과 다툰다"), P.one, 1, key());
    expect(await favorOf(P.one, p.keeper)).toBe(0);
    await good("co", "w_press", "r-bk1", await entryOf("허락받고 떠난다"), P.one, 1, key());
    expect(await exiled(P.one)).toBe(true);
    // 벙커 안 두 방 모두에서 빠졌어요 — 두울과 같이 있던 방에서는 빠지고, 혼자였던 방은 방째 검문소로(D11 9-3) · 두울은 그대로
    const left = await Promise.all((await roomsOf(P.one)).map(async (r) => (await sql`select place_id from app.w_rooms where id = ${r}`)[0]!.place_id as string));
    expect(left).not.toContain(p.bunker);
    expect(await roomsOf(P.one)).not.toContain("r-bk1");
    expect((await sql`select place_id from app.w_rooms where id = 'r-bk2'`)[0]!.place_id).toBe(p.gate);
    expect(await roomsOf(P.two)).toContain("r-bk1");
    // 다시 넣으려 하면 막혀요
    expect(await call("co2", "w_room_chars", "r-bk1", { add: [P.one], remove: [] }, key())).toMatchObject({ ok: false });
    // 마당의 "추방 풀기"
    await putAt(R.open, await placeOf("yard"));
    await good("co", "w_press", R.open, await entryOf("추방 풀기"), P.one, 1, key());
    expect(await exiled(P.one)).toBe(false);
  });
});
