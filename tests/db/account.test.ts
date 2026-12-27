import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { _setSetupSecretForTests } from "@/lib/data/fake/install";
import { FAKE_INVITE, FAKE_SETUP_SECRET } from "@/lib/data/fake/seed";
import { _resetAllForTests, getDb, mutate } from "@/lib/data/fake/store";
import { safeNext } from "@/lib/data/validate";
import { JOIN_FLOOD, LOGIN_LOCK, PENDING_MAX, RESET_LOCK, SETUP_LOCK } from "@/lib/config/limits";
import { resetCodeHash } from "@/lib/server/codes";
import { DOORS } from "@/lib/server/doors";
import { handleDoorRequest } from "@/lib/server/handle";
import { _setHashCostForTests, hashPassword } from "@/lib/server/password";
import { resolveWho, tokenHash } from "@/lib/server/session";
import { SHEET } from "../access/sheet";
import { LOGIN, PW, browserKit, fake, fakeAs, freshIp, restoreDb, snapshotDb, type R, type Snap } from "./browser";
import { CANARY_B1, PERSON_ID } from "../seed/people";
import { SEED_HASH_LOGN } from "../seed/seedDb";
import { ROOT, connect } from "./helpers";
import { BUDGET, KB, doorMeter, overBudget } from "../budget/meter";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

/**
 * 정답지 — B2(설치 · 가입 · 로그인 · 다시 정하기)의 줄을 **서버 문**(api)과 **가짜 문**(fake)에 해 봐요.
 *
 * - 서버 문은 진짜 길과 똑같이 불러요: 문 틀(handleDoorRequest) + 로그인 표시 쿠키(resolveWho) + 시험용 DB.
 *   브라우저 하나 = 쿠키 하나 + 접속한 곳 하나(`Browser`). 접속한 곳을 바꾸면 "다른 곳"이에요.
 * - via에 fake가 있는 줄은 가짜 문에도 같은 일을 하고 **답이 같은지** 견줘요(25 문서 2장 2번).
 * - 줄마다 해 보는 일은 아래 PROBES에 줄 번호로 있어요. B2에서 켠 줄이 여기 없으면(또는 거꾸로) 떨어져요.
 * - 시험이 DB를 바꾸면 끝날 때 처음 모습으로 돌려놔요(같은 DB를 다른 시험 파일이 이어 써요).
 */
const sql = connect(10);
_setHashCostForTests(SEED_HASH_LOGN);
process.env.SETUP_SECRET = FAKE_SETUP_SECRET;

/** 예산 재기(24 문서 5-1) — 켜 두면 Browser가 부르는 문마다 세요 */
let metering: ReturnType<typeof doorMeter> | null = null;
const { Browser } = browserKit(sql, () => metering);

const joinInput = (over: Record<string, unknown> = {}) => ({ nickname: "새 이웃", login_id: "zzneighbor", password: "longpassword1", password2: "longpassword1", answer: "", age_ok: true, ...over });
const count = async (q: Promise<readonly Record<string, unknown>[]>) => ((await q)[0]!.n as number);
const members = (login: string) => count(sql`select count(*)::int as n from app.members where login_id = ${login}`);

/* ── 처음 모습을 적어 두고 시험마다 돌려놔요 ─────────────────────── */

let snap: Snap;
beforeAll(async () => {
  snap = await snapshotDb(sql);
});
async function restore() {
  await restoreDb(sql, snap);
  process.env.SETUP_SECRET = FAKE_SETUP_SECRET;
}
beforeEach(() => {
  _resetAllForTests();
  getDb();
  fakeAs("guest");
  _setSetupSecretForTests(FAKE_SETUP_SECRET);
});
afterEach(restore);
afterAll(async () => {
  await restore();
  await sql.end();
});

/** 서버 · 가짜 둘 다 "주인이 없는 홈"으로(설치 전 = setup / 설치를 마쳤는데 주인 줄이 없음 = broken) */
async function homeState(state: "setup" | "broken") {
  await sql`update app.members set role = 'member' where role = 'owner'`;
  if (state === "setup") await sql`update app.home_private set installed_at = null`;
  mutate((d) => {
    for (const m of d.members) if (m.role === "owner") m.role = "member";
    if (state === "setup") d.home_private.installed_at = null;
  });
}

/** 다시 정하기 코드를 만들어 두기(B3의 문 대신 — 서버는 지문으로 · 가짜는 글자 그대로) */
async function makeReset(who: "member2" | "member1", code: string, minutes = 30) {
  const id = PERSON_ID[who]!;
  const hash = await resetCodeHash(sql, id, code);
  const until = new Date(Date.now() + minutes * 60_000);
  await sql`
    insert into app.reset_codes (member_id, code_hash, made_by, expires_at) values (${id}, ${hash}, 'u-owner', ${until})
    on conflict (member_id) do update set code_hash = excluded.code_hash, expires_at = excluded.expires_at`;
  mutate((d) => {
    d.reset_codes = d.reset_codes.filter((r) => r.member_id !== id);
    d.reset_codes.push({ member_id: id, code, expires_at: until.toISOString() });
  });
}

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;
const reasonsOf = (rs: R[]) => rs.map((r) => (r.ok ? "ok" : `${r.error}:${r.reason ?? ""}:${r.left ?? ""}`));

/* ── 줄마다 해 보는 일 ─────────────────────────────────────── */

