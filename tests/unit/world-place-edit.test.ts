import { describe, expect, it } from "vitest";
import { MAP_EDIT, PLACE } from "@/lib/world/limits";
import { LISTS_0 } from "@/lib/world/items";
import type { ListBase, Raw } from "@/lib/world/lists/spec";
import { checkPlace, comeTo, newPlace, placeBaseCtx, placeBlocks, placeCtx, placeMarks, reachOf, type PlaceWorld } from "@/lib/world/placeEdit/check";
import { editFace, freeSpot, pinAt, pinSize } from "@/lib/world/placeEdit/face";
import { noPlacePics, placeDataOf, placeDefOf, placeLinksOf, placeOpenOf, placePics, placeUsesIn, startIn, tidyLinks, type PlaceOpen } from "@/lib/world/placeEdit/form";
import { placeTabs } from "@/lib/world/placeEdit/spec";
import { mapFieldsOf } from "@/lib/world/engine/places";
import { readSys } from "@/lib/world/rollRules";
import { RULES_0 } from "@/lib/world/rules";
import { PE } from "@/lib/world/textPlaceEdit";

/** 장소 · 지도 편집의 셈(W9-③) — DB 없이. 진짜 문은 tests/db/world-place-edit.test.ts */
const BASE: ListBase = { rules: RULES_0, lists: LISTS_0, sys: readSys({ sys: { map: true } }), crit: "x2", craft: "prob", grades: [], names: {}, skills: 0, infos: [], flags: [{ id: "f1", n: "문 열림" }], places: [], tz: ["낮", "밤"], chars: [] };
const mk = (id: string, d: Raw = {}, o: Partial<PlaceOpen> = {}): PlaceOpen => {
  const isArea = o.isArea === true;
  const c = placeCtx(placeBaseCtx(BASE, []), { id, isArea });
  return { id, n: id, isArea, rev: 1, draft: false, d: { ...newPlace(isArea, c), ...(isArea ? {} : { text: "글" }), ...d }, ...o };
};
const to = (...l: [string, string?][]) => ({ links: l.map(([p, d = "both"]) => ({ p, d })) });
const pin = (o: Raw) => ({ pin: { m: "always", conds: [], x: 50, y: 50, c: null, s: "", z: 100, ...o } });
const world = (list: PlaceOpen[], o: Partial<PlaceWorld> = {}): PlaceWorld => ({ list, ways: [], opened: new Set(), linkOnly: true, mapOn: true, ...o });
const why = (o: PlaceOpen, w: PlaceWorld) => placeBlocks(checkPlace(o, placeBaseCtx(BASE, w.list), w).faults, o.draft).map((f) => `${f.k}: ${f.why}`);

