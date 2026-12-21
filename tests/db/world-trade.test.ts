import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { _setHashCostForTests } from "@/lib/server/password";
import { _setStorageForTests } from "@/lib/server/storage";
import type { BagDone, CharBag, MsgLine, MsgPage, PlayView } from "@/lib/world/types";
import { SHEET } from "../access/sheet";
import { peopleOf, type Person } from "../access/types";
import { PERSON_ID } from "../seed/people";
import { P, R, seedPlay } from "../seed/playSeed";
import { SEED_HASH_LOGN, delegatesOf } from "../seed/seedDb";
import { B, I, addBag, addItem, seedState } from "../seed/stateSeed";
import { W, clearWorlds, seedWorlds } from "../seed/worldSeed";
import { browserKit, restoreDb, snapshotDb, type Browser, type LOGIN, type Snap } from "./browser";
import { asReader, connect } from "./helpers";
import { canSend, fakeLiveEnv, sentAll } from "./live";
import { memoryStore } from "./memStore";

/**
 * 정답지 — 세계형 W3-②(주기 · 교환 · 받을 것)의 줄을 서버 문 · 안쪽 읽기 · 실시간 표에 해 봐요.
 * 자리와 방은 playSeed · 가방은 stateSeed 위에 — 두울(p-two)에게 맑은 물 4 · CANARY-SEAL 도장(주고받기 끔)을 더 줘요.
 * 표식 낱말: CANARY-TR(교환 카드의 "받고 싶은 것") · CANARY-CL(받을 것에만 있는 물건 이름). 셈은 tests/unit/world-trade.test.ts가 따로 봐요.
 */
const sql = connect(12);
_setHashCostForTests(SEED_HASH_LOGN);
const { Browser } = browserKit(sql);
const env = fakeLiveEnv();
const NONE = { ok: false, error: "notfound" };
const stop = (reason: string) => ({ ok: false, error: "blocked", reason });
const line = (n: string) => SHEET.find((l) => l.id === n)!;
let seq = 0;
const key = () => `t-trade-${String(++seq).padStart(16, "0")}`;
const X = { water: "i-water", seal: "i-seal", odd: "i-odd" } as const;
const BW = "b2-water";
const BS = "b2-seal";
const CL = "c-odd";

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
const bagOf = (who: Person, char: string) => good<CharBag>(who, "w_bag", char);
const page = (who: Person, room: string = R.open) => good<MsgPage>(who, "w_msgs", room, null);
const lineOf = async (who: Person, id: string, room: string = R.open): Promise<MsgLine | undefined> => (await page(who, room)).lines.find((l) => l.id === id);
const have = async (char: string) => Object.fromEntries((await sql`select i.name, sum(v.n)::int as n from app.w_inventory v join app.w_list_items i on i.id = v.item_id where v.character_id = ${char} group by i.name`).map((r) => [r.name as string, Number(r.n)]));
const dump = async () => JSON.stringify([await sql`select * from app.w_inventory order by 1`, await sql`select * from app.w_trades order by 1`, await sql`select * from app.w_claims order by 1`]);
const waiting = async () => Number((await sql`select count(*)::int as n from app.w_trades`)[0]!.n);
const notes = async (who: Person) => (await sql`select kind, ref_id from app.notifications where to_id = ${PERSON_ID[who]!} and read_at is null and kind in ('w_msg', 'w_call')`).map((r) => `${r.kind} ${r.ref_id}`);

