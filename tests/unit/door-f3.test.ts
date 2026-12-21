import { beforeEach, describe, expect, it } from "vitest";
import * as door from "@/lib/data/fake";
import { BOARDS, CANARY, PEOPLE, buildSeed } from "@/lib/data/fake/seed";
import { _resetAllForTests, clearPasses, getDb, mutate, setSession, writeRaw } from "@/lib/data/fake/store";
import { LOCAL_KEYS } from "@/lib/config/keys";
import { BOARD_SORTS, checkSort } from "@/lib/data/sort";
import { defaultVis } from "@/lib/data/vis";
import { draftAllowed } from "@/lib/data/drafts";
import type { ListRow } from "@/lib/data/types";

/**
 * F3 — 목록 틀(전체 N · 정렬 · 이어서 보기) · 쓰던 글 · 고치던 내용 · 글 고치기가 가짜 문에서 맞게 도는지.
 * 쓰던 글은 본인만(D3 5-6 · D7 — "남의 고치던 내용을 주인도 못 읽는지").
 */

type Who = "guest" | keyof typeof PEOPLE;
function as(who: Who) {
  setSession({ id: who === "guest" ? null : PEOPLE[who], keepLogin: false });
  clearPasses();
}

beforeEach(() => {
  _resetAllForTests();
  as("guest");
});

const isLock = (r: ListRow) => "lock" in r;

describe("목록: 전체 N · 정렬", () => {
  it('"전체 N"은 거르기와 상관없이 읽을 수 있는 글 + 잠금 줄이에요', async () => {
    as("member2");
    const plain = await door.list_posts(BOARDS.diary);
    const tagged = await door.list_posts(BOARDS.diary, { tag: "날씨" });
    const searched = await door.list_posts(BOARDS.diary, { q: "가을" });
    if (!plain.ok || !tagged.ok || !searched.ok) throw new Error("목록");
    expect(plain.data.all).toBe(plain.data.total);
    expect(tagged.data.all).toBe(plain.data.all);
    expect(searched.data.all).toBe(plain.data.all);
    expect(tagged.data.total).toBeLessThan(plain.data.all);
  });

  it("정렬이 없는 게시판은 무엇을 보내도 최신순이에요", async () => {
    const res = await door.list_posts(BOARDS.diary, { sort: "name" });
    expect(res.ok && res.data.sort).toBe("new");
    expect(checkSort("posting", "name")).toBe("new");
    expect(checkSort("card", "manual")).toBe("manual");
    expect(checkSort("pair", "manual")).toBe("new");
    expect(checkSort("session", "play")).toBe("play");
  });

  it("오래된 순은 최신순을 뒤집은 것이에요(잠금 줄도 제 날짜 자리)", async () => {
    const a = await door.list_posts(BOARDS.pair, { sort: "new" });
    const b = await door.list_posts(BOARDS.pair, { sort: "old" });
    if (!a.ok || !b.ok) throw new Error("목록");
    expect(b.data.rows.map((r) => r.id)).toEqual([...a.data.rows.map((r) => r.id)].reverse());
    expect(a.data.rows.some(isLock)).toBe(true);
  });

  it("가나다순: 멤버 공개 잠금 줄은 맨 뒤(제목을 모르는 글의 자리로 제목이 새지 않게) · 칸은 그대로", async () => {
    const res = await door.list_posts(BOARDS.pair, { sort: "name" });
    if (!res.ok) throw new Error("목록");
    const rows = res.data.rows;
    const firstMember = rows.findIndex((r) => isLock(r) && r.lock === "member");
    expect(firstMember).toBeGreaterThan(-1);
    expect(rows.slice(firstMember).every((r) => isLock(r) && r.lock === "member")).toBe(true);
    for (const r of rows.filter(isLock)) {
      expect(Object.keys(r).sort()).toEqual(r.lock === "member" ? ["id", "lock", "vis"] : ["created_at", "id", "lock", "title", "vis"]);
    }
    expect(JSON.stringify(res)).not.toContain(CANARY);
  });

  it("플레이 시간순: 잠금 줄은 맨 뒤 · 긴 세션이 앞", async () => {
    as("owner");
    mutate((d) => {
      const p = d.posts.find((x) => x.id === "p-세션-all");
      if (p) p.data = { ...p.data, dates: [{ d: "2026-01-02", min: 300 }, { d: "2026-01-03", min: 600 }] };
    });
    as("guest");
    const res = await door.list_posts(BOARDS.session, { sort: "play", all: true });
    if (!res.ok) throw new Error("목록");
    expect(res.data.rows[0]?.id).toBe("p-세션-all");
    const firstLock = res.data.rows.findIndex(isLock);
    expect(res.data.rows.slice(firstLock).every(isLock)).toBe(true);
  });

  it("이어서 보기(all)는 쪽이 하나예요", async () => {
    as("owner");
    const res = await door.list_posts(BOARDS.diary, { all: true });
    expect(res.ok && res.data.pages).toBe(1);
    expect(res.ok && res.data.rows.length).toBe(res.ok && res.data.total);
  });

  it("쪽 번호가 넘치면 마지막 쪽을 줘요(끝까지 지운 뒤 · 이상한 값)", async () => {
    const res = await door.list_posts(BOARDS.diary, { page: 999 });
    expect(res.ok && res.data.page).toBe(res.ok && res.data.pages);
    const bad = await door.list_posts(BOARDS.diary, { page: Number.NaN });
    expect(bad.ok && bad.data.page).toBe(1);
  });

  it("정렬 표: 정렬 있는 게시판은 페어 · 프로필 · TRPG뿐", () => {
    expect(Object.entries(BOARD_SORTS).filter(([, v]) => v.length > 0).map(([k]) => k).sort()).toEqual(["card", "pair", "session"]);
  });
});