const PROBES: Record<string, () => Promise<void>> = {
  A1: async () => {
    const tries = 9;
    const none: number[] = [];
    const bad: number[] = [];
    let a!: R;
    let b!: R;
    for (let i = 0; i < tries; i++) {
      const t0 = performance.now();
      a = (await new Browser().call("sign_in", { login_id: "zznobody", password: "wrongpassword" })).body;
      none.push(performance.now() - t0);
      const t1 = performance.now();
      b = (await new Browser().call("sign_in", { login_id: LOGIN.member1, password: "wrongpassword" })).body;
      bad.push(performance.now() - t1);
    }
    expect(a).toEqual(b);
    expect(a).toEqual({ ok: false, error: "blocked", reason: "wrong", left: LOGIN_LOCK.tries - 1 });
    // 빠르기: 가운데 값의 차이가 10ms 또는 큰 쪽의 절반 안(없는 아이디에도 같은 세기의 계산을 한 번 해요)
    const [x, y] = [median(none), median(bad)];
    expect(Math.abs(x - y), `없는 아이디 ${x.toFixed(1)}ms · 틀린 비밀번호 ${y.toFixed(1)}ms`).toBeLessThan(Math.max(10, Math.max(x, y) / 2));
    // 가짜 문도 같은 답
    expect(await fake("sign_in", { login_id: "zznobody", password: "wrongpassword" })).toEqual(a);
    _resetAllForTests();
    expect(await fake("sign_in", { login_id: LOGIN.member1, password: "wrongpassword" })).toEqual(a);
  },
  A2: async () => {
    const run = async (login: string) => {
      const b = new Browser();
      const out: R[] = [];
      for (let i = 0; i < LOGIN_LOCK.tries + 1; i++) out.push((await b.call("sign_in", { login_id: login, password: "wrongpassword" })).body);
      out.push((await b.call("sign_in", { login_id: login, password: PW })).body); // 잠긴 뒤에는 맞아도 잠김
      return reasonsOf(out);
    };
    const none = await run("zznobody");
    expect(none).toEqual(await run(LOGIN.member1));
    expect(none.at(-1)).toBe("blocked:locked:0");
    const fakeRun = async (login: string) => {
      const out: R[] = [];
      for (let i = 0; i < LOGIN_LOCK.tries + 1; i++) out.push(await fake("sign_in", { login_id: login, password: "wrongpassword" }));
      out.push(await fake("sign_in", { login_id: login, password: PW }));
      return reasonsOf(out);
    };
    expect(await fakeRun("zznobody")).toEqual(none);
  },
  A3: async () => {
    const attacker = new Browser("203.0.113.66");
    for (let i = 0; i < LOGIN_LOCK.tries + 2; i++) await attacker.call("sign_in", { login_id: LOGIN.member1, password: "wrongpassword" });
    expect((await attacker.call("sign_in", { login_id: LOGIN.member1, password: PW })).body).toMatchObject({ reason: "locked" });
    const me = new Browser("203.0.113.7");
    expect((await me.call("sign_in", { login_id: LOGIN.member1, password: PW })).body).toEqual({ ok: true, data: { status: "in" } });
  },
  A4: async () => {
    const wrong = (await new Browser().call("sign_in", { login_id: "zznobody", password: "wrongpassword" })).body;
    for (const who of ["pending", "rejected"] as const) {
      const got = (await new Browser().call("sign_in", { login_id: LOGIN[who], password: "wrongpassword" })).body;
      expect(got, who).toEqual(wrong);
      expect(await fake("sign_in", { login_id: LOGIN[who], password: "wrongpassword" })).toEqual(wrong);
      // 비밀번호가 맞아야만 그 상태를 알려요
      expect((await new Browser().call("sign_in", { login_id: LOGIN[who], password: PW })).body).toEqual({ ok: true, data: { status: who } });
      expect(await fake("sign_in", { login_id: LOGIN[who], password: PW })).toEqual({ ok: true, data: { status: who } });
    }
  },
  A5: async () => {
    await sql`update app.home_public set join_mode = 'invite'`;
    await sql`insert into app.invite_codes (code, made_at, uses_left) values ('USEDUP2345', now(), 0), ('GONEAWAY23', now(), 5)`;
    await sql`delete from app.invite_codes where code = 'GONEAWAY23'`;
    mutate((d) => {
      d.home_public.join_mode = "invite";
      d.invite_codes.push({ code: "USEDUP2345", expires_at: null, uses_left: 0, made_at: new Date().toISOString() });
    });
    const answers: R[] = [];
    for (const [i, code] of ["NOPENOPE23", FAKE_INVITE.expired, "USEDUP2345", "GONEAWAY23", ""].entries()) {
      const input = joinInput({ login_id: `zzinv${i}`, nickname: `코드${i}`, invite: code });
      const got = (await new Browser().call("join_apply", input)).body;
      answers.push(got);
      expect(await fake("join_apply", input), code).toEqual(got);
    }
    expect(answers.every((a) => JSON.stringify(a) === JSON.stringify(answers[0]))).toBe(true);
    expect(answers[0]).toEqual({ ok: false, error: "invalid", fields: ["invite"] });
    expect(await count(sql`select count(*)::int as n from app.members where login_id like 'zzinv%'`)).toBe(0);
  },
  A6: async () => {
    await makeReset("member2", "R-ABCD-EFGH");
    const ask = (login: string, code: string) => ({ login_id: login, code });
    const cases: Array<[string, () => Promise<void>, { login_id: string; code: string }]> = [
      ["아이디 틀림", async () => {}, ask("zznobody", "R-ABCD-EFGH")],
      ["코드 틀림", async () => {}, ask(LOGIN.member2, "R-ZZZZ-ZZZZ")],
      ["시간 지남", () => makeReset("member2", "R-OLDD-TIME", -1), ask(LOGIN.member2, "R-OLDD-TIME")],
      ["옛 코드", async () => {
        await makeReset("member2", "R-FRST-CODE");
        await makeReset("member2", "R-SCND-CODE");
      }, ask(LOGIN.member2, "R-FRST-CODE")],
      ["이미 씀", async () => {
        await makeReset("member2", "R-USED-ONCE");
        expect((await new Browser().call("reset_set", { ...ask(LOGIN.member2, "R-USED-ONCE"), password: "brandnewpass1" })).body.ok).toBe(true);
        expect((await fake("reset_set", { ...ask(LOGIN.member2, "R-USED-ONCE"), password: "brandnewpass1" })).ok).toBe(true);
      }, ask(LOGIN.member2, "R-USED-ONCE")],
    ];
    const want = { ok: false, error: "blocked", reason: "wrong", left: RESET_LOCK.tries - 1 };
    for (const [label, before, input] of cases) {
      await before();
      expect((await new Browser().call("reset_check", input)).body, label).toEqual(want);
      _resetAllForTests(); // 가짜 문의 세는 칸은 아이디만이라 경우마다 처음부터
      await before().catch(() => {});
      const f = await fake("reset_check", input);
      expect(f, `가짜 ${label}`).toEqual(want);
    }
    // 맞는 코드는 됨 · 한 곳에서 RESET_LOCK만큼 틀리면 잠김(맞는 코드도)
    await makeReset("member2", "R-GOOD-CODE");
    const b = new Browser();
    expect((await b.call("reset_check", ask(LOGIN.member2, "R-GOOD-CODE"))).body).toEqual({ ok: true, data: { ok: true } });
    for (let i = 0; i < RESET_LOCK.tries; i++) await b.call("reset_check", ask(LOGIN.member2, "R-BADD-CODE"));
    expect((await b.call("reset_check", ask(LOGIN.member2, "R-GOOD-CODE"))).body).toMatchObject({ reason: "locked", left: 0 });
  },
  A7: async () => {
    const tries: Array<[string, Record<string, unknown>]> = [
      ["짧은 닉네임", { nickname: "a" }],
      ["아이디 글자 종류", { login_id: "Bad!Id" }],
      ["짧은 비밀번호", { password: "short", password2: "short" }],
      ["비밀번호 두 칸이 다름", { password2: "different12" }],
      ["겹친 아이디", { login_id: LOGIN.member1 }],
      ["닮은 닉네임", { nickname: " 밤송이 " }],
      ["연령 확인 없음", { age_ok: false }],
      ["숫자로 된 값", { nickname: 12345, login_id: ["zzarray"] }],
    ];
    for (const [label, over] of tries) {
      const input = joinInput(over);
      const got = (await new Browser().call("join_apply", input)).body;
      expect(got.ok, label).toBe(false);
      expect(got.error, label).toBe("invalid");
      expect(await fake("join_apply", input), label).toEqual(got);
    }
    // 초대 코드로만 받는 홈에 코드 없이 · 받지 않는 홈
    await sql`update app.home_public set join_mode = 'invite'`;
    mutate((d) => void (d.home_public.join_mode = "invite"));
    const noCode = (await new Browser().call("join_apply", joinInput())).body;
    expect(noCode).toEqual({ ok: false, error: "invalid", fields: ["invite"] });
    expect(await fake("join_apply", joinInput())).toEqual(noCode);
    await sql`update app.home_public set join_mode = 'closed'`;
    mutate((d) => void (d.home_public.join_mode = "closed"));
    const closed = (await new Browser().call("join_apply", joinInput())).body;
    expect(closed).toEqual({ ok: false, error: "blocked", reason: "join_closed" });
    expect(await fake("join_apply", joinInput())).toEqual(closed);
    expect(await members("zzneighbor")).toBe(0);
    expect(await count(sql`select count(*)::int as n from app.members where login_id like 'zz%' or login_id = 'bad!id'`)).toBe(0);
  },
  A8: async () => {
    const input = { ...joinInput(), role: "owner", approved_at: new Date().toISOString(), id: "u-evil", delegate: { members: true }, state: "member" };
    const b = new Browser();
    const got = (await b.call("join_apply", input)).body;
    expect(got).toEqual({ ok: true, data: { status: "pending" } });
    expect(await fake("join_apply", input)).toEqual(got);
    const [m] = await sql`select id, role, approved_at from app.members where login_id = 'zzneighbor'`;
    expect(m).toMatchObject({ role: "pending", approved_at: null });
    expect(m!.id).not.toBe("u-evil");
    // 그 브라우저는 승인 대기로 로그인돼 있어요
    expect((await b.call("get_viewer")).body).toMatchObject({ ok: true, data: { role: "pending", rejected: false } });
  },
  A9: async () => {
    const b = new Browser();
    const out: R[] = [];
    for (let i = 0; i <= JOIN_FLOOD.perHour; i++) {
      const input = joinInput({ login_id: `zzflood${i}`, nickname: `도배${i}` });
      out.push((await new Browser(b.ip).call("join_apply", input)).body);
    }
    expect(reasonsOf(out)).toEqual([...Array(JOIN_FLOOD.perHour).fill("ok"), "blocked:flood:"]);
    const fakeOut: R[] = [];
    for (let i = 0; i <= JOIN_FLOOD.perHour; i++) {
      fakeAs("guest");
      fakeOut.push(await fake("join_apply", joinInput({ login_id: `zzflood${i}`, nickname: `도배${i}` })));
    }
    expect(reasonsOf(fakeOut)).toEqual(reasonsOf(out));
    // 승인 대기가 PENDING_MAX만큼 쌓이면(다른 곳에서도) 막힘
    const have = await count(sql`select count(*)::int as n from app.members where role = 'pending'`);
    for (let i = have; i < PENDING_MAX; i++) await sql`insert into app.members (id, login_id, nickname, name_key, role) values (${`zzp${i}`}, ${`zzpend${i}`}, ${`대기${i}`}, ${`대기${i}`}, 'pending')`;
    const full = (await new Browser().call("join_apply", joinInput({ login_id: "zzlate", nickname: "늦은이" }))).body;
    expect(full).toEqual({ ok: false, error: "blocked", reason: "pending_full" });
    _resetAllForTests();
    mutate((d) => {
      const n = d.members.filter((m) => m.role === "pending").length;
      for (let i = n; i < PENDING_MAX; i++) d.members.push({ id: `zzp${i}`, login_id: `zzpend${i}`, nickname: `대기${i}`, role: "pending", applied_at: new Date().toISOString(), approved_at: null });
    });
    expect(await fake("join_apply", joinInput({ login_id: "zzlate", nickname: "늦은이" }))).toEqual(full);
  },
  A10: async () => {
    const make = { secret: FAKE_SETUP_SECRET, nickname: "새 주인", login_id: "zzowner", password: "ownerpassword1", password2: "ownerpassword1", home_name: "새 홈" };
    const ready = (await new Browser().call("setup_create", make)).body;
    expect(ready).toEqual({ ok: false, error: "notfound" });
    expect(await fake("setup_create", make)).toEqual(ready);
    expect(await count(sql`select count(*)::int as n from app.members where role = 'owner'`)).toBe(1);
    // 주인이 없는 홈이어도 비밀 값이 틀리면 거절 · 주인 0
    await homeState("setup");
    const bad = (await new Browser().call("setup_create", { ...make, secret: "not-the-secret-value-at-all" })).body;
    expect(bad).toEqual({ ok: false, error: "blocked", reason: "wrong", left: SETUP_LOCK.tries - 1 });
    expect(await fake("setup_create", { ...make, secret: "not-the-secret-value-at-all" })).toEqual(bad);
    expect(await count(sql`select count(*)::int as n from app.members where role = 'owner'`)).toBe(0);
  },
  "A11-a": async () => {
    const b = new Browser();
    await b.signIn("pending");
    const got = (await b.call("join_apply", joinInput())).body;
    expect(got).toEqual({ ok: false, error: "forbidden" });
    fakeAs("pending");
    expect(await fake("join_apply", joinInput())).toEqual(got);
    expect(await members("zzneighbor")).toBe(0);
  },
  A15: async () => {
    for (const bad of ["//evil.example/x", "https://evil.example", "/\\evil.example", "javascript:alert(1)", "evil.example", "", 42, null]) expect(safeNext(bad), String(bad)).toBe("/");
    expect(safeNext("/b/notes?q=1#c")).toBe("/b/notes?q=1#c");
  },
  A16: async () => {
    // 엔진은 Supabase의 로그인 서비스를 아예 쓰지 않아요 — 그 서비스에 계정이 생길 길(가입 문을 부르는 코드)이 없어요
    const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
    const deps = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
    // 실시간 하나만(W2-② — 채널에 붙는 것뿐이고 로그인 기능이 없는 라이브러리예요). 로그인까지 든 supabase-js는 여전히 안 돼요
    expect(deps.filter((d) => d.startsWith("@supabase/"))).toEqual(["@supabase/realtime-js"]);
    expect(codeMentions(/auth\/v1|supabase\.auth|signUp\(|signInWithPassword/)).toEqual([]);
  },
  A17: async () => {
    // 우리 계정은 우리 DB에만 있고, 로그인 서비스의 사람 번호와 이어지는 칸이 없어요(멤버 번호 = 우리 번호 — D10-B1 ⑯)
    const cols = (await sql`select column_name from information_schema.columns where table_schema = 'app' and table_name = 'members'`).map((r) => r.column_name as string);
    expect(cols.filter((c) => /auth|uid|email/.test(c))).toEqual([]);
    // 로그인 표시는 우리 서버가 만들고, 맞는 줄이 없으면 손님이에요(바깥에서 만든 표시로는 못 들어와요 — Z12)
    const forged = new Browser();
    forged.token = "A".repeat(43);
    expect((await forged.call("get_viewer")).body).toMatchObject({ ok: true, data: { id: null, role: "guest" } });
  },
  A18: async () => {
    // 비밀번호가 바뀌는 길은 우리 서버의 문(reset_set · B3의 account_password)뿐이에요 — 바깥 열쇠로는 지문 표에 쓸 수도 읽을 수도 없어요(L1 · B9와 같이)
    expect(codeMentions(/updateUser\(|admin\.updateUserById/)).toEqual([]);
    const writers = codeMentions(/(into|update|from|join)\s+app\.member_secrets/, "lib/server");
    expect(writers.sort()).toEqual(["lib/server/doors/account.ts", "lib/server/doors/install.ts", "lib/server/doors/me.ts"]);
  },
  A19: async () => {
    const old = new Browser();
    expect((await old.call("sign_in", { login_id: LOGIN.rejected, password: PW })).body).toEqual({ ok: true, data: { status: "rejected" } });
    const input = joinInput({ login_id: LOGIN.rejected, nickname: "조약돌" });
    const got = (await new Browser().call("join_apply", input)).body;
    expect(got).toEqual({ ok: true, data: { status: "pending" } });
    expect(await fake("join_apply", input)).toEqual(got);
    // 거절된 줄 · 그 비밀번호 지문 · 그 로그인 표시는 지워졌어요
    expect(await count(sql`select count(*)::int as n from app.members where id = ${PERSON_ID.rejected!}`)).toBe(0);
    expect(await count(sql`select count(*)::int as n from app.member_secrets where member_id = ${PERSON_ID.rejected!}`)).toBe(0);
    expect((await old.call("get_viewer")).body).toMatchObject({ ok: true, data: { id: null, role: "guest" } });
  },
  R1: async () => {
    await homeState("setup");
    const all = await Promise.all(
      [1, 2, 3].map((i) => new Browser().call("setup_create", { secret: FAKE_SETUP_SECRET, nickname: `주인${i}`, login_id: `zzowner${i}`, password: "ownerpassword1", password2: "ownerpassword1", home_name: `홈${i}` })),
    );
    const ok = all.filter((r) => r.body.ok);
    expect(ok.length).toBe(1);
    expect(all.filter((r) => !r.body.ok).map((r) => r.body)).toEqual([{ ok: false, error: "notfound" }, { ok: false, error: "notfound" }]);
    expect(await count(sql`select count(*)::int as n from app.members where role = 'owner'`)).toBe(1);
    expect(await count(sql`select count(*)::int as n from app.audit_log where action = 'owner.setup' and id > ${snap.audit}`)).toBe(1);
    // 주인이 생겼으니 설치 화면은 영영 닫혀요
    expect((await new Browser().call("install_state")).body).toEqual({ ok: true, data: { state: "ready" } });
  },
  R2: async () => {
    await sql`update app.home_public set join_mode = 'invite'`;
    await sql`insert into app.invite_codes (code, made_at, uses_left) values ('ONELEFT234', now(), 1)`;
    const all = await Promise.all([1, 2, 3].map((i) => new Browser().call("join_apply", joinInput({ login_id: `zzrace${i}`, nickname: `경주${i}`, invite: "ONELEFT234" }))));
    expect(all.filter((r) => r.body.ok).length).toBe(1);
    expect(all.filter((r) => !r.body.ok).map((r) => r.body)).toEqual([0, 1].map(() => ({ ok: false, error: "invalid", fields: ["invite"] })));
    expect((await sql`select uses_left from app.invite_codes where code = 'ONELEFT234'`)[0]!.uses_left).toBe(0);
  },
  R3: async () => {
    await makeReset("member2", "R-RACE-CODE");
    const pws = ["racepassword1", "racepassword2", "racepassword3"];
    const all = await Promise.all(pws.map((password) => new Browser().call("reset_set", { login_id: LOGIN.member2, code: "R-RACE-CODE", password })));
    expect(all.filter((r) => r.body.ok).length).toBe(1);
    const won = pws[all.findIndex((r) => r.body.ok)]!;
    for (const pw of pws) {
      const got = (await new Browser().call("sign_in", { login_id: LOGIN.member2, password: pw })).body;
      expect(got.ok, pw).toBe(pw === won);
    }
  },
  R4: async () => {
    const sameId = await Promise.all([1, 2, 3].map((i) => new Browser().call("join_apply", joinInput({ login_id: "zzsameid", nickname: `다른이름${i}` }))));
    expect(sameId.filter((r) => r.body.ok).length).toBe(1);
    for (const r of sameId.filter((x) => !x.body.ok)) expect(r.body).toMatchObject({ error: "invalid", fields: expect.arrayContaining(["login_id_taken"]) });
    const sameNick = await Promise.all([1, 2, 3].map((i) => new Browser().call("join_apply", joinInput({ login_id: `zzsamenick${i}`, nickname: "같은이름" }))));
    expect(sameNick.filter((r) => r.body.ok).length).toBe(1);
    for (const r of sameNick.filter((x) => !x.body.ok)) expect(r.body).toMatchObject({ error: "invalid", fields: expect.arrayContaining(["nickname_taken"]) });
    expect(await members("zzsameid")).toBe(1);
  },
  R20: async () => {
    // two = 셈이 둘인 문(로그인은 접속한 곳별 · 아이디별을 따로 세요). 한꺼번에 오면 접속한 곳에서 먼저 막힌 요청이 아이디의 앞 차례를 받을 수 있어서, 견주는 수가 더 적어질 수는 있어도 많아질 수는 없어요(D11-W8-2b 5-2)
    const burst = async (name: string, input: Record<string, unknown>, lock: { tries: number }, two = false) => {
      const ip = freshIp();
      const all = await Promise.all(Array.from({ length: 100 }, () => new Browser(ip).call(name, input)));
      const rs = all.map((r) => r.body);
      // 실제로 견줘 본 것: "틀림(남은 횟수 1 이상)"이 tries - 1번 + 마지막 한 번(남은 0) · 나머지는 견주지 않고 잠김
      const wrong = rs.filter((r) => r.reason === "wrong").length;
      if (two) expect(wrong, name).toBeLessThanOrEqual(lock.tries - 1);
      else expect(wrong, name).toBe(lock.tries - 1);
      expect(rs.filter((r) => r.reason === "locked").length, name).toBe(100 - wrong);
      return ip;
    };
    const ip = await burst("sign_in", { login_id: LOGIN.member1, password: "wrongpassword" }, LOGIN_LOCK, true);
    expect((await new Browser(ip).call("sign_in", { login_id: LOGIN.member1, password: PW })).body).toMatchObject({ reason: "locked" });
    await makeReset("member2", "R-REAL-CODE");
    await burst("reset_check", { login_id: LOGIN.member2, code: "R-NOPE-CODE" }, RESET_LOCK);
    await homeState("setup");
    await burst("setup_unlock", { secret: "wrong-wrong-wrong-wrong-wrong" }, SETUP_LOCK);
  },
  S2: async () => {
    const ready = (await new Browser().call("setup_unlock", { secret: FAKE_SETUP_SECRET })).body;
    expect(ready).toEqual({ ok: false, error: "notfound" });
    expect(await fake("setup_unlock", { secret: FAKE_SETUP_SECRET })).toEqual(ready);
    await homeState("setup");
    const b = new Browser();
    const seq: R[] = [];
    for (let i = 0; i < SETUP_LOCK.tries + 1; i++) seq.push((await b.call("setup_unlock", { secret: "wrong-wrong-wrong-wrong-wrong" })).body);
    seq.push((await b.call("setup_unlock", { secret: FAKE_SETUP_SECRET })).body); // 잠긴 뒤에는 맞아도 잠김
    for (const r of seq) expect(JSON.stringify(r)).not.toContain("checks");
    const fakeSeq: R[] = [];
    for (let i = 0; i < SETUP_LOCK.tries + 1; i++) fakeSeq.push(await fake("setup_unlock", { secret: "wrong-wrong-wrong-wrong-wrong" }));
    fakeSeq.push(await fake("setup_unlock", { secret: FAKE_SETUP_SECRET }));
    expect(reasonsOf(fakeSeq)).toEqual(reasonsOf(seq));
    // 다른 곳에서 맞는 비밀 값 → 연결 점검 줄(네 줄 · 모두 지나감)
    const good = (await new Browser().call("setup_unlock", { secret: FAKE_SETUP_SECRET })).body as R & { data: { checks: { key: string; ok: boolean }[] } };
    expect(good.ok).toBe(true);
    expect(good.data.checks.map((c) => c.key).sort()).toEqual(["db", "rls", "storage", "usage"]);
    expect(good.data.checks.every((c) => c.ok)).toBe(true);
    expect(JSON.stringify(good)).not.toContain(FAKE_SETUP_SECRET);
  },
  "S3-b": async () => {
    await homeState("setup");
    const member = new Browser();
    // 주인이 없는 동안에는 로그인부터 안 돼요
    expect((await member.call("sign_in", { login_id: LOGIN.member1, password: PW })).body).toEqual({ ok: false, error: "notfound" });
    const args: Record<string, unknown> = { reset_check: { login_id: LOGIN.member2, code: "R-ABCD-EFGH" }, join_apply: joinInput() };
    for (const name of ["get_home", "get_viewer", "my_application", "join_cancel", "reset_check", "join_apply"]) {
      const got = (await new Browser().call(name, args[name] ?? {})).body;
      expect(got, name).toEqual({ ok: false, error: "notfound" });
      expect(await fake(name, args[name] ?? {}), `가짜 ${name}`).toEqual(got);
      expect(JSON.stringify(got)).not.toContain("숲속");
    }
    expect((await new Browser().call("install_state")).body).toEqual({ ok: true, data: { state: "setup" } });
    expect(await fake("install_state")).toEqual({ ok: true, data: { state: "setup" } });
  },
  "S15-b": async () => {
    await homeState("broken");
    const state = (await new Browser().call("install_state")).body;
    expect(state).toEqual({ ok: true, data: { state: "broken" } });
    expect(await fake("install_state")).toEqual(state);
    for (const [name, arg] of [
      ["setup_unlock", { secret: FAKE_SETUP_SECRET }],
      ["setup_create", { secret: FAKE_SETUP_SECRET, nickname: "가로채기", login_id: "zzthief", password: "thiefpassword1", home_name: "남의 홈" }],
      ["get_home", {}],
      ["sign_in", { login_id: LOGIN.member1, password: PW }],
    ] as const) {
      const got = (await new Browser().call(name, arg)).body;
      expect(got, name).toEqual({ ok: false, error: "notfound" });
      expect(await fake(name, arg), `가짜 ${name}`).toEqual(got);
    }
    expect(await count(sql`select count(*)::int as n from app.members where role = 'owner'`)).toBe(0);
  },
  S16: async () => {
    await homeState("setup");
    const make = { nickname: "새 주인", login_id: "zzowner", password: "ownerpassword1", password2: "ownerpassword1", home_name: "새 홈" };
    for (const [secret, reason] of [["short-secret", "short_secret"], [null, "no_secret"]] as const) {
      if (secret) process.env.SETUP_SECRET = secret;
      else delete process.env.SETUP_SECRET;
      _setSetupSecretForTests(secret);
      const got = (await new Browser().call("setup_create", { ...make, secret: secret ?? "" })).body;
      expect(got).toEqual({ ok: false, error: "blocked", reason });
      expect(await fake("setup_create", { ...make, secret: secret ?? "" })).toEqual(got);
    }
    expect(await count(sql`select count(*)::int as n from app.members where role = 'owner'`)).toBe(0);
  },
  Z12: async () => {
    const b = new Browser();
    const r = await b.signIn("member1");
    expect(r.headers.get("set-cookie")).toMatch(/^__Host-v2s=[A-Za-z0-9_-]{43}; Path=\/; HttpOnly; Secure; SameSite=Lax$/); // 로그인 유지 없이 = 끝나는 날 없음
    const token = b.token!;
    // 표시 그대로는 DB 어디에도 없어요(지문만)
    const rows = await sql`select * from app.sessions`;
    expect(JSON.stringify(rows)).not.toContain(token);
    expect(rows.map((x) => x.token_hash)).toContain(tokenHash(token));
    // 로그아웃 → 쿠키 지움 · 그 표시로는 다시 못 들어와요
    const out = await b.call("sign_out", null);
    expect(out.body).toEqual({ ok: true, data: null });
    expect(out.headers.get("set-cookie")).toContain("Max-Age=0");
    const replay = new Browser();
    replay.token = token;
    expect((await replay.call("get_viewer")).body).toMatchObject({ data: { id: null, role: "guest" } });
    expect(replay.lastSetCookie, "맞는 줄이 없는 옛 쿠키는 지워 줘요").toContain("Max-Age=0");
    // 끝난 표시 · 지어낸 표시 · 모양이 아닌 표시
    const keep = new Browser();
    const k = await keep.signIn("member1", true);
    expect(k.headers.get("set-cookie")).toContain("Max-Age=2592000");
    await sql`update app.sessions set expires_at = now() - interval '1 minute' where token_hash = ${tokenHash(keep.token!)}`;
    expect((await keep.call("get_viewer")).body).toMatchObject({ data: { id: null, role: "guest" } });
    for (const bad of ["x".repeat(43), "short", `${"A".repeat(42)};`]) {
      const f = new Browser();
      f.token = bad;
      expect((await f.call("get_viewer")).body, bad).toMatchObject({ data: { id: null, role: "guest" } });
    }
  },
  Z13: async () => {
    for (const who of ["guest", "pending", "rejected", "member1", "co", "owner"] as const) {
      const b = new Browser();
      if (who !== "guest") await b.signIn(who);
      // 인자로 남의 번호를 보내도 무시해요
      const got = (await b.call("get_viewer", PERSON_ID.owner, { id: PERSON_ID.owner })).body as R & { data: Record<string, unknown> };
      expect(got.ok, who).toBe(true);
      expect(got.data.id, who).toBe(PERSON_ID[who]);
      fakeAs(who);
      expect(await fake("get_viewer"), `가짜 ${who}`).toEqual(got);
    }
    // 공동 작성자의 맡기기는 그때 DB의 값(바꾸면 다음 요청부터)
    const co = new Browser();
    await co.signIn("co");
    await sql`update app.home_private set delegates = ${sql.json({ members: true })}`;
    const d = (await co.call("get_viewer")).body as R & { data: { delegate: Record<string, boolean> } };
    expect(Object.entries(d.data.delegate).filter(([, on]) => on).map(([k]) => k)).toEqual(["members"]);
  },
  Z14: async () => {
    for (const who of ["guest", "pending", "rejected", "member1", "owner"] as const) {
      const b = new Browser();
      if (who !== "guest") await b.signIn(who);
      const got = (await b.call("my_application")).body;
      fakeAs(who);
      expect(await fake("my_application"), who).toEqual(got);
      if (who === "pending" || who === "rejected") expect(got).toMatchObject({ ok: true, data: { login_id: LOGIN[who], state: who } });
      else expect(got, who).toEqual({ ok: false, error: "forbidden" });
      expect(JSON.stringify(got)).not.toContain(CANARY_B1.answer);
    }
  },
  Z15: async () => {
    for (const who of ["guest", "member1"] as const) {
      const b = new Browser();
      if (who !== "guest") await b.signIn(who);
      const got = (await b.call("join_cancel")).body;
      expect(got, who).toEqual({ ok: false, error: "forbidden" });
      fakeAs(who);
      expect(await fake("join_cancel"), who).toEqual(got);
    }
    // 새로 신청한 사람(기기 둘)이 취소: 계정 · 지문 · 두 기기의 로그인이 다 사라지고 아이디가 풀려요
    const a = new Browser();
    expect((await a.call("join_apply", joinInput())).body.ok).toBe(true);
    const other = new Browser();
    expect((await other.call("sign_in", { login_id: "zzneighbor", password: "longpassword1" })).body).toEqual({ ok: true, data: { status: "pending" } });
    const mine = (await sql`select id from app.members where login_id = 'zzneighbor'`)[0]!.id as string;
    expect(await count(sql`select count(*)::int as n from app.sessions where member_id = ${mine}`)).toBe(2);
    const done = await a.call("join_cancel");
    expect(done.body).toEqual({ ok: true, data: { done: true } });
    expect(done.headers.get("set-cookie")).toContain("Max-Age=0");
    expect(await members("zzneighbor")).toBe(0);
    expect(await count(sql`select count(*)::int as n from app.sessions where member_id = ${mine}`)).toBe(0);
    expect(await count(sql`select count(*)::int as n from app.member_secrets where member_id = ${mine}`)).toBe(0);
    expect((await other.call("get_viewer")).body).toMatchObject({ data: { id: null, role: "guest" } });
    expect((await new Browser().call("join_apply", joinInput())).body.ok).toBe(true); // 아이디가 풀렸어요
    // 거절된 사람도 자기 신청을 지울 수 있어요(권한이 승인 대기와 같아요 — 가짜 문과 같음)
    const rej = new Browser();
    await sql`insert into app.members (id, login_id, nickname, name_key, role) values ('zzrej', 'zzrejected', '거절된이', '거절된이', 'rejected')`;
    await sql`insert into app.member_secrets (member_id, pw_hash) values ('zzrej', ${await hashPassword(PW)})`;
    expect((await rej.call("sign_in", { login_id: "zzrejected", password: PW })).body).toEqual({ ok: true, data: { status: "rejected" } });
    expect((await rej.call("join_cancel")).body).toEqual({ ok: true, data: { done: true } });
    fakeAs("rejected");
    expect(await fake("join_cancel")).toEqual({ ok: true, data: { done: true } });
  },
};

/** 엔진 코드에서 그 말이 나오는 파일(lib · app · components · features · db — 시험 · B0 실험 스크립트는 빼고) */
function codeMentions(re: RegExp, under = "."): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const n of readdirSync(dir)) {
      if (n === "node_modules" || n.startsWith(".")) continue;
      const p = join(dir, n);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(ts|tsx|mjs|js)$/.test(n) && re.test(readFileSync(p, "utf8"))) out.push(p.slice(ROOT.length + 1));
    }
  };
  for (const top of under === "." ? ["lib", "app", "components", "features", "db"] : [under]) walk(join(ROOT, top));
  return out;
}

