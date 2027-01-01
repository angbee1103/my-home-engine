import { describe, expect, it } from "vitest";
import { whatOf } from "@/features/world/tool/CheckPane";
import { ROUTES } from "@/lib/routes";
import { restsAt } from "@/lib/shell/cursorRest";
import { keyOf, readTool, undoable, type ToolBase, type ToolPut } from "@/lib/world/tool/form";
import { bigOf, manyText, ownerOf, textOf, valText } from "@/lib/world/tool/names";

/** GM 도구의 화면 쪽 셈(W9-⑤ · D11-W9-5) — 바꿀 것의 글 · 같이 일어나는 일 · 최근 고친 것의 글 · 읽기 */
const b = {
  chars: [{ id: "c1", n: "이슬", by: "", dead: false }, { id: "c2", n: "새벽", by: "", dead: false }], rooms: [{ id: "r1", n: "마당", place: "", chars: ["c1"] }],
  bars: [{ k: "hp", n: "체력", end: "death" }, { k: "pol", n: "오염도", end: "mut" }, { k: "men", n: "정신력", end: "none" }], stats: [{ id: "s1", n: "힘" }], traits: [], total: 25, coin: "코인", bag: 10, revive: 50,
  gauges: [], ails: [{ id: "a1", n: "출혈" }], mads: [], items: [{ id: "i1", n: "붕대", cat: "" }], grades: [], mpcs: [{ id: "m1", n: "상인", st: [{ n: "낯섦", a: 0 }, { n: "친함", a: 50 }] }],
  bond: { n: "유대", max: 100, st: [{ n: "지인", at: 0 }, { n: "동료", at: 30 }] }, quests: [{ id: "q1", n: "배달" }], pets: [{ id: "p1", n: "고양이", hp: 20 }], acts: [{ k: "search", n: "탐색", max: 2 }],
  flags: [{ id: "f1", n: "문 열림", scope: "room" }], entries: [{ id: "e1", n: "우물" }], tz: ["낮", "밤"], day: 1, logs: 0,
} as unknown as ToolBase;
const p = (k: ToolPut["k"], at: string, x: string, was: ToolPut["was"], to: ToolPut["to"]): ToolPut => ({ k, at, x, was, to });

describe("바꿀 것의 글", () => {
  it("누구의 무엇이 얼마에서 얼마로", () => {
    expect([p("bar", "c1", "hp", 100, 64), p("coin", "c1", "", 1000, 1200), p("ail", "c1", "a1", false, true), p("item", "c1", "i1", 0, 3), p("tz", "r1", "", 0, 1), p("flag", "r1", "f1", false, true), p("quest", "c1", "q1", "none", "done"), p("bond", "c1", "c2", 0, 30), p("petk", "c1", "", "p1", ""), p("cnt", "", "e:e1:w", 2, 0), p("act", "c1", "search", 2, 0)].map((x) => textOf(b, x))).toEqual([
      "체력 100 → 64", "코인 1,000 → 1,200", "상태이상 출혈 걸림", "붕대 +3", "시간대 낮 → 밤", '플래그 "문 열림" 꺼짐 → 켜짐', '퀘스트 "배달" 안 받음 → 완료', "유대 새벽 0 → 30", "펫 고양이 없앰", '진입 횟수 "우물" 돌려줌', "행동 횟수 탐색 충전",
    ]);
    expect([ownerOf(b, "c1"), ownerOf(b, "r1"), ownerOf(b, "")]).toEqual(["이슬", "마당", ""]);
    expect([valText(b, "tz", 1), valText(b, "flag", true), valText(b, "quest", "got"), valText(b, "petk", "p1"), valText(b, "coin", 1200)]).toEqual(["밤", "켜짐", "진행 중", "고양이", "1,200"]);
    expect([manyText(b, { what: "coin", x: "", n: -5 }), manyText(b, { what: "item", x: "i1", n: 2 }), manyText(b, { what: "act", x: "", n: 0 })]).toEqual(["코인 −5", "붕대 +2", "행동 횟수 충전"]);
  });
  it("같이 일어나는 일 — 끝에 닿을 때 · 단계가 바뀔 때 · 일차를 올릴 때만", () => {
    expect(bigOf(b, p("bar", "c1", "hp", 50, 0))).toContain("사망");
    expect(bigOf(b, p("bar", "c1", "hp", 50, 1))).toBe("");
    expect(bigOf(b, p("bar", "c1", "pol", 50, 100))).toContain("변이 시작");
    expect(bigOf(b, p("bar", "c1", "pol", 50, 0))).toBe("");
    expect(bigOf(b, p("bar", "c1", "men", 50, 0))).toBe("");
    expect(bigOf(b, p("favor", "c1", "m1", 10, 49))).toBe("");
    expect(bigOf(b, p("favor", "c1", "m1", 10, 50))).toContain('"낯섦" → "친함"');
    expect(bigOf(b, p("bond", "c1", "c2", 40, 10))).toContain('"동료" → "지인"');
    expect(bigOf(b, p("quest", "c1", "q1", "got", "done"))).toContain("보상 없이");
    expect(bigOf(b, p("day", "", "", 1, 3))).toContain("3일차 줄");
    expect(bigOf(b, p("day", "", "", 3, 1))).toContain("숫자만");
  });
});

it("되돌릴 수 있는 것은 값이 하나인 것만", () => {
  expect((["bar", "flag", "quest", "tz"] as const).map(undoable)).toEqual([true, true, true, true]);
  expect((["item", "life", "petk", "mad", "day"] as const).map(undoable)).toEqual([false, false, false, false, false]);
});

it("읽기: 같은 열쇠 둘 · 아이템 빼기 · 모르는 종류 · 빈 것은 통째로 안 받아요", () => {
  const read = (...puts: unknown[]) => readTool({ puts, many: [], why: "", tell: true });
  expect(read(p("bar", "c1", "hp", 50, 60))?.puts).toHaveLength(1);
  expect(read(p("bar", "c1", "hp", 50, 60), p("bar", "c1", "hp", 50, 70))).toBeNull();
  expect(read(p("item", "c1", "i1", 0, -1))).toBeNull();
  expect(read({ k: "owner", at: "c1", x: "", was: 0, to: 1 })).toBeNull();
  expect(read()).toBeNull();
  expect(keyOf({ k: "item", at: "c1", x: "i1", g: 2 })).toBe("item|c1|i1|2");
});

it("최근 고친 것의 글 — 목록은 종류와 이름 · 설정은 칸 이름 · 많으면 외 N개", () => {
  expect(whatOf({ k: "list", what: ["item:붕대", "cfg:item"] })).toBe("아이템 붕대 · 설정");
  expect(whatOf({ k: "set", what: ["approve", "없는 칸"] })).toMatch(/ · 설정$/);
  expect(whatOf({ k: "entry", what: ["우물: 밤", "flag:문 열림", "cfg:order"] })).toBe("우물: 밤 · 플래그 문 열림 · 순서");
  expect(whatOf({ k: "place", what: ["가", "나", "다", "라", "마", "마"] })).toBe("가 · 나 · 다 · 라 외 1개");
});

it("주소 — GM 도구에서는 폰의 아래 탭이 숨고 홈 커서가 쉬어요", () => {
  expect(ROUTES.worldTool("b1", "w1", { s: "chr", c: "c 1" })).toBe("/b/b1/w1/tool?s=chr&c=c%201");
  expect(["/b/b1/w1/tool", "/b/b1/w1/blocks"].map((x) => restsAt(x, { home: 0, rest: 0 }))).toEqual([true, true]);
});
