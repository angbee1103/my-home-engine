import { describe, expect, it } from "vitest";
import { readEntry, type Entry } from "@/lib/world/engine/blocks";
import { boardBase, mapMove, newOut, press, type BChar, type Board } from "@/lib/world/engine/run";
import {
  inLayer, kickDest, kickedOut, lookIn, moveCheck, nearIds, placeData, placeOpen, readPlace, startOf, stuckPlaces, tidyAreas,
  type LookCtx, type PlaceDef, type PlaceLink,
} from "@/lib/world/engine/places";
import { check1, type CondCtx } from "@/lib/world/engine/cond";
import type { Kit, Sheet } from "@/lib/world/engine/types";
import { methodOf, LISTS_0 } from "@/lib/world/items";
import { RULES_0 } from "@/lib/world/rules";
import { ROLL_0, readSys } from "@/lib/world/rollRules";

/**
 * 지역(지도 속 지도) · 내보내기 · 연결된 곳만 지도에 · 장소 열기(W5-② · D6c · D11 9-1 ~ 9-5 · D11-W5-2) — DB 없이 엔진만으로.
 * 진짜 문 · DB 규칙은 tests/db/world-area.test.ts
 */
const NOW = Date.UTC(2026, 11, 20, 3);
function kitOf(): Kit {
  let n = 0;
  const rules = { ...RULES_0, bars: { ...RULES_0.bars, pol: { ...RULES_0.bars.pol, on: true } } };
  return { rules, item: (id) => (id === "key" ? ({ id: "key", n: "열쇠" } as ReturnType<Kit["item"]>) : undefined), method: (c) => methodOf(LISTS_0, c), now: NOW, roll: (_a, m) => m, id: () => `id-${++n}`, battle: false };
}
const sheet = (id: string, o: Partial<Sheet> = {}): Sheet => ({ id, name: id, alive: true, stats: {}, traits: {}, bars: { hp: 100, pol: 0, men: 100 }, money: 10, bag: [], fx: [], held: {}, claims: [], ...o });
const ch = (id: string): BChar => ({ id, name: id, owner: `u-${id}`, alive: true, busy: null });
const P = (id: string, name: string, data: Record<string, unknown> = {}, o: { area?: string; isArea?: boolean } = {}): PlaceDef =>
  readPlace({ id, name, kind: "normal", ord: 0, rev: 1, data, is_area: o.isArea === true, area_id: o.area ?? null });
const flagC = (name: string, st: "on" | "off" = "on") => ({ what: "flag", name, st, cmp: "eq", val: 0 });
const keyC = { what: "item", name: "key", st: "", cmp: "ge", val: 1 };

// 바깥: 마당 · 상점 · 폐병원(지역 — 해금 전 · 오염도 50 이하 · 방 전원) / 안: 1층(처음 · 나갈 수 있음) · 2층 · 지하(나갈 수 있음 · 열쇠가 있어야 · 내보내기)
const LIST: PlaceDef[] = [
  P("yard", "마당"),
  P("shop", "상점"),
  P("ruin", "폐병원", { unlock: "flag", unlock_flag: "open", conds: [{ what: "bar", name: "pol", st: "", cmp: "le", val: 50 }], who: "all", lock: "오염된 사람은 못 들어가요", area_start: "f1", near_only: true, text: "버려야 할 지문", cost: { on: true, rows: [{ k: "coin", n: 3 }] } }, { isArea: true }),
  P("f1", "1층", { can_exit: true, text: "로비" }, { area: "ruin" }),
  P("f2", "2층", { text: "복도" }, { area: "ruin" }),
  P("b1", "지하", { can_exit: true, conds: [keyC], lock: "열쇠가 있어야 해요", kick: true, kick_to: "f1" }, { area: "ruin" }),
];
const LINKS0: PlaceLink[] = [
  { a: "yard", b: "shop", dir: "both" },
  { a: "yard", b: "ruin", dir: "both" },
  { a: "f1", b: "f2", dir: "both" },
  { a: "f1", b: "b1", dir: "both" },
  { a: "yard", b: "f2", dir: "both" }, // 다른 겹 — 버려져야 해요(P24)
];
const { list: PLACES, links: LINKS } = tidyAreas(LIST, LINKS0);
const BY = new Map(PLACES.map((p) => [p.id, p]));
const cond = (on: string[] = [], place: string | null = null) => (c: Sheet | null): CondCtx => ({ char: c, flagOn: (f, x) => on.includes(f) || on.includes(`${f}@${x}`), roomN: 1, sysOn: () => true, kit: kitOf(), place });
const look = (chars: Sheet[], on: string[] = []): LookCtx => ({ chars, cond: cond(on) });
const go = (from: string | null, to: string, chars: Sheet[], on: string[] = [], linkOnly = true) =>
  moveCheck({ from, to: BY.get(to), links: LINKS, linkOnly, look: look(chars, on), movers: chars, by: BY });

