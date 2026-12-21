import { beforeEach, describe, expect, it } from "vitest";
import * as door from "@/lib/data/fake";
import { BOARDS, CANARY, PEOPLE, buildSeed } from "@/lib/data/fake/seed";
import { SEED_PAIR } from "@/lib/data/fake/seedPairs";
import { _resetAllForTests, clearPasses, getDb, setSession, writeRaw } from "@/lib/data/fake/store";
import { LOCAL_KEYS } from "@/lib/config/keys";
import { PAIR_CHARS } from "@/lib/config/limits";
import { autoCard, cardModel, checkPair, heightScale, pairDays, pairDefaults, readPair, type PairData } from "@/lib/data/pair";
import { cleanGoogleName, fontCss, googleCssUrl, toFontPick } from "@/lib/media/fonts";
import { fontInfo, fontMimeOf } from "@/lib/media/sniff";
import type { ListRow, PostItem, Result } from "@/lib/data/types";

/**
 * F11 — 페어 정리형의 가짜 문: 페어 모양(같이 쓰는 칸 · 목록 카드 칸) · 새 페어(이름 + 페어틀 테마) · 바로 편집의 저절로 저장(쓴 사람만) ·
 * 그림 · 올린 글꼴은 "이 글의 것 또는 내가 올린 것"만 · 구글 폰트 이름 검사(X1-78) · 글꼴 파일 올리기.
 * D4 4-4 · D5 7-5 · D7 E3 · E4 · E9 · S17의 "화면 쪽" 절반이에요(서버 쪽은 백엔드 때 같은 줄로).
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
const PAIR = BOARDS.pair;
const OPEN = SEED_PAIR.open; // 밤송이 · 전체 공개
const PINE = SEED_PAIR.extras[2]; // 솔방울(주인) · 전체 공개
const pairOf = (id: string) => readPair(getDb().posts.find((p) => p.id === id)!.data);

const blobOf = (bytes: Uint8Array, type: string) => new Blob([bytes as BlobPart], { type });
function pngBytes(w: number, h: number): Uint8Array {
  const b = new Uint8Array(64);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(b.buffer).setUint32(16, w);
  new DataView(b.buffer).setUint32(20, h);
  return b;
}
function woff2Bytes(): Uint8Array {
  const b = new Uint8Array(48);
  b.set([0x77, 0x4f, 0x46, 0x32]); // "wOF2"
  return b;
}
async function upload(bytes: Uint8Array, type: string, kind?: "font") {
  const t = await door.upload_begin({ name: kind ? "글꼴.woff2" : "그림.png", type, bytes: bytes.length, ...(kind ? { kind } : {}) });
  if (!t.ok) return t;
  const put = await door.put_file(t.data.put_url, blobOf(bytes, type));
  if (!put.ok) return put;
  return door.upload_finish(t.data.upload_id);
}

beforeEach(() => {
  _resetAllForTests();
  as("guest");
});

describe("페어 모양 (D5 7-5 · 15장 E)", () => {
  it("처음 모습의 페어는 페어 모양 · 목록 카드 그림 · 옛 본문은 메모 칸으로(숨긴 페어의 표식 낱말이 그대로)", () => {
    const d = getDb();
    expect(d.boards.find((b) => b.id === PAIR)?.list_theme).toBe("receipt");
    const p = pairOf("p-페어-private");
    expect(p.memo).toContain(CANARY);
    expect(p.chars.length).toBeGreaterThanOrEqual(PAIR_CHARS.min);
    expect(p.card.cover_img?.img).toEqual({ file: expect.stringMatching(/^f-pair-/) });
    expect(pairOf("p-pair-acorn").chars).toHaveLength(4);
    expect(pairOf(PINE).card.name_mode).toBe("photo");
  });

  it("읽기: 캐릭터가 모자라면 채우고 · 없는 캐릭터를 가리키는 관계 줄은 빼고 · 틀린 색은 처음 값으로", () => {
    const p = readPair({ chars: [{ key: "A", name: "가", hair: "red;}" }], rels: [{ a: "A", b: "C", call: "x" }] });
    expect(p.chars.map((c) => c.key)).toEqual(["A", "B"]);
    expect(p.chars[0]!.hair).toMatch(/^#[0-9a-f]{6}$/);
    expect(p.rels).toEqual([]);
    expect(readPair({ v: 1, memo: "옛 글" }).memo).toBe("옛 글");
  });

  it("검사(올리기 · 고치기): 캐릭터 수 · 같은 캐릭터 둘 · 색 코드 · 모르는 틀 · 틀린 글꼴 · 긴 글자는 거절", () => {
    const base = pairDefaults();
    const one = { ...base, chars: base.chars.slice(0, 1) };
    expect(checkPair(one, true)).toEqual({ ok: false, field: "chars" });
    const seven = { ...base, chars: ["A", "B", "C", "D", "E", "F", "A"].map((key) => ({ ...base.chars[0]!, key })) };
    expect(checkPair(seven, true)).toEqual({ ok: false, field: "chars" });
    expect(checkPair({ ...base, chars: [base.chars[0], base.chars[0]] }, true)).toEqual({ ok: false, field: "chars" });
    expect(checkPair({ ...base, card: { ...base.card, color: "url(x)" } }, true)).toEqual({ ok: false, field: "color" });
    expect(checkPair({ ...base, frame: "world" }, true)).toEqual({ ok: false, field: "frame" });
    expect(checkPair({ ...base, fonts: { full: { name: { google: "Comic;} body{" } } } }, true)).toEqual({ ok: false, field: "font" });
    expect(checkPair({ ...base, sub: "가".repeat(500) }, true)).toEqual({ ok: false, field: "pair" });
    expect(checkPair({ ...base, sub: "가".repeat(500) }, false).ok).toBe(true); // 읽기는 잘라 담아요
  });
});

describe("키 막대 눈금 (요청 2026-12-02 — 키재기처럼)", () => {
  it("바닥은 가장 작은 키 아래 30cm(10 단위) · 17cm 차이가 막대에서 잘 보여요 · 키가 없으면 0", () => {
    const s = heightScale([181, 164]);
    expect(s.floor).toBe(130);
    expect(s.top).toBe(190);
    expect(s.ticks).toEqual([130, 140, 150, 160, 170, 180, 190]);
    expect(s.bars[0]! - s.bars[1]!).toBeGreaterThanOrEqual(30); // 0cm부터면 11px 차이였어요
    expect(heightScale([170, 170]).bars[0]).toBe(heightScale([170, 170]).bars[1]);
    expect(heightScale([0, 160]).bars[0]).toBe(0);
    expect(heightScale([0, 0])).toMatchObject({ floor: 0, ticks: [], bars: [0, 0] });
    expect(heightScale([20, 30]).floor).toBe(0);
  });
});

describe("구글 폰트 이름 · 글꼴 파일 (X1-78 · FONT_TYPES)", () => {
  it("이름은 영어 글자 · 숫자 · 빈칸만 — 따옴표 · 괄호 · 세미콜론 · 주소는 거절", () => {
    expect(cleanGoogleName("  Gowun   Dodum ")).toBe("Gowun Dodum");
    for (const bad of ["Comic';}", "a{b}", "url(x)", "https://x.com/f", "고운돋움", "", "a".repeat(80)]) expect(cleanGoogleName(bad)).toBeNull();
    expect(toFontPick({ google: "x); body{color:red" })).toBeNull();
    expect(googleCssUrl("Black Han Sans")).toBe("https://fonts.googleapis.com/css2?family=Black+Han+Sans&display=swap");
    expect(fontCss({ google: "Jua" })).toBe("'Jua', var(--font-sans)");
    expect(fontCss({ file: "f-1;}", name: "x" })).not.toContain(";}"); // 올린 글꼴의 이름은 파일 번호에서 만든 안쪽 이름
    expect(fontCss({ base: "serif" })).toBe("var(--font-serif)");
  });

  it("글꼴 파일: 확장자 · 진짜 내용(wOF2 · ttf)을 봐요 — 그림을 글꼴 이름표로 올리면 거절", async () => {
    expect(fontMimeOf("a.WOFF2")).toBe("font/woff2");
    expect(fontMimeOf("a.otf")).toBeNull();
    expect(fontInfo(woff2Bytes())).toBe("font/woff2");
    expect(fontInfo(pngBytes(1, 1))).toBeNull();
    as("member1");
    const f = ok(await upload(woff2Bytes(), "font/woff2", "font"));
    expect(f.type).toBe("font/woff2");
    const fake = await upload(pngBytes(2, 2), "font/woff2", "font");
    expect(fake.ok).toBe(false);
    expect((await door.upload_begin({ name: "a.ttf", type: "font/ttf", bytes: 6 * 1024 * 1024, kind: "font" })).ok).toBe(false); // UPLOAD_MAX.fontBytes
    expect((await door.upload_begin({ name: "a.woff2", type: "font/woff2", bytes: 10 })).ok).toBe(false); // 사진 칸에 글꼴 이름표
    as("guest");
    expect((await door.upload_begin({ name: "a.woff2", type: "font/woff2", bytes: 10, kind: "font" })).ok).toBe(false);
  });
});

describe("새 페어 (D4 4-4 · 11장 7번)", () => {
  it("멤버: 이름 + 페어틀 테마로 바로 목록에 · 처음 공개 범위는 게시판의 가장 넓은 범위 · 쓴 사람 · 번호는 문이", async () => {
    as("member1");
    const { id } = ok(await door.pair_create(PAIR, { title: "  새   페어 ", frame: "stream" }));
    const row = getDb().posts.find((p) => p.id === id)!;
    expect(row.title).toBe("새 페어");
    expect(row.author_id).toBe(PEOPLE.member1);
    expect(row.vis).toBe("all");
    const p = readPair(row.data);
    expect(p.frame).toBe("stream");
    expect(p.no).toMatch(/^\d{2}$/);
    const list = ok(await door.list_posts(PAIR, { all: true }));
    expect(list.rows.filter(isOpen).some((r) => r.id === id)).toBe(true);
  });

  it("손님 · 승인 대기 · 세계 전용은 못 만들고 · 이름이 비면 · 모르는 틀이면 거절 · post_create로는 못 써요", async () => {
    for (const who of ["guest", "pending", "world"] as const) {
      as(who);
      expect((await door.pair_create(PAIR, { title: "x" })).ok).toBe(false);
    }
    as("member1");
    expect(await door.pair_create(PAIR, { title: "   " })).toMatchObject({ ok: false, error: "invalid" });
    expect(await door.pair_create(PAIR, { title: "x", frame: "world" })).toMatchObject({ ok: false, error: "invalid" });
    expect(await door.pair_create(BOARDS.card, { title: "x" })).toMatchObject({ ok: false, error: "notfound" });
    expect(await door.post_create(PAIR, { title: "x", vis: "all", body: "본문" })).toMatchObject({ ok: false, error: "invalid" });
  });
});

describe("바로 편집의 저절로 저장 (pair_update — 쓴 사람만)", () => {
  it("쓴 사람: 보내지 않은 칸은 그대로 · 캐릭터 이름 · 커뮤로 찾아져요 · 태그", async () => {
    as("member1");
    const before = pairOf(OPEN);
    const next: PairData = { ...before, chars: before.chars.map((c, i) => (i === 0 ? { ...c, name: "새이름" } : c)), card: { ...before.card, texts: { comm: "달빛 학원" } } };
    ok(await door.pair_update(OPEN, { pair: next, tags: ["새태그"] }));
    const row = getDb().posts.find((p) => p.id === OPEN)!;
    expect(row.title).toBe("페어 누구나 보는 글");
    expect(row.tags).toEqual(["새태그"]);
    expect(readPair(row.data).chars[0]!.name).toBe("새이름");
    expect(ok(await door.list_posts(PAIR, { q: "새이름" })).rows.map((r) => r.id)).toEqual([OPEN]);
    expect(ok(await door.list_posts(PAIR, { q: "달빛" })).rows.map((r) => r.id)).toEqual([OPEN]);
    ok(await door.pair_update(OPEN, { title: "바뀐 이름" }));
    expect(readPair(getDb().posts.find((p) => p.id === OPEN)!.data).chars[0]!.name).toBe("새이름");
  });

  it("주인 · 공동 작성자 · 다른 멤버도 남의 페어는 못 고쳐요 · 못 읽는 페어는 없는 것처럼", async () => {
    for (const who of ["owner", "co", "member2"] as const) {
      as(who);
      expect((await door.pair_update(OPEN, { title: "가로채기" })).ok).toBe(false);
    }
    as("member2");
    expect(await door.pair_update("p-페어-private", { title: "x" })).toEqual({ ok: false, error: "notfound" });
    as("guest");
    expect((await door.pair_update(OPEN, { title: "x" })).ok).toBe(false);
  });

  it("그림 · 올린 글꼴: 남이 올린 그림 · 그림 칸에 글꼴 · 글꼴 칸에 그림은 거절 · 내가 올린 것은 붙어요", async () => {
    as("member2");
    const theirs = ok(await upload(pngBytes(4, 4), "image/png"));
    as("member1");
    const p = pairOf(OPEN);
    const steal = { ...p, main: { img: theirs.ref, crops: {} } };
    expect(await door.pair_update(OPEN, { pair: steal })).toMatchObject({ ok: false, error: "invalid" });
    const font = ok(await upload(woff2Bytes(), "font/woff2", "font"));
    const img = ok(await upload(pngBytes(8, 8), "image/png"));
    expect(await door.pair_update(OPEN, { pair: { ...p, main: { img: font.ref, crops: {} } } })).toMatchObject({ ok: false, error: "invalid" });
    const fileId = "file" in img.ref ? img.ref.file : "";
    expect(await door.pair_update(OPEN, { pair: { ...p, card: { ...p.card, name_font: { file: fileId, name: "x" } } } })).toMatchObject({ ok: false, error: "invalid" });
    const fontId = "file" in font.ref ? font.ref.file : "";
    ok(await door.pair_update(OPEN, { pair: { ...p, main: { img: img.ref, crops: {} }, fonts: { full: { name: { file: fontId, name: "내 글꼴" }, body: null } } } }));
    const files = getDb().files.filter((f) => f.id === fileId || f.id === fontId);
    expect(files.every((f) => f.state === "post" && f.post_id === OPEN)).toBe(true);
    // 붙은 글꼴은 그 페어를 읽는 사람이 받아요 — 손님도 전체 공개 페어면
    as("guest");
    expect((await door.file_url({ file: fontId })).ok).toBe(true);
  });

  it("공개 범위: 게시판보다 넓으면 거절 · 비밀번호로 바꾸면 비밀번호가 있어야 · 바꾸면 옛 통과표는 못 써요(X1-13)", async () => {
    as("member1");
    expect(await door.pair_update(OPEN, { vis: "password" })).toMatchObject({ ok: false, error: "invalid" });
    ok(await door.pair_update(OPEN, { vis: "password", password: "abcdef1" }));
    as("member2");
    expect((await door.get_post(OPEN)).ok).toBe(false);
    ok(await door.post_unlock(OPEN, "abcdef1"));
    expect((await door.get_post(OPEN)).ok).toBe(true);
    as("member1");
    ok(await door.pair_update(OPEN, { password: "zzzzzz9" }));
    setSession({ id: PEOPLE.member2, keepLogin: false });
    expect((await door.get_post(OPEN)).ok).toBe(false);
  });
});

describe("목록 카드 값 (확정 2026-12-02 — 비면 저절로)", () => {
  it("가게 이름 · TOTAL · THANK YOU · 티켓 칸 · 띠지 번호는 저절로 · 쓴 값이 있으면 그 값", () => {
    const p: PairData = { ...pairDefaults(), no: "03", since: "2025.03.14", chars: pairDefaults().chars.map((c, i) => ({ ...c, name: ["가람", "나래"][i]! })) };
    const ctx = { title: "페어", tags: ["웅얼"], createdAt: "2025-03-14T00:00:00Z", homeName: "springday", count: 6 };
    const a = autoCard(p, ctx);
    expect(a.texts.shop).toBe("SPRINGDAY PAIR");
    expect(a.texts.obi_no).toBe("03/06");
    expect(a.texts.tk_no).toBe("PAIR NO.03");
    expect(a.texts.tk_who).toBe("가람 · 나래");
    expect(a.lines[0]).toEqual({ k: "가람", v: "1" });
    const m = cardModel({ ...p, card: { ...p.card, texts: { shop: "우리 가게", comm: "커뮤" } } }, ctx);
    expect(m.texts.shop).toBe("우리 가게");
    expect(m.texts.tk_sub).toBe("커뮤 / #웅얼");
    expect(pairDays({ ...p, since: "2025.01.01" }, ctx.createdAt, new Date("2025-01-11T12:00:00+09:00"))).toBe(10);
    expect(pairDays({ ...p, since: "아무 글" }, "2025-01-01T00:00:00Z", new Date("2025-01-03T12:00:00+09:00"))).toBe(2); // 시작한 날이 날짜가 아니면 올린 날부터
  });

  it("손님에게: 못 읽는 페어의 내용(캐릭터 · 메모 · 카드 글)은 목록에 없어요", async () => {
    const r = ok(await door.list_posts(PAIR, { all: true }));
    expect(r.rows.some((x) => x.id === "p-페어-private")).toBe(false);
    expect(JSON.stringify(r)).not.toContain(CANARY);
  });
});

describe("가짜 자료 모양 10 → 11 (직접 쓴 글 그대로)", () => {
  it("옛 페어 글(본문만)을 페어 모양으로 · 카드 그림 · 페어 셋 더 · 목록 모양 · 직접 쓴 페어는 그대로", () => {
    const old = JSON.parse(JSON.stringify(buildSeed())) as Record<string, unknown> & { v: number; posts: Record<string, unknown>[]; files: { id: string }[]; boards: Record<string, unknown>[] };
    old.v = 10;
    old.files = old.files.filter((f) => !f.id.startsWith("f-pair-"));
    old.posts = old.posts.filter((p) => !String(p.id).startsWith("p-pair-"));
    for (const p of old.posts) if (p.kind === "pair") p.data = { v: 1, memo: `옛 본문 ${p.id}` };
    for (const b of old.boards) if (b.kind === "pair") b.list_theme = null;
    old.posts.push({ ...old.posts.find((p) => p.kind === "pair")!, id: "p-mine-pair", title: "직접 쓴 페어", data: { v: 1, memo: "내 글" } });
    writeRaw("local", LOCAL_KEYS.fakeDb.name, JSON.stringify(old));
    const d = getDb();
    expect(d.v).toBe(31);
    expect(readPair(d.posts.find((p) => p.id === OPEN)!.data).memo).toBe(`옛 본문 ${OPEN}`);
    expect(readPair(d.posts.find((p) => p.id === OPEN)!.data).card.cover_img).not.toBeNull();
    expect(d.posts.some((p) => p.id === PINE)).toBe(true);
    expect(d.boards.find((b) => b.id === PAIR)!.list_theme).toBe("receipt");
    const mine = d.posts.find((p) => p.id === "p-mine-pair")!;
    expect(mine.data).toEqual({ v: 1, memo: "내 글" }); // 읽을 때 메모 칸으로 읽혀요
    expect(readPair(mine.data).memo).toBe("내 글");
  });
});
