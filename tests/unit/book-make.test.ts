import { describe, expect, it } from "vitest";
import { makeWay, pickItems } from "@/lib/book/makeCap";
import type { OutFile } from "@/lib/book/plan";
import { BOOK_MAKE, BOOK_SPLIT } from "@/lib/config/limits";
import { splitPages } from "@/features/boards/session/book/MakeDialog";

/**
 * 백엔드 B9 — 리플레이북 PDF를 한 번에 만드는 쪽 수 끝(BOOK_MAKE · D10-B9).
 * 만드는 동안 쪽마다 메모리가 들어서(실험: 434쪽 600MB · 2,106쪽 2.7GB) 이 기기의 끝보다 길면 한꺼번에 만들지 않아요.
 */
const inner = (vol: number, pages: number): OutFile => ({ name: `책_A5_${vol}권_내지.pdf`, kind: "interior", vol, pages });
const covers: OutFile[] = [
  { name: "책_A5_표지앞.pdf", kind: "cover-front", vol: 0, pages: 1 },
  { name: "책_A5_표지뒤.pdf", kind: "cover-back", vol: 0, pages: 1 },
];

describe("한 번에 만들 수 있나(makeWay)", () => {
  it("끝 안이면 다 · 권들의 합이 넘으면 하나씩 · 권 하나가 넘으면 권 나누기 먼저", () => {
    expect(makeWay([inner(1, 400), ...covers], BOOK_MAKE.touch)).toEqual({ k: "all" });
    expect(makeWay([inner(1, 300), inner(2, 300), ...covers], BOOK_MAKE.touch)).toEqual({ k: "pick" });
    expect(makeWay([inner(1, 300), inner(2, 300)], BOOK_MAKE.pc)).toEqual({ k: "all" });
    expect(makeWay([inner(1, 2106), ...covers], BOOK_MAKE.pc)).toEqual({ k: "big", pages: 2106, cap: BOOK_MAKE.pc });
    expect(makeWay([inner(1, 401)], BOOK_MAKE.touch).k).toBe("big");
  });

  it("폰 끝은 권 나누기의 가장 큰 값 안이라 · 나누면 권 하나는 늘 만들 수 있어요(장이 아주 길지 않으면)", () => {
    expect(BOOK_SPLIT.max).toBeLessThanOrEqual(BOOK_MAKE.touch);
    expect(BOOK_MAKE.touch).toBeLessThan(BOOK_MAKE.pc);
  });
});

describe("하나씩 고르기(pickItems) · 권 나누기 값(splitPages)", () => {
  it("권마다 하나 + 표지 파일은 한 묶음 · 차례는 outFiles 그대로", () => {
    const items = pickItems([inner(1, 300), inner(2, 250), ...covers]);
    expect(items.map((x) => [x.idx, x.pages, x.cover])).toEqual([
      [[0], 300, false],
      [[1], 250, false],
      [[2, 3], 2, true],
    ]);
  });

  it("지금 값이 끝 안이면 그대로 · 아니면 끝 아래 가장 큰 칸(20씩)", () => {
    expect(splitPages(BOOK_SPLIT.default, BOOK_MAKE.touch)).toBe(BOOK_SPLIT.default);
    expect(splitPages(BOOK_SPLIT.max, 390)).toBe(380);
    expect(splitPages(BOOK_SPLIT.max, BOOK_MAKE.pc)).toBe(BOOK_SPLIT.max);
  });
});
