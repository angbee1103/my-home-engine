import { beforeEach, describe, expect, it } from "vitest";
import * as door from "@/lib/data/fake";
import { FAKE_LOGIN_PASSWORD, PEOPLE, REJECTED } from "@/lib/data/fake/seed";
import { _resetAllForTests, clearPasses, getDb, getSession, mutate, setSession } from "@/lib/data/fake/store";
import { DELEGATE_KEYS, type DelegateKey } from "@/lib/config/keys";
import { AGE_TEXT_MAX, INVITE_FORM, JOIN_Q_MAX } from "@/lib/config/limits";
import type { Result } from "@/lib/data/types";
import { lastSeenText } from "@/features/admin/members/MemberList";

/**
 * F21 ① — 제어판 › 멤버(시안 12-5 · 12-6 · D2 2장 · 3장 · 4-5 · 4-7) · 내 정보(12-8 · D2 2-6).
 * 누가 무엇을:
 * - 멤버 목록 · 역할 · 내보내기 · 다시 정하기 코드 = 주인 · "멤버 관리"를 맡은 공동 작성자(공동 작성자는 멤버 · 세계 전용 멤버에게만)
 * - 가입 승인 = 주인 · "가입 승인"(공동 작성자는 공동 작성자로 못 받음) · 가입 방식 · 초대 코드 = 주인 · "가입 방식"
 * - 맡기기 = 주인만 · 내 정보 = 본인만 · 탈퇴 = 주인 빼고
 */

type Who = "guest" | keyof typeof PEOPLE;
const NOT_STAFF: Who[] = ["guest", "pending", "world", "member1"];
function as(who: Who) {
  setSession({ id: who === "guest" ? null : PEOPLE[who], keepLogin: false });
  clearPasses();
}
const ok = <T>(r: Result<T>): T => {
  if (!r.ok) throw new Error(`실패: ${JSON.stringify(r)}`);
  return r.data;
};
function delegates(patch: Partial<Record<DelegateKey, boolean>>) {
  mutate((d) => {
    d.home_private.delegates = { ...(Object.fromEntries(DELEGATE_KEYS.map((k) => [k, true])) as Record<DelegateKey, boolean>), ...patch };
  });
}
const member = (id: string) => getDb().members.find((m) => m.id === id);

beforeEach(() => {
  _resetAllForTests();
  as("guest");
});

describe("누가 멤버 구역의 문을 여나(D7 J · 정답지)", () => {
  it("손님 · 승인 대기 · 세계 전용 멤버 · 멤버는 모든 문 거절", async () => {
    for (const w of NOT_STAFF) {
      as(w);
      for (const r of [
        await door.member_list(),
        await door.member_role(PEOPLE.member2, "co"),
        await door.member_kick(PEOPLE.member2),
        await door.member_reset_code(PEOPLE.member2),
        await door.join_pending_list(),
        await door.join_decide(PEOPLE.pending, { approve: true }),
        await door.join_config_get(),
        await door.join_config_set({ mode: "closed" }),
        await door.invite_create({}),
        await door.invite_delete("TKQ7M2XP4R"),
        await door.delegate_get(),
        await door.delegate_set({ info: false }),
      ]) {
        expect(r.ok, `${w}`).toBe(false);
      }
    }
    expect(member(PEOPLE.member2)?.role).toBe("member");
    expect(member(PEOPLE.pending)?.role).toBe("pending");
  });

  it("공동 작성자: 맡기기를 끈 일은 거절 · 맡기기 탭은 늘 거절", async () => {
    delegates({ members: false, approve: false, join: false });
    as("co");
    expect((await door.member_list()).ok).toBe(false);
    expect((await door.member_reset_code(PEOPLE.member2)).ok).toBe(false);
    expect((await door.join_pending_list()).ok).toBe(false);
    expect((await door.join_config_get()).ok).toBe(false);
    expect((await door.invite_create({})).ok).toBe(false);
    delegates({});
    expect((await door.delegate_get()).ok).toBe(false);
    expect((await door.delegate_set({ info: false })).ok).toBe(false);
  });
});

