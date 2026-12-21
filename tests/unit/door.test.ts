import { beforeEach, describe, expect, it } from "vitest";
import * as door from "@/lib/data/fake";
import { BOARDS, CANARY, FAKE_POST_PASSWORD, PEOPLE, buildSeed } from "@/lib/data/fake/seed";
import { _resetAllForTests, clearPasses, getDb, mutate, setSession } from "@/lib/data/fake/store";
import type { LockRow, Result } from "@/lib/data/types";

/**
 * 가짜 문이 서버처럼 걸러 주는지 — D7 정답지 가운데 "화면 쪽에서 볼 수 있는" 줄이에요.
 * 진짜 시험(서버 응답 · 표를 직접 읽기)은 백엔드에서 D7 그대로 다시 해요.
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

beforeEach(() => {
  _resetAllForTests();
  as("guest");
});

/** 이 사람이 받을 수 있는 모든 응답을 모아요(D7 6장 새는 길 점검표의 화면 쪽 길) */
async function everything(): Promise<string> {
  const out: unknown[] = [];
  const seed = buildSeed();
  out.push(await door.get_viewer(), await door.get_home(), await door.list_boards());
  for (const b of seed.boards) {
    out.push(await door.get_board(b.id));
    for (const q of ["", CANARY, "비공개", "멤버", "모임"]) {
      for (let page = 1; page <= 3; page++) out.push(await door.list_posts(b.id, { page, q }));
    }
    for (let i = 1; i <= 160; i++) out.push(await door.list_posts(b.id, { tag: `${CANARY}${String(i).padStart(3, "0")}` }));
    // 메모 · 투두의 거르기(F9)
    for (const status of ["open", "done"]) out.push(await door.list_posts(b.id, { status }));
    for (const todo of ["open", "done"]) out.push(await door.list_posts(b.id, { todo }));
    // TRPG 세션(F13): 이어서 보기 · 룰 거르기 · 플레이 시간순(머리 값 session — 룰 · 태그 시간)
    for (const rule of ["", "CoC 7th", "인세인", CANARY]) out.push(await door.list_posts(b.id, { all: true, rule, sort: "play" }));
  }
  for (const p of seed.posts) {
    out.push(await door.get_post(p.id), await door.list_comments(p.id), await door.list_memo_entries(p.id));
  }
  out.push(await door.trash_list(), await door.calendar_list(), await door.dday_list());
  // 캘린더(F17 ②): 이달 · 앞뒤 달의 일정 · 스티커 · 이달 메모 — "손님에게 일정 보이기"가 꺼져 있으면 손님 쪽에게 0
  const ymNow = new Date().toISOString().slice(0, 7);
  for (const d of [-1, 0, 1, 2]) {
    const t = new Date(`${ymNow}-15T00:00:00Z`);
    t.setUTCMonth(t.getUTCMonth() + d);
    out.push(await door.calendar_month(t.toISOString().slice(0, 7)));
  }
  for (const t of ["t-paper", "t-night", "t-spring"]) out.push(await door.sticker_list(t));
  // 그림(F4): 앨범에서 고르기 · 그림 주소 · 원본 받기 — 무늬 그림의 이름표에 글 제목(표식 낱말)이 들어 있어요
  for (const device of ["pc", "mobile"] as const) for (let page = 1; page <= 4; page++) out.push(await door.list_album_photos({ page, device }));
  for (const f of seed.files) out.push(await door.file_url({ file: f.id }), await door.file_original({ file: f.id }));
  for (const p of seed.posts) out.push(await door.file_url({ album_post: p.id }));
  // 테마(F5): 누구나 읽는 길이라 숨긴 칸이 섞이면 안 돼요
  out.push(await door.list_themes());
  // 연관 포스트 찾는 창(F7): 내가 읽을 수 있는 포스팅 글만
  for (const q of ["", CANARY, "비공개", "멤버"]) out.push(await door.find_posts({ q }));
  out.push(await door.find_posts({ ids: seed.posts.map((p) => p.id) }));
  // 다른 버전 고르는 창(F10): 내 카드만
  for (const q of ["", CANARY, "비공개"]) out.push(await door.find_cards({ q }));
  // 백업 로그(F14): 로그 보기 · 기억해 둔 화자(그 게시판에 쓸 수 있는 사람만)
  for (const p of seed.posts) out.push(await door.get_log(p.id));
  for (const b of seed.boards) out.push(await door.log_speakers_known(b.id));
  for (const b of seed.boards) out.push(await door.log_style_mine(b.id));
  out.push(await door.book_presets_mine()); // 리플레이북 설정 묶음(F15): 본인 것만
  // 위젯(F16): 꺼낸 위젯만 · 가리키는 칸은 빼고(X1-07) · 서랍 쪽 길은 주인 쪽만
  for (const th of seed.themes) out.push(await door.list_widgets(th.id), await door.layout_history_list(th.id), await door.list_other_widgets(th.id));
  out.push(await door.color_sets_list());
  return JSON.stringify(out);
}

