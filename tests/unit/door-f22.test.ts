import { beforeEach, describe, expect, it } from "vitest";
import * as door from "@/lib/data/fake";
import { BOARDS, PEOPLE, FAKE_POST_PASSWORD } from "@/lib/data/fake/seed";
import { _resetAllForTests, clearPasses, getDb, mutate, setSession, writeRaw } from "@/lib/data/fake/store";
import { runDaily } from "@/lib/data/fake/notify";
import { boldBlocks } from "@/lib/data/fake/seedMemoTodo";
import { DELEGATE_KEYS, type DelegateKey } from "@/lib/config/keys";
import { NOTI_KEEP, NOTI_PAGE, PUSH_DEVICES } from "@/lib/config/limits";
import type { NotifyItem, Result } from "@/lib/data/types";
import { todayKey } from "@/lib/widgets/ddayMath";
import { noteText, noteWhere } from "@/lib/text/notify";
import { hrefOf } from "@/features/notify/BellDialog";

/**
 * F22 — 알림 창 · 알림 설정 · 기기 알림(D3 7장 · D4 9장 · D8 4장 · X1-14 · X1-83).
 * 누가 무엇을:
 * - 알림 · 알림 설정 · 기기 알림 기기 = 본인만(주인도 남의 것은 못 봐요) · 손님 · 승인 대기 · 거절됨은 문이 모두 거절
 * - 만들 때 받는 사람이 그 순간 볼 수 있을 때만 · 내가 한 일은 나에게 안 와요 · 비밀번호 글은 쓴 사람 · 주인에게만
 * - 볼 때마다 권한을 다시 확인해서 제목을 채워요(못 보면 "볼 수 없는 글" · 갈 곳 없음)
 */