/** 하나가 두울에게 교환을 걸어요 — 돌려받는 줄의 번호(= 카드의 줄) */
async function offer(n = 2, row: string = B.band, want = "CANARY-TR 맑은 물"): Promise<string> {
  await good<BagDone>("co", "w_trade_offer", R.open, P.one, row, P.two, n, want, key());
  const [m] = await sql`select message_id from app.w_trades order by created_at desc, id desc limit 1`;
  return m!.message_id as string;
}
const answer = (who: Person, msg: unknown, act: string, back: unknown = null) => call(who, "w_trade_answer", msg, act, back, key());
const give = (who: Person, n = 1, row: string = B.band, to: string = P.two, char: string = P.one) => call(who, "w_give", R.open, char, row, to, n, key());
async function addClaim(id: string, char: string, item: string, n: number): Promise<void> {
  await sql`insert into app.w_claims (id, world_id, character_id, item_id, grade, n, src, ord) values (${id}, ${W.guest}, ${char}, ${item}, ${null}, ${n}, 'lab', 1)`;
}
/** 두울의 가방을 가득(10칸) */
async function fillTwo(): Promise<void> {
  for (let i = 0; (await sql`select count(*)::int as n from app.w_inventory where character_id = ${P.two}`)[0]!.n < 10; i++) await addBag(sql, `b2-full-${i}`, P.two, I.key, { ord: 20 + i });
}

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
  await seedWorlds(sql);
  await seedPlay(sql);
  await seedState(sql);
  await addItem(sql, X.water, "맑은 물", { cat: "c1" });
  await addItem(sql, X.seal, "CANARY-SEAL 도장", { cat: "c3", stack: 1, give: false });
  await addItem(sql, X.odd, "CANARY-CL 이상한 돌", { cat: "c3" });
  await addBag(sql, BW, P.two, X.water, { n: 4, ord: 1 });
  await addBag(sql, BS, P.two, X.seal, { ord: 2 });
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

