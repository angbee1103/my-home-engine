import { beforeEach, describe, expect, it } from "vitest";
import * as door from "@/lib/data/fake";
import { BOARDS, CANARY, FAKE_POST_PASSWORD, PEOPLE, buildSeed } from "@/lib/data/fake/seed";
import { SEED_CARD } from "@/lib/data/fake/seedCards";
import { _resetAllForTests, clearPasses, getDb, mutate, setSession, writeRaw } from "@/lib/data/fake/store";
import { LOCAL_KEYS } from "@/lib/config/keys";
import { CARD_LIMITS } from "@/lib/config/limits";
import { cardDefaults, cardRatioOf, checkCard, readCard } from "@/lib/data/card";
import { plainText } from "@/lib/richtext/blocks";
import type { ListRow, PostItem, Result } from "@/lib/data/types";

/**
 * F10 — 프로필형의 가짜 문: 카드 모양 · 다른 버전(내 카드끼리만) · 로그(읽을 수 있는 포스팅 글만) · 태그 바꾸기(내 카드에만) ·
 * 내가 정한 순서 · 목록 글꼴(주인 · [게시판 설정]만) · 쓰던 글.
 * D4 4-5 · D7 E13 · E15 · E16 · G7 · 10장 ①의 "화면 쪽" 절반이에요(서버 쪽은 백엔드 때 같은 줄로).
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
const isOpen = (r: ListRow): r is PostItem => !("lock" in r);
const CARD = BOARDS.card;
const OPEN = SEED_CARD.open; // 밤송이 · 전체 공개
const AU = SEED_CARD.au; // 밤송이 · 전체 공개(다른 버전)
const MEMBER_CARD = "p-카드-member"; // 밤송이 · 멤버 공개(다른 버전)
const GINKGO = "p-card-ginkgo"; // 은행잎 · 전체 공개

/** 올릴 때 보내는 기본 칸 */
function input(over: Record<string, unknown> = {}) {
  return { title: "새 캐릭터", vis: "all", tags: ["새"], card: { ...cardDefaults(), aff: "새 학원", line: "한 줄" }, ...over };
}

beforeEach(() => {
  _resetAllForTests();
  as("guest");
});