describe("정답지 — B2 계정 · 설치(api · fake)", () => {
  const lines = SHEET.filter((l) => l.since === "B2");

  it("B2에서 켠 줄마다 해 보는 일이 있고, 해 보는 일마다 정답지 줄이 있어요", () => {
    expect(Object.keys(PROBES).sort()).toEqual(lines.map((l) => l.id).sort());
  });

  for (const l of lines) it(`${l.id}: ${l.say}`, async () => PROBES[l.id]!());
});

describe("로그인 표시 · 문 틀(B2)", () => {
  it("다른 사이트가 시킨 로그인 요청은 문 앞에서 거절(쿠키도 안 붙음 — L6)", async () => {
    const req = new Request("http://home.test/api/door/sign_in", {
      method: "POST",
      headers: { "content-type": "application/json", host: "home.test", origin: "https://evil.example", "sec-fetch-site": "cross-site" },
      body: JSON.stringify({ args: [{ login_id: LOGIN.member1, password: PW }] }),
    });
    const res = await handleDoorRequest(req, "sign_in", { doors: DOORS, db: () => sql, viewer: resolveWho, log: () => {} });
    expect(res.status).toBe(403);
    expect(res.headers.get("set-cookie")).toBeNull();
  });

  it("비밀번호를 바꾸면(다시 정하기) 그 사람의 모든 기기가 다음 요청부터 손님(D2 2-4 · 실험 9 · 10)", async () => {
    const phone = new Browser();
    const pc = new Browser();
    await phone.signIn("member2", true);
    await pc.signIn("member2");
    await makeReset("member2", "R-PASS-WORD");
    // 둘째 걸음에서도 코드를 다시 봐요(X1-82) — 틀린 코드로는 못 바꿔요
    expect((await new Browser().call("reset_set", { login_id: LOGIN.member2, code: "R-WRNG-CODE", password: "newpassword12" })).body).toMatchObject({ reason: "wrong" });
    expect((await new Browser().call("reset_set", { login_id: LOGIN.member2, code: "R-PASS-WORD", password: "newpassword12" })).body).toEqual({ ok: true, data: { done: true } });
    for (const b of [phone, pc]) expect((await b.call("get_viewer")).body).toMatchObject({ data: { id: null, role: "guest" } });
    expect((await new Browser().call("sign_in", { login_id: LOGIN.member2, password: PW })).body).toMatchObject({ reason: "wrong" });
    expect((await new Browser().call("sign_in", { login_id: LOGIN.member2, password: "newpassword12" })).body).toEqual({ ok: true, data: { status: "in" } });
  });

  it("역할을 바꾸면 다음 요청부터 새 역할이에요(로그인을 다시 안 해도 — 실험 11)", async () => {
    const b = new Browser();
    await b.signIn("member1");
    await sql`update app.members set role = 'co' where id = ${PERSON_ID.member1!}`;
    expect((await b.call("get_viewer")).body).toMatchObject({ data: { role: "co" } });
    await sql`delete from app.sessions where member_id = ${PERSON_ID.member1!}`;
    expect((await b.call("get_viewer")).body).toMatchObject({ data: { role: "guest" } });
  });

  it("로그인 유지는 올 때마다 끝나는 때를 늘려요(SESSION_TOUCH마다 한 번만 DB에 써요)", async () => {
    const b = new Browser();
    await b.signIn("member1", true);
    const h = tokenHash(b.token!);
    await sql`update app.sessions set last_at = now() - interval '2 hours', expires_at = now() + interval '1 day' where token_hash = ${h}`;
    const r = await b.call("get_viewer");
    expect(r.headers.get("set-cookie")).toContain("Max-Age=2592000");
    const [s] = await sql`select expires_at, last_at from app.sessions where token_hash = ${h}`;
    expect((s!.expires_at as Date).getTime()).toBeGreaterThan(Date.now() + 29 * 86_400_000);
    // 바로 또 오면 다시 쓰지 않아요
    expect((await b.call("get_viewer")).headers.get("set-cookie")).toBeNull();
  });

  it("설치를 마치면: 주인 한 명 · 주인으로 로그인 · 처음 값 · 열쇠들 · 관리 기록 한 줄 · 홈 번호가 새로", async () => {
    await homeState("setup");
    const oldHome = (await sql`select home_id from app.home_private`)[0]!.home_id;
    const b = new Browser();
    const ok = await b.call("setup_create", { secret: FAKE_SETUP_SECRET, nickname: "새 주인", login_id: "zzowner", password: "ownerpassword1", password2: "ownerpassword1", home_name: "새 홈" });
    expect(ok.body).toEqual({ ok: true, data: { done: true } });
    expect((await b.call("get_viewer")).body).toMatchObject({ data: { role: "owner", nickname: "새 주인" } });
    expect((await b.call("get_home")).body).toMatchObject({ data: { name: "새 홈", join_mode: "open", age_on: true } });
    const [p] = await sql`select home_id, installed_at, tz, delegates from app.home_private`;
    expect(p!.home_id).not.toBe(oldHome);
    expect(p!.installed_at).not.toBeNull();
    expect(p!.tz).toBe("Asia/Seoul");
    expect(Object.values(p!.delegates as Record<string, boolean>).every(Boolean)).toBe(true);
    const names = (await sql`select name from app.home_secrets`).map((r) => r.name as string);
    for (const n of ["backup_key", "vapid_public", "vapid_private"]) expect(names).toContain(n);
    // 관리 기록에는 비밀번호 · 비밀 값이 없어요
    const audit = await sql`select * from app.audit_log where id > ${snap.audit}`;
    expect(audit.map((a) => a.action)).toEqual(["owner.setup"]);
    expect(JSON.stringify(audit)).not.toContain("ownerpassword1");
    expect(JSON.stringify(audit)).not.toContain(FAKE_SETUP_SECRET);
    // 쿠키를 지운 뒤 다시 로그인돼요
    expect((await new Browser().call("sign_in", { login_id: "zzowner", password: "ownerpassword1" })).body).toEqual({ ok: true, data: { status: "in" } });
  });
});

