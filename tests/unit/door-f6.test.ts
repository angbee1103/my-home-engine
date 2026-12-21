import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as door from "@/lib/data/fake";
import { _setSetupSecretForTests } from "@/lib/data/fake/install";
import { FAKE_INVITE, FAKE_LOGIN_PASSWORD, FAKE_SETUP_SECRET, PEOPLE, REJECTED } from "@/lib/data/fake/seed";
import { setSim } from "@/lib/data/fake/simulate";
import { _resetAllForTests, clearPasses, getDb, getSession, mutate, setSession } from "@/lib/data/fake/store";
import type { Result } from "@/lib/data/types";
import { JOIN_FLOOD, LOGIN_LOCK, PENDING_MAX, RESET_LOCK, SETUP_LOCK, SETUP_SECRET_MIN } from "@/lib/config/limits";

/**
 * F6 — 계정 · 설치의 문(D2 2장 · 6장 · D8 7-1 · X1-08 · X1-12 · X1-18 · X1-79 · X1-82).
 * 화면이 무엇을 숨기든 문이 한 번 더 막는지, 그리고 "한 가지 문구" 규칙대로 답의 모양이 같은지 봐요.
 */

type Who = "guest" | keyof typeof PEOPLE;
function as(who: Who) {
  setSession({ id: who === "guest" ? null : PEOPLE[who], keepLogin: false });
  clearPasses();
}
const ok = <T>(r: Result<T>): T => {
  if (!r.ok) throw new Error(`실패: ${JSON.stringify(r)}`);
  return r.data;
};
const PW = FAKE_LOGIN_PASSWORD;
const join = (over: Record<string, unknown> = {}) =>
  door.join_apply({ nickname: "새 이웃", login_id: "neighbor", password: "longpassword1", password2: "longpassword1", answer: "", age_ok: true, ...over });
const makeCode = (memberId: string, code = "R-ABCD-EFGH", minutes = 30) =>
  mutate((d) => {
    d.reset_codes = d.reset_codes.filter((r) => r.member_id !== memberId);
    d.reset_codes.push({ member_id: memberId, code, expires_at: new Date(Date.now() + minutes * 60_000).toISOString() });
  });

beforeEach(() => {
  _resetAllForTests();
  getDb();
  as("guest");
});
afterEach(() => {
  _setSetupSecretForTests(FAKE_SETUP_SECRET);
  setSim({ down: false, saveFail: false });
});

describe("로그인(D2 2-4 · 6장)", () => {
  it("맞으면 그 사람으로 · 로그인 유지 표시가 남아요", async () => {
    expect(ok(await door.sign_in({ login_id: "chestnut", password: PW, keep: true }))).toEqual({ status: "in" });
    expect(getSession()).toEqual({ id: PEOPLE.member1, keepLogin: true });
    const v = ok(await door.get_viewer());
    expect(v.role).toBe("member");
    expect(v.keepLogin).toBe(true);
  });

  it("아이디는 소문자로 바꿔 받아요", async () => {
    expect(ok(await door.sign_in({ login_id: "  ChestNut ", password: PW }))).toEqual({ status: "in" });
  });

  it("없는 아이디와 틀린 비밀번호는 똑같은 답(무엇이 틀렸는지 안 알림)", async () => {
    const a = await door.sign_in({ login_id: "nobody", password: PW });
    const b = await door.sign_in({ login_id: "ginkgo", password: "wrong-password" });
    expect(a).toEqual({ ok: false, error: "blocked", reason: "wrong", left: LOGIN_LOCK.tries - 1 });
    expect(b).toEqual(a);
    expect(getSession().id).toBeNull();
  });

  it("다섯 번 틀리면 잠기고, 잠긴 동안은 맞는 비밀번호도 안 통해요(먼저 세고 확인 — X1-18) · 없는 아이디도 똑같이 잠겨요", async () => {
    for (const id of ["acorn", "ghost"]) {
      for (let i = 1; i <= LOGIN_LOCK.tries; i++) {
        const r = await door.sign_in({ login_id: id, password: "x-wrong-x" });
        expect(r).toMatchObject({ ok: false, error: "blocked", left: LOGIN_LOCK.tries - i, reason: i === LOGIN_LOCK.tries ? "locked" : "wrong" });
      }
      expect(await door.sign_in({ login_id: id, password: PW })).toEqual({ ok: false, error: "blocked", reason: "locked", left: 0 });
    }
    expect(getSession().id).toBeNull();
  });

  it("승인 대기 · 거절됨은 비밀번호까지 맞았을 때만 알려요", async () => {
    expect(await door.sign_in({ login_id: "sprout", password: "nope-nope-nope" })).toMatchObject({ error: "blocked", reason: "wrong" });
    expect(await door.sign_in({ login_id: "pebble", password: "nope-nope-nope" })).toMatchObject({ error: "blocked", reason: "wrong" });
    expect(ok(await door.sign_in({ login_id: "sprout", password: PW }))).toEqual({ status: "pending" });
    expect(ok(await door.sign_in({ login_id: "pebble", password: PW }))).toEqual({ status: "rejected" });
    const v = ok(await door.get_viewer());
    expect(v.role).toBe("pending"); // 거절됨도 권한은 승인 대기와 같음(D7 9장 5번)
    expect(v.rejected).toBe(true);
  });

  it("빈칸은 invalid(세지 않음)", async () => {
    expect(await door.sign_in({ login_id: "", password: "" })).toEqual({ ok: false, error: "invalid", fields: ["login_id", "password"] });
  });

  it("비밀번호는 어떤 답에도 안 실려요", async () => {
    ok(await door.sign_in({ login_id: "sprout", password: PW }));
    const answers = [await door.get_viewer(), await door.my_application(), await door.get_home(), await door.install_state()];
    expect(JSON.stringify(answers)).not.toContain(PW);
  });
});

