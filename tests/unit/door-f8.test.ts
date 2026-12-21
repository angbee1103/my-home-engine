import { beforeEach, describe, expect, it } from "vitest";
import * as door from "@/lib/data/fake";
import { BOARDS, FAKE_POST_PASSWORD, PEOPLE, SEED_GROUP } from "@/lib/data/fake/seed";
import { _resetAllForTests, clearPasses, getDb, setSession } from "@/lib/data/fake/store";
import { readAlbum } from "@/lib/data/album";
import type { ListRow, PostItem, Result } from "@/lib/data/types";
import { ALBUM_DESC_MAX, ALBUM_UPLOAD_MAX, TAG_MAX } from "@/lib/config/limits";

/**
 * F8 — 앨범형: 올리기(묶음 · 하나라도 안 되면 통째로) · 묶음 칸(읽을 수 있는 사진만) · 쓴 사람만 고치기 ·
 * 편집 모드의 태그 붙이기(내 사진에만) · 검색(태그 · 설명). D4 4-2 · D5 7-3 · D7 E · X1-13 · X1-15의 "화면 쪽" 절반이에요.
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

function pngBytes(w: number, h: number): Uint8Array {
  const b = new Uint8Array(64);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(b.buffer).setUint32(16, w);
  new DataView(b.buffer).setUint32(20, h);
  return b;
}
async function upload() {
  const bytes = pngBytes(800, 600);
  const t = ok(await door.upload_begin({ name: "사진.png", type: "image/png", bytes: bytes.length }));
  ok(await door.put_file(t.put_url, new Blob([bytes as BlobPart], { type: "image/png" })));
  return ok(await door.upload_finish(t.upload_id)).ref;
}
const crop = { zoom: 130, x: 20, y: 70 };
const item = async (desc: string, tags: string[] = []) => ({ img: await upload(), thumb: crop, desc, tags });

const isOpen = (r: ListRow): r is PostItem => !("lock" in r);
async function cells(q: { q?: string; tag?: string } = {}) {
  return ok(await door.list_posts(BOARDS.album, { ...q, all: true }));
}

beforeEach(() => {
  _resetAllForTests();
  as("guest");
});

describe("올리기 (album_upload · D4 4-2 · D5 7-3)", () => {
  it("한 묶음으로 올리면 같은 묶음 번호와 차례 · 목록에는 1번 사진 한 칸(group_ids)", async () => {
    as("member1");
    const items = [await item("첫 장", ["바다"]), await item("둘째 장"), await item("셋째 장\n둘째 줄", ["바다", "여름"])];
    const { ids } = ok(await door.album_upload(BOARDS.album, { vis: "member", group: true, items, author_id: PEOPLE.owner } as never));
    expect(ids).toHaveLength(3);
    const rows = ids.map((id) => getDb().posts.find((p) => p.id === id)!);
    const groups = new Set(rows.map((p) => readAlbum(p.data).group));
    expect(groups.size).toBe(1);
    expect([...groups][0]).toBeTruthy();
    expect(rows.map((p) => readAlbum(p.data).group_ord)).toEqual([0, 1, 2]);
    expect(rows.every((p) => p.author_id === PEOPLE.member1)).toBe(true); // 쓴 사람은 문이 정함
    expect(rows[0]!.tags).toEqual(["바다"]);
    expect(readAlbum(rows[0]!.data).thumb).toEqual(crop);
    expect(readAlbum(rows[2]!.data).desc).toBe("셋째 장 둘째 줄"); // 설명은 한 줄(줄바꿈은 빈칸으로)
    expect(rows[2]!.title).toBe("셋째 장 둘째 줄"); // 이름 = 설명(TITLE_MAX까지)
    expect(rows[1]!.search_text).toContain("둘째 장");

    const r = await cells();
    const cell = r.rows.filter(isOpen).find((x) => x.group_ids?.includes(ids[1]!));
    expect(cell?.id).toBe(ids[0]); // 칸의 사진 = 묶음 안의 1번
    expect(cell?.group_ids).toEqual(ids);
    expect(r.rows.filter((x) => isOpen(x) && ids.includes(x.id))).toHaveLength(1);
    // 사진들은 이 글의 것이 됐어요(그 글을 읽는 사람이 봐요)
    for (const p of rows) expect(getDb().files.find((f) => "file" in readAlbum(p.data).img! && f.id === (readAlbum(p.data).img as { file: string }).file)?.state).toBe("post");
  });

  it("묶음을 끄면 한 장씩 따로(칸 셋) · 올린 차례대로 앞에", async () => {
    as("member2");
    const items = [await item("가"), await item("나"), await item("다")];
    const { ids } = ok(await door.album_upload(BOARDS.album, { vis: "member", group: false, items }));
    const r = await cells();
    const order = r.rows.filter(isOpen).map((x) => x.id).filter((id) => ids.includes(id));
    expect(order).toEqual(ids);
    expect(r.rows.filter(isOpen).filter((x) => ids.includes(x.id)).every((x) => !x.group_ids)).toBe(true);
  });

  it("손님 쪽은 못 올리고 · 게시판보다 넓은 범위 · 짧은 비밀번호는 거절", async () => {
    as("member1");
    const it1 = await item("x");
    for (const who of ["guest", "pending", "world"] as const) {
      as(who);
      expect((await door.album_upload(BOARDS.album, { vis: "member", items: [it1] })).ok).toBe(false);
    }
    as("member1");
    expect(await door.album_upload(BOARDS.album, { vis: "all", items: [it1] })).toMatchObject({ ok: false, error: "blocked", reason: "board_narrower" });
    expect(await door.album_upload(BOARDS.album, { vis: "password", password: "12", items: [it1] })).toMatchObject({ ok: false, error: "invalid", fields: ["password"] });
    expect(await door.album_upload(BOARDS.diary, { vis: "all", items: [it1] })).toMatchObject({ ok: false, error: "notfound" }); // 앨범이 아닌 게시판
  });

  it("남이 올린 사진 · 앨범 글을 가리키는 사진 · 같은 사진 두 번 · 너무 긴 설명 · 너무 많은 장은 거절", async () => {
    as("member2");
    const theirs = await upload();
    as("member1");
    const mine = await upload();
    const bad = [
      [{ img: theirs, desc: "" }],
      [{ img: { album_post: "p-사진-all" }, desc: "" }],
      [
        { img: mine, desc: "" },
        { img: mine, desc: "" },
      ],
    ];
    for (const items of bad) expect((await door.album_upload(BOARDS.album, { vis: "member", items })).ok).toBe(false);
    expect(await door.album_upload(BOARDS.album, { vis: "member", items: [{ img: mine, desc: "가".repeat(ALBUM_DESC_MAX + 1) }] })).toMatchObject({ error: "invalid", fields: ["desc"] });
    expect(await door.album_upload(BOARDS.album, { vis: "member", items: Array.from({ length: ALBUM_UPLOAD_MAX + 1 }, () => ({ img: mine })) })).toMatchObject({ error: "invalid", fields: ["items"] });
    expect(await door.album_upload(BOARDS.album, { vis: "member", items: [] })).toMatchObject({ error: "invalid", fields: ["items"] });
  });

  it("하나라도 안 되면 통째로 안 올려요 · 내 사진은 그대로 떠도는 사진", async () => {
    as("member2");
    const theirs = await upload();
    as("member1");
    const mine = await upload();
    const before = getDb().posts.length;
    expect((await door.album_upload(BOARDS.album, { vis: "member", items: [{ img: mine }, { img: theirs }] })).ok).toBe(false);
    expect(getDb().posts.length).toBe(before);
    expect(getDb().files.find((f) => "file" in mine && f.id === mine.file)?.state).toBe("temp");
  });

  it("앨범 게시판에는 보통 글쓰기 · 고치기 문으로 쓸 수 없어요(사진 없는 앨범 글이 생기지 않게)", async () => {
    as("member1");
    expect(await door.post_create(BOARDS.album, { title: "글", vis: "member" })).toMatchObject({ error: "invalid", fields: ["kind"] });
    expect(await door.post_update("p-사진-member", { title: "글", vis: "member" })).toMatchObject({ error: "invalid", fields: ["kind"] });
  });
});

describe("묶음 칸은 읽을 수 있는 사진만 (D3 8-2 · D7 G)", () => {
  it("처음 모습의 묶음: 멤버에게 세 장 한 칸 · 태그로 거르면 맞는 사진만 그 칸에", async () => {
    as("member2");
    const all = await cells();
    const cell = all.rows.filter(isOpen).find((x) => x.id === SEED_GROUP.posts[0]);
    expect(cell?.group_ids).toEqual([...SEED_GROUP.posts]);
    const daily = await cells({ tag: "일상" });
    const only = daily.rows.filter(isOpen).find((x) => x.group_ids?.includes(SEED_GROUP.posts[1]) || x.id === SEED_GROUP.posts[1]);
    expect(only?.id).toBe(SEED_GROUP.posts[1]);
    expect(only?.group_ids).toEqual([SEED_GROUP.posts[1]]);
    // "전체 N"은 칸으로 셈(묶음 하나 = 한 칸)
    const plain = getDb().posts.filter((p) => p.board_id === BOARDS.album && p.deleted_at === null).length;
    expect(all.all).toBeLessThan(plain);
  });

  it("묶음의 한 장을 비공개로 바꾸면 다른 멤버의 칸 · 글 하나에서 그 장이 빠져요", async () => {
    as("member1");
    const { ids } = ok(await door.album_upload(BOARDS.album, { vis: "member", group: true, items: [await item("a"), await item("b"), await item("c")] }));
    ok(await door.album_update(ids[1]!, { vis: "private" }));
    as("member2");
    const cell = (await cells()).rows.filter(isOpen).find((x) => x.id === ids[0]);
    expect(cell?.group_ids).toEqual([ids[0], ids[2]]);
    expect(ok(await door.get_post(ids[2]!)).group_ids).toEqual([ids[0], ids[2]]);
    expect(JSON.stringify(await cells())).not.toContain(ids[1]!); // 남의 비공개 사진은 번호도 없음
    as("owner");
    expect(ok(await door.get_post(ids[0]!)).group_ids).toEqual(ids); // 주인은 비공개도 봐요
  });

  it("비밀번호 묶음은 잠금 칸이 따로따로 — 잠금 칸에는 묶음 번호 · 사진 · 태그가 없어요", async () => {
    as("member1");
    const { ids } = ok(await door.album_upload(BOARDS.album, { vis: "password", password: FAKE_POST_PASSWORD, group: true, items: [await item("숨김 하나", ["비밀"]), await item("숨김 둘")] }));
    as("member2");
    const r = await cells();
    const locks = r.rows.filter((x) => !isOpen(x) && ids.includes(x.id));
    expect(locks).toHaveLength(2);
    for (const l of locks) expect(Object.keys(l).sort()).toEqual(["created_at", "id", "lock", "title", "vis"]);
    expect(r.tags.some((t) => t.name === "비밀")).toBe(false);
    ok(await door.post_unlock(ids[0]!, FAKE_POST_PASSWORD));
    const opened = ok(await door.get_post(ids[0]!));
    expect(opened.group_ids).toEqual([ids[0]]); // 푼 사진만 묶음에 보여요
  });

  it("묶음 칸을 지우면(그 칸의 사진 전부) 되돌리기로 함께 돌아와요", async () => {
    as("member1");
    const { ids } = ok(await door.album_upload(BOARDS.album, { vis: "member", group: true, items: [await item("a"), await item("b")] }));
    ok(await door.post_trash(ids));
    expect((await cells()).rows.some((x) => ids.includes(x.id))).toBe(false);
    ok(await door.trash_restore(ids));
    expect((await cells()).rows.filter(isOpen).find((x) => x.id === ids[0])?.group_ids).toEqual(ids);
  });

  it("검색은 태그 · 설명으로(D4 3-10) · 비밀번호 사진은 이름으로만", async () => {
    as("member1");
    ok(await door.album_upload(BOARDS.album, { vis: "member", items: [await item("노을 진 바다", ["여행"])] }));
    as("member2");
    expect((await cells({ q: "바다" })).rows.length).toBeGreaterThan(0);
    expect((await cells({ q: "여행" })).rows.length).toBeGreaterThan(0);
    expect((await cells({ q: "없는말" })).rows.length).toBe(0);
  });
});

describe("고치기 — 쓴 사람만 (album_update · D2 4-2 · X1-13)", () => {
  it("태그 · 설명 · 공개 범위를 고치면 이름 · 찾기용 글도 같이 · 보내지 않은 칸은 그대로", async () => {
    as("member1");
    const { ids } = ok(await door.album_upload(BOARDS.album, { vis: "member", items: [await item("처음 설명", ["하나"])] }));
    ok(await door.album_update(ids[0]!, { tags: ["둘"], desc: "고친 설명" }));
    let p = getDb().posts.find((x) => x.id === ids[0])!;
    expect(p.tags).toEqual(["둘"]);
    expect(p.title).toBe("고친 설명");
    expect(p.search_text).toContain("고친 설명");
    expect(readAlbum(p.data).thumb).toEqual(crop);
    ok(await door.album_update(ids[0]!, { thumb: { zoom: 200, x: 0, y: 100 } }));
    p = getDb().posts.find((x) => x.id === ids[0])!;
    expect(readAlbum(p.data).thumb).toEqual({ zoom: 200, x: 0, y: 100 });
    expect(readAlbum(p.data).desc).toBe("고친 설명");
  });

  it("게시판보다 넓게 남아 있는 사진도 태그 · 설명은 고쳐요 · 공개 범위를 넓히는 것만 막혀요", async () => {
    as("member1");
    expect(getDb().posts.find((p) => p.id === "p-album-group-1")!.vis).toBe("all"); // 멤버부터 보는 앨범의 옛 사진
    ok(await door.album_update("p-album-group-1", { desc: "고침", vis: "all" }));
    expect(await door.album_update("p-album-group-1", { vis: "member" })).toMatchObject({ ok: true });
    expect(await door.album_update("p-album-group-1", { vis: "all" })).toMatchObject({ ok: false, error: "blocked", reason: "board_narrower" });
  });

  it("주인 · 공동 작성자 · 다른 멤버는 남의 사진을 못 고쳐요 · 못 읽는 사진은 없는 것처럼", async () => {
    for (const who of ["owner", "co", "member2"] as const) {
      as(who);
      expect((await door.album_update("p-album-group-1", { desc: "남이 고침" })).ok, who).toBe(false);
    }
    as("member2");
    expect(await door.album_update("p-사진-private", { desc: "x" })).toEqual({ ok: false, error: "notfound" });
    as("guest");
    expect((await door.album_update("p-album-group-1", { desc: "x" })).ok).toBe(false);
  });

  it("비밀번호로 바꾸면 비밀번호가 있어야 하고 · 바꾸면 예전에 푼 사람은 다시 물어요", async () => {
    as("member1");
    const { ids } = ok(await door.album_upload(BOARDS.album, { vis: "password", password: FAKE_POST_PASSWORD, items: [await item("잠금")] }));
    as("member2");
    ok(await door.post_unlock(ids[0]!, FAKE_POST_PASSWORD));
    expect((await door.get_post(ids[0]!)).ok).toBe(true);
    as("member1");
    ok(await door.album_update(ids[0]!, { desc: "그대로 잠금" })); // 칸을 비우면 지금 비밀번호 그대로
    ok(await door.album_update(ids[0]!, { password: "새비밀번호99" }));
    // as()가 통과표를 지워서, 같은 사람의 통과표 흉내는 판 번호로 봐요
    const secret = getDb().post_secrets.find((s) => s.post_id === ids[0]);
    expect(secret?.rev).toBe(2);
    expect(await door.album_update(ids[0]!, { vis: "member" })).toMatchObject({ ok: true });
    const { ids: more } = ok(await door.album_upload(BOARDS.album, { vis: "member", items: [await item("공개")] }));
    expect(await door.album_update(more[0]!, { vis: "password" })).toMatchObject({ error: "invalid", fields: ["password"] });
  });
});

describe("편집 모드의 [태그 붙이기] (album_tag_add)", () => {
  it("이미 붙은 태그는 그대로 두고 더해요 · 내 사진에만 붙고 남의 사진은 수만 알려요", async () => {
    as("owner");
    const { ids } = ok(await door.album_upload(BOARDS.album, { vis: "member", items: [await item("주인 사진", ["원래"])] }));
    const r = ok(await door.album_tag_add([ids[0]!, "p-album-group-1"], ["새태그"]));
    expect(r).toEqual({ changed: 1, skipped: 1 });
    expect(getDb().posts.find((p) => p.id === ids[0])!.tags).toEqual(["원래", "새태그"]);
    expect(getDb().posts.find((p) => p.id === "p-album-group-1")!.tags).not.toContain("새태그");
    expect(getDb().posts.find((p) => p.id === ids[0])!.search_text).toContain("새태그");
  });

  it("못 읽는 사진이 섞이면 통째로 없는 것처럼 · 태그 수를 넘으면 통째로 거절 · 빈 태그는 거절", async () => {
    as("member2");
    const { ids } = ok(await door.album_upload(BOARDS.album, { vis: "member", items: [await item("멤버2 사진")] }));
    expect(await door.album_tag_add([ids[0]!, "p-사진-private"], ["x"])).toEqual({ ok: false, error: "notfound" });
    expect(getDb().posts.find((p) => p.id === ids[0])!.tags).toEqual([]);
    const many = Array.from({ length: TAG_MAX.perPost + 1 }, (_, i) => `t${i}`);
    expect((await door.album_tag_add([ids[0]!], many)).ok).toBe(false);
    expect(await door.album_tag_add([ids[0]!], [])).toMatchObject({ error: "invalid", fields: ["tags"] });
    as("guest");
    expect((await door.album_tag_add([ids[0]!], ["x"])).ok).toBe(false);
  });
});
