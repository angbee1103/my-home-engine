import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { LOGIN_LOCK } from "@/lib/config/limits";
import { _resetAllForTests, getDb, mutate } from "@/lib/data/fake/store";
import { _setHashCostForTests } from "@/lib/server/password";
import { tmpKey } from "@/lib/server/files/keys";
import { tokenHash } from "@/lib/server/session";
import { _setStorageForTests } from "@/lib/server/storage";
import { SHEET } from "../access/sheet";
import type { Person } from "../access/types";
import { BUDGET, KB, doorMeter, overBudget } from "../budget/meter";
import { CANARY_B1, CO2, PERSON_ID } from "../seed/people";
import { SEED_HASH_LOGN, delegatesOf } from "../seed/seedDb";
import { LOGIN, PW, browserKit, fake, fakeAs, restoreDb, snapshotDb, type Browser, type R, type Snap } from "./browser";
import { connect } from "./helpers";
import { memoryStore } from "./memStore";

/**
 * 정답지 — B3(제어판 멤버 · 내 정보 · 관리 기록)의 줄을 **서버 문**(api)과 **가짜 문**(fake)에 해 봐요.
 *
 * - via에 fake가 있는 줄은 같은 일을 가짜 문에도 하고 **답이 같은지** 견줘요(25 문서 2장 2번).
 *   시험 자료에만 있는 것(둘째 공동 작성자 · 가입 질문 답의 표식 · 관리 기록의 표식 줄)은 서버 쪽만 봐요.
 * - 줄마다 해 보는 일은 아래 PROBES에 줄 번호로 있어요. B3에서 켠 줄이 여기 없으면(또는 거꾸로) 떨어져요.
 * - 시험이 DB를 바꾸면 끝날 때 처음 모습으로 돌려놔요(같은 DB를 다른 시험 파일이 이어 써요).
 */
const sql = connect(10);
_setHashCostForTests(SEED_HASH_LOGN);

let metering: ReturnType<typeof doorMeter> | null = null;
const { Browser } = browserKit(sql, () => metering);

type Spec = "all" | "none" | `only:${string}` | `except:${string}`;
const DENY = { ok: false, error: "forbidden" };
const NOTFOUND = { ok: false, error: "notfound" };
const id = (who: Person) => PERSON_ID[who]!;
const roleIn = async (who: string) => ((await sql`select role from app.members where id = ${who}`)[0]?.role as string | undefined) ?? null;
const nickOf = async (who: Person) => (await sql`select nickname from app.members where id = ${id(who)}`)[0]!.nickname as string;
const auditSince = async (n: number) => (await sql`select actor_id, actor_name, action, target_kind, target_label, meta from app.audit_log where id > ${n} order by id`) as unknown as Record<string, unknown>[];

/** 공동 작성자의 맡기기 값을 서버 · 가짜 둘 다 같게 */
async function setDelegates(spec: Spec) {
  const d = delegatesOf(spec);
  await sql`update app.home_private set delegates = ${sql.json(d)}`;
  mutate((db) => {
    db.home_private.delegates = { ...db.home_private.delegates, ...d };
  });
}

/** 그 사람으로 — 서버는 로그인한 브라우저 하나 · 가짜는 그 사람으로 갈아입기 */
async function as(who: Person, spec?: Spec): Promise<Browser> {
  if (spec) await setDelegates(spec);
  const b = new Browser();
  if (who !== "guest" && who !== "left") await b.signIn(who as keyof typeof LOGIN);
  if (who !== "co2") fakeAs(who);
  return b;
}

/** 같은 일을 서버 문 · 가짜 문에 — 두 답을 돌려줘요 */
async function both(b: Browser, name: string, ...args: unknown[]): Promise<[R, R]> {
  const s = (await b.call(name, ...args)).body;
  const f = await fake(name, ...args);
  return [s, f];
}
async function sameAnswer(b: Browser, name: string, args: unknown[], want?: unknown) {
  const [s, f] = await both(b, name, ...args);
  expect(s, `서버 ${name}`).toEqual(f);
  if (want !== undefined) expect(s, name).toEqual(want);
  return s;
}

/** 제어판 › 멤버 구역의 문 전부(인자는 그럴듯한 값 — 권한에서 먼저 걸려야 해요) */
const CONTROL: [string, unknown[]][] = [
  ["member_list", []],
  ["member_role", [PERSON_ID.member2, "member"]],
  ["member_kick", [PERSON_ID.member2]],
  ["member_reset_code", [PERSON_ID.member2]],
  ["join_pending_list", []],
  ["join_decide", [PERSON_ID.pending, { approve: true, to: "member" }]],
  ["join_config_get", []],
  ["join_config_set", [{ join_q: "새 질문" }]],
  ["invite_create", [{ days: 7, uses: 1 }]],
  ["invite_delete", ["SAMPLECODE"]],
  ["delegate_get", []],
  ["delegate_set", [{ info: false }]],
  ["audit_list", []],
];

