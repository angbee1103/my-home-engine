import { beforeEach, describe, expect, it } from "vitest";
import * as door from "@/lib/data/fake";
import { buildSeed, PEOPLE } from "@/lib/data/fake/seed";
import { SEED_PAIR } from "@/lib/data/fake/seedPairs";
import { _resetAllForTests, clearPasses, getDb, setSession, writeRaw } from "@/lib/data/fake/store";
import { LOCAL_KEYS } from "@/lib/config/keys";
import { PAIR_FRAME_LIMITS, PAIR_LIMITS } from "@/lib/config/limits";
import { checkPair, pairDays, pairRefs, readPair, sinceLong, type PairData } from "@/lib/data/pair";
import { normalizeByFrame } from "@/lib/data/pairFrames";
import { bubOf, CHAT_BUB, dropCharFrames2, readChat, readRpg, readStore } from "@/lib/data/pairFrames2";
import type { Result } from "@/lib/data/types";

/**
 * F12 ② — 게임 스토어풍 · RPG 정보창 · 메신저 대화형의 "틀에만 있는 칸"(D5 7-5 · 시안 5-9 ~ 5-14).
 * 읽기는 너그럽게 · 올리기 · 고치기는 끝을 넘으면 거절 · 그림은 "이 글의 것 또는 내가 올린 것"만(X1-15) ·
 * 캐릭터를 빼면 그 캐릭터의 칸도 같이 · 틀을 바꿔도 남음 · 쓴 사람만 고침 · 저절로 세는 값(D+ · 날수 — 확정 2026-12-03).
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
const PINE = SEED_PAIR.extras[2]; // 솔방울(주인) · 메신저 대화형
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

describe("처음 모습(F12 ② · 모양 13)", () => {
  it("처음 모습의 페어에는 세 틀의 예시 칸이 있어요", () => {
    const p = pairOf(PINE);
    expect(p.frame).toBe("chat");
    expect(p.by_frame.store?.reviews).toHaveLength(2);
    expect(p.by_frame.rpg?.chars.A?.cls).toBeTruthy();
    expect(p.by_frame.rpg?.sd?.img).toEqual({ file: expect.stringMatching(/^f-pair-/) });
    expect(p.by_frame.chat?.msgs.length).toBeGreaterThan(3);
    expect(p.by_frame.chat?.msgs.some((m) => m.pic)).toBe(true);
    expect(p.by_frame.chat?.typing).toBe("A");
    // F12 ①의 칸도 그대로
    expect(p.by_frame.stream?.eps).toHaveLength(2);
  });

  it("모양 12 → 13: 처음 모습의 페어에만 예시 칸을 더하고 · 직접 넣은 ② 칸은 그대로", () => {
    const raw = JSON.parse(JSON.stringify(buildSeed())) as { v: number; posts: { id: string; kind: string; data: unknown }[] };
    raw.v = 12;
    for (const p of raw.posts)
      if (p.kind === "pair") {
        const d = p.data as { by_frame?: Record<string, unknown> };
        if (d.by_frame) {
          delete d.by_frame.store;
          delete d.by_frame.rpg;
          delete d.by_frame.chat;
        }
      }
    const pine = raw.posts.find((p) => p.id === PINE)!;
    (pine.data as { by_frame: Record<string, unknown> }).by_frame.chat = { notice: "직접 쓴 공지", msgs: [] };
    writeRaw("local", LOCAL_KEYS.fakeDb.name, JSON.stringify(raw));
    const after = readPair(getDb().posts.find((p) => p.id === PINE)!.data);
    expect(getDb().v).toBe(31);
    expect(after.by_frame.chat?.notice).toBe("직접 쓴 공지");
    expect(after.by_frame.store).toBeUndefined();
    expect(pairOf(OPEN).by_frame.store?.reviews.length).toBe(2);
  });
});

describe("읽기 · 다듬기", () => {
  it("스토어: 없는 캐릭터의 평가는 빠지고 · 넘치는 줄 · 긴 글은 잘라 담고 · 틀린 그림은 빠져요", () => {
    const s = readStore(
      {
        intro: "x".repeat(PAIR_LIMITS.field + 5),
        utags: ["#가", "", 3, ...Array.from({ length: PAIR_FRAME_LIMITS.utags + 3 }, (_, i) => `t${i}`)],
        reviews: [{ who: "A", t: "좋아" }, { who: "F", t: "없는 사람" }, { who: "Z", t: "x" }],
        media: [{ img: { file: "a", album_post: "b" } }, { img: { file: "f-1" } }, "x"],
        cap: { img: 3 },
      },
      ["A", "B"],
    );
    expect(s.intro).toHaveLength(PAIR_LIMITS.field);
    expect(s.utags).toHaveLength(PAIR_FRAME_LIMITS.utags);
    expect(s.reviews).toEqual([{ who: "A", t: "좋아" }]);
    expect(s.media).toHaveLength(1);
    expect(s.cap).toBeNull();
  });

  it("RPG: 능력치 수치는 0 ~ 끝 · 최대치는 1 ~ 끝으로 · 없는 캐릭터 칸은 빠져요", () => {
    const r = readRpg({ chars: { A: { stats: [{ k: "힘", v: -5, max: 0 }, { k: "지혜", v: 99999, max: "50" }, { k: "x", v: "abc" }] }, C: { cls: "없는 사람" }, Q: {} } }, ["A", "B"]);
    expect(r.chars.A?.stats).toEqual([
      { k: "힘", v: 0, max: 1, c: "" },
      { k: "지혜", v: PAIR_FRAME_LIMITS.statMax, max: 50, c: "" },
      { k: "x", v: 0, max: 100, c: "" },
    ]);
    expect(Object.keys(r.chars)).toEqual(["A"]);
  });

  it("메신저: 없는 캐릭터의 대화 줄은 빠지고 · 색 코드가 아니면 처음 색 · 입력 중은 null(끔)을 지켜요", () => {
    const c = readChat({ msgs: [{ who: "A", t: "안녕" }, { who: "E", t: "x" }], typing: null, chars: { A: { bub: "red; background:url(x)" }, B: { bub: "#ABCDEF" } }, bg: { mode: "color", color: "nope" } }, ["A", "B"]);
    expect(c.msgs).toEqual([{ who: "A", t: "안녕", at: "", pic: null }]);
    expect(c.typing).toBeNull();
    expect(bubOf(c, "A")).toBe(CHAT_BUB.A);
    expect(bubOf(c, "B")).toBe("#abcdef");
    expect(c.bg).toMatchObject({ mode: "color", color: "#b9c3d9" });
    expect(readChat({}, ["B", "C"]).typing).toBe("B");
  });

  it("검사(올리기 · 고치기)는 끝을 넘거나 모양이 틀리면 거절해요", () => {
    const p = pairOf(OPEN);
    const long = "x".repeat(PAIR_LIMITS.field + 1);
    const bad = (by_frame: unknown) => checkPair({ ...p, by_frame }, true);
    expect(bad({ store: { reviews: Array.from({ length: PAIR_FRAME_LIMITS.reviews + 1 }, () => ({ who: "A", t: "" })) } })).toMatchObject({ ok: false, field: "store" });
    expect(bad({ store: { rating: long } })).toMatchObject({ ok: false, field: "store" });
    expect(bad({ rpg: { chars: { A: { stats: [{ k: "힘", v: PAIR_FRAME_LIMITS.statMax + 1, max: 10 }] } } } })).toMatchObject({ ok: false, field: "rpg" });
    expect(bad({ rpg: { chars: { Z: {} } } })).toMatchObject({ ok: false, field: "rpg" });
    expect(bad({ chat: { chars: { A: { bub: "url(javascript:x)" } } } })).toMatchObject({ ok: false, field: "chat" });
    expect(bad({ chat: { msgs: [{ who: "A", t: long }] } })).toMatchObject({ ok: false, field: "chat" });
    expect(bad({ chat: { bg: { mode: "video" } } })).toMatchObject({ ok: false, field: "chat" });
    expect(checkPair(p, true).ok).toBe(true);
  });

  it("세 틀의 그림도 붙일 수 있는지 보는 목록에 들어가요(X1-15)", () => {
    const p = pairOf(PINE);
    const keys = pairRefs(p).map((r) => JSON.stringify(r));
    expect(keys).toContain(JSON.stringify(p.by_frame.store!.media[0]!.img));
    expect(keys).toContain(JSON.stringify(p.by_frame.rpg!.sd!.img));
    expect(keys).toContain(JSON.stringify(p.by_frame.chat!.bg.img!.img));
    expect(keys).toContain(JSON.stringify(p.by_frame.chat!.msgs.find((m) => m.pic)!.pic!.img));
  });

  it("캐릭터를 빼면 그 캐릭터의 평가 · RPG 칸 · 대화 줄 · 말풍선 색이 같이 빠지고 · 입력 중은 남은 사람으로", () => {
    const p = pairOf(PINE);
    const b = dropCharFrames2({ ...p.by_frame, chat: { ...p.by_frame.chat!, chars: { A: { bub: "#000000", desc: "" } } } }, "A", ["B"]);
    expect(b.store!.reviews.every((r) => r.who !== "A")).toBe(true);
    expect(b.rpg!.chars.A).toBeUndefined();
    expect(b.chat!.msgs.every((m) => m.who !== "A")).toBe(true);
    expect(b.chat!.chars.A).toBeUndefined();
    expect(b.chat!.typing).toBe("B");
    // 다시 읽어도(빠진 캐릭터 기준) 같은 모양
    expect(normalizeByFrame(b, ["B"]).chat!.msgs).toEqual(b.chat!.msgs);
  });
});

describe("저절로 세는 값(확정 2026-12-03)", () => {
  it("D+ · 날수는 시작한 날에서 · 날짜 줄은 \"2025년 3월 14일\" · 날짜가 아니면 쓴 그대로", () => {
    const p = { ...pairOf(OPEN), since: "2025.03.14" } as PairData;
    expect(pairDays(p, "2025-01-01T00:00:00Z", new Date("2025-03-24T12:00:00+09:00"))).toBe(10);
    expect(sinceLong(p, "2025-01-01T00:00:00Z")).toBe("2025년 3월 14일");
    expect(sinceLong({ ...p, since: "봄 어느 날" }, "2025-01-01T00:00:00Z")).toBe("봄 어느 날");
    expect(sinceLong({ ...p, since: "" }, "2025-02-03T03:00:00Z")).toBe("2025년 2월 3일");
  });
});

describe("고치기(pair_update — 쓴 사람만)", () => {
  it("세 틀의 칸은 저장되고 · 틀을 바꿔도 남아요", async () => {
    as("owner");
    const p = pairOf(PINE);
    const rpg = { ...p.by_frame.rpg!, party: "새벽 원정대" };
    ok(await door.pair_update(PINE, { pair: { ...p, frame: "rpg", by_frame: { ...p.by_frame, rpg } } }));
    ok(await door.pair_update(PINE, { pair: { ...pairOf(PINE), frame: "store" } }));
    const after = pairOf(PINE);
    expect(after.frame).toBe("store");
    expect(after.by_frame.rpg?.party).toBe("새벽 원정대");
    expect(after.by_frame.chat?.msgs.length).toBe(p.by_frame.chat!.msgs.length);
  });

  it("남이 올린 그림을 미디어 · SD 토큰 · 대화 사진 · 배경에 끼워 넣으면 거절 · 내가 올린 것은 붙어요", async () => {
    as("member2");
    const theirs = await upload();
    as("owner");
    const p = pairOf(PINE);
    const pic = { img: theirs.ref, crops: {} };
    const tries = [
      { ...p.by_frame, store: { ...p.by_frame.store!, media: [pic] } },
      { ...p.by_frame, rpg: { ...p.by_frame.rpg!, sd: pic } },
      { ...p.by_frame, chat: { ...p.by_frame.chat!, msgs: [{ who: "A" as const, t: "", at: "", pic }] } },
      { ...p.by_frame, chat: { ...p.by_frame.chat!, bg: { mode: "photo" as const, color: "#b9c3d9", img: pic } } },
      { ...p.by_frame, chat: { ...p.by_frame.chat!, pics: [{ ...pic, video: false }] } },
      { ...p.by_frame, rpg: { ...p.by_frame.rpg!, arts: [pic] } },
      { ...p.by_frame, chat: { ...p.by_frame.chat!, page: { mode: "photo" as const, color: "#e9eaf0", img: pic } } },
    ];
    for (const by_frame of tries) expect(await door.pair_update(PINE, { pair: { ...p, by_frame } })).toMatchObject({ ok: false, error: "invalid" });
    const mine = await upload();
    ok(await door.pair_update(PINE, { pair: { ...p, by_frame: { ...p.by_frame, chat: { ...p.by_frame.chat!, pics: [{ img: mine.ref, crops: {}, video: false }] } } } }));
    const id = "file" in mine.ref ? mine.ref.file : "";
    expect(getDb().files.find((f) => f.id === id)).toMatchObject({ state: "post", post_id: PINE });
  });

  it("쓴 사람이 아니면 주인 · 공동 작성자도 못 고쳐요 · 손님 쪽은 없는 것처럼", async () => {
    const p = pairOf(OPEN);
    for (const who of ["owner", "co", "member2"] as const) {
      as(who);
      expect((await door.pair_update(OPEN, { pair: { ...p, by_frame: { ...p.by_frame, store: undefined } } })).ok).toBe(false);
    }
    as("guest");
    expect((await door.pair_update(OPEN, { pair: p })).ok).toBe(false);
  });
});
