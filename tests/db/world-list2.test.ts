import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { _setHashCostForTests } from "@/lib/server/password";
import { _setStorageForTests } from "@/lib/server/storage";
import type { ListKind } from "@/lib/world/keys";
import { ctxOf, newData } from "@/lib/world/lists/check";
import { KIND_ORDER } from "@/lib/world/lists/kinds";
import type { ListBase, Raw } from "@/lib/world/lists/spec";
import type { ListOpen, ListPut, ListRows, ListSaved, ListUses } from "@/lib/world/lists/types";
import type { MpcDone, MpcView, MsgPage } from "@/lib/world/types";
import { SHEET } from "../access/sheet";
import { type Person } from "../access/types";
import { tempPic } from "../seed/charSeed";
import { PERSON_ID } from "../seed/people";
import { P, R, seedPlay } from "../seed/playSeed";
import { SEED_HASH_LOGN, delegatesOf } from "../seed/seedDb";
import { B, I, addItem, eff, seedState } from "../seed/stateSeed";
import { W, clearWorlds, seedWorlds } from "../seed/worldSeed";
import { browserKit, restoreDb, snapshotDb, type Browser, type LOGIN, type Snap } from "./browser";
import { asReader, connect } from "./helpers";
import { memoryStore } from "./memStore";

/**
 * 정답지 + 진짜 문 — 세계형 W9-②-나 "나머지 열세 목록 · 그림 읽기 규칙(0051) · 탐색 표"(D11-W9-2 14장).
 * 세계는 W.guest(GM = 멤버 1 · 공동 GM = 멤버 2 · 손님도 구경) · 참여자: 하나(co) · 두울(co2).
 */
const sql = connect(12);
_setHashCostForTests(SEED_HASH_LOGN);
const { Browser } = browserKit(sql);
let seq = 0;
const key = () => `t-list2-${String(++seq).padStart(15, "0")}`;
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
const line = (n: string) => SHEET.find((l) => l.id === n)!;
const peopleOf = (n: string): Person[] => (Array.isArray(line(n).who) ? (line(n).who as Person[]) : [line(n).who as Person]);
const id = (who: Person) => PERSON_ID[who]!;
/** 그 사람으로 내려가서 파일 표를 직접 — 읽기 규칙 그대로 */
const inner = async (who: Person, q: string) => {
  const got = await asReader(sql, PERSON_ID[who], (tx) => tx.unsafe(q));
  return got.kind === "rows" ? (got.rows as Record<string, unknown>[]) : [];
};
const files = async (who: Person): Promise<string[]> => ((await inner(who, "select id from app.files where state = 'w_mat' order by id")) as { id: string }[]).map((r) => r.id);

const base = () => good<ListBase>("member1", "w_list_base", W.guest);
const rows = (kind: ListKind, o: object = {}) => good<ListRows>("member1", "w_list_rows", W.guest, { kind, q: "", flt: "all", cat: "", page: 1, per: 8, ...o });
const open = async (item: string) => (await good<ListOpen | null>("member1", "w_list_open", W.guest, item))!;
const save = (items: unknown[], cfg: object = {}, who: Person = "member1") => call(who, "w_list_save", W.guest, { items, cfg }, key());
const must = async (items: unknown[], cfg: object = {}): Promise<Record<string, string>> => {
  const r = await save(items, cfg);
  expect(r, JSON.stringify(r)).toMatchObject({ ok: true, data: { saved: true } });
  return (r.data as { ids: Record<string, string> }).ids;
};
let n = 0;
async function fresh(kind: ListKind, name: string, d: Raw = {}, o: Partial<ListPut> = {}): Promise<ListPut> {
  return { id: `tmp-t${String(++n).padStart(5, "0")}`, kind, rev: 0, n: name, d: { ...newData(kind, ctxOf(await base())), ...d }, draft: false, hidden: false, ...o };
}
const data = async (item: string) => (await sql`select data from app.w_list_items where id = ${item}`)[0]?.data as Raw | undefined;
const problems = (r: { ok: boolean; data?: unknown }) => (r.data as Extract<ListSaved, { saved: false }> | undefined)?.problems ?? [];
const setRules = (o: Raw) => sql`update app.w_world_private set rules = rules || ${sql.json(o as never)} where world_id = ${W.guest}`;
const ALL = ["battle", "craft", "explore", "gacha", "quest", "growth", "bond", "farm", "base", "endings", "pet", "shop", "letter", "storage", "gauge", "ailment", "map"];
let ord = 0;
async function addEntry(entry: string, name: string, blocks: unknown[]): Promise<void> {
  await sql`insert into app.w_entries (id, world_id, place_id, name, kind, ord, data) values (${entry}, ${W.guest}, null, ${name}, 'act', ${++ord}, ${sql.json({ blocks } as never)})`;
}
const press = (who: Person, entry: string, char: string, room: string = R.open) => good(who, "w_press", room, entry, char, key());
const item = (x: string, kind: ListKind, name: string, d: Raw, hidden = false) => sql`insert into app.w_list_items (id, world_id, kind, name, name_key, hidden, data) values (${x}, ${W.guest}, ${kind}, ${name}, ${name.toLowerCase()}, ${hidden}, ${sql.json(d as never)})`;
const pic = (x: string, ref: string) => sql`insert into app.files (id, owner_id, state, world_id, w_ref, type, bytes, w, h, name, variants) values (${x}, null, 'w_mat', ${W.guest}, ${ref}, 'image/png', 100, 10, 10, '그림', ${["orig", "view", "thumb"]})`;

