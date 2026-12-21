import { beforeEach, describe, expect, it } from "vitest";
import * as door from "@/lib/data/fake";
import { PEOPLE } from "@/lib/data/fake/seed";
import { _resetAllForTests, clearPasses, getDb, setSession } from "@/lib/data/fake/store";
import { RICH_MEDIA_MAX } from "@/lib/config/limits";
import { readBody } from "@/lib/data/posting";
import { readCard } from "@/lib/data/card";
import { blocksToDoc, docToBlocks } from "@/lib/richtext/convert";
import { normalizeBlocks, videoRefs, type Blocks } from "@/lib/richtext/blocks";
import type { Result } from "@/lib/data/types";

/**
 * 포스팅 본문의 영상 파일 줄(확정 2026-12-03 — "1번만": 포스팅형 본문에만 · 앨범형 · 프로필 · 메모 · 투두는 아님).
 * 영상 줄은 올린 mp4 · webm만 · 한 글에 RICH_MEDIA_MAX.files개 · 그림 칸 / 영상 줄 섞기 거절 · 남의 영상 거절(X1-15) ·
 * 글에 붙으면 그 글을 읽는 사람만 봐요.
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
function mp4Bytes(): Uint8Array {
  const b = new Uint8Array(64);
  b.set([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]);
  return b;
}
function pngBytes(): Uint8Array {
  const b = new Uint8Array(64);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(b.buffer).setUint32(16, 8);
  new DataView(b.buffer).setUint32(20, 8);
  return b;
}
async function put(bytes: Uint8Array, type: string, kind?: "video") {
  const t = ok(await door.upload_begin({ name: kind ? "영상.mp4" : "그림.png", type, bytes: bytes.length, kind }));
  ok(await door.put_file(t.put_url, new Blob([bytes as BlobPart], { type })));
  const fin = ok(await door.upload_finish(t.upload_id));
  return "file" in fin.ref ? fin.ref.file : "";
}
const body = (...blocks: unknown[]) => ({ v: 1, blocks: [{ t: "p", c: [{ text: "본문" }] }, ...blocks] });
const DIARY = "b-diary"; // 포스팅 · 누구나

beforeEach(() => {
  _resetAllForTests();
  as("guest");
});

describe("서식 글 다듬기", () => {
  it("영상 줄은 { video: true }로 다듬을 때만 남고(포스팅 본문) · 그 밖에서는 빠져요", () => {
    const raw = body({ t: "video", file: "f-abc" });
    expect(videoRefs(normalizeBlocks(raw, "full", { video: true })!)).toEqual([{ file: "f-abc" }]);
    expect(videoRefs(normalizeBlocks(raw, "full")!)).toEqual([]);
    expect(videoRefs(normalizeBlocks(raw, "bold", { video: true })!)).toEqual([]);
    // 프로필 소개 글(full이지만 영상 없음)
    const card = readCard({ intro: [{ t: "text", body: raw }] });
    const intro = card.intro[0];
    expect(intro?.t === "text" ? videoRefs(intro.body) : ["x"]).toEqual([]);
    // 포스팅 본문 읽기는 받아요
    expect(videoRefs(readBody({ body: raw })!)).toEqual([{ file: "f-abc" }]);
  });

  it("영상 줄은 올린 파일 번호만 · 한 글에 끝까지 · 편집기 왕복이 같아요", () => {
    const many = body(...Array.from({ length: RICH_MEDIA_MAX.files + 2 }, (_, i) => ({ t: "video", file: `f-v${i}` })), { t: "video", file: "../x" }, { t: "video", album_post: "p-1" });
    const b = normalizeBlocks(many, "full", { video: true })!;
    expect(videoRefs(b)).toHaveLength(RICH_MEDIA_MAX.files);
    const one = normalizeBlocks(body({ t: "video", file: "f-v1" }), "full", { video: true }) as Blocks;
    expect(docToBlocks(blocksToDoc(one, "full", { video: true }), "full", { video: true })).toEqual(one);
    // 영상을 모르는 편집기(프로필)는 영상 줄을 버려요
    expect(videoRefs(docToBlocks(blocksToDoc(one, "full", { video: true }), "full"))).toEqual([]);
  });
});

describe("글 올리기 · 고치기 · 쓰던 글(포스팅형)", () => {
  it("내가 올린 영상은 본문에 붙고 · 글을 읽는 사람만 봐요(멤버 공개 글 → 손님은 못 봄)", async () => {
    as("member1");
    const vid = await put(mp4Bytes(), "video/mp4", "video");
    const { id } = ok(await door.post_create(DIARY, { title: "영상 글", vis: "member", tags: [], blocks: body({ t: "video", file: vid }) }));
    expect(getDb().files.find((f) => f.id === vid)).toMatchObject({ state: "post", post_id: id });
    const got = ok(await door.get_post(id));
    expect(videoRefs(readBody(got.data)!)).toEqual([{ file: vid }]);
    expect((await door.file_url({ file: vid })).ok).toBe(true);
    as("guest");
    expect((await door.file_url({ file: vid })).ok).toBe(false);
  });

  it("그림을 영상 줄에 · 영상을 사진 줄에 넣으면 거절 · 남이 올린 영상도 거절", async () => {
    as("member2");
    const theirs = await put(mp4Bytes(), "video/mp4", "video");
    as("member1");
    const img = await put(pngBytes(), "image/png");
    const vid = await put(mp4Bytes(), "video/mp4", "video");
    for (const b of [body({ t: "video", file: img }), body({ t: "img", img: { file: vid } }), body({ t: "video", file: theirs })]) {
      expect(await door.post_create(DIARY, { title: "x", vis: "all", tags: [], blocks: b })).toMatchObject({ ok: false, error: "invalid" });
    }
  });

  it("쓰던 글에도 영상 줄이 남고 · 남의 영상은 거절해요", async () => {
    as("member2");
    const theirs = await put(mp4Bytes(), "video/mp4", "video");
    as("member1");
    const vid = await put(mp4Bytes(), "video/mp4", "video");
    ok(await door.draft_save(DIARY, null, { title: "쓰는 중", body: "", tags: [], vis: "all", blocks: body({ t: "video", file: vid }) }));
    const d = ok(await door.draft_get(DIARY, null));
    expect(videoRefs(d!.data.blocks!)).toEqual([{ file: vid }]);
    expect(getDb().files.find((f) => f.id === vid)?.state).toBe("draft");
    expect(await door.draft_save(DIARY, null, { title: "쓰는 중", body: "", tags: [], vis: "all", blocks: body({ t: "video", file: theirs }) })).toMatchObject({ ok: false });
  });
});
