import { describe, expect, it } from "vitest";
import { checkLink, checkTags, checkTitle, safeNext } from "@/lib/data/validate";
import { TAG_MAX, TITLE_MAX } from "@/lib/config/limits";

describe("값 검사 (D7 L5 · A15)", () => {
  it("로그인 뒤 \"오려던 곳\"은 홈 안의 경로만", () => {
    expect(safeNext("/b/diary?page=2")).toBe("/b/diary?page=2");
    for (const bad of ["https://evil.example", "//evil.example", "/\\evil.example", "javascript:alert(1)", 42]) expect(safeNext(bad)).toBe("/");
  });
  it("바깥 링크는 https만", () => {
    expect(checkLink("https://example.com").ok).toBe(true);
    expect(checkLink("http://example.com").ok).toBe(false);
    expect(checkLink("javascript:alert(1)").ok).toBe(false);
  });
  it("제목 · 태그 길이", () => {
    expect(checkTitle("가".repeat(TITLE_MAX)).ok).toBe(true);
    expect(checkTitle("가".repeat(TITLE_MAX + 1)).ok).toBe(false);
    expect(checkTags(Array.from({ length: TAG_MAX.perPost + 1 }, (_, i) => `t${i}`)).ok).toBe(false);
    expect(checkTags(["#산책", "산책", " "])).toEqual({ ok: true, value: ["산책"] });
  });
});