describe("카드 모양 (D5 7-6)", () => {
  it("처음 모습의 카드는 카드 모양 · 전신 그림 · 옛 본문은 소개 글로 남아요", () => {
    const d = getDb();
    const p = d.posts.find((x) => x.id === "p-카드-private")!;
    const c = readCard(p.data);
    expect(c.full).toEqual({ file: expect.stringMatching(/^f-card-/) });
    expect(c.intro[0]?.t).toBe("text");
    expect(plainText((c.intro[0] as { body: Parameters<typeof plainText>[0] }).body)).toContain(CANARY);
    expect(d.boards.find((b) => b.id === CARD)?.list_theme).toBe("3x5");
    expect(cardRatioOf("3x5")).toBeCloseTo(0.6);
    expect(cardRatioOf("1x1")).toBe(1);
  });

  it("검사: 유튜브가 아닌 브금 · 색 코드가 아닌 색 · 사진 없는 사진 배경 · 끝을 넘은 글자는 거절(쓰던 글은 처음 값으로)", () => {
    const base = cardDefaults();
    expect(checkCard({ ...base, bgm: { title: "", url: "https://example.com/a" } }, true)).toEqual({ ok: false, field: "bgm" });
    expect(checkCard({ ...base, color: "red;}" }, true)).toEqual({ ok: false, field: "color" });
    expect(checkCard({ ...base, back: { ...base.back, mode: "photo", img: null } }, true)).toEqual({ ok: false, field: "back" });
    expect(checkCard({ ...base, line: "가".repeat(CARD_LIMITS.field + 1) }, true)).toEqual({ ok: false, field: "card" });
    expect(checkCard({ ...base, basics: Array.from({ length: CARD_LIMITS.rows + 1 }, () => ({ k: "a", v: "b" })) }, true)).toEqual({ ok: false, field: "card" });
    const loose = checkCard({ ...base, bgm: { title: "", url: "javascript:alert(1)" }, color: "nope" }, false);
    expect(loose.ok && loose.value.bgm.url).toBe("");
    expect(loose.ok && loose.value.color).toMatch(/^#[0-9a-f]{6}$/);
  });
});

describe("보기: 다른 버전 · 로그 탭 (D7 G7 · 10장 ①)", () => {
  it("손님: 다른 버전은 읽을 수 있는 카드만(멤버 공개 카드는 동그라미 없음) · 로그도 읽을 수 있는 글만", async () => {
    const p = ok(await door.get_post(OPEN));
    expect(p.card?.versions.map((v) => v.id)).toEqual([OPEN, AU]);
    expect(p.card?.logs.map((l) => l.id)).toEqual(["p-일기-all", "p-diary-extra-1"]);
    expect(JSON.stringify(p)).not.toContain(CANARY);
  });

  it("멤버: 멤버 공개 카드 · 멤버 공개 글까지 · 한 번 이으면 저쪽 카드에도 보여요", async () => {
    as("member2");
    const p = ok(await door.get_post(OPEN));
    expect(p.card?.versions.map((v) => v.id)).toEqual([OPEN, AU, MEMBER_CARD]);
    expect(p.card?.logs).toHaveLength(3);
    const back = ok(await door.get_post(AU));
    expect(back.card?.versions.map((v) => v.id)).toEqual([AU, OPEN]);
  });

  it("이어진 카드가 없으면 다른 버전 줄이 비어요", async () => {
    const p = ok(await door.get_post(GINKGO));
    expect(p.card?.versions).toEqual([]);
  });
});

describe("올리기 · 고치기 (card_create · card_update · D2 4-2 · D7 E3 · E5)", () => {
  it("손님 쪽은 못 올려요 · 앨범처럼 post_create로는 못 써요", async () => {
    for (const who of ["guest", "pending", "world"] as const) {
      as(who);
      const r = await door.card_create(CARD, input());
      expect(r.ok).toBe(false);
    }
    as("member1");
    const r = await door.post_create(CARD, { title: "x", vis: "all", body: "x" });
    expect(r.ok === false && r.error).toBe("invalid");
  });

  it("멤버가 올리면 쓴 사람 · 때는 문이 정하고 찾기용 글은 이름 · 소속 · 소개", async () => {
    as("member2");
    const { id } = ok(await door.card_create(CARD, { ...input(), author_id: PEOPLE.owner } as never));
    const p = getDb().posts.find((x) => x.id === id)!;
    expect(p.author_id).toBe(PEOPLE.member2);
    expect(p.kind).toBe("card");
    const found = ok(await door.list_posts(CARD, { q: "새 학원" })).rows.filter(isOpen);
    expect(found.map((x) => x.id)).toContain(id);
  });

  it("이름이 비면 · 유튜브가 아닌 브금이면 · 게시판보다 넓은 범위면 거절", async () => {
    as("member1");
    expect((await door.card_create(CARD, input({ title: "  " }))) as unknown).toMatchObject({ ok: false, error: "invalid", fields: ["title"] });
    expect(await door.card_create(CARD, input({ card: { ...cardDefaults(), bgm: { title: "", url: "http://youtube.com/watch?v=abc" } } }))).toMatchObject({ ok: false, fields: ["bgm"] });
    expect((await door.card_create(CARD, input({ vis: "password", password: "" }))).ok).toBe(false);
  });

  it("남의 사진 번호를 끼워 넣으면 거절(X1-15)", async () => {
    as("member2");
    const r = await door.card_create(CARD, input({ card: { ...cardDefaults(), full: { file: "f-card-1" } } }));
    expect(r).toMatchObject({ ok: false, error: "invalid", fields: ["image"] });
  });

  it("로그: 못 읽는 포스팅 글을 섞으면 거절(D7 E15) · 읽을 수 있는 글은 차례대로", async () => {
    as("member2");
    expect(await door.card_create(CARD, input({ logs: ["p-일기-private"] }))).toMatchObject({ ok: false, fields: ["logs"] });
    const { id } = ok(await door.card_create(CARD, input({ logs: ["p-diary-extra-2", "p-일기-all"] })));
    expect(ok(await door.get_post(id)).card?.logs.map((l) => l.id)).toEqual(["p-diary-extra-2", "p-일기-all"]);
  });

  it("다른 버전: 남이 쓴 카드는 못 이어요(D7 E16) · 내 카드끼리는 양쪽에 보여요", async () => {
    as("member2");
    expect(await door.card_create(CARD, input({ versions: [OPEN] }))).toMatchObject({ ok: false, fields: ["versions"] });
    const { id } = ok(await door.card_create(CARD, input({ versions: [GINKGO] })));
    expect(ok(await door.get_post(GINKGO)).card?.versions.map((v) => v.id)).toEqual([GINKGO, id]);
    expect((await door.card_create(CARD, input({ versions: Array.from({ length: CARD_LIMITS.versions + 1 }, () => GINKGO) }))).ok).toBe(true); // 겹친 번호는 하나로
  });

  it("고치기는 쓴 사람만 — 주인 · 공동 작성자도 남의 카드는 못 고쳐요 · 못 읽는 카드는 없는 것처럼", async () => {
    for (const who of ["owner", "co", "member2"] as const) {
      as(who);
      const r = await door.card_update(OPEN, { title: "바꿈" });
      expect(r.ok, who).toBe(false);
    }
    as("member2");
    expect(await door.card_update("p-카드-private", { title: "x" })).toEqual({ ok: false, error: "notfound" });
  });

  it("바로 고치기(공개 범위를 안 보냄)는 범위 · 비밀번호를 그대로 두고 보낸 칸만 바꿔요", async () => {
    as("member1");
    const before = getDb().posts.find((x) => x.id === MEMBER_CARD)!;
    const c = readCard(before.data);
    ok(await door.card_update(MEMBER_CARD, { title: "고친 이름", card: { ...c, line: "고친 한 줄" } }));
    const after = getDb().posts.find((x) => x.id === MEMBER_CARD)!;
    expect(after.vis).toBe("member");
    expect(after.title).toBe("고친 이름");
    expect(readCard(after.data).line).toBe("고친 한 줄");
    expect(getDb().post_links.filter((l) => l.kind === "version" && (l.a === MEMBER_CARD || l.b === MEMBER_CARD))).toHaveLength(1); // 다른 버전은 안 보내면 그대로
  });

  it("비밀번호를 바꾸면 예전에 푼 통과표를 못 써요(X1-13)", async () => {
    as("member2");
    ok(await door.post_unlock("p-카드-pw", FAKE_POST_PASSWORD));
    expect((await door.get_post("p-카드-pw")).ok).toBe(true);
    as("member1");
    ok(await door.card_update("p-카드-pw", { vis: "password", password: "새비밀번호1" }));
    setSession({ id: PEOPLE.member2, keepLogin: false });
    expect((await door.get_post("p-카드-pw")).ok).toBe(false);
  });

  it("휴지통에 간 카드와 이어진 다른 버전 줄은 남겨 둬요(되살리면 다시 보임) · 영구 삭제하면 줄도 지워져요", async () => {
    as("member1");
    ok(await door.post_trash([AU]));
    ok(await door.card_update(OPEN, { versions: [MEMBER_CARD] }));
    expect(getDb().post_links.some((l) => l.kind === "version" && l.a === OPEN && l.b === AU)).toBe(true);
    ok(await door.trash_restore([AU]));
    expect(ok(await door.get_post(OPEN)).card?.versions.map((v) => v.id)).toEqual([OPEN, AU, MEMBER_CARD]);
    as("owner");
    ok(await door.post_trash([AU]));
    ok(await door.trash_purge([AU]));
    expect(getDb().post_links.some((l) => l.a === AU || l.b === AU)).toBe(false);
  });
});

describe("편집 모드 (card_tags · card_move · card_list_font · D4 4-5 · 11장 8번 · D7 E13)", () => {
  it("[태그 바꾸기]는 내 카드에만 — 남의 카드는 수만 · 못 읽는 카드가 섞이면 통째로 없음", async () => {
    as("member2");
    expect(ok(await door.card_tags([GINKGO, OPEN], ["바꾼태그"]))).toEqual({ changed: 1, skipped: 1 });
    expect(getDb().posts.find((x) => x.id === GINKGO)!.tags).toEqual(["바꾼태그"]);
    expect(getDb().posts.find((x) => x.id === OPEN)!.tags).toEqual(["산책"]);
    expect(await door.card_tags([GINKGO, "p-카드-private"], ["x"])).toEqual({ ok: false, error: "notfound" });
    ok(await door.card_tags([GINKGO], []));
    expect(getDb().posts.find((x) => x.id === GINKGO)!.tags).toEqual([]);
  });

  it("[앞으로 / 뒤로 옮기기]는 주인 · [게시판 설정]을 맡은 공동 작성자만 · 내가 정한 순서로 보여요", async () => {
    as("member1");
    expect((await door.card_move(OPEN, "up")).ok).toBe(false);
    as("owner");
    const order = async () => ok(await door.list_posts(CARD, { sort: "manual", all: true })).rows.filter(isOpen).map((x) => x.id);
    const before = await order();
    const second = before[1]!;
    ok(await door.card_move(second, "up"));
    expect((await order())[0]).toBe(second);
    as("co");
    ok(await door.card_move(second, "down"));
    mutate((d) => {
      d.home_private.delegates.boards = false;
    });
    expect((await door.card_move(second, "down")).ok).toBe(false);
  });

  it("목록 글꼴: 주인만(멤버 거절) · 기본 글꼴 넷만", async () => {
    as("member1");
    expect((await door.card_list_font(CARD, { name: "serif", body: null })).ok).toBe(false);
    as("owner");
    ok(await door.card_list_font(CARD, { name: "serif", body: "hand" }));
    expect(getDb().boards.find((b) => b.id === CARD)!.list_font).toEqual({ name: "serif", body: "hand" });
    expect(await door.card_list_font(CARD, { name: "Comic Sans", body: null })).toMatchObject({ ok: false, error: "invalid" });
  });
});

describe("다른 버전 고르는 창 (find_cards — 내 카드만)", () => {
  it("멤버1: 자기 카드만 · 지금 카드는 빼요 · 손님은 못 열어요", async () => {
    as("member1");
    const list = ok(await door.find_cards({ exclude: OPEN }));
    expect(list.length).toBeGreaterThan(2);
    const authors = list.map((v) => getDb().posts.find((p) => p.id === v.id)!.author_id);
    expect(new Set(authors)).toEqual(new Set([PEOPLE.member1]));
    expect(list.some((v) => v.id === OPEN)).toBe(false);
    expect(list.some((v) => v.id === GINKGO)).toBe(false);
    as("guest");
    expect((await door.find_cards({})).ok).toBe(false);
  });
});

describe("쓰던 글 (D4 3-4 · 본인만)", () => {
  it("카드 쓰던 글: 남의 카드 · 못 읽는 글은 조용히 빠지고 그림은 늘 붙이기 규칙을 봐요", async () => {
    as("member2");
    ok(await door.draft_save(CARD, null, { title: "쓰는 중", card: { data: { ...cardDefaults(), aff: "임시" }, logs: ["p-일기-all", "p-일기-private"], versions: [GINKGO, OPEN] } }));
    const d = ok(await door.draft_get(CARD, null))!;
    expect(d.data.card?.data.aff).toBe("임시");
    expect(d.data.card?.logs).toEqual(["p-일기-all"]);
    expect(d.data.card?.versions).toEqual([GINKGO]);
    const bad = await door.draft_save(CARD, null, { title: "x", card: { data: { ...cardDefaults(), full: { file: "f-card-1" } } } });
    expect(bad).toMatchObject({ ok: false, fields: ["image"] });
    as("owner");
    expect(ok(await door.draft_get(CARD, null))).toBeNull(); // 주인도 남의 쓰던 글은 못 봐요
  });

  it("올리면 쓰던 글이 지워지고 · 고치기 저장(fromWriter)은 고치던 내용을 지워요", async () => {
    as("member1");
    ok(await door.draft_save(CARD, null, { title: "a", card: { data: cardDefaults() } }));
    ok(await door.card_create(CARD, input()));
    expect(ok(await door.draft_get(CARD, null))).toBeNull();
    ok(await door.draft_save(CARD, OPEN, { title: "b", card: { data: readCard(getDb().posts.find((p) => p.id === OPEN)!.data) } }));
    ok(await door.card_update(OPEN, { title: "c", fromWriter: true }));
    expect(ok(await door.draft_get(CARD, OPEN))).toBeNull();
  });
});

describe("목록 · 잠금 칸", () => {
  it("손님: 멤버 공개 · 비밀번호 카드는 잠금 칸 · 비공개 카드는 없음 · 표식 0", async () => {
    const r = ok(await door.list_posts(CARD, { all: true }));
    expect(r.rows.filter((x) => !isOpen(x)).map((x) => x.id).sort()).toEqual(["p-카드-member", "p-카드-pw"].sort());
    expect(r.rows.some((x) => x.id === "p-카드-private")).toBe(false);
    expect(JSON.stringify(r)).not.toContain(CANARY);
  });
});

describe("가짜 자료 모양 9 → 10 (직접 쓴 글 그대로)", () => {
  it("옛 카드 글(본문만)을 카드 모양으로 · 전신 그림 · 다른 버전 · 로그 · 카드 비율 · 직접 쓴 카드는 그대로", () => {
    const old = JSON.parse(JSON.stringify(buildSeed())) as Record<string, unknown> & { v: number; posts: Record<string, unknown>[]; files: { id: string }[]; post_links: { kind: string }[]; boards: Record<string, unknown>[] };
    old.v = 9;
    old.files = old.files.filter((f) => !f.id.startsWith("f-card-"));
    old.post_links = old.post_links.filter((l) => l.kind === "related");
    old.posts = old.posts.filter((p) => !String(p.id).startsWith("p-card-"));
    for (const p of old.posts) if (p.kind === "card") p.data = { v: 1, memo: `옛 본문 ${p.id}` };
    for (const b of old.boards) if (b.kind === "card") b.list_theme = null;
    old.posts.push({ ...old.posts.find((p) => p.kind === "card")!, id: "p-mine-card", title: "직접 쓴 카드", data: { v: 1, memo: "내 글" } });
    writeRaw("local", LOCAL_KEYS.fakeDb.name, JSON.stringify(old));
    const d = getDb();
    expect(d.v).toBe(31);
    expect(readCard(d.posts.find((p) => p.id === OPEN)!.data).full).not.toBeNull();
    expect(d.posts.some((p) => p.id === AU)).toBe(true);
    expect(d.post_links.filter((l) => l.kind === "version").length).toBe(2);
    expect(d.post_links.filter((l) => l.kind === "card_log").length).toBe(3);
    expect(d.boards.find((b) => b.id === CARD)!.list_theme).toBe("3x5");
    const mine = d.posts.find((p) => p.id === "p-mine-card")!;
    expect(mine.data).toEqual({ v: 1, memo: "내 글" }); // 읽을 때 소개 글로 읽혀요
    expect(plainText((readCard(mine.data).intro[0] as { body: Parameters<typeof plainText>[0] }).body)).toBe("내 글");
  });
});
