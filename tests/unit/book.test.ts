import { readFileSync } from "node:fs";
import fontkit from "@pdf-lib/fontkit";
import { beforeEach, describe, expect, it } from "vitest";
import * as door from "@/lib/data/fake";
import { PEOPLE } from "@/lib/data/fake/seed";
import { SEED_SESSION } from "@/lib/data/fake/seedSessions";
import { _resetAllForTests, clearPasses, getDb, mutate, setSession } from "@/lib/data/fake/store";
import type { Result } from "@/lib/data/types";
import { checkBook, countOf } from "@/lib/book/checks";
import { bookContent, type Chapter } from "@/lib/book/content";
import { cropMarks, pieceBox, spreadCoverOps, verticalChars } from "@/lib/book/cover";
import { fontKind, parseRanges, rulesFor, coverageOf, type FaceRule } from "@/lib/book/fonts";
import { geometry, layoutBook, PT, sideOf, tocPageCount, tocRows, type BookMeta } from "@/lib/book/layout";
import { fileBase, outFiles, planBook } from "@/lib/book/plan";
import { BOOK_DEFAULT, checkSettings, newPieces, pickSettings, readSettings, type BookSettings, type CoverState } from "@/lib/book/settings";
import { pagesToSheets } from "@/lib/book/sheets";
import type { Measure, Op, TextOp } from "@/lib/book/types";
import { woffToSfnt } from "@/lib/book/woff";
import { BOOK_PRESETS, BOOK_TEXT } from "@/lib/config/limits";
import { BOOK_TOC_STYLES, READ_ALIGNS } from "@/lib/config/keys";

/**
 * F15 — 리플레이북: 설정(묶음에 들어가는 칸 · 엄하게 / 너그럽게) · 쪽 나누기(칸 밖으로 안 넘침 · 글이 빠지지 않음 · 장은 오른쪽 ·
 * 쪽 수 맞추기 · 합치기 · 권 나누기) · 표지 · 점검표 · 글꼴(범위 · woff 풀기) · 설정 묶음 문(본인만 — D3 5-4 · D7).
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

/** 한글 1em · 그 밖 0.55em(진짜 글꼴 대신) */
const mono: Measure = (t) => [...t].reduce((a, ch) => a + (/[가-힣]/.test(ch) ? 1 : 0.55), 0);
const meta: BookMeta = { title: "시험 책", sub: "부제", author: "", date: "2026.12.04", from: "붙여 넣은 로그", fontName: "고운바탕", vol: null };
const S = (o: Partial<BookSettings> = {}): BookSettings => ({ ...BOOK_DEFAULT, ...o });
const all = () => true;

async function content(s: BookSettings = BOOK_DEFAULT) {
  as("member1");
  const log = ok(await door.get_log(SEED_SESSION.open));
  return bookContent(log.lines, log.speakers, s, all);
}

/** 긴 장 셋 — 쪽을 여러 번 넘기게 */
function longBook(): Chapter[] {
  const say = (i: number) => ({ k: "say" as const, who: "하람", color: "#4f7aa6", text: `${i}번째 대사예요. ${"오래 이어지는 문장이 쪽을 넘어가도 빠지지 않아야 해요. ".repeat(1 + (i % 5))}` });
  return [1, 2, 3].map((no) => ({
    no,
    title: `장 ${no}`,
    blocks: Array.from({ length: 40 }, (_, i) =>
      i % 9 === 4 ? { k: "dice" as const, who: "하람", skill: "관찰력", expr: "1D100<=60", result: "어려운 성공", value: "21", grade: "hard" as const, target: 60, dice: [2, 1], dmg: null } : i % 7 === 3 ? { k: "doc" as const, text: "받은 자료 ".repeat(30) } : say(i),
    ),
  }));
}

const texts = (ops: Op[]) => ops.filter((o): o is TextOp => o.t === "text" && !o.po);

beforeEach(() => {
  _resetAllForTests();
  as("guest");
});

