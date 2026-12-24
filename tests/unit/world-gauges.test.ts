import { describe, expect, it } from "vitest";
import { ditherOf } from "@/features/world/play/dither";

/** 레트로 고리의 끝 도트 — 자리마다 [가로, 세로] */
const cells = (v: number) => [...ditherOf(v).matchAll(/M(\d+) (\d+)/g)].map((m) => [Number(m[1]), Number(m[2])] as const);

describe("생존 게이지 고리의 끝 도트(W7-④)", () => {
  it("0과 가득에는 도트가 없고, 그 사이는 어느 값이든 조금 있어요", () => {
    expect([ditherOf(0), ditherOf(-3), ditherOf(100)]).toEqual(["", "", ""]);
    for (let v = 1; v < 97; v++) expect(cells(v).length, String(v)).toBeGreaterThan(0);
  });
  it("찬 자리 바로 뒤에만 있고 고리 밖으로 안 나가요", () => {
    for (let v = 1; v < 100; v++)
      for (const [x, y] of cells(v)) {
        const dx = x + 1 - 34, dy = y + 1 - 34, far = Math.hypot(dx, dy), at = ((Math.atan2(dx, -dy) / (2 * Math.PI)) * 100 + 100) % 100;
        expect(far > 22 && far < 32 && at >= v && at < v + 5, `${v}: ${x},${y}`).toBe(true);
      }
  });
  it("바둑판이라 옆 칸이 붙지 않아요", () => {
    const all = new Set(cells(50).map((c) => c.join()));
    for (const [x, y] of cells(50)) expect(all.has(`${x + 2},${y}`) || all.has(`${x},${y + 2}`)).toBe(false);
  });
});