const PROBES: Record<string, () => Promise<void>> = {
  "N7-trade": async () => {
    const id = await offer();
    for (const who of peopleOf(line("N7-trade"))) {
      const seen = JSON.stringify([await call(who, "w_msgs", R.open, null), await inner(who, "select id, body, card from app.w_messages"), await call(who, "w_play", W.guest)]);
      expect(says(seen, "CANARY-TR"), who).toBe(false);
      expect(seen.includes(id), `${who} 줄 번호도 없어요`).toBe(false);
    }
    expect(await notes("world_only"), "같은 방의 셋에게 알림 0").toEqual([]);
  },
  "N7-trade-ok": async () => {
    const id = await offer();
    for (const who of peopleOf(line("N7-trade-ok"))) expect(await lineOf(who, id), who).toMatchObject({ kind: "trade", scope: "chars", trade: { st: "wait", from: { id: P.one }, to: { id: P.two }, item: "붕대", n: 2, want: "CANARY-TR 맑은 물" } });
    expect((await notes("co2")).length, "받는 사람에게는 알림").toBeGreaterThan(0);
  },
  "P13-give": async () => {
    const was = await dump();
    for (const who of peopleOf(line("P13-give"))) expect((await give(who)).ok, who).toBe(false);
    expect(await give("co2", 1, B.band, P.one, P.two), "내 캐릭터로 남의 가방 줄").toEqual(stop("item_gone"));
    expect(await dump()).toBe(was);
  },
  "P13-trade": async () => {
    const was = await dump();
    for (const who of peopleOf(line("P13-trade"))) expect((await call(who, "w_trade_offer", R.open, P.one, B.band, P.two, 1, "", key())).ok, who).toBe(false);
    expect(await dump()).toBe(was);
  },
  "P13-claim": async () => {
    await addClaim(CL, P.one, X.odd, 2);
    const was = await dump();
    for (const who of peopleOf(line("P13-claim")))
      for (const door of ["w_claim_take", "w_claim_drop"]) {
        const r = await call(who, door, P.one, CL, key());
        expect(r.ok, `${who} ${door}`).toBe(false);
        if (who !== "guest") {
          expect(r, `${who} 없는 캐릭터와 같은 답`).toEqual(await call(who, door, "no-such", CL, key()));
          expect(r).toEqual(NONE);
        }
      }
    expect(await dump()).toBe(was);
  },
  "P13-claim-drop": async () => PROBES["P13-claim"]!(),
  "P5-claim": async () => {
    await addClaim(CL, P.one, X.odd, 2);
    for (const who of peopleOf(line("P5-claim"))) {
      const r = await call(who, "w_bag", P.one);
      expect(r.ok, who).toBe(false);
      const all = JSON.stringify([r, await call(who, "w_play", W.guest), await call(who, "w_msgs", R.open, null), await inner(who, "select * from app.w_list_items")]);
      expect(says(all, "CANARY-CL"), who).toBe(false);
    }
    for (const who of ["co", "member1", "member2"] as const) expect((await bagOf(who, P.one)).claims.map((c) => [c.n, c.c]), who).toEqual([["CANARY-CL 이상한 돌", 2]]);
  },
  P7: async () => {
    const id = await offer();
    const was = await dump();
    for (const who of peopleOf(line("P7")))
      for (const act of ["ok", "no", "cancel"]) {
        const r = await answer(who, id, act);
        expect(r.ok, `${who} ${act}`).toBe(false);
        expect(JSON.stringify(r)).not.toContain("CANARY");
        if (who !== "guest" && who !== "pending") expect(r, `${who} ${act} 없는 교환과 같은 답`).toEqual(await answer(who, "m-no-such", act));
      }
    expect(await dump()).toBe(was);
  },
  "P7-gm": async () => {
    const id = await offer();
    const was = await dump();
    for (const who of ["member1", "member2"] as const) for (const act of ["ok", "no", "cancel"]) expect((await answer(who, id, act)).error, `${who} ${act}`).toBe("forbidden");
    expect((await answer("co2", id, "cancel")).error, "받는 쪽이 취소").toBe("forbidden");
    expect((await answer("co", id, "ok")).error, "보낸 쪽이 수락").toBe("forbidden");
    expect((await answer("co", id, "no")).error, "보낸 쪽이 거절").toBe("forbidden");
    expect(await dump()).toBe(was);
    expect((await lineOf("co", id))!.trade!.st).toBe("wait");
  },
  "P19-trade": async () => {
    await offer();
    for (const who of ["guest", "co", "co2", "member1", "member2", "owner"] as const) expect(await inner(who, "select * from app.w_trades"), who).toEqual([]);
  },
  "P19-claim": async () => {
    await addClaim(CL, P.one, X.odd, 2);
    for (const who of ["guest", "co", "co2", "member1", "member2", "owner"] as const) expect(await inner(who, "select * from app.w_claims"), who).toEqual([]);
  },
  R12: async () => {
    // 수락이 겹침
    const id = await offer(2);
    const two = await Promise.all([answer("co2", id, "ok", { row: BW, n: 1 }), answer("co2", id, "ok", { row: BW, n: 1 })]);
    expect(two.map((x) => x.ok).sort()).toEqual([false, true]);
    expect(two.find((x) => !x.ok)).toEqual(stop("trade_gone"));
    expect([await have(P.one), await have(P.two)]).toMatchObject([{ 붕대: 8, "맑은 물": 1 }, { 붕대: 2, "맑은 물": 3 }]);
    // 수락과 취소가 겹침
    const id2 = await offer(1);
    const both = await Promise.all([answer("co2", id2, "ok"), answer("co", id2, "cancel")]);
    expect(both.filter((x) => x.ok).length).toBe(1);
    expect(both.find((x) => !x.ok)).toEqual(stop("trade_gone"));
    const after = (await have(P.one))["붕대"]! + (await have(P.two))["붕대"]!;
    expect(after, "반쯤 옮겨진 물건 0").toBe(10);
    expect(await waiting()).toBe(0);
  },
  "R12-give": async () => {
    await sql`update app.w_inventory set n = 1 where id = ${B.band}`;
    const two = await Promise.all([give("co"), give("co")]);
    expect(two.map((x) => x.ok).sort()).toEqual([false, true]);
    expect(two.find((x) => !x.ok)).toEqual(stop("item_gone"));
    expect([(await have(P.one))["붕대"], (await have(P.two))["붕대"]]).toEqual([undefined, 1]);
    // 같은 번호표로 두 번
    const k = key();
    await good("co", "w_give", R.open, P.one, B.herb, P.two, 1, k);
    expect(await call("co", "w_give", R.open, P.one, B.herb, P.two, 1, k)).toEqual({ ok: true, data: null });
    expect((await have(P.two))["약초"]).toBe(1);
  },
  "R12-full": async () => {
    const id = await offer(2);
    await fillTwo();
    const was = await dump();
    expect(await answer("co2", id, "ok"), "받는 쪽(나)의 가방에 자리가 없음").toEqual(stop("no_room"));
    expect(await give("co"), "주기도 통째로 안 됨").toEqual(stop("to_full"));
    expect(await dump()).toBe(was);
    expect((await lineOf("co2", id))!.trade!.st, "교환은 기다리는 채로").toBe("wait");
    // 보낸 쪽이 가득 — 돌려줄 물건이 못 들어가요
    await sql`delete from app.w_inventory where id like 'b2-full-%'`;
    for (let i = 0; (await sql`select count(*)::int as n from app.w_inventory where character_id = ${P.one} and slot is null`)[0]!.n < 10; i++) await addBag(sql, `b1-full-${i}`, P.one, I.key, { ord: 30 + i });
    await sql`update app.w_inventory set n = 9 where id = ${B.band}`; // 둘을 빼도 줄이 남아요
    expect(await answer("co2", id, "ok", { row: BW, n: 1 }), "상대(하나)의 가방에 다 안 들어가요").toEqual(stop("to_full"));
  },
  "R12-claim": async () => {
    await addClaim(CL, P.one, X.odd, 2);
    const two = await Promise.all([call("co", "w_claim_take", P.one, CL, key()), call("co", "w_claim_take", P.one, CL, key())]);
    expect(two.map((x) => x.ok).sort()).toEqual([false, true]);
    expect(two.find((x) => !x.ok)).toEqual(stop("item_gone"));
    expect((await have(P.one))["CANARY-CL 이상한 돌"]).toBe(2);
    await addClaim("c-two", P.one, X.odd, 1);
    const k = key();
    await good("co", "w_claim_take", P.one, "c-two", k);
    expect(await call("co", "w_claim_take", P.one, "c-two", k)).toEqual({ ok: true, data: null });
    expect((await have(P.one))["CANARY-CL 이상한 돌"]).toBe(3);
  },
  Y9: async () => {
    await addBag(sql, "b1-seal", P.one, X.seal, { ord: 9 });
    const was = await dump();
    expect(await give("co", 1, "b1-seal")).toEqual(stop("item_nogive"));
    expect(await call("co", "w_trade_offer", R.open, P.one, "b1-seal", P.two, 1, "", key())).toEqual(stop("item_nogive"));
    expect((await bagOf("co", P.one)).bag.find((i) => i.id === "b1-seal")!.give, "화면도 막힘").toBe(false);
    expect(await dump()).toBe(was);
    const id = await offer(1);
    const was2 = await dump();
    expect(await answer("co2", id, "ok", { row: BS, n: 1 }), "돌려주는 물건").toEqual(stop("item_nogive"));
    expect(await dump()).toBe(was2);
  },
  Y51: async () => {
    if (!live) return;
    const id = await offer(1);
    await good("co2", "w_trade_answer", id, "ok", { row: BW, n: 1 }, key());
    process.env.WORLD_LAB = "1";
    await sql`update app.w_list_items set name = 'CANARY-CL 붕대', name_key = 'canary-cl 붕대' where id = ${I.band}`;
    await good("member1", "w_lab", R.open, "claim", P.one, key());
    const sent = await sentAll(sql);
    const tail = (t: string) => t.split(":").slice(2).join(":");
    const ok = new Set([`c:${P.one}`, `c:${P.two}`, "g"]);
    let n = 0;
    for (const s of sent) {
      const text = JSON.stringify(s.payload);
      if (!says(text, "CANARY-TR") && !text.includes(id) && !(s.event === "msg" && /받을 것/.test(text))) continue;
      n++;
      expect(ok.has(tail(s.topic)), `${s.event} ${s.topic}`).toBe(true);
    }
    expect(n, "카드 · 결과 · 맡아 둔 줄이 실제로 나갔어요").toBeGreaterThan(0);
    // 방 채널(모두가 듣는 곳)에는 표식 0
    for (const s of sent.filter((x) => !ok.has(tail(x.topic)))) for (const no of line("Y51").leak!) expect(says(JSON.stringify(s.payload), no), `${s.topic} ${no}`).toBe(false);
  },
  Y52: async () => {
    const id = await offer(10);
    const was = await dump();
    expect(await call("co", "w_item_use", R.open, P.one, B.band, null, key())).toEqual(stop("item_held"));
    expect(await call("co", "w_item_drop", R.open, P.one, B.band, 1, key())).toEqual(stop("item_held"));
    expect(await give("co")).toEqual(stop("item_held"));
    expect(await call("co", "w_trade_offer", R.open, P.one, B.band, P.two, 1, "", key())).toEqual(stop("item_held"));
    expect(await dump()).toBe(was);
    const b = await bagOf("co", P.one);
    expect([b.bag.find((i) => i.id === B.band)!.held, b.trades.map((t) => [t.row, t.c, t.to, t.line])]).toEqual([10, [[B.band, 10, "두울", id]]]);
    expect((await bagOf("member1", P.one)).trades, "GM 쪽에는 걸어 둔 교환 목록이 안 가요").toEqual([]);
    await good("co", "w_trade_answer", id, "cancel", null, key());
    await sql`update app.w_char_state set hp = 10 where character_id = ${P.one}`;
    expect((await call("co", "w_item_use", R.open, P.one, B.band, null, key())).ok, "풀렸어요").toBe(true);
  },
};

