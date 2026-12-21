import { beforeEach, describe, expect, it } from "vitest";
import * as door from "@/lib/data/fake";
import { PEOPLE } from "@/lib/data/fake/seed";
import { _resetAllForTests, clearPasses, getDb, mutate, setSession, writeRaw } from "@/lib/data/fake/store";
import { AUDIT_ACTIONS, DELEGATE_KEYS } from "@/lib/config/keys";
import { AUDIT_SHOW } from "@/lib/config/limits";
import { AUDIT_TEXT } from "@/lib/text/audit";
import { ADMIN_MEMBERS } from "@/lib/text/adminMembers";

/**
 * 관리 기록(백엔드 B3) — 가짜 문 쪽. 서버 문과 같은 답인지는 tests/db/members.test.ts가 봐요.
 * 여기서는 가짜 자료의 모양(28 → 29) · 주인만 보는지 · 화면 글이 일 이름마다 있는지를 봐요.
 */
const as = (id: string | null) => {
  setSession({ id, keepLogin: false });
  clearPasses();
};

beforeEach(() => {
  _resetAllForTests();
  as(PEOPLE.owner);
});

describe("관리 기록(가짜 문)", () => {
  it("28 → 29: 빈 관리 기록이 생기고 다른 자료는 그대로", () => {
    const d = getDb();
    expect(d.v).toBe(31);
    expect(d.audit_log).toEqual([]);
    const old = { ...d, v: 28 } as Record<string, unknown>;
    delete old.audit_log;
    _resetAllForTests();
    writeRaw("local", "v2.fake.db", JSON.stringify(old));
    const up = getDb();
    expect(up.v).toBe(31);
    expect(up.audit_log).toEqual([]);
    expect(up.members.length).toBe(d.members.length);
  });

  it("주인만 읽어요 — 공동 작성자(스위치를 다 맡아도) · 멤버 · 손님은 거절", async () => {
    for (const id of [PEOPLE.co, PEOPLE.member1, PEOPLE.world, PEOPLE.pending, null]) {
      as(id);
      expect(await door.audit_list(), String(id)).toEqual({ ok: false, error: "forbidden" });
    }
    as(PEOPLE.owner);
    expect(await door.audit_list()).toEqual({ ok: true, data: [] });
  });

  it("바꾼 일이 최근 것부터 AUDIT_SHOW줄 · 코드는 안 남아요", async () => {
    as(PEOPLE.co);
    const made = await door.member_reset_code(PEOPLE.member1);
    expect(made.ok).toBe(true);
    as(PEOPLE.owner);
    for (let i = 0; i < AUDIT_SHOW + 2; i++) await door.invite_create({ days: 7, uses: 1 });
    const r = await door.audit_list();
    expect(r.ok && r.data.length).toBe(AUDIT_SHOW);
    expect(r.ok && r.data[0]!.action).toBe("invite.create");
    expect(JSON.stringify(getDb().audit_log)).not.toContain(made.ok ? made.data.code : "?");
    expect(getDb().audit_log[0]).toMatchObject({ action: "reset.create", actor_id: PEOPLE.co, actor_name: "도토리", target_label: "밤송이" });
  });

  it("거절된 일은 기록이 없어요", async () => {
    as(PEOPLE.co);
    await door.member_role(PEOPLE.owner, "member");
    await door.delegate_set({ info: false });
    expect(getDb().audit_log).toEqual([]);
  });

  it("탈퇴 · 내보내기 · 맡기기 · 가입 방식도 남아요(덧붙임은 서버와 같은 모양)", async () => {
    mutate((d) => {
      d.home_private.delegates = Object.fromEntries(DELEGATE_KEYS.map((k) => [k, true])) as typeof d.home_private.delegates;
    });
    await door.delegate_set({ boards: false });
    await door.join_config_set({ mode: "closed" });
    await door.member_kick(PEOPLE.member2);
    as(PEOPLE.world);
    await door.account_leave("탈퇴");
    expect(getDb().audit_log.map((r) => [r.action, r.meta])).toEqual([
      ["delegate.set", { on: [], off: ["boards", "perm"] }],
      ["join.config", { fields: ["mode"], mode: "closed" }],
      ["member.kick", { role: "member" }],
      ["member.leave", {}],
    ]);
    expect(getDb().audit_log[3]).toMatchObject({ actor_name: "길손", target_label: "길손" });
  });
});

describe("관리 기록의 화면 글", () => {
  it("일 이름마다 한 줄이 있고(모르는 이름은 '그 밖의 일') · 코드 · 비밀번호 칸은 없어요", () => {
    for (const a of AUDIT_ACTIONS) expect(AUDIT_TEXT.what(a, "밤송이", { from: "member", to: "co", on: ["info"], off: [], mode: "open" }), a).not.toBe("그 밖의 일");
    expect(AUDIT_TEXT.what("board.made_by_newer_engine", null, {})).toBe("그 밖의 일");
    expect(AUDIT_TEXT.what("member.role", "밤송이", { from: "member", to: "co" })).toBe("역할 바꾸기 · 밤송이 (멤버 → 공동 작성자)");
    expect(AUDIT_TEXT.what("delegate.set", null, { on: ["info"], off: ["boards", "perm"] })).toBe("맡기기 바꾸기 · 켬: 홈 정보 · 끔: 게시판 설정, 게시판 권한 · 지우기");
    expect(AUDIT_TEXT.what("member.role", null, { from: "evil<script>", to: 3 })).toBe("역할 바꾸기 (? → ?)");
  });

  it("다시 정하기 코드 창에 '만든 사람과 시간은 기록에 남아요'가 다시 있어요(23 문서 6-2 · 25 문서 3장)", () => {
    expect(ADMIN_MEMBERS.list.codeBody("밤송이")).toContain("만든 사람과 시간은 기록에 남아요.");
  });
});