describe("지역 칸 읽기", () => {
  it("지역 줄에는 지문 · 비용 · 배경이 없고 처음 장소 · 연결된 곳만이 있어요 · 안쪽 장소는 나갈 수 있음 · 내보내기", () => {
    const r = BY.get("ruin")!;
    expect([r.isArea, r.area, r.text, r.cost.on, r.areaStart, r.nearOnly]).toEqual([true, null, "", false, "f1", true]);
    const b1 = BY.get("b1")!;
    expect([b1.isArea, b1.area, b1.canExit, b1.kick, b1.kickTo]).toEqual([false, "ruin", true, true, "f1"]);
    expect(BY.get("f2")!.canExit).toBe(false);
    // 지역 줄의 kick 칸 · 바깥 장소의 can_exit는 떨어져 나가요
    const odd = P("x", "x", { kick: true, can_exit: true }, { isArea: true });
    expect([odd.kick, odd.canExit]).toEqual([false, false]);
    expect(placeData(b1)).toMatchObject({ can_exit: true, kick: true, kick_to: "f1" });
    expect(placeData(BY.get("ruin")!)).toMatchObject({ area_start: "f1", near_only: true });
  });
  it("없는 지역을 가리키는 안쪽 장소는 바깥으로 · 다른 겹끼리 연결은 버려요(P24)", () => {
    const got = tidyAreas([P("a", "가", {}, { area: "none" }), P("b", "나")], [{ a: "a", b: "b", dir: "both" }]);
    expect(got.list[0]!.area).toBeNull();
    expect(got.links.length).toBe(1);
    expect(LINKS.some((l) => l.a === "yard" && l.b === "f2"), "바깥 ↔ 안쪽 연결").toBe(false);
    expect(LINKS.length).toBe(4);
    expect(startOf(BY.get("ruin")!, BY)?.id).toBe("f1");
  });
  it("늘 보이고 처음부터 열린 곳 — 안쪽 장소는 지역도 그래야(DB 규칙 w_place_open2와 같은 셈)", () => {
    expect(placeOpen(BY.get("f1")!, BY), "지역이 해금 전").toBe(false);
    expect(placeOpen(BY.get("yard")!, BY)).toBe(true);
    const open = new Map(BY).set("ruin", { ...BY.get("ruin")!, unlock: "open" as const });
    expect(placeOpen(BY.get("f1")!, open)).toBe(true);
  });
});

describe("처음 장소가 비었거나 못 쓰는 지역(확인 2026-12-31)", () => {
  const a = sheet("a");
  const hut = (o: Record<string, unknown>, inner: PlaceDef[]) => new Map([P("out", "바깥"), P("hut", "오두막", o, { isArea: true }), ...inner].map((p) => [p.id, p]));
  const step = (by: ReadonlyMap<string, PlaceDef>, to = "hut") => moveCheck({ from: "out", to: by.get(to), links: [], linkOnly: false, look: look([a]), movers: [a], by });
  it("안 골랐거나 밖으로 옮겨진 곳이면 안쪽 첫 장소로(핀 없는 곳은 빼고) · 다른 안쪽 장소로 바로는 여전히 못 들어가요", () => {
    const inner = [P("hid", "다락", { pin: { m: "none" } }, { area: "hut" }), P("r1", "거실", {}, { area: "hut" }), P("r2", "부엌", {}, { area: "hut" })];
    for (const start of ["", "out"]) {
      const by = hut({ area_start: start }, inner);
      expect(step(by)).toMatchObject({ ok: true, to: { id: "r1" } });
      expect(step(by, "r1")).toMatchObject({ ok: true });
      expect(step(by, "r2")).toEqual({ ok: false, why: "area_inside" });
    }
    expect(step(hut({ area_start: "r2" }, inner))).toMatchObject({ ok: true, to: { id: "r2" } });
  });
  it("안쪽이 비었거나 처음 장소가 노는 화면에 없으면(덜 채움) 까닭을 말해요 · 안 보이는 지역은 없는 것과 같은 답", () => {
    expect(step(hut({}, []))).toEqual({ ok: false, why: "area_empty" });
    expect(step(hut({ area_start: "draft" }, [P("r1", "거실", {}, { area: "hut" })]))).toEqual({ ok: false, why: "area_empty" });
    expect(step(hut({ pin: { m: "none" } }, []))).toEqual({ ok: false, why: "place_gone" });
  });
});