/** 이 글들의 표식 낱말 */
function canariesOf(postIds: string[]): string[] {
  const seed = buildSeed();
  const text = JSON.stringify([
    ...seed.posts.filter((p) => postIds.includes(p.id)).map((p) => ({ ...p, search_text: "" })), // 찾기용 글은 문 밖으로 안 나가요(본문 · 낱장에 같은 낱말이 있어요)
    ...seed.comments.filter((c) => postIds.includes(c.post_id)),
    ...seed.memo_entries.filter((e) => postIds.includes(e.post_id)),
  ]);
  return [...new Set(text.match(/CANARY-\d{3}/g) ?? [])];
}
const privateIds = (author: "m1" | "owner" | "left") =>
  buildSeed()
    .posts.filter((p) => p.vis === "private" && (author === "m1" ? p.author_id === PEOPLE.member1 : author === "owner" ? p.author_id === PEOPLE.owner : p.author_id === null))
    .map((p) => p.id);

describe("표식 낱말이 새지 않아요 (D7 2장 3번 · 6장)", () => {
  for (const who of ["guest", "pending", "world"] as const) {
    it(`${who}: 숨긴 것의 표식 낱말이 어느 응답에도 0번`, async () => {
      as(who);
      expect(await everything()).not.toContain(CANARY);
    });
  }
  it("멤버2 · 공동 작성자: 남의 비공개 글(주인 · 나간 멤버 것 포함)의 표식 0", async () => {
    const never = canariesOf([...privateIds("m1"), ...privateIds("owner"), ...privateIds("left")]);
    expect(never.length).toBeGreaterThan(5);
    for (const who of ["member2", "co"] as const) {
      as(who);
      const all = await everything();
      for (const c of never) expect(all, `${who} · ${c}`).not.toContain(c);
    }
  });
  it("멤버1: 자기 비공개 글은 보이고 주인 · 나간 멤버의 비공개 글은 0", async () => {
    as("member1");
    const all = await everything();
    // 게시판이 먼저 — "공동 작성자부터" 게시판의 자기 글은 못 봐요(D2 8장 3번)
    const mine = privateIds("m1").filter((id) => !id.startsWith("p-작업-"));
    for (const c of canariesOf(mine)) expect(all).toContain(c);
    for (const c of canariesOf(["p-작업-private"])) expect(all).not.toContain(c);
    for (const c of canariesOf([...privateIds("owner"), ...privateIds("left")])) expect(all).not.toContain(c);
  });
  it("주인: 모든 비공개 글을 봐요", async () => {
    as("owner");
    const all = await everything();
    for (const c of canariesOf([...privateIds("m1"), ...privateIds("owner"), ...privateIds("left")])) expect(all).toContain(c);
  });
});

