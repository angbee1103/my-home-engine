import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { CURSOR_0, SCREEN_FX_0, type ScreenFxCfg } from "@/lib/effects/config";
import { _setHashCostForTests } from "@/lib/server/password";
import { _setStorageForTests } from "@/lib/server/storage";
import { AL_0 } from "@/lib/world/alarms";
import { CUR_0 } from "@/lib/world/design";
import { RECENT_EDITS } from "@/lib/world/limits";
import type { CharView, MsgPage, PlayPrefs, PlayView, WorldDetail, WorldList, WorldSaved } from "@/lib/world/types";
import { SHEET } from "../access/sheet";
import { type Person } from "../access/types";
import { tempPic } from "../seed/charSeed";
import { PERSON_ID } from "../seed/people";
import { P, R, seedPlay } from "../seed/playSeed";
import { SEED_HASH_LOGN, delegatesOf } from "../seed/seedDb";
import { seedState } from "../seed/stateSeed";
import { W, clearWorlds, seedWorlds } from "../seed/worldSeed";
import { browserKit, restoreDb, snapshotDb, type Browser, type LOGIN, type Snap } from "./browser";
import { MIGRATIONS, asReader, connect } from "./helpers";
import { memoryStore } from "./memStore";

/**
 * 정답지 + 진짜 문 — 세계형 W9-① "세계 설정"(배경 그림 · 칸 투명도 · 화면 효과 · 다크 컬러칩 · 알림 기본값 · 최근 고친 것 — D11-W9-1).
 * 세계는 W.guest(GM = 멤버 1 · 공동 GM = 멤버 2 · 손님도 구경) · 참여자: 하나(co) · 두울(co2).
 * 표식 낱말: CANARY-BG(배경 그림) · CANARY-FXM(효과 "내 그림").
 */
const sql = connect(12);
_setHashCostForTests(SEED_HASH_LOGN);
const { Browser } = browserKit(sql);
let seq = 0;
const key = () => `t-wset-${String(++seq).padStart(15, "0")}`;
const [BG, FXM] = ["CANARY-BG", "CANARY-FXM"];
const id = (who: Person) => PERSON_ID[who]!;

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
const bad = (...fields: string[]) => ({ ok: false, error: "invalid", fields });
const line = (n: string) => SHEET.find((l) => l.id === n)!;
const peopleOf = (n: string): Person[] => (Array.isArray(line(n).who) ? (line(n).who as Person[]) : [line(n).who as Person]);
const save = (who: Person, patch: Record<string, [unknown, unknown]>, k = key(), w: string = W.guest) => call(who, "w_save", w, Object.fromEntries(Object.entries(patch).map(([f, [from, to]]) => [f, { from, to }])), k);
const mustSave = async (who: Person, patch: Record<string, [unknown, unknown]>) => expect(await save(who, patch)).toEqual({ ok: true, data: { saved: true } });
const fx = (o: Partial<ScreenFxCfg> = {}): ScreenFxCfg => ({ ...SCREEN_FX_0, p: "snowdot", ...o });
const design = async (w: string = W.guest) => (await sql`select design from app.w_worlds where id = ${w}`)[0]!.design as Record<string, unknown>;
const files = async () => (await sql`select id, w_ref from app.files where world_id = ${W.guest} and state = 'w_design' order by id`).map((r) => [r.id, r.w_ref]);
const recent = async (w: string = W.guest) => (await sql`select member_id, k, what from app.w_recent_edits where world_id = ${w} order by at desc, id desc`).map((r) => [r.member_id, r.k, r.what]);
const notes = async (who: Person, kind: string) => (await sql`select 1 from app.notifications where to_id = ${id(who)} and kind = ${kind}`).length;
const say = (who: Person, c: string, text = "안녕하세요") => good(who, "w_msg_send", R.open, { t: "char", id: c }, text, key());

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
});
afterAll(async () => {
  await clearWorlds(sql);
  await restoreDb(sql, snap);
  await sql.end();
});