describe("지역을 따라 보이나(P21 · Y74)", () => {
  const a = sheet("a");
  it("지역이 해금 전이면 바깥엔 ? · 안쪽 장소는 아예 안 보여요", () => {
    expect(lookIn(BY.get("ruin")!, BY, look([a]))).toBe("q");
    expect(lookIn(BY.get("f1")!, BY, look([a]))).toBe("no");
    expect(lookIn(BY.get("f1")!, BY, look([a], ["open"]))).toBe("yes");
    expect(lookIn(BY.get("f1")!, BY, look([], ["open"]), true, () => "world"), "구경꾼도 세계 플래그로 열린 지역이면").toBe("yes");
  });
});

describe("들어가기 · 안에서 · 나가기(D6c 5장)", () => {
  const a = sheet("a");
  const dirty = sheet("d", { bars: { hp: 100, pol: 80, men: 100 } });
  it("지역을 고르면 처음 장소로 · 지역 조건 + 처음 장소 · 연결은 지역 줄로", () => {
    expect(go("yard", "ruin", [a])).toMatchObject({ ok: false, why: "place_q" });
    expect(go("yard", "ruin", [a], ["open"]), JSON.stringify(go("yard", "ruin", [a], ["open"]))).toMatchObject({ ok: true, to: { id: "f1" } });
    expect(go("shop", "ruin", [a], ["open"]), "연결된 곳만 — 상점은 지역과 안 이어짐").toMatchObject({ ok: false, why: "no_link" });
    expect(go("shop", "ruin", [a], ["open"], false)).toMatchObject({ ok: true });
  });
  it("지역 조건이 안 맞으면 막힘(P25) · 방 전원 — 한 명이라도 오염되면", () => {
    expect(go("yard", "ruin", [dirty], ["open"])).toEqual({ ok: false, why: "place_locked", msg: "오염된 사람은 못 들어가요" });
    expect(go("yard", "ruin", [a, dirty], ["open"])).toMatchObject({ ok: false, why: "place_locked" });
  });
  it("안에서 옮기기는 지역 조건을 다시 안 봐요 · 처음 장소가 아닌 안쪽 장소로 바로는 못 들어가요(Y3)", () => {
    expect(go("f1", "f2", [dirty], ["open"])).toMatchObject({ ok: true, to: { id: "f2" } });
    expect(go("yard", "f2", [a], ["open"], false)).toEqual({ ok: false, why: "area_inside" });
    expect(go(null, "f2", [a], ["open"])).toEqual({ ok: false, why: "area_inside" });
    expect(go("f1", "b1", [a], ["open"])).toMatchObject({ ok: false, why: "place_locked", msg: "열쇠가 있어야 해요" });
  });
  it("나가기는 나갈 수 있는 곳에서만(P23) · 연결은 지역 줄에 이어진 바깥만", () => {
    expect(go("f2", "yard", [a], ["open"])).toEqual({ ok: false, why: "area_exit", msg: "1층 · 지하" });
    expect(go("f1", "yard", [a], ["open"])).toMatchObject({ ok: true, to: { id: "yard" } });
    expect(go("f1", "shop", [a], ["open"]), "상점은 폐병원과 안 이어짐").toMatchObject({ ok: false, why: "no_link" });
    expect(go("f1", "shop", [a], ["open"], false)).toMatchObject({ ok: true });
  });
});

