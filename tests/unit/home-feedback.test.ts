import { beforeEach, describe, expect, it } from "vitest";
import * as door from "@/lib/data/fake";
import { PEOPLE } from "@/lib/data/fake/seed";
import { _resetAllForTests, clearPasses, getDb, setSession } from "@/lib/data/fake/store";
import { RICH_FOLD, RICH_GALLERY, RICH_MEDIA_MAX, TODO_BODY_SIZE } from "@/lib/config/limits";
import { MEMO_BG_COLORS } from "@/lib/config/swatches";
import { BOARD_LOOK_0, checkBoardLook, readBoardLook } from "@/lib/data/boardLook";
import { inkOn, readMemo, softBg } from "@/lib/data/memo";
import { excerptOf } from "@/lib/data/posting";
import type { Result } from "@/lib/data/types";
import { imageRefs, isEmptyBlocks, normalizeBlocks, plainText, videoRefs, type Blocks } from "@/lib/richtext/blocks";
import { blocksToDoc, docToBlocks } from "@/lib/richtext/convert";
import { checkCalendar, readCalendar } from "@/lib/widgets/calendarCfg";
import { checkDday, readDday } from "@/lib/widgets/content";
import { guestCfg } from "@/lib/widgets/guestCfg";

/** 홈을 쓰면서 나온 고침(2026-12-16) — 사진 묶음 · 접은 글 · 메모 정렬과 바탕 · 투두 글씨 · 캘린더 스티커 · 디데이 자동 넘김 */

const V = { video: true } as const;
const f = (id: string) => ({ file: id });
const p = (text: string) => ({ t: "p" as const, c: text ? [{ text }] : [] });
const ok = <T>(r: Result<T>): T => {
  if (!r.ok) throw new Error(`실패: ${JSON.stringify(r)}`);
  return r.data;
};
const as = (who: "guest" | keyof typeof PEOPLE) => {
  setSession({ id: who === "guest" ? null : PEOPLE[who], keepLogin: false });
  clearPasses();
};

