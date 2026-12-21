import { afterEach, describe, expect, it } from "vitest";
import { readRaw, writeRaw } from "@/lib/data/fake/store";

/**
 * 백엔드 B9 실험에서 찾은 구멍 — 가짜 자료(브라우저 저장 칸 한 곳)가 꽉 차면 메모리로 쓰는데,
 * 저장 칸에 남은 옛 값이 먼저 읽혀 방금 쓴 것(아주 긴 로그)이 사라지고 옛 모습이 돌아왔어요.
 */
class FullStorage {
  m = new Map<string, string>();
  full = false;
  getItem(k: string) {
    return this.m.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    if (this.full) throw new Error("QuotaExceededError");
    this.m.set(k, v);
  }
  removeItem(k: string) {
    this.m.delete(k);
  }
}

const g = globalThis as unknown as { window?: unknown };
afterEach(() => {
  delete g.window;
});

describe("가짜 자료 저장 칸이 꽉 찼을 때", () => {
  it("꽉 차서 못 쓰면 옛 값을 지우고 메모리의 새 값을 읽어요", () => {
    const local = new FullStorage();
    g.window = { localStorage: local, sessionStorage: new FullStorage() };
    writeRaw("local", "k-full", "옛 값");
    expect(readRaw("local", "k-full")).toBe("옛 값");
    local.full = true;
    writeRaw("local", "k-full", "새 값");
    expect(readRaw("local", "k-full")).toBe("새 값");
    expect(local.getItem("k-full")).toBeNull();
  });
});