describe("공개 범위 처음 값", () => {
  it("가장 넓은 범위 · 세션만 멤버 공개", () => {
    expect(defaultVis("posting", "all")).toBe("all");
    expect(defaultVis("posting", "member")).toBe("member");
    expect(defaultVis("posting", "co")).toBe("all"); // 화면 이름 "공동 작성자만"
    expect(defaultVis("session", "all")).toBe("member");
    expect(defaultVis("session", "member")).toBe("member");
    expect(defaultVis("session", "co")).toBe("all");
  });
});

describe("쓰던 글 · 고치던 내용 — 본인만", () => {
  const SECRET = "쓰던 중인 비밀 문장";

  it("멤버가 쓴 쓰던 글은 그 사람에게만 와요(주인 · 공동 작성자 · 다른 멤버도 못 받음)", async () => {
    as("member1");
    expect((await door.draft_save(BOARDS.diary, null, { title: "초안", body: SECRET, vis: "all", tags: ["봄"] })).ok).toBe(true);
    const mine = await door.draft_get(BOARDS.diary, null);
    expect(mine.ok && mine.data?.data.body).toBe(SECRET);
    for (const who of ["owner", "co", "member2"] as const) {
      as(who);
      const got = await door.draft_get(BOARDS.diary, null);
      expect(JSON.stringify(got), who).not.toContain(SECRET);
    }
  });

  it("손님 · 승인 대기 · 세계 전용 멤버는 쓰던 글이 없어요(못 씀 · 못 읽음)", async () => {
    for (const who of ["guest", "pending", "world"] as const) {
      as(who);
      expect((await door.draft_get(BOARDS.diary, null)).ok, who).toBe(false);
      expect((await door.draft_save(BOARDS.diary, null, { title: "x" })).ok, who).toBe(false);
    }
  });

  it("쓰던 글이 없는 종류(앨범 · 페어 · 투두 · 세션)와 쓸 수 없는 게시판은 거절", async () => {
    as("owner");
    for (const b of [BOARDS.album, BOARDS.pair, BOARDS.todo, BOARDS.session]) {
      expect((await door.draft_save(b, null, { title: "x" })).ok, b).toBe(false);
    }
    expect(draftAllowed("card", "new") && draftAllowed("card", "edit")).toBe(true);
    expect(draftAllowed("memo", "edit")).toBe(false);
    as("member1");
    expect((await door.draft_save(BOARDS.studio, null, { title: "x" })).ok).toBe(false); // 공동 작성자부터 보는 게시판
  });

  it("게시판마다 하나 — 다시 저장하면 덮어써요", async () => {
    as("member1");
    await door.draft_save(BOARDS.diary, null, { title: "하나" });
    await door.draft_save(BOARDS.diary, null, { title: "둘" });
    expect(getDb().drafts.filter((r) => r.owner_id === PEOPLE.member1 && r.board_id === BOARDS.diary && r.post_id === null)).toHaveLength(1);
    const got = await door.draft_get(BOARDS.diary, null);
    expect(got.ok && got.data?.data.title).toBe("둘");
  });

  it("[올리기]를 누르면 쓰던 글은 지워져요", async () => {
    as("member1");
    await door.draft_save(BOARDS.diary, null, { title: "초안", body: SECRET });
    expect((await door.post_create(BOARDS.diary, { title: "올린 글", vis: "all", body: "본문" })).ok).toBe(true);
    const got = await door.draft_get(BOARDS.diary, null);
    expect(got.ok && got.data).toBeNull();
  });

  it("고치던 내용: 쓴 사람만 · 올라가 있는 글은 [고친 내용 저장] 전까지 그대로", async () => {
    as("member1");
    expect((await door.draft_save(BOARDS.diary, "p-일기-all", { title: "고치는 중", body: SECRET })).ok).toBe(true);
    const live = await door.get_post("p-일기-all");
    expect(live.ok && live.data.title).toBe("일기 누구나 보는 글");
    expect(JSON.stringify(live)).not.toContain(SECRET);

    as("owner"); // 주인도 남의 고치던 내용은 못 봐요 · 남의 글의 고치던 내용을 만들 수도 없어요
    expect((await door.draft_get(BOARDS.diary, "p-일기-all")).ok).toBe(false);
    expect((await door.draft_save(BOARDS.diary, "p-일기-all", { title: "가로채기" })).ok).toBe(false);

    as("member2"); // 못 읽는 글(남의 비공개)은 없는 것처럼
    const hidden = await door.draft_get(BOARDS.diary, "p-일기-private");
    expect(!hidden.ok && hidden.error).toBe("notfound");

    as("member1");
    expect((await door.post_update("p-일기-all", { title: "고친 제목", vis: "all", body: "고친 본문" })).ok).toBe(true);
    const after = await door.draft_get(BOARDS.diary, "p-일기-all");
    expect(after.ok && after.data).toBeNull();
  });

  it("영구 삭제하면 그 글의 고치던 내용도 지워져요", async () => {
    as("member1");
    await door.draft_save(BOARDS.diary, "p-일기-all", { title: "고치는 중" });
    await door.post_trash(["p-일기-all"]);
    as("owner");
    expect((await door.trash_purge(["p-일기-all"])).ok).toBe(true);
    expect(getDb().drafts.some((r) => r.post_id === "p-일기-all")).toBe(false);
  });

  it("값 검사: 제목 상한을 넘으면 거절", async () => {
    as("member1");
    const res = await door.draft_save(BOARDS.diary, null, { title: "가".repeat(101) });
    expect(!res.ok && res.error).toBe("invalid");
  });
});

