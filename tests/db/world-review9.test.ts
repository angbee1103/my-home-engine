import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { _setHashCostForTests } from "@/lib/server/password";
import { _setStorageForTests } from "@/lib/server/storage";
import type { CombatSet, HealSet } from "@/lib/world/battleSet";
import type { CharRules } from "@/lib/world/rules";
import { SHEET } from "../access/sheet";
import type { Person } from "../access/types";
import { seedPlay } from "../seed/playSeed";
import { SEED_HASH_LOGN, delegatesOf } from "../seed/seedDb";
import { addItem, seedState } from "../seed/stateSeed";
import { W, clearWorlds, seedWorlds } from "../seed/worldSeed";
import { gainEntry } from "../world/fuzz/gmEdits";
import { browserKit, restoreDb, snapshotDb, type Browser, type LOGIN, type Snap } from "./browser";
import { connect } from "./helpers";
import { memoryStore } from "./memStore";

/**
 * 9단계(GM 화면) 뒤 짧은 검토에서 찾아 고친 것의 고정 시험(프로젝트 문서 design/D11-review-9 3장) — 진짜 문 위에서.
 *
 * 뿌리는 하나예요: **주스탯 · 특성은 캐릭터가 없는 동안(준비하는 동안) 지울 수 있는데, 세계 설정의 다른 칸(회복 · 전투의 스탯)이 그 번호를 그대로 들고 있어요.**
 * 놀 때는 "없어진 스탯이면 첫 주스탯"으로 셈해서 괜찮지만, 저장하는 문은 그 칸 묶음을 고칠 때마다 **안 고친 칸의 옛 번호까지** 이 세계의 스탯인지 봐서 거절했어요.
 * 자료: 세계 W.guest(GM = 멤버 1)에서 캐릭터를 모두 없앤 것(준비하는 세계처럼 — 스탯을 지울 수 있어요).
 */
const sql = connect(8);
_setHashCostForTests(SEED_HASH_LOGN);
const { Browser } = browserKit(sql);
let seq = 0;
const key = () => `t-rv9${String(++seq).padStart(16, "0")}`;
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
type Ans = { ok: boolean; data?: unknown; error?: string; reason?: string; fields?: string[] };
const call = async (who: Person, door: string, ...args: unknown[]) => (await (await as(who)).call(door, ...args)).body as Ans;
type Side = { rules: CharRules; combatSet: CombatSet; healSet: HealSet; sys: Record<string, boolean> };
const side = async (): Promise<Side> => ((await call("member1", "w_get", W.guest)).data as { gm_side: Side }).gm_side;
/** 세계 설정의 칸들을 저장 — { 칸: 새 값 }(내가 본 값은 지금 값으로) */
async function save(patch: Record<string, unknown>): Promise<Ans> {
  const s = await side();
  const now = { ...s.rules, ...s } as Record<string, unknown>;
  return call("member1", "w_save", W.guest, Object.fromEntries(Object.entries(patch).map(([k, to]) => [k, { from: now[k], to }])), key());
}
const saved = { ok: true, data: { saved: true } };

beforeAll(async () => {
  snap = await snapshotDb(sql);
  _setStorageForTests(memoryStore());
});
afterAll(async () => {
  await clearWorlds(sql);
  await restoreDb(sql, snap);
  await sql.end();
});
beforeEach(async () => {
  await restoreDb(sql, snap);
  browsers = new Map();
  await sql`update app.home_private set delegates = ${sql.json(delegatesOf("all"))}`;
  await sql`delete from app.rate_counters`;
  await seedWorlds(sql);
  await seedPlay(sql);
  await seedState(sql);
  await sql`delete from app.w_characters where world_id = ${W.guest}`;
});

describe("정답지 — 9단계 뒤 검토(W9-6)", () => {
  it("이번 줄은 이 파일이 해 봐요", () => expect(SHEET.filter((l) => l.since === "W9-6").map((l) => l.id).sort()).toEqual(["R64", "Y213", "Y214"]));
});

