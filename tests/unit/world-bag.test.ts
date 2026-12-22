import { describe, expect, it } from "vitest";
import { NO_FACE } from "@/lib/world/bag";
import { bagCells, bagPages, canAct, doingOf, firstShown, fxEnd, leftText, membersOf, nextEnd, withFaces } from "@/lib/world/bagView";
import { readFaces } from "@/lib/world/live";
import type { BagItem, FaceNews, PlayChar, PlayRoom, PlayView } from "@/lib/world/types";

/** 상태 칸의 "무엇을 보여 줄까"(W3-①) */
const NOW = Date.UTC(2026, 11, 1);
const it_ = (id: string, o: Partial<BagItem> = {}): BagItem => ({ id, item: id, n: id, c: 1, cat: "소모품", m: "use", rar: { n: "흔함", c: "gray" }, pic: null, d: "", when: "any", aim: false, slot: "", at: 0, unit: "turn", left: null, until: null, full: 5, grade: null, held: 0, quest: 0, questBy: [], give: true, ...o });
const bag = (n: number, max: number) => ({ bag: Array.from({ length: n }, (_, i) => it_(`b${i}`)), max });
const view = (o: object = {}) => ({ joined: true, gm: false, chars: [char()], world: { status: "live" }, ...o }) as unknown as PlayView;
const room = (o: object = {}) => ({ id: "r", chars: ["a"], done_at: null, ...o }) as unknown as PlayRoom;
const char = (o: object = {}) => ({ id: "a", mine: true, body: "ok", gone: false, ...o }) as unknown as PlayChar;

describe("가방의 칸과 쪽", () => {
  it("빈칸까지 20칸씩 · 제한이 없으면 가진 것 + 줄을 채우는 빈칸", () => {
    expect([bagPages(bag(3, 20)), bagPages(bag(3, 45)), bagPages(bag(0, 0)), bagPages(bag(41, 0))]).toEqual([1, 3, 1, 3]);
    expect([bagCells(bag(3, 10), 1).length, bagCells(bag(3, 45), 3).length, bagCells(bag(0, 0), 1).length, bagCells(bag(41, 0), 3).length]).toEqual([10, 5, 20, 4]);
    expect(bagCells(bag(21, 25), 2).map((x) => x?.id ?? null)).toEqual(["b20", null, null, null, null]);
    expect(bagPages(bag(23, 20)), "시작 아이템으로 넘치게 든 것도 다 보여요").toBe(2);
  });
});

describe("남은 길이의 글", () => {
  it("턴 · 시간 · 새것", () => {
    expect([leftText(it_("a"), NOW), leftText(it_("a", { left: 2 }), NOW), leftText(it_("a", { unit: "hour", full: 7200 }), NOW)]).toEqual(["5턴", "2턴", "2시간"]);
    expect(leftText(it_("a", { unit: "hour", left: 7200, until: new Date(NOW + 5_400_000).toISOString() }), NOW)).toBe("1시간 30분");
    const f = (o: object) => fxEnd({ ends: "turn", left: 3, until: null, ...o }, NOW);
    expect([f({}), f({ ends: "time", left: null, until: new Date(NOW + 60_000).toISOString() }), f({ ends: "worn" })]).toEqual(["3턴", "1분", "장착한 동안"]);
  });
  it("다음에 저절로 끝나는 때", () => {
    const c = (ms: number | null) => char({ face: { ...NO_FACE, end: ms === null ? null : new Date(ms).toISOString() } });
    expect([nextEnd([c(NOW + 9000), c(null), c(NOW + 5000)]), nextEnd([c(null)]), nextEnd([])]).toEqual([NOW + 5000, null, null]);
  });
});

describe("고른 물건으로 할 수 있는 일", () => {
  const go = (i: Partial<BagItem>, c = char(), r = room(), v = view()) => {
    const d = doingOf(v, r, c, it_("x", i));
    return [d.kind, d.why !== null, d.drop];
  };
  it("쓰는 방식마다 · 남의 가방 · 사망 · 완료한 방", () => {
    expect([go({}), go({ m: "learn" }), go({ m: "equip" }), go({ m: "mat" }), go({ m: "key" }), go({ when: "bat" })]).toEqual([["use", false, true], ["use", false, true], ["wear", false, true], [null, true, true], [null, true, false], ["use", true, true]]);
    expect([go({}, char({ mine: false })), go({}, char({ body: "dead" })), go({}, char(), room({ done_at: "2026-01-01" })), go({}, char(), room(), view({ world: { status: "done" } }))]).toEqual(Array(4).fill([null, true, false]));
  });
});