type Who = "guest" | keyof typeof PEOPLE;
function as(who: Who, keepLogin = false) {
  setSession({ id: who === "guest" ? null : PEOPLE[who], keepLogin });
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
/** 그 사람의 알림 줄(문 밖에서 — 시험이 자료를 바로 봐요) */
const rowsOf = (who: keyof typeof PEOPLE) => getDb().notifications.filter((n) => n.to_id === PEOPLE[who]);
async function listOf(who: keyof typeof PEOPLE): Promise<NotifyItem[]> {
  as(who);
  const first = ok(await door.notify_list({ page: 1, per: NOTI_PAGE.pc }));
  const all = [...first.items];
  for (let p = 2; p <= first.pages; p++) all.push(...ok(await door.notify_list({ page: p, per: NOTI_PAGE.pc })).items);
  return all;
}
const ownerPost = () => getDb().posts.find((p) => p.id === "p-diary-extra-1")!; // 주인의 전체 공개 포스팅 글

beforeEach(() => {
  _resetAllForTests();
  as("guest");
  mutate((d) => {
    d.notifications = [];
    d.job_state.daily_on = todayKey(); // 날마다 도는 일은 따로 시험해요
  });
});

describe("누가 문을 여나(D3 7장 · 정답지)", () => {
  it("손님 · 승인 대기는 알림 문이 모두 거절 · 거절된 사람도", async () => {
    for (const w of ["guest", "pending"] as Who[]) {
      as(w);
      for (const r of [
        await door.notify_list({}),
        await door.notify_count(),
        await door.notify_read("all"),
        await door.notify_prefs_get(null),
        await door.notify_prefs_set({ site: false }),
        await door.push_device_add({ endpoint: "fake-aaaaaaaa" }),
        await door.push_device_remove("fake-aaaaaaaa"),
      ]) {
        expect(r.ok, w).toBe(false);
      }
    }
  });

  it("내 알림만 보여요 — 남의 알림 번호로 [읽음]은 거절 · 주인도 남의 알림은 못 봐요", async () => {
    mutate((d) => d.notifications.push({ id: "n-x", to_id: PEOPLE.member1, kind: "join", ref_kind: "none", ref_id: null, group_key: "x", count: 1, actor_id: null, created_at: new Date().toISOString(), read_at: null }));
    as("owner");
    expect(ok(await door.notify_list({})).total).toBe(0);
    expect((await door.notify_read(["n-x"])).ok).toBe(false);
    as("member1");
    expect(ok(await door.notify_list({})).total).toBe(1);
    expect(ok(await door.notify_read(["n-x"])).count).toBe(1);
  });
});

describe("댓글 알림(D8 4-2 · 15장 ①)", () => {
  it("남이 내 글에 댓글 → 쓴 사람에게 · 같은 글은 한 줄로 합쳐 N개 · 내가 단 댓글은 나에게 안 와요", async () => {
    as("member2");
    ok(await door.comment_create("p-diary-extra-1", { body: "첫 댓글" }));
    as("co");
    ok(await door.comment_create("p-diary-extra-1", { body: "둘째 댓글" }));
    as("owner");
    ok(await door.comment_create("p-diary-extra-1", { body: "내 댓글" }));
    const rows = rowsOf("owner");
    expect(rows).toHaveLength(1);
    expect(rows[0]!.count).toBe(2);
    const items = await listOf("owner");
    expect(items[0]!.title).toBe(ownerPost().title);
    expect(noteText(items[0]!, todayKey())).toBe(`"${ownerPost().title}"에 댓글 2개`);
    expect(items[0]!.to).toEqual({ t: "post", board: BOARDS.diary, post: "p-diary-extra-1", comments: true });
    expect(hrefOf(items[0]!.to!)).toBe(`/b/${BOARDS.diary}/p-diary-extra-1#comments`);
  });

  it("손님 댓글이 몰려도 한 줄 · 답글은 그 댓글을 쓴 멤버에게도", async () => {
    as("guest");
    ok(await door.comment_create("p-diary-extra-1", { body: "손님 하나", guest_name: "지나가는 이" }));
    ok(await door.comment_create("p-diary-extra-1", { body: "손님 둘", guest_name: "지나가는 이" }));
    expect(rowsOf("owner")).toHaveLength(1);
    expect(rowsOf("owner")[0]!.count).toBe(2);
    as("member2");
    const c = ok(await door.comment_create("p-diary-extra-1", { body: "멤버 댓글" }));
    as("member1");
    ok(await door.comment_create("p-diary-extra-1", { body: "답글", parent_id: c.id }));
    expect(rowsOf("member2")).toHaveLength(1);
    expect(rowsOf("member2")[0]!.kind).toBe("comment");
  });

  it("비밀번호 글의 답글 알림은 쓴 사람 · 주인에게만(X1-83) — 비밀번호를 푼 남에게는 안 가요", async () => {
    as("member2");
    ok(await door.post_unlock("p-일기-pw", FAKE_POST_PASSWORD));
    const c = ok(await door.comment_create("p-일기-pw", { body: "풀고 단 댓글" }));
    expect(rowsOf("member1")).toHaveLength(1); // 글을 쓴 밤송이
    as("owner");
    ok(await door.comment_create("p-일기-pw", { body: "주인 답글", parent_id: c.id }));
    expect(rowsOf("member2")).toHaveLength(0); // 은행잎은 통과표가 있어도 서버는 몰라요
    expect(rowsOf("member1")[0]!.count).toBe(2);
  });

  it("받은 뒤 글이 비공개가 되면 〈볼 수 없는 글〉 · 제목 · 게시판 이름 · 갈 곳 없음 · 휴지통에 가도", async () => {
    as("member2");
    ok(await door.comment_create("p-일기-all", { body: "댓글" }));
    let it0 = (await listOf("member1"))[0]!;
    expect(it0.gone).toBe(false);
    mutate((d) => {
      d.posts.find((p) => p.id === "p-일기-all")!.vis = "private";
    });
    // 쓴 사람은 자기 비공개 글을 봐요
    expect((await listOf("member1"))[0]!.gone).toBe(false);
    // 받는 사람이 못 보게 되면
    as("member1");
    ok(await door.comment_create("p-diary-extra-1", { body: "주인 글에" }));
    mutate((d) => {
      d.boards.find((b) => b.id === BOARDS.diary)!.view = "co";
    });
    it0 = (await listOf("member1")).find((n) => n.kind === "comment")!;
    expect(it0).toMatchObject({ gone: true, title: null, where: null, to: null });
    expect(noteText(it0, todayKey())).toBe("볼 수 없는 글이에요");
    expect(noteWhere(it0)).toBe("");
  });
});

describe("메모 타래가 이어짐(D8 4-2)", () => {
  it("타래에 낱장을 쓴 적 있는 사람에게 · 이은 본인은 빼고 · 누르면 처음 새로 이어진 낱장으로", async () => {
    as("member2");
    const e1 = ok(await door.memo_append("p-memo-walk", { body: boldBlocks("하나"), photos: [], bg: null }));
    as("member2");
    ok(await door.memo_append("p-memo-walk", { body: boldBlocks("둘"), photos: [], bg: null }));
    expect(rowsOf("member2")).toHaveLength(0);
    for (const w of ["member1", "owner"] as const) {
      expect(rowsOf(w), w).toHaveLength(1);
      expect(rowsOf(w)[0]!.count, w).toBe(2);
    }
    const it0 = (await listOf("member1"))[0]!;
    expect(noteText(it0, todayKey())).toBe(`"가을 산책 이야기"에 메모가 2개 이어졌어요`);
    expect(it0.to).toEqual({ t: "post", board: "b-memo", post: "p-memo-walk", entry: e1.id });
  });
});

describe("가입 신청 · 공동 작성자가 한 일(D8 4-2 · D2 2-5 · X1-19)", () => {
  it("가입 신청 → 주인 · \"가입 승인\"을 맡은 공동 작성자 · 맡지 않으면 안 와요", async () => {
    delegates({ approve: false });
    as("guest");
    ok(await door.join_apply({ nickname: "새 사람", login_id: "newbie1", password: "abcdefghij12", password2: "abcdefghij12", age_ok: true }));
    expect(rowsOf("owner").map((n) => n.kind)).toEqual(["join"]);
    expect(rowsOf("co")).toHaveLength(0);
    const it0 = (await listOf("owner"))[0]!;
    expect(noteText(it0, todayKey())).toBe("가입 신청이 들어왔어요");
    expect(hrefOf(it0.to!)).toBe("/admin/members?tab=pending");
  });

  it("F23 다-02: 가입 신청 알림에는 신청자 닉네임을 싣지 않아요 · \"가입 승인\"이 빠진 공동 작성자는 갈 곳도 없음", async () => {
    as("guest");
    ok(await door.join_apply({ nickname: "새 사람", login_id: "newbie1", password: "abcdefghij12", password2: "abcdefghij12", age_ok: true }));
    expect(rowsOf("co").map((n) => n.kind)).toEqual(["join"]);
    const before = (await listOf("co"))[0]!;
    expect(before.who).toBeNull();
    expect(before.to).not.toBeNull();
    delegates({ approve: false }); // 받은 뒤에 맡기기를 끔
    const after = (await listOf("co"))[0]!;
    expect(after.to).toBeNull();
    expect(JSON.stringify(after)).not.toContain("새 사람");
    expect(JSON.stringify(after)).not.toContain("newbie1");
    expect(noteText(after, todayKey())).toBe("가입 신청이 들어왔어요");
  });

  it("공동 작성자가 백업을 만들거나 다시 정하기 코드를 만들면 주인에게(늘 옴) · 주인이 하면 아무에게도", async () => {
    as("owner");
    ok(await door.backup_make({}));
    expect(getDb().notifications).toHaveLength(0);
    as("co");
    ok(await door.backup_make({}));
    ok(await door.member_reset_code(PEOPLE.member1));
    const kinds = rowsOf("owner").map((n) => n.kind).sort();
    expect(kinds).toEqual(["co_backup", "co_reset"]);
    const items = await listOf("owner");
    const texts = items.map((n) => noteText(n, todayKey()));
    expect(texts).toContain("도토리 님이 백업 파일을 만들었어요");
    expect(texts).toContain("도토리 님이 밤송이 님의 다시 정하기 코드를 만들었어요");
  });

  it("끌 수 있는 종류를 끄면 안 만들어요 · 늘 오는 종류는 끌 수 없어요(문이 거절)", async () => {
    as("owner");
    ok(await door.notify_prefs_set({ kinds: { join: false } }));
    expect((await door.notify_prefs_set({ kinds: { co_backup: false } })).ok).toBe(false);
    as("guest");
    ok(await door.join_apply({ nickname: "새 사람", login_id: "newbie2", password: "abcdefghij12", password2: "abcdefghij12", age_ok: true }));
    expect(rowsOf("owner")).toHaveLength(0);
    expect(rowsOf("co")).toHaveLength(1);
  });
});

describe("날마다 도는 일 흉내(D8 6-1 · 4-2)", () => {
  it("오늘 시작하는 일정 — 나만 = 만든 사람 / 멤버에게도 = 멤버부터 모두(세계 전용 멤버 빼고) · 같은 날 두 번 돌아도 한 번", () => {
    const today = todayKey();
    mutate((d) => {
      d.calendar_events.push({ id: "e-me", name: "나만 일정", start: today, end: null, color: 0, alarm: "me", by: PEOPLE.co });
      d.calendar_events.push({ id: "e-all", name: "모두 일정", start: today, end: null, color: 0, alarm: "all", by: PEOPLE.owner });
      d.calendar_events.push({ id: "e-off", name: "끈 일정", start: today, end: null, color: 0, alarm: "off", by: PEOPLE.owner });
      runDaily(d, new Date(), true);
      runDaily(d, new Date(), true);
    });
    const d = getDb();
    const cal = d.notifications.filter((n) => n.kind === "calendar");
    expect(cal.filter((n) => n.ref_id === "e-me").map((n) => n.to_id)).toEqual([PEOPLE.co]);
    expect(new Set(cal.filter((n) => n.ref_id === "e-all").map((n) => n.to_id))).toEqual(new Set([PEOPLE.owner, PEOPLE.co, PEOPLE.member1, PEOPLE.member2, ...d.members.filter((m) => m.role === "member" && !Object.values(PEOPLE).includes(m.id as never)).map((m) => m.id)]));
    expect(cal.some((n) => n.to_id === PEOPLE.world || n.to_id === PEOPLE.pending)).toBe(false);
    expect(cal.some((n) => n.ref_id === "e-off")).toBe(false);
  });

  it("일정 알림을 누르면 캘린더의 그날 · 백업할 때(스위치를 켰을 때만) · 오래된 알림 정리(NOTI_KEEP)", async () => {
    const today = todayKey();
    mutate((d) => {
      d.calendar_events.push({ id: "e-test-meet", name: "모임", start: today, end: null, color: 0, alarm: "me", by: PEOPLE.owner });
      d.notifications.push({ id: "n-old", to_id: PEOPLE.owner, kind: "join", ref_kind: "none", ref_id: null, group_key: "old", count: 1, actor_id: null, created_at: new Date(Date.now() - (NOTI_KEEP.days + 1) * 86_400_000).toISOString(), read_at: null });
      d.backup_log = [];
      d.home_private.backup_remind = false;
      runDaily(d, new Date(), true);
    });
    expect(getDb().notifications.some((n) => n.id === "n-old")).toBe(false);
    expect(getDb().notifications.some((n) => n.kind === "backup_due")).toBe(false);
    const cal = (await listOf("owner")).find((n) => n.kind === "calendar" && n.title === "모임")!;
    expect(noteText(cal, today)).toBe("오늘 · 모임");
    expect(hrefOf(cal.to!)).toBe(`/?day=${today}`);
    mutate((d) => {
      d.home_private.backup_remind = true;
      runDaily(d, new Date(), true);
    });
    expect(rowsOf("owner").filter((n) => n.kind === "backup_due")).toHaveLength(1);
    expect(rowsOf("co").filter((n) => n.kind === "backup_due")).toHaveLength(1);
    mutate((d) => runDaily(d, new Date(), true)); // 한 번 보내면 NOTI_REPEAT 동안 다시 안 보내요
    expect(rowsOf("owner").filter((n) => n.kind === "backup_due")).toHaveLength(1);
  });
});

describe("알림 설정(D8 4-4)", () => {
  it("나에게 오는 종류만 보여요 — 멤버 / 공동 작성자 / 주인", async () => {
    as("member1");
    let p = ok(await door.notify_prefs_get(null));
    expect(p.kinds.map((k) => k.key)).toEqual(["memo", "comment", "calendar"]);
    expect(p.always).toEqual([]);
    expect(p.backup_due).toBeNull();
    as("co");
    p = ok(await door.notify_prefs_get(null));
    expect(p.kinds.map((k) => k.key)).toEqual(["memo", "comment", "calendar", "join"]);
    expect(p.always).toEqual([]);
    as("owner");
    p = ok(await door.notify_prefs_get(null));
    expect(p.always).toEqual(["co_backup", "co_reset", "storage", "usage_check"]);
    expect(p.backup_due).toEqual({ on: true, can_switch: true });
  });

  it("값 검사: 시각 모양 · 모르는 종류 · 사이트 안을 끄면 종 모양 숫자를 안 보여요", async () => {
    as("member1");
    expect((await door.notify_prefs_set({ dnd: { from: "25:00" } })).ok).toBe(false);
    expect((await door.notify_prefs_set({ kinds: { battle: true } })).ok).toBe(false);
    const p = ok(await door.notify_prefs_set({ dnd: { on: true, from: "22:30", to: "07:00" } }));
    expect(p.dnd).toEqual({ on: true, from: "22:30", to: "07:00" });
    ok(await door.notify_prefs_set({ site: false }));
    expect(ok(await door.notify_count()).site).toBe(false);
  });
});

describe("기기 알림(D8 4-5 · X1-14)", () => {
  it("로그인 유지 없이 들어오면 보이되 막힘(need_keep_login) · 유지로 들어오면 됨", async () => {
    as("member1");
    const r = await door.push_device_add({ endpoint: "fake-device-one" });
    expect(r).toMatchObject({ ok: false, error: "blocked", reason: "need_keep_login" });
    as("member1", true);
    ok(await door.push_device_add({ endpoint: "fake-device-one", ua: "크롬" }));
    expect(ok(await door.notify_prefs_get("fake-device-one")).push_here).toBe(true);
    expect(ok(await door.notify_prefs_get("fake-device-two")).push_here).toBe(false);
  });

  it(`한 사람 기기는 ${PUSH_DEVICES}대까지(가장 오래된 것부터 빠짐) · 이 기기에서 로그아웃 · 비밀번호를 바꾸면 · 탈퇴하면 지워요`, async () => {
    as("member1", true);
    for (let i = 0; i < PUSH_DEVICES + 1; i++) {
      ok(await door.push_device_add({ endpoint: `fake-device-${i}` }));
      mutate((d) => {
        for (const p of d.push_devices) p.added_at = new Date(Date.parse(p.added_at) - 1000).toISOString();
      });
    }
    let mine = getDb().push_devices.filter((p) => p.member_id === PEOPLE.member1);
    expect(mine).toHaveLength(PUSH_DEVICES);
    expect(mine.some((p) => p.endpoint === "fake-device-0")).toBe(false);
    // F23 다-01: 남(다른 멤버 · 손님)이 내 기기 주소로 로그아웃을 보내도 내 줄은 그대로
    const count = () => getDb().push_devices.filter((p) => p.member_id === PEOPLE.member1).length;
    const n0 = count();
    as("member2", true);
    await door.sign_out("fake-device-1");
    as("guest");
    await door.sign_out("fake-device-2");
    expect(count()).toBe(n0);
    as("member1", true);
    await door.sign_out("fake-device-1");
    mine = getDb().push_devices.filter((p) => p.member_id === PEOPLE.member1);
    expect(mine.some((p) => p.endpoint === "fake-device-1")).toBe(false);
    as("member1", true);
    ok(await door.account_password({ current: "practice1234", next: "새비밀번호를만들어요" }));
    expect(getDb().push_devices.filter((p) => p.member_id === PEOPLE.member1)).toHaveLength(0);
    ok(await door.push_device_add({ endpoint: "fake-device-9" }));
    as("member2");
    ok(await door.comment_create("p-일기-all", { body: "댓글" }));
    as("member1");
    ok(await door.account_leave("탈퇴"));
    const d = getDb();
    expect(d.notifications.some((n) => n.to_id === PEOPLE.member1)).toBe(false);
    expect(d.push_devices.some((p) => p.member_id === PEOPLE.member1)).toBe(false);
  });
});

describe("가져오기 · 되돌리기(확정 2026-12-02 ③ · X1-10)", () => {
  it("백업 \"바꾸기\"로 들어온 글은 알림을 만들지 않고, 사라진 글을 가리키는 알림은 같이 지워요", async () => {
    as("owner");
    const made = ok(await door.backup_make({}));
    as("member2");
    ok(await door.comment_create("p-diary-extra-1", { body: "댓글" }));
    // 백업 뒤에 생긴 글에 달린 알림(바꾸기로 그 글이 사라짐)
    as("member1");
    const np = ok(await door.post_create(BOARDS.diary, { title: "새 글", vis: "all", body: "본문" }));
    as("member2");
    ok(await door.comment_create(np.id, { body: "새 글에 댓글" }));
    expect(rowsOf("member1")).toHaveLength(1);
    const before = getDb().notifications.length;
    as("owner");
    const pv = ok(await door.backup_preview({ manifest: made.manifest, data: made.data }));
    expect(pv.same_home).toBe(true);
    ok(await door.backup_import({ manifest: made.manifest, data: made.data, mode: "replace", confirm: getDb().home_public.name }));
    expect(rowsOf("member1")).toHaveLength(0);
    expect(getDb().notifications.length).toBeLessThan(before);
    expect(getDb().notifications.every((n) => n.kind === "comment" || n.kind === "co_backup")).toBe(true);
  });
});

describe("처음 모습 · 옛 모양에서 바꾸기", () => {
  it("27 → 28: 알림 표가 생기고 예시 알림은 가리키는 글이 있을 때만", () => {
    _resetAllForTests();
    const d = getDb();
    expect(d.v).toBe(31);
    expect(d.notifications.length).toBeGreaterThan(0);
    const old = { ...d, v: 27 } as Record<string, unknown>;
    delete old.notifications;
    delete old.notify_prefs;
    delete old.push_devices;
    delete old.job_state;
    (old.posts as { id: string }[]).splice((old.posts as { id: string }[]).findIndex((p) => p.id === "p-memo-walk"), 1);
    _resetAllForTests();
    writeRaw("local", "v2.fake.db", JSON.stringify(old));
    const up = getDb();
    expect(up.v).toBe(31);
    expect(up.notifications.some((n) => n.ref_id === "p-memo-walk")).toBe(false);
    expect(up.notifications.some((n) => n.ref_id === "p-diary-extra-1")).toBe(true);
    expect(up.job_state).toEqual({ daily_on: null });
  });
});