describe("글 고치기(post_update)", () => {
  it("쓴 사람만 · 주인도 남의 글은 못 고쳐요", async () => {
    as("owner");
    const res = await door.post_update("p-일기-all", { title: "x", vis: "all" });
    expect(res.ok).toBe(false);
  });

  it("게시판보다 넓은 공개 범위로 바꾸면 거절(막힘) · 앨범 글은 이 문으로 못 고쳐요", async () => {
    as("member1");
    // 앨범 글은 album_update로만(F8)
    expect((await door.post_update("p-사진-all", { title: "x", vis: "all" })).ok).toBe(false);
    // 게시판을 멤버 공개로 좁힌 뒤 멤버 공개 글을 전체 공개로 넓히기 → 막힘(F20 ② — 바꿀 때만 견줘요)
    mutate((d) => void (d.boards.find((b) => b.id === BOARDS.diary)!.view = "member"));
    const mine = getDb().posts.find((p) => p.board_id === BOARDS.diary && p.author_id === PEOPLE.member1 && p.vis === "member" && p.kind === "posting" && p.deleted_at === null);
    expect(mine).toBeTruthy();
    const res = await door.post_update(mine!.id, { title: mine!.title, vis: "all" });
    expect(!res.ok && res.error).toBe("blocked");
  });

  it("비밀번호 글: 칸을 비우면 그대로 · 바꾸면 예전에 푼 사람은 다시 물음(X1-13)", async () => {
    as("member2");
    expect((await door.post_unlock("p-일기-pw", "123456")).ok).toBe(true);
    expect((await door.get_post("p-일기-pw")).ok).toBe(true);

    as("member1");
    expect((await door.post_update("p-일기-pw", { title: "일기 비밀번호 글", vis: "password", password: "" })).ok).toBe(true);
    // 비밀번호를 그대로 둔 고치기는 통과표를 안 끊어요(판이 그대로)
    expect(getDb().post_secrets.find((s) => s.post_id === "p-일기-pw")?.rev).toBe(1);
    expect((await door.post_update("p-일기-pw", { title: "일기 비밀번호 글", vis: "password", password: "새비밀번호99" })).ok).toBe(true);

    setSession({ id: PEOPLE.member2, keepLogin: false }); // 통과표는 그대로 둔 채 사람만
    const again = await door.get_post("p-일기-pw");
    expect(!again.ok && again.error).toBe("locked");
    expect((await door.post_unlock("p-일기-pw", "123456")).ok).toBe(false);
    expect((await door.post_unlock("p-일기-pw", "새비밀번호99")).ok).toBe(true);
  });

  it("전체 공개 → 비밀번호로 바꿀 때는 비밀번호를 꼭 써야 해요 · 짧으면 거절", async () => {
    as("member1");
    const none = await door.post_update("p-일기-all", { title: "x", vis: "password" });
    expect(!none.ok && none.fields).toContain("password");
    const short = await door.post_update("p-일기-all", { title: "x", vis: "password", password: "123" });
    expect(!short.ok && short.fields).toContain("password");
  });

  it("비밀번호 글을 공개했다가 다시 잠가도 옛 통과표 · 옛 비밀번호로 안 열려요", async () => {
    as("member2");
    await door.post_unlock("p-일기-pw", "123456");
    as("member1");
    await door.post_update("p-일기-pw", { title: "t", vis: "member" });
    await door.post_update("p-일기-pw", { title: "t", vis: "password", password: "다른비밀번호1" });
    setSession({ id: PEOPLE.member2, keepLogin: false });
    expect((await door.get_post("p-일기-pw")).ok).toBe(false);
    expect((await door.post_unlock("p-일기-pw", "123456")).ok).toBe(false);
  });

  it("못 읽는 글을 고치려 하면 없는 것처럼", async () => {
    as("member2");
    const res = await door.post_update("p-일기-private", { title: "x", vis: "all" });
    expect(!res.ok && res.error).toBe("notfound");
  });
});

