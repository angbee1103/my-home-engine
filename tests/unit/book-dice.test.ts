import { describe, expect, it } from "vitest";
import type { Block } from "@/lib/book/content";
import { diceHeight, diceOps, type DiceInk } from "@/lib/book/dice";
import { wrapper } from "@/lib/book/layout";
import type { Measure, Op } from "@/lib/book/types";
import { LOG_DICE_CARDS } from "@/lib/config/keys";
import { gradeColors } from "@/lib/log/colors";

/**
 * 리플레이북의 주사위 카드 = 백업 로그에서 보는 카드와 같은 모양(고침 2026-12-12 — 요청 "보이는대로 리플북에서도 똑같이").
 * 로그 보기의 카드처럼: 큰 값 · 기능 이름 + "이름 · 식" · 판정 글 · 기준치 막대 + "기준 · 어려움 · 극단" · 눈 네모 · 피해 · 같은 판정 색 · 카드는 가운데.
 */
const mono: Measure = (t) => [...t].reduce((a, ch) => a + (/[가-힣]/.test(ch) ? 1 : 0.55), 0);
const W = wrapper(mono);
const ink: DiceInk = { ...gradeColors("theme", "#c4553f", "#ffffff"), ac: "#c4553f" };
type DiceBlock = Extract<Block, { k: "dice" }>;
const judge: DiceBlock = { k: "dice", who: "시험이", skill: "듣기", expr: "1D100<=60", result: "어려운 성공", value: "21", grade: "hard", target: 60, dice: [], dmg: null };
const hit: DiceBlock = { k: "dice", who: "시험이", skill: "주먹", expr: "1D3+1", result: "", value: "3", grade: "none", target: null, dice: [2, 1], dmg: 3 };
const many: DiceBlock = { ...hit, dice: Array.from({ length: 40 }, (_, i) => (i % 6) + 1), result: "피해 많음" };
const fs = 3.35;
const tw = 116;
const y0 = 40;

const texts = (ops: Op[]) => ops.filter((o): o is Extract<Op, { t: "text" }> => o.t === "text");
/** 그린 것이 차지하는 x 범위 */
function xs(ops: Op[]): [number, number] {
  let a = Infinity;
  let z = -Infinity;
  const add = (lo: number, hi: number) => {
    a = Math.min(a, lo);
    z = Math.max(z, hi);
  };
  for (const o of ops) {
    if (o.t === "rect") add(o.x, o.x + o.w);
    else if (o.t === "line") add(Math.min(o.x1, o.x2), Math.max(o.x1, o.x2));
    else if (o.t === "circle") add(o.cx - o.r, o.cx + o.r);
  }
  return [a, z];
}

describe("리플레이북 주사위 카드 = 로그 보기의 카드", () => {
  it("네 모양 모두: 값 · 기능 이름 · 이름 · 식 · 판정 글 · 기준 · 어려움 · 극단 · 판정 색", () => {
    for (const card of LOG_DICE_CARDS) {
      const ops = diceOps(judge, card, fs, tw, y0, false, W, ink);
      const t = texts(ops).map((o) => o.s);
      expect(t, card).toContain("21");
      expect(t, card).toContain("듣기");
      expect(t.some((s) => s.includes("시험이") && s.includes("1D100<=60")), card).toBe(true);
      expect(t.some((s) => s.includes("어려운 성공")), card).toBe(true);
      if (card !== "line") expect(t, card).toEqual(expect.arrayContaining(["기준 60", "어려움 30", "극단 12"]));
      // 값 · 판정 글은 어려움 색(로그 보기의 --r-hd)
      expect(texts(ops).find((o) => o.s === "21")!.color, card).toBe(ink.hd);
      // 기준치 막대: 극단 · 어려움 · 보통 구간이 판정 색(한 줄 모양은 막대 없음 — 로그 보기도)
      const fills = ops.filter((o) => o.t === "rect" && o.fill).map((o) => (o as Extract<Op, { t: "rect" }>).fill);
      if (card !== "line") expect(fills, card).toEqual(expect.arrayContaining([ink.ex, ink.hd, ink.ok, ink.fb]));
    }
  });

  it("눈 네모 · 피해가 있으면 그려요 · 판정 없음은 포인트 색", () => {
    for (const card of LOG_DICE_CARDS) {
      const ops = diceOps(hit, card, fs, tw, y0, false, W, ink);
      const t = texts(ops).map((o) => o.s);
      expect(t, card).toEqual(expect.arrayContaining(["2", "1", "3"]));
      expect(t.some((s) => s.startsWith("피해")), card).toBe(true);
      expect(ops.filter((o) => o.t === "rect" && o.r && !o.fill && o.stroke === "#161513").length, card).toBe(2);
      expect(texts(ops).find((o) => o.s === "3" && o.size > fs)!.color, card).toBe(ink.ac);
    }
  });

  it("카드는 글 칸 안 · 가운데 · 높이(diceHeight) 안에 그려요 · 눈이 아주 많아도", () => {
    for (const card of LOG_DICE_CARDS) {
      for (const b of [judge, hit, many]) {
        const h = diceHeight(b, card, fs, tw, W);
        const ops = diceOps(b, card, fs, tw, y0, false, W, ink);
        const [a, z] = xs(ops);
        expect(a, card).toBeGreaterThanOrEqual(-1.5);
        expect(z, card).toBeLessThanOrEqual(tw + 1.5);
        expect(Math.abs(a + z - tw), `${card} 가운데`).toBeLessThan(2);
        for (const o of texts(ops)) {
          expect(o.y, `${card} ${o.s}`).toBeGreaterThan(y0);
          expect(o.y, `${card} ${o.s}`).toBeLessThanOrEqual(y0 + h + 0.5);
        }
      }
    }
  });

  it("흑백이면 판정 색이 회색 단계로", () => {
    for (const card of LOG_DICE_CARDS) {
      const ops = diceOps(judge, card, fs, tw, y0, true, W, ink);
      for (const o of ops) {
        const c = o.t === "text" ? o.color : o.t === "line" ? o.color : o.t === "rect" ? (o.fill ?? o.stroke ?? "#000000") : o.t === "circle" ? o.stroke : "#000000";
        expect(["#161513", "#737271"].includes(c) || /^#([0-9a-f]{2})\1\1$/i.test(c), `${card} ${c}`).toBe(true);
      }
    }
  });
});