describe("정답지 — 세계형 W3-②", () => {
  for (const l of SHEET.filter((x) => x.since === "W3-2")) it(`${l.id}: ${l.say}`, async () => {
    const probe = PROBES[l.id];
    expect(probe, `${l.id}를 해 볼 길이 없어요`).toBeDefined();
    await probe!();
  });
});

describe("주기 · 교환 — 진짜 문으로", () => {
  it("주기: 같은 방의 살아 있는 다른 캐릭터에게만 · 방 전체에 한 줄", async () => {
    const r = await good<BagDone>("co", "w_give", R.open, P.one, B.band, P.two, 3, key());
    expect([r.bag.bag.find((i) => i.id === B.band)!.c, (await have(P.two))["붕대"]]).toEqual([7, 3]);
    expect((await page("guest")).lines.at(-1)!.text).toBe("하나가 두울에게 붕대 3개를 건넸어요.");
    expect(await give("co", 1, B.band, P.dead)).toEqual(stop("target_gone"));
    expect(await give("co", 1, B.band, P.one)).toEqual(stop("target_gone"));
    expect(await give("co", 1, B.band, P.shut), "다른 세계").toEqual(stop("target_gone"));
    expect(await give("co", 1, B.pipe), "장착 중").toEqual(stop("item_gone"));
    for (const n of [0, -1, 1.5, "2", null, 1000]) expect((await give("co", n as number)).error, String(n)).toBe("invalid");
  });

  it("교환: 수락하면 양쪽이 한 번에 · 카드는 끝난 모습으로 · 결과 줄은 두 사람에게만", async () => {
    const id = await offer(2);
    expect((await bagOf("co", P.one)).bag.find((i) => i.id === B.band)!.held).toBe(2);
    const r = await good<BagDone>("co2", "w_trade_answer", id, "ok", { row: BW, n: 3 }, key());
    expect(r.bag.char).toBe(P.two);
    expect([await have(P.one), await have(P.two)]).toMatchObject([{ 붕대: 8, "맑은 물": 3 }, { 붕대: 2, "맑은 물": 1 }]);
    expect((await lineOf("co", id))!.trade).toMatchObject({ st: "ok", got: { item: "맑은 물", n: 3 } });
    expect((await bagOf("co", P.one)).bag.find((i) => i.id === B.band)!.held, "잠금이 풀려요").toBe(0);
    const last = (await page("co2")).lines.at(-1)!;
    expect([last.scope, last.text]).toEqual(["chars", "교환 완료 — 하나의 붕대 2개 ↔ 두울의 맑은 물 3개"]);
    expect((await page("guest")).lines.some((l) => l.text.startsWith("교환 완료")), "구경꾼에게는 0").toBe(false);
    expect(await answer("co2", id, "no")).toEqual(stop("trade_gone"));
  });

  it("거절 · 취소 · 내 다른 캐릭터에게는 교환 대신 주기 · 기다리는 교환은 다섯까지", async () => {
    const a = await offer(1);
    await good("co2", "w_trade_answer", a, "no", null, key());
    expect((await lineOf("co", a))!.trade!.st).toBe("no");
    const b = await offer(1);
    await good("co", "w_trade_answer", b, "cancel", null, key());
    expect((await lineOf("co2", b))!.trade!.st).toBe("cancel");
    expect(await have(P.one)).toMatchObject({ 붕대: 10 });
    for (let i = 0; i < 5; i++) await offer(1);
    expect(await call("co", "w_trade_offer", R.open, P.one, B.band, P.two, 1, "", key())).toEqual(stop("trade_many"));
    await sql`update app.w_characters set owner_id = ${PERSON_ID.co!} where id = ${P.two}`;
    await sql`delete from app.w_trades`;
    expect(await call("co", "w_trade_offer", R.open, P.one, B.band, P.two, 1, "", key())).toEqual(stop("trade_own"));
    expect((await call("co", "w_trade_offer", R.open, P.one, B.band, P.two, 1, "x".repeat(41), key())).error).toBe("invalid");
  });

  it("저절로 취소: 방에서 빠짐 · 방 완료 · 세계에서 나감 — 잠금도 풀려요", async () => {
    const a = await offer(1);
    expect((await call("member1", "w_room_chars", R.open, { remove: [P.two] }, key())).ok).toBe(true);
    expect((await lineOf("co", a))!.trade!.st).toBe("void");
    expect(await waiting()).toBe(0);
    await sql`insert into app.w_room_chars (room_id, character_id, added_at) values (${R.open}, ${P.two}, now())`;
    const b = await offer(1);
    expect((await call("member1", "w_room_done", R.open, true, key())).ok).toBe(true);
    expect([(await lineOf("co", b))!.trade!.st, await waiting()]).toEqual(["void", 0]);
    expect((await call("member1", "w_room_done", R.open, false, key())).ok).toBe(true);
    const c = await offer(1);
    await good("co2", "w_leave", W.guest, key());
    expect([(await lineOf("co", c))!.trade!.st, await waiting()]).toEqual(["void", 0]);
    expect((await bagOf("co", P.one)).bag.find((i) => i.id === B.band)!.held).toBe(0);
  });

  it("수락할 때 보낸 사람이 방에 없거나 사망", async () => {
    const id = await offer(1);
    await sql`update app.w_characters set body = 'dead' where id = ${P.one}`;
    expect(await answer("co2", id, "ok")).toEqual(stop("target_gone"));
    expect(await waiting()).toBe(1);
  });
});