describe("설정 (D3 5-4 책 설정 묶음 — 열쇠 이름은 배포 뒤 못 바꿈)", () => {
  it("처음 값은 시안 9-7 DEF · 엄하게 보기는 모든 칸 · 모르는 칸 거절", () => {
    expect(checkSettings(BOOK_DEFAULT).ok).toBe(true);
    expect(BOOK_DEFAULT.size).toBe("a5");
    expect(BOOK_DEFAULT.pt).toBe(9.5);
    expect(checkSettings({ ...BOOK_DEFAULT, title: "표지 글" }).ok).toBe(false); // 표지 글은 묶음에 못 들어가요
    expect(checkSettings({ ...BOOK_DEFAULT, pt: 9.3 }).ok).toBe(false); // 0.5씩
    expect(checkSettings({ ...BOOK_DEFAULT, m_in: 41 }).ok).toBe(false);
    expect(checkSettings({ ...BOOK_DEFAULT, font: "Comic Sans" }).ok).toBe(false);
    expect(checkSettings({ ...BOOK_DEFAULT, w: "148<script>" }).ok).toBe(false);
    const { bleed: _b, ...miss } = BOOK_DEFAULT;
    void _b;
    expect(checkSettings(miss).ok).toBe(false);
  });
  it("너그럽게 읽기: 틀린 칸만 처음 값 · pickSettings는 묶음 칸만", () => {
    const r = readSettings({ ...BOOK_DEFAULT, pt: 99, size: "b6", junk: 1 });
    expect(r.pt).toBe(BOOK_DEFAULT.pt);
    expect(r.size).toBe("b6");
    expect("junk" in r).toBe(false);
    expect(Object.keys(pickSettings(r)).sort()).toEqual(Object.keys(BOOK_DEFAULT).sort());
  });
});

