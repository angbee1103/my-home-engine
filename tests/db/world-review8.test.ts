import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { _setHashCostForTests } from "@/lib/server/password";
import { _setStorageForTests } from "@/lib/server/storage";
import type { BattleAct } from "@/lib/world/battleCard";
import { _setRollForTests } from "@/lib/world/server/sheet";
import type { MsgPage } from "@/lib/world/types";
import { SHEET } from "../access/sheet";
import { type Person } from "../access/types";
import { P, R, seedPlay } from "../seed/playSeed";
import { SEED_HASH_LOGN, delegatesOf } from "../seed/seedDb";
import { B, addBag, addItem, eff, seedState } from "../seed/stateSeed";
import { W, clearWorlds, seedWorlds } from "../seed/worldSeed";
import { browserKit, restoreDb, snapshotDb, type Browser, type LOGIN, type Snap } from "./browser";
import { connect } from "./helpers";
import { fakeLiveEnv } from "./live";
import { memoryStore } from "./memStore";

/**
 * 8단계(회복 · 전투) 뒤 짧은 검토에서 찾아 고친 것의 고정 시험(프로젝트 문서 design/D11-review-8 3장) — 진짜 문 위에서.
 *
 * 둘 다 **"캐릭터가 여러 방에 들어 있을 때"**예요: 전투는 방 하나의 일인데, 싸우는 캐릭터가 다른 방에도 들어 있으면 그 방의 문은 "이 방의 전투"만 봐서 지나갔어요.
 * 자료: 세계 W.guest(GM = 멤버 1) · GM의 방(r-gm)에 두울과 세엣(여기서는 살려 둬요) → 그 방에서 전투. 모두 방(r-open)에는 하나 · 두울 · 세엣이 같이 들어 있어요.
 */
const sql = connect(8);
_setHashCostForTests(SEED_HASH_LOGN);
const { Browser } = browserKit(sql);
const env = fakeLiveEnv();
const stop = (reason: string) => ({ ok: false, error: "blocked", reason });
let seq = 0;
const key = () => `t-rv8${String(++seq).padStart(16, "0")}`;
const ENTRY = "e-fight";
const BLOCK = "bt1";

let snap: Snap;
let browsers = new Map<string, Browser>();
async function as(who: Person): Promise<Browser> {
  const had = browsers.get(who);
  if (had) return had;
  const b = new Browser();
  await b.signIn(who as keyof typeof LOGIN, false);
  browsers.set(who, b);
  return b;
}
const call = async (who: Person, door: string, ...args: unknown[]) => (await (await as(who)).call(door, ...args)).body as { ok: boolean; data?: unknown; error?: string; reason?: string };
const good = async <T,>(who: Person, door: string, ...args: unknown[]): Promise<T> => {
  const r = await call(who, door, ...args);
  expect(r.ok, `${who} ${door} ${JSON.stringify(r)}`).toBe(true);
  return r.data as T;
};
const texts = async (who: Person, room: string) => (await good<MsgPage>(who, "w_msgs", room, null)).lines.map((l) => l.text);
const rules = async () => (await sql`select rules from app.w_world_private where world_id = ${W.guest}`)[0]!.rules as Record<string, unknown>;
const setRules = async (o: object) => { const r = await rules(); await sql`update app.w_world_private set rules = ${sql.json({ ...r, ...o } as never)} where world_id = ${W.guest}`; };
const hp = async (char: string) => Number((await sql`select hp from app.w_char_state where character_id = ${char}`)[0]?.hp ?? 100);
const setHp = (char: string, n: number) => sql`insert into app.w_char_state (character_id, world_id, hp, pol, men, money) values (${char}, ${W.guest}, ${n}, 0, 100, 0) on conflict (character_id) do update set hp = ${n}`;
const body = async (char: string) => (await sql`select body from app.w_characters where id = ${char}`)[0]!.body as string;
const run = async (room: string) => (await sql`select * from app.w_runs where room_id = ${room}`)[0];
const waitOf = async (room: string) => ((await run(room))?.data as { wait?: { t: string; round?: number; who?: string[]; out?: Record<string, string> } } | undefined)?.wait;
const list = (id: string, kind: string, name: string, data: object, owner: string | null = null) => sql`insert into app.w_list_items (id, world_id, kind, name, name_key, data, owner_char) values (${id}, ${W.guest}, ${kind}, ${name}, ${name}, ${sql.json(data as never)}, ${owner})`;
const act = async (who: Person, char: string, a: BattleAct, room: string) => call(who, "w_answer", room, BLOCK, { t: "battle", round: (await waitOf(room))?.round ?? 1, a }, char, key());
const HIT: BattleAct = { t: "hit", foe: null };
/** 바뀐 것이 없나 */
async function no(r: () => Promise<unknown>, want: unknown, why: string): Promise<void> {
  const shot = async () => JSON.stringify([
    await sql`select * from app.w_inventory order by id`, await sql`select character_id, hp, pol, men, money from app.w_char_state order by 1`, await sql`select id, body from app.w_characters order by 1`, await sql`select room_id, data from app.w_runs order by 1`,
    await sql`select id, body, card from app.w_messages order by 1`, await sql`select k, n from app.w_counters order by 1`,
  ]);
  const before = await shot();
  expect(await r(), why).toEqual(want);
  expect(await shot(), why).toBe(before);
}
/** GM의 방에서 두울이 눌러 전투를 열어요 — 싸우는 사람 = 그 방의 두울 · 세엣 */
const fight = async () => {
  await good("co2", "w_press", R.gm, ENTRY, P.two, 1, key());
  expect(await waitOf(R.gm)).toMatchObject({ t: "battle", who: [P.two, P.dead] });
};