beforeAll(async () => {
  snap = await snapshotDb(sql);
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
  await setRules({ sys: Object.fromEntries(ALL.map((k) => [k, true])), skill: true, craftOn: true, craftN: ["보통", "좋음"], craftHow: "prob", craft: [60, 40], craftSc: [0, 5] });
});
afterAll(async () => {
  await clearWorlds(sql);
  await restoreDb(sql, snap);
  await sql.end();
});

const HP3 = [{ sign: 1, kind: "num", v: 3 }];
/** 그림이 하나씩 붙은 것들 — 아직 아무도 안 만났어요 */
async function seedPics(): Promise<void> {
  await item("en-x", "enemy", "CANARY 적", { pic: "fx-en", hp: 5, atk: HP3, atkN: 1 });
  await item("tk-x", "tracker", "CANARY 추적자", { pic: "fx-tk", inT: "온다", when: "enter", pct: 1, deal: "run", rv: 99, fDmg: HP3 });
  await item("mp-x", "mpc", "상인", { pm: "many", pic: "fx-mp", faces: [{ n: "웃음", p: "fx-face" }, { n: "화남", p: "fx-face2" }], cShop: true, lines: [{ w: "always", t: "어서 와" }] });
  await item("ed-x", "ending", "탈출", { pic: "fx-ed", body: "문이 열렸다" });
  await item("pt-x", "pet", "고양이", { pic: "fx-pt", hp: 10, role: "none", stages: [{ n: "새끼", a: 0, p: "fx-pt0" }, { n: "다 큼", a: 50, p: "fx-pt1" }] });
  await item("fm-x", "farm", "버섯", { pic: "fx-fm", seed: I.herb, stages: [{ n: "싹", h: 1, p: "fx-fm0" }], yield: [{ i: I.herb, a: 1, b: 1, w: 1 }] });
  await item("fc-x", "facility", "부엌", { pic: "fx-fc", maxLv: 1, levels: [{ coin: 0, items: [], eff: [] }] });
  await item("fc-far", "facility", "망루", { pic: "fx-fcfar", maxLv: 1, camps: ["pl-far"], levels: [] });
  await item("fc-hid", "facility", "숨긴 시설", { pic: "fx-fchid", maxLv: 1, levels: [] }, true);
  for (const [f, ref] of [["fx-en", "en-x"], ["fx-tk", "tk-x"], ["fx-mp", "mp-x"], ["fx-face", "mp-x"], ["fx-face2", "mp-x"], ["fx-ed", "ed-x"], ["fx-pt", "pt-x"], ["fx-pt0", "pt-x"], ["fx-pt1", "pt-x"], ["fx-fm", "fm-x"], ["fx-fm0", "fm-x"], ["fx-fc", "fc-x"], ["fx-fcfar", "fc-far"], ["fx-fchid", "fc-hid"]] as const) await pic(f, ref);
}
const fx = async (who: Person) => (await files(who)).filter((f) => f.startsWith("fx-"));
const ALLFX = ["fx-ed", "fx-en", "fx-face", "fx-face2", "fx-fc", "fx-fcfar", "fx-fchid", "fx-fm", "fx-fm0", "fx-mp", "fx-pt", "fx-pt0", "fx-pt1", "fx-tk"];