describe("쪽 나누기 (시안 9-7 — 칸을 끝까지 채우고 글은 빠지지 않아요)", () => {
  it("본문 글이 여백 안에만 · 글이 다 들어감 · 장은 오른쪽(홀수) 쪽에서", () => {
    const s = S();
    const chapters = longBook();
    const l = layoutBook(chapters, s, meta, mono);
    const { W, H } = geometry(s);
    for (const p of l.pages.filter((x) => x.kind === "body")) {
      const ml = p.side === "r" ? s.m_in : s.m_out;
      const mr = p.side === "r" ? s.m_out : s.m_in;
      for (const t of texts(p.ops)) {
        if (/^\d+$/.test(t.s) && t.y > H - s.m_bot) continue; // 쪽 번호는 아래 여백에(본문 글꼴 — 확정 2026-12-04)
        if (t.y < s.m_top) continue; // 머리말은 위 여백에
        const w = mono(t.s, t.fam, !!t.bold) * t.size;
        const x0 = t.anchor === "middle" ? t.x - w / 2 : t.anchor === "end" ? t.x - w : t.x;
        expect(x0).toBeGreaterThanOrEqual(ml - 0.01);
        expect(x0 + w).toBeLessThanOrEqual(W - mr + 0.05);
        expect(t.y).toBeLessThanOrEqual(H - s.m_bot + 0.01);
      }
    }
    for (const n of l.chapStart) expect(sideOf(n)).toBe("r");
    expect(l.bodyStart % 2).toBe(1);
    // 대사 글자가 하나도 안 빠짐(줄 나눔에서 빠진 띄어쓰기만 빼고 견줘요 · 대사만 있는 책으로 — 양쪽 맞춤은 낱말마다 따로 놓여서)
    const sayOnly = chapters.map((c) => ({ ...c, blocks: c.blocks.filter((b) => b.k === "say") }));
    const want = sayOnly.flatMap((c) => c.blocks.flatMap((b) => (b.k === "say" ? [b.text] : []))).join("").replace(/\s/g, "");
    const got = layoutBook(sayOnly, s, meta, mono).pages
      .filter((p) => p.kind === "body")
      .flatMap((p) => texts(p.ops).filter((t) => t.fam === "body" && !t.bold && t.color === "#161513" && t.x > 28))
      .map((t) => t.s)
      .join("")
      .replace(/\s/g, "");
    expect(got.includes(want.slice(0, 200))).toBe(true);
    expect(got.length).toBeGreaterThanOrEqual(want.length);
  });
  it("꽉 찬 쪽: 다음 쪽이 같은 장이면 쪽 아래가 크게 비지 않아요(주사위 카드 한 장 높이 안쪽)", () => {
    const s = S();
    const l = layoutBook(longBook(), s, meta, mono);
    const { th, fs } = geometry(s);
    const body = l.pages.filter((p) => p.kind === "body");
    body.forEach((p, i) => {
      const next = body[i + 1];
      if (!next || next.chap !== p.chap) return;
      const ys = texts(p.ops).filter((t) => t.y > s.m_top && t.y < s.m_top + th).map((t) => t.y);
      const last = Math.max(...ys);
      expect(s.m_top + th - last).toBeLessThan(fs * 6);
    });
  });
  it("목차 쪽 수 · 장마다 새 쪽을 끄면 장 사이에 백지가 없음", () => {
    expect(tocPageCount(S(), 3)).toBe(1);
    expect(tocPageCount(S({ toc: false }), 3)).toBe(0);
    expect(tocPageCount(S(), 200)).toBeGreaterThan(1);
    const l = layoutBook(longBook(), S({ chap_new: false }), meta, mono);
    expect(l.blanks).toBe(0);
  });
  it("실제 가짜 로그: 장 · 주사위 · 쪽이 생김(소설형 · 흑백 · 잡담 넣기도)", async () => {
    for (const o of [{}, { read: "novel" as const }, { color: "bw" as const, chat: "keep" as const }, { dice: "hud" as const }, { dice: "neon" as const }, { dice: "line" as const }]) {
      const s = S(o);
      const c = await content(s);
      expect(c.chapters.length).toBeGreaterThan(0);
      const l = layoutBook(c.chapters, s, meta, mono);
      expect(l.pages.length).toBeGreaterThan(l.bodyStart - 1);
      // 흑백이면 굵은 글은 먹색 · 회색만(주사위 카드의 판정도 회색 단계 — 2026-12-12 로그 보기와 같은 카드로)
      const gray = (c: string) => c === "#161513" || /^#([0-9a-f]{2})\1\1$/i.test(c);
      if (s.color === "bw") for (const p of l.pages) for (const t of texts(p.ops)) if (t.bold && t.fam === "body" && t.y > s.m_top) expect(gray(t.color), t.color).toBe(true);
    }
  });
});