describe("가짜 자료 모양 바꾸기(1 → 2 → 지금)", () => {
  it("옛 모양의 자료를 지우지 않고 쓰던 글 표(2) · 사진 표(3 — F4) · 테마(4 — F5) · 계정 칸(5 — F6) · 목록 모양 · 연관 포스트(6 — F7)를 더해요", () => {
    _resetAllForTests();
    const old = { ...buildSeed(), v: 1 } as Record<string, unknown>;
    delete old.drafts;
    delete old.files;
    delete old.themes;
    delete old.member_secrets;
    delete old.invite_codes;
    delete old.reset_codes;
    delete old.post_links;
    for (const b of old.boards as Record<string, unknown>[]) delete b.list_theme;
    for (const p of old.posts as Record<string, unknown>[]) delete p.cover;
    const home = { ...(old.home_public as Record<string, unknown>) };
    delete home.main_theme;
    delete home.join_q;
    delete home.age_on;
    delete home.age_text;
    old.home_public = home;
    const priv = { ...(old.home_private as Record<string, unknown>) };
    delete priv.installed_at;
    old.home_private = priv;
    old.members = (old.members as { role: string }[]).filter((m) => m.role !== "rejected");
    (old.posts as { title: string }[])[0]!.title = "직접 미리보기에서 쓴 글";
    writeRaw("local", LOCAL_KEYS.fakeDb.name, JSON.stringify(old));
    const d = getDb();
    expect(d.v).toBe(31);
    expect(d.posts.filter((p) => p.id.startsWith("p-album-group-")).length).toBe(3); // 6 → 7: 앨범 묶음(F8)
    expect(d.boards.find((b) => b.id === "b-diary")?.list_theme).toBe("list");
    expect(d.boards.find((b) => b.id === "b-log")?.list_theme).toBe("thumb");
    expect(d.post_links.length).toBeGreaterThan(0);
    expect(d.posts.some((p) => p.cover)).toBe(true);
    expect(d.member_secrets.length).toBe(d.members.length);
    expect(d.members.some((m) => m.role === "rejected")).toBe(true);
    expect(d.home_private.installed_at).not.toBeNull();
    expect(typeof d.home_public.join_q).toBe("string");
    expect(d.drafts).toEqual([]);
    expect(d.files.length).toBeGreaterThan(0);
    expect(d.themes.length).toBe(3);
    expect(d.themes.some((t) => t.id === d.home_public.main_theme)).toBe(true);
    // 테마 바탕 둘 + 보관함의 예시 스티커 넷(F19) — 위젯에 직접 올린 예시 사진(F17)은 widget_id가 있어요
    expect(d.files.filter((f) => f.state === "decor" && !f.widget_id).length).toBe(6);
    expect(d.posts[0]?.title).toBe("직접 미리보기에서 쓴 글");
  });
});