describe("장소 하나의 검사", () => {
  it("새 장소는 이름 · 지문만 채우면 고칠 것이 없어요(첫 장소는 이을 곳이 없으니까) · 두 번째부터는 갈 방법이 있어야", () => {
    const a = mk("a");
    expect(why(a, world([a]))).toEqual([]);
    expect(why({ ...a, d: { ...a.d, text: "" } }, world([a])).length).toBe(1);
    const b = mk("b");
    expect(why(b, world([a, b]))).toEqual([`links: ${PE.why.noLink}`]);
    expect(why(b, world([a, b], { linkOnly: false }))).toEqual([]);
    const hid = mk("b", pin({ m: "none" }));
    expect(why(hid, world([a, hid], { linkOnly: false }))).toEqual([`pin.m: ${PE.why.noWay}`]);
    expect(why(hid, world([a, hid], { linkOnly: false, ways: [{ from: null, to: "b", cond: false }] }))).toEqual([]);
    const from = mk("a", to(["b"]));
    expect(why(b, world([from, b]))).toEqual([]);
  });
  it("덜 채움이면 빈 칸은 안 막고, 틀린 값은 막아요", () => {
    const d = mk("a", { text: "", ...pin({ m: "cond" }) }, { draft: true });
    expect(why(d, world([d]))).toEqual([]);
    expect(why({ ...d, draft: false }, world([d])).length).toBe(2);
    expect(why({ ...d, d: { ...d.d, unlock: "flag", unlock_flag: "f1", conds: [{ what: "flag", name: "f1", st: "off", cmp: "eq", val: 0 }], lock: "잠김" } }, world([d]))).toEqual([`conds: ${PE.why.never}`]);
  });
  it("이름은 띄어쓰기 · 큰 글자를 안 가려요 · 다른 겹의 연결 · 두 번 이은 줄 · 처음 장소가 빈 지역은 괜찮음 · 효과가 여는데 처음부터 열린 곳", () => {
    const [r, x, y] = [mk("r", {}, { isArea: true }), mk("x", { area: "r" }), mk("y")];
    const w = world([r, x, y], { linkOnly: false });
    expect(why({ ...y, n: "X" }, w)[0]).toMatch(/^n: /);
    expect(why({ ...y, d: { ...y.d, ...to(["x"]) } }, w).length).toBe(1);
    expect(why({ ...x, d: { ...x.d, ...to(["y"]) } }, w).length).toBe(1);
    expect(why({ ...y, d: { ...y.d, ...to(["r"], ["r", "one"]) } }, w).length).toBe(1);
    expect(why(r, w), "비우면 안쪽 첫 장소").toEqual([]);
    expect([startIn(r, w.list)?.id, startIn({ ...r, d: { ...r.d, area_start: "y" } }, w.list)?.id]).toEqual(["x", "x"]);
    expect(why(y, { ...w, opened: new Set(["y"]) })).toEqual([`unlock: ${PE.why.opened}`]);
  });
});

describe("점검 · 길 · 쓰는 곳", () => {
  it("나갈 길 없음 · 조건 걸린 길뿐 · 나올 길 없는 지역 · 안쪽이 빈 지역 — 덜 채운 곳은 없는 셈", () => {
    const hub = mk("hub", to(["end", "one"], ["lock", "both"], ["ship"]));
    const lock = mk("lock");
    const end = mk("end");
    const ship = mk("ship", { area_start: "deck" }, { isArea: true });
    const deck = mk("deck", { area: "ship" });
    const got = placeMarks(world([hub, lock, end, ship, deck, mk("empty", {}, { isArea: true })]));
    expect(Object.fromEntries(got)).toEqual({ end: "none", deck: "none", ship: "area", empty: "empty" });
    const cost = mk("hub", { ...hub.d, cost: { on: true, rows: [{ k: "coin", x: "", n: 3 }] } });
    expect(placeMarks(world([cost, lock])).get("lock")).toBe("cond");
    expect(placeMarks(world([mk("a", to(["b"])), mk("b", {}, { draft: true })])).size).toBe(0);
    expect(placeMarks(world([mk("a"), mk("r", { area_start: "in" }, { isArea: true, draft: true }), mk("in", { area: "r" })])).size, "덜 채운 지역의 안쪽도 없는 셈").toBe(0);
  });
  it("갈 수 있는 곳 · 이어 온 길 · 쓰는 곳", () => {
    const list = [mk("a", to(["b"], ["c", "one"])), mk("b"), mk("c", { kick: true, kick_to: "b", ...to(["b"]) }), mk("r", { area_start: "in" }, { isArea: true }), mk("in", { area: "r" })];
    const links = placeLinksOf(list);
    expect([reachOf("a", links), reachOf("b", links), reachOf("c", links)]).toEqual([["b", "c"], ["a", "c"], ["b"]]);
    expect(comeTo("b", links).map((l) => l.a)).toEqual(["a", "c"]);
    expect(placeUsesIn("b", list, "b").map((u) => `${u.at}:${u.id}`)).toEqual(["start:", "link:a", "link:c", "place:c"]);
    expect(placeUsesIn("r", list, "").map((u) => u.at)).toEqual(["area"]);
    expect(placeUsesIn("in", list, "").map((u) => u.at)).toEqual(["place"]);
  });
  it("지역이 바뀐 장소의 연결은 양쪽에서 빠져요 · 아직 안 고른 줄과 없는 곳을 가리키는 줄은 그대로", () => {
    const list = tidyLinks([mk("r", {}, { isArea: true }), mk("a", to(["b"], ["r"], [""], ["gone"])), mk("b", { area: "r", ...to(["a"]) })]);
    expect(list.map((o) => (o.d.links as { p: string }[]).map((l) => l.p))).toEqual([[], ["r", "", "gone"], []]);
  });
});