/** 배경 그림 + "내 그림" 입자를 넣어 둔 세계 */
async function dress() {
  await tempPic(sql, BG, id("member1"));
  await tempPic(sql, FXM, id("member1"));
  await mustSave("member1", { bg: [null, { file: BG }], fx: [null, fx({ p: "mine", mine: { file: FXM } })], dark: [null, { pal: "teal", cust: null }], bgTr: [0, 20] });
}

const PROBES: Record<string, () => Promise<void>> = {
  P18: async () => {
    await mustSave("member1", { bgTr: [0, 10] });
    for (const who of peopleOf("P18")) {
      const got = await asReader(sql, PERSON_ID[who], (tx) => tx`select id from app.w_recent_edits`);
      expect(got.kind === "rows" ? got.rows.length : 0, who).toBe(0);
    }
    for (const role of ["anon", "authenticated"]) await expect(sql.begin(async (tx) => { await tx.unsafe(`set local role ${role}`); return tx`select * from app.w_recent_edits`; }), role).rejects.toThrow(/permission denied/);
    await expect(sql.begin(async (tx) => { await tx`set local role app_reader`; return tx`delete from app.w_recent_edits`; })).rejects.toThrow(/permission denied/);
  },
  "P18-gm": async () => {
    await mustSave("member1", { bgTr: [0, 10], bgDim: [35, 50] });
    await sql`insert into app.w_recent_edits (id, world_id, member_id, k) values ('re-other', ${W.orphan}, null, 'set')`;
    for (const who of peopleOf("P18-gm")) {
      const got = await asReader(sql, id(who), (tx) => tx`select world_id, member_id, k, what from app.w_recent_edits`);
      expect(got.kind === "rows" ? got.rows : null, who).toEqual([{ world_id: W.guest, member_id: id("member1"), k: "set", what: ["bgTr", "bgDim"] }]);
    }
  },
  "P18-res": async () => {
    await mustSave("member1", { show: ["calc", "res"] });
    await sql`
      insert into app.w_entries (id, world_id, place_id, name, kind, ord, data)
      select 'e-res', ${W.guest}, null, '판정', 'search', 1, ${sql.json({ blocks: [{ id: "j1", t: "roll", v: { kind: "search", stat: "s1", dc: 7 } }] })}`;
    await good("co", "w_press", R.open, "e-res", P.one, key());
    for (const who of peopleOf("P18-res")) {
      const j = (await good<MsgPage>(who, "w_msgs", R.open, null)).lines.find((l) => l.kind === "judge")!.judge!;
      expect([j.dc, j.die, j.rolls[0]!.total], who).toEqual([null, null, null]);
    }
  },
  R16: async () => {
    // 겹친 칸이 하나라도 있으면 아무것도 저장하지 않고 그 칸만 물어요
    await mustSave("member1", { bgTr: [0, 20] });
    expect(await save("member2", { bgTr: [0, 40], bgDim: [35, 60] })).toEqual({ ok: true, data: { saved: false, conflicts: [{ key: "bgTr", now: 20 }] } });
    expect(await design()).toMatchObject({ bgTr: 20, bgDim: 35 });
    // 다른 칸은 옛 화면에서 저장해도 둘 다 들어가요
    await mustSave("member2", { bgDim: [35, 60] });
    expect(await design()).toMatchObject({ bgTr: 20, bgDim: 60 });
    // 동시에 같은 칸 — 하나만 저장되고 늦은 쪽은 물음
    const both = await Promise.all([save("member1", { bgTr: [20, 5] }), save("member2", { bgTr: [20, 35] })]);
    const saved = both.map((r) => (r.data as WorldSaved).saved);
    expect(saved.filter(Boolean).length).toBe(1);
    expect((await design()).bgTr).toBe(saved[0] ? 5 : 35);
    // 묶음 칸(다크 · 알림 기본값)도 칸 하나로
    await mustSave("member1", { dark: [null, { pal: "wine", cust: null }] });
    expect(((await save("member2", { dark: [null, { pal: "teal", cust: null }] })).data as WorldSaved).saved).toBe(false);
    await mustSave("member1", { al: [AL_0, { ...AL_0, msg: false }] });
    expect(((await save("member2", { al: [AL_0, { ...AL_0, call: false }] })).data as WorldSaved).saved).toBe(false);
  },
  Y188: async () => {
    await dress();
    // 볼 수 있는 사람: 플레이 화면에 실리고 그림도 열려요
    expect((await good<PlayView>("co", "w_play", W.guest)).world.design).toMatchObject({ bg: { file: BG }, bgTr: 20, dark: { pal: "teal", cust: null } });
    for (const f of [BG, FXM]) expect((await call("co", "file_url", { file: f })).ok, f).toBe(true);
    // 목록 · 소개에는 참여자에게도 안 실려요(그 화면은 라이트 그대로)
    expect(JSON.stringify([await call("co", "w_list", W.board), await call("co", "w_get", W.guest)])).not.toMatch(/CANARY-(BG|FXM)/);
    expect((await good<WorldDetail>("member2", "w_get", W.guest)).design.bg).toEqual({ file: BG });
    for (const how of ["spec", "prep"] as const) {
      if (how === "spec") await sql`update app.w_worlds set spec = 'no' where id = ${W.guest}`;
      else await sql`update app.w_worlds set status = 'prep' where id = ${W.guest}`;
      for (const who of peopleOf("Y188")) {
        const seen = JSON.stringify([await call(who, "w_list", W.board), await call(who, "w_get", W.guest), await call(who, "w_play", W.guest), await call(who, "w_char_desk", W.guest)]);
        for (const no of line("Y188").leak!) expect(seen.includes(no), `${how} ${who} ${no}`).toBe(false);
        for (const f of [BG, FXM]) expect((await call(who, "file_url", { file: f })).ok, `${how} ${who} ${f}`).toBe(false);
        if (who === "guest") continue;
        const got = await asReader(sql, id(who), (tx) => tx`select id from app.files where id in (${BG}, ${FXM})`);
        expect(got.kind === "rows" ? got.rows.length : 0, `${how} ${who}`).toBe(0);
      }
    }
  },
  Y199: async () => {
    const [N, TR] = ["f-CANARY-CUR-n", "f-CANARY-CUR-t"];
    for (const f of [N, TR]) await tempPic(sql, f, id("member1"));
    const own = (n: string | null, t: string | null) => ({ at: "own", cfg: { ...CURSOR_0, scope: "all", shape_on: true, trail_on: true, tr: "mine", sh: { ...CURSOR_0.sh, n: "mine" }, mine: { n: n && { file: n }, h: null, p: null }, tr_mine: t && { file: t } } });
    await mustSave("member1", { cur: [CUR_0, own(N, TR)] });
    expect((await good<PlayView>("co", "w_play", W.guest)).world.design.cur.cfg).toMatchObject({ mine: { n: { file: N } }, tr_mine: { file: TR } });
    for (const f of [N, TR]) expect((await call("co", "file_url", { file: f })).ok, f).toBe(true);
    // 목록 · 소개 · 캐릭터 화면에는 참여자에게도 번호가 안 실려요
    expect(JSON.stringify([await call("co", "w_list", W.board), await call("co", "w_get", W.guest), await call("co", "w_char_desk", W.guest), await call("co", "w_char_get", P.one)])).not.toContain("CANARY-CUR");
    await sql`update app.w_worlds set spec = 'no' where id = ${W.guest}`;
    for (const who of peopleOf("Y199")) {
      expect(JSON.stringify([await call(who, "w_list", W.board), await call(who, "w_get", W.guest), await call(who, "w_play", W.guest), await call(who, "w_char_desk", W.guest)]), who).not.toContain(line("Y199").leak![0]!);
      for (const f of [N, TR]) expect((await call(who, "file_url", { file: f })).ok, `${who} ${f}`).toBe(false);
    }
    // 못 붙이는 그림 — 남의 것 · 영상 · 다른 자리의 것
    await tempPic(sql, "f-co-cur", id("co"));
    await tempPic(sql, "f-mov-cur", id("member1"), "video/mp4");
    for (const f of ["f-co-cur", "f-mov-cur", TR, "f-nope"]) expect(await save("member1", { cur: [own(N, TR), own(f, TR)] }), f).toEqual(bad("cur"));
    for (const who of ["co", "guest"] as const) expect((await save(who, { cur: [own(N, TR), CUR_0] })).ok, who).toBe(false);
    // 크기만 고치면 그림은 그대로 · "홈 커서 그대로"면 그 말만 밖으로 · 그림은 지워져요
    await mustSave("member1", { cur: [own(N, TR), { at: "own", cfg: { ...own(N, TR).cfg, csz: 40 } }] });
    expect((await sql`select 1 from app.files where id in (${N}, ${TR})`).length).toBe(2);
    await mustSave("member1", { cur: [{ at: "own", cfg: { ...own(N, TR).cfg, csz: 40 } }, { at: "home", cfg: null }] });
    expect((await sql`select 1 from app.files where id in (${N}, ${TR})`).length).toBe(0);
    expect((await good<CharView>("co", "w_char_get", P.one)).world.design.cur).toEqual({ at: "home", cfg: null });
  },
  Y189: async () => {
    await dress();
    const before = JSON.stringify([await design(), await files()]);
    await tempPic(sql, "f-co-own", id("co"));
    await tempPic(sql, "f-mov", id("member1"), "video/mp4");
    await tempPic(sql, "f-world2", id("member1"));
    await sql`update app.files set state = 'w_design', world_id = ${W.closed}, w_ref = 'bg' where id = 'f-world2'`;
    const cur = fx({ p: "mine", mine: { file: FXM } });
    for (const file of ["f-co-own", "f-mov", "f-world2", FXM, "없는 번호", "f-nope"]) expect(await save("member1", { bg: [{ file: BG }, { file }] }), file).toEqual(bad("bg"));
    for (const o of [{ mine: { file: "f-co-own" } }, { mine: { file: "f-mov" } }, { mine: { file: "f-world2" } }, { ovl: { file: "f-co-own" } }, { ovl: { file: BG } }]) expect(await save("member1", { fx: [cur, { ...cur, ...o }] }), JSON.stringify(o)).toEqual(bad("fx"));
    for (const [k, from, to] of [
      ["bgDim", 35, 81], ["bgDim", 35, -1], ["bgDim", 35, 10.5], ["bgTr", 20, 41], ["bgTr", 20, "20"], ["bg", { file: BG }, "https://example.com/a.png"], ["bg", { file: BG }, { album_post: "p" }],
      ["fx", cur, { ...cur, amt: 99 }], ["fx", cur, { ...cur, c1: "red;}" }], ["fx", cur, { ...cur, extra: 1 }], ["fx", cur, { p: "snowdot" }], ["fx", cur, { ...cur, p: "없는 것" }],
      ["dark", { pal: "teal", cust: null }, { pal: "없는 색", cust: null }], ["dark", { pal: "teal", cust: null }, { pal: "teal", cust: { bg: "url(x)", sf: "#000000", tx: "#ffffff", ac: "#ffffff" } }], ["dark", { pal: "teal", cust: null }, { pal: "teal" }],
      ["al", AL_0, { msg: false }], ["al", AL_0, { ...AL_0, ask: true }], ["al", AL_0, { ...AL_0, msg: "off" }],
    ] as const) expect(await save("member1", { [k]: [from, to] }), `${k} ${JSON.stringify(to)}`).toEqual(bad(k));
    for (const who of peopleOf("Y189").filter((w) => w !== "member1")) expect((await save(who, { bgTr: [20, 0], al: [AL_0, { ...AL_0, msg: false }] })).ok, who).toBe(false);
    expect(JSON.stringify([await design(), await files()])).toBe(before);
    expect((await recent()).length, "거절된 저장은 기록에도 없음").toBe(1);
  },
  Y190: async () => {
    await mustSave("member1", { al: [AL_0, { ...AL_0, msg: false, call: false }] });
    // 한 번도 안 바꾼 사람 — 안 가요
    await say("co2", P.two, "@하나 안녕하세요");
    expect([await notes("co", "w_msg"), await notes("co", "w_call")]).toEqual([0, 0]);
    expect((await good<PlayView>("co", "w_play", W.guest)).prefs!.kinds).toMatchObject({ w_msg: false, w_call: false, w_story: true, w_ask: true });
    // 직접 켠 사람 — 그 알림만 가요(다른 칸은 기본값 그대로)
    expect((await good<PlayPrefs>("co", "w_pref_set", W.guest, { kind: { key: "w_msg", on: true } })).kinds).toMatchObject({ w_msg: true, w_call: false });
    await say("co2", P.two);
    expect(await notes("co", "w_msg")).toBe(1);
    // 직접 끈 사람 — GM이 다시 켜도 안 가요
    await good("co2", "w_pref_set", W.guest, { kind: { key: "w_msg", on: false } });
    await mustSave("member1", { al: [{ ...AL_0, msg: false, call: false }, AL_0] });
    await say("co", P.one);
    expect(await notes("co2", "w_msg")).toBe(0);
    expect((await good<PlayView>("co2", "w_play", W.guest)).prefs!.kinds).toMatchObject({ w_msg: false, w_call: true });
  },
};
describe("정답지 — 세계 설정(W9-①)", () => {
  for (const [n, probe] of Object.entries(PROBES)) it(`${n} — ${line(n)?.say}`, probe);
  it("정답지의 이번 줄을 모두 해 봐요", () => expect(SHEET.filter((l) => l.since === "W9-1" || l.id === "Y199").map((l) => l.id).sort()).toEqual(Object.keys(PROBES).sort()));
});