describe("Y213: 지운 스탯을 들고 있는 회복 · 전투 설정(9단계 뒤 검토)", () => {
  /** 회복 스탯의 처음 값(지능 — s4)을 지워요 */
  async function dropS4(): Promise<CharRules["stats"]> {
    const { rules } = await side();
    expect(rules.stats.map((x) => x.id)).toContain("s4");
    const stats = rules.stats.filter((x) => x.id !== "s4");
    expect(await save({ stats, total: Math.min(rules.total, stats.length * 10) })).toEqual(saved);
    return stats;
  }
  it("회복 스탯으로 고른 주스탯을 지운 뒤에도 회복 설정을 고칠 수 있어요 — 꺼 둔 상태(화면에 칸이 안 나와요)의 옛 번호가 저장을 막지 않아요", async () => {
    await dropS4();
    const h = (await side()).healSet;
    expect([h.hp.stat, h.pol.stat, h.men.stat]).toEqual(["s4", "s4", "s4"]);
    // 체력의 "누가"만 바꿔요 — 오염도 · 정신력은 꺼 둔 상태라 화면에 스탯을 고를 칸이 없어요
    expect(await save({ healSet: { ...h, hp: { ...h.hp, who: "pair" } } })).toEqual(saved);
    expect((await side()).healSet.hp).toMatchObject({ who: "pair", stat: "s4" });
    // 단계 주사위만 바꿔도
    const h2 = (await side()).healSet;
    expect(await save({ healSet: { ...h2, hp: { ...h2.hp, dice: ["1D6"] } } })).toEqual(saved);
  });
  it("새로 고르는 스탯은 여전히 이 세계의 것만 — 없는 번호 · 지운 번호로 바꾸는 것은 거절", async () => {
    const stats = await dropS4();
    const h = (await side()).healSet;
    expect(await save({ healSet: { ...h, hp: { ...h.hp, stat: "s-none" } } })).toMatchObject({ ok: false, error: "invalid" });
    // 있는 스탯으로 바꾸는 것은 되고, 그 뒤에 지운 번호로 되돌리는 것은 안 돼요
    expect(await save({ healSet: { ...h, hp: { ...h.hp, stat: stats[0]!.id } } })).toEqual(saved);
    const h2 = (await side()).healSet;
    expect(await save({ healSet: { ...h2, hp: { ...h2.hp, stat: "s4" } } })).toMatchObject({ ok: false, error: "invalid" });
    expect((await side()).healSet.hp.stat).toBe(stats[0]!.id);
  });
  it("전투의 공격 스탯으로 고른 주스탯을 지운 뒤에도 전투 설정의 다른 칸을 고칠 수 있어요 · 새로 고르는 것은 이 세계의 것만", async () => {
    const c = (await side()).combatSet;
    expect(await save({ combatSet: { ...c, atk: "s4", flee: "s4" } })).toEqual(saved);
    await dropS4();
    const c2 = (await side()).combatSet;
    expect(c2).toMatchObject({ atk: "s4", flee: "s4" });
    expect(await save({ combatSet: { ...c2, turn: c2.turn === 1 ? 2 : 1 } })).toEqual(saved);
    const c3 = (await side()).combatSet;
    expect(await save({ combatSet: { ...c3, def: "s4" } })).toMatchObject({ ok: false, error: "invalid" });
    expect(await save({ combatSet: { ...c3, def: "s-none" } })).toMatchObject({ ok: false, error: "invalid" });
    expect(await save({ combatSet: { ...c3, atk: "", flee: "" } })).toEqual(saved);
  });
  it("스탯을 지우는 저장과 그 스탯을 고르는 저장을 한 번에 보내면 거절(전과 같아요)", async () => {
    const { rules, healSet: h } = await side();
    const stats = rules.stats.filter((x) => x.id !== "s3");
    expect(await save({ stats, total: Math.min(rules.total, stats.length * 10), healSet: { ...h, hp: { ...h.hp, stat: "s3" } } })).toMatchObject({ ok: false, error: "invalid" });
    expect((await side()).rules.stats.map((x) => x.id)).toContain("s3");
  });
});

describe("Y214: 정신력 상태와 〈정신력 · 광기〉 시스템(9단계 뒤 검토)", () => {
  const menOn = async (on: boolean) => { const { rules } = await side(); return { ...rules.bars, men: { ...rules.bars.men, on } }; };
  it("그 시스템을 켠 채 정신력 상태만 끄는 저장은 거절 · 둘을 같이 끄면 돼요 · 다시 켜려면 정신력부터", async () => {
    expect(await save({ bars: await menOn(true) })).toEqual(saved);
    expect(await save({ sys: { ...(await side()).sys, madness: true } })).toEqual(saved);
    expect(await save({ bars: await menOn(false) })).toMatchObject({ ok: false, error: "invalid", fields: ["bars"] });
    expect((await side()).rules.bars.men.on).toBe(true);
    // 화면이 보내는 모양 — 상태와 시스템을 같이
    expect(await save({ bars: await menOn(false), sys: { ...(await side()).sys, madness: false } })).toEqual(saved);
    expect(await side()).toMatchObject({ sys: { madness: false }, rules: { bars: { men: { on: false } } } });
    expect(await save({ sys: { ...(await side()).sys, madness: true } })).toMatchObject({ ok: false, error: "invalid", fields: ["sys"] });
  });
  it("전에 그렇게 저장된 세계(시스템 켬 · 정신력 끔)는 다른 칸을 그대로 고칠 수 있어요", async () => {
    const [p] = await sql`select rules from app.w_world_private where world_id = ${W.guest}`;
    const r = (p!.rules ?? {}) as Record<string, unknown>;
    await sql`update app.w_world_private set rules = ${sql.json({ ...r, sys: { ...((r.sys as object | undefined) ?? {}), madness: true } } as never)} where world_id = ${W.guest}`;
    const s = await side();
    expect([s.sys.madness, s.rules.bars.men.on]).toEqual([true, false]);
    expect(await save({ bars: { ...s.rules.bars, hp: { ...s.rules.bars.hp, n: "생명" } } })).toEqual(saved);
    expect(await save({ sys: { ...s.sys, vote: !s.sys.vote } })).toEqual(saved);
    expect(await save({ sys: { ...(await side()).sys, madness: false } })).toEqual(saved);
  });
});