describe("연결된 곳만 지도에(Y7 · D11 9-5)", () => {
  it("지금 장소 + 갈 수 있게 이어진 곳 + 내 방이 있는 곳 · 여기서 가기만은 가는 쪽에서만", () => {
    expect([...nearIds("f1", LINKS, [])].sort()).toEqual(["b1", "f1", "f2"]);
    expect([...nearIds("f2", LINKS, [])].sort(), "2층에서는 지하가 안 보여요(장면 11)").toEqual(["f1", "f2"]);
    expect([...nearIds("f2", LINKS, ["b1"])].sort(), "내 방이 있는 곳은 보여요").toEqual(["b1", "f1", "f2"]);
    expect([...nearIds("a", [{ a: "b", b: "a", dir: "one" }], [])]).toEqual(["a"]);
    expect([...nearIds("b", [{ a: "b", b: "a", dir: "one" }], [])].sort()).toEqual(["a", "b"]);
  });
  it("바깥 지도에서 지역 안의 방은 지역으로 셈해요", () => {
    expect(inLayer(BY.get("f2"), null)).toBe("ruin");
    expect(inLayer(BY.get("f2"), "ruin")).toBe("f2");
    expect(inLayer(BY.get("yard"), "ruin")).toBeNull();
  });
});

describe("내보내기(Y6 · D11 9-3)", () => {
  const x = (s: Sheet, on: string[] = []) => cond(on)(s);
  it("플래그(그 캐릭터만) · 아이템 조건만 봐요 — 스탯 · 상태는 들어올 때만 · 지역 줄은 안 내보내요", () => {
    const has = sheet("a", { bag: [{ id: "k1", item: "key", n: 1, grade: null, slot: null, at: 0, until: null, left: null, ord: 0 }] as Sheet["bag"] });
    const none = sheet("b");
    const b1 = BY.get("b1")!;
    expect(kickedOut(b1, x(has), () => true)).toBe(false);
    expect(kickedOut(b1, x(none), () => true)).toBe(true);
    const flagged = P("p", "p", { kick: true, conds: [flagC("cf"), flagC("rf"), { what: "bar", name: "pol", st: "", cmp: "le", val: 10 }] });
    const dirty = sheet("c", { bars: { hp: 100, pol: 90, men: 100 } });
    expect(kickedOut(flagged, x(dirty, ["cf@c"]), (f) => f === "cf"), "방 플래그 · 상태는 안 봐요").toBe(false);
    expect(kickedOut(flagged, x(dirty, []), (f) => f === "cf")).toBe(true);
    expect(kickedOut({ ...flagged, kick: false }, x(dirty, []), () => true), "스위치를 끈 곳").toBe(false);
  });
  it("내보낼 곳: kick_to → 여기서 가기로 이어진 들어갈 수 있는 곳 → 그 지역의 처음 장소 → 세계의 처음 장소", () => {
    expect(kickDest(BY.get("b1")!, BY, LINKS, "yard", () => true)?.id).toBe("f1");
    const noTo = { ...BY.get("b1")!, kickTo: "" };
    expect(kickDest(noTo, BY, LINKS, "yard", () => true)?.id).toBe("f1");
    const out = P("o", "밖", { kick: true });
    const by = new Map(BY).set("o", out);
    expect(kickDest(out, by, [{ a: "o", b: "shop", dir: "both" }], "yard", (q) => q.id !== "shop")?.id, "들어갈 수 없으면 처음 장소").toBe("yard");
    expect(kickDest(out, by, [{ a: "o", b: "shop", dir: "both" }], "yard", () => true)?.id).toBe("shop");
  });
});