describe("멤버 탭", () => {
  it("목록: 주인 → 공동 작성자 → 가입 차례 · 승인 대기 · 거절됨은 없음 · 비밀번호 · 답은 안 실림", async () => {
    as("owner");
    const list = ok(await door.member_list());
    expect(list[0]!.role).toBe("owner");
    expect(list[1]!.role).toBe("co");
    expect(list.some((m) => m.id === PEOPLE.pending || m.id === REJECTED)).toBe(false);
    expect(JSON.stringify(list)).not.toContain(FAKE_LOGIN_PASSWORD);
    expect(list.every((m) => Object.keys(m).sort().join() === "id,joined_at,last_seen_at,login_id,nickname,role")).toBe(true);
  });

  it("주인: 멤버 ↔ 공동 작성자 · 세계 전용 멤버로는 못 바꿈(V1) · 자기 자신은 못 건드림", async () => {
    as("owner");
    expect(ok(await door.member_role(PEOPLE.member1, "co")).role).toBe("co");
    expect(ok(await door.member_role(PEOPLE.member1, "member")).role).toBe("member");
    expect((await door.member_role(PEOPLE.member1, "world_only")).ok).toBe(false);
    expect((await door.member_role(PEOPLE.member1, "owner")).ok).toBe(false);
    expect((await door.member_role(PEOPLE.owner, "member")).ok).toBe(false);
    expect((await door.member_kick(PEOPLE.owner)).ok).toBe(false);
    expect((await door.member_reset_code(PEOPLE.owner)).ok).toBe(false);
    // 세계 전용 멤버 → 멤버(올리기)는 돼요
    expect(ok(await door.member_role(PEOPLE.world, "member")).role).toBe("member");
  });

  it('공동 작성자("멤버 관리"): 멤버 · 세계 전용 멤버에게만 · 공동 작성자로 못 올림 · 주인 · 다른 공동 작성자는 못 건드림', async () => {
    as("co");
    expect((await door.member_role(PEOPLE.member1, "co")).ok).toBe(false);
    expect(ok(await door.member_role(PEOPLE.world, "member")).role).toBe("member");
    expect((await door.member_kick(PEOPLE.owner)).ok).toBe(false);
    expect((await door.member_reset_code(PEOPLE.owner)).ok).toBe(false);
    mutate((d) => {
      d.members.find((m) => m.id === PEOPLE.member2)!.role = "co";
    });
    expect((await door.member_kick(PEOPLE.member2)).ok).toBe(false);
    expect((await door.member_role(PEOPLE.member2, "member")).ok).toBe(false);
    expect(ok(await door.member_reset_code(PEOPLE.member1)).code).toMatch(/^R-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  });

  it("내보내기: 글은 남고 계정 · 비밀번호 · 쓰던 글 · 코드는 지워짐 · 그 기기는 손님이 됨", async () => {
    as("owner");
    const posts = getDb().posts.filter((p) => p.author_id === PEOPLE.member1).length;
    ok(await door.member_reset_code(PEOPLE.member1));
    ok(await door.member_kick(PEOPLE.member1));
    const d = getDb();
    expect(member(PEOPLE.member1)).toBeUndefined();
    expect(d.member_secrets.some((s) => s.member_id === PEOPLE.member1)).toBe(false);
    expect(d.reset_codes.some((r) => r.member_id === PEOPLE.member1)).toBe(false);
    expect(d.drafts.some((r) => r.owner_id === PEOPLE.member1)).toBe(false);
    expect(d.posts.filter((p) => p.author_id === PEOPLE.member1).length).toBe(posts);
    as("member1");
    expect(ok(await door.get_viewer()).role).toBe("guest");
  });

  it("다시 정하기 코드: 한 사람에 하나 · 새로 만들면 옛 코드는 못 씀 · 그 코드로 비밀번호를 바꿈", async () => {
    as("owner");
    const a = ok(await door.member_reset_code(PEOPLE.member2)).code;
    const b = ok(await door.member_reset_code(PEOPLE.member2)).code;
    expect(getDb().reset_codes.filter((r) => r.member_id === PEOPLE.member2)).toHaveLength(1);
    as("guest");
    expect((await door.reset_check({ login_id: "ginkgo", code: a })).ok).toBe(a === b);
    expect((await door.reset_check({ login_id: "ginkgo", code: b })).ok).toBe(true);
  });

  it("마지막 접속 글", () => {
    const now = new Date("2026-12-07T12:00:00+09:00");
    expect(lastSeenText(null, now)).toBe("—");
    expect(lastSeenText(new Date(now.getTime() - 60_000).toISOString(), now)).toBe("지금");
    expect(lastSeenText("2026-12-07T08:00:00+09:00", now)).toBe("오늘");
    expect(lastSeenText("2026-12-06T23:00:00+09:00", now)).toBe("어제");
    expect(lastSeenText("2026-12-04T12:00:00+09:00", now)).toBe("3일 전");
    expect(lastSeenText("2026-11-23T12:00:00+09:00", now)).toBe("2주 전");
    expect(lastSeenText("2026-09-07T12:00:00+09:00", now)).toBe("3달 전");
  });

  it("로그인하면 마지막 접속이 적힘", async () => {
    ok(await door.sign_in({ login_id: "ginkgo", password: FAKE_LOGIN_PASSWORD }));
    expect(Date.now() - Date.parse(member(PEOPLE.member2)!.last_seen_at!)).toBeLessThan(5000);
  });
});

describe("가입 승인", () => {
  it("주인: 멤버 · 공동 작성자로 받음 · 답 · 연령 표시는 지워짐 · 세계 전용 멤버로는 못 받음(V1)", async () => {
    as("owner");
    const list = ok(await door.join_pending_list());
    expect(list.map((p) => p.id)).toContain(PEOPLE.pending);
    expect((await door.join_decide(PEOPLE.pending, { approve: true, to: "world_only" })).ok).toBe(false);
    expect(ok(await door.join_decide(PEOPLE.pending, { approve: true, to: "co" })).role).toBe("co");
    expect(member(PEOPLE.pending)).toMatchObject({ role: "co", answer: null, age_ok: null });
    expect(member(PEOPLE.pending)!.approved_at).toBeTruthy();
    // 먼저 닿은 쪽만(이미 끝난 신청은 없는 것)
    expect((await door.join_decide(PEOPLE.pending, { approve: false })).ok).toBe(false);
  });

  it('공동 작성자("가입 승인"): 멤버로만 · 거절 → 거절됨(로그인하면 "가입이 어려워요")', async () => {
    as("co");
    expect((await door.join_decide("u-pend2", { approve: true, to: "co" })).ok).toBe(false);
    expect(ok(await door.join_decide("u-pend2", { approve: true })).role).toBe("member");
    expect(ok(await door.join_decide("u-pend3", { approve: false })).role).toBe("rejected");
    as("guest");
    expect(ok(await door.sign_in({ login_id: "mole", password: FAKE_LOGIN_PASSWORD })).status).toBe("rejected");
  });

  it("가입 신청에 연령 확인이 남고, 승인 대기 목록에 보임", async () => {
    as("guest");
    ok(await door.join_apply({ nickname: "도롱뇽", login_id: "newt1", password: "abcdefghij", password2: "abcdefghij", answer: "안녕하세요", age_ok: true }));
    as("owner");
    const p = ok(await door.join_pending_list()).find((x) => x.login_id === "newt1")!;
    expect(p).toMatchObject({ nickname: "도롱뇽", answer: "안녕하세요", age_ok: true });
  });
});

describe("가입 방식 · 초대 코드", () => {
  it("값 검사: 모르는 칸 · 길이 · 연령 안내를 켰는데 빈 문장은 거절 · 하나라도 틀리면 아무것도 안 바뀜", async () => {
    as("owner");
    expect((await door.join_config_set({ role: "owner" })).ok).toBe(false);
    expect((await door.join_config_set({ mode: "everyone" })).ok).toBe(false);
    expect((await door.join_config_set({ join_q: "가".repeat(JOIN_Q_MAX + 1) })).ok).toBe(false);
    expect((await door.join_config_set({ age_text: "가".repeat(AGE_TEXT_MAX + 1) })).ok).toBe(false);
    expect((await door.join_config_set({ mode: "closed", age_on: true, age_text: "  " })).ok).toBe(false);
    expect(getDb().home_public.join_mode).toBe("open");
    const c = ok(await door.join_config_set({ mode: "invite", join_q: "", age_on: false }));
    expect(c).toMatchObject({ mode: "invite", join_q: "", age_on: false });
    // 가입 화면이 바로 따라가요(get_home은 누구나)
    as("guest");
    expect(ok(await door.get_home())).toMatchObject({ join_mode: "invite", join_q: "", age_on: false });
  });

  it("초대 코드: 정해진 값만 · INVITE_FORM 모양 · 지우면 그 코드로 신청 못 함", async () => {
    delegates({});
    as("co");
    expect((await door.invite_create({ days: 3 })).ok).toBe(false);
    expect((await door.invite_create({ uses: 10 })).ok).toBe(false);
    const inv = ok(await door.invite_create({ days: null, uses: 1 }));
    expect(inv.code).toHaveLength(INVITE_FORM.minLength);
    expect([...inv.code].every((ch) => INVITE_FORM.alphabet.includes(ch))).toBe(true);
    expect(inv).toMatchObject({ expires_at: null, uses_left: 1 });
    ok(await door.join_config_set({ mode: "invite" }));
    ok(await door.invite_delete(inv.code));
    as("guest");
    const r = await door.join_apply({ nickname: "개구리", login_id: "frog1", password: "abcdefghij", password2: "abcdefghij", invite: inv.code, answer: "", age_ok: true });
    expect(r).toMatchObject({ ok: false, error: "invalid" });
    expect(r.ok ? [] : r.fields).toContain("invite");
  });
});

describe("맡기기(주인만)", () => {
  it('아홉 칸만 · "세계형 홈 설정"은 거절 · "게시판 설정"을 끄면 "게시판 권한"도 꺼짐 · 공동 작성자에게 바로 걸림', async () => {
    as("owner");
    expect((await door.delegate_set({ world: true })).ok).toBe(false);
    expect((await door.delegate_set({ info: "no" })).ok).toBe(false);
    const d = ok(await door.delegate_set({ boards: false, members: false }));
    expect(d).toMatchObject({ boards: false, perm: false, members: false });
    as("co");
    expect((await door.member_list()).ok).toBe(false);
    expect((await door.board_admin_list()).ok).toBe(false);
  });
});

describe("내 정보 · 탈퇴", () => {
  it("본인만 · 닉네임(닮은 이름 · 거절된 이름) · 비밀번호(지금 비밀번호 확인 · 같은 값 거절)", async () => {
    as("guest");
    expect((await door.my_account()).ok).toBe(false);
    as("pending");
    expect((await door.my_account()).ok).toBe(false);
    as("world");
    expect(ok(await door.my_account()).role).toBe("world_only");
    as("member1");
    expect((await door.account_nickname("은행잎")).ok).toBe(false);
    expect((await door.account_nickname("가")).ok).toBe(false);
    expect(ok(await door.account_nickname("조약돌")).nickname).toBe("조약돌"); // 거절된 신청의 이름은 붙잡지 않아요(X1-12)
    expect((await door.account_password({ current: "wrong-pass", next: "newpassword1" })).ok).toBe(false);
    expect((await door.account_password({ current: FAKE_LOGIN_PASSWORD, next: "short" })).ok).toBe(false);
    expect((await door.account_password({ current: FAKE_LOGIN_PASSWORD, next: FAKE_LOGIN_PASSWORD })).ok).toBe(false);
    ok(await door.account_password({ current: FAKE_LOGIN_PASSWORD, next: "newpassword1" }));
    as("guest");
    expect((await door.sign_in({ login_id: "chestnut", password: FAKE_LOGIN_PASSWORD })).ok).toBe(false);
    expect((await door.sign_in({ login_id: "chestnut", password: "newpassword1" })).ok).toBe(true);
  });

  it('탈퇴: "탈퇴"를 그대로 써야 · 주인은 못 함 · 나가면 로그아웃 · 글은 남음', async () => {
    as("owner");
    expect((await door.account_leave("탈퇴")).ok).toBe(false);
    as("member2");
    expect((await door.account_leave("탈 퇴")).ok).toBe(false);
    const n = getDb().posts.filter((p) => p.author_id === PEOPLE.member2).length;
    ok(await door.account_leave("탈퇴"));
    expect(getSession().id).toBeNull();
    expect(member(PEOPLE.member2)).toBeUndefined();
    expect(getDb().posts.filter((p) => p.author_id === PEOPLE.member2).length).toBe(n);
  });
});

describe("가짜 자료 모양 25 → 26(F21 ①)", () => {
  it("멤버 셋 · 승인 대기 둘을 더하고(같은 아이디 · 이름이 있으면 안 더함) · 마지막 접속 · 코드의 만든 때 · 직접 바꾼 값은 그대로", async () => {
    const { writeRaw } = await import("@/lib/data/fake/store");
    const { LOCAL_KEYS } = await import("@/lib/config/keys");
    const cur = structuredClone(getDb());
    const old = {
      ...cur,
      v: 25,
      members: cur.members
        .filter((m) => !["u-mem3", "u-mem4", "u-mem5", "u-pend2", "u-pend3"].includes(m.id))
        .map((m) => {
          const { last_seen_at: _l, age_ok: _a, ...rest } = m;
          void _l;
          void _a;
          return m.id === PEOPLE.member1 ? { ...rest, nickname: "단풍" } : rest;
        }),
      invite_codes: cur.invite_codes.map((c) => ({ code: c.code, expires_at: c.expires_at, uses_left: c.uses_left })),
    };
    _resetAllForTests();
    writeRaw("local", LOCAL_KEYS.fakeDb.name, JSON.stringify(old));
    const d = getDb();
    expect(d.v).toBe(31);
    expect(d.members.find((m) => m.id === PEOPLE.member1)!.nickname).toBe("단풍");
    expect(d.members.some((m) => m.id === "u-mem3")).toBe(false); // 같은 닉네임이 이미 있어서
    expect(d.members.some((m) => m.id === "u-pend2")).toBe(true);
    expect(d.member_secrets.some((s) => s.member_id === "u-pend2")).toBe(true);
    expect(d.members.find((m) => m.id === PEOPLE.owner)!.last_seen_at).toBeTruthy();
    expect(d.invite_codes.every((c) => !!c.made_at)).toBe(true);
  });
});
