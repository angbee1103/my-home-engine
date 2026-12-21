import { beforeEach, describe, expect, it } from "vitest";
import * as door from "@/lib/data/fake";
import { byManualOrder, cardDefaults } from "@/lib/data/card";
import { PEOPLE } from "@/lib/data/fake/seed";
import { _resetAllForTests, clearPasses, mutate, setSession } from "@/lib/data/fake/store";
import { pairDefaults, pairKindProblem } from "@/lib/data/pair";

/**
 * 백엔드 B8 — 가짜 문 쪽(프로필 그림 칸은 그림 파일만 · 페어 칸 종류 검사를 한 함수로 · "내가 정한 순서"를 한 함수로).
 * 서버 문과 같은 답인지는 tests/db/writes3.test.ts가 봐요. 여기서는 DB 없이 도는 몫을 봐요.
 */
const as = (id: string | null) => {
  setSession({ id, keepLogin: false });
  clearPasses();
};
function loose(owner: string, type: string): string {
  const id = `f-u-${Math.random().toString(36).slice(2, 8)}`;
  mutate((db) => {
    db.files.push({ id, owner_id: owner, state: "temp", post_id: null, draft_id: null, type, bytes: 10, w: 4, h: 3, name: "a", created_at: new Date().toISOString() });
  });
  return id;
}

beforeEach(() => {
  _resetAllForTests();
  as(PEOPLE.member1);
});

describe("프로필 — 그림 칸에는 그림 파일만(B8에서 맞춤)", () => {
  it("영상 · 글꼴 파일을 그림 칸에 넣으면 올리기 · 고치기 · 쓰던 글 모두 거절 · 그림은 돼요", async () => {
    for (const type of ["video/mp4", "font/woff2"]) {
      const f = loose(PEOPLE.member1, type);
      const card = { ...cardDefaults(), full: { file: f } };
      expect(await door.card_create("b-card", { title: "x", vis: "all", card })).toEqual({ ok: false, error: "invalid", fields: ["image"] });
      expect(await door.card_update("p-card-au", { card })).toEqual({ ok: false, error: "invalid", fields: ["image"] });
      expect(await door.draft_save("b-card", null, { title: "x", card: { data: card } })).toEqual({ ok: false, error: "invalid", fields: ["image"] });
    }
    const img = loose(PEOPLE.member1, "image/png");
    expect((await door.card_create("b-card", { title: "x", vis: "all", card: { ...cardDefaults(), full: { file: img } } })).ok).toBe(true);
  });
});

describe("페어 칸 종류(pairKindProblem — 두 문이 같이 씀)", () => {
  const types: Record<string, string> = { img: "image/png", font: "font/woff2", vid: "video/mp4" };
  const typeOf = (id: string) => types[id];
  it("그림 칸 · 글꼴 칸 · 맞는 것", () => {
    const base = pairDefaults();
    expect(pairKindProblem({ ...base, main: { img: { file: "font" }, crops: {} } }, typeOf)).toBe("image");
    expect(pairKindProblem({ ...base, main: { img: { file: "vid" }, crops: {} } }, typeOf)).toBe("image");
    expect(pairKindProblem({ ...base, card: { ...base.card, name_font: { file: "img", name: "x" } } }, typeOf)).toBe("font");
    expect(pairKindProblem({ ...base, card: { ...base.card, name_font: { file: "없음", name: "x" } } }, typeOf)).toBe("font");
    expect(pairKindProblem({ ...base, main: { img: { file: "img" }, crops: {} }, card: { ...base.card, name_font: { file: "font", name: "x" } } }, typeOf)).toBeNull();
    // 없는 그림 파일은 종류로는 안 막아요(누구의 파일인가 검사가 막아요)
    expect(pairKindProblem({ ...base, main: { img: { file: "없음" }, crops: {} } }, typeOf)).toBeNull();
  });
});

describe("내가 정한 순서(byManualOrder)", () => {
  it("정한 자리가 앞 · 없으면 최신순 · 같은 때면 번호 차례", () => {
    const rows = [
      { id: "c", manual_ord: null, created_at: "2026-01-02" },
      { id: "b", manual_ord: 2, created_at: "2026-01-01" },
      { id: "a", created_at: "2026-01-02" },
      { id: "d", manual_ord: 1, created_at: "2026-01-01" },
      { id: "e", manual_ord: null, created_at: "2026-01-03" },
    ];
    expect([...rows].sort(byManualOrder).map((r) => r.id)).toEqual(["d", "b", "e", "a", "c"]);
  });
});