describe("가입 신청(D2 2-2)", () => {
  it("되면 승인 대기로 로그인되고, 내 신청 정보는 본인만 받아요", async () => {
    expect(ok(await join({ answer: "친구 소개" }))).toEqual({ status: "pending" });
    const app = ok(await door.my_application());
    expect(app).toMatchObject({ nickname: "새 이웃", login_id: "neighbor", state: "pending" });
    expect(getDb().members.find((m) => m.login_id === "neighbor")?.answer).toBe("친구 소개");
    // 다른 사람은 못 받음
    for (const who of ["guest", "member1", "owner"] as const) {
      as(who);
      expect(await door.my_application()).toEqual({ ok: false, error: "forbidden" });
    }
    // 새 계정으로 로그인됨
    as("guest");
    expect(ok(await door.sign_in({ login_id: "neighbor", password: "longpassword1" }))).toEqual({ status: "pending" });
  });

  it("이미 계정이 있는 사람은 신청 못 해요(문이 막음)", async () => {
    for (const who of ["pending", "member1", "co", "owner", "world"] as const) {
      as(who);
      expect(await join()).toEqual({ ok: false, error: "forbidden" });
    }
  });

  it("칸 검사 — 짧은 닉네임 · 아이디 글자 · 짧은 비밀번호 · 다른 확인 · 연령 체크를 문이 다시 봐요", async () => {
    const r = await door.join_apply({ nickname: "a", login_id: "Bad Id!", password: "short", password2: "other", age_ok: false });
    expect(r).toMatchObject({ ok: false, error: "invalid" });
    expect((r as { fields: string[] }).fields).toEqual(expect.arrayContaining(["nickname", "login_id", "password", "password2", "age"]));
  });

  it("이미 쓰는 아이디 · 이름 — 이름은 안 보이는 글자 · 빈칸 · 닮은 글자까지 같은 이름(X1-79)", async () => {
    expect(await join({ login_id: "chestnut" })).toMatchObject({ fields: ["login_id_taken"] });
    for (const nick of ["밤송이", " 밤송이 ", "밤\u200b송이", "밤 송이", "밤송이\u00ad"]) {
      expect(await join({ nickname: nick })).toMatchObject({ fields: ["nickname_taken"] });
    }
    mutate((d) => void (d.members.find((m) => m.id === PEOPLE.member2)!.nickname = "Ari"));
    for (const nick of ["ari", "ARI", "Аri", "A r i", "Ar1"]) expect(await join({ nickname: nick })).toMatchObject({ fields: ["nickname_taken"] }); // А = 키릴
  });

  it("거절된 신청은 아이디 · 닉네임을 붙잡지 않아요 — 같은 아이디로 오면 거절된 줄을 지우고 받아요(X1-12)", async () => {
    expect(ok(await join({ login_id: "pebble", nickname: "조약돌" }))).toEqual({ status: "pending" });
    const d = getDb();
    expect(d.members.some((m) => m.id === REJECTED)).toBe(false);
    expect(d.member_secrets.some((s) => s.member_id === REJECTED)).toBe(false);
    expect(d.members.filter((m) => m.login_id === "pebble")).toHaveLength(1);
  });

  it("초대 코드로만: 없음 · 기한 끝 · 틀림은 한 가지 답 · 맞으면 쓸 수 있는 횟수가 줄어요", async () => {
    mutate((d) => void (d.home_public.join_mode = "invite"));
    for (const invite of [undefined, "", FAKE_INVITE.expired, "WRONGCODE9"]) expect(await join({ invite })).toEqual({ ok: false, error: "invalid", fields: ["invite"] });
    const before = getDb().invite_codes.find((c) => c.code === FAKE_INVITE.ok)!.uses_left!;
    expect(ok(await join({ invite: FAKE_INVITE.ok.toLowerCase() }))).toEqual({ status: "pending" });
    expect(getDb().invite_codes.find((c) => c.code === FAKE_INVITE.ok)!.uses_left).toBe(before - 1);
  });

  it("받지 않음이면 보이되 막힘(join_closed)", async () => {
    mutate((d) => void (d.home_public.join_mode = "closed"));
    expect(await join()).toEqual({ ok: false, error: "blocked", reason: "join_closed" });
  });

  it("연령 안내를 끄면 체크 없이도 · 가입 질문을 끄면 답을 무시해요", async () => {
    mutate((d) => {
      d.home_public.age_on = false;
      d.home_public.join_q = "";
    });
    expect(ok(await join({ age_ok: undefined, answer: "x".repeat(200) }))).toEqual({ status: "pending" });
    expect(getDb().members.find((m) => m.login_id === "neighbor")?.answer).toBeNull();
  });

  it(`같은 곳에서 너무 자주(JOIN_FLOOD ${JOIN_FLOOD.perHour}번) · 대기가 꽉 차면(PENDING_MAX) 막혀요`, async () => {
    for (let i = 0; i < JOIN_FLOOD.perHour; i++) {
      as("guest");
      ok(await join({ login_id: `flood${i}a`, nickname: `도배${i}번` }));
    }
    as("guest");
    expect(await join({ login_id: "floodlast", nickname: "도배끝" })).toEqual({ ok: false, error: "blocked", reason: "flood" });

    _resetAllForTests();
    getDb();
    as("guest");
    mutate((d) => {
      for (let i = d.members.filter((m) => m.role === "pending").length; i < PENDING_MAX; i++)
        d.members.push({ id: `u-p${i}`, login_id: `pend${i}xx`, nickname: `대기${i}`, role: "pending", applied_at: new Date().toISOString(), approved_at: null });
    });
    expect(await join()).toEqual({ ok: false, error: "blocked", reason: "pending_full" });
  });

  it("신청 취소하면 계정 · 비밀번호 줄이 지워지고 로그아웃 · 아이디가 풀려요", async () => {
    ok(await join());
    ok(await door.join_cancel());
    expect(getSession().id).toBeNull();
    expect(getDb().members.some((m) => m.login_id === "neighbor")).toBe(false);
    expect(ok(await join())).toEqual({ status: "pending" });
  });
});