describe("사진 묶음 · 접은 글(포스팅 본문)", () => {
  const body: Blocks = {
    v: 1,
    blocks: [
      p("앞"),
      { t: "gal", imgs: [f("a"), f("b"), f("c")] },
      { t: "fold", title: "접은 제목", blocks: [p("숨긴 글"), { t: "img", img: f("d") }, { t: "gal", imgs: [f("e"), f("g")] }, { t: "video", file: "v1" }] },
      p("뒤"),
    ],
  };
  it("저장 → 편집기 → 저장이 그대로예요", () => {
    expect(normalizeBlocks(body, "full", V)).toEqual(body);
    expect(docToBlocks(blocksToDoc(body, "full", V), "full", V)).toEqual(body);
  });
  it("그림 · 영상 가리키기는 묶음과 접은 글 안까지 다 세요(붙이기 규칙이 볼 수 있게)", () => {
    expect(imageRefs(body)).toEqual(["a", "b", "c", "d", "e", "g"].map(f));
    expect(videoRefs(body)).toEqual([f("v1")]);
  });
  it("검색 글에는 접은 글 안도 들어가지만, 목록 미리보기에는 제목만 나와요", () => {
    expect(plainText(body)).toBe("앞\n접은 제목\n숨긴 글\n뒤");
    expect(excerptOf({ v: 1, body })).toBe("앞 접은 제목 뒤");
  });
  it("포스팅 본문이 아니면 잃지 않고 풀어요 · 굵게만 되는 칸에서는 글자만 남아요", () => {
    expect(normalizeBlocks(body, "full")?.blocks).toEqual([p("앞"), ...["a", "b", "c"].map((x) => ({ t: "img", img: f(x) })), p("접은 제목"), p("숨긴 글"), ...["d", "e", "g"].map((x) => ({ t: "img", img: f(x) })), p("뒤")]);
    expect(normalizeBlocks(body, "bold")?.blocks).toEqual([p("앞"), p("접은 제목"), p("숨긴 글"), p("뒤")]);
  });
  it("접은 글 안의 접은 글은 풀고 · 한 장짜리 묶음은 사진 한 장 · 빈 묶음은 빠져요", () => {
    const b = normalizeBlocks({ blocks: [{ t: "fold", title: "밖", blocks: [{ t: "fold", title: "안", blocks: [p("글")] }] }, { t: "gal", imgs: [f("a")] }, { t: "gal", imgs: [{ url: "https://evil" }] }] }, "full", V);
    expect(b?.blocks).toEqual([{ t: "fold", title: "밖", blocks: [p("안"), p("글")] }, { t: "img", img: f("a") }]);
  });
  it("수의 끝: 사진은 묶음 · 접은 글까지 합쳐 세고 · 묶음 한 칸 · 접은 글 수 · 제목 글자도 끝이 있어요", () => {
    const many = (n: number, k: string) => Array.from({ length: n }, (_, i) => f(`${k}${i}`));
    const b = normalizeBlocks({ blocks: [{ t: "gal", imgs: many(40, "x") }, { t: "fold", title: "가".repeat(200), blocks: [{ t: "gal", imgs: many(40, "y") }] }] }, "full", V)!;
    expect(b.blocks[0]).toMatchObject({ t: "gal" });
    expect((b.blocks[0] as { imgs: unknown[] }).imgs).toHaveLength(RICH_GALLERY.max);
    expect(imageRefs(b)).toHaveLength(RICH_MEDIA_MAX.images);
    expect([...(b.blocks[1] as { title: string }).title]).toHaveLength(RICH_FOLD.title);
    const folds = normalizeBlocks({ blocks: Array.from({ length: RICH_FOLD.count + 2 }, () => ({ t: "fold", title: "ㄱ", blocks: [p("ㄴ")] })) }, "full", V)!;
    expect(folds.blocks.filter((x) => x.t === "fold")).toHaveLength(RICH_FOLD.count);
    expect(plainText(folds).split("\n")).toHaveLength((RICH_FOLD.count + 2) * 2); // 넘는 것도 글은 남아요
  });
  it("빈 글인가: 빈 접은 글만 있으면 빈 글 · 제목이나 사진이 있으면 아니에요", () => {
    expect(isEmptyBlocks({ v: 1, blocks: [{ t: "fold", title: "", blocks: [p("")] }] })).toBe(true);
    expect(isEmptyBlocks({ v: 1, blocks: [{ t: "fold", title: "ㄱ", blocks: [p("")] }] })).toBe(false);
    expect(isEmptyBlocks({ v: 1, blocks: [{ t: "fold", title: "", blocks: [{ t: "img", img: f("a") }] }] })).toBe(false);
  });
});

describe("포스팅 문: 묶음 · 접은 글 안의 사진도 붙이기 규칙을 지나요(X1-15)", () => {
  beforeEach(() => _resetAllForTests());
  it("남이 올린 그림을 묶음이나 접은 글 안에 숨겨 넣으면 거절", async () => {
    const other = getDb().files.find((x) => x.owner_id === PEOPLE.owner && x.type.startsWith("image/"))!;
    as("member1");
    const post = (blocks: unknown) => door.post_create("b-diary", { title: "t", vis: "all", tags: [], blocks: { v: 1, blocks: blocks }, posting: {} } as never);
    for (const b of [[{ t: "gal", imgs: [f(other.id), f(other.id)] }], [{ t: "fold", title: "x", blocks: [{ t: "img", img: f(other.id) }] }]]) {
      const r = await post(b);
      expect(r.ok, JSON.stringify(r)).toBe(false);
    }
    expect((await post([{ t: "fold", title: "x", blocks: [p("글")] }])).ok).toBe(true);
  });
});

