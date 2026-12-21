import { beforeEach, describe, expect, it } from "vitest";
import * as door from "@/lib/data/fake";
import { BOARDS, FAKE_POST_PASSWORD, PEOPLE } from "@/lib/data/fake/seed";
import { _resetAllForTests, clearPasses, getDb, setSession } from "@/lib/data/fake/store";
import type { Result } from "@/lib/data/types";
import { UPLOAD_MAX } from "@/lib/config/limits";
import type { Blocks } from "@/lib/richtext/blocks";

/**
 * F4 — 그림 올리기 · 앨범에서 고르기 · 붙이기 규칙(X1-15) · 서식 글 저장.
 * D8 3장 · 17장 S7 · S8 · S17 · S18의 "화면 쪽에서 볼 수 있는" 절반이에요. 진짜(서버 · 저장소)는 백엔드에서 다시.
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

/** 머리만 진짜인 작은 PNG(가로 w · 세로 h) */
function pngBytes(w: number, h: number): Uint8Array {
  const b = new Uint8Array(64);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(b.buffer).setUint32(16, w);
  new DataView(b.buffer).setUint32(20, h);
  return b;
}
const blobOf = (bytes: Uint8Array, type: string) => new Blob([bytes as BlobPart], { type });

/** 한 장 올리기(세 걸음) */
async function upload(bytes: Uint8Array, type = "image/png") {
  const t = await door.upload_begin({ name: "그림.png", type, bytes: bytes.length });
  if (!t.ok) return t;
  const put = await door.put_file(t.data.put_url, blobOf(bytes, type));
  if (!put.ok) return put;
  return door.upload_finish(t.data.upload_id);
}

const body = (...blocks: Blocks["blocks"]): Blocks => ({ v: 1, blocks });

beforeEach(() => {
  _resetAllForTests();
  as("guest");
});

describe("올리기 세 걸음 (D8 3-2)", () => {
  it("멤버가 올리면 진짜 내용으로 형식 · 크기를 읽고, 아직 아무 데도 안 붙은 사진이 돼요", async () => {
    as("member1");
    const done = ok(await upload(pngBytes(640, 480)));
    expect(done).toMatchObject({ w: 640, h: 480, type: "image/png" });
    const f = getDb().files.find((x) => "file" in done.ref && x.id === done.ref.file);
    expect(f).toMatchObject({ state: "temp", owner_id: PEOPLE.member1, post_id: null });
  });

  it("손님 · 승인 대기 · 세계 전용 멤버는 올릴 자리를 못 받아요", async () => {
    for (const who of ["guest", "pending", "world"] as const) {
      as(who);
      const r = await door.upload_begin({ name: "a.png", type: "image/png", bytes: 100 });
      expect(!r.ok && r.error, who).toBe("forbidden");
    }
  });

  it("받는 형식이 아니거나 너무 크면 올리기 전에 막아요(〈사진이 너무 커요〉)", async () => {
    as("member1");
    const svg = await door.upload_begin({ name: "a.svg", type: "image/svg+xml", bytes: 100 });
    expect(!svg.ok && svg.fields).toEqual(["type"]);
    const big = await door.upload_begin({ name: "a.jpg", type: "image/jpeg", bytes: UPLOAD_MAX.imageBytes + 1 });
    expect(!big.ok && big.reason).toBe("too_big");
  });

  it("이름표만 사진인 파일 · 이름표와 내용이 다른 파일은 확인에서 거절되고 줄이 사라져요(D8 S7)", async () => {
    as("member1");
    const text = new TextEncoder().encode("사진이 아니에요");
    const r1 = await upload(text, "image/png");
    expect(!r1.ok && r1.error).toBe("invalid");
    const r2 = await upload(pngBytes(10, 10), "image/jpeg"); // 내용은 PNG
    expect(!r2.ok && r2.error).toBe("invalid");
    expect(getDb().files.filter((f) => f.owner_id === PEOPLE.member1 && f.state !== "post")).toEqual([]);
  });

  it("알린 크기와 다른 파일은 못 올리고, 남의 올리기 주소로는 덮어쓰지 못해요(D8 S8)", async () => {
    as("member1");
    const t = ok(await door.upload_begin({ name: "a.png", type: "image/png", bytes: 64 }));
    const wrong = await door.put_file(t.put_url, blobOf(new Uint8Array(10), "image/png"));
    expect(!wrong.ok && wrong.error).toBe("invalid");
    as("member2");
    const other = await door.put_file(t.put_url, blobOf(pngBytes(1, 1), "image/png"));
    expect(!other.ok && other.error).toBe("notfound");
    expect((await door.upload_finish(t.upload_id)).ok).toBe(false);
  });
});

