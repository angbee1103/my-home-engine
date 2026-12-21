import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { _setHashCostForTests } from "@/lib/server/password";
import { WORLD_INVITE } from "@/lib/world/limits";
import type { InvitePerson, LinkLook, MyWorld, WorldDetail, WorldLink } from "@/lib/world/types";
import { SHEET } from "../access/sheet";
import { PEOPLE, peopleOf, type Person } from "../access/types";
import { PERSON_ID } from "../seed/people";
import { SEED_HASH_LOGN, delegatesOf } from "../seed/seedDb";
import { W, clearWorlds, seedWorlds } from "../seed/worldSeed";
import { browserKit, restoreDb, snapshotDb, type Browser, type LOGIN, type Snap } from "./browser";
import { asReader, connect } from "./helpers";

/**
 * 정답지 — 세계형 W1-②(초대 · 세계 초대 링크 · 세계 전용 멤버를 주는 길)의 줄을 서버 문과 "그 사람으로 내려가 읽기"에 해 봐요.
 * 줄마다 해 보는 일은 PROBES에 줄 번호로 있어요(빠지면 떨어져요). can 줄은 tests/unit/world-can.test.ts.
 * 자리(worldSeed): 멤버 1 = 모든 세계의 GM · 멤버 2 = prep · closed · guest의 공동 GM · 세계 전용 멤버 = invite에 참여 · 둘째 공동 작성자 = closed에 초대받음
 */
const sql = connect(10);
_setHashCostForTests(SEED_HASH_LOGN);
const { Browser } = browserKit(sql);
const id = (who: Person) => PERSON_ID[who]!;
const DENY = { ok: false, error: "forbidden" };
const NONE = { ok: false, error: "notfound" };
const OFF = { ok: false, error: "blocked", reason: "world_off" };
const BAD = { ok: false, error: "invalid", fields: ["link"] };
const WAIT = { ok: false, error: "blocked", reason: "not_started" };
const line = (n: string) => SHEET.find((l) => l.id === n)!;
let seq = 0;
const key = () => `t-inv-${String(++seq).padStart(16, "0")}`;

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
const setDelegates = (spec: Parameters<typeof delegatesOf>[0]) => sql`update app.home_private set delegates = ${sql.json(delegatesOf(spec))}`;
const noLeak = (n: string, body: unknown, who: string) => {
  for (const c of line(n).leak ?? []) expect(JSON.stringify(body), `${n} ${who}에게 ${c}`).not.toContain(c);
};
const row = async (world: string, who: string) => (await sql`select part, co_gm, invited_by, invited_via from app.w_world_people where world_id = ${world} and member_id = ${who}`)[0];
const claims = async () => (await sql`select count(*)::int as n from app.w_invite_claims`)[0]!.n as number;

/** 링크 하나(값을 정해서 바로 넣어요) */
const tok = (c: string) => c.repeat(32).slice(0, 32);
let linkSeq = 0;
async function link(token: string, o: Partial<{ world: string; by: string | null; expires: Date | null; uses: number | null }> = {}): Promise<string> {
  const lid = `l-${++linkSeq}`;
  await sql`insert into app.w_invites (id, world_id, token, made_by, expires_at, uses_left) values (${lid}, ${o.world ?? W.closed}, ${token}, ${o.by === undefined ? id("member1") : o.by}, ${o.expires ?? null}, ${o.uses === undefined ? null : o.uses})`;
  return lid;
}
const uses = async (lid: string) => (await sql`select uses_left from app.w_invites where id = ${lid}`)[0]?.uses_left as number | null | undefined;
let joinSeq = 0;
/** 가입 신청 하나(늘 새 브라우저 · 새 접속한 곳) */
async function apply(world_link: string | undefined, extra: Record<string, unknown> = {}) {
  const n = ++joinSeq;
  const b = new Browser();
  const login_id = `newbie${n}`;
  const r = (await b.call("join_apply", { nickname: `새사람${n}`, login_id, password: "long-enough-pw-1", password2: "long-enough-pw-1", age_ok: true, world_link, ...extra })).body;
  const [m] = await sql`select id from app.members where login_id = ${login_id} and role = 'pending'`;
  return { b, r, id: (m?.id as string | undefined) ?? "" };
}

beforeAll(async () => {
  snap = await snapshotDb(sql);
});
beforeEach(async () => {
  await restoreDb(sql, snap);
  browsers = new Map();
  await setDelegates("all");
  await sql`delete from app.rate_counters`;
  await seedWorlds(sql);
});
afterAll(async () => {
  await clearWorlds(sql);
  await restoreDb(sql, snap);
  await sql.end();
});