describe("비밀번호 다시 정하기(D2 2-5 · X1-82)", () => {
  it("아이디 · 코드 · 시간 중 무엇이 틀렸는지 같은 답 · 다섯 번이면 잠김", async () => {
    makeCode(PEOPLE.member1, "R-ABCD-EFGH");
    makeCode(PEOPLE.member2, "R-OLDO-LDOL", -1); // 시간이 지난 코드
    const a = await door.reset_check({ login_id: "nobody", code: "R-ABCD-EFGH" });
    const b = await door.reset_check({ login_id: "chestnut", code: "R-WRON-GGGG" });
    const c = await door.reset_check({ login_id: "ginkgo", code: "R-OLDO-LDOL" });
    const e = await door.reset_check({ login_id: "acorn", code: "R-ABCD-EFGH" }); // 남의 코드
    for (const r of [a, b, c, e]) expect(r).toEqual({ ok: false, error: "blocked", reason: "wrong", left: RESET_LOCK.tries - 1 });
    for (let i = 2; i <= RESET_LOCK.tries; i++) await door.reset_check({ login_id: "nobody", code: "R-XXXX-XXXX" });
    expect(await door.reset_check({ login_id: "nobody", code: "R-ABCD-EFGH" })).toMatchObject({ reason: "locked" });
  });

  it("맞으면 새 비밀번호 — 둘째 걸음에서 코드를 한 번 더 보고, 바꾸면 코드가 사라지고 그 사람은 로그아웃", async () => {
    makeCode(PEOPLE.member1, "R-ABCD-EFGH");
    ok(await door.reset_check({ login_id: "chestnut", code: "r-abcd-efgh" }));
    // 둘째 걸음에 다른 코드를 끼워 넣으면 안 됨(X1-82)
    expect(await door.reset_set({ login_id: "chestnut", code: "R-ZZZZ-ZZZZ", password: "brand-new-pass" })).toMatchObject({ error: "blocked", reason: "wrong" });
    expect(await door.reset_set({ login_id: "chestnut", code: "R-ABCD-EFGH", password: "short" })).toEqual({ ok: false, error: "invalid", fields: ["password"] });
    as("member1"); // 이 브라우저가 그 사람이었다면
    ok(await door.reset_set({ login_id: "chestnut", code: "R-ABCD-EFGH", password: "brand-new-pass" }));
    expect(getSession().id).toBeNull();
    expect(getDb().reset_codes.some((r) => r.member_id === PEOPLE.member1)).toBe(false);
    expect(await door.sign_in({ login_id: "chestnut", password: PW })).toMatchObject({ error: "blocked" });
    expect(ok(await door.sign_in({ login_id: "chestnut", password: "brand-new-pass" }))).toEqual({ status: "in" });
    // 같은 코드는 다시 못 씀
    as("guest");
    expect(await door.reset_check({ login_id: "chestnut", code: "R-ABCD-EFGH" })).toMatchObject({ reason: "wrong" });
  });
});