describe("누가 보나 — 아직 안 붙은 사진은 올린 본인만 (X1-15 · D8 S17)", () => {
  it("올린 본인만 주소를 받고, 주인 · 다른 멤버 · 손님은 없는 것처럼", async () => {
    as("member1");
    const { ref } = ok(await upload(pngBytes(20, 20)));
    expect((await door.file_url(ref)).ok).toBe(true);
    for (const who of ["owner", "co", "member2", "guest"] as const) {
      as(who);
      const r = await door.file_url(ref);
      expect(!r.ok && r.error, who).toBe("notfound");
    }
  });

  it("남이 올린 사진의 번호를 내 글에 끼워 넣으면 거절해요", async () => {
    as("member1");
    const { ref } = ok(await upload(pngBytes(20, 20)));
    as("member2");
    const r = await door.post_create(BOARDS.diary, { title: "가로채기", vis: "all", blocks: body({ t: "img", img: ref }) });
    expect(!r.ok && r.fields).toEqual(["image"]);
    const d = await door.draft_save(BOARDS.diary, null, { title: "가로채기", blocks: body({ t: "img", img: ref }) });
    expect(!d.ok && d.fields).toEqual(["image"]);
  });

  it("다른 글에 이미 붙은 사진도 내 글에 못 붙여요(앨범 사진은 앨범에서 고르기로만)", async () => {
    as("member1");
    const r = await door.post_create(BOARDS.diary, { title: "앨범 파일 직접", vis: "all", blocks: body({ t: "img", img: { file: "f-seed-1" } }) });
    expect(!r.ok && r.fields).toEqual(["image"]);
  });

  it("글에 붙이면 그 글을 읽을 수 있는 사람이 봐요 — 멤버 공개 글이면 손님은 빈칸", async () => {
    as("member1");
    const { ref } = ok(await upload(pngBytes(30, 30)));
    const { id } = ok(await door.post_create(BOARDS.diary, { title: "사진 글", vis: "member", blocks: body({ t: "p", c: [{ text: "글" }] }, { t: "img", img: ref }) }));
    expect(getDb().files.find((f) => "file" in ref && f.id === ref.file)).toMatchObject({ state: "post", post_id: id });
    as("member2");
    expect((await door.file_url(ref)).ok).toBe(true);
    as("guest");
    expect((await door.file_url(ref)).ok).toBe(false);
  });

  it("글을 영구 삭제하면 그 사진도 지워져요(D8 3-4)", async () => {
    as("member1");
    const { ref } = ok(await upload(pngBytes(30, 30)));
    const { id } = ok(await door.post_create(BOARDS.diary, { title: "지울 글", vis: "all", blocks: body({ t: "img", img: ref }) }));
    ok(await door.post_trash([id]));
    expect((await door.file_url(ref)).ok).toBe(false); // 휴지통에 있는 동안은 주소가 안 나가요
    ok(await door.trash_purge([id]));
    expect(getDb().files.some((f) => "file" in ref && f.id === ref.file)).toBe(false);
  });
});

describe("쓰던 글의 사진 (X1-15 · D8 S18)", () => {
  it("쓰던 글에 넣으면 '쓰던 글의 사진'이 되고, 올리면 그 글로, 버리면 같이 지워져요", async () => {
    as("member1");
    const a = ok(await upload(pngBytes(10, 10))).ref;
    const b = ok(await upload(pngBytes(11, 11))).ref;
    ok(await door.draft_save(BOARDS.diary, null, { title: "쓰는 중", blocks: body({ t: "img", img: a }, { t: "img", img: b }) }));
    const st = (r: typeof a) => getDb().files.find((f) => "file" in r && f.id === r.file)?.state;
    expect([st(a), st(b)]).toEqual(["draft", "draft"]);
    // 하나를 빼고 다시 저장하면 뺀 것은 다시 떠도는 사진으로
    ok(await door.draft_save(BOARDS.diary, null, { title: "쓰는 중", blocks: body({ t: "img", img: a }) }));
    expect([st(a), st(b)]).toEqual(["draft", "temp"]);
    as("owner");
    expect((await door.file_url(a)).ok).toBe(false); // 주인도 남의 쓰던 글의 사진은 못 봐요
    as("member1");
    ok(await door.draft_discard(BOARDS.diary, null));
    expect(st(a)).toBeUndefined();
  });

  it("쓰던 글의 사진을 넣은 채 올리면 그 글에 붙어요", async () => {
    as("member1");
    const a = ok(await upload(pngBytes(10, 10))).ref;
    ok(await door.draft_save(BOARDS.diary, null, { title: "쓰는 중", blocks: body({ t: "img", img: a }) }));
    const { id } = ok(await door.post_create(BOARDS.diary, { title: "올림", vis: "all", blocks: body({ t: "img", img: a }) }));
    expect(getDb().files.find((f) => "file" in a && f.id === a.file)).toMatchObject({ state: "post", post_id: id, draft_id: null });
    expect(getDb().drafts).toEqual([]);
  });
});