const PROBES: Record<string, () => Promise<void>> = {
  M6: async () => {
    // 참여하는 문은 W1-③ — 여기서는 "초대받으면 그 세계가 보인다"까지
    expect(await call("world_only", "w_get", W.closed)).toEqual(NONE);
    expect(await call("member1", "w_invite_send", W.closed, [id("world_only")], key())).toEqual({ ok: true, data: { n: 1 } });
    expect(((await call("world_only", "w_get", W.closed)).data as WorldDetail).seat).toBe("invited");
    // "멤버부터" 게시판의 세계도 초대받으면 열려요(게시판 이름은 안 실려요)
    await call("member1", "w_invite_send", W.guestOnMemberBoard, [id("world_only")], key());
    const l = await call("world_only", "w_list", W.boardMember);
    expect((l.data as { cards: { id: string }[] }).cards.map((c) => c.id)).toEqual([W.guestOnMemberBoard]);
    expect(JSON.stringify(l)).not.toContain("멤버 세계");
  },
  M8: async () => {
    await sql`delete from app.w_world_people where world_id = ${W.closed}`;
    for (const who of peopleOf(line("M8"))) {
      await sql`insert into app.w_world_people (world_id, member_id, part) values (${W.closed}, ${id(who)}, 'invited')`;
      const got = await asReader(sql, id(who), (tx) => tx`select app.w_inside_worlds() as inside, app.w_visible_worlds() as seen`);
      const r = got.kind === "rows" ? got.rows[0]! : {};
      expect(r.inside, who).not.toContain(W.closed);
      expect(r.seen, who).toContain(W.closed);
    }
  },
  M14: async () => {
    await sql`delete from app.w_world_people where world_id = ${W.closed}`; // 이어진 사람에게는 그 세계로 가는 길이 나와서(따로 봐요)
    const past = new Date(Date.now() - 60_000);
    await link(tok("a"), { expires: past });
    await link(tok("b"), { uses: 0 });
    const gone = await link(tok("c"));
    await sql`delete from app.w_invites where id = ${gone}`;
    await link(tok("d"), { world: W.trashed });
    await link(tok("e"), { world: W.memberOnly });
    await sql`update app.w_worlds set status = 'done' where id = ${W.memberOnly}`;
    await link(tok("f"), { world: W.trashedPrep });
    const bad = [tok("z"), "짧음", "", 3, null, tok("a"), tok("b"), tok("c"), tok("d"), tok("e"), tok("f")];
    for (const who of peopleOf(line("M14")))
      for (const t of bad) {
        const r = await call(who, "w_link_look", t);
        expect(r, `${who} 보기 ${String(t)}`).toEqual(BAD);
        if (who === "guest") continue;
        expect(await call(who, "w_link_use", t, key()), `${who} 받기 ${String(t)}`).toEqual(BAD);
      }
    for (const t of bad.filter((x) => x !== null)) expect((await apply(t as string)).r, `신청 ${String(t)}`).toEqual(BAD);
    // 글자 하나까지(머리말도)
    const raw = async (t: string) => {
      const r = await new Browser().call("w_link_look", t);
      return JSON.stringify({ s: r.status, b: r.body, h: [...r.headers.entries()].filter(([k]) => k !== "date") });
    };
    const first = await raw(tok("z"));
    for (const c of ["a", "b", "c", "d", "e"]) expect(await raw(tok(c)), c).toBe(first);
    // 맞는 링크 = 세계 이름 하나뿐
    await link(tok("g"));
    expect(await call("guest", "w_link_look", tok("g"))).toEqual({ ok: true, data: { name: "닫힌 세계 CANARY-W2", state: "new" } });
    await sql`update app.w_home set use_world = false`;
    for (const t of [tok("g"), tok("z")]) expect(await call("guest", "w_link_look", t), "세계형을 끈 홈").toEqual(OFF);
    expect((await apply(tok("g"))).r, "끈 홈의 신청은 링크가 안 맞는 것으로").toEqual(BAD);
  },
  "M14-closed": async () => {
    await link(tok("g"));
    await sql`update app.home_public set join_mode = 'closed'`;
    expect((await apply(tok("g"))).r).toEqual({ ok: false, error: "blocked", reason: "join_closed" });
    expect(await claims()).toBe(0);
    await sql`update app.home_public set join_mode = 'invite'`;
    expect((await apply(undefined)).r, "코드도 링크도 없음").toEqual({ ok: false, error: "invalid", fields: ["invite"] });
    const a = await apply(tok("g"));
    expect(a.r).toEqual({ ok: true, data: { status: "pending" } });
    expect(await claims()).toBe(1);
  },
  M15: async () => {
    for (const who of peopleOf(line("M15"))) {
      // 세계 전용 멤버는 closed를 못 봐서 없는 것처럼 · 참여 중인 invite 세계에서는 거절
      const [w, want] = who === "guest" || who === "world_only" ? [W.closed, who === "guest" ? DENY : NONE] : [W.closed, DENY];
      if (who === "member2") await sql`delete from app.w_world_people where member_id = ${id("member2")}`;
      expect(await call(who, "w_link_make", w, {}, key()), who).toEqual(want);
    }
    expect(await call("world_only", "w_link_make", W.invite, {}, key()), "참여자").toEqual(DENY);
    expect(await call("co2", "w_link_make", W.closed, {}, key()), "초대받은 사람").toEqual(DENY);
    // GM · 공동 GM은 돼요
    await seedWorlds(sql);
    for (const who of ["member1", "member2"] as const) expect((await call(who, "w_link_make", W.closed, { days: 30, uses: 1 }, key())).ok, who).toBe(true);
    const mine = (await call("member2", "w_link_list", W.closed)).data as WorldLink[];
    expect(mine.length).toBe(2);
    expect(Object.keys(mine[0]!).sort()).toEqual(["by", "expires_at", "id", "made_at", "token", "uses_left"]);
    expect(mine[0]!.token).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect((await sql`select count(*)::int as n from app.w_requests where result::text like ${`%${mine[0]!.token}%`}`)[0]!.n, "번호표에 링크 값이 안 남아요").toBe(0);
  },
  "M15-delete": async () => {
    const lid = await link(tok("g"));
    await sql`delete from app.w_world_people where member_id = ${id("member2")}`;
    for (const who of peopleOf(line("M15-delete"))) expect(await call(who, "w_link_delete", W.closed, lid, key()), who).toEqual(who === "world_only" ? NONE : DENY);
    expect(await call("co2", "w_link_delete", W.closed, lid, key()), "초대받은 사람").toEqual(DENY);
    expect(await uses(lid), "그대로 있어요").toBeNull();
  },
  "M15-list": async () => {
    await link(tok("g"));
    await link(tok("g").replace(/^g/, "h"), { world: W.invite });
    await sql`delete from app.w_world_people where member_id = ${id("member2")}`;
    for (const who of peopleOf(line("M15-list"))) {
      const l = await call(who, "w_link_list", W.closed);
      expect(l, who).toEqual(who === "world_only" ? NONE : DENY);
      noLeak("M15-list", l, who);
      noLeak("M15-list", await call(who, "w_get", W.closed), who);
    }
    expect(await call("world_only", "w_link_list", W.invite), "참여자").toEqual(DENY);
  },
  "M15-inner": async () => {
    await link(tok("g"));
    await link(tok("h"), { world: W.invite });
    await sql`insert into app.w_invite_claims (member_id, world_id) values (${id("pending")}, ${W.closed})`;
    for (const who of PEOPLE) {
      const got = await asReader(sql, PERSON_ID[who], (tx) => tx`select world_id from app.w_invites order by world_id`);
      const want = who === "member1" ? [W.closed, W.invite] : who === "member2" ? [W.closed] : [];
      expect(got.kind === "rows" ? got.rows.map((r) => r.world_id) : [], who).toEqual(want);
      const c = await asReader(sql, PERSON_ID[who], (tx) => tx`select * from app.w_invite_claims`);
      expect(c.kind === "rows" ? c.rows.length : 0, `${who} 링크로 온 신청`).toBe(0);
    }
  },
  M16: async () => {
    await link(tok("g"));
    const a = await apply(tok("g"));
    for (const door of ["w_get", "w_list"]) {
      const r = (await a.b.call(door, door === "w_get" ? W.closed : W.board)).body;
      if (door === "w_get") expect(r).toEqual(NONE);
      noLeak("M16", r, "신청한 사람");
    }
    const got = await asReader(sql, a.id, (tx) => tx`select id from app.w_worlds where id = ${W.closed}`);
    expect(got.kind === "rows" && got.rows.length).toBe(0);
    expect((await a.b.call("w_mine")).body).toEqual(DENY);
    // 이미 승인을 기다리던 사람이 링크를 열어도 같아요
    expect(await call("pending", "w_link_use", tok("g"), key())).toEqual({ ok: true, data: { state: "waiting" } });
    expect(await call("pending", "w_get", W.closed)).toEqual(NONE);
    expect(await call("rejected", "w_link_use", tok("g"), key()), "거절된 사람").toEqual(DENY);
    // 승인되면(멤버로 받아도) 초대받음
    expect((await call("owner", "join_decide", a.id, { approve: true, to: "world_only" })).data).toEqual({ role: "world_only" });
    expect((await call("owner", "join_decide", id("pending"), { approve: true, to: "member" })).ok).toBe(true);
    for (const m of [a.id, id("pending")]) expect(await row(W.closed, m)).toMatchObject({ part: "invited", invited_via: "link", invited_by: id("member1") });
    expect(((await a.b.call("w_get", W.closed)).body.data as WorldDetail).seat, "다음 요청부터 바로").toBe("invited");
    expect(await claims()).toBe(0);
  },
  M18: async () => {
    for (const who of ["member1", "member2"] as const) {
      expect(await call(who, "w_invite_send", W.prep, [id("co")], key()), who).toEqual(WAIT);
      expect(await call(who, "w_link_make", W.prep, {}, key()), who).toEqual(WAIT);
      expect(await call(who, "w_invite_people", W.prep), who).toEqual(WAIT);
    }
    expect(await row(W.prep, id("co"))).toBeUndefined();
    await sql`update app.w_worlds set status = 'done' where id = ${W.closed}`;
    expect(await call("member1", "w_invite_send", W.closed, [id("co")], key())).toEqual(DENY);
    expect((await call("member1", "w_cogm_set", W.prep, id("co"), true, key())).ok, "공동 GM 넣기는 준비 중에도 돼요").toBe(true);
  },
  "M18-name": async () => {
    await sql`insert into app.w_invite_claims (member_id, world_id, made_by) values (${id("pending")}, ${W.prep}, ${id("member1")})`;
    for (const who of ["owner", "co"] as const) {
      const r = await call(who, "join_pending_list");
      noLeak("M18-name", r, who);
      expect(JSON.stringify(r), "링크로 왔다는 것은 알려요").toContain('"via":[{"world":null');
    }
    await sql`delete from app.w_world_people where world_id = ${W.prep}`;
    await sql`insert into app.w_world_people (world_id, member_id, part) values (${W.prep}, ${id("member2")}, 'invited')`;
    await sql`insert into app.notifications (id, to_id, kind, ref_kind, ref_id, group_key) values ('n-w1', ${id("member2")}, 'w_invite', 'world', ${W.prep}, 'w_invite:x')`;
    const n = await call("member2", "notify_list", {});
    noLeak("M18-name", n, "member2");
    expect(JSON.stringify(n)).toContain('"gone":true');
  },
  O11: async () => {
    for (const bad of [id("world_only"), id("pending"), id("rejected")]) {
      expect(await call("member1", "w_cogm_set", W.closed, bad, true, key())).toMatchObject({ error: "invalid" });
      expect(await call("member1", "w_gm_offer", W.closed, bad, key())).toMatchObject({ error: "invalid" });
      expect(await call("owner", "w_owner_set_gm", W.orphan, bad, key())).toMatchObject({ error: "invalid" });
    }
  },
  O12: async () => {
    await sql`delete from app.w_world_people where world_id = ${W.closed} and member_id = ${id("member2")}`;
    for (const who of peopleOf(line("O12"))) {
      const r = await call(who, "w_invite_people", W.closed);
      expect(r, who).toEqual(who === "world_only" ? NONE : DENY);
      noLeak("O12", r, who);
    }
    expect(await call("world_only", "w_invite_people", W.invite), "참여자").toEqual(DENY);
    const r = await call("member1", "w_invite_people", W.closed);
    const rows = r.data as InvitePerson[];
    expect(Object.keys(rows[0]!).sort()).toEqual(["applied", "id", "nickname", "seat", "world_only"]);
    const approved = (await sql`select id from app.members where role in ('owner', 'co', 'member', 'world_only')`).map((x) => x.id as string);
    expect(rows.map((x) => x.id).sort()).toEqual(approved.sort());
    // 가나다순 — DB의 언어 설정이 영어(en_US)여도(한글을 글자 수대로 섞어요 · 자동 시험의 DB가 그래요)
    expect(rows.map((x) => x.nickname)).toEqual(rows.map((x) => x.nickname).sort());
    expect(rows.filter((x) => x.world_only).map((x) => x.id)).toEqual([id("world_only")]);
    expect(rows.find((x) => x.id === id("co2"))!.seat).toBe("invited");
    noLeak("O12", r, "member1");
  },
  O14: async () => {
    // 멤버 2: closed · guest · prep의 공동 GM + orphan의 GM + closed를 맡아 달라는 요청 + invite에 참여 중
    await sql`update app.w_worlds set gm_id = ${id("member2")}, status = 'live' where id = ${W.orphan}`;
    await sql`insert into app.w_world_people (world_id, member_id, part) values (${W.invite}, ${id("member2")}, 'in')`;
    await sql`update app.w_world_people set part = 'in' where world_id = ${W.guest} and member_id = ${id("member2")}`;
    await call("member1", "w_gm_offer", W.closed, id("member2"), key());
    const b = await as("member2");
    expect((await b.call("w_get", W.prep)).body.ok).toBe(true);
    expect((await call("owner", "member_role", id("member2"), "world_only")).ok).toBe(true);
    expect((await sql`select count(*)::int as n from app.w_world_people where member_id = ${id("member2")} and co_gm`)[0]!.n).toBe(0);
    expect((await sql`select gm_id, status from app.w_worlds where id = ${W.orphan}`)[0]).toEqual({ gm_id: null, status: "rest" });
    expect((await sql`select gm_offer_to from app.w_world_private where world_id = ${W.closed}`)[0]!.gm_offer_to).toBeNull();
    for (const w of [W.invite, W.guest]) expect(await row(w, id("member2")), "참여하던 세계는 그대로").toMatchObject({ part: "in", co_gm: false });
    expect(await row(W.closed, id("member2"))).toBeUndefined();
    expect((await b.call("w_get", W.prep)).body, "다음 요청부터").toEqual(NONE);
    expect((await b.call("w_save", W.guest, { one: { from: "", to: "x" } }, key())).body).toEqual(DENY);
    expect((await sql`select action from app.audit_log where action = 'world.nogm'`).length, "주인이 새 GM을 정하게 관리 기록에").toBe(1);
    // 홈에서 나가면 손님
    expect((await call("owner", "member_kick", id("member2"))).ok).toBe(true);
    expect((await b.call("w_get", W.invite)).body).toEqual(NONE);
    expect((await b.call("w_mine")).body).toEqual(DENY);
  },
  O15: async () => {
    for (const act of ["member_role", "member_kick"] as const) {
      await restoreDb(sql, snap);
      browsers = new Map();
      await setDelegates("only:members");
      await seedWorlds(sql);
      await sql`update app.w_worlds set gm_id = ${id("member2")} where id = ${W.guest}`;
      await sql`delete from app.w_world_people where world_id = ${W.guest}`;
      await sql`insert into app.w_world_people (world_id, member_id, co_gm, co_at) values (${W.guest}, ${id("co")}, true, now())`;
      const r = act === "member_role" ? await call("co", act, id("member2"), "world_only") : await call("co", act, id("member2"));
      expect(r.ok, act).toBe(true);
      expect((await sql`select gm_id, status from app.w_worlds where id = ${W.guest}`)[0], act).toEqual({ gm_id: null, status: "rest" });
      expect(await row(W.guest, id("co")), "공동 GM 자리는 그대로").toMatchObject({ co_gm: true });
    }
  },
  Y28: async () => {
    await sql`delete from app.w_world_people where world_id = ${W.closed} and member_id = ${id("member2")}`;
    for (const who of peopleOf(line("Y28"))) {
      const want = who === "world_only" ? NONE : DENY;
      expect(await call(who, "w_invite_send", W.closed, [id("member2")], key()), who).toEqual(want);
    }
    expect(await call("co2", "w_invite_send", W.closed, [id("member2")], key()), "초대받은 사람").toEqual(DENY);
    for (const bad of [[id("pending")], [id("rejected")], ["no-such"], [id("member2"), id("pending")], [], "x", [3], Array.from({ length: 31 }, (_, i) => `m${i}`)])
      expect(await call("member1", "w_invite_send", W.closed, bad, key()), JSON.stringify(bad)).toEqual({ ok: false, error: "invalid", fields: ["members"] });
    expect(await row(W.closed, id("member2")), "하나라도 틀리면 아무도 초대 안 돼요").toBeUndefined();
  },
  "Y28-cancel": async () => {
    await sql`delete from app.w_world_people where world_id = ${W.closed} and member_id = ${id("member2")}`;
    for (const who of peopleOf(line("Y28-cancel"))) expect(await call(who, "w_invite_cancel", W.closed, id("co2"), key()), who).toEqual(who === "world_only" ? NONE : DENY);
    expect(await row(W.closed, id("co2"))).toMatchObject({ part: "invited" });
  },
  "Y28-decline": async () => {
    for (const who of peopleOf(line("Y28-decline"))) for (const w of [W.closed, W.guest, W.invite, W.prep, "no-such"]) expect(await call(who, "w_invite_decline", w, key()), `${who} ${w}`).toEqual(DENY);
    expect(await call("world_only", "w_invite_decline", W.invite, key()), "참여 중인 사람(나가기는 W1-③)").toEqual(DENY);
    expect(await call("member1", "w_invite_decline", W.closed, key()), "GM").toEqual(DENY);
    expect((await call("co2", "w_invite_decline", W.closed, key())).ok).toBe(true);
    expect(await row(W.closed, id("co2"))).toBeUndefined();
    expect(await call("co2", "w_invite_decline", W.closed, key()), "두 번째는 없는 초대").toEqual(DENY);
  },
  Y29: async () => {
    await link(tok("g"));
    const a = await apply(tok("g"));
    const note = (r: unknown) => ((r as { data?: unknown }).data as { id: string; via?: unknown }[]).find((x) => x.id === a.id)?.via;
    expect(note(await call("owner", "join_pending_list"))).toEqual([{ world: "닫힌 세계 CANARY-W2", by: expect.any(String) }]);
    await setDelegates("only:approve");
    expect(note(await call("co", "join_pending_list"))).toEqual([{ world: "닫힌 세계 CANARY-W2", by: expect.any(String) }]);
    await setDelegates("except:approve");
    for (const who of peopleOf(line("Y29"))) {
      const r = await call(who, "join_pending_list");
      expect(r, who).toEqual(DENY);
      const got = await asReader(sql, PERSON_ID[who], (tx) => tx`select * from app.w_claim_notes()`);
      expect(got.kind === "rows" ? got.rows.length : 0, `${who} 함수`).toBe(0);
    }
    await sql`update app.w_home set use_world = false`;
    expect(note(await call("owner", "join_pending_list")), "끈 동안에는 이름 0").toEqual([{ world: null, by: null }]);
  },
  Y30: async () => {
    for (const who of peopleOf(line("Y30"))) {
      expect(await call(who, "member_role", id("member2"), "world_only"), who).toEqual(DENY);
      expect(await call(who, "join_decide", id("pending"), { approve: true, to: "world_only" }), who).toEqual(DENY);
    }
    await setDelegates("except:members");
    expect(await call("co", "member_role", id("member2"), "world_only")).toEqual(DENY);
    await setDelegates("except:approve");
    expect(await call("co", "join_decide", id("pending"), { approve: true, to: "world_only" })).toEqual(DENY);
    await setDelegates("all");
    for (const target of ["owner", "co2"] as const) expect(await call("co", "member_role", id(target), "world_only"), `공동 작성자가 ${target}`).toEqual(DENY);
    await sql`update app.w_home set use_world = false`;
    for (const who of ["owner", "co"] as const) {
      expect(await call(who, "member_role", id("member2"), "world_only"), `끈 홈 ${who}`).toEqual(DENY);
      expect(await call(who, "join_decide", id("pending"), { approve: true, to: "world_only" }), `끈 홈 ${who}`).toEqual(DENY);
    }
    await sql`update app.w_home set use_world = true`;
    expect((await call("co", "member_role", id("member2"), "world_only")).data).toMatchObject({ role: "world_only" });
    expect((await call("co", "member_role", id("member2"), "member")).data).toMatchObject({ role: "member" });
    expect((await call("co", "join_decide", id("pending"), { approve: true, to: "world_only" })).data).toEqual({ role: "world_only" });
  },
  Y31: async () => {
    const setup = async () => {
      await sql`delete from app.w_invites`;
      await link(tok("m"), { by: id("member2") });
      await link(tok("n"), { by: id("member1") });
      expect((await call("guest", "w_link_look", tok("m"))).ok).toBe(true);
    };
    const dead = async (why: string) => {
      expect(await call("guest", "w_link_look", tok("m")), why).toEqual(BAD);
      expect((await call("guest", "w_link_look", tok("n"))).ok, "남이 만든 것은 그대로").toBe(true);
    };
    await setup();
    expect((await call("member1", "w_cogm_set", W.closed, id("member2"), false, key())).ok).toBe(true);
    await dead("공동 GM에서 뺌");
    await setup();
    expect((await call("owner", "member_role", id("member2"), "world_only")).ok).toBe(true);
    await dead("세계 전용으로 내림");
    await setup();
    expect((await call("member2", "account_leave", "탈퇴")).ok).toBe(true);
    await dead("탈퇴");
    await sql`update app.w_invites set made_by = ${id("co")}, token = ${tok("m")} where token = ${tok("n")}`;
    await link(tok("n"));
    expect((await call("owner", "member_kick", id("co"))).ok).toBe(true);
    await dead("내보냄");
  },
  Y32: async () => {
    const ids = async (who: Person) => ((await call(who, "w_mine")).data as MyWorld[]).map((w) => w.id).sort();
    await call("member1", "w_invite_send", W.guestOnMemberBoard, [id("world_only")], key());
    expect(await ids("world_only"), "게시판을 못 봐도").toEqual([W.guestOnMemberBoard, W.invite].sort());
    expect(await ids("member2")).toEqual([W.closed, W.guest, W.prep].sort());
    expect(await ids("owner")).toEqual([]);
    await sql`delete from app.w_world_people where world_id = ${W.prep}`;
    for (const who of peopleOf(line("Y32"))) noLeak("Y32", await call(who, "w_mine"), who);
    for (const who of ["guest", "pending", "rejected"] as const) expect(await call(who, "w_mine"), who).toEqual(DENY);
    await sql`update app.w_home set use_world = false`;
    expect(await call("member2", "w_mine")).toEqual(OFF);
  },
  "R2-w": async () => {
    for (let i = 0; i < 4; i++) {
      await sql`delete from app.w_invites`;
      await sql`delete from app.w_invite_claims`;
      await sql`delete from app.w_world_people where world_id = ${W.closed} and not co_gm`;
      await sql`delete from app.rate_counters`;
      const lid = await link(tok("o"), { uses: 1 });
      const [x, y] = i % 2 ? [await as("co"), await as("world_only")] : [await as("co"), null];
      const rs = await Promise.all([x!.call("w_link_use", tok("o"), key()).then((r) => r.body), y ? y.call("w_link_use", tok("o"), key()).then((r) => r.body) : apply(tok("o")).then((a) => a.r)]);
      expect(rs.filter((r) => r.ok).length, JSON.stringify(rs)).toBe(1);
      expect(rs.find((r) => !r.ok)).toEqual(BAD);
      expect(await uses(lid)).toBe(0);
      const people = (await sql`select count(*)::int as n from app.w_world_people where world_id = ${W.closed} and part = 'invited'`)[0]!.n as number;
      expect(people + (await claims()), "한 사람만").toBe(1);
    }
    // 가입 신청 둘이 동시에
    await sql`delete from app.w_invite_claims`;
    await sql`delete from app.rate_counters`;
    const lid = await link(tok("p"), { uses: 1 });
    const two = await Promise.all([apply(tok("p")), apply(tok("p"))]);
    expect(two.filter((a) => a.r.ok).length).toBe(1);
    expect(two.find((a) => !a.r.ok)!.r).toEqual(BAD);
    expect((await sql`select count(*)::int as n from app.members where id = any(${two.map((a) => a.id).filter(Boolean)})`)[0]!.n, "늦은 쪽은 계정도 안 생겨요").toBe(1);
    expect(await uses(lid)).toBe(0);
  },
  R23: async () => {
    await sql`delete from app.w_world_people where world_id = ${W.closed}`;
    for (const who of ["member2", "pending"] as const) {
      const lid = await link(tok(who === "pending" ? "q" : "r"), { uses: 5 });
      const t = tok(who === "pending" ? "q" : "r");
      const [a, b] = [new Browser(), new Browser()];
      for (const x of [a, b]) await x.signIn(who);
      const rs = await Promise.all([a, b, a, b].map((x) => x.call("w_link_use", t, key())));
      expect(new Set(rs.map((r) => JSON.stringify(r.body))).size, who).toBe(1);
      expect(rs[0]!.body.ok).toBe(true);
      expect(await uses(lid), who).toBe(4);
      await a.call("w_link_use", t, key());
      expect(await uses(lid), "나중에 또 눌러도").toBe(4);
    }
    const lid = await link(tok("s"), { uses: 5 });
    expect((await call("member1", "w_link_use", tok("s"), key())).data, "GM이 눌러도 안 줄고 그 세계로").toEqual({ state: "in", board: W.board, world: W.closed });
    expect(await uses(lid)).toBe(5);
    expect(await row(W.closed, id("member1"))).toBeUndefined();
  },
};

