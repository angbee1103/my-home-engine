import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { _setHashCostForTests } from "@/lib/server/password";
import { CHAR_LIMITS } from "@/lib/world/limits";
import { RULES_0 } from "@/lib/world/rules";
import type { CharDesk, CharView, WorldDetail } from "@/lib/world/types";
import { SHEET } from "../access/sheet";
import { PEOPLE, peopleOf, type Person } from "../access/types";
import { C, addChar, addPic, goodChar, seedChars, tempPic } from "../seed/charSeed";
import { PERSON_ID } from "../seed/people";
import { SEED_HASH_LOGN, delegatesOf } from "../seed/seedDb";
import { W, clearWorlds, seedWorlds } from "../seed/worldSeed";
import { browserKit, restoreDb, snapshotDb, type Browser, type LOGIN, type Snap } from "./browser";
import { asReader, connect } from "./helpers";

/**
 * 정답지 — 세계형 W1-③(캐릭터 만들기 · 승인)의 줄을 서버 문과 "그 사람으로 내려가 읽기"에 해 봐요.
 * 줄마다 해 보는 일은 PROBES에 줄 번호로 있어요(빠지면 떨어져요). can 줄은 tests/unit/world-can.test.ts. 자리와 표식 낱말은 tests/seed/charSeed.ts.
 */
const sql = connect(10);
_setHashCostForTests(SEED_HASH_LOGN);
const { Browser } = browserKit(sql);
const id = (who: Person) => PERSON_ID[who]!;
const DENY = { ok: false, error: "forbidden" };
const NONE = { ok: false, error: "notfound" };
const stop = (reason: string) => ({ ok: false, error: "blocked", reason });
const bad = (...fields: string[]) => ({ ok: false, error: "invalid", fields });
const line = (n: string) => SHEET.find((l) => l.id === n)!;
let seq = 0;
const key = () => `t-chr-${String(++seq).padStart(16, "0")}`;

let snap: Snap;
let browsers = new Map<string, Browser>();
async function as(who: Person): Promise<Browser> {
  if (who === "guest" || who === "left") return new Browser();
  const had = browsers.get(who);
  if (had) return had;
  const b = new Browser();
  await b.signIn(who as keyof typeof LOGIN);
  browsers.set(who, b);
  return b;
}
const call = async (who: Person, door: string, ...args: unknown[]) => (await (await as(who)).call(door, ...args)).body;
const noLeak = (n: string, body: unknown, who: string) => {
  for (const c of line(n).leak ?? []) expect(JSON.stringify(body), `${n} ${who}에게 ${c}`).not.toContain(c);
};
const ch = async (cid: string) => (await sql`select * from app.w_characters where id = ${cid}`)[0];
const asked = async (cid: string) => ((await ch(cid))!.asked_at as Date).toISOString();
const part = async (world: string, who: Person) => (await sql`select part from app.w_world_people where world_id = ${world} and member_id = ${id(who)}`)[0]?.part as string | undefined;
const people = async (world: string) => (await sql`select count(*)::int as n from app.w_world_people where world_id = ${world} and part = 'in'`)[0]!.n as number;
const chars = async (world: string) => (await sql`select count(*)::int as n from app.w_characters where world_id = ${world}`)[0]!.n as number;
const make = (who: Person, world: string, raw: unknown, redo: string | null = null, k = key()) => call(who, "w_char_make", world, redo, raw, k);
const inner = async (who: Person, q: string) => {
  const got = await asReader(sql, PERSON_ID[who], (tx) => tx.unsafe(q));
  return got.kind === "rows" ? (got.rows as Record<string, unknown>[]) : [];
};
const file = async (fid: string) => (await sql`select state, w_ref, world_id from app.files where id = ${fid}`)[0];
const notes = async (who: Person) => (await sql`select kind, what, count from app.notifications where to_id = ${id(who)} and kind like 'w\\_%' order by created_at, kind`).map((r) => ({ ...r }));

beforeAll(async () => {
  snap = await snapshotDb(sql);
});
beforeEach(async () => {
  await restoreDb(sql, snap);
  browsers = new Map();
  await sql`update app.home_private set delegates = ${sql.json(delegatesOf("all"))}`;
  await sql`delete from app.rate_counters`;
  await seedWorlds(sql);
  await seedChars(sql);
});
afterAll(async () => {
  await clearWorlds(sql);
  await restoreDb(sql, snap);
  await sql.end();
});