describe("예산(24 문서 5-1) — B2의 화면", () => {
  it("로그인 화면 한 번(설치 상태 · 지금 보는 사람 · 홈) · 로그인 버튼 한 번이 예산 안이에요", async () => {
    const b = new Browser();
    const m = doorMeter();
    metering = m;
    try {
      for (const name of ["install_state", "get_viewer", "get_home"]) await b.call(name);
      const screen = { ...m.used };
      m.reset();
      await b.call("sign_in", { login_id: LOGIN.member1, password: PW });
      const button = { ...m.used };
      console.log(`[예산 B2] 로그인 화면: 호출 ${screen.calls}번 · DB 물음 ${screen.queries}번 · DB에서 ${(screen.dbBytes / KB).toFixed(1)}KB · 브라우저로 ${(screen.outBytes / KB).toFixed(1)}KB / 로그인 버튼: 호출 ${button.calls}번 · DB 물음 ${button.queries}번 · ${(button.dbBytes / KB).toFixed(1)}KB`);
      expect(overBudget(screen, BUDGET.screen, "로그인 화면")).toEqual([]);
      expect(overBudget(button, BUDGET.action, "로그인 버튼")).toEqual([]);
      expect(screen.outBytes).toBeLessThan(4 * KB);
    } finally {
      metering = null;
    }
  });
});