describe("R64: 서로 다른 화면의 두 GM — 새로 쓰게 하는 저장과 지우기가 겹침(9단계 뒤 검토)", () => {
  /** 그 번호가 세계의 자료(세계 설정 · 목록 · 진입 · 장소)에 적혀 있는 곳 */
  async function mentions(id: string): Promise<string[]> {
    const q = `"${id}"`;
    const rows = await sql`
      select 'set' as at from app.w_world_private where world_id = ${W.guest} and position(${q} in rules::text) > 0
      union all select 'list' from app.w_list_items where world_id = ${W.guest} and id <> ${id} and position(${q} in data::text) > 0
      union all select 'entry' from app.w_entries where world_id = ${W.guest} and position(${q} in data::text) > 0
      union all select 'place' from app.w_places where world_id = ${W.guest} and position(${q} in data::text) > 0`;
    return rows.map((x) => x.at as string);
  }
  const isSaved = (a: Ans) => a.ok === true && (a.data as { saved?: boolean }).saved === true;
  const del = async (id: string) => {
    const [r] = await sql`select id, kind, name, data, draft, hidden, rev from app.w_list_items where id = ${id}`;
    return { items: [{ id, kind: "item", n: r!.name, d: r!.data, rev: Number(r!.rev), draft: false, hidden: false, del: true }], cfg: {} };
  };
  /** 쓰게 하는 저장(make)과 그 아이템을 지우는 저장을 같은 순간에 — 둘 다 되면 안 되고 · 없는 것을 가리키는 칸이 안 남아요 */
  async function race(n: number, make: (item: string) => Promise<Ans>): Promise<void> {
    const wins = { made: 0, del: 0 };
    for (let i = 0; i < n; i++) {
      const id = `it-r9-${i}`;
      await addItem(sql, id, `겹침 ${i}`, { cat: "c1" });
      const gone = await del(id);
      const [a, b] = await Promise.all([make(id), call("member2", "w_list_save", W.guest, gone, key())]);
      for (const x of [a, b]) expect(x.error, JSON.stringify(x)).not.toBe("server");
      expect(isSaved(a) && isSaved(b), `둘 다 저장됨 — ${JSON.stringify([a, b])}`).toBe(false);
      expect(isSaved(a) || isSaved(b), `둘 다 안 됨 — ${JSON.stringify([a, b])}`).toBe(true);
      const there = (await sql`select 1 from app.w_list_items where id = ${id}`).length > 0;
      expect(there).toBe(isSaved(a));
      if (!there) expect(await mentions(id), `지운 것을 가리키는 곳 — ${i}`).toEqual([]);
      else expect((await mentions(id)).length).toBeGreaterThan(0);
      wins[isSaved(a) ? "made" : "del"]++;
    }
    expect(wins.made + wins.del).toBe(n);
  }
  it("세계 설정의 시작 아이템에 넣는 저장 ↔ 목록 관리에서 그 아이템을 지우는 저장", async () => {
    await race(8, async (item) => {
      const { rules } = await side();
      return call("member1", "w_save", W.guest, { items: { from: rules.items, to: [...rules.items.filter((x) => x.item !== item), { item, n: 1 }].slice(-6) } }, key());
    });
  });
  it("블록 편집기의 새 진입([얻기])이 쓰게 하는 저장 ↔ 목록 관리에서 그 아이템을 지우는 저장", async () => {
    let n = 0;
    await race(8, (item) => call("member1", "w_block_save", W.guest, { items: [gainEntry(`r9x${++n}`, item)] }, key()));
  });
  it("목록의 다른 항목(레시피의 재료)이 쓰게 하는 저장 ↔ 그 아이템을 지우는 저장", async () => {
    let n = 0;
    await race(8, (item) => call("member1", "w_list_save", W.guest, { items: [{ id: `tmp-r9rc${++n}`, kind: "recipe", rev: 0, n: `겹침 레시피 ${n}`, d: { know: "start", gm: "none", res: item, mats: [{ i: item, c: 1 }] }, draft: false, hidden: false }], cfg: {} }, key()));
  });
});