const PROBES: Record<string, () => Promise<void>> = {
  N13: async () => {
    for (const who of peopleOf(line("N13"))) for (const c of [C.wait, C.rej, "no-such"]) {
      const r = await call(who, "w_char_get", c);
      expect(r, `${who} ${c}`).toEqual(NONE);
    }
  },
  "N13-inner": async () => {
    for (const who of peopleOf(line("N13-inner"))) {
      const rows = await inner(who, "select * from app.w_characters");
      noLeak("N13-inner", rows, who);
      expect(rows.filter((r) => r.state !== "ok"), who).toEqual([]);
    }
  },
  "N13-world": async () => {
    for (const who of peopleOf(line("N13-world"))) {
      const r = await call(who, "w_get", W.closed);
      expect(r.ok, who).toBe(true);
      noLeak("N13-world", r, who);
      expect((r.data as WorldDetail).faces.map((f) => f.seat), "신청만 한 사람은 얼굴도 없어요").toEqual(["gm", "cogm", "in"]);
      noLeak("N13-world", await call(who, "w_list", W.board), who);
    }
  },
  "N13-gm": async () => {
    for (const who of peopleOf(line("N13-gm"))) {
      const r = await call(who, "w_char_get", C.rej);
      expect(r.data as CharView, who).toMatchObject({ name: "CANARY-CR", why: "CANARY-CR-WHY", state: "rejected", mine: who === "member2", gm: who !== "member2" });
      expect((await inner(who, "select id from app.w_characters")).map((x) => x.id).sort(), who).toEqual(who === "member2" ? [C.rej, C.wait] : [C.ok, C.rej, C.wait]);
    }
    const d = (await call("co", "w_get", W.closed)).data as WorldDetail;
    expect(d.gm_side!.waiting).toEqual([{ id: C.wait, name: "CANARY-CW", by: expect.any(String), pic: { file: C.waitPic }, asked: await asked(C.wait) }]);
  },
  "N13-ok": async () => {
    for (const who of peopleOf(line("N13-ok"))) {
      expect(await call(who, "w_char_get", C.ok), who).toEqual(NONE);
      expect((await inner(who, `select id from app.w_characters where id = '${C.ok}'`)).length, who).toBe(0);
    }
    expect((await call("co2", "w_char_get", C.ok)).ok, "주인").toBe(true);
    // 구경을 열면 구경꾼에게 보여요(손님은 '손님도'일 때만)
    await sql`update app.w_worlds set spec = 'member' where id = ${W.closed}`;
    expect((await call("owner", "w_char_get", C.ok)).ok).toBe(true);
    expect(await call("guest", "w_char_get", C.ok)).toEqual(NONE);
    await sql`update app.w_worlds set spec = 'guest' where id = ${W.closed}`;
    const g = await call("guest", "w_char_get", C.ok);
    expect(g.data as CharView).toMatchObject({ name: "CANARY-CO", mine: false, gm: false, can: { edit: false, decide: false, stop: null } });
    expect(JSON.stringify(g), "사람 번호는 안 나가요").not.toContain(id("co2"));
    expect(await call("guest", "w_char_get", C.wait), "구경을 열어도 기다림은").toEqual(NONE);
  },
  "N12-draft": async () => {
    for (const who of PEOPLE) {
      if (who === "left") continue;
      const rows = await inner(who, "select * from app.w_char_drafts");
      expect(rows.length, who).toBe(who === "member2" ? 1 : 0);
      if (who === "member2") continue;
      for (const r of [await call(who, "w_get", W.closed), await call(who, "w_list", W.board), await call(who, "w_char_desk", W.closed, null)]) noLeak("N12-draft", r, who);
      expect(await call(who, "file_url", { file: C.draftPic }), who).toEqual(NONE);
    }
    expect(((await call("member2", "w_char_desk", W.closed, null)).data as CharDesk).draft!.name).toBe("CANARY-CD");
  },
  "O1-decide": async () => {
    for (const who of peopleOf(line("O1-decide"))) {
      const r = await call(who, "w_char_decide", C.wait, await asked(C.wait), true, null, key());
      expect([JSON.stringify(DENY), JSON.stringify(NONE)], who).toContain(JSON.stringify(r));
      expect(r, "신청한 본인은 자기 캐릭터가 보이니까 거절").toEqual(who === "member2" || who === "guest" ? DENY : NONE);
    }
    expect((await ch(C.wait))!.state).toBe("wait");
  },
  O13: async () => {
    const was = await ch(C.ok);
    for (const raw of [{ name: "새이름" }, { stats: { s1: 10 } }, { traits: { t1: 5 } }, { skill: { n: "x", d: "y" } }, { state: "ok" }, { profile: { p1: "170" }, name: "몰래" }, {}, null])
      expect(await call("co2", "w_char_edit", C.ok, raw, key()), JSON.stringify(raw)).toEqual(bad("patch"));
    expect(await ch(C.ok)).toEqual(was);
    expect(await make("co2", W.closed, goodChar("다시"), C.ok), "승인된 캐릭터로 다시 신청").toEqual(NONE);
    // 승인 전에는 사진 · 프로필도
    for (const c of [C.wait, C.rej]) expect(await call("member2", "w_char_edit", c, { profile: {} }, key())).toEqual(DENY);
    // 되는 것: 프로필 · 사진
    expect((await call("co2", "w_char_edit", C.ok, { profile: { p1: " 170cm ", p2: "" } }, key())).ok).toBe(true);
    expect((await ch(C.ok))!.profile).toEqual({ p1: "170cm" });
  },
  "O13-other": async () => {
    for (const who of peopleOf(line("O13-other"))) {
      const want = who === "member1" || who === "co" || who === "guest" ? DENY : NONE;
      expect(await call(who, "w_char_edit", C.ok, { profile: {} }, key()), who).toEqual(want);
    }
    for (const who of ["guest", "world_only", "member1", "co", "co2", "owner"] as const) {
      expect((await make(who, W.closed, goodChar("가로채기"), C.rej)).ok, who).toBe(false);
      expect((await call(who, "w_char_desk", W.closed, C.rej)).ok, who).toBe(false);
    }
    expect([await ch(C.wait), await ch(C.rej)].map((c) => c!.owner_id)).toEqual([id("member2"), id("member2")]);
  },
  "O13-cancel": async () => {
    for (const who of peopleOf(line("O13-cancel"))) for (const c of [C.wait, C.rej]) {
      const seen = who === "member1" || who === "co" || who === "guest";
      expect(await call(who, "w_char_cancel", c, key()), `${who} ${c}`).toEqual(seen ? DENY : NONE);
    }
    expect(await call("co2", "w_char_cancel", C.ok, key()), "승인된 것은 취소가 아니라 나가기").toEqual(stop("late"));
    expect((await ch(C.wait))!.state).toBe("wait");
  },
  "N12-save": async () => {
    for (const who of peopleOf(line("N12-save"))) {
      const r = await call(who, "w_char_draft_save", W.closed, null, { name: `${who} 것` });
      expect(r.ok, who).toBe(true);
      noLeak("N12-save", r, who);
    }
    const rows = await sql`select member_id, data ->> 'name' as n from app.w_char_drafts where world_id = ${W.closed}`;
    expect(Object.fromEntries(rows.map((r) => [r.member_id, r.n]))).toEqual({ [id("member2")]: "CANARY-CD", [id("member1")]: "member1 것", [id("co")]: "co 것", [id("owner")]: "owner 것" });
    for (const who of ["guest", "pending", "world_only"] as const) expect(await call(who, "w_char_draft_save", W.guest, null, { name: "x" }), who).toEqual(DENY);
    expect(await call("owner", "w_char_draft_save", W.closed, C.rej, { name: "x" }), "남의 거절된 캐릭터를 고치는 척").toEqual(NONE);
  },
  "N12-drop": async () => {
    for (const who of peopleOf(line("N12-drop"))) expect((await call(who, "w_char_draft_drop", W.closed, null)).ok, who).toBe(true);
    expect((await sql`select 1 from app.w_char_drafts where member_id = ${id("member2")}`).length).toBe(1);
    expect(await file(C.draftPic)).toBeDefined();
    expect((await call("member2", "w_char_draft_drop", W.closed, null)).ok).toBe(true);
    expect([(await sql`select 1 from app.w_char_drafts`).length, await file(C.draftPic)], "본인이 지우면 사진도").toEqual([0, undefined]);
  },
  "Y35-desk": async () => {
    for (const who of peopleOf(line("Y35-desk"))) expect(await call(who, "w_char_desk", W.guest, null), who).toEqual(DENY);
    const r = await call("owner", "w_char_desk", W.guest, null);
    noLeak("Y35-desk", r, "owner");
    expect(Object.keys((r.data as CharDesk).rules).sort()).toEqual(Object.keys(RULES_0).sort());
    // 시작 아이템 · 시작 화폐 · 특성의 효과와 1점당 값은 안 실려요(처음 값으로 채워져 보일 뿐 — W3-①)
    await sql`update app.w_world_private set rules = ${sql.json({ v: 1, items: [{ item: "secret-item", n: 3 }], money: 777, traits: [{ id: "t1", n: "의술", d: "", e: "dodge", u: "p", v: 13 }] })} where world_id = ${W.guest}`;
    const r2 = (await call("owner", "w_char_desk", W.guest, null)).data as CharDesk;
    expect([r2.rules.items, r2.rules.money, r2.rules.traits]).toEqual([[], 0, [{ id: "t1", n: "의술", d: "", e: "", u: "n", v: 1 }]]);
    for (const who of PEOPLE) if (who !== "left") {
      const rows = await inner(who, `select app.w_char_rules('${W.prep}') as r`);
      expect(rows[0]?.r ?? null, `${who}에게 준비 중인 세계의 규칙`).toEqual(who === "member1" ? expect.anything() : null);
    }
  },
  "O13-max": async () => {
    await sql`update app.w_worlds set per_char = 2 where id = ${W.closed}`;
    expect(await make("member2", W.closed, goodChar("셋째")), "기다림 하나 + 거절 하나 = 둘").toEqual(stop("char_full"));
    expect(((await call("member2", "w_char_desk", W.closed, null)).data as CharDesk).stop).toBe("char_full");
    await sql`update app.w_worlds set per_char = 0 where id = ${W.guest}`;
    for (let i = 0; i < CHAR_LIMITS.safe; i++) await addChar(sql, { id: `many-${i}`, world: W.guest, owner: id("owner"), name: `여럿${i}` });
    expect(await make("owner", W.guest, goodChar("하나더")), "제한 없음의 안전 끝").toEqual(stop("char_full"));
  },
  "O14-char": async () => {
    await tempPic(sql, "f-left", id("member2"));
    expect((await call("member2", "w_char_draft_save", W.guest, null, { name: "만들던", pic: { file: "f-left" } })).ok).toBe(true);
    await addChar(sql, { id: "c-m2", world: W.memberOnly, owner: id("member2"), name: "남는이름", pic: "f-c-m2" });
    expect((await call("owner", "member_kick", id("member2"))).ok).toBe(true);
    expect([await ch(C.wait), await ch(C.rej)], "기다리던 · 거절된 것은 줄째").toEqual([undefined, undefined]);
    expect(await ch("c-m2")).toMatchObject({ owner_id: null, name: "남는이름", state: "ok", pic: null, profile: {}, stats: {}, traits: {}, skill_req: null });
    expect((await sql`select 1 from app.w_char_drafts where member_id = ${id("member2")}`).length).toBe(0);
    expect((await sql`select id from app.files where state = 'w_char' order by id`).map((r) => r.id), "남의 사진만 남아요").toEqual([C.okPic]);
    const r = (await call("member1", "w_char_get", "c-m2")).data as CharView;
    expect(r).toMatchObject({ owner: null, name: "남는이름", profile: {}, skill: null });
    // 세계 전용 멤버로 내려가면 캐릭터는 그대로 · 신청만 한 세계는 "초대받음"으로 이어져서 자기 신청을 볼 수 있어요
    await addChar(sql, { id: "c-co-w", world: W.guest, owner: id("co2"), name: "기다림이", state: "wait" });
    expect((await call("owner", "member_role", id("co2"), "world_only")).ok).toBe(true);
    expect(await part(W.guest, "co2")).toBe("invited");
    expect(await part(W.closed, "co2")).toBe("in");
    expect((await call("co2", "w_char_get", "c-co-w")).ok).toBe(true);
    expect((await ch(C.ok))!.owner_id).toBe(id("co2"));
  },
  "M4-char": async () => {
    for (const who of peopleOf(line("M4-char"))) {
      const r = await call(who, "w_get", W.closed);
      noLeak("M4-char", r, who);
      expect((r.data as WorldDetail).faces.find((f) => f.seat === "in"), who).toMatchObject({ chars: 1, names: null });
    }
    expect(((await call("co2", "w_get", W.closed)).data as WorldDetail).faces.find((f) => f.me), "참여자는 이름도").toMatchObject({ chars: 1, names: ["CANARY-CO"] });
  },
  "M6-make": async () => {
    for (const who of peopleOf(line("M6-make"))) {
      const r = await make(who, W.guest, goodChar("손님"));
      expect(r, who).toEqual(DENY);
    }
    expect(await chars(W.guest)).toBe(0);
    await sql`insert into app.w_world_people (world_id, member_id, part) values (${W.guest}, ${id("world_only")}, 'invited')`;
    expect(await make("world_only", W.guest, goodChar("초대손님"))).toMatchObject({ ok: true, data: { state: "ok" } });
    expect(await part(W.guest, "world_only")).toBe("in");
  },
  "M9-make": async () => {
    expect(await make("co", W.prep, goodChar("가"))).toEqual(NONE);
    expect(await make("member1", W.prep, goodChar("가")), "준비 중에는 GM도").toEqual(DENY);
    expect(await make("co", W.invite, goodChar("가")), "초대한 사람만").toEqual(DENY);
    await sql`update app.w_worlds set status = 'done' where id = ${W.guest}`;
    expect(await make("co", W.guest, goodChar("가"))).toEqual(DENY);
    await sql`update app.w_worlds set status = 'live', max_people = 1 where id = ${W.guest}`;
    await addChar(sql, { id: "c-seat", world: W.guest, owner: id("owner"), name: "앉은이" });
    expect(await make("co", W.guest, goodChar("가"))).toEqual(stop("full"));
    expect((await make("owner", W.guest, goodChar("둘째"))).ok, "이미 참여 중인 사람은 자리를 더 안 써요").toBe(true);
    expect(await chars(W.guest)).toBe(2);
  },
  Y16: async () => {
    const see = async (who: Person) => (await inner(who, "select id from app.files where state = 'w_char'")).map((r) => r.id as string).sort();
    for (const who of peopleOf(line("Y16"))) {
      const seen = who === "co2" ? [C.okPic] : [];
      expect(await see(who), who).toEqual(seen);
      for (const f of [C.waitPic, C.rejPic, C.draftPic, ...(who === "co2" ? [] : [C.okPic])]) expect(await call(who, "file_url", { file: f }), `${who} ${f}`).toEqual(NONE);
    }
    expect(await see("member1"), "GM — 만드는 중만 빼고").toEqual([C.okPic, C.rejPic, C.waitPic].sort());
    expect(await see("member2"), "본인").toEqual([C.draftPic, C.rejPic, C.waitPic].sort());
    await sql`update app.w_worlds set spec = 'guest' where id = ${W.closed}`;
    expect(await see("guest"), "구경을 열면 승인된 캐릭터의 사진만").toEqual([C.okPic]);
  },
  Y33: async () => {
    const up = (type: string, kind: string) => call("world_only", "upload_begin", { name: "a", type, bytes: 100, kind });
    // 저장소를 안 붙인 시험이라, 되는 올리기는 주소를 만들려다 멈춰요(거절이 아닌 것만 봐요)
    expect((await up("image/png", "image")).error, "이어진 세계(W.invite)가 있으면 그림은").not.toBe("forbidden");
    await sql`update app.w_world_people set part = 'invited' where member_id = ${id("world_only")}`; // 참여 중이면 영상도 돼요(Y45 — world-lines.test.ts)
    for (const [t, k] of [["video/mp4", "video"], ["font/woff2", "font"], ["audio/mpeg", "sfx"]] as const) expect(await up(t, k), k).toEqual(DENY);
    // 올린 그림은 본인만 봐요(고르는 창) — 홈의 글에는 못 붙여요(세계 전용 멤버에게는 홈의 쓰기 문이 없어요)
    await tempPic(sql, "f-wo", id("world_only"));
    for (const who of PEOPLE) if (who !== "left") expect((await inner(who, "select id from app.files where id = 'f-wo'")).length, who).toBe(who === "world_only" ? 1 : 0);
    await sql`update app.w_home set use_world = false`;
    expect((await inner("world_only", "select id from app.files where id = 'f-wo'")).length).toBe(0);
    expect(await up("image/png", "image"), "세계형을 끄면").toEqual(DENY);
    await sql`update app.w_home set use_world = true`;
    await sql`delete from app.w_world_people where member_id = ${id("world_only")}`;
    expect(await up("image/png", "image"), "이어진 세계가 없으면").toEqual(DENY);
  },
  Y34: async () => {
    const R = RULES_0;
    const save = (p: Record<string, [unknown, unknown]>) => call("member1", "w_save", W.closed, Object.fromEntries(Object.entries(p).map(([k, [from, to]]) => [k, { from, to }])), key());
    const LOCK = stop("rules_locked");
    expect(await save({ stats: [R.stats, [...R.stats, { id: "s9", n: "운", d: "" }]] })).toEqual(LOCK);
    expect(await save({ stats: [R.stats, R.stats.slice(0, 3)] })).toEqual(LOCK);
    expect(await save({ stats: [R.stats, [{ ...R.stats[0]!, id: "s9" }, ...R.stats.slice(1)]] }), "번호를 바꿔치기").toEqual(LOCK);
    expect(await save({ total: [25, 26] })).toEqual(LOCK);
    expect(await save({ traits: [R.traits, R.traits.slice(1)] })).toEqual(LOCK);
    expect(await save({ pf: [R.pf, R.pf.slice(1)] })).toEqual(LOCK);
    expect(await save({ pf: [R.pf, [R.pf[0], { ...R.pf[1]!, ml: false }]] })).toEqual(LOCK);
    await addChar(sql, { id: "c-two", owner: id("co2"), name: "둘째것" });
    expect(await save({ per_char: [0, 1] }), "지금 두 명씩 가진 사람이 있어요").toEqual(stop("per_char_over"));
    // 되는 것: 이름 · 설명 · 차례 · 특성과 프로필 칸 더하기 · 포인트 · 승인 · 스킬 · 한 사람당 둘
    const renamed = [{ ...R.stats[1]!, n: "재빠름" }, R.stats[0]!, R.stats[2]!, R.stats[3]!];
    expect(await save({ stats: [R.stats, renamed], traits: [R.traits, [...R.traits, { id: "t9", n: "운전", d: "" }]], pf: [R.pf, [...R.pf, { id: "p9", n: "나이", ml: false }]], trMode: ["none", "give"], skill: [true, false], approve: ["auto", "need"], per_char: [0, 2] })).toEqual({ ok: true, data: { saved: true } });
    const v = (await call("co2", "w_char_get", C.ok)).data as CharView;
    expect(v.rules.stats[0]).toMatchObject({ id: "s2", n: "재빠름" });
    expect(v.stats, "이름과 차례가 바뀌어도 점수는 그대로").toEqual({ s1: 7, s2: 6, s3: 6, s4: 6 });
    expect(v.traits.t9, "새 특성은 1").toBe(1);
    const [p] = await sql`select rules from app.w_world_private where world_id = ${W.closed}`;
    expect((p!.rules as { memo: string }).memo, "묶음의 다른 칸은 그대로").toBe("CANARY-W2-RULES");
    // 캐릭터가 없는 세계에서는 다 바꿀 수 있어요 · 총점은 주스탯 수와 맞아야
    const free = (p2: Record<string, [unknown, unknown]>) => call("member1", "w_save", W.guest, Object.fromEntries(Object.entries(p2).map(([k, [from, to]]) => [k, { from, to }])), key());
    expect(await free({ stats: [R.stats, R.stats.slice(0, 2)] }), "주스탯 둘에 총점 25").toEqual(bad("total"));
    expect(await free({ stats: [R.stats, R.stats.slice(0, 2)], total: [25, 12] })).toEqual({ ok: true, data: { saved: true } });
    for (const s of [[], [{ id: "s1", n: "", d: "" }], [{ id: "s1", n: "힘", d: "" }, { id: "s2", n: " 힘 ", d: "" }], [{ id: "S!", n: "힘", d: "" }], Array.from({ length: 9 }, (_, i) => ({ id: `s${i}`, n: `스${i}`, d: "" }))])
      expect(await free({ stats: [R.stats.slice(0, 2), s] }), JSON.stringify(s)).toEqual(bad("stats"));
  },
  Y35: async () => {
    const G = (o: Record<string, unknown>) => goodChar("새사람", o);
    await tempPic(sql, "f-other", id("co"));
    await tempPic(sql, "f-video", id("member2"), "video/mp4");
    const cases: [string, unknown, string][] = [
      ["이름 없음", G({ name: "  " }), "name"],
      ["이름이 김", G({ name: "가".repeat(CHAR_LIMITS.name + 1) }), "name"],
      ["총점 모자람", G({ stats: { s1: 6, s2: 6, s3: 6, s4: 6 } }), "stats"],
      ["총점 넘침", G({ stats: { s1: 8, s2: 6, s3: 6, s4: 6 } }), "stats"],
      ["범위 밖", G({ stats: { s1: 13, s2: 10, s3: 1, s4: 1 } }), "stats"],
      ["음수", G({ stats: { s1: 10, s2: 10, s3: 10, s4: -5 } }), "stats"],
      ["소수", G({ stats: { s1: 7.5, s2: 5.5, s3: 6, s4: 6 } }), "stats"],
      ["빠진 칸", G({ stats: { s1: 10, s2: 10, s3: 5 } }), "stats"],
      ["모르는 스탯", G({ stats: { s1: 6, s2: 6, s3: 6, s4: 6, s9: 1 } }), "stats"],
      ["모르는 프로필 칸", G({ profile: { zz: "x" } }), "profile"],
      ["긴 프로필", G({ profile: { p1: "가".repeat(CHAR_LIMITS.line + 1) } }), "profile"],
      ["스킬 빔", G({ skill: { n: "x", d: " " } }), "skill"],
      ["남의 사진", G({ pic: { file: "f-other" } }), "pic"],
      ["남의 캐릭터 사진", G({ pic: { file: C.okPic } }), "pic"],
      ["내 다른 캐릭터의 사진", G({ pic: { file: C.waitPic } }), "pic"],
      ["그림이 아닌 파일", G({ pic: { file: "f-video" } }), "pic"],
      ["없는 사진", G({ pic: { file: "no-such" } }), "pic"],
      ["같은 이름(기다리는 남의 캐릭터 · 큰 작은 글자)", G({ name: "canary-co" }), "name_taken"],
      ["아무것도 아님", null, "name"],
    ];
    const n = await chars(W.closed);
    for (const [say, raw, field] of cases) expect(await make("member2", W.closed, raw), say).toEqual(bad(field));
    // 특성 포인트를 나누는 세계 — 다 나눠야 해요
    await sql`update app.w_world_private set rules = ${sql.json({ v: 1, trMode: "give", trN: 3 })} where world_id = ${W.closed}`;
    for (const t of [{ t1: 1, t2: 1, t3: 1 }, { t1: 5, t2: 1, t3: 1 }, { t1: 4 }]) expect(await make("member2", W.closed, G({ traits: t }))).toEqual(bad("traits"));
    expect(await chars(W.closed)).toBe(n);
    expect([await file("f-other"), await file(C.okPic)].map((f) => f!.state)).toEqual(["temp", "w_char"]);
    expect((await make("member2", W.closed, G({ traits: { t1: 4, t2: 1, t3: 1 } }))).ok).toBe(true);
  },
  Y36: async () => {
    for (const who of peopleOf(line("Y36"))) expect(await call(who, "w_leave", W.closed, key()), who).toEqual(DENY);
    await sql`update app.w_worlds set status = 'done' where id = ${W.closed}`;
    expect(await call("co2", "w_leave", W.closed, key()), "완결한 세계").toEqual(DENY);
    await sql`update app.w_worlds set status = 'live' where id = ${W.closed}`;
    await addChar(sql, { id: "c-co2-w", owner: id("co2"), name: "또하나", state: "wait" });
    expect(await call("co2", "w_leave", W.closed, key())).toEqual({ ok: true, data: { done: true } });
    expect(await ch(C.ok)).toMatchObject({ owner_id: null, name: "CANARY-CO", pic: null, profile: {}, stats: {}, traits: {}, skill_req: null, state: "ok" });
    expect(await ch("c-co2-w")).toBeUndefined();
    expect(await part(W.closed, "co2")).toBeUndefined();
    expect(await file(C.okPic), "사진도 지워져요").toBeUndefined();
    expect(await call("co2", "w_char_get", C.ok), "나간 사람은 더는 못 봐요").toEqual(NONE);
    // 나간 이름은 다시 쓸 수 있어요
    expect((await make("co2", W.closed, goodChar("CANARY-CO"))).ok).toBe(true);
  },
  Y37: async () => {
    const old = await asked(C.rej);
    expect((await make("member2", W.closed, goodChar("고친이름", { pic: { file: C.rejPic } }), C.rej)).ok).toBe(true);
    await sql`update app.w_characters set state = 'wait', approved_at = null, asked_at = now() where id = ${C.rej}`;
    for (const ok of [true, false]) expect(await call("member1", "w_char_decide", C.rej, old, ok, "이유", key())).toEqual(stop("late"));
    for (const why of [null, "", "  ", "가".repeat(CHAR_LIMITS.reason + 1), 7]) expect(await call("member1", "w_char_decide", C.rej, await asked(C.rej), false, why, key()), String(why)).toEqual(bad("why"));
    expect((await ch(C.rej))!.state).toBe("wait");
    expect(await file(C.rejPic), "고쳐도 같은 사진이면 그대로").toMatchObject({ w_ref: C.rej });
  },
  "R4-char": async () => {
    await sql`update app.w_worlds set approve = 'need' where id = ${W.guest}`;
    for (let i = 0; i < 4; i++) {
      const rs = await Promise.all([make("member2", W.guest, goodChar(`겹침${i}`)), make("co", W.guest, goodChar(`겹침${i}`))]);
      expect(rs.filter((r) => r.ok).length, `${i}번째`).toBe(1);
      expect(rs.find((r) => !r.ok)).toEqual(bad("name_taken"));
    }
    const k = key();
    const twice = await Promise.all([make("co2", W.guest, goodChar("한번만"), null, k), make("co2", W.guest, goodChar("한번만"), null, k)]);
    expect(twice[0]).toEqual(twice[1]);
    expect((await sql`select 1 from app.w_characters where world_id = ${W.guest} and owner_id = ${id("co2")}`).length).toBe(1);
  },
  "R5-char": async () => {
    await sql`update app.w_worlds set max_people = 1 where id in (${W.guest}, ${W.orphan})`;
    const rs = await Promise.all([make("member2", W.guest, goodChar("왼쪽")), make("co", W.guest, goodChar("오른쪽"))]);
    expect(rs.filter((r) => r.ok).length).toBe(1);
    expect(rs.find((r) => !r.ok)).toEqual(stop("full"));
    expect(await people(W.guest)).toBe(1);
    // 승인을 기다리던 둘을 동시에 승인
    await sql`update app.w_worlds set gm_id = ${id("member1")} where id = ${W.orphan}`;
    for (const who of ["member2", "co"] as const) await addChar(sql, { id: `c-r5-${who}`, world: W.orphan, owner: id(who), name: `기다림 ${who}`, state: "wait" });
    const ds = await Promise.all((["member2", "co"] as const).map(async (who) => call("member1", "w_char_decide", `c-r5-${who}`, await asked(`c-r5-${who}`), true, null, key())));
    expect(ds.filter((r) => r.ok).length).toBe(1);
    expect(ds.find((r) => !r.ok)).toEqual(stop("full"));
    expect(await people(W.orphan)).toBe(1);
  },
  "R6-char": async () => {
    for (let i = 0; i < 4; i++) {
      const c = `c-r6-${i}`;
      await addChar(sql, { id: c, owner: id("owner"), name: `겹쳐${i}`, state: "wait" });
      const at = await asked(c);
      const rs = await Promise.all([call("member1", "w_char_decide", c, at, true, null, key()), call("co", "w_char_decide", c, at, false, "안 돼요", key())]);
      expect(rs.filter((r) => r.ok).length).toBe(1);
      expect(rs.find((r) => !r.ok)).toEqual(stop("late"));
      const won = rs.findIndex((r) => r.ok) === 0 ? "ok" : "rejected";
      expect((await ch(c))!.state).toBe(won);
    }
    await addChar(sql, { id: "c-r6-x", owner: id("member2"), name: "취소겹침", state: "wait" });
    const at = await asked("c-r6-x");
    const [d, x] = await Promise.all([call("member1", "w_char_decide", "c-r6-x", at, true, null, key()), call("member2", "w_char_cancel", "c-r6-x", key())]);
    expect([d.ok, x.ok].filter(Boolean).length).toBe(1);
    if (d.ok) expect(x).toEqual(stop("late"));
    else expect(await ch("c-r6-x")).toBeUndefined();
  },
};