describe("쪽 수 · 합치기 · 권 나누기 · 파일", () => {
  it("무선 = 짝수 · 중철 = 4의 배수 · 합치기는 앞표지 · 안쪽 · … · 안쪽 · 뒷표지(+4)", () => {
    const ch = longBook();
    const a = planBook(ch, S(), meta, mono);
    expect(a.volumes[0]!.total % 2).toBe(0);
    const b = planBook(ch, S({ bind: "saddle" }), meta, mono);
    expect(b.volumes[0]!.total % 4).toBe(0);
    expect(b.spine).toBe(0);
    const m = planBook(ch, S({ cov_mode: "merge" }), meta, mono);
    const pg = m.volumes[0]!.pages;
    expect(pg[0]!.kind).toBe("cover-front");
    expect(pg[1]!.kind).toBe("inside");
    expect(pg.at(-1)!.kind).toBe("cover-back");
    expect(pg[2]!.n).toBe(1); // 속표지가 세 번째 장(오른쪽 쪽)
    expect(m.spine).toBe(0);
    expect(a.spine).toBeCloseTo((a.maxPages / 2) * 0.1, 1);
  });
  it("권 나누기: 장 사이에서만 · 권마다 앞부분 · 한 권 최대 쪽을 지켜요(장 하나가 더 크면 그 장만)", () => {
    const ch = [0, 3, 6, 9].flatMap((k) => longBook().map((c) => ({ ...c, no: c.no + k })));
    const p = planBook(ch, S({ split: true, max_p: 40 }), meta, mono);
    expect(p.volumes.length).toBeGreaterThan(1);
    const names = p.volumes.map((v) => v.name);
    expect(names[0]).toBe("1권");
    for (const v of p.volumes) {
      expect(v.layout.pages[0]!.kind).toBe("title");
      expect(texts(v.layout.pages[0]!.ops).some((t) => t.s === v.name)).toBe(true);
    }
    const f = outFiles(p, S({ split: true }), "시험 책", null);
    expect(f.filter((x) => x.kind === "interior").length).toBe(p.volumes.length);
    expect(f.some((x) => x.kind === "cover")).toBe(true);
    expect(outFiles(p, S({ cov_shape: "single" }), "시험 책", null).filter((x) => x.kind.startsWith("cover-")).length).toBe(2);
    expect(outFiles(p, S(), "시험 책", 10)[0]!.name).toContain("샘플10쪽");
    expect(fileBase("../시험 <책>!", S(), 148, 210)).toBe("시험_책_A5");
  });
  it("스프레드: 첫 쪽은 오른쪽 혼자 · 다음부터 두 쪽씩", () => {
    const p = planBook(longBook(), S({ out: "spread" }), meta, mono);
    const cover: CoverState = { title: "t", sub: "", author: "", date: "", back: "", bg: null, pieces: newPieces() };
    const g = { W: p.W, H: p.H, spine: p.spine, bleed: 3, bw: false, accent: "#c4553f", tsz: 100, pos: "low" as const };
    const sh = pagesToSheets(p.volumes[0]!.pages, S({ out: "spread" }), p.W, p.H, cover, g, mono);
    expect(sh[0]!.parts).toHaveLength(1);
    expect(sh[0]!.parts[0]!.dx).toBe(p.W);
    expect(sh[1]!.parts).toHaveLength(2);
    expect(sh[0]!.w).toBe(2 * p.W);
  });
});

describe("표지 · 점검표", () => {
  const cov = (o: Partial<CoverState> = {}): CoverState => ({ title: "제목", sub: "부제", author: "", date: "", back: "뒷글", bg: null, pieces: newPieces(), ...o });
  const geo = { W: 148, H: 210, spine: 6, bleed: 3, bw: false, accent: "#c4553f", tsz: 100, pos: "low" as const };
  it("펼침 표지: 바탕이 재단 여백까지 · 책등 글자(5mm 이상) · 바코드 자리는 미리보기에만", () => {
    const ops = spreadCoverOps(cov(), geo, mono);
    const bg = ops[0]!;
    expect(bg).toMatchObject({ t: "rect", x: -3, y: -3, w: 2 * 148 + 6 + 6 });
    expect(texts(ops).some((t) => t.vertical)).toBe(true);
    expect(ops.filter((o) => "po" in o && o.po).length).toBeGreaterThan(0);
    expect(texts(spreadCoverOps(cov(), { ...geo, spine: 3 }, mono)).some((t) => t.vertical)).toBe(false);
    expect(verticalChars("가 나", 0, 0, 4)).toHaveLength(2);
    expect(cropMarks(0, 0, 10, 10, 3, 2, 5)).toHaveLength(8);
  });
  it("점검표: 안쪽 여백 오류 + 고쳐 줘 · 사진 dpi를 실제 크기로", async () => {
    const c = await content();
    const s = S({ m_in: 10 });
    const plan = planBook(c.chapters, s, meta, mono);
    const rows = checkBook(s, plan, cov(), geo, { customFont: null, empty: false });
    const inner = rows.find((r) => r.cls === "err")!;
    expect(inner.fix?.set).toEqual({ m_in: 13 });
    expect(countOf(rows, "err")).toBe(1);
    // 앞표지 칸 안에(124 × 105mm) 600px 사진 = 약 123dpi → 확인
    const pieces = newPieces();
    pieces.f = { ...pieces.f, img: { url: "blob:x", w: 600, h: 800, label: "x", from: "device" } };
    const box = pieceBox("f", cov({ pieces }), geo, 0, true);
    expect(box.w).toBe(120);
    const r2 = checkBook(S(), plan, cov({ pieces }), geo, { customFont: null, empty: false });
    expect(r2.some((r) => r.cls === "warn" && r.t.includes("dpi"))).toBe(true);
    // 올린 글꼴이 없으면 오류
    expect(checkBook(S({ font: "custom" }), plan, cov(), geo, { customFont: null, empty: false }).some((r) => r.cls === "err")).toBe(true);
  });
});

