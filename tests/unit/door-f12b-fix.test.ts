import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as door from "@/lib/data/fake";
import { PEOPLE } from "@/lib/data/fake/seed";
import { SEED_PAIR } from "@/lib/data/fake/seedPairs";
import { _resetAllForTests, clearPasses, getDb, setSession } from "@/lib/data/fake/store";
import { LOCAL_KEYS } from "@/lib/config/keys";
import { PAIR_FRAME_LIMITS, UPLOAD_MAX } from "@/lib/config/limits";
import { checkPair, pairRefs, pairVideos, readPair } from "@/lib/data/pair";
import { readChat, readRpg, statColor, RPG_STAT_COLORS } from "@/lib/data/pairFrames2";
import { clearPersonalStorage } from "@/lib/data/session";
import { videoInfo, videoMimeOf } from "@/lib/media/sniff";
import { baseOf, dropBase, holdBase, pairBaseId } from "@/lib/shell/editBase";
import type { Result } from "@/lib/data/types";

/**
 * F12 ② 고침(2026-12-03):
 * 스토어 미디어 · RPG 그림 · 메신저 사진 · 동영상 칸은 "이 틀에 넣은 것만" · RPG 막대 색은 줄마다 · 메신저 바깥 배경 ·
 * 메신저 영상(mp4 · webm · 30MB · 1분 — 영상 칸에는 영상 파일만, 그림 칸에는 그림 파일만) · [되돌리기]의 기준 = 마지막 [완료].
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
const PINE = SEED_PAIR.extras[2]; // 솔방울(주인) · 메신저 대화형
const pairOf = (id: string) => readPair(getDb().posts.find((p) => p.id === id)!.data);

function mp4Bytes(): Uint8Array {
  const b = new Uint8Array(64);
  b.set([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]); // ....ftypisom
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
  return door.upload_finish(t.upload_id);
}

beforeEach(() => {
  _resetAllForTests();
  as("guest");
});

describe("읽기 · 검사", () => {
  it("RPG: 막대 색은 줄마다(색 코드만 · 비면 줄 차례의 시안 색) · 그림 탭은 이 틀의 그림만(끝까지)", () => {
    const r = readRpg(
      { chars: { A: { stats: [{ k: "힘", v: 1, max: 2, c: "#FF0000" }, { k: "지혜", v: 1, max: 2, c: "red;x" }] } }, arts: Array.from({ length: PAIR_FRAME_LIMITS.arts + 3 }, (_, i) => ({ img: { file: `f${i}` } })) },
      ["A"],
    );
    expect(r.chars.A!.stats.map((s) => s.c)).toEqual(["#ff0000", ""]);
    expect(statColor(r.chars.A!.stats[0]!, 0)).toBe("#ff0000");
    expect(statColor(r.chars.A!.stats[1]!, 1)).toBe(RPG_STAT_COLORS[1]);
    expect(r.arts).toHaveLength(PAIR_FRAME_LIMITS.arts);
    expect(readRpg({}, ["A"]).arts).toEqual([]);
  });

  it("메신저: 바깥 배경은 처음엔 단색 · 영상 표시는 true일 때만 · 바깥 배경 모양이 틀리면 거절", () => {
    const c = readChat({ page: { mode: "photo", color: "#123456", img: { img: { file: "x" } } }, pics: [{ img: { file: "a" }, video: true }, { img: { file: "b" }, video: "yes" }] }, ["A"]);
    expect(c.page).toMatchObject({ mode: "photo", color: "#123456" });
    expect(c.pics.map((p) => p.video)).toEqual([true, false]);
    expect(readChat({}, ["A"]).page).toMatchObject({ mode: "color", img: null });
    const p = pairOf(PINE);
    expect(checkPair({ ...p, by_frame: { chat: { page: { mode: "video" } } } } as never, true)).toMatchObject({ ok: false, field: "chat" });
    expect(checkPair({ ...p, by_frame: { rpg: { chars: { A: { stats: [{ k: "힘", v: 1, max: 2, c: "url(x)" }] } } } } } as never, true)).toMatchObject({ ok: false, field: "rpg" });
  });

  it("RPG 그림 · 바깥 배경 · 영상도 붙일 수 있는지 보는 목록에 들어가요(X1-15) · 영상은 따로 셈", () => {
    const p = pairOf(PINE);
    const by = {
      ...p.by_frame,
      rpg: { ...p.by_frame.rpg!, arts: [{ img: { file: "art1" }, crops: {} }] },
      chat: { ...p.by_frame.chat!, page: { mode: "photo" as const, color: "#e9eaf0", img: { img: { file: "page1" }, crops: {} } }, pics: [{ img: { file: "vid1" }, crops: {}, video: true }] },
    };
    const refs = pairRefs({ ...p, by_frame: by }).map((r) => JSON.stringify(r));
    for (const f of ["art1", "page1", "vid1"]) expect(refs).toContain(JSON.stringify({ file: f }));
    expect(pairVideos({ ...p, by_frame: by })).toEqual([{ file: "vid1" }]);
  });
});

describe("영상 올리기(mp4 · webm · 30MB)", () => {
  it("영상 이름표 · 앞부분으로 형식을 봐요", () => {
    expect(videoMimeOf("", "a.MP4")).toBe("video/mp4");
    expect(videoMimeOf("video/webm", "a")).toBe("video/webm");
    expect(videoMimeOf("video/quicktime", "a.mov")).toBeNull();
    expect(videoInfo(mp4Bytes())).toBe("video/mp4");
    expect(videoInfo(new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0, 0, 0, 0, 0]))).toBe("video/webm");
    expect(videoInfo(pngBytes())).toBeNull();
  });

  it("받지 않는 형식 · 30MB 넘음은 거절 · 그림을 영상 이름표로 올리면 거절 · 진짜 mp4는 받아요", async () => {
    as("owner");
    expect(await door.upload_begin({ name: "a.mov", type: "video/quicktime", bytes: 10, kind: "video" })).toMatchObject({ ok: false, error: "invalid" });
    expect(await door.upload_begin({ name: "a.mp4", type: "video/mp4", bytes: UPLOAD_MAX.videoBytes + 1, kind: "video" })).toMatchObject({ ok: false, error: "blocked" });
    // 그림 칸은 30MB 영상 크기를 받지 않아요(그림은 20MB)
    expect(await door.upload_begin({ name: "a.png", type: "image/png", bytes: UPLOAD_MAX.videoBytes, kind: "image" })).toMatchObject({ ok: false, error: "blocked" });
    expect((await put(pngBytes(), "video/mp4", "video")).ok).toBe(false);
    const v = ok(await put(mp4Bytes(), "video/mp4", "video"));
    expect(v.type).toBe("video/mp4");
  });

  it("영상 칸에는 영상 파일만 · 그림 칸에는 그림 파일만 붙어요", async () => {
    as("owner");
    const video = ok(await put(mp4Bytes(), "video/mp4", "video"));
    const image = ok(await put(pngBytes(), "image/png"));
    const p = pairOf(PINE);
    const chat = p.by_frame.chat!;
    const withPics = (pics: { img: unknown; crops: object; video: boolean }[]) => ({ ...p, by_frame: { ...p.by_frame, chat: { ...chat, pics } } }) as never;
    // 그림 파일을 영상이라고 → 거절
    expect(await door.pair_update(PINE, { pair: withPics([{ img: image.ref, crops: {}, video: true }]) })).toMatchObject({ ok: false, error: "invalid" });
    // 영상 파일을 그림 칸에(영상 표시 없이) → 거절
    expect(await door.pair_update(PINE, { pair: withPics([{ img: video.ref, crops: {}, video: false }]) })).toMatchObject({ ok: false, error: "invalid" });
    // 영상 파일을 스토어 미디어에 → 거절
    expect(await door.pair_update(PINE, { pair: { ...p, by_frame: { ...p.by_frame, store: { ...p.by_frame.store!, media: [{ img: video.ref, crops: {} }] } } } })).toMatchObject({ ok: false, error: "invalid" });
    // 영상은 앨범 글을 가리킬 수 없어요
    expect(await door.pair_update(PINE, { pair: withPics([{ img: { album_post: "p-album-1" }, crops: {}, video: true }]) })).toMatchObject({ ok: false, error: "invalid" });
    // 맞게 넣으면 붙어요
    ok(await door.pair_update(PINE, { pair: withPics([{ img: video.ref, crops: {}, video: true }, { img: image.ref, crops: {}, video: false }]) }));
    expect(pairOf(PINE).by_frame.chat!.pics.map((x) => x.video)).toEqual([true, false]);
  });

  it("영상 올리기도 그림과 같은 문(file.upload) — 손님 · 승인 대기 · 세계 전용 멤버는 못 올려요(접근 표)", async () => {
    for (const who of ["guest", "pending", "world"] as const) {
      as(who);
      const r = await door.upload_begin({ name: "a.mp4", type: "video/mp4", bytes: 64, kind: "video" });
      expect(r.ok, who).toBe(false);
    }
    for (const who of ["member2", "co", "owner"] as const) {
      as(who);
      expect((await door.upload_begin({ name: "a.mp4", type: "video/mp4", bytes: 64, kind: "video" })).ok, who).toBe(true);
    }
  });

  it("남이 올린 영상은 끼워 넣을 수 없어요(X1-15)", async () => {
    as("member2");
    const theirs = ok(await put(mp4Bytes(), "video/mp4", "video"));
    as("owner");
    const p = pairOf(PINE);
    expect(
      await door.pair_update(PINE, { pair: { ...p, by_frame: { ...p.by_frame, chat: { ...p.by_frame.chat!, pics: [{ img: theirs.ref, crops: {}, video: true }] } } } }),
    ).toMatchObject({ ok: false, error: "invalid" });
  });
});

describe("[되돌리기]의 기준(마지막 [완료])", () => {
  const store = new Map<string, string>();
  const fake = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
  beforeEach(() => {
    store.clear();
    (globalThis as { window?: unknown }).window = { sessionStorage: fake, localStorage: fake };
  });
  afterEach(() => {
    delete (globalThis as { window?: unknown }).window;
  });

  it("편집을 시작할 때 붙잡고 · 이미 있으면 그대로 · [완료]로 놓으면 다음 편집이 새 기준", () => {
    const id = pairBaseId("p1");
    holdBase(id, { title: "처음" });
    holdBase(id, { title: "중간" }); // 바로 편집 ↔ 페어틀을 오가도 같은 기준
    expect(baseOf<{ title: string }>(id)?.title).toBe("처음");
    dropBase(id);
    expect(baseOf(id)).toBeNull();
    holdBase(id, { title: "완료한 뒤" });
    expect(baseOf<{ title: string }>(id)?.title).toBe("완료한 뒤");
  });

  it("로그아웃하면 기기에 붙잡아 둔 기준도 지워요(남의 글 내용)", () => {
    expect(LOCAL_KEYS.editBase.personal).toBe(true);
    holdBase(pairBaseId("p1"), { title: "비밀" });
    clearPersonalStorage();
    expect(baseOf(pairBaseId("p1"))).toBeNull();
  });
});