const PROBES: Record<string, () => Promise<void>> = {
  Y194: async () => {
    await seedPics();
    for (const who of peopleOf("Y194")) {
      expect(await fx(who), who).toEqual([]);
      for (const f of ["fx-en", "fx-ed", "fx-pt"]) expect(await call(who, "file_url", f), `${who} ${f}`).toEqual(await call(who, "file_url", "no-such"));
    }
    for (const who of ["member1", "member2"] as const) expect(await fx(who), `${who} — GM 쪽은 모두`).toEqual(ALLFX);

    // 만난 것만 — 방 전체 카드는 그 방을 읽는 사람 모두(구경하는 손님까지)
    await addEntry("e-fight", "싸운다", [{ id: "b1", t: "battle", v: { foes: [{ n: "en-x", c: 1 }] } }]);
    await press("co", "e-fight", P.one);
    expect([await fx("co"), await fx("co2"), await fx("guest"), await fx("pending")]).toEqual([["fx-en"], ["fx-en"], ["fx-en"], ["fx-en"]]);
    // 멤버만 보는 방의 엔딩은 그 방 사람만
    await sql`delete from app.w_runs`;
    await addEntry("e-end", "끝난다", [{ id: "e1", t: "ending", v: { name: "ed-x", to: "presser" } }]);
    await press("co", "e-end", P.one, R.duo);
    expect([await fx("co"), await fx("co2"), await fx("guest")]).toEqual([["fx-ed", "fx-en"], ["fx-en"], ["fx-en"]]);
    // 귓속말로 한 MPC의 말 — 고른 표정만 · 받은 사람만. 창 카드가 뜨면 그 방 사람에게 기본 그림까지
    await addEntry("e-talk", "말을 건다", [{ id: "t1", t: "text", v: { who: "mpc", mpc: "mp-x", face: "웃음", to: "presser", body: [{ t: "쉿" }] } }]);
    await press("co2", "e-talk", P.two);
    expect([(await fx("co2")).includes("fx-face"), (await fx("co2")).includes("fx-mp"), (await fx("co")).includes("fx-face"), (await fx("guest")).includes("fx-face")]).toEqual([true, false, false, false]);
    await addEntry("e-shop", "상점을 연다", [{ id: "s1", t: "shop", v: { shop: "mp-x", tab: "buy" } }]);
    await press("co", "e-shop", P.one);
    expect([(await fx("guest")).includes("fx-mp"), (await fx("guest")).includes("fx-face2")]).toEqual([true, false]);
    // 지운 줄의 그림은 다시 닫혀요
    await sql`update app.w_messages set deleted_at = now(), deleted_kind = 'gm', body = '', card = null where kind = 'battle'`;
    expect(await fx("guest")).toEqual(["fx-mp"]);

    // 내 캐릭터의 것 — 펫은 자란 단계까지 · 심은 것 · 있는 베이스캠프에 지을 수 있는 시설
    await sql`insert into app.w_pets (id, world_id, character_id, pet_id, hp, grow) values ('pet-1', ${W.guest}, ${P.two}, 'pt-x', 5, 10)`;
    await sql`insert into app.w_farm_slots (id, world_id, character_id, kind, slot, farm_id, from_at, ends_at) values ('fs-1', ${W.guest}, ${P.two}, 'crop', 0, 'fm-x', now(), now())`;
    const mine = async (who: Person) => (await fx(who)).filter((f) => /^fx-(pt|fm|fc)/.test(f));
    expect([await mine("co2"), await mine("co"), await mine("guest")]).toEqual([["fx-fm", "fx-fm0", "fx-pt", "fx-pt0"], [], []]);
    await sql`update app.w_pets set grow = 50`;
    expect(await mine("co2")).toContain("fx-pt1");
    await sql`insert into app.w_places (id, world_id, name, kind) values ('pl-camp', ${W.guest}, '쉼터', 'camp'), ('pl-far', ${W.guest}, '망루터', 'camp')`;
    await sql`update app.w_rooms set place_id = 'pl-camp' where id = ${R.duo}`;
    expect([await mine("co"), (await mine("co2")).includes("fx-fc"), await mine("guest")]).toEqual([["fx-fc"], false, []]);
  },
  Y195: async () => {
    await addItem(sql, "i-found", "도토리", { cat: "c3" });
    await addItem(sql, "i-not", "CANARY-FOUND-NOT 금화", { cat: "c3" });
    const row = (ref: string, w: number) => ({ kind: "item", ref, min: 2, max: 2, w });
    await item("ex-x", "explore", "CANARY-EX 숲", { byTz: false, rows: [row("i-found", 1000)], rowsT: [[row("i-not", 1)]] });
    await item("ex-hid", "explore", "CANARY-EX 숨긴 표", { rows: [row("i-found", 1)] }, true);
    await item("ex-none", "explore", "CANARY-EX 빈 표", { rows: [] });
    const gain = (b: string, name: string) => ({ id: b, t: "gain", v: { kind: "explore", name, cnt: "2", to: "presser" } });
    await addEntry("e-find", "뒤진다", [gain("g1", "ex-x"), gain("g2", "ex-hid"), gain("g3", "ex-none"), gain("g4", "ex-nope")]);
    await press("co", "e-find", P.one);
    expect((await sql`select n from app.w_inventory where character_id = ${P.one} and item_id = 'i-found'`)[0]!.n).toBe(4);
    for (const who of peopleOf("Y195")) {
      const seen = JSON.stringify(await good<MsgPage>(who, "w_msgs", R.open, null));
      expect(seen, who).toContain("도토리 4개");
      for (const w of line("Y195").leak!) expect(seen, `${who} ${w}`).not.toContain(w);
      expect(seen, `${who} — 비율`).not.toMatch(/"w":|1000|탐색 표/);
    }
    const gm = JSON.stringify(await good<MsgPage>("member1", "w_msgs", R.open, null));
    expect([gm.split("목록에 없는 탐색 표").length - 1, gm.includes("CANARY-EX 빈 표")]).toEqual([2, true]);
    // 목록을 여는 문은 참여자에게 닫혀 있어요
    for (const who of peopleOf("Y195")) expect((await call(who, "w_list_open", W.guest, "ex-x")).ok, who).toBe(false);
  },
};
describe("정답지 — 나머지 목록 · 그림 · 탐색 표(W9-②-나)", () => {
  for (const [x, probe] of Object.entries(PROBES)) it(`${x} — ${line(x)?.say}`, probe);
  it("정답지의 이번 줄을 모두 해 봐요", () => expect(SHEET.filter((l) => l.since === "W9-2b").map((l) => l.id).sort()).toEqual(Object.keys(PROBES).sort()));
});