describe("메모: 타래 정렬 · 연한 바탕", () => {
  beforeEach(() => _resetAllForTests());
  it("시작한 사람이 정렬을 바꾸면 남고, 다른 칸을 고쳐도 그대로예요 · 남은 못 바꿔요 · 모르는 값은 거절", async () => {
    as("member1");
    const id = ok(await door.memo_create("b-memo", { title: "정렬", vis: "all", align: "justify", first: { body: { v: 1, blocks: [p("글")] } } })).id;
    const now = () => readMemo(getDb().posts.find((x) => x.id === id)!.data);
    expect(now()).toEqual({ status: "open", align: "justify" });
    ok(await door.memo_update(id, { status: "done" }));
    expect(now()).toEqual({ status: "done", align: "justify" });
    ok(await door.memo_update(id, { align: "center" }));
    ok(await door.memo_update(id, { title: "고침" }));
    expect(now().align).toBe("center");
    expect(await door.memo_update(id, { align: "위" })).toMatchObject({ error: "invalid", fields: ["align"] });
    as("member2");
    expect((await door.memo_update(id, { align: "left" })).ok).toBe(false);
    expect(readMemo({ v: 1, status: "open" }).align).toBe("left"); // 옛 타래
  });
  it("낱장 바탕은 견본의 절반만큼 흰색을 섞어요 · 글자는 검정 그대로", () => {
    expect(softBg("#f4dede")).toBe("#fcf5f5");
    expect(softBg("#ffffff")).toBe("#ffffff");
    for (const c of MEMO_BG_COLORS) expect(inkOn(softBg(c))).toBe("#111111");
  });
});

describe("게시판 꾸밈의 내용 글씨 크기(투두 / 위시)", () => {
  it("범위 안의 정수만 · 없으면 칸째 없음(옛 꾸밈 그대로)", () => {
    expect(readBoardLook({ ...BOARD_LOOK_0, fs: 18 }).fs).toBe(18);
    expect("fs" in readBoardLook(BOARD_LOOK_0)).toBe(false);
    for (const bad of [TODO_BODY_SIZE.min - 1, TODO_BODY_SIZE.max + 1, 15.5, "15"]) {
      expect("fs" in readBoardLook({ ...BOARD_LOOK_0, fs: bad })).toBe(false);
      expect(checkBoardLook({ ...BOARD_LOOK_0, fs: bad })).toEqual({ ok: false, field: "fs" });
    }
    expect(checkBoardLook({ ...BOARD_LOOK_0, fs: 12 })).toMatchObject({ ok: true, value: { fs: 12 } });
  });
});

describe("위젯 설정: 캘린더 스티커 · 디데이 자동 넘김", () => {
  it("옛 설정(칸 없음)은 전과 같은 모습으로 읽고 받아요 · 모르는 값은 거절", () => {
    const { stk: _s, ...oldCal } = readCalendar({});
    void _s;
    expect(readCalendar({}).stk).toBe("with");
    expect(checkCalendar(oldCal)?.stk).toBe("with");
    expect(checkCalendar({ ...oldCal, stk: "all" })?.stk).toBe("all");
    expect(checkCalendar({ ...oldCal, stk: "다" })).toBeNull();
    const { auto: _a, ...oldDday } = readDday({});
    void _a;
    expect(readDday({}).auto).toBe(0);
    expect(checkDday(oldDday)?.auto).toBe(0);
    expect(checkDday({ ...oldDday, auto: 5 })?.auto).toBe(5);
    expect(checkDday({ ...oldDday, auto: 4 })).toBeNull();
  });
  it("두 칸은 손님 화면에도 가요(무엇도 가리키지 않는 값)", () => {
    expect(guestCfg("calendar", { stk: "all", board: "b" })).toEqual({ stk: "all" });
    expect(guestCfg("dday", { auto: 5, show: ["d"] })).toEqual({ auto: 5 });
  });
});