beforeAll(async () => {
  snap = await snapshotDb(sql);
  _setStorageForTests(memoryStore());
});
beforeEach(async () => {
  await restoreDb(sql, snap);
  await sql`delete from realtime.messages`;
  browsers = new Map();
  await sql`update app.home_private set delegates = ${sql.json(delegatesOf("all"))}`;
  await sql`delete from app.rate_counters`;
  await sql`delete from app.notifications`;
  await seedWorlds(sql);
  await seedPlay(sql);
  await seedState(sql);
  env.set();
  _setRollForTests((n, m) => n * m);
  await sql`delete from app.w_effects`;
  await setRules({ sys: { ...((await rules()).sys as object), battle: true, heal: true, bond: true }, skill: true, revive: "self", reviveV: 50 });
  // 세엣을 살려서 GM의 방에도 넣어요(전투가 두울 하나로 끝나 버리지 않게)
  await sql`update app.w_characters set body = 'ok' where id = ${P.dead}`;
  await sql`insert into app.w_room_chars (room_id, character_id, added_at) values (${R.gm}, ${P.dead}, now())`;
  for (const c of [P.one, P.two, P.dead]) await setHp(c, 60);
  // 잘 안 쓰러지고 살살 때리는 적 — 전투가 이어지게
  await list("en-wall", "enemy", "돌벽", { hp: 900, atk: [{ sign: 1, kind: "num", v: 1 }], atkN: 1 });
  await sql`insert into app.w_entries (id, world_id, place_id, name, kind, ord, data) values (${ENTRY}, ${W.guest}, null, '숲길', 'act', 1, ${sql.json({ blocks: [{ id: BLOCK, t: "battle", v: { foes: [{ n: "en-wall", c: "1" }], fstat: "s1", fdc: 5, intro: "" }, br: [] }] } as never)})`;
  // 하나의 것: 고른 사람을 낫게 하는 연고 · 고른 사람을 낫게 하는 스킬
  await addItem(sql, "i-salve", "연고", { cat: "c1", eff: [eff("hp", 10, { tg: "pick" })] });
  await addBag(sql, "b-salve", P.one, "i-salve", { n: 3, ord: 20 });
  await list("sk-aid", "skill", "응급 처치", { eff: [eff("hp", 7, { tg: "pick" })], cnt: "inf", cost: "none", stack: 1, use: "any" }, P.one);
});
afterAll(async () => {
  env.clear();
  _setRollForTests(null);
  await clearWorlds(sql);
  await restoreDb(sql, snap);
  await sql.end();
});