describe("글꼴 (범위 · woff 풀기)", () => {
  it("unicode-range 읽기 · 굵기 고르기 · 그릴 수 있는 글자", () => {
    expect(parseRanges("U+AC00-D7A3, U+0041")).toEqual([
      [0xac00, 0xd7a3],
      [0x41, 0x41],
    ]);
    expect(parseRanges("U+4??")).toEqual([[0x400, 0x4ff]]);
    const rules: FaceRule[] = [
      { family: "X", weight: 400, ranges: [[0xac00, 0xd7a3]], woff: "a.woff", woff2: null },
      { family: "X", weight: 700, ranges: [[0x41, 0x5a]], woff: "b.woff", woff2: null },
    ];
    expect(rulesFor(rules, true)[0]!.woff).toBe("b.woff");
    const has = coverageOf(rules);
    expect(has(0xac00)).toBe(true);
    expect(has(0x1f600)).toBe(false);
    expect(fontKind(new Uint8Array([0x4f, 0x54, 0x54, 0x4f]))).toBe("otf");
    expect(fontKind(new Uint8Array([0x77, 0x4f, 0x46, 0x32]))).toBeNull(); // woff2는 받지 않아요
  });
  it("woff → 보통 글꼴 파일로 풀면 글꼴로 읽히고 한글 글자가 있어요", async () => {
    const dir = "node_modules/@fontsource/gowun-batang/files/";
    const sfnt = await woffToSfnt(new Uint8Array(readFileSync(`${dir}gowun-batang-118-400-normal.woff`)));
    const f = fontkit.create(sfnt as unknown as Buffer) as unknown as { numGlyphs: number };
    expect(f.numGlyphs).toBeGreaterThan(10);
    await expect(woffToSfnt(new Uint8Array([1, 2, 3]))).rejects.toThrow();
  });
  it("글꼴에 없는 글자는 빼고 그 수를 세요", async () => {
    as("member1");
    const log = ok(await door.get_log(SEED_SESSION.open));
    const lines = [...log.lines, { ...log.lines[0]!, ord: 9999, kind: "narr" as const, text: "웃음😀😀", chapter: undefined }];
    const c = bookContent(lines, log.speakers, BOOK_DEFAULT, (cp) => cp < 0x1f000);
    expect(c.dropped).toBe(2);
    expect(JSON.stringify(c.chapters)).not.toContain("😀");
  });
});

