import { beforeEach, describe, expect, it } from "vitest";
import * as door from "@/lib/data/fake";
import { PEOPLE } from "@/lib/data/fake/seed";
import { SEED_PAIR } from "@/lib/data/fake/seedPairs";
import { _resetAllForTests, clearPasses, getDb, setSession } from "@/lib/data/fake/store";
import { PAIR_FRAME_LIMITS, PAIR_LIMITS } from "@/lib/config/limits";
import { checkPair, pairRefs, readPair } from "@/lib/data/pair";
import { normalizeByFrame, readStream, streamOf } from "@/lib/data/pairFrames";
import { crc32, makeZip, safeZipName } from "@/lib/media/zip";
import type { Result } from "@/lib/data/types";

/**
 * F12 ① — 페어틀에만 있는 칸(D5 7-5 · by_frame): 기본형 밝기 · 풀스크린형 배경 · 소개 두 줄 · 스트리밍풍 칩 · 소개 · 회차 · 명대사.
 * 틀을 바꿔도 남고 · 캐릭터를 빼면 그 사람의 명대사가 빠지고 · 그림은 "이 글의 것 또는 내가 올린 것"만(X1-15) · 모르는 틀의 칸은 받지 않아요.
 * 그리고 원본 한 번에 받기의 zip.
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
const OPEN = SEED_PAIR.open; // 밤송이 · 기본형
const ACORN = SEED_PAIR.extras[1]; // 도토리(공동 작성자) · 스트리밍풍
const pairOf = (id: string) => readPair(getDb().posts.find((p) => p.id === id)!.data);

function pngBytes(w: number, h: number): Uint8Array {
  const b = new Uint8Array(64);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(b.buffer).setUint32(16, w);
  new DataView(b.buffer).setUint32(20, h);
  return b;
}
async function upload() {
  const bytes = pngBytes(8, 8);
  const t = ok(await door.upload_begin({ name: "그림.png", type: "image/png", bytes: bytes.length }));
  ok(await door.put_file(t.put_url, new Blob([bytes as BlobPart], { type: "image/png" })));
  return ok(await door.upload_finish(t.upload_id));
}

beforeEach(() => {
  _resetAllForTests();
  as("guest");
});

describe("처음 모습(F12)", () => {
  it("처음 모습의 페어에는 메인 그림과 세 틀의 예시 칸이 있어요", () => {
    const p = pairOf(ACORN);
    expect(p.main?.img).toEqual({ file: expect.stringMatching(/^f-pair-/) });
    const s = streamOf(p.by_frame);
    expect(s.compat).toBe("궁합 98%");
    expect(s.eps).toHaveLength(2);
    expect(s.quotes.map((q) => q.who)).toEqual(["A", "B"]);
    expect(p.by_frame.poster?.lines[0]).toBeTruthy();
  });
});

describe("읽기 · 다듬기", () => {
  it("모르는 틀의 칸은 버려요(F12 ② 틀은 모양대로 다듬어요 — door-f12b) · 없는 캐릭터의 명대사는 빠져요", () => {
    const b = normalizeByFrame({ store: { x: { file: "남의것" } }, zzz: {}, stream: { quotes: [{ who: "A", t: "가" }, { who: "E", t: "나" }, { who: "Q", t: "다" }] } }, ["A", "B"]);
    expect(Object.keys(b).sort()).toEqual(["store", "stream"]);
    expect(JSON.stringify(b.store)).not.toContain("남의것");
    expect(b.stream?.quotes).toEqual([{ who: "A", t: "가" }]);
  });

  it("틀린 그림 가리키기 · 긴 글자 · 넘치는 줄은 읽을 때 잘라 담아요(처음 값으로)", () => {
    const s = readStream({ label: 3, eps: Array.from({ length: PAIR_FRAME_LIMITS.eps + 5 }, () => ({ img: { img: { file: "a", album_post: "b" } }, t: "x".repeat(PAIR_LIMITS.field + 9) })) });
    expect(s.label).toBe("PAIR ORIGINAL");
    expect(s.eps).toHaveLength(PAIR_FRAME_LIMITS.eps);
    expect(s.eps[0]!.img).toBeNull();
    expect(s.eps[0]!.t).toHaveLength(PAIR_LIMITS.field);
  });

  it("검사(올리기 · 고치기)는 끝을 넘으면 거절해요", () => {
    const p = pairOf(OPEN);
    const long = "x".repeat(PAIR_LIMITS.field + 1);
    expect(checkPair({ ...p, by_frame: { poster: { lines: [long, ""] } } }, true)).toMatchObject({ ok: false, field: "poster" });
    expect(checkPair({ ...p, by_frame: { stream: { quotes: [{ who: "Z", t: "x" }] } } }, true)).toMatchObject({ ok: false, field: "stream" });
    expect(checkPair({ ...p, by_frame: { stream: { eps: Array.from({ length: PAIR_FRAME_LIMITS.eps + 1 }, () => ({ t: "" })) } } }, true)).toMatchObject({ ok: false, field: "stream" });
    expect(checkPair({ ...p, by_frame: [] }, true)).toMatchObject({ ok: false, field: "by_frame" });
    expect(checkPair(p, true).ok).toBe(true);
  });

  it("틀에만 있는 칸의 그림도 붙일 수 있는지 보는 목록에 들어가요(X1-15)", () => {
    const p = pairOf(ACORN);
    const keys = pairRefs(p).map((r) => JSON.stringify(r));
    expect(keys).toContain(JSON.stringify(p.by_frame.poster!.bg!.img));
    expect(keys).toContain(JSON.stringify(p.by_frame.stream!.eps[0]!.img!.img));
  });
});

describe("고치기(pair_update — 쓴 사람만)", () => {
  it("틀에만 있는 칸은 저장되고 · 틀을 바꿔도 남아요(00 문서 13장 8번)", async () => {
    as("member1");
    const p = pairOf(OPEN);
    ok(await door.pair_update(OPEN, { pair: { ...p, frame: "poster", by_frame: { ...p.by_frame, poster: { bg: p.by_frame.poster!.bg, lines: ["첫 줄", "둘째 줄"] } } } }));
    ok(await door.pair_update(OPEN, { pair: { ...pairOf(OPEN), frame: "stream" } }));
    const after = pairOf(OPEN);
    expect(after.frame).toBe("stream");
    expect(after.by_frame.poster?.lines).toEqual(["첫 줄", "둘째 줄"]);
  });

  it("남이 올린 그림을 배경 · 회차 그림에 끼워 넣으면 거절 · 내가 올린 것은 그 페어에 붙어요", async () => {
    as("member2");
    const theirs = await upload();
    as("member1");
    const p = pairOf(OPEN);
    const steal = { ...p, by_frame: { ...p.by_frame, poster: { bg: { img: theirs.ref, crops: {} }, lines: ["", ""] as [string, string] } } };
    expect(await door.pair_update(OPEN, { pair: steal })).toMatchObject({ ok: false, error: "invalid" });
    const s = streamOf(p.by_frame);
    const steal2 = { ...p, by_frame: { ...p.by_frame, stream: { ...s, eps: [{ img: { img: theirs.ref, crops: {} }, t: "", d: "" }] } } };
    expect(await door.pair_update(OPEN, { pair: steal2 })).toMatchObject({ ok: false, error: "invalid" });
    const mine = await upload();
    ok(await door.pair_update(OPEN, { pair: { ...p, by_frame: { ...p.by_frame, stream: { ...s, eps: [{ img: { img: mine.ref, crops: {} }, t: "새 회차", d: "" }] } } } }));
    const id = "file" in mine.ref ? mine.ref.file : "";
    expect(getDb().files.find((f) => f.id === id)).toMatchObject({ state: "post", post_id: OPEN });
  });

  it("쓴 사람이 아니면 주인 · 공동 작성자도 틀 칸을 못 고쳐요 · 손님 쪽은 없는 것처럼", async () => {
    const p = pairOf(ACORN);
    for (const who of ["owner", "member1", "member2"] as const) {
      as(who);
      expect((await door.pair_update(ACORN, { pair: { ...p, by_frame: {} } })).ok).toBe(false);
    }
    as("guest");
    expect((await door.pair_update(ACORN, { pair: p })).ok).toBe(false);
  });
});

describe("원본 한 번에 받기(zip)", () => {
  it("zip 모양: 머리 · 파일 수 · crc · 한글 이름(UTF-8 표시)", () => {
    const a = new TextEncoder().encode("hello");
    const z = makeZip([
      { name: "01 메인.png", data: a },
      { name: "01 메인.png", data: new Uint8Array([1, 2, 3]) },
    ]);
    const v = new DataView(z.buffer);
    expect(v.getUint32(0, true)).toBe(0x04034b50);
    expect(v.getUint16(6, true) & 0x0800).toBe(0x0800);
    expect(v.getUint32(14, true)).toBe(crc32(a));
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
    const end = new DataView(z.buffer, z.length - 22);
    expect(end.getUint32(0, true)).toBe(0x06054b50);
    expect(end.getUint16(10, true)).toBe(2);
    expect(new TextDecoder().decode(z)).toContain("01 메인 (2).png");
  });

  it("파일 이름의 폴더 · 위험한 글자는 빼요(풀 때 다른 폴더로 나가지 않게)", () => {
    expect(safeZipName("../../etc/passwd")).toBe("_.._etc_passwd");
    expect(safeZipName("  ")).toBe("file");
    expect(safeZipName('a:b*c?"<>|')).toBe("a_b_c_____");
  });
});