describe("앨범에서 고르기 — 내가 읽을 수 있는 앨범 사진만 (D4 3-11)", () => {
  it("손님 · 승인 대기 · 세계 전용 멤버에게는 0장(사진첩은 멤버부터)", async () => {
    for (const who of ["guest", "pending", "world"] as const) {
      as(who);
      expect(ok(await door.list_album_photos()).total, who).toBe(0);
    }
  });

  it("멤버2는 남의 비공개 · 안 푼 비밀번호 사진이 안 나오고, 풀면 나와요", async () => {
    as("member2");
    const ids = async () => {
      const all: string[] = [];
      for (let page = 1; page <= 3; page++) all.push(...ok(await door.list_album_photos({ page })).rows.map((r) => r.post_id));
      return all;
    };
    const before = await ids();
    expect(before).not.toContain("p-사진-private");
    expect(before).not.toContain("p-사진-pw");
    expect(before).toContain("p-사진-member");
    ok(await door.post_unlock("p-사진-pw", FAKE_POST_PASSWORD));
    expect(await ids()).toContain("p-사진-pw");
  });

  it("사진이 닿는 넓이를 같이 알려 줘요(사진첩은 멤버부터 = member · 비밀번호 글 = password)", async () => {
    as("owner");
    const rows: { post_id: string; reach: string }[] = [];
    for (let page = 1; page <= 3; page++) rows.push(...ok(await door.list_album_photos({ page })).rows);
    expect(rows.find((r) => r.post_id === "p-사진-all")?.reach).toBe("member");
    expect(rows.find((r) => r.post_id === "p-사진-private")?.reach).toBe("private");
  });

  it("앨범 글을 가리키는 그림은 그 글을 읽을 수 있을 때만 주소가 나와요", async () => {
    as("member1");
    expect((await door.file_url({ album_post: "p-사진-all" })).ok).toBe(true);
    const { id } = ok(await door.post_create(BOARDS.diary, { title: "앨범 사진 글", vis: "all", blocks: body({ t: "img", img: { album_post: "p-사진-all" } }) }));
    expect(id).toBeTruthy();
    as("guest");
    expect((await door.file_url({ album_post: "p-사진-all" })).ok).toBe(false); // 붙인 글이 전체 공개여도 사진은 빈칸
    as("member2");
    const r = await door.post_create(BOARDS.diary, { title: "남의 비공개 앨범", vis: "all", blocks: body({ t: "img", img: { album_post: "p-사진-private" } }) });
    expect(!r.ok && r.fields).toEqual(["image"]);
  });
});

describe("서식 글을 저장할 때 문이 다듬어요 (D5 7-1 · 9장 8번)", () => {
  it("모르는 조각은 글자만 · 위험한 링크는 떼고 · 글자는 글자로", async () => {
    as("member1");
    const raw = {
      v: 1,
      blocks: [
        { t: "p", c: [{ text: "<script>alert(1)</script>", href: "javascript:alert(1)", color: "red", size: 999 }] },
        { t: "table", rows: [{ c: [{ text: "표 안 글" }] }] },
        { t: "yt", id: "../../evil" },
      ],
    };
    const { id } = ok(await door.post_create(BOARDS.diary, { title: "다듬기", vis: "all", blocks: raw }));
    const saved = (getDb().posts.find((p) => p.id === id)!.data as { body: Blocks }).body;
    expect(saved.blocks).toEqual([
      { t: "p", c: [{ text: "<script>alert(1)</script>" }] },
      { t: "p", c: [{ text: "표 안 글" }] },
    ]);
    expect(getDb().posts.find((p) => p.id === id)!.search_text).toContain("표 안 글");
  });
});