describe("설정 묶음 문 (D3 5-4 — 본인만 · D4 4-7)", () => {
  const save = (name: string, settings: unknown = BOOK_DEFAULT) => door.book_preset_save({ name, settings });
  it("손님 · 승인 대기 · 세계 전용 멤버는 못 씀 · 멤버 · 공동 작성자 · 주인은 자기 것만", async () => {
    for (const who of ["guest", "pending", "world"] as const) {
      as(who);
      expect((await door.book_presets_mine()).ok, who).toBe(false);
      expect((await save("x")).ok, who).toBe(false);
    }
    as("member1");
    const mine = ok(await save("내 A5"));
    expect(ok(await door.book_presets_mine()).map((p) => p.name)).toEqual(["내 A5"]);
    for (const who of ["owner", "co", "member2"] as const) {
      as(who);
      expect(ok(await door.book_presets_mine())).toEqual([]); // 주인도 남의 묶음은 못 봐요
      expect(await door.book_preset_delete(mine.id)).toEqual({ ok: false, error: "notfound" });
    }
    as("member1");
    expect(ok(await door.book_presets_mine())).toHaveLength(1);
  });
  it("같은 이름은 덮어씀 · 엄하게 보기 · 표지 글 칸 거절 · 개수 끝 · 지우기", async () => {
    as("member1");
    ok(await save("A"));
    ok(await save("A", { ...BOOK_DEFAULT, size: "b6" }));
    const list = ok(await door.book_presets_mine());
    expect(list).toHaveLength(1);
    expect(list[0]!.settings.size).toBe("b6");
    expect((await save("", BOOK_DEFAULT)).ok).toBe(false);
    expect((await save("x".repeat(BOOK_PRESETS.name + 1))).ok).toBe(false);
    expect((await save("표지", { ...BOOK_DEFAULT, cover_title: "비밀 제목" })).ok).toBe(false);
    for (let i = 1; i < BOOK_PRESETS.max; i++) ok(await save(`n${i}`));
    expect(await save("넘침")).toEqual({ ok: false, error: "blocked", reason: "full" });
    ok(await save("A", { ...BOOK_DEFAULT, size: "a5" })); // 있던 이름은 꽉 차도 덮어써요
    const id = ok(await door.book_presets_mine())[0]!.id;
    ok(await door.book_preset_delete(id));
    expect(ok(await door.book_presets_mine())).toHaveLength(BOOK_PRESETS.max - 1);
  });
  it("가입 신청 취소하면 그 사람의 묶음도 지워요 · 모양 16 → 17", async () => {
    as("pending");
    mutate((db) => db.book_presets.push({ id: "bp-x", owner_id: PEOPLE.pending, name: "x", settings: BOOK_DEFAULT, updated_at: "2026-12-04" }));
    expect(getDb().book_presets).toHaveLength(1);
    ok(await door.join_cancel());
    expect(getDb().book_presets.some((r) => r.owner_id === PEOPLE.pending)).toBe(false);
  });
});