describe("잠금 줄 · 목록 · 검색 (D3 13장 ② · D4 3-6 · D7 D)", () => {
  it("잠금 줄에는 정해진 칸만(비밀번호 = 번호 · 범위 · 제목 · 날짜 / 멤버 공개 = 번호 · 범위)", async () => {
    const rows = [...ok(await door.list_posts(BOARDS.diary, { page: 1 })).rows, ...ok(await door.list_posts(BOARDS.diary, { page: 2 })).rows];
    const locks = rows.filter((x): x is LockRow => "lock" in x);
    expect(locks.map((l) => Object.keys(l).sort())).toEqual(
      expect.arrayContaining([
        ["created_at", "id", "lock", "title", "vis"],
        ["id", "lock", "vis"],
      ]),
    );
    expect(locks).toHaveLength(2);
  });
  it("\"전체 N\"과 쪽 번호 = 읽을 수 있는 글 + 잠금 줄", async () => {
    const r = ok(await door.list_posts(BOARDS.diary));
    expect(r.total).toBe(12); // 누구나 1 + 더 넣은 글 9 + 잠금 줄 2
    expect(r.pages).toBe(2);
    as("owner");
    expect(ok(await door.list_posts(BOARDS.diary)).total).toBe(15); // + 비공개 셋(휴지통 글은 빼고)
  });
  it("\"숨기기\" 게시판에서는 잠금 줄도 없고 세지도 않아요", async () => {
    const r = ok(await door.list_posts(BOARDS.hidden));
    expect(r.total).toBe(1);
    expect(r.rows.some((x) => "lock" in x)).toBe(false);
  });
  it("태그 줄은 읽을 수 있는 글에서만 · 태그로 거르면 잠금 줄 없음", async () => {
    const r = ok(await door.list_posts(BOARDS.diary));
    expect(r.tags.map((t) => t.name).sort()).toEqual(["날씨", "산책"]);
    const f = ok(await door.list_posts(BOARDS.diary, { tag: "산책" }));
    expect(f.rows.some((x) => "lock" in x)).toBe(false);
  });
  it("비밀번호 글은 제목으로만 찾아지고 본문 · 태그로는 0건 · 멤버 공개 잠금 줄은 검색에 안 나옴", async () => {
    expect(ok(await door.list_posts(BOARDS.diary, { q: "비밀번호 글" })).rows.map((x) => x.id)).toEqual(["p-일기-pw"]);
    expect(ok(await door.list_posts(BOARDS.diary, { q: "푼 사람만" })).total).toBe(0);
    expect(ok(await door.list_posts(BOARDS.diary, { q: "멤버" })).total).toBe(0);
  });
  it("이전 · 다음 글은 읽을 수 있는 글끼리만", async () => {
    const p = ok(await door.get_post("p-일기-all"));
    for (const near of [p.prev, p.next]) if (near) expect(["p-일기-member", "p-일기-pw", "p-일기-private"]).not.toContain(near.id);
  });
});

describe("못 들어가는 답 (D2 6장 · D7 C)", () => {
  it("남의 비공개 글 · 휴지통에 간 글 · 진짜 없는 글은 똑같은 답", async () => {
    as("member2");
    const a = await door.get_post("p-일기-private");
    const b = await door.get_post("p-일기-trashed");
    const c = await door.get_post("p-없는-글");
    expect(a).toEqual(c);
    expect(b).toEqual(c);
    expect(c).toEqual({ ok: false, error: "notfound" });
  });
  it("볼 수 없는 게시판은 \"권한 없음\"(이름 · 글 수는 안 옴)", async () => {
    expect(await door.get_board(BOARDS.album)).toEqual({ ok: false, error: "forbidden" });
    expect(await door.list_posts(BOARDS.album)).toEqual({ ok: false, error: "forbidden" });
    as("member1");
    expect(await door.list_posts(BOARDS.studio)).toEqual({ ok: false, error: "forbidden" });
    expect(ok(await door.list_boards()).map((b) => b.id)).not.toContain(BOARDS.studio);
    as("co");
    expect(ok(await door.list_boards()).map((b) => b.id)).toContain(BOARDS.studio);
  });
  it("손님이 멤버 공개 글 주소로 오면 권한 없음(제목 · 본문 0)", async () => {
    expect(await door.get_post("p-일기-member")).toEqual({ ok: false, error: "forbidden" });
  });
  it("지운 게시판 · 그 안의 글은 없는 것처럼", async () => {
    as("owner");
    expect(await door.get_board(BOARDS.old)).toEqual({ ok: false, error: "notfound" });
    expect(await door.get_post("p-old-1")).toEqual({ ok: false, error: "notfound" });
  });
});