describe("누구를 보여 주나", () => {
  const names = (l: PlayChar[]) => l.map((c) => c.id).join("");
  const ch = (id: string, mine = false, o: object = {}) => char({ id, name: `이름${id}`, mine, ...o });
  const v = view({ chars: [ch("a"), ch("b"), ch("c", true), ch("d", true, { body: "dead" }), ch("e", false, { gone: true }), ch("f")] });
  const r = room({ chars: ["f", "d", "e", "a"] });
  it("멤버 목록: 이 방 = 방에 넣은 차례 · 세계 전체 = 들어온 차례 · 내 캐릭터 먼저 · 떠난 캐릭터는 빼요", () => {
    expect([names(membersOf(v, r, "room", "")), names(membersOf(v, r, "world", "")), names(membersOf(v, null, "room", ""))]).toEqual(["dfa", "cdabf", ""]);
    expect([names(membersOf(v, r, "world", " 이름B ")), names(membersOf(v, r, "room", "b"))]).toEqual(["b", ""]);
  });
  it("처음에는 이 방의 내 캐릭터 → 내 캐릭터 → 이 방의 첫 캐릭터", () => {
    const none = view({ chars: [ch("a"), ch("b")] });
    expect([firstShown(v, r)?.id, firstShown(v, room({ chars: ["a"] }))?.id, firstShown(none, room({ chars: ["b"] }))?.id, firstShown(none, null)?.id, firstShown(view({ chars: [] }), r)]).toEqual(["d", "c", "b", "a", undefined]);
  });
  it("이 방에 없는 내 캐릭터는 보기만 돼요", () => {
    const c = v.chars[2]!;
    expect([canAct(v, r, c), canAct(v, room({ chars: ["c"] }), c), canAct(v, null, c), canAct(v, room({ chars: ["c"], done_at: "x" }), c)]).toEqual([false, true, false, false]);
    expect(doingOf(v, r, c, it_("x"))).toMatchObject({ kind: null, drop: false, why: expect.stringContaining("이 방에 없는") });
  });
});

describe("바뀐 겉", () => {
  const news = (id: string, hp: number): FaceNews => ({ id, face: { ...NO_FACE, bars: { hp } }, stats: { s1: 6 }, traits: {} });
  it("온 것만 얹고 나머지는 그대로예요", () => {
    const list = [char({ id: "a", stats: { s1: 5 } }), char({ id: "b" })];
    const got = withFaces(list, new Map([["a", news("a", 40)]]));
    expect([got[0]!.face.bars.hp, got[0]!.stats.s1, got[1] === list[1]]).toEqual([40, 6, true]);
  });
  it("모양이 틀린 소식은 버려요", () => {
    expect(readFaces({ c: [news("a", 1), { ...news("b", 1), face: null }, { id: 3 }, null, { ...news("c", 1), stats: { s1: "x" } }] }).map((n) => n.id)).toEqual(["a"]);
    for (const x of [null, {}, { c: 3 }, "x"]) expect(readFaces(x)).toEqual([]);
    expect(readFaces({ c: [{ ...news("a", 1), face: { ...NO_FACE, worn: [{ slot: "e1", at: 0, n: "칼", evil: 1 }, { at: 1 }] } }] })[0]!.face.worn).toEqual([{ slot: "e1", at: 0, n: "칼", pic: null }]);
    const fx = { id: "x", k: "stat", pick: "s1", amt: 2, unit: "n", from: "물약", ends: "turn", left: 3, until: null, good: true, on: true };
    expect(readFaces({ c: [{ ...news("a", 1), face: { ...NO_FACE, fx: [fx, { ...fx, k: "evil" }, { ...fx, k: "toString" }, { ...fx, amt: "9" }, null] } }] })[0]!.face.fx).toEqual([fx]);
  });
});