describe("배경 · 효과 · 다크", () => {
  it("옛 세계(칸이 없음)는 처음 값 그대로 — 단색 · 안 비침 · 효과 없음 · 다크 비움 · 알림 모두 켬", async () => {
    await sql`update app.w_worlds set design = ${sql.json({ v: 1, style: "sf", pal: "wine", cust: null, font: "noto" })} where id = ${W.guest}`;
    const d = await good<WorldDetail>("member1", "w_get", W.guest);
    expect(d.design).toMatchObject({ style: "sf", pal: "wine", bg: null, bgDim: 35, bgTr: 0, fx: null, dark: null });
    expect(d.gm_side!.al).toEqual(AL_0);
    expect((await good<PlayView>("co", "w_play", W.guest)).prefs!.kinds.w_msg).toBe(true);
  });

  it("그림을 바꾸면 옛 그림은 지워지고 · 빼면 비어요 · 지도 그림과 서로 안 지워요", async () => {
    await dress();
    await tempPic(sql, "f-map-a", id("member1"));
    const g = (await good<WorldDetail>("member1", "w_get", W.guest)).gm_side!;
    await mustSave("member1", { map: [g.map, { ...g.map, pic: { file: "f-map-a" } }] });
    expect(await files()).toEqual([[BG, "bg"], [FXM, "fx_mine"], ["f-map-a", "map"]]);
    await tempPic(sql, "f-bg-2", id("member1"));
    await mustSave("member2", { bgTr: [20, 0] }); // 그림이 아닌 칸의 저장은 그림을 안 건드려요
    await mustSave("member1", { bg: [{ file: BG }, { file: "f-bg-2" }] });
    expect(await files()).toEqual([[FXM, "fx_mine"], ["f-bg-2", "bg"], ["f-map-a", "map"]]);
    const cur = fx({ p: "mine", mine: { file: FXM } });
    await mustSave("member1", { bg: [{ file: "f-bg-2" }, null], fx: [cur, null] });
    expect(await files()).toEqual([["f-map-a", "map"]]);
    expect(await design()).toMatchObject({ bg: null, fx: null });
  });

  it("효과의 '진짜 눈'은 영상도 돼요 · 입자와 필터를 다 끄면 비운 것과 같아요", async () => {
    await tempPic(sql, "f-snow", id("member1"), "video/mp4");
    await mustSave("member1", { fx: [null, fx({ p: "overlay", ovl: { file: "f-snow" } })] });
    expect(await files()).toEqual([["f-snow", "fx_ovl"]]);
    expect((await call("co", "file_url", { file: "f-snow" })).ok).toBe(true);
    await mustSave("member1", { fx: [fx({ p: "overlay", ovl: { file: "f-snow" } }), fx({ p: "none" })] });
    expect([(await design()).fx, await files()]).toEqual([null, []]);
  });

  it("그림이 사라진 채 되돌아온 세계(사진 없는 백업) — 그림 번호가 남아 있어도 양 · 색을 고치고 저장할 수 있어요", async () => {
    await dress();
    await sql`delete from app.files where id in (${BG}, ${FXM})`;
    const cur = fx({ p: "mine", mine: { file: FXM } });
    await mustSave("member1", { fx: [cur, { ...cur, amt: 2 }], bgDim: [35, 40] });
    expect(await design()).toMatchObject({ bgDim: 40, fx: { amt: 2 } });
  });

  it("목록 카드의 색은 그대로 와요(라이트)", async () => {
    await mustSave("member1", { pal: ["light", "rose"], dark: [null, { pal: "wine", cust: null }] });
    const card = (await good<WorldList>("co", "w_list", W.board)).cards.find((c) => c.id === W.guest)!;
    expect([card.design.pal, card.design.dark]).toEqual(["rose", null]);
  });
});