describe("정답지 — 세계형 W1-③", () => {
  const mine = SHEET.filter((l) => l.since === "W1-3" && (l.via.includes("api") || l.via.includes("inner")));
  it("정답지의 줄과 해 보는 일이 하나도 빠짐없이 맞아요", () => {
    expect(Object.keys(PROBES).sort()).toEqual(mine.map((l) => l.id).sort());
  });
  it.each(mine.map((l) => [l.id, l.say] as const))("%s: %s", async (n) => {
    await PROBES[n]!();
  });
});

describe("캐릭터의 흐름", () => {
  it("만들던 것은 저절로 저장되고 · 이름이 겹치면 미리 알려 주고 · 신청하면 지워져요(사진은 캐릭터로 옮겨 붙고 안 쓰는 사진은 지워져요)", async () => {
    await tempPic(sql, "f-a", id("co"));
    await tempPic(sql, "f-b", id("co"));
    const desk = (await call("co", "w_char_desk", W.guest, null)).data as CharDesk;
    expect(desk).toMatchObject({ draft: null, first: true, redo: null, stop: null, rules: RULES_0, world: { instant: true, notice: "CANARY-W4-NOTICE 주의" } });
    const save = (raw: unknown) => call("co", "w_char_draft_save", W.guest, null, raw);
    expect((await save({ name: "하나", pic: { file: "f-a" }, step: 1 })).data).toMatchObject({ taken: false });
    expect(await file("f-a")).toMatchObject({ state: "w_char", w_ref: "draft", world_id: W.guest });
    expect((await save({ name: "하나", pic: { file: "f-b" }, step: 2 })).ok).toBe(true);
    expect(await file("f-a"), "바꾼 사진은 지워져요").toBeUndefined();
    await addChar(sql, { id: "c-x", world: W.guest, owner: id("owner"), name: "하나", state: "wait" });
    expect((await save({ name: "하나", pic: { file: "f-b" } })).data).toMatchObject({ taken: true });
    // 넘친 글 · 모르는 칸은 다듬어져요
    await save({ name: "가".repeat(40), pic: { file: "f-b" }, profile: { p1: "나".repeat(99), zz: "x" }, stats: { s1: 10, s2: 10, s3: 10, s4: 10 }, evil: 1 });
    const d = ((await call("co", "w_char_desk", W.guest, null)).data as CharDesk).draft!;
    expect(d).toMatchObject({ name: "가".repeat(CHAR_LIMITS.name), profile: { p1: "나".repeat(CHAR_LIMITS.line) }, stats: { s1: 1, s2: 1, s3: 1, s4: 1 } });
    expect(JSON.stringify(d)).not.toContain("evil");
    expect(((await call("co", "w_list", W.board)).data as { cards: { id: string; apply: unknown }[] }).cards.find((c) => c.id === W.guest)!.apply).toBe("draft");
    const r = await make("co", W.guest, goodChar("둘", { pic: { file: "f-b", crop: { zoom: 150, x: 20, y: 50 } } }));
    expect(r).toMatchObject({ ok: true, data: { state: "ok" } });
    expect(await file("f-b")).toMatchObject({ w_ref: (r.data as { id: string }).id });
    expect((await sql`select 1 from app.w_char_drafts where member_id = ${id("co")}`).length).toBe(0);
    expect((await call("co", "w_get", W.guest)).data as WorldDetail).toMatchObject({ seat: "in", joined: true, n: 1, apply: null, draft: null, mine: [{ name: "둘", state: "ok", pic: { file: "f-b", crop: { zoom: 150, x: 20, y: 50 } } }] });
  });

  it("승인이 필요한 세계: 신청 → GM에게 알림 → 거절(이유) → 고쳐서 다시 신청 → 승인 → 그제서야 인원에 세요", async () => {
    await sql`update app.w_worlds set approve = 'need' where id = ${W.guest}`;
    await sql`insert into app.w_world_people (world_id, member_id, co_gm, co_at) values (${W.guest}, ${id("co")}, true, now())`;
    const r = await make("member2", W.guest, goodChar("첫이름"));
    const c = (r.data as { id: string; state: string }).id;
    expect(r.data).toEqual({ id: c, state: "wait" });
    expect([await notes("member1"), await notes("co")], "GM 쪽 모두에게").toEqual([[{ kind: "w_char_wait", what: null, count: 1 }], [{ kind: "w_char_wait", what: null, count: 1 }]]);
    expect(await people(W.guest)).toBe(0);
    expect((await call("member2", "w_get", W.guest)).data as WorldDetail).toMatchObject({ seat: null, apply: "wait", n: 0 });
    expect(await call("co", "w_char_decide", c, await asked(c), false, " 배경이 안 맞아요 ", key())).toMatchObject({ ok: true, data: { state: "rejected" } });
    expect(await notes("member2")).toEqual([{ kind: "w_join", what: "rejected", count: 1 }]);
    const desk = (await call("member2", "w_char_desk", W.guest, c)).data as CharDesk;
    expect(desk).toMatchObject({ redo: { id: c, why: "배경이 안 맞아요" }, first: false, draft: { name: "첫이름" } });
    // 고치던 것은 새로 만드는 것과 따로 저장돼요
    await call("member2", "w_char_draft_save", W.guest, c, { ...desk.draft, name: "둘째이름" });
    await call("member2", "w_char_draft_save", W.guest, null, { name: "다른것" });
    expect(((await call("member2", "w_char_desk", W.guest, c)).data as CharDesk).draft!.name).toBe("둘째이름");
    expect(await make("member2", W.guest, goodChar("둘째이름", { stats: { s1: 10, s2: 10, s3: 4, s4: 1 } }), c)).toEqual({ ok: true, data: { id: c, state: "wait" } });
    expect(((await call("member2", "w_char_desk", W.guest, null)).data as CharDesk).draft!.name, "새로 만들던 것은 그대로").toBe("다른것");
    expect(await ch(c)).toMatchObject({ name: "둘째이름", reject_reason: null, stats: { s1: 10, s2: 10, s3: 4, s4: 1 } });
    expect((await call("member1", "w_char_decide", c, await asked(c), true, null, key())).ok).toBe(true);
    expect(await ch(c)).toMatchObject({ state: "ok", approved_by: id("member1") });
    expect([await people(W.guest), await part(W.guest, "member2")]).toEqual([1, "in"]);
    expect(await notes("member2")).toEqual([{ kind: "w_join", what: "rejected", count: 1 }, { kind: "w_join", what: "approved", count: 1 }]);
    const list = (await call("member2", "notify_list")).data as { items?: { kind: string; title: string; gone: boolean }[] } | { kind: string }[];
    const items = Array.isArray(list) ? list : list.items!;
    expect(items.filter((n) => n.kind === "w_join").every((n) => (n as { title?: string }).title === "열린 세계 CANARY-W4")).toBe(true);
  });

  it("GM의 \"승인을 기다리는 캐릭터 N명\" = 아직 안 정한 신청만 — 알림을 안 누르고 정해도 · 취소해도 · 나가도 빠져요(고침 2026-12-17)", async () => {
    await sql`update app.w_worlds set approve = 'need' where id = ${W.guest}`;
    await sql`insert into app.w_world_people (world_id, member_id, co_gm, co_at) values (${W.guest}, ${id("co")}, true, now())`;
    const open = async (who: Person) => (await sql`select count from app.notifications where to_id = ${id(who)} and group_key = ${`w_char_wait:${W.guest}`} and read_at is null`).map((r) => r.count as number);
    const apply = async (who: Person, name: string) => ((await make(who, W.guest, goodChar(name))).data as { id: string }).id;
    const a = await apply("member2", "하나");
    expect([await open("member1"), await open("co")]).toEqual([[1], [1]]);
    expect((await call("member1", "w_char_decide", a, await asked(a), true, null, key())).ok).toBe(true);
    expect([await open("member1"), await open("co")], "알림을 안 눌러도 읽음(공동 GM도)").toEqual([[], []]);
    const b = await apply("owner", "둘");
    expect(await open("member1"), "이미 승인한 것은 안 세요").toEqual([1]);
    const c = await apply("co2", "셋");
    expect([await open("member1"), await open("co")]).toEqual([[2], [2]]);
    expect((await call("co", "w_char_decide", b, await asked(b), false, "다음에", key())).ok).toBe(true);
    expect(await open("member1"), "거절한 것은 빠짐").toEqual([1]);
    expect((await call("co2", "w_char_cancel", c, key())).ok).toBe(true);
    expect([await open("member1"), await open("co")], "취소").toEqual([[], []]);
    // 종 모양에서 읽은 뒤의 신청만 — 읽어 둔 신청은 다시 안 세요
    const d = await apply("co2", "넷");
    expect((await call("member1", "notify_read", "all")).ok).toBe(true);
    await apply("owner", "다섯");
    expect([await open("member1"), await open("co")], "읽은 GM은 1 · 안 읽은 공동 GM은 2").toEqual([[1], [2]]);
    expect((await call("co", "w_char_decide", d, await asked(d), true, null, key())).ok).toBe(true);
    expect([await open("member1"), await open("co")]).toEqual([[1], [1]]);
    // 나가면 기다리던 신청도 빠져요
    await apply("co2", "여섯");
    expect([await open("member1"), await open("co")]).toEqual([[2], [2]]);
    expect((await call("co2", "w_leave", W.guest, key())).ok).toBe(true);
    expect([await open("member1"), await open("co")]).toEqual([[1], [1]]);
  });

  it("GM · 공동 GM의 자기 캐릭터는 승인 없이 · 인원에 세고 · GM이 하는 일은 그대로 · 공동 GM에서 빠져도 참여는 남아요", async () => {
    await sql`update app.w_worlds set approve = 'need' where id = ${W.closed}`;
    const n = await people(W.closed);
    for (const who of ["member1", "co"] as const) expect(await make(who, W.closed, goodChar(`지휘 ${who}`))).toMatchObject({ ok: true, data: { state: "ok" } });
    expect(await people(W.closed)).toBe(n + 2);
    const d = (await call("member1", "w_get", W.closed)).data as WorldDetail;
    expect(d).toMatchObject({ seat: "gm", joined: true });
    expect(d.faces[0]).toMatchObject({ seat: "gm", chars: 1, names: ["지휘 member1"] });
    expect((await call("member1", "w_cogm_set", W.closed, id("co"), false, key())).ok).toBe(true);
    expect(await part(W.closed, "co")).toBe("in");
    expect((await call("co", "w_get", W.closed)).data as WorldDetail).toMatchObject({ seat: "in", gm_side: null });
  });

  it("신청해 둔 사람의 초대는 GM도 본인도 못 없애요(세계 전용 멤버가 자기 신청을 못 보게 되는 일 0) · 취소하면 초대는 남아요", async () => {
    await sql`update app.w_worlds set approve = 'need' where id = ${W.closed}`;
    await sql`insert into app.w_world_people (world_id, member_id, part) values (${W.closed}, ${id("world_only")}, 'invited')`;
    const c = ((await make("world_only", W.closed, goodChar("전용"))).data as { id: string }).id;
    expect(await call("member1", "w_invite_cancel", W.closed, id("world_only"), key())).toEqual(stop("applied"));
    expect(await call("world_only", "w_invite_decline", W.closed, key())).toEqual(stop("applied"));
    const p = (await call("member1", "w_invite_people", W.closed)).data as { id: string; applied: boolean }[];
    expect(p.find((x) => x.id === id("world_only"))!.applied).toBe(true);
    expect((await call("world_only", "w_char_cancel", c, key())).ok).toBe(true);
    expect([await ch(c), await part(W.closed, "world_only")]).toEqual([undefined, "invited"]);
    expect((await call("world_only", "w_invite_decline", W.closed, key())).ok).toBe(true);
  });

  it("완결한 세계: 승인 · 프로필 고치기는 막혀요(보이되 까닭) · 신청 취소는 돼요", async () => {
    await sql`update app.w_worlds set status = 'done' where id = ${W.closed}`;
    expect(await call("member1", "w_char_decide", C.wait, await asked(C.wait), true, null, key())).toEqual(stop("world_done"));
    expect(await call("co2", "w_char_edit", C.ok, { profile: {} }, key())).toEqual(stop("world_done"));
    expect(await call("member2", "w_char_desk", W.closed, C.rej)).toMatchObject({ ok: true, data: { stop: "world_done" } });
    expect(await make("member2", W.closed, goodChar("늦음"), C.rej)).toEqual(stop("world_done"));
    expect((await call("member2", "w_char_cancel", C.wait, key())).ok).toBe(true);
    expect(await file(C.waitPic)).toBeUndefined();
  });

  it("사진 바꾸기 · 지우기: 옛 사진은 지워지고 · 남의 사진은 거절", async () => {
    await tempPic(sql, "f-new", id("co2"));
    await tempPic(sql, "f-x", id("co"));
    expect(await call("co2", "w_char_edit", C.ok, { pic: { file: "f-x" } }, key())).toEqual(bad("pic"));
    expect((await call("co2", "w_char_edit", C.ok, { pic: { file: "f-new" } }, key())).ok).toBe(true);
    expect([await file(C.okPic), await file("f-new")]).toEqual([undefined, { state: "w_char", w_ref: C.ok, world_id: W.closed }]);
    // 맞추기: 같은 사진에 모양만 — 파일은 그대로 있고, 보는 사람에게도 그 모양으로
    const crop = { zoom: 200, x: 0, y: 100 };
    expect((await call("co2", "w_char_edit", C.ok, { pic: { file: "f-new", crop } }, key())).ok).toBe(true);
    expect(await file("f-new")).toMatchObject({ w_ref: C.ok });
    expect((await call("member1", "w_char_get", C.ok)).data).toMatchObject({ pic: { file: "f-new", crop } });
    expect(await call("co2", "w_char_edit", C.ok, { pic: { file: "f-new", url: "x" } }, key())).toEqual(bad("pic"));
    expect((await call("co2", "w_char_edit", C.ok, { pic: null }, key())).ok).toBe(true);
    expect([(await ch(C.ok))!.pic, await file("f-new")]).toEqual([null, undefined]);
  });

  it("세계형을 끄면 캐릭터 문도 모두 닫혀요(누구에게나 같은 답) · 없는 세계와 못 보는 세계는 같은 답", async () => {
    const doors: [string, unknown[]][] = [["w_char_desk", [W.closed, null]], ["w_char_draft_save", [W.closed, null, {}]], ["w_char_draft_drop", [W.closed, null]], ["w_char_make", [W.closed, null, {}, key()]], ["w_char_cancel", [C.wait, key()]], ["w_char_get", [C.ok]], ["w_char_edit", [C.ok, {}, key()]], ["w_char_decide", [C.wait, "", true, null, key()]], ["w_leave", [W.closed, key()]]];
    for (const [d, a] of doors) expect(await call("owner", d, ...[a[0] === W.closed ? W.prep : "no-such", ...a.slice(1, -1), ...(d === "w_char_get" ? [] : [key()])]), `${d} 못 보는 것`).toEqual(NONE);
    await sql`update app.w_home set use_world = false`;
    for (const who of ["member1", "member2", "co2"] as const) for (const [d, a] of doors) expect(await call(who, d, ...a.slice(0, -1), d === "w_char_get" ? a[0] : d.startsWith("w_char_d") && d !== "w_char_decide" ? a.at(-1) : key()), `${who} ${d}`).toEqual(stop("world_off"));
    for (const who of PEOPLE) if (who !== "left") for (const t of ["w_characters", "w_char_drafts"]) expect((await inner(who, `select * from app.${t}`)).length, `${who} ${t}`).toBe(0);
  });

  it("세계를 진짜 지우면 캐릭터 · 만들던 것 · 사진이 모두 없어져요", async () => {
    await addPic(sql, "f-loose", "draft", id("co2"));
    await sql`update app.w_worlds set deleted_at = now(), deleted_by = ${id("member1")} where id = ${W.closed}`;
    expect((await call("owner", "trash_purge", [W.closed])).ok).toBe(true);
    for (const t of ["w_characters", "w_char_drafts"]) expect((await sql`select 1 from ${sql(`app.${t}`)}`).length, t).toBe(0);
    expect((await sql`select 1 from app.files where state = 'w_char'`).length).toBe(0);
  });
});