describe("나가는 길 점검에 지역 · 내보내기(D11-W5-2 6장 7번)", () => {
  it("지역 안에 나갈 수 있는 곳이 없고 밖으로 보내는 [이동]도 없으면 area · 비용의 아이템이 조건에도 있으면 kick", () => {
    const sealed = tidyAreas(
      [P("yard", "마당"), P("box", "상자", { area_start: "in" }, { isArea: true }), P("in", "안", {}, { area: "box" }), P("trap", "덫", { kick: true, conds: [keyC], cost: { on: true, rows: [{ k: "item", x: "key", n: 1 }] } })],
      [{ a: "yard", b: "box", dir: "both" }, { a: "yard", b: "trap", dir: "both" }],
    );
    const got = stuckPlaces(sealed.list, sealed.links, true, []);
    expect(got.filter((s) => s.kind === "area").map((s) => s.id)).toEqual(["box"]);
    expect(got.filter((s) => s.kind === "kick").map((s) => s.id)).toEqual(["trap"]);
    expect(stuckPlaces(sealed.list, sealed.links, true, [{ from: "in", to: "yard", cond: false }]).some((s) => s.kind === "area"), "밖으로 보내는 [이동]이 있으면").toBe(false);
    expect(stuckPlaces(PLACES, LINKS, true, []).some((s) => s.kind === "area"), "폐병원은 1층 · 지하로 나가요").toBe(false);
  });
});

describe("판에서: [이동]으로 지역을 고르면 처음 장소 · 지도 이동은 나갈 수 있는 곳에서만 · 조건 \"장소\"에 지역", () => {
  const boardOf = (place: string, on: string[] = []): Board => ({
    room: "r1", sysName: "시스템", chars: [ch("a")], sheets: new Map([["a", sheet("a")]]),
    flags: { scope: new Map([["open", "world"]]), names: new Map([["open", "열림"]]), on: new Set(on) }, coin: "코인", counts: new Map(), bump: new Map(), mpcs: new Map(),
    run: null, roll: ROLL_0, sys: readSys({}), out: newOut(), ...boardBase(),
    place, places: new Map(BY), visited: new Set([place]), meta: { mode: "all", hidden: false }, roomsLeft: 10,
  });
  const entry = (blocks: unknown[]): Entry => readEntry({ id: "e1", place_id: null, name: "흐름", kind: "act", ord: 1, rev: 1, data: { blocks } });
  it("[이동: 폐병원] = 1층으로(조건 · 해금을 안 봐요)", () => {
    const b = boardOf("yard");
    press(b, kitOf(), entry([{ id: "m", t: "move", v: { place: "ruin", who: "room" } }]), "a");
    expect(b.place).toBe("f1");
    expect(b.out.lines.some((l) => l.text === "로비"), "처음 장소의 들어갈 때 지문").toBe(true);
  });
  it("지도 이동: 2층에서 마당 = area_exit · 1층에서는 됨", () => {
    const b2 = boardOf("f2", ["open"]);
    expect(mapMove(b2, kitOf(), BY.get("yard"), LINKS, true, "a")).toMatchObject({ ok: false, why: "area_exit" });
    const b1 = boardOf("f1", ["open"]);
    expect(mapMove(b1, kitOf(), BY.get("yard"), LINKS, true, "a")).toEqual({ ok: true });
    expect(b1.place).toBe("yard");
  });
  it("조건 \"방이 있는 장소\" = 지역을 고르면 그 지역 안 어디든", () => {
    const c = (place: string | null, area: string | null) => check1({ what: "place", name: "ruin", st: "", cmp: "eq", val: 0 }, { ...cond()(sheet("a")), place, area });
    expect([c("f2", "ruin"), c("yard", null)]).toEqual([true, false]);
  });
  it("효과 \"장소 열기\" = 그 장소의 해금 플래그를 켜요 · 처음부터 열린 곳은 건너뛰고 GM에게만 한 줄(Y73)", () => {
    const b = boardOf("yard");
    const fx = (pick: string) => ({ id: `e-${pick}`, t: "effect", v: { list: [{ k: "place_open", pick, tg: "me", parts: [], min: null, max: null, unit: "n", dur: "now", cond: "none" }], who: "presser" } });
    press(b, kitOf(), entry([fx("ruin"), fx("yard")]), "a");
    expect(b.out.flags.get("open")).toBe(true);
    expect(b.out.lines.filter((l) => l.scope === "gm").map((l) => l.text).join(" ")).toContain("해금할 것이 없는 장소");
  });
});
