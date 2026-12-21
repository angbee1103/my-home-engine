import { beforeEach, describe, expect, it } from "vitest";
import * as door from "@/lib/data/fake";
import { BOARDS, PEOPLE } from "@/lib/data/fake/seed";
import { _resetAllForTests, clearPasses, getDb, setSession } from "@/lib/data/fake/store";
import { POSTING_DEFAULTS, readPosting } from "@/lib/data/posting";
import type { Result } from "@/lib/data/types";
import { RELATED_MAX } from "@/lib/config/limits";

/**
 * F7 — 포스팅형: 글 설정 · 대표 이미지 · 연관 포스트 · 댓글(고치기 · 사진 · 손님 이름) · 목록의 미리보기 · 댓글 수.
 * D4 4-1 · D5 7-2 · D7 E15 · F · G5 · G7의 "화면 쪽에서 볼 수 있는" 절반이에요.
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
  const t = ok(await door.upload_begin({ name: "그림.png", type: "image/png", bytes: bytes.length }));
  ok(await door.put_file(t.put_url, new Blob([bytes as BlobPart], { type: "image/png" })));
  return ok(await door.upload_finish(t.upload_id)).ref;
}

const crop = { zoom: 100, x: 50, y: 50 };
const BGM = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";
const base = (posting: unknown) => ({ title: "새 글", vis: "all", tags: ["시험"], body: "본문 첫 줄이에요", posting });

beforeEach(() => {
  _resetAllForTests();
  as("guest");
});

describe("글 설정 저장 (D5 7-2)", () => {
  it("올린 글에 글꼴 · 배경 · 겉 테두리 · 화면 효과 · 글 브금 · 댓글 설정이 그대로 남아요", async () => {
    as("member1");
    const settings = { ...POSTING_DEFAULTS, font: "serif", bg: { mode: "color", color: "#e9dcd6", img: null, text: "black", dim: 30 }, frame: false, fx: { mode: "custom", p: "snowdot", f: "noise" }, bgm: { url: BGM, show: false }, comments: { on: false, photos: false } };
    const { id } = ok(await door.post_create(BOARDS.diary, base({ settings })));
    const p = ok(await door.get_post(id));
    const s = readPosting(p.data);
    expect(s).toMatchObject({ font: "serif", frame: false, bg: { mode: "color", color: "#e9dcd6" }, fx: { mode: "custom", p: "snowdot", f: "noise" }, bgm: { url: BGM, show: false }, comments: { on: false, photos: false } });
  });

  it("유튜브가 아닌 브금 주소 · 색 코드가 아닌 배경색 · 사진 없는 사진 배경은 거절", async () => {
    as("member1");
    const bad = [
      [{ ...POSTING_DEFAULTS, bgm: { url: "https://example.com/song.mp3", show: true } }, "bgm"],
      [{ ...POSTING_DEFAULTS, bgm: { url: "javascript:alert(1)", show: true } }, "bgm"],
      [{ ...POSTING_DEFAULTS, bg: { ...POSTING_DEFAULTS.bg, mode: "color", color: "red;background:url(x)" } }, "bg"],
      [{ ...POSTING_DEFAULTS, bg: { ...POSTING_DEFAULTS.bg, mode: "photo", img: null } }, "bg"],
    ] as const;
    for (const [settings, field] of bad) {
      expect(await door.post_create(BOARDS.diary, base({ settings }))).toMatchObject({ error: "invalid", fields: [field] });
    }
  });

  it("고칠 때 글 설정을 안 보내면 지금 설정을 그대로 둬요 · 보내면 바뀌어요", async () => {
    as("member1");
    const { id } = ok(await door.post_create(BOARDS.diary, base({ settings: { ...POSTING_DEFAULTS, frame: false } })));
    ok(await door.post_update(id, { title: "고친 제목", vis: "all", body: "고친 본문" }));
    expect(readPosting(ok(await door.get_post(id)).data).frame).toBe(false);
    ok(await door.post_update(id, { title: "고친 제목", vis: "all", body: "고친 본문", posting: { settings: { ...POSTING_DEFAULTS, frame: true } } }));
    expect(readPosting(ok(await door.get_post(id)).data).frame).toBe(true);
  });
});

describe("대표 이미지 · 글 배경 사진 — 붙이기 규칙 (X1-15)", () => {
  it("내가 올린 사진은 붙고 그 글의 것이 돼요 · 남이 올린 사진은 거절", async () => {
    as("member2");
    const theirs = await upload();
    as("member1");
    const mine = await upload();
    expect(await door.post_create(BOARDS.diary, base({ cover: { img: theirs, pc: crop, mob: crop } }))).toMatchObject({ error: "invalid", fields: ["image"] });
    const { id } = ok(await door.post_create(BOARDS.diary, base({ cover: { img: mine, pc: crop, mob: { zoom: 150, x: 20, y: 80 } } })));
    const p = ok(await door.get_post(id));
    expect(p.cover).toMatchObject({ img: mine, mob: { zoom: 150, x: 20, y: 80 } });
    const f = getDb().files.find((x) => "file" in mine && x.id === mine.file);
    expect(f).toMatchObject({ state: "post", post_id: id });
  });

  it("사진 배경도 같은 규칙 · 앨범 사진은 읽을 수 있는 것만", async () => {
    as("member1");
    const bgOf = (img: unknown) => ({ ...POSTING_DEFAULTS, bg: { ...POSTING_DEFAULTS.bg, mode: "photo", img } });
    ok(await door.post_create(BOARDS.diary, base({ settings: bgOf({ album_post: "p-album-extra-1" }) })));
    // 멤버2의 비공개 앨범 글은 멤버1이 못 읽어요 — 없는 것처럼 거절
    const hidden = getDb().posts.find((p) => p.kind === "album" && p.vis === "private" && p.author_id !== PEOPLE.member1)!;
    expect(await door.post_create(BOARDS.diary, base({ settings: bgOf({ album_post: hidden.id }) }))).toMatchObject({ error: "invalid", fields: ["image"] });
  });

  it("목록 줄에 대표 이미지 · 본문 미리보기 · 댓글 수가 실려요", async () => {
    const list = ok(await door.list_posts(BOARDS.diary, { all: true }));
    const rows = list.rows.filter((r): r is Extract<typeof r, { open: true }> => "open" in r);
    expect(rows.some((r) => r.cover)).toBe(true);
    const first = rows.find((r) => r.id === "p-일기-all")!;
    expect(first.excerpt).toContain("은행잎");
    expect(first.comment_count).toBe(4);
  });

  it("게시판 댓글이 꺼져 있으면 댓글 수는 null · 댓글 줄은 0", async () => {
    as("owner");
    const list = ok(await door.list_posts(BOARDS.hidden, { all: true }));
    const rows = list.rows.filter((r): r is Extract<typeof r, { open: true }> => "open" in r);
    expect(rows.every((r) => r.comment_count === null)).toBe(true);
    getDb(); // 기록 게시판에 댓글을 직접 하나 넣어 둬도(켰다 끈 경우) 줄은 안 나가요
    const row = rows[0]!;
    getDb().comments.push({ id: "c-off", post_id: row.id, author_id: PEOPLE.owner, guest_name: null, parent_id: null, body: "끄기 전 댓글", created_at: new Date().toISOString(), updated_at: new Date().toISOString(), deleted_at: null, deleted_by: null });
    expect(ok(await door.list_comments(row.id))).toEqual([]);
    expect(getDb().comments.some((c) => c.id === "c-off")).toBe(true); // 지워지지는 않아요(D4 11장 4번)
  });
});

describe("연관 포스트 (D3 5-4 · D7 E15 · G5 · G7)", () => {
  it("읽을 수 있는 사람에게만 줄이 보여요 — 손님에게 멤버 공개 글은 빠져요", async () => {
    const guest = ok(await door.get_post("p-일기-all")).related.map((r) => r.id);
    expect(guest).not.toContain("p-일기-member");
    expect(guest).toContain("p-diary-extra-1");
    as("member2");
    const mem = ok(await door.get_post("p-일기-all")).related.map((r) => r.id);
    expect(mem).toEqual(["p-diary-extra-1", "p-일기-member", "p-diary-extra-2", "p-diary-extra-4"]); // 정한 차례 그대로
  });

  it("못 읽는 글 · 없는 글을 묶으면 거절 · 읽을 수 있는 글은 차례대로 묶여요 · 자기 자신은 빠져요", async () => {
    as("member2");
    expect(await door.post_create(BOARDS.diary, base({ related: ["p-일기-private"] }))).toMatchObject({ error: "invalid", fields: ["related"] });
    expect(await door.post_create(BOARDS.diary, base({ related: ["없는-글"] }))).toMatchObject({ error: "invalid", fields: ["related"] });
    const { id } = ok(await door.post_create(BOARDS.diary, base({ related: ["p-diary-extra-3", "p-일기-all"] })));
    expect(ok(await door.get_post(id)).related.map((r) => r.id)).toEqual(["p-diary-extra-3", "p-일기-all"]);
    ok(await door.post_update(id, { title: "새 글", vis: "all", body: "x", posting: { related: [id, "p-일기-all"] } }));
    expect(ok(await door.get_post(id)).related.map((r) => r.id)).toEqual(["p-일기-all"]);
  });

  it("양쪽(2026-12-19): 묶인 글에도 보이고 · 어느 쪽에서 빼도 양쪽에서 빠지고 · 고치는 사람이 못 읽는 글이 묶어 둔 줄은 남아요", async () => {
    as("member1");
    expect(ok(await door.get_post("p-diary-extra-1")).related.map((r) => r.id)).toEqual(["p-일기-all"]); // 묶어 둔 쪽이 보여요
    as("member2");
    const { id: a } = ok(await door.post_create(BOARDS.diary, base({ related: ["p-일기-all"] })));
    const { id: hid } = ok(await door.post_create(BOARDS.diary, { ...base({ related: ["p-일기-all"] }), vis: "private" }));
    as("member1");
    const mine = ok(await door.get_post("p-일기-all")).related.map((r) => r.id);
    expect(mine.at(-1)).toBe(a); // 내가 묶은 글 다음에 나를 묶어 둔 글
    expect(mine).not.toContain(hid); // 남의 비공개 글은 안 보여요
    ok(await door.post_update("p-일기-all", { title: "고친 글", vis: "all", body: "x", posting: { related: mine.filter((x) => x !== a) } }));
    as("member2");
    expect(ok(await door.get_post(a)).related.map((r) => r.id)).toEqual([]); // 상대 쪽에서도 빠짐
    expect(ok(await door.get_post(hid)).related.map((r) => r.id)).toEqual(["p-일기-all"]); // 못 읽던 줄은 그대로
  });

  it(`묶인 글이 ${RELATED_MAX}개를 넘은 글도 그대로 고칠 수 있어요(새로 늘리는 것만 막힘)`, async () => {
    as("owner"); // p-diary-extra-1을 쓴 사람
    const others = getDb().posts.filter((p) => p.kind === "posting" && p.deleted_at === null && p.board_id === BOARDS.diary && p.id !== "p-diary-extra-1").map((p) => p.id);
    for (const o of others) getDb().post_links.push({ a: o, b: "p-diary-extra-1", kind: "related", ord: 0 });
    const now = ok(await door.get_post("p-diary-extra-1")).related.map((r) => r.id);
    expect(now.length).toBeGreaterThan(RELATED_MAX);
    ok(await door.post_update("p-diary-extra-1", { title: "가을 기록 1", vis: "all", body: "x", posting: { related: now } }));
    expect(ok(await door.get_post("p-diary-extra-1")).related.map((r) => r.id)).toEqual(now);
    expect(await door.post_create(BOARDS.diary, base({ related: now }))).toMatchObject({ error: "invalid", fields: ["related"] });
  });

  it(`${RELATED_MAX}개를 넘게 묶으면 거절`, async () => {
    as("owner");
    const many = getDb().posts.filter((p) => p.kind === "posting" && p.deleted_at === null && p.board_id === BOARDS.diary).map((p) => p.id);
    expect(many.length).toBeGreaterThan(RELATED_MAX);
    expect(await door.post_create(BOARDS.diary, base({ related: many }))).toMatchObject({ error: "invalid", fields: ["related"] });
  });

  it("찾는 창: 손님 쪽은 못 열고 · 내가 읽을 수 있는 포스팅 글만 · 제목으로만", async () => {
    for (const who of ["guest", "pending", "world"] as const) {
      as(who);
      expect((await door.find_posts({ q: "글" })).ok).toBe(false);
    }
    as("member2");
    const hits = ok(await door.find_posts({ q: "비공개" }));
    expect(hits.map((h) => h.id)).not.toContain("p-일기-private"); // 멤버1의 비공개 글
    expect(ok(await door.find_posts({ q: "" })).every((h) => !h.title.includes("CANARY") || !/비공개/.test(h.title))).toBe(true);
    expect(ok(await door.find_posts({ q: "은행잎" }))).toEqual([]); // 본문 말은 안 걸림
    expect(ok(await door.find_posts({ q: "사진" })).every((h) => getDb().posts.find((p) => p.id === h.id)?.kind === "posting")).toBe(true); // 앨범 글은 안 나와요
    expect(ok(await door.find_posts({ ids: ["p-일기-private", "p-일기-all"] })).map((h) => h.id)).toEqual(["p-일기-all"]);
  });

  it("영구 삭제하면 그 글로 이어진 연결도 지워져요", async () => {
    as("owner");
    ok(await door.post_trash(["p-diary-extra-1"]));
    ok(await door.trash_purge(["p-diary-extra-1"]));
    expect(getDb().post_links.some((l) => l.a === "p-diary-extra-1" || l.b === "p-diary-extra-1")).toBe(false);
  });
});

describe("댓글 (D2 4-3 · D4 4-1 · D7 F)", () => {
  it("내 댓글만 고쳐요 — 주인도 남의 댓글은 못 고치고, 손님 댓글은 아무도 못 고쳐요", async () => {
    as("member2");
    ok(await door.comment_update("c-1", { body: "고친 댓글" }));
    const c1 = ok(await door.list_comments("p-일기-all")).find((c) => c.id === "c-1")!;
    expect(c1).toMatchObject({ body: "고친 댓글", edited: true });
    as("owner");
    expect((await door.comment_update("c-1", { body: "주인이 고침" })).ok).toBe(false);
    expect((await door.comment_update("c-2", { body: "손님 댓글 고침" })).ok).toBe(false);
    as("guest");
    expect((await door.comment_update("c-2", { body: "손님이 고침" })).ok).toBe(false);
    as("member2");
    expect(await door.comment_update("c-1", { body: "   " })).toMatchObject({ error: "invalid" });
  });

  it("못 읽는 글의 댓글은 고치기도 없는 것처럼", async () => {
    as("member2");
    expect(await door.comment_update("c-7", { body: "x" })).toMatchObject({ error: "notfound" }); // 멤버1의 비공개 글
  });

  it("사진: 손님 쪽은 못 붙이고 · 글이 허용하지 않으면 못 붙이고 · 남의 사진은 거절 · 붙인 사진은 그 글의 것", async () => {
    as("member2");
    const theirs = await upload();
    as("member1");
    const mine = await upload();
    expect(await door.comment_create("p-일기-all", { body: "사진", photo: theirs })).toMatchObject({ error: "invalid", fields: ["image"] });
    const { id } = ok(await door.comment_create("p-일기-all", { body: "사진", photo: mine }));
    expect(ok(await door.list_comments("p-일기-all")).find((c) => c.id === id)?.photo).toEqual(mine);
    expect(getDb().files.find((f) => "file" in mine && f.id === mine.file)).toMatchObject({ state: "post", post_id: "p-일기-all" });

    const { id: noPhotos } = ok(await door.post_create(BOARDS.diary, base({ settings: { ...POSTING_DEFAULTS, comments: { on: true, photos: false } } })));
    const again = await upload();
    expect(await door.comment_create(noPhotos, { body: "사진", photo: again })).toMatchObject({ error: "forbidden" });
    as("guest");
    expect(await door.comment_create("p-일기-all", { body: "사진", guest_name: "나그네", photo: mine })).toMatchObject({ error: "forbidden" });
  });

  it("글의 댓글 받기가 꺼져 있으면 못 써요 · 달린 댓글은 보여요", async () => {
    as("member1");
    const { id } = ok(await door.post_create(BOARDS.diary, base({})));
    ok(await door.comment_create(id, { body: "켜져 있을 때" }));
    ok(await door.post_update(id, { title: "새 글", vis: "all", body: "x", posting: { settings: { ...POSTING_DEFAULTS, comments: { on: false, photos: false } } } }));
    expect((await door.comment_create(id, { body: "꺼진 뒤" })).ok).toBe(false);
    expect(ok(await door.list_comments(id)).map((c) => c.body)).toEqual(["켜져 있을 때"]);
  });

  it("손님 이름: 멤버 닉네임과 닮은 이름(빈칸 · 안 보이는 글자 · 대소문자)도 막아요 · 이름은 정리해서 저장", async () => {
    for (const name of ["밤송이", "밤 송이", "밤​송이", " 솔방울 ", "도토리‮"]) {
      expect(await door.comment_create("p-일기-all", { body: "안녕", guest_name: name }), name).toMatchObject({ error: "invalid", fields: ["guest_name_taken"] });
    }
    ok(await door.comment_create("p-일기-all", { body: "안녕", guest_name: "  지나가던​ 사람 " }));
    expect(getDb().comments.at(-1)?.guest_name).toBe("지나가던 사람");
  });

  it("답글의 답글은 같은 댓글 아래 한 칸으로(REPLY_DEPTH)", async () => {
    as("member2");
    const { id } = ok(await door.comment_create("p-일기-all", { body: "답글의 답글", parent_id: "c-4" }));
    expect(getDb().comments.find((c) => c.id === id)?.parent_id).toBe("c-1");
  });
});

describe("쓰던 글에 글 설정도 남아요 (D4 3-4)", () => {
  it("설정 · 대표 이미지 · 연관 포스트가 쓰던 글에 같이 남고, 남의 사진은 쓰던 글에도 못 넣어요", async () => {
    as("member2");
    const theirs = await upload();
    as("member1");
    const mine = await upload();
    const posting = { settings: { ...POSTING_DEFAULTS, frame: false }, cover: { img: mine, pc: crop, mob: crop }, related: ["p-일기-all", "p-일기-private"] };
    ok(await door.draft_save(BOARDS.diary, null, { title: "쓰는 중", posting }));
    const d = ok(await door.draft_get(BOARDS.diary, null))!;
    expect(d.data.posting).toMatchObject({ settings: { frame: false }, cover: { img: mine }, related: ["p-일기-all", "p-일기-private"] });
    expect(getDb().files.find((f) => "file" in mine && f.id === mine.file)?.state).toBe("draft");
    expect(await door.draft_save(BOARDS.diary, null, { title: "쓰는 중", posting: { ...posting, cover: { img: theirs, pc: crop, mob: crop } } })).toMatchObject({ error: "invalid", fields: ["image"] });
  });

  it("쓰던 글의 연관 포스트에서 못 읽는 글은 쓰는 중에는 조용히 빠져요", async () => {
    as("member2");
    ok(await door.draft_save(BOARDS.diary, null, { title: "쓰는 중", posting: { related: ["p-일기-private", "p-일기-all"] } }));
    expect(ok(await door.draft_get(BOARDS.diary, null))?.data.posting?.related).toEqual(["p-일기-all"]);
  });
});

describe("게시판 목록 모양 (D5 15장 C)", () => {
  it("게시판에 목록 모양이 실려 와요", async () => {
    expect(ok(await door.get_board(BOARDS.diary)).list_theme).toBe("list");
    expect(ok(await door.get_board(BOARDS.hidden)).list_theme).toBe("thumb");
  });
});