describe("줄 사이 · 정렬 · 글꼴 · 목차 모양 (요청 2026-12-04)", () => {
  /** 한 장짜리 책 — 나레이션 둘 · 대사 둘 · 나레이션 */
  const one = (blocks: Chapter["blocks"]): Chapter[] => [{ no: 1, title: "장", blocks }];
  const narr = (t: string) => ({ k: "narr" as const, text: t });
  const say = (t: string) => ({ k: "say" as const, who: "하람", color: "#4f7aa6", text: t });
  /** 덩어리마다 첫 글줄의 바닥선(글자 색으로 나레이션 · 대사를 가름) */
  const firstYs = (ops: Op[], color: string) => [...new Set(texts(ops).filter((t) => t.color === color && !t.bold).map((t) => Math.round(t.y * 1000) / 1000))];

  it("같은 종류 = 줄 간격(같은 종류 줄 사이가 줄 간격보다 작으면) · 다른 종류 = '다른 종류 줄 사이'(바닥선 → 바닥선 = 값 × 글자 크기)", () => {
    const s = S({ title_pg: false, copy_pg: false, toc: false, chap_right: false, head: false, pno: "none", lh: 1.7, gap: 3.4, same: 1 });
    const fs = s.pt * PT;
    const l = layoutBook(one([narr("가"), narr("나"), say("다"), say("라"), narr("마")]), s, meta, mono);
    const ops = l.pages.find((p) => p.kind === "body")!.ops;
    const n = firstYs(ops, "#2b2926");
    const d = firstYs(ops, "#161513");
    expect(n[1]! - n[0]!).toBeCloseTo(1.7 * fs, 3); // 나레이션 → 나레이션
    expect(d[0]! - n[1]!).toBeCloseTo(3.4 * fs, 3); // 나레이션 → 대사
    expect(d[1]! - d[0]!).toBeCloseTo(1.7 * fs, 3); // 대사 → 대사
    expect(n[2]! - d[1]!).toBeCloseTo(3.4 * fs, 3); // 대사 → 나레이션
    // 값을 키우면 다른 종류 사이만 벌어짐
    const l2 = layoutBook(one([narr("가"), narr("나"), say("다")]), { ...s, gap: 5 }, meta, mono);
    const ops2 = l2.pages.find((p) => p.kind === "body")!.ops;
    expect(firstYs(ops2, "#161513")[0]! - firstYs(ops2, "#2b2926")[1]!).toBeCloseTo(5 * fs, 3);
    expect(firstYs(ops2, "#2b2926")[1]! - firstYs(ops2, "#2b2926")[0]!).toBeCloseTo(1.7 * fs, 3);
  });

  it("같은 종류 줄 사이(2026-12-08): 같은 종류 덩어리끼리만 벌어지고 · 처음 값 2.2 · 한 덩어리 안의 접힌 줄은 줄 간격", () => {
    const s = S({ title_pg: false, copy_pg: false, toc: false, chap_right: false, head: false, pno: "none", lh: 1.7, gap: 3.4 });
    expect(s.same).toBe(2.2);
    const fs = s.pt * PT;
    const l = layoutBook(one([narr("가"), narr("나"), say("다"), say("라")]), { ...s, same: 2.6 }, meta, mono);
    const ops = l.pages.find((p) => p.kind === "body")!.ops;
    const n = firstYs(ops, "#2b2926");
    const d = firstYs(ops, "#161513");
    expect(n[1]! - n[0]!).toBeCloseTo(2.6 * fs, 3); // 나레이션 → 나레이션
    expect(d[0]! - n[1]!).toBeCloseTo(3.4 * fs, 3); // 나레이션 → 대사는 그대로
    expect(d[1]! - d[0]!).toBeCloseTo(2.6 * fs, 2); // 대사 → 대사(바닥선을 0.001까지 반올림해서 2자리)
    // 한 덩어리가 여러 줄로 접히면 그 안은 줄 간격
    const long = "오래 이어지는 문장이 여러 줄로 넘어가도 줄 간격은 그대로예요 ".repeat(6).trim();
    const one2 = layoutBook(one([narr(long)]), { ...s, same: 4 }, meta, mono).pages.find((p) => p.kind === "body")!.ops;
    const ys = [...new Set(texts(one2).filter((t) => t.color === "#2b2926").map((t) => Math.round(t.y * 1000) / 1000))];
    expect(ys.length).toBeGreaterThan(1);
    expect(ys[1]! - ys[0]!).toBeCloseTo(1.7 * fs, 3);
    // 엄하게: 범위 · 0.1 걸음 / 빠진 칸은 처음 값(늦게 생긴 칸)
    expect(checkSettings({ ...BOOK_DEFAULT, same: 3.15 }).ok).toBe(false);
    expect(checkSettings({ ...BOOK_DEFAULT, same: 0.5 }).ok).toBe(false);
    const noSame: Record<string, unknown> = { ...BOOK_DEFAULT };
    delete noSame.same;
    expect(checkSettings(noSame)).toEqual({ ok: true, value: BOOK_DEFAULT });
  });

  it("정렬: 양쪽 맞춤은 마지막 줄만 왼쪽 · 나머지 줄은 칸 끝까지 / 가운데 · 오른쪽 · 왼쪽", () => {
    const base = S({ title_pg: false, copy_pg: false, toc: false, chap_right: false, head: false, pno: "none" });
    const long = "오래 이어지는 문장이 여러 줄로 넘어가도 줄 끝이 가지런해야 해요 ".repeat(6).trim();
    const { tw } = geometry(base);
    const page = (align: BookSettings["align"]) => layoutBook(one([narr(long)]), { ...base, align }, meta, mono).pages.find((p) => p.kind === "body")!;
    const run = (align: BookSettings["align"]) => texts(page(align).ops).filter((t) => t.color === "#2b2926");
    const ml = page("justify").side === "r" ? base.m_in : base.m_out;
    // 양쪽 맞춤: 줄마다 마지막 낱말의 오른쪽 끝 — 마지막 줄 빼고 모두 칸 끝
    const j = run("justify");
    const lines = [...new Set(j.map((t) => t.y))];
    expect(lines.length).toBeGreaterThan(2);
    const ends = lines.map((y) => Math.max(...j.filter((t) => t.y === y).map((t) => t.x + mono(t.s, "body", false) * t.size)));
    for (const e of ends.slice(0, -1)) expect(e).toBeCloseTo(ml + tw, 1);
    expect(ends[ends.length - 1]!).toBeLessThan(ends[0]! - 1);
    expect(run("center").every((t) => t.anchor === "middle")).toBe(true);
    expect(run("right").every((t) => t.anchor === "end")).toBe(true);
    const left = run("left");
    expect(new Set(left.map((t) => t.x)).size).toBe(1); // 줄마다 한 덩어리 · 같은 자리에서 시작
    expect(left.length).toBe(lines.length);
  });

  it("글꼴: 쪽 번호 · 목차 · 주사위 카드까지 고른 본문 글꼴(미리보기에만 보이는 표시만 예외)", () => {
    for (const toc_style of BOOK_TOC_STYLES) {
      const l = layoutBook(longBook(), S({ toc_style }), meta, mono);
      const fams = new Set(l.pages.flatMap((p) => texts(p.ops)).map((t) => t.fam));
      expect([...fams]).toEqual(["body"]);
    }
  });

  it("목차 모양 넷: 쪽 수를 미리 셈한 대로 · 장마다 한 줄 · 모두 판형 안(바깥 여백 밖으로 안 나감)", () => {
    const many: Chapter[] = Array.from({ length: 30 }, (_, i) => ({ no: i + 1, title: `장 이름 ${i + 1}`, blocks: [narr("가")] }));
    for (const toc_style of BOOK_TOC_STYLES) {
      const s = S({ toc_style });
      const l = layoutBook(many, s, meta, mono);
      const tocs = l.pages.filter((p) => p.kind === "toc");
      expect(tocs.length).toBe(tocPageCount(s, many.length));
      expect(tocRows(s).first).toBeGreaterThan(0);
      const { W, H } = geometry(s);
      for (const p of tocs)
        for (const t of texts(p.ops)) {
          const w = t.vertical ? t.size : mono(t.s, t.fam, !!t.bold) * t.size;
          const x0 = t.anchor === "middle" || t.vertical ? t.x - w / 2 : t.anchor === "end" ? t.x - w : t.x;
          expect(x0).toBeGreaterThanOrEqual(Math.min(s.m_in, s.m_out) - 0.01);
          expect(x0 + w).toBeLessThanOrEqual(W - Math.min(s.m_in, s.m_out) + 0.05);
          expect(t.y).toBeLessThanOrEqual(H - s.m_bot + 0.01);
          expect(t.y).toBeGreaterThanOrEqual(s.m_top - 0.01);
        }
      // 장 이름 서른 개가 모두 목차에(미니멀은 A B C … · 아카이브는 01 02 …)
      const all = tocs.flatMap((p) => texts(p.ops)).map((t) => t.s).join("|");
      for (const ch of many) expect(all).toContain(ch.title);
    }
  });

  it("설정 칸: 다른 종류 줄 사이 · 정렬 · 목차 모양도 묶음에 들어가고 엄하게 봐요(옛 묶음은 처음 값으로 읽어요)", () => {
    expect(BOOK_DEFAULT).toMatchObject({ gap: BOOK_TEXT.gap.default, align: "justify", toc_style: "dots" });
    for (const align of READ_ALIGNS) expect(checkSettings({ ...BOOK_DEFAULT, align }).ok).toBe(true);
    expect(checkSettings({ ...BOOK_DEFAULT, gap: 3.15 }).ok).toBe(false);
    expect(checkSettings({ ...BOOK_DEFAULT, gap: 7 }).ok).toBe(false);
    expect(checkSettings({ ...BOOK_DEFAULT, align: "start" }).ok).toBe(false);
    expect(checkSettings({ ...BOOK_DEFAULT, toc_style: "fancy" }).ok).toBe(false);
    const old: Record<string, unknown> = { ...BOOK_DEFAULT, lh: 2 };
    for (const k of ["gap", "align", "toc_style"]) delete old[k];
    expect(checkSettings(old).ok).toBe(false);
    expect(readSettings(old)).toEqual({ ...BOOK_DEFAULT, lh: 2 });
  });
});