describe("받을 것 — 진짜 문으로", () => {
  it("연습실: 가방을 채우고 보상 — 못 들어간 것은 받을 것으로 · 그 캐릭터 · GM 쪽에만 한 줄", async () => {
    process.env.WORLD_LAB = "1";
    await good("member1", "w_lab", R.open, "claim", P.one, key());
    const b = await bagOf("co", P.one);
    expect(b.used).toBe(b.max);
    expect(b.claims.length).toBeGreaterThan(0);
    const last = (await page("co")).lines.at(-1)!;
    expect([last.scope, last.text.includes("받을 것")]).toEqual(["chars", true]);
    expect((await page("co2")).lines.some((l) => l.id === last.id)).toBe(false);
    // 자리가 없으면 [받기]가 막히고 · 버리면 사라져요
    const first = b.claims[0]!;
    expect(await call("co", "w_claim_take", P.one, first.id, key())).toEqual(stop("no_room"));
    await sql`delete from app.w_inventory where character_id = ${P.one} and slot is null`;
    const got = await good<BagDone>("co", "w_claim_take", P.one, first.id, key());
    expect(got.bag.claims.some((c) => c.id === first.id)).toBe(false);
    const next = got.bag.claims[0]!;
    await good("co", "w_claim_drop", P.one, next.id, key());
    expect((await bagOf("co", P.one)).claims.some((c) => c.id === next.id)).toBe(false);
    // 사망하면 못 받아요 · 완결 세계는 안 됨
    const rest = (await bagOf("co", P.one)).claims[0];
    if (rest) {
      await sql`update app.w_characters set body = 'dead' where id = ${P.one}`;
      expect(await call("co", "w_claim_take", P.one, rest.id, key())).toEqual(stop("char_dead"));
    }
  });

  it("세계에서 나가면 받을 것도 같이 지워져요", async () => {
    await addClaim(CL, P.two, X.odd, 2);
    await good("co2", "w_leave", W.guest, key());
    expect(Number((await sql`select count(*)::int as n from app.w_claims`)[0]!.n)).toBe(0);
  });

  it("GM 쪽은 받을 것을 봐도 못 눌러요", async () => {
    await addClaim(CL, P.one, X.odd, 2);
    const v = await good<PlayView>("member1", "w_play", W.guest);
    expect(v.chars.some((c) => c.id === P.one)).toBe(true);
    expect(await call("member1", "w_claim_take", P.one, CL, key())).toEqual(NONE);
  });
});