describe("정답지 — 8단계 뒤 검토(W8-4)", () => {
  it("이 묶음의 줄이 정답지에 있어요", () => {
    expect(SHEET.filter((l) => l.since === "W8-4").map((l) => l.id).sort()).toEqual(["Y186", "Y187"]);
  });

  it("Y186: 다른 방에서 싸우는 사람에게 이 방에서 물건 · 스킬 · 회복 창 = 거절 · 그대로 / 전투가 끝나면 됨", async () => {
    // 전투 앞: 모두 방에서 하나가 두울을 낫게 할 수 있어요(검사가 막는 것이 전투뿐인지)
    await good("co", "w_heal", R.open, P.one, "hp", P.two, 0, key());
    const before = await hp(P.two);
    expect(before).toBeGreaterThan(60);
    await fight();
    // 두울은 GM의 방에서 싸우는 중 — 모두 방(전투 없음)의 하나가 밖에서 돕는 세 길
    await no(() => call("co", "w_heal", R.open, P.one, "hp", P.two, 0, key()), stop("in_battle"), "회복 창");
    await no(() => call("co", "w_item_use", R.open, P.one, "b-salve", P.two, key()), stop("in_battle"), "물건");
    await no(() => call("co", "w_skill_use", R.open, P.one, "sk-aid", P.two, key()), stop("in_battle"), "스킬");
    expect(await hp(P.two)).toBe(before);
    // 싸우지 않는 사람(나)에게는 그대로 돼요
    await good("co", "w_item_use", R.open, P.one, "b-salve", P.one, key());
    // 전투가 끝나면 다시 돼요
    await good("member1", "w_run_end", R.gm, key());
    expect(await run(R.gm)).toBeUndefined();
    await good("co", "w_item_use", R.open, P.one, "b-salve", P.two, key());
    await good("co", "w_skill_use", R.open, P.one, "sk-aid", P.two, key());
    expect(await hp(P.two)).toBeGreaterThan(before);
  });

  it("Y187: 다른 방의 전투에서 쓰러진 캐릭터의 부활 버튼 = 그 전투가 끝난 뒤에(본인 · GM 모두) · 끝나면 됨", async () => {
    await fight();
    // 두울이 쓰러져요(다른 까닭으로 사망 → 볼 때 계산이 전투에서 빼요 · 세엣이 이어 가요)
    await setHp(P.two, 0);
    await sql`update app.w_characters set body = 'dead' where id = ${P.two}`;
    await good("member1", "w_tick", R.gm, key());
    expect(await waitOf(R.gm)).toMatchObject({ t: "battle", out: { [P.two]: "dead" } });
    // 모두 방에는 전투가 없어요 — 거기서 누르는 부활 버튼(전에는 살아나서 전투에 다시 들어갔어요)
    await no(() => call("co2", "w_revive", R.open, P.two, "self", key()), stop("revive_busy"), "본인");
    await no(() => call("member1", "w_revive", R.open, P.two, "gm", key()), stop("revive_busy"), "GM");
    await no(() => call("co2", "w_revive", R.gm, P.two, "self", key()), stop("revive_busy"), "전투 중인 방(전부터 막힘)");
    expect(await body(P.two)).toBe("dead");
    // 남은 사람(세엣)은 이어서 싸워요
    expect(await act("world_only", P.dead, HIT, R.gm)).toMatchObject({ ok: true });
    // 전투가 끝나면 어느 방에서든 돼요
    await good("member1", "w_run_end", R.gm, key());
    await good("co2", "w_revive", R.open, P.two, "self", key());
    expect(await body(P.two)).toBe("ok");
    expect(await hp(P.two)).toBe(50);
    expect((await texts("co", R.open)).some((t) => t.includes("부활"))).toBe(true);
  });
});