describe("정답지 — 세계형 W1-②", () => {
  const mine = SHEET.filter((l) => l.since === "W1-2" && (l.via.includes("api") || l.via.includes("inner")));
  it("정답지의 줄과 해 보는 일이 하나도 빠짐없이 맞아요", () => {
    expect(Object.keys(PROBES).sort()).toEqual(mine.map((l) => l.id).sort());
  });
  it.each(mine.map((l) => [l.id, l.say] as const))("%s: %s", async (n) => {
    await PROBES[n]!();
  });
});

describe("초대와 링크의 흐름", () => {
  it("여러 명을 한 번에 초대하면 이미 이어진 사람은 건너뛰고, 초대받은 사람에게만 알림이 가요 · 같은 번호표는 한 번", async () => {
    const k = key();
    const ids = [id("co"), id("co2"), id("member2"), id("member1"), id("world_only")];
    const rs = await Promise.all([1, 2].map(() => call("member1", "w_invite_send", W.closed, ids, k)));
    for (const r of rs) expect(r).toEqual({ ok: true, data: { n: 2 } }); // 공 · 세계 전용만 새로
    const notes = await sql`select to_id, actor_id from app.notifications where kind = 'w_invite' order by to_id`;
    expect(notes.map((n) => n.to_id).sort()).toEqual([id("co"), id("world_only")].sort());
    const n = (await call("world_only", "notify_list", {})).data as { items: { kind: string; title: string; to: unknown; who: string | null }[] };
    expect(n.items[0]).toMatchObject({ kind: "w_invite", title: "닫힌 세계 CANARY-W2", to: { t: "world", board: W.board, world: W.closed }, who: null });
    // 초대를 취소하면 알림도 이름이 없어져요
    expect((await call("member1", "w_invite_cancel", W.closed, id("world_only"), key())).ok).toBe(true);
    const after = (await call("world_only", "notify_list", {})).data as { items: Record<string, unknown>[] };
    expect(after.items[0]).toMatchObject({ gone: true, title: null, to: null });
    expect(await call("member1", "w_invite_cancel", W.closed, id("world_only"), key())).toEqual({ ok: false, error: "blocked", reason: "late" });
  });

  it("공동 GM에게 초대 줄이 같이 있으면 취소 · 거절해도 공동 GM 자리는 남아요", async () => {
    await sql`update app.w_world_people set part = 'invited' where world_id = ${W.closed} and member_id = ${id("member2")}`;
    expect((await call("member1", "w_invite_cancel", W.closed, id("member2"), key())).ok).toBe(true);
    expect(await row(W.closed, id("member2"))).toMatchObject({ part: "none", co_gm: true });
  });

  it("링크 만들기: 끝나는 날 · 횟수는 정해진 값만 · 한 세계에 keep개까지 · 지우면 이미 들어온 사람은 그대로", async () => {
    for (const bad of [{ days: 3 }, { uses: 2 }, { days: "7" }, { uses: 0 }]) expect(await call("member1", "w_link_make", W.closed, bad, key())).toMatchObject({ error: "invalid" });
    for (const days of WORLD_INVITE.days) for (const u of WORLD_INVITE.uses) expect((await call("member1", "w_link_make", W.closed, { days, uses: u }, key())).ok).toBe(true);
    expect((await call("member1", "w_link_make", W.closed, {}, key())).ok).toBe(true);
    expect(await call("member1", "w_link_make", W.closed, {}, key())).toEqual({ ok: false, error: "blocked", reason: "link_full" });
    const list = (await call("member1", "w_link_list", W.closed)).data as WorldLink[];
    expect(new Set(list.map((l) => l.token)).size).toBe(WORLD_INVITE.keep);
    expect((await call("co", "w_link_use", list[0]!.token, key())).ok).toBe(true);
    expect((await call("member1", "w_link_delete", W.closed, list[0]!.id, key())).ok).toBe(true);
    expect(await row(W.closed, id("co"))).toMatchObject({ part: "invited", invited_via: "link" });
    expect(await call("member1", "w_link_delete", W.closed, list[0]!.id, key())).toMatchObject({ reason: "late" });
    const other = (await call("member1", "w_link_make", W.guest, {}, key())).ok;
    expect(other).toBe(true);
    const og = ((await call("member1", "w_link_list", W.guest)).data as WorldLink[])[0]!;
    expect(await call("member1", "w_link_delete", W.closed, og.id, key()), "다른 세계의 링크 번호").toMatchObject({ reason: "late" });
  });

  it("거절 · 신청 취소면 쓴 횟수가 돌아와요 · 승인과 신청 취소가 겹치면 한쪽만", async () => {
    const lid = await link(tok("u"), { uses: 5 });
    const a = await apply(tok("u"));
    expect(await uses(lid)).toBe(4);
    expect((await call("owner", "join_decide", a.id, { approve: false })).ok).toBe(true);
    expect(await uses(lid)).toBe(5);
    const b = await apply(tok("u"));
    expect((await b.b.call("join_cancel")).body.ok).toBe(true);
    expect(await uses(lid)).toBe(5);
    expect(await claims()).toBe(0);
    for (let i = 0; i < 4; i++) {
      await sql`delete from app.rate_counters`;
      await sql`update app.w_invites set uses_left = 5 where id = ${lid}`;
      const c = await apply(tok("u"));
      const own = await as("owner");
      const [ok, gone] = await Promise.all([own.call("join_decide", c.id, { approve: true, to: "world_only" }), c.b.call("join_cancel")]);
      expect([ok.body.ok, gone.body.ok].filter(Boolean).length).toBe(1);
      expect(await uses(lid)).toBe(ok.body.ok ? 4 : 5);
      expect((await row(W.closed, c.id)) !== undefined).toBe(ok.body.ok);
      expect(await claims()).toBe(0);
    }
  });

  it("승인과 [초대 받기]가 겹쳐도 신청 줄이 남지 않아요", async () => {
    await link(tok("v"));
    for (let i = 0; i < 5; i++) {
      await sql`update app.members set role = 'pending', approved_at = null where id = ${id("pending")}`;
      await sql`delete from app.w_world_people where member_id = ${id("pending")}`;
      const [p, own] = [await as("pending"), await as("owner")];
      const [use, ok] = await Promise.all([p.call("w_link_use", tok("v"), key()), own.call("join_decide", id("pending"), { approve: true, to: "member" })]);
      expect(use.body.ok && ok.body.ok).toBe(true);
      expect(await claims()).toBe(0);
      expect(await row(W.closed, id("pending"))).toMatchObject({ part: "invited" });
    }
  });

  it("이미 이어진 사람은 끝난 링크로도 그 세계로 가요 · 거절한 뒤 같은 링크로 다시 초대받을 수 있어요(횟수는 또 줄어요)", async () => {
    const lid = await link(tok("w"), { uses: 2 });
    const go = { state: "in", board: W.board, world: W.closed };
    expect((await call("co", "w_link_use", tok("w"), key())).data).toEqual(go);
    expect((await call("co", "w_invite_decline", W.closed, key())).ok).toBe(true);
    expect((await call("co", "w_link_look", tok("w"))).data).toMatchObject({ state: "new" });
    expect((await call("co", "w_link_use", tok("w"), key())).data).toEqual(go);
    expect(await uses(lid)).toBe(0);
    expect((await call("co", "w_link_look", tok("w"))).data as LinkLook).toMatchObject(go);
    expect(await call("owner", "w_link_look", tok("w"))).toEqual(BAD);
  });

  it("세계를 진짜 지우면 링크 · 링크로 온 신청도 같이 지워져요(신청한 사람은 보통 신청으로 남아요)", async () => {
    await link(tok("x"));
    const a = await apply(tok("x"));
    await sql`delete from app.w_worlds where id = ${W.closed}`;
    expect(await claims()).toBe(0);
    expect((await sql`select count(*)::int as n from app.w_invites`)[0]!.n).toBe(0);
    expect((await call("owner", "join_decide", a.id, { approve: true })).ok).toBe(true);
  });
});