describe("설치 · 주인 줄(D8 7-1 · X1-08 · D7 S2 · S3 · S15 · S16)", () => {
  const dropOwners = (installed: boolean) =>
    mutate((d) => {
      d.members = d.members.filter((m) => m.role !== "owner");
      d.member_secrets = d.member_secrets.filter((s) => s.member_id !== PEOPLE.owner);
      if (!installed) d.home_private.installed_at = null;
    });

  it("보통 홈은 ready · 설치 길은 없는 길과 같은 답", async () => {
    expect(ok(await door.install_state())).toEqual({ state: "ready" });
    expect(await door.setup_unlock({ secret: FAKE_SETUP_SECRET })).toEqual({ ok: false, error: "notfound" });
    expect(door._beforeDoor("get_home")).toBeNull();
  });

  it("설치 전: 설치 길 말고는 모든 문이 '없음'(홈 내용 0)", async () => {
    dropOwners(false);
    expect(ok(await door.install_state())).toEqual({ state: "setup" });
    for (const name of ["get_home", "list_boards", "list_posts", "get_post", "get_viewer", "list_themes", "sign_in", "join_apply"]) expect(door._beforeDoor(name)).toEqual({ ok: false, error: "notfound" });
    for (const name of ["install_state", "setup_unlock", "setup_create"]) expect(door._beforeDoor(name)).toBeNull();
  });

  it("설치 비밀 값: 틀리면 남은 횟수 · SETUP_LOCK이면 잠김 · 맞으면 연결 점검 줄(비밀 값은 안 실림)", async () => {
    dropOwners(false);
    expect(await door.setup_unlock({ secret: "nope" })).toEqual({ ok: false, error: "blocked", reason: "wrong", left: SETUP_LOCK.tries - 1 });
    const r = ok(await door.setup_unlock({ secret: FAKE_SETUP_SECRET }));
    expect(r.checks.map((c) => c.key)).toEqual(["db", "storage", "rls", "usage"]);
    expect(JSON.stringify(r)).not.toContain(FAKE_SETUP_SECRET);
    for (let i = 1; i <= SETUP_LOCK.tries; i++) await door.setup_unlock({ secret: "nope" });
    expect(await door.setup_unlock({ secret: FAKE_SETUP_SECRET })).toMatchObject({ reason: "locked" });
  });

  it(`서버 설정의 비밀 값이 없거나 ${SETUP_SECRET_MIN}자보다 짧으면 맞게 넣어도 못 가요(S16)`, async () => {
    dropOwners(false);
    _setSetupSecretForTests("short-secret");
    expect(await door.setup_unlock({ secret: "short-secret" })).toEqual({ ok: false, error: "blocked", reason: "short_secret" });
    expect(await door.setup_create({ secret: "short-secret", nickname: "새 주인", login_id: "newowner", password: "owner-password", home_name: "새 홈" })).toMatchObject({ reason: "short_secret" });
    _setSetupSecretForTests(null);
    expect(await door.setup_unlock({ secret: "" })).toEqual({ ok: false, error: "blocked", reason: "no_secret" });
  });

  it("주인 계정을 만들면 주인으로 로그인 · 홈 이름 · 설치한 때가 적히고, 그 뒤 설치 길은 영영 닫혀요", async () => {
    dropOwners(false);
    expect(await door.setup_create({ secret: FAKE_SETUP_SECRET, nickname: "", login_id: "A", password: "x", home_name: "" })).toMatchObject({ error: "invalid" });
    expect(await door.setup_create({ secret: "wrong", nickname: "새 주인", login_id: "newowner", password: "owner-password", home_name: "새 홈" })).toMatchObject({ reason: "wrong" });
    ok(await door.setup_create({ secret: FAKE_SETUP_SECRET, nickname: "새 주인", login_id: "newowner", password: "owner-password", password2: "owner-password", home_name: "새 홈" }));
    expect(ok(await door.install_state())).toEqual({ state: "ready" });
    expect(ok(await door.get_viewer()).role).toBe("owner");
    expect(ok(await door.get_home()).name).toBe("새 홈");
    expect(getDb().home_private.installed_at).not.toBeNull();
    // 한 번 더(동시에 누른 둘째 사람)
    as("guest");
    expect(await door.setup_create({ secret: FAKE_SETUP_SECRET, nickname: "가로채기", login_id: "thief", password: "thief-password", home_name: "남의 홈" })).toEqual({ ok: false, error: "notfound" });
    expect(getDb().members.filter((m) => m.role === "owner")).toHaveLength(1);
  });

  it("설치를 마친 홈에서 주인 줄이 없으면 broken — 설치 길은 안 열리고 모든 문이 '없음'(X1-08)", async () => {
    dropOwners(true);
    expect(ok(await door.install_state())).toEqual({ state: "broken" });
    expect(await door.setup_unlock({ secret: FAKE_SETUP_SECRET })).toEqual({ ok: false, error: "notfound" });
    expect(await door.setup_create({ secret: FAKE_SETUP_SECRET, nickname: "가로채기", login_id: "thief", password: "thief-password", home_name: "남의 홈" })).toEqual({ ok: false, error: "notfound" });
    expect(door._beforeDoor("get_home")).toEqual({ ok: false, error: "notfound" });
  });
});

describe("고장 흉내(D8 7-4 — 확인용)", () => {
  it("서버에 못 닿음이면 모든 문이 오류를 던지고, 저장 실패면 저장 문만", () => {
    setSim({ down: true, saveFail: false });
    expect(() => door._beforeDoor("get_home")).toThrow();
    expect(() => door._beforeDoor("install_state")).toThrow();
    setSim({ down: false, saveFail: true });
    expect(door._beforeDoor("get_home")).toBeNull();
    expect(() => door._beforeDoor("post_create")).toThrow();
    expect(() => door._beforeDoor("draft_save")).toThrow();
    setSim({ down: false, saveFail: false });
    expect(door._beforeDoor("post_create")).toBeNull();
  });
});