describe("비밀번호 글 (POSTPW_LOCK · X1-13)", () => {
  it("틀리면 남은 횟수 · 다섯 번 틀리면 잠김 · 맞으면 그 브라우저에서만 열림", async () => {
    as("member2");
    const locked = await door.get_post("p-일기-pw");
    expect(locked).toMatchObject({ ok: false, error: "locked", lock: { lock: "password", title: "일기 비밀번호 글" } });
    expect(JSON.stringify(locked)).not.toContain(CANARY);
    expect(await door.post_unlock("p-일기-pw", "000000")).toMatchObject({ error: "blocked", reason: "wrong", left: 4 });
    expect(ok(await door.post_unlock("p-일기-pw", FAKE_POST_PASSWORD)).id).toBe("p-일기-pw");
    expect((await door.get_post("p-일기-pw")).ok).toBe(true);
    expect((await door.list_comments("p-일기-pw")).ok).toBe(true);
    as("member2"); // 보는 사람을 다시 고르면(로그아웃) 통과표가 지워져요
    expect((await door.get_post("p-일기-pw")).ok).toBe(false);
    for (let i = 0; i < 5; i++) await door.post_unlock("p-일기-pw", "nope");
    expect(await door.post_unlock("p-일기-pw", FAKE_POST_PASSWORD)).toMatchObject({ error: "blocked", reason: "locked" });
  });
  it("비밀번호를 바꾸면 전에 푼 통과표가 바로 못 쓰여요", async () => {
    as("member2");
    await door.post_unlock("p-일기-pw", FAKE_POST_PASSWORD);
    mutate((d) => {
      const s = d.post_secrets.find((x) => x.post_id === "p-일기-pw");
      if (s) s.rev++;
    });
    expect((await door.get_post("p-일기-pw")).ok).toBe(false);
  });
  it("쓴 사람 · 주인에게는 묻지 않아요", async () => {
    as("member1");
    expect((await door.get_post("p-일기-pw")).ok).toBe(true);
    as("owner");
    expect((await door.get_post("p-일기-pw")).ok).toBe(true);
  });
});

describe("쓰기도 문을 거쳐요 (D3 12장 1번 · D7 E · F)", () => {
  it("게시판보다 넓은 공개 범위는 거절 · 쓴 사람은 문이 정함", async () => {
    as("member1");
    expect(await door.post_create(BOARDS.album, { title: "넓게", vis: "all" })).toMatchObject({ ok: false, error: "blocked", reason: "board_narrower" });
    // 앨범 사진은 album_upload로만(F8) — 쓴 사람을 문이 정하는 것은 일기로 봐요
    expect(await door.post_create(BOARDS.album, { title: "좁게", vis: "member" })).toMatchObject({ ok: false, error: "invalid", fields: ["kind"] });
    const made = ok(await door.post_create(BOARDS.diary, { title: "좁게", vis: "member", author_id: PEOPLE.owner } as never));
    expect(getDb().posts.find((p) => p.id === made.id)?.author_id).toBe(PEOPLE.member1);
  });
  it("제목 · 비밀번호 길이 검사", async () => {
    as("member1");
    expect(await door.post_create(BOARDS.diary, { title: "  ", vis: "all" })).toMatchObject({ error: "invalid", fields: ["title"] });
    expect(await door.post_create(BOARDS.diary, { title: "글", vis: "password", password: "123" })).toMatchObject({ error: "invalid", fields: ["password"] });
  });
  it("손님 쪽은 글을 못 써요", async () => {
    for (const who of ["guest", "pending", "world"] as const) {
      as(who);
      expect((await door.post_create(BOARDS.diary, { title: "글", vis: "all" })).ok).toBe(false);
    }
  });
  it("한꺼번에 지우기에 못 지우는 글이 섞이면 하나도 안 지워요", async () => {
    as("member2");
    const r = await door.post_trash(["p-diary-extra-3", "p-일기-all"]); // 앞은 은행잎 글, 뒤는 밤송이 글
    expect(r.ok).toBe(false);
    expect(getDb().posts.find((p) => p.id === "p-diary-extra-3")?.deleted_at).toBeNull();
  });
  it("공동 작성자는 주인의 글을 못 지워요", async () => {
    as("co");
    expect((await door.post_trash(["p-diary-extra-1"])).ok).toBe(false); // 주인 글
    expect((await door.post_trash(["p-일기-all"])).ok).toBe(true);
  });
  it("손님 댓글: 멤버 닉네임은 못 씀 · 도배 막기 · 승인 대기는 자기 닉네임을 씀", async () => {
    expect(await door.comment_create("p-일기-all", { body: "안녕", guest_name: "밤송이" })).toMatchObject({ error: "invalid", fields: ["guest_name_taken"] });
    for (let i = 0; i < 5; i++) expect((await door.comment_create("p-일기-all", { body: `댓글 ${i}`, guest_name: "나그네" })).ok).toBe(true);
    expect(await door.comment_create("p-일기-all", { body: "또", guest_name: "나그네" })).toMatchObject({ error: "blocked", reason: "flood" });
    as("pending");
    expect((await door.comment_create("p-일기-all", { body: "안녕하세요", guest_name: "새싹" })).ok).toBe(true);
    const mine = getDb().comments.at(-1);
    expect(mine).toMatchObject({ author_id: null, guest_name: "새싹" }); // 손님과 같은 다루기
  });
  it("댓글 끈 게시판 · 못 읽는 글에는 댓글을 못 달아요", async () => {
    as("member1");
    expect((await door.comment_create("p-기록-all", { body: "x" })).ok).toBe(false);
    as("member2");
    expect(await door.comment_create("p-일기-private", { body: "x" })).toEqual({ ok: false, error: "notfound" });
  });
  it("답글은 한 칸까지 · 지우면 답글도 같이", async () => {
    as("member1");
    const r = ok(await door.comment_create("p-일기-all", { body: "답글의 답글", parent_id: "c-4" }));
    expect(getDb().comments.find((c) => c.id === r.id)?.parent_id).toBe("c-1");
    as("owner");
    expect(ok(await door.comment_delete("c-1")).count).toBe(3);
  });
});