describe("최근 고친 것", () => {
  it("저장할 때마다 한 줄 · 값은 안 적음 · 바뀐 것이 없거나 겹치면 0 · 세계마다 최근 것만", async () => {
    await mustSave("member1", { credit: ["", "CANARY-CREDIT"], bgTr: [0, 5] });
    expect(await recent()).toEqual([[id("member1"), "set", ["credit", "bgTr"]]]);
    expect(JSON.stringify(await sql`select * from app.w_recent_edits`)).not.toContain("CANARY-CREDIT");
    await mustSave("member2", { bgTr: [5, 5] });
    expect(((await save("member2", { bgTr: [0, 9] })).data as WorldSaved).saved).toBe(false);
    expect((await recent()).length).toBe(1);
    // 같은 번호표로 두 번 — 한 줄
    const k = key();
    for (let i = 0; i < 2; i++) expect(await save("member2", { bgTr: [5, 10] }, k)).toEqual({ ok: true, data: { saved: true } });
    expect((await recent()).length).toBe(2);
    await sql`insert into app.w_recent_edits (id, world_id, member_id, k, at) select 'old-' || n, ${W.guest}, null, 'set', '2026-01-01'::timestamptz + n * interval '1 minute' from generate_series(1, ${RECENT_EDITS}) n`;
    await sql`insert into app.w_recent_edits (id, world_id, member_id, k) values ('re-other', ${W.closed}, null, 'set')`;
    await mustSave("member1", { bgTr: [10, 0] });
    const rows = await recent();
    expect([rows.length, rows[0]]).toEqual([RECENT_EDITS, [id("member1"), "set", ["bgTr"]]]);
    expect((await recent(W.closed)).length, "다른 세계의 것은 그대로").toBe(1);
  });

  it("세계를 지우면 같이 사라지고 · 저장한 사람이 홈에서 나가면 줄만 남아요 · 0050은 두 번 돌려도 같아요", async () => {
    await mustSave("member2", { bgTr: [0, 5] });
    const file = readFileSync(join(MIGRATIONS, "0050_w_recent_edits.sql"), "utf8");
    await sql.unsafe(file);
    expect((await recent()).length).toBe(1);
    await sql.begin(async (tx) => {
      await tx`delete from app.members where id = ${id("member2")}`;
      expect((await tx`select member_id from app.w_recent_edits`).map((r) => r.member_id)).toEqual([null]);
      await tx`delete from app.w_worlds where id = ${W.guest}`;
      expect((await tx`select 1 from app.w_recent_edits`).length).toBe(0);
      throw new Error("되돌려요");
    }).catch((e: Error) => expect(e.message).toBe("되돌려요"));
  });
});