describe("칸 묶음", () => {
  it("저장 → 읽기 → 저장이 같아요(배경의 맞춤 · 시간대 · 핀 · 지역)", () => {
    const a = mk("a", { bg: "f1", bg_at: { pc: { x: 10, y: 20, zoom: 120 } }, bg_tz: { 1: "f2" }, pic: "f3", ...pin({ x: 12, s: "heart", c: "#112233" }), conds: [{ what: "flag", name: "f1", st: "on", cmp: "eq", val: 0 }], lock: "잠김" });
    const back = placeOpenOf(placeDefOf(a), []);
    expect(placeDataOf(back)).toEqual(placeDataOf(a));
    expect(placePics(a)).toEqual([{ k: "bg", file: "f1" }, { k: "pic", file: "f3" }, { k: "bg_tz", file: "f2" }]);
    expect(placePics({ ...a, d: noPlacePics(a.d) })).toEqual([]);
  });
  it("탭 — 장소 여섯 · 지역 넷(쓰는 곳은 화면이 더해요)", () => {
    expect([placeTabs(false).map((t) => t.id), placeTabs(true).map((t) => t.id)]).toEqual([["base", "in", "open", "move", "eff", "pin"], ["base", "open", "move", "pin"]]);
  });
});

describe("지도 그리기", () => {
  const look = mapFieldsOf(null).pins!;
  it("그 겹의 핀만 · 핀 없는 장소는 따로 · 처음부터 안 보이는 핀은 흐리게 · 서로 이은 줄은 하나로", () => {
    const list = [mk("a", { kind: "camp", ...to(["b", "one"], ["c", "one"], ["n"]) }), mk("b", to(["a", "one"])), mk("c", { unlock: "flag", unlock_flag: "f1" }), mk("n", pin({ m: "none" })), mk("r", { area_start: "in" }, { isArea: true }), mk("in", { area: "r" })];
    const out = editFace(list, "", look);
    expect(out.pins.map((p) => [p.id, p.seen])).toEqual([["a", "yes"], ["b", "yes"], ["c", "q"], ["r", "yes"]]);
    expect(out.pins[0]!.pin).toMatchObject({ s: "square" });
    expect(out.pins[3]!.area).toEqual({ inner: 1, start: "in" });
    expect(out.lines).toEqual([{ a: "a", b: "b", one: false, unk: false }, { a: "a", b: "c", one: true, unk: true }]);
    expect(out.bare.map((o) => o.id)).toEqual(["n"]);
    expect(editFace(list, "r", look).pins.map((p) => p.id)).toEqual(["in"]);
  });
  it("새 핀은 보던 곳에서 가장 가까운 빈자리 · 300개를 놓아도 범위 안 · 자리 · 크기는 끝에서 멈춤", () => {
    expect(freeSpot({ x: 30, y: 40 }, [])).toEqual({ x: 30, y: 40 });
    const one = freeSpot({ x: 30, y: 40 }, [{ x: 30, y: 40 }]);
    expect(Math.hypot(one.x - 30, one.y - 40)).toBeGreaterThanOrEqual(MAP_EDIT.off);
    const taken: { x: number; y: number }[] = [];
    for (let i = 0; i < 300; i++) taken.push(freeSpot({ x: 50, y: 50 }, taken));
    expect(taken.every((p) => p.x >= PLACE.pin.x.min && p.x <= PLACE.pin.x.max && p.y >= PLACE.pin.y.min && p.y <= PLACE.pin.y.max)).toBe(true);
    expect(new Set(taken.slice(0, 80).map((p) => `${p.x},${p.y}`)).size).toBe(80);
    expect([pinAt(-5, 120), pinSize(999), pinSize(1)]).toEqual([{ x: 2, y: 97 }, 300, 50]);
  });
});