describe("휴지통 (D2 4-6 · X1-11)", () => {
  it("멤버는 내가 지운 것만 · 공동 작성자는 남의 비공개 글을 못 봄", async () => {
    as("member1");
    expect(ok(await door.trash_list())).toHaveLength(0);
    as("member2");
    expect(ok(await door.trash_list()).map((x) => x.id).sort()).toEqual(buildSeed().posts.filter((p) => p.deleted_at).map((p) => p.id).sort());
    as("owner");
    await door.post_trash(["p-일기-private"]);
    as("co");
    expect(ok(await door.trash_list()).map((x) => x.id)).not.toContain("p-일기-private");
  });
  it("공동 작성자는 게시판 줄을 되살리기만 · 영구 삭제는 주인만", async () => {
    as("co");
    expect(ok(await door.trash_list()).map((x) => x.id)).toContain(BOARDS.old);
    expect((await door.trash_purge([BOARDS.old])).ok).toBe(false);
    as("owner");
    expect((await door.trash_purge([BOARDS.old])).ok).toBe(true);
    expect(getDb().posts.some((p) => p.board_id === BOARDS.old)).toBe(false);
  });
  it("\"모든 사람의 휴지통\"을 끄면 남이 지운 것은 0", async () => {
    mutate((d) => {
      d.home_private.delegates.trash = false;
    });
    as("co");
    expect(ok(await door.trash_list())).toHaveLength(0);
  });
  it("손님 쪽에게는 휴지통이 없어요", async () => {
    for (const who of ["guest", "pending", "world"] as const) {
      as(who);
      expect((await door.trash_list()).ok).toBe(false);
    }
  });
});

describe("캘린더 · D-day 손님 스위치 (D3 13장 ① · D7 H)", () => {
  const set = (cal: boolean, dd: boolean) =>
    mutate((d) => {
      d.home_public.guest_calendar = cal;
      d.home_public.guest_dday = dd;
    });
  it("둘 다 끔 / 캘린더만 / D-day만", async () => {
    expect(ok(await door.calendar_list())).toEqual({ visible: false, events: [] });
    expect(ok(await door.dday_list())).toEqual({ visible: false, ddays: [] });
    set(true, false);
    expect(ok(await door.calendar_list()).events.length).toBeGreaterThan(0);
    expect(ok(await door.dday_list()).ddays).toHaveLength(0);
    set(false, true);
    expect(ok(await door.calendar_list()).events).toHaveLength(0);
    expect(ok(await door.dday_list()).ddays.length).toBeGreaterThan(0);
  });
  it("멤버부터는 늘 봐요", async () => {
    as("member1");
    expect(ok(await door.calendar_list()).visible).toBe(true);
    expect(ok(await door.dday_list()).visible).toBe(true);
  });
});

describe("보는 사람 (D2 12장 A)", () => {
  it("공동 작성자에게는 맡기기 값이 · 다른 사람에게는 모두 꺼진 값이 와요", async () => {
    as("co");
    expect(ok(await door.get_viewer()).delegate.backup).toBe(true);
    as("member1");
    expect(Object.values(ok(await door.get_viewer()).delegate).every((x) => x === false)).toBe(true);
  });
  it("역할을 바꾸면 다음 물음부터 바로 새 역할", async () => {
    as("member1");
    mutate((d) => {
      const m = d.members.find((x) => x.id === PEOPLE.member1);
      if (m) m.role = "co";
    });
    expect(ok(await door.get_viewer()).role).toBe("co");
  });
  it("로그아웃하면 손님", async () => {
    as("owner");
    await door.sign_out();
    expect(ok(await door.get_viewer()).role).toBe("guest");
  });
});