let snap: Snap;
let fakeInvite = "";
beforeAll(async () => {
  snap = await snapshotDb(sql);
});
beforeEach(() => {
  _resetAllForTests();
  fakeInvite = getDb().invite_codes[0]?.code ?? "";
  fakeAs("guest");
});
afterEach(async () => {
  metering = null;
  await restoreDb(sql, snap);
});
afterAll(async () => {
  await restoreDb(sql, snap);
  await sql.end();
});

/* ── 줄마다 해 보는 일 ─────────────────────────────────────── */

const PROBES: Record<string, () => Promise<void>> = {
  "A11-b": async () => {
    for (const who of ["pending", "rejected"] as const) {
      const b = await as(who);
      await sameAnswer(b, "my_account", [], DENY);
      await sameAnswer(b, "account_nickname", ["새 이름"], DENY);
      await sameAnswer(b, "account_password", [{ current: PW, next: "newpassword12" }], DENY);
      await sameAnswer(b, "account_leave", ["탈퇴"], DENY);
    }
    expect(await roleIn(id("pending"))).toBe("pending");
  },
  A12: async () => {
    // ① 비밀번호를 바꾸면: 폰(다른 기기)은 다음 요청부터 손님 · 바꾼 이 기기는 그대로(로그인 유지도 그대로)
    const phone = new Browser();
    const pc = new Browser();
    await phone.signIn("member2");
    await pc.signIn("member2", true);
    const old = pc.token;
    const r = await pc.call("account_password", { current: PW, next: "newpassword12" });
    expect(r.body).toEqual({ ok: true, data: { done: true } });
    expect(pc.token).not.toBe(old);
    expect(r.headers.get("set-cookie")).toContain("Max-Age=2592000");
    expect((await phone.call("get_viewer")).body).toMatchObject({ data: { id: null, role: "guest" } });
    expect((await pc.call("get_viewer")).body).toMatchObject({ data: { id: id("member2"), role: "member" } });
    const stale = new Browser();
    stale.token = old;
    expect((await stale.call("get_viewer")).body).toMatchObject({ data: { role: "guest" } });
    expect((await new Browser().call("sign_in", { login_id: LOGIN.member2, password: PW })).body).toMatchObject({ reason: "wrong" });
    expect((await new Browser().call("sign_in", { login_id: LOGIN.member2, password: "newpassword12" })).body).toEqual({ ok: true, data: { status: "in" } });
    // ② 내보내지면: 그 사람의 두 기기 모두 손님
    const m1a = await as("member1");
    const m1b = await as("member1");
    const owner = await as("owner");
    expect((await owner.call("member_kick", id("member1"))).body).toEqual({ ok: true, data: { done: true } });
    for (const b of [m1a, m1b]) expect((await b.call("get_viewer")).body).toMatchObject({ data: { id: null, role: "guest" } });
    expect(await sql`select 1 from app.sessions s where s.member_id = ${id("member1")}`).toHaveLength(0);
    // ③ 탈퇴하면: 누른 기기는 쿠키가 지워지고 다른 기기는 손님
    const w1 = await as("world_only");
    const w2 = await as("world_only");
    const left = await w1.call("account_leave", "탈퇴");
    expect(left.body).toEqual({ ok: true, data: { done: true } });
    expect(left.headers.get("set-cookie")).toContain("Max-Age=0");
    expect((await w2.call("get_viewer")).body).toMatchObject({ data: { id: null, role: "guest" } });
    expect(await roleIn(id("world_only"))).toBeNull();
  },
  /* 고침 2026-12-17: 올리는 중 기록(주인이 꼭 있어야 하는 줄) 때문에 서버 오류로 안 되던 것 */
  "A12-up": async () => {
    const store = memoryStore();
    _setStorageForTests(store);
    try {
      const begin = async (who: Person) => {
        const b = await as(who);
        const r = (await b.call("upload_begin", { kind: "image", type: "image/png", bytes: 100, name: "a.png" })).body;
        expect(r.ok, `${who} 올리기 시작`).toBe(true);
        const up = (r.data as { upload_id: string }).upload_id;
        const k = tmpKey(up)!;
        await store.put(k.bucket, k.key, new Uint8Array(100), { type: "image/png" });
        return { b, up, key: k };
      };
      const there = async (up: string) => (await sql`select 1 from app.files where id = ${up}`).length;
      const inStore = async (k: { bucket: "pub" | "priv"; key: string }) => (await store.get(k.bucket, k.key, 1000)) !== null;
      const posted = (await sql`select id from app.files where owner_id = ${id("member1")} and state = 'post' order by id`).map((r) => r.id as string);
      expect(posted.length).toBeGreaterThan(0);
      const m1 = await begin("member1");
      const m2 = await begin("member2");
      const co = await begin("co");
      // ① 내보내기
      const owner = await as("owner");
      expect((await owner.call("member_kick", id("member1"))).body).toEqual({ ok: true, data: { done: true } });
      expect([await roleIn(id("member1")), await there(m1.up), await inStore(m1.key)]).toEqual([null, 0, false]);
      expect((await sql`select id from app.files where id = any(${posted}) and owner_id is null order by id`).map((r) => r.id), "글에 붙은 사진은 남아요").toEqual(posted);
      // ② 탈퇴
      expect((await m2.b.call("account_leave", "탈퇴")).body).toEqual({ ok: true, data: { done: true } });
      expect([await roleIn(id("member2")), await there(m2.up), await inStore(m2.key)]).toEqual([null, 0, false]);
      // ③ 거절된 일은 아무것도 안 지워요 · 남의 올리기는 그대로
      expect((await co.b.call("account_leave", "탈 퇴")).body.ok).toBe(false);
      expect([await there(co.up), await inStore(co.key)]).toEqual([1, true]);
      // ④ 나가는 순간에 다른 탭에서 올리기를 시작해도 탈퇴가 되고 주인 없는 기록이 안 남아요
      let leaving: ReturnType<Browser["call"]> | null = null;
      await sql.begin(async (tx) => {
        // 올리기 문이 줄을 넣고 아직 저장을 안 끝낸 순간
        await tx`insert into app.files (id, owner_id, state, type, bytes, name) values ('f-up-race', ${id("co")}, 'uploading', 'image/png', 100, 'b.png')`;
        leaving = co.b.call("account_leave", "탈퇴");
        await new Promise((r) => setTimeout(r, 300));
      });
      const left = await leaving!;
      expect(left.body).toEqual({ ok: true, data: { done: true } });
      expect(await roleIn(id("co"))).toBeNull();
      expect(await sql`select id from app.files where state = 'uploading' and (owner_id is null or owner_id = ${id("co")})`).toHaveLength(0);
    } finally {
      _setStorageForTests(memoryStore());
    }
  },
  A13: async () => {
    const co = await as("co", "all");
    const owner = await as("owner");
    expect((await co.call("member_list")).body.ok).toBe(true);
    // 주인이 공동 작성자를 멤버로 내려요 → 열어 둔 제어판(로그인을 다시 안 함)에서 저장하면 거절
    expect((await owner.call("member_role", id("co"), "member")).body).toMatchObject({ ok: true, data: { role: "member" } });
    expect((await co.call("member_role", id("member2"), "member")).body).toEqual(DENY);
    expect((await co.call("join_config_set", { join_q: "몰래 바꾸기" })).body).toEqual(DENY);
    expect((await co.call("member_list")).body).toEqual(DENY);
    // 맡기기를 끄는 것도 다음 요청부터
    await sql`update app.members set role = 'co' where id = ${id("co")}`;
    expect((await co.call("member_list")).body.ok).toBe(true);
    expect((await owner.call("delegate_set", { members: false })).body.ok).toBe(true);
    expect((await co.call("member_list")).body).toEqual(DENY);
  },
  A14: async () => {
    for (const who of ["owner", "co"] as const) {
      const b = await as(who, "all");
      await sameAnswer(b, "member_role", [id("member1"), "world_only"], DENY);
      await sameAnswer(b, "join_decide", [id("pending"), { approve: true, to: "world_only" }], DENY);
    }
    expect(await roleIn(id("member1"))).toBe("member");
    expect(await roleIn(id("pending"))).toBe("pending");
  },
  A20: async () => {
    const b = await as("member1");
    const co = await nickOf("co");
    await sameAnswer(b, "account_nickname", [co], { ok: false, error: "invalid", fields: ["nickname_taken"] });
    await sameAnswer(b, "account_nickname", [[...co].join(" ")], { ok: false, error: "invalid", fields: ["nickname_taken"] }); // 닮은 이름(빈칸)
    await sameAnswer(b, "account_nickname", [""], { ok: false, error: "invalid", fields: ["nickname"] });
    // 거절된 신청의 이름은 붙잡지 않아요(X1-12)
    const rejected = await nickOf("rejected");
    const ok = await sameAnswer(b, "account_nickname", [rejected]);
    expect(ok).toEqual({ ok: true, data: { nickname: rejected, login_id: LOGIN.member1, role: "member" } });
    // 둘이 같은 순간에 같은 새 이름으로 — 한쪽만
    const x = await as("member2");
    const y = await as("world_only");
    const rs = await Promise.all([x.call("account_nickname", "같은새이름"), y.call("account_nickname", "같은새이름")]);
    expect(rs.map((r) => r.body.ok).sort()).toEqual([false, true]);
    expect(rs.find((r) => !r.body.ok)!.body).toEqual({ ok: false, error: "invalid", fields: ["nickname_taken"] });
  },
  A21: async () => {
    const b = await as("member1");
    const wrongs: R[] = [];
    for (let i = 0; i < LOGIN_LOCK.tries + 1; i++) {
      const [s, f] = await both(b, "account_password", { current: "wrongpassword", next: "newpassword12" });
      expect(s, `${i + 1}번째`).toEqual(f);
      wrongs.push(s);
    }
    expect(wrongs.map((r) => `${r.reason}:${r.left}`)).toEqual([...Array.from({ length: LOGIN_LOCK.tries - 1 }, (_, i) => `wrong:${LOGIN_LOCK.tries - 1 - i}`), "locked:0", "locked:0"]);
    // 잠긴 동안은 맞는 비밀번호도 견줘 보지 않아요
    await sameAnswer(b, "account_password", [{ current: PW, next: "newpassword12" }], { ok: false, error: "blocked", reason: "locked", left: 0 });
    // 다른 사람: 같은 비밀번호로는 못 바꿈 · 빈 칸 · 짧은 새 비밀번호는 세지 않고 "값이 틀림"
    _resetAllForTests();
    const c = await as("member2");
    await sameAnswer(c, "account_password", [{ current: PW, next: PW }], { ok: false, error: "invalid", fields: ["same"] });
    const counted = async () => (await sql`select count(*)::int as n from app.rate_counters where kind = 'pwchange'`)[0]!.n as number;
    const n = await counted();
    await sameAnswer(c, "account_password", [{ current: "", next: "x" }], { ok: false, error: "invalid", fields: ["current", "next"] });
    expect(await counted(), "모양을 갖추지 않은 값은 세지 않아요").toBe(n);
  },
  "B1-d": async () => {
    for (const who of ["guest", "pending", "rejected", "world_only", "member1"] as const) {
      const b = await as(who);
      const s = await sameAnswer(b, "member_list", [], DENY);
      expect(JSON.stringify(s)).not.toContain(CANARY_B1.answer);
    }
  },
  "B3-c": async () => {
    const b = await as("co", "only:members");
    const s = await sameAnswer(b, "join_pending_list", [], DENY);
    expect(JSON.stringify(s)).not.toContain(CANARY_B1.answer);
    const list = (await b.call("member_list")).body;
    expect(list.ok).toBe(true);
    expect(JSON.stringify(list)).not.toContain(CANARY_B1.answer);
    expect((list.data as { role: string }[]).every((m) => ["owner", "co", "member", "world_only"].includes(m.role))).toBe(true);
  },
  "B4-d": async () => {
    const b = await as("co", "only:approve");
    await sameAnswer(b, "member_list", [], DENY);
    await sameAnswer(b, "join_config_get", [], DENY);
    await sameAnswer(b, "invite_create", [{}], DENY);
    const p = (await b.call("join_pending_list")).body;
    expect(p.ok).toBe(true);
    expect(JSON.stringify(p)).toContain(CANARY_B1.answer); // 맡은 것은 읽어요(가입 질문 답 포함)
  },
  B5: async () => {
    const b = await as("co", "all");
    await sameAnswer(b, "join_decide", [id("pending"), { approve: true, to: "co" }], DENY);
    await sameAnswer(b, "member_role", [id("member1"), "co"], DENY);
    expect(await roleIn(id("pending"))).toBe("pending");
    expect(await roleIn(id("member1"))).toBe("member");
  },
  B6: async () => {
    const b = await as("co", "all");
    for (const target of [id("owner"), id("co")]) {
      await sameAnswer(b, "member_role", [target, "member"], DENY);
      await sameAnswer(b, "member_kick", [target], DENY);
      await sameAnswer(b, "member_reset_code", [target], DENY);
    }
    // 다른 공동 작성자(시험 자료에만 있어요 — 서버만)
    for (const [door, args] of [["member_role", [CO2, "member"]], ["member_kick", [CO2]], ["member_reset_code", [CO2]]] as const) expect((await b.call(door, ...args)).body, door).toEqual(DENY);
    expect(await roleIn(CO2)).toBe("co");
    expect(await roleIn(id("owner"))).toBe("owner");
    expect(await sql`select 1 from app.reset_codes where member_id in (${id("owner")}, ${id("co")}, ${CO2})`).toHaveLength(0);
  },
  B7: async () => {
    const owner = await as("owner");
    await sameAnswer(owner, "member_role", [id("owner"), "member"], DENY);
    await sameAnswer(owner, "member_kick", [id("owner")], DENY);
    await sameAnswer(owner, "member_reset_code", [id("owner")], DENY);
    await sameAnswer(owner, "account_leave", ["탈퇴"], DENY);
    for (const who of ["co", "member1"] as const) {
      const b = await as(who, "all");
      await sameAnswer(b, "member_reset_code", [id(who)], DENY);
    }
    expect(await roleIn(id("owner"))).toBe("owner");
  },
  "B8-d": async () => {
    for (const who of ["member1", "co"] as const) {
      const b = await as(who, "all");
      for (const [door, args] of [["delegate_get", []], ["delegate_set", [{ info: false }]], ["audit_list", []]] as const) {
        const s = await sameAnswer(b, door, [...args], DENY);
        expect(JSON.stringify(s)).not.toContain(CANARY_B1.home_id);
        expect(JSON.stringify(s)).not.toContain(CANARY_B1.audit);
      }
    }
    const [h] = await sql`select delegates from app.home_private`;
    expect((h!.delegates as Record<string, boolean>).info).toBe(true);
  },
  "B10-a": async () => {
    const owner = await as("owner");
    // 승인 · 거절 뒤 가입 질문 답 · 연령 확인 표시가 지워져요(u-pend3의 답에는 표식이 있어요)
    await sameAnswer(owner, "join_decide", [id("pending"), { approve: true }], { ok: true, data: { role: "member" } });
    await sameAnswer(owner, "join_decide", ["u-pend3", { approve: false }], { ok: true, data: { role: "rejected" } });
    const rows = await sql`select id, answer, age_ok, approved_at, rejected_at from app.members where id in (${id("pending")}, 'u-pend3') order by id`;
    for (const r of rows) {
      expect(r.answer, r.id as string).toBeNull();
      expect(r.age_ok, r.id as string).toBeNull();
    }
    const fakeRows = getDb().members.filter((m) => m.id === id("pending") || m.id === "u-pend3");
    expect(fakeRows.map((m) => [m.answer ?? null, m.age_ok ?? null])).toEqual([[null, null], [null, null]]);
    // 공동 작성자가 코드를 만들면: 관리 기록에 한 줄 · 코드 그대로는 DB 어디에도 없어요
    const before = (await sql`select coalesce(max(id), 0)::int as n from app.audit_log`)[0]!.n as number;
    const co = await as("co", "all");
    const made = (await co.call("member_reset_code", id("member2"))).body as R & { data: { code: string } };
    expect(made.ok).toBe(true);
    const code = made.data.code;
    expect(code).toMatch(/^R-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    const audit = await auditSince(before);
    expect(audit).toEqual([{ actor_id: id("co"), actor_name: await nickOf("co"), action: "reset.create", target_kind: "member", target_label: await nickOf("member2"), meta: {} }]);
    const dump = JSON.stringify([await sql`select * from app.audit_log`, await sql`select * from app.reset_codes`, await sql`select * from app.rate_counters`]);
    expect(dump).not.toContain(code);
    expect(dump).not.toContain(code.replace(/-/g, ""));
    const f = (await fake("member_reset_code", id("member2"))) as R & { data: { code: string } };
    expect(f.ok).toBe(true);
    expect(JSON.stringify(getDb().audit_log)).not.toContain(f.data.code);
    expect(getDb().audit_log.map((r) => r.action)).toEqual(["join.approve", "join.reject", "reset.create"]);
    // 만든 코드로 그 사람이 비밀번호를 바꿀 수 있어요(B2의 문과 같은 지문)
    expect((await new Browser().call("reset_check", { login_id: LOGIN.member2, code: code.toLowerCase() })).body).toEqual({ ok: true, data: { ok: true } });
  },
  "I1-a": async () => {
    for (const who of ["guest", "pending", "rejected", "world_only", "member1"] as const) {
      const b = await as(who);
      for (const [door, args] of CONTROL) await sameAnswer(b, door, door === "invite_delete" ? [fakeInvite] : args, DENY);
      const me = await sameAnswer(b, "my_account", []);
      expect(me.ok, `${who} 내 정보`).toBe(who === "world_only" || who === "member1");
    }
    expect(await roleIn(id("member2"))).toBe("member");
  },
  "I2-a": async () => {
    const b = await as("co", "none");
    for (const [door, args] of CONTROL) await sameAnswer(b, door, door === "invite_delete" ? [fakeInvite] : args, DENY);
    await sameAnswer(b, "my_account", [], { ok: true, data: { nickname: await nickOf("co"), login_id: LOGIN.co, role: "co" } });
  },
  "I3-approve": async () => {
    const b = await as("co", "except:approve");
    await sameAnswer(b, "join_pending_list", [], DENY);
    await sameAnswer(b, "join_decide", [id("pending"), { approve: true }], DENY);
    await sameAnswer(b, "join_decide", [id("pending"), { approve: false }], DENY);
    expect((await b.call("member_list")).body.ok).toBe(true);
    expect((await b.call("join_config_get")).body.ok).toBe(true);
    expect(await roleIn(id("pending"))).toBe("pending");
  },
  "I3-members": async () => {
    const b = await as("co", "except:members");
    await sameAnswer(b, "member_list", [], DENY);
    await sameAnswer(b, "member_role", [id("member1"), "member"], DENY);
    await sameAnswer(b, "member_kick", [id("member1")], DENY);
    await sameAnswer(b, "member_reset_code", [id("member1")], DENY);
    expect((await b.call("join_pending_list")).body.ok).toBe(true);
    expect(await roleIn(id("member1"))).toBe("member");
  },
  "I3-join": async () => {
    const b = await as("co", "except:join");
    await sameAnswer(b, "join_config_get", [], DENY);
    await sameAnswer(b, "join_config_set", [{ mode: "closed" }], DENY);
    await sameAnswer(b, "invite_create", [{}], DENY);
    await sameAnswer(b, "invite_delete", [fakeInvite], DENY);
    expect((await b.call("member_list")).body.ok).toBe(true);
    const [h] = await sql`select join_mode from app.home_public`;
    expect(h!.join_mode).toBe(snap.home_public.join_mode);
  },
  I4: async () => {
    // '멤버 관리'를 끈 공동 작성자가 '가입 승인' 문으로 승인된 사람을 건드려도 — 승인 대기가 아니라 "없음"(바뀌는 것 0)
    const b = await as("co", "except:members");
    await sameAnswer(b, "join_decide", [id("member1"), { approve: false }], NOTFOUND);
    await sameAnswer(b, "join_decide", [id("owner"), { approve: true }], NOTFOUND);
    expect(await roleIn(id("member1"))).toBe("member");
    // '가입 방식'을 끈 공동 작성자는 어느 문으로도 초대 코드를 못 건드려요
    const c = await as("co", "except:join");
    await sameAnswer(c, "invite_delete", [fakeInvite], DENY);
    await sameAnswer(c, "join_config_set", [{ mode: "open" }], DENY);
    expect(await sql`select 1 from app.invite_codes`).toHaveLength(snap.invites.length);
  },
  I5: async () => {
    const b = await as("co", "all");
    await sameAnswer(b, "delegate_get", [], DENY);
    await sameAnswer(b, "delegate_set", [{ members: true }], DENY);
    await sameAnswer(b, "audit_list", [], DENY);
    await sameAnswer(b, "member_role", [id("owner"), "member"], DENY);
    await sameAnswer(b, "member_role", [id("member1"), "co"], DENY);
    expect((await b.call("member_role", CO2, "member")).body).toEqual(DENY);
    expect(await roleIn(CO2)).toBe("co");
  },
  R19: async () => {
    const apply = async (login: string, nick: string) => {
      const a = new Browser();
      expect((await a.call("join_apply", { nickname: nick, login_id: login, password: "longpassword1", password2: "longpassword1", age_ok: true })).body.ok).toBe(true);
      const pid = (await sql`select id from app.members where login_id = ${login}`)[0]!.id as string;
      return { a, pid };
    };
    const owner = await as("owner");
    const co = await as("co", "all");
    for (let i = 0; i < 4; i++) {
      // 승인 · 거절이 겹침
      const x = await apply(`zzrace${i}a`, `경주${i}가`);
      const rs = await Promise.all([owner.call("join_decide", x.pid, { approve: true }), co.call("join_decide", x.pid, { approve: false })]);
      expect(rs.filter((r) => r.body.ok)).toHaveLength(1);
      expect(rs.find((r) => !r.body.ok)!.body).toEqual(NOTFOUND);
      const won = rs.find((r) => r.body.ok)!.body as R & { data: { role: string } };
      expect(await roleIn(x.pid)).toBe(won.data.role);
      // 승인 · 신청 취소가 겹침
      const y = await apply(`zzrace${i}b`, `경주${i}나`);
      const ys = await Promise.all([owner.call("join_decide", y.pid, { approve: true }), y.a.call("join_cancel")]);
      expect(ys.filter((r) => r.body.ok)).toHaveLength(1);
      const role = await roleIn(y.pid);
      if (ys[0]!.body.ok) expect(role).toBe("member");
      else expect(role).toBeNull();
    }
  },
  Z16: async () => {
    for (const who of ["guest", "pending", "member1", "world_only"] as const) await sameAnswer(await as(who), "audit_list", [], DENY);
    await sameAnswer(await as("co", "all"), "audit_list", [], DENY);
    const owner = await as("owner");
    const first = (await owner.call("audit_list")).body as R & { data: { action: string; target: string | null }[] };
    expect(first.ok).toBe(true);
    expect(JSON.stringify(first)).toContain(CANARY_B1.audit); // 주인은 읽어요(시험 자료의 표식 줄)
    // 무엇을 하면 맨 위에 한 줄 — 가짜 문도 같은 모양
    await owner.call("invite_create", { days: 7, uses: 1 });
    await fake("invite_create", { days: 7, uses: 1 });
    const s = (await owner.call("audit_list")).body as R & { data: Record<string, unknown>[] };
    const f = (await fake("audit_list")) as R & { data: Record<string, unknown>[] };
    const shape = (r: Record<string, unknown>) => ({ by_name: r.by_name, action: r.action, meta: r.meta, has_target: typeof r.target === "string" });
    expect(shape(s.data[0]!)).toEqual(shape(f.data[0]!));
    expect(s.data[0]).toMatchObject({ by_name: await nickOf("owner"), action: "invite.create", meta: { days: 7, uses: 1 } });
    expect(Object.keys(s.data[0]!).sort()).toEqual(["action", "at", "by_name", "id", "meta", "target"]);
  },
};

describe("정답지 — B3 제어판 멤버 · 내 정보 · 관리 기록(api · fake)", () => {
  const lines = SHEET.filter((l) => l.since === "B3");

  it("B3에서 켠 줄마다 해 보는 일이 있고, 해 보는 일마다 정답지 줄이 있어요", () => {
    expect(Object.keys(PROBES).sort()).toEqual(lines.map((l) => l.id).sort());
  });

  for (const l of lines) it(`${l.id}: ${l.say}`, async () => PROBES[l.id]!());
});

describe("되는 쪽(B3) — 서버 문과 가짜 문이 같은 답", () => {
  it("주인: 멤버 목록 · 승인 대기 · 가입 방식 · 맡기기를 읽어요(시험 자료에만 있는 줄은 빼고 견줘요)", async () => {
    const b = await as("owner");
    // 시험 자료에만 있는 줄 · 서버만 적는 "마지막으로 온 때"(로그인하면 서버가 적어요 — 가짜는 안 적음)는 빼고 견줘요
    const strip = (r: R, key = "id") => (r.data as Record<string, unknown>[]).filter((x) => x[key] !== CO2 && x[key] !== "u-pend3").map((x) => Object.fromEntries(Object.entries(x).filter(([k]) => k !== "last_seen_at")));
    const [s, f] = await both(b, "member_list");
    expect(strip(s)).toEqual(strip(f));
    const [ps, pf] = await both(b, "join_pending_list");
    expect(strip(ps)).toEqual(strip(pf));
    const [js, jf] = await both(b, "join_config_get");
    const sortCodes = (r: R) => ({ ...(r.data as Record<string, unknown>), invites: [...((r.data as { invites: { code: string }[] }).invites)].sort((a, c) => a.code.localeCompare(c.code)) });
    expect(sortCodes(js)).toEqual(sortCodes(jf));
    await sameAnswer(b, "delegate_get", []);
    await sameAnswer(b, "my_account", [], { ok: true, data: { nickname: await nickOf("owner"), login_id: LOGIN.owner, role: "owner" } });
  });

  it("주인이 바꾸는 일마다 관리 기록이 같은 이름 · 같은 덧붙임으로 남아요(가짜 문도)", async () => {
    const owner = await as("owner");
    const before = (await sql`select coalesce(max(id), 0)::int as n from app.audit_log`)[0]!.n as number;
    const steps: [string, unknown[]][] = [
      ["member_role", [id("member1"), "co"]],
      ["member_role", [id("member1"), "co"]], // 같은 값이면 안 바뀌고 기록도 없음
      ["join_decide", [id("pending"), { approve: true, to: "co" }]],
      ["join_config_set", [{ mode: "invite", join_q: "어디서 왔어요?" }]],
      ["join_config_set", [{ mode: "invite" }]], // 바뀐 것 없음 → 기록 없음
      ["delegate_set", [{ boards: false }]], // 게시판 설정을 끄면 권한 · 지우기도 꺼져요
      ["invite_delete", [fakeInvite]],
      ["member_reset_code", [id("member2")]],
      ["member_kick", [id("member2")]],
    ];
    for (const [door, args] of steps) {
      const [s, f] = await both(owner, door, ...args);
      expect(s.ok, `서버 ${door}`).toBe(true);
      expect(f.ok, `가짜 ${door}`).toBe(true);
    }
    const server = (await auditSince(before)).map((r) => [r.action, r.target_label, r.meta]);
    const fakeLog = getDb().audit_log.map((r) => [r.action, r.target_label, r.meta]);
    expect(server).toEqual(fakeLog);
    expect(server.map((r) => r[0])).toEqual(["member.role", "join.approve", "join.config", "delegate.set", "invite.delete", "reset.create", "member.kick"]);
    expect(server[0]![2]).toEqual({ from: "member", to: "co" });
    expect(server[2]![2]).toEqual({ fields: ["mode", "join_q"], mode: "invite" });
    expect(server[3]![2]).toEqual({ on: [], off: ["boards", "perm"] });
    // 탈퇴도 남아요(이름이 지워지기 전에 적어요)
    const w = await as("world_only");
    expect((await w.call("account_leave", "탈퇴")).body.ok).toBe(true);
    const [last] = await sql`select actor_name, action, target_label from app.audit_log order by id desc limit 1`;
    expect(last).toEqual({ actor_name: "길손", action: "member.leave", target_label: "길손" });
  });

  it("거절로 끝난 일은 관리 기록도 없던 일이에요(반쯤 된 기록 0)", async () => {
    const before = (await sql`select coalesce(max(id), 0)::int as n from app.audit_log`)[0]!.n as number;
    const co = await as("co", "all");
    await co.call("member_role", id("owner"), "member");
    await co.call("join_decide", "u-nobody", { approve: true });
    await co.call("join_config_set", { mode: "nope" });
    expect(await auditSince(before)).toEqual([]);
  });

  it("공동 작성자('멤버 관리')는 멤버 · 세계 전용 멤버만 바꾸고, 바꾸면 그 사람의 다음 요청부터 새 역할이에요", async () => {
    const co = await as("co", "only:members");
    const m1 = await as("member1");
    expect((await co.call("member_role", id("member1"), "member")).body).toMatchObject({ ok: true, data: { role: "member" } });
    expect((await co.call("member_role", id("world_only"), "member")).body).toMatchObject({ ok: true, data: { role: "member" } });
    const owner = await as("owner");
    expect((await owner.call("member_role", id("member1"), "co")).body.ok).toBe(true);
    expect((await m1.call("get_viewer")).body).toMatchObject({ data: { role: "co" } });
  });

  it("비밀번호 바꾸기 뒤: 다시 정하기 코드는 사라지고, 새 비밀번호로만 들어와요", async () => {
    const owner = await as("owner");
    const code = ((await owner.call("member_reset_code", id("member2"))).body as R & { data: { code: string } }).data.code;
    const b = await as("member2");
    expect((await b.call("account_password", { current: PW, next: "anotherpass99" })).body.ok).toBe(true);
    expect((await new Browser().call("reset_check", { login_id: LOGIN.member2, code })).body).toMatchObject({ reason: "wrong" });
    expect(await sql`select 1 from app.sessions where member_id = ${id("member2")}`).toHaveLength(1); // 이 기기 하나만
    expect((await sql`select keep from app.sessions where token_hash = ${tokenHash(b.token!)}`)[0]).toEqual({ keep: false });
  });
});

describe("예산(24 문서 5-1) — B3의 화면", () => {
  it("제어판 › 멤버 화면 한 번 · 역할 바꾸기 버튼 한 번 · 관리 기록 한 번이 예산 안이에요", async () => {
    const b = await as("owner");
    const m = doorMeter();
    metering = m;
    for (const name of ["get_viewer", "member_list", "join_pending_list"]) await b.call(name);
    const screen = { ...m.used };
    m.reset();
    await b.call("member_role", id("member1"), "co");
    const button = { ...m.used };
    m.reset();
    await b.call("audit_list");
    const audit = { ...m.used };
    metering = null;
    console.log(
      `[예산 B3] 멤버 화면: 호출 ${screen.calls}번 · DB 물음 ${screen.queries}번 · DB에서 ${(screen.dbBytes / KB).toFixed(1)}KB · 브라우저로 ${(screen.outBytes / KB).toFixed(1)}KB / 역할 버튼: 호출 ${button.calls}번 · DB 물음 ${button.queries}번 / 관리 기록: DB 물음 ${audit.queries}번 · 브라우저로 ${(audit.outBytes / KB).toFixed(1)}KB`,
    );
    expect(overBudget(screen, BUDGET.screen, "멤버 화면")).toEqual([]);
    expect(overBudget(button, BUDGET.action, "역할 버튼")).toEqual([]);
    expect(overBudget(audit, BUDGET.action, "관리 기록")).toEqual([]);
  });
});