describe("나머지 열세 목록의 문", () => {
  /** 서로 가리키는 열셋을 한 번에 */
  async function thirteen() {
    const it1 = await fresh("item", "밀가루");
    const seed = await fresh("item", "버섯 씨앗");
    const enemy = await fresh("enemy", "그림자", { drops: [{ kind: "item", ref: it1.id, min: 1, max: 2, pct: 50 }, { kind: "cat", ref: "c2", min: 1, max: 1, pct: 10 }, { kind: "coin", ref: "", min: 1, max: 9000, pct: 100 }], weak: [{ x: "cat:c2", m: 1.5 }] });
    const fac = await fresh("facility", "부엌", { maxLv: 2, levels: [{ coin: 5, items: [{ i: it1.id, c: 1 }], eff: [] }, { coin: 10, items: [], eff: [eff("stat", 1, { pick: "s1", dur: "always" })] }] });
    const train = await fresh("training", "단련", { stat: "s1", item: it1.id, itemN: 2 });
    const mpc = await fresh("mpc", "상인", { cShop: true, cEdu: true, loveOn: true, stages: [{ id: "s1", n: "단골", a: 10 }], sell: [{ i: it1.id, p: 3, k: "inf", n: 1 }], edu: [{ t: train.id, s: "s1" }], lines: [{ w: "st:s1", t: "왔구나" }] });
    const recipe = await fresh("recipe", "만두", { g0: it1.id, mats: [{ i: it1.id, c: 2 }], where: "fac", fac: fac.id });
    const list = [
      it1, seed, enemy, fac, train, mpc, recipe,
      await fresh("explore", "숲", { rows: [{ kind: "item", ref: it1.id, min: 1, max: 3, w: 5 }, { kind: "cat", ref: "c3", min: 1, max: 1, w: 2 }] }),
      await fresh("gacha", "상자", { rows: [{ i: it1.id, c: 1, w: 10 }] }),
      await fresh("tracker", "그것", { inT: "긁는 소리", deal: "fight", foe: enemy.id }),
      await fresh("quest", "배달", { from: "mpc", mpc: mpc.id, goals: [{ k: "kill", x: enemy.id, c: 2, t: "" }], rewL: [{ m: mpc.id, v: 5 }], rewE: [eff("learn_recipe", 0, { parts: [], pick: recipe.id })] }),
      await fresh("bond_stage", "공명", { at: 30 }),
      await fresh("pet", "고양이", { feeds: [{ item: it1.id, hp: 1, grow: 1 }] }),
      await fresh("farm", "버섯", { seed: seed.id, stages: [{ n: "싹", h: 0.5, t: "", p: null }], yield: [{ i: it1.id, a: 1, b: 2, w: 1 }] }),
      await fresh("ending", "탈출", { body: "끝" }),
    ];
    const ids = await must(list);
    return { list, ids, at: (name: string) => ids[list.find((x) => x.n === name)!.id]! };
  }
  it("열셋을 한 번에 — 임시 번호가 어느 칸에 있어도 새 번호로 · 목록에 보이고 · 고칠 것 0 · 찾기", async () => {
    const { list, ids, at } = await thirteen();
    expect(Object.keys(ids).length).toBe(list.length);
    const all = JSON.stringify(await sql`select data from app.w_list_items where id = any(${Object.values(ids)})`);
    expect(all).not.toContain("tmp-");
    expect(await data(at("그림자"))).toMatchObject({ drops: [{ kind: "item", ref: at("밀가루") }, { kind: "cat", ref: "c2" }, { kind: "coin", ref: "" }] });
    expect(((await data(at("배달")))!.rewE as Raw[])[0]!.pick).toBe(at("만두"));
    for (const k of KIND_ORDER.flatMap((g) => g.kinds)) expect((await rows(k, { flt: "bad" })).rows, k).toEqual([]);
    expect((await rows("tracker", { q: "긁는" })).rows.map((r) => r.n)).toEqual(["그것"]);
    // 이름표에는 장소의 종류 · 등급마다 효과가 다른 아이템인지까지
    await sql`insert into app.w_places (id, world_id, name, kind) values ('pl-c', ${W.guest}, '쉼터', 'camp')`;
    expect((await base()).places).toContainEqual({ id: "pl-c", n: "쉼터", k: "c" });
    // 등급마다 효과가 따로인 것만 표시가 붙어요 — 목록 관리로 저장한 보통 아이템은 "이 레시피만 따로"의 결과로 쓸 수 있어요
    await item("it-g", "item", "등급 만두", { effG: [[], []] });
    const flag = new Map((await base()).names.item!.map((r) => [r[0], (r[2] & 4) > 0]));
    expect([flag.get(at("밀가루")), flag.get("it-g")]).toEqual([false, true]);
    const own = (i: string) => ({ gm: "own", own: [{ n: "묽음", p: 50, i: at("밀가루") }, { n: "진함", p: 50, i }], mats: [{ i: at("밀가루"), c: 1 }] });
    await must([await fresh("recipe", "수프", own(at("밀가루")))]);
    expect(problems(await save([await fresh("recipe", "이상한 수프", own("it-g"))]))).toMatchObject([{ k: "own" }]);
  });
  it("지우기 — 다른 목록이 쓰는 것 · 캐릭터가 가졌거나 진행하는 것 · 지금 도는 흐름이 쓰는 것은 막아요(숨기기는 돼요)", async () => {
    const { at } = await thirteen();
    const no = async (name: string) => expect(await save([{ ...(await open(at(name))), del: true }]), name).toEqual({ ok: false, error: "invalid", fields: [`used:${at(name)}`] });
    for (const name of ["밀가루", "그림자", "부엌", "단련", "상인", "만두"]) await no(name);
    const w = W.guest;
    await sql`insert into app.w_pets (id, world_id, character_id, pet_id, hp) values ('pet-1', ${w}, ${P.two}, ${at("고양이")}, 5)`;
    await sql`insert into app.w_quests (world_id, character_id, quest_id, st) values (${w}, ${P.one}, ${at("배달")}, 'done')`;
    await sql`insert into app.w_endings (world_id, character_id, ending_id) values (${w}, ${P.one}, ${at("탈출")})`;
    await sql`insert into app.w_gacha_pity (world_id, character_id, table_id, n) values (${w}, ${P.one}, ${at("상자")}, 3)`;
    await sql`insert into app.w_farm_slots (id, world_id, character_id, kind, slot, farm_id, from_at, ends_at) values ('fs-1', ${w}, ${P.two}, 'crop', 0, ${at("버섯")}, now(), now())`;
    for (const name of ["고양이", "배달", "탈출", "상자", "버섯"]) {
      await no(name);
      expect((await good<ListUses>("member1", "w_list_uses", w, at(name))).held, name).toBe(1);
    }
    // 지우기를 누른 자리에서 알려 주려고 — 목록 설정의 한 줄도 물어볼 수 있어요
    expect(await good<ListUses>("member1", "w_list_uses", w, "cats:c2")).toMatchObject({ held: 0, run: 0 });
    expect((await good<ListUses>("member1", "w_list_uses", w, "cats:c2")).refs.map((r) => r.n)).toContain("그림자");
    // 전투 중인 적 — 쓰던 추적자 · 퀘스트를 치워도 흐름이 끝날 때까지는 못 지워요
    const foe = Object.values(await must([await fresh("enemy", "문지기", { hp: 999 })]))[0]!;
    await addEntry("e-fight", "싸운다", [{ id: "b1", t: "battle", v: { foes: [{ n: foe, c: 1 }] } }]);
    await press("co", "e-fight", P.one);
    await sql`delete from app.w_entries where id = 'e-fight'`;
    expect(await good<ListUses>("member1", "w_list_uses", w, foe)).toMatchObject({ n: 0, held: 0, run: 1 });
    expect((await save([{ ...(await open(foe)), del: true }])).ok).toBe(false);
    await must([{ ...(await open(foe)), hidden: true }, { ...(await open(at("탈출"))), hidden: true }]);
    await sql`delete from app.w_runs`;
    await must([{ ...(await open(foe)), del: true }, { ...(await open(at("숲"))), del: true }, { ...(await open(at("공명"))), del: true }]);
  });
  it("그림 여러 장 — 단계 · 표정마다 붙고 · 빼면 지워지고 · 남의 그림과 다른 항목의 그림은 못 붙여요", async () => {
    const of = async (x: string) => (await sql`select id from app.files where state = 'w_mat' and w_ref = ${x} order by id`).map((r) => r.id);
    for (const f of ["p1", "p2", "p3"]) await tempPic(sql, `f-l2-${f}`, id("member1"));
    await tempPic(sql, "f-l2-other", id("co"));
    const pet = await fresh("pet", "고양이", { pic: "f-l2-p1", stages: [{ n: "새끼", a: 0, h: "", p: "f-l2-p2" }, { n: "다 큼", a: 5, h: "", p: "f-l2-p3" }] });
    const x = (await must([pet]))[pet.id]!;
    expect(await of(x)).toEqual(["f-l2-p1", "f-l2-p2", "f-l2-p3"]);
    const o = await open(x);
    await must([{ ...o, d: { ...o.d, stages: [(o.d.stages as Raw[])[0]] } }]);
    expect(await of(x)).toEqual(["f-l2-p1", "f-l2-p2"]);
    const mpc = (p: string) => fresh("mpc", "상인", { pm: "many", pic: null, faces: [{ n: "웃음", p }] }, { draft: true });
    expect(await save([await mpc("f-l2-p2")]), "다른 항목의 그림").toEqual({ ok: false, error: "invalid", fields: ["pic"] });
    expect(await save([await mpc("f-l2-other")]), "남이 올린 그림").toEqual({ ok: false, error: "invalid", fields: ["pic"] });
    await must([{ ...(await open(x)), del: true }]);
    expect((await sql`select 1 from app.files where id like 'f-l2-p%'`).length).toBe(0);
  });
  it("목록 설정 — 게시판 · 유대 · 쓰는 게시판과 분류는 못 지워요 · 상점 설정은 그대로 · 유대 단계는 서른까지", async () => {
    await setRules({ lists: { coin: "은화" } });
    const l = (await base()).lists;
    expect([l.boards, l.bond]).toEqual([[], { name: "유대", max: 100, upChk: 2, upBat: 3, upHeal: 2 }]);
    const boards = [{ id: "b1", n: "광장", m: "gm", c: 3, h: 24 }, { id: "b2", n: "주점", m: "rand", c: 2, h: 6 }];
    await must([], { boards: { from: [], to: boards }, bond: { from: l.bond, to: { ...l.bond, name: "각인", max: 200 } } });
    const now = (await base()).lists;
    expect([now.coin, now.boards.length, now.bond.name, now.bond.max]).toEqual(["은화", 2, "각인", 200]);
    await must([await fresh("quest", "배달", { from: "board", board: "b1", goals: [{ k: "give", x: I.band, c: 1, t: "" }] }), await fresh("explore", "숲", { rows: [{ kind: "cat", ref: "c5", min: 1, max: 1, w: 1 }] })]);
    await addEntry("e-board", "주점", [{ id: "b1", t: "board", v: { board: "b2" } }]);
    expect(await save([], { boards: { from: boards, to: [boards[1]] } })).toEqual({ ok: false, error: "invalid", fields: ["boards:b1"] });
    expect(await save([], { boards: { from: boards, to: [boards[0]] } })).toEqual({ ok: false, error: "invalid", fields: ["boards:b2"] });
    const uses = async (x: string) => (await good<ListUses>("member1", "w_list_uses", W.guest, x)).refs.map((r) => `${r.at}:${r.n}`);
    expect([await uses("boards:b1"), await uses("boards:b2"), await uses("cats:c5"), await uses("boards:없음"), await uses("boards:b9")]).toEqual([["list:배달"], ["entry:주점"], ["list:숲"], [], []]);
    expect((await call("co", "w_list_uses", W.guest, "boards:b1")).ok, "참여자에게는 닫혀 있어요").toBe(false);
    expect(await save([], { cats: { from: now.cats, to: now.cats.filter((c) => c.id !== "c5") } })).toEqual({ ok: false, error: "invalid", fields: ["cats:c5"] });
    // 걸린 퀘스트를 떼거나 지우면서 한 번에 — 돼요
    const hung = (await rows("quest")).rows.find((r) => r.n === "배달")!.id;
    await must([{ ...(await open(hung)), del: true }], { boards: { from: boards, to: [boards[1]] } });
    expect((await base()).lists.boards.map((b) => b.id)).toEqual(["b2"]);
    for (const bond of [{ ...now.bond, name: "" }, { ...now.bond, max: 5 }, { ...now.bond, upChk: 99 }]) expect((await save([], { bond: { from: now.bond, to: bond } })).data).toMatchObject({ saved: false, problems: [{ k: "bond" }] });
    const many = await Promise.all(Array.from({ length: 31 }, (_, i) => fresh("bond_stage", `단계${i}`, { at: i })));
    expect(problems(await save(many)).length).toBe(1);
    await must(many.slice(0, 30));
  });
  it("펫의 배고픔을 바꾸면 그 펫들은 지금부터 다시 세요 — 밀린 몫이 한꺼번에 안 깎여요 · 이름만 바꾸면 그대로", async () => {
    const pet = Object.values(await must([await fresh("pet", "고양이", { hp: 10 })]))[0]!;
    await sql`insert into app.w_pets (id, world_id, character_id, pet_id, hp, hung_at) values ('pet-1', ${W.guest}, ${P.two}, ${pet}, 10, '2026-01-10')`;
    const at = async () => (await sql`select hung_at, alert_at from app.w_pets where id = 'pet-1'`)[0]!;
    await must([{ ...(await open(pet)), n: "들고양이" }]);
    expect((await at()).hung_at.getUTCFullYear()).toBe(2026);
    expect((await at()).alert_at).toBeNull();
    const o = await open(pet);
    await must([{ ...o, d: { ...o.d, hunger: { when: "hour", every: 1, amt: 2 } } }]);
    const now = await at();
    expect([now.hung_at > new Date("2026-02-01"), now.alert_at > now.hung_at]).toEqual([true, true]);
    await good("co2", "w_pet", P.two, R.open);
    expect((await sql`select hp from app.w_pets where id = 'pet-1'`)[0]!.hp).toBe(10);
  });
  it("그림의 맞춤 · 대사의 표정과 반응 — 카드와 창에 실리고 · 쓴 표정만 보이고 · 좋아하는 선물이 무엇인지는 안 드러나요", async () => {
    for (const f of ["en", "mp", "yes", "no", "off"]) await tempPic(sql, `f-l4-${f}`, id("member1"));
    const fit = (shape: string, x: number) => ({ shape, crop: { zoom: 150, x, y: 50 } });
    const en = await fresh("enemy", "그림자", { pic: "f-l4-en", pic_fit: fit("wide", 0), hp: 7 });
    const mp = await fresh("mpc", "상인", {
      pm: "many", pic: "f-l4-mp", pic_fit: fit("sq", 10), faces: [{ n: "웃음", p: "f-l4-yes", p_fit: fit("sq", 90) }, { n: "찡그림", p: "f-l4-no" }, { n: "안 쓴 표정", p: "f-l4-off" }],
      cShop: true, cGift: true, loveOn: true, stages: [{ id: "s1", n: "낯섦", a: 0 }], sell: [{ i: I.band, p: 0, k: "inf", n: 1 }], likes: [{ i: I.band, v: 5 }],
      lines: [{ w: "always", t: "어서 와", face: "" }, { w: "buy", t: "CANARY-BUY 또 와", face: "웃음" }, { w: "like", t: "CANARY-LIKE 이걸 나한테", face: "웃음" }, { w: "hate", t: "CANARY-HATE 저리 치워", face: "찡그림" }],
    });
    const ids = await must([en, mp]);
    const m = ids[mp.id]!;
    expect((await files("co")).filter((f) => f.startsWith("f-l4")), "만나기 전").toEqual([]);
    await addEntry("e-go", "간다", [{ id: "s1", t: "shop", v: { shop: m, tab: "buy" } }, { id: "b1", t: "battle", v: { foes: [{ n: ids[en.id], c: 1 }] } }]);
    await press("co", "e-go", P.one);
    expect((await good<MsgPage>("co2", "w_msgs", R.open, null)).lines.find((l) => l.kind === "battle")!.flow).toMatchObject({ foes: [{ pic: "f-l4-en", fit: fit("wide", 0) }] });
    await sql`delete from app.w_runs`;
    const v = await good<MpcView>("co", "w_mpc", R.open, m, P.one);
    expect(v).toMatchObject({ pic: "f-l4-mp", fit: fit("sq", 10), lines: [{ t: "어서 와" }] });
    expect(JSON.stringify(v), "반응 대사는 있는지도 안 실려요").not.toMatch(/CANARY-(BUY|LIKE|HATE)/);
    type Done = Extract<MpcDone, { settled: false }>;
    const bought = await good<Done>("co", "w_shop_buy", R.open, m, P.one, I.band, 1, key());
    expect(bought.said).toEqual({ t: "CANARY-BUY 또 와", pic: "f-l4-yes", fit: fit("sq", 90) });
    const mine = (await sql`select id from app.w_inventory where character_id = ${P.one} and item_id = ${I.band}`)[0]!.id as string;
    expect((await good<Done>("co", "w_gift", R.open, m, P.one, mine, key())).said!.t).toBe("CANARY-LIKE 이걸 나한테");
    expect((await files("co")).filter((f) => f.startsWith("f-l4"))).toEqual(["f-l4-en", "f-l4-mp", "f-l4-no", "f-l4-yes"]);
  });
  it("여기서 만든 것이 놀이에서 그대로 돌아요 — 적과 싸우고 · 엔딩 카드에 그림이 실리고 · MPC의 말에 표정이 붙어요", async () => {
    for (const f of ["en", "ed", "mp", "face"]) await tempPic(sql, `f-l3-${f}`, id("member1"));
    const [en, ed, mp] = [await fresh("enemy", "그림자", { pic: "f-l3-en", hp: 7 }), await fresh("ending", "탈출", { pic: "f-l3-ed", body: "문이 열렸다" }), await fresh("mpc", "상인", { pm: "many", pic: "f-l3-mp", faces: [{ n: "웃음", p: "f-l3-face" }], cShop: true })];
    const ids = await must([en, ed, mp]);
    const text = (b: string, face: string) => ({ id: b, t: "text", v: { who: "mpc", mpc: ids[mp.id], face, to: "all", body: [{ t: "안녕" }] } });
    await addEntry("e-go", "간다", [text("t1", "웃음"), text("t2", ""), text("t3", "없는 표정"), { id: "s1", t: "shop", v: { shop: ids[mp.id], tab: "buy" } }, { id: "e1", t: "ending", v: { name: ids[ed.id], to: "room" } }, { id: "b1", t: "battle", v: { foes: [{ n: ids[en.id], c: 1 }] } }]);
    await press("co", "e-go", P.one);
    const got = (await good<MsgPage>("co2", "w_msgs", R.open, null)).lines;
    expect(got.filter((l) => l.by === "mpc").map((l) => l.pic)).toEqual(["f-l3-face", "f-l3-mp", "f-l3-mp"]);
    expect(got.find((l) => l.kind === "ending")!.flow).toMatchObject({ t: "ending", pic: "f-l3-ed", card: "문이 열렸다" });
    expect(got.find((l) => l.kind === "battle")!.flow).toMatchObject({ foes: [{ n: "그림자", pic: "f-l3-en", max: 7 }] });
    expect((await good<{ pic: string }>("co2", "w_mpc", R.open, ids[mp.id], P.two)).pic).toBe("f-l3-mp");
    expect((await files("co2")).filter((f) => f.startsWith("f-l3"))).toEqual(["f-l3-ed", "f-l3-en", "f-l3-face", "f-l3-mp"]);
    void B;
  });
});
