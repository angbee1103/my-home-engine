import { describe, expect, it } from "vitest";
import { readEntry, type Entry } from "@/lib/world/engine/blocks";
import { answer, boardBase, mapMove, moveWhy, newOut, press, voidRun, type BChar, type Board } from "@/lib/world/engine/run";
import { costLack, linked, moveCheck, payCost, placeLook, readMapRules, readPlace, type PlaceDef, type PlaceLink } from "@/lib/world/engine/places";
import { check1 } from "@/lib/world/engine/cond";
import type { Kit, Sheet } from "@/lib/world/engine/types";
import { methodOf, LISTS_0 } from "@/lib/world/items";
import { RULES_0 } from "@/lib/world/rules";
import { ROLL_0, readSys } from "@/lib/world/rollRules";
import { readFlow } from "@/lib/world/flowCards";

/** 장소 · 연결 · 지도 이동 · [이동] 블록(W5-①) — DB 없이 판만으로. 진짜 문은 tests/db/world-place.test.ts */
const NOW = Date.UTC(2026, 11, 19, 3);
function kitOf(dice: number[] = []): Kit {
  let n = 0;
  const q = [...dice];
  return { rules: RULES_0, item: (id) => (id === "key" ? ({ id: "key", n: "열쇠" } as ReturnType<Kit["item"]>) : undefined), method: (c) => methodOf(LISTS_0, c), now: NOW, roll: (_a, m) => q.shift() ?? m, id: () => `id-${++n}`, battle: false };
}
const sheet = (id: string, o: Partial<Sheet> = {}): Sheet => ({ id, name: id, alive: true, stats: {}, traits: {}, bars: { hp: 100, pol: 0, men: 100 }, money: 10, bag: [], fx: [], held: {}, claims: [], ...o });
const ch = (id: string, o: Partial<BChar> = {}): BChar => ({ id, name: id === "a" ? "하나" : id === "b" ? "두리" : "세나", owner: `u-${id}`, alive: true, busy: null, ...o });
const P = (id: string, name: string, data: Record<string, unknown> = {}): PlaceDef => readPlace({ id, name, kind: "normal", ord: 0, rev: 1, data });
const PLACES = [
  P("gate", "검문소", { text: "검문관이 손짓한다.", when: "first" }),
  P("bunker", "벙커", { text: "문이 닫힌다.", when: "every", conds: [{ what: "flag", name: "pass", st: "on", cmp: "eq", val: 0 }], who: "all", lock: "검문을 마쳐야 해요" }),
  P("iso", "격리실"),
  P("alley", "뒷골목", { pin: { m: "none" } }),
  P("secret", "연구실", { unlock: "flag", unlock_flag: "lab", cost: { on: true, rows: [{ k: "coin", n: 5 }, { k: "item", x: "key", n: 1 }, { k: "act", x: "search", n: 1 }] } }),
  P("hall", "안내소", { pin: { m: "cond", conds: [{ what: "flag", name: "tut", st: "on", cmp: "eq", val: 0 }] } }),
];
const LINKS: PlaceLink[] = [
  { a: "gate", b: "bunker", dir: "one" },
  { a: "gate", b: "secret", dir: "both" },
];
function boardOf(chars = ["a", "b"], o: Partial<Board> = {}, sheets: Record<string, Partial<Sheet>> = {}): Board {
  return {
    room: "r1", sysName: "시스템", chars: chars.map((c) => ch(c)), sheets: new Map(chars.map((c) => [c, sheet(c, sheets[c])])),
    flags: { scope: new Map([["pass", "room"], ["lab", "world"], ["tut", "char"]]), names: new Map(), on: new Set() }, coin: "코인", counts: new Map(), bump: new Map(), mpcs: new Map(),
    run: null, roll: ROLL_0, sys: readSys({}), out: newOut(), ...boardBase(),
    place: "gate", places: new Map(PLACES.map((p) => [p.id, p])), visited: new Set(["gate"]), meta: { mode: "members", hidden: false }, roomsLeft: 10, ...o,
  };
}
const entry = (blocks: unknown[]): Entry => readEntry({ id: "e1", place_id: null, name: "흐름", kind: "act", ord: 1, rev: 1, data: { blocks } });
const texts = (b: Board, room = b.room) => b.out.lines.filter((l) => l.room === room).map((l) => (l.scope === "gm" ? `[gm] ${l.text}` : l.text));
const M = (who: string, place = "iso") => ({ id: "m", t: "move", v: { place, who } });

describe("장소 칸 읽기(readPlace)", () => {
  it("모르는 칸은 버리고 틀린 값은 처음 값 · 조건이 없으면 막혔을 때 문구도 없음 · 해금 플래그가 없으면 처음부터 열림", () => {
    const p = readPlace({ id: "x", name: "  장소  ", kind: "weird", ord: 0, rev: 1, data: { evil: 1, unlock: "flag", lock: "안 씀", pin: { m: "zz", x: 500, c: "red" }, cost: { on: true, rows: [{ k: "coin", n: 0 }, { k: "item", n: 3 }] } } });
    expect(p.kind).toBe("normal");
    expect(p.unlock).toBe("open");
    expect(p.lock).toBe("");
    expect(p.pin).toMatchObject({ m: "always", x: 50, c: null });
    expect(p.cost).toEqual({ on: false, rows: [] });
    expect(JSON.stringify(p)).not.toContain("evil");
  });
  it("세계 설정 › 지도", () => {
    expect(readMapRules({ map: { link_only: true, start: "gate", near_only: true } })).toEqual({ linkOnly: true, start: "gate", nearOnly: true });
    expect(readMapRules({})).toEqual({ linkOnly: false, start: "", nearOnly: false });
  });
});

describe("보이나 · 갈 수 있나", () => {
  const b = boardOf();
  const look = (place: string, chars: Sheet[] = [b.sheets.get("a")!], on: string[] = [], spectator = false) =>
    placeLook(PLACES.find((p) => p.id === place)!, { chars, cond: (c) => ({ char: c, flagOn: (f, x) => on.includes(f) || on.includes(`${f}@${x}`), roomN: 2, sysOn: () => true, kit: kitOf(), place: "gate" }) }, spectator, (f) => (f === "lab" ? "world" : "char"));
  it("핀 없음 = 없음 · 해금 전 = ? · 핀 조건이 맞을 때만 · 구경꾼은 늘 보이는 곳 + 세계 플래그로 열린 곳만", () => {
    expect(look("alley")).toBe("no");
    expect(look("secret")).toBe("q");
    expect(look("secret", undefined, ["lab"])).toBe("yes");
    expect(look("hall")).toBe("no");
    expect(look("hall", undefined, ["tut@a"])).toBe("yes");
    expect(look("hall", [], ["tut@a"], true), "구경꾼에게 캐릭터 조건 핀은 안 보여요(Y5)").toBe("no");
    expect(look("secret", [], ["lab"], true)).toBe("yes");
    expect(look("gate", [], [], true)).toBe("yes");
  });
  it("연결: 오가기는 두 방향 · 여기서 가기만은 한 방향", () => {
    expect(linked(LINKS, "gate", "bunker")).toBe(true);
    expect(linked(LINKS, "bunker", "gate")).toBe(false);
    expect(linked(LINKS, "secret", "gate")).toBe(true);
  });
  it("비용: 모자란 사람을 다 알려요 · 교환에 걸어 둔 개수는 못 써요 · 아직 못 내는 비용(행동 횟수)은 건너뛰어요", () => {
    const secret = PLACES.find((p) => p.id === "secret")!;
    const rich = sheet("a", { money: 9, bag: [{ id: "k1", item: "key", n: 1, grade: null, left: null, until: null, slot: null, slotAt: null, ord: 0 }] as unknown as Sheet["bag"] });
    const held = { ...rich, id: "b", name: "두리", held: { k1: 1 } };
    const poor = sheet("c", { money: 1 });
    expect(costLack(secret, [rich])).toEqual([]);
    expect(costLack(secret, [rich, held, poor]).map((l) => `${l.name}:${l.k}`)).toEqual(["두리:item", "c:coin", "c:item"]);
    const paid = payCost(secret, rich);
    expect([paid.money, paid.bag.length]).toEqual([4, 0]);
    expect(moveCheck({ from: "gate", to: secret, links: LINKS, linkOnly: true, look: { chars: [rich], cond: (c) => ({ char: c, flagOn: (f) => f === "lab", roomN: 1, sysOn: () => true, kit: kitOf() }) }, movers: [rich] })).toMatchObject({ ok: true, skipped: [{ k: "act", x: "search", n: 1 }], to: { id: secret.id } });
  });
  it("조건 '장소'(W5-①): 지금 이 방의 장소", () => {
    const c = { what: "place" as const, name: "gate", st: "" as const, cmp: "eq" as const, val: 0 };
    expect(check1(c, { char: null, flagOn: () => false, roomN: 1, sysOn: () => true, kit: kitOf(), place: "gate" })).toBe(true);
    expect(check1(c, { char: null, flagOn: () => false, roomN: 1, sysOn: () => true, kit: kitOf(), place: "iso" })).toBe(false);
  });
});

describe("지도 이동(mapMove)", () => {
  it("막힘: 해금 전 · 연결 없음 · 조건(방 전원) · 진행 중 · 다른 방에 묶임 · 제한시간 이동 막기 · 행동 못 함 — 막히면 아무것도 안 바뀜", () => {
    const k = kitOf();
    expect(moveWhy(boardOf(), k, PLACES[4], LINKS, true)).toMatchObject({ ok: false, why: "place_q" });
    expect(moveWhy(boardOf(), k, PLACES[2], LINKS, true)).toMatchObject({ ok: false, why: "no_link" });
    expect(moveWhy(boardOf(), k, PLACES[2], LINKS, false), "지도를 켜고 연결 제한을 끈 세계").toMatchObject({ ok: true });
    expect(moveWhy(boardOf(), k, PLACES[1], LINKS, true)).toMatchObject({ ok: false, why: "place_locked" });
    expect(moveWhy(boardOf(["a", "b"], { chars: [ch("a"), ch("b", { busy: "r9" })] }), k, PLACES[1], LINKS, true)).toMatchObject({ ok: false, why: "move_busy" });
    const timer = { id: "t", label: "", secs: 60, ends: NOW + 60_000, show: true, lock: true, stop: "", card: "", face: {} as never, presser: null, entry: "", name: "", after: [], rev: 1 };
    expect(moveWhy(boardOf(["a"], { timer }), k, PLACES[1], LINKS, true)).toMatchObject({ ok: false, why: "timer_lock" });
    const stun = { k: "stun", pick: "move", cond: "none" } as unknown as Sheet["fx"][number];
    expect(moveWhy(boardOf(["a"], {}, { a: { fx: [stun] } }), k, PLACES[1], LINKS, true)).toMatchObject({ ok: false, why: "char_stun" });
    const b = boardOf();
    press(b, k, entry([{ id: "c", t: "choice", v: { q: "?", who: "presser", opts: [{ t: "가" }, { t: "나" }] } }]), "a");
    expect(moveWhy(b, k, PLACES[1], LINKS, true)).toMatchObject({ ok: false, why: "room_busy" });
  });
  it("됨: 방째 옮김 · 줄 + 들어갈 때 지문(매번) · 모두의 지금 있는 방 · 비용은 모두 한 번에", () => {
    const b = boardOf(["a", "b"], {}, {});
    b.flags.on.add("pass@r");
    const got = mapMove(b, kitOf(), PLACES[1], LINKS, true, "하나");
    expect(got).toEqual({ ok: true });
    expect(b.place).toBe("bunker");
    expect(texts(b)).toEqual(["하나가 이 방을 벙커로 옮겼어요. 방의 캐릭터가 같이 왔어요.", "문이 닫힌다."]);
    expect(b.out.moves).toEqual([{ t: "room", room: "r1", place: "bunker", first: true }]);
    expect([...b.out.at]).toEqual([["a", "r1"], ["b", "r1"]]);
    expect([...b.out.turned].sort()).toEqual(["a", "b"]);
  });
});

describe("[이동] 블록", () => {
  it("같은 방 전원 = 방째 · 조건 · 연결 · 비용을 안 봐요 · 첫 방문만 지문 · 턴으로 안 세요", () => {
    const b = boardOf();
    press(b, kitOf(), entry([M("room", "bunker"), { id: "t", t: "text", v: { body: [{ t: "도착" }] } }]), "a");
    expect(b.place).toBe("bunker");
    expect(texts(b).slice(1)).toEqual(['이 방이 "벙커"로 옮겨졌어요.', "문이 닫힌다.", "도착"]);
    expect(b.out.moves[0]).toMatchObject({ t: "room", place: "bunker" });
    expect(b.run).toBeNull();
  });
  it("누른 사람만 = 새 방(열람 이어받음 · 만든 사람 = 누른 사람의 주인) · 흐름은 누른 사람을 따라가요 · 원래 방의 '방' 플래그는 그 방에 남아요", () => {
    const b = boardOf(["a", "b"]);
    b.flags.on.add("pass@r");
    press(b, kitOf(), entry([{ id: "f", t: "flag", v: { name: "pass", on: false } }, M("presser"), { id: "f2", t: "flag", v: { name: "pass", on: true } }, { id: "t", t: "text", v: { body: [{ t: "혼자다" }] } }]), "a");
    const mv = b.out.moves[0]!;
    expect(mv).toMatchObject({ t: "split", from: "r1", place: "iso", name: "격리실", mode: "members", madeBy: "u-a", chars: ["a"] });
    if (mv.t !== "split") throw new Error();
    expect(b.room).toBe(mv.room);
    expect(b.chars.map((c) => c.id)).toEqual(["a"]);
    expect(texts(b, "r1").filter((t) => !t.startsWith("[gm]"))).toEqual(['하나가 "흐름"을 눌렀어요.', '하나가 "격리실"로 떠났어요.']);
    expect(texts(b, mv.room).filter((t) => !t.startsWith("[gm]"))).toEqual(["하나가 격리실에 왔어요.", "혼자다"]);
    // 옮기기 전 방의 "방" 플래그 끄기는 그 방 몫으로, 새 방의 켜기는 새 방 몫으로
    expect([...b.out.flags]).toEqual([["pass@r:r1", false], ["pass@r", true]]);
    expect([...b.out.at]).toEqual([["a", mv.room]]);
    expect(b.roomsLeft).toBe(9);
  });
  it("누른 사람이 안 가면(판정 결과가 이 갈래인 사람) 흐름은 원래 방에 · 방 수 끝이면 통째로 안 해요 · 갈 장소가 없으면 건너뜀", () => {
    const b = boardOf(["a", "b"]);
    press(b, kitOf([20, 1]), entry([{ id: "r", t: "roll", v: { kind: "search", dc: 10, who: "each", rule: "any" }, br: [{ k: "ok", ch: [M("branch")] }] }, { id: "t", t: "text", v: { body: [{ t: "끝" }] } }]), "b");
    expect(answer(b, kitOf([20]), "r", "a", false, { t: "roll" }).ok).toBe(true);
    expect(answer(b, kitOf([1]), "r", "b", false, { t: "roll" }).ok).toBe(true);
    expect(b.room).toBe("r1");
    expect(b.out.moves[0]).toMatchObject({ t: "split", chars: ["a"] });
    expect(texts(b).at(-1)).toBe("끝");
    const full = boardOf(["a", "b"], { roomsLeft: 0 });
    press(full, kitOf(), entry([M("presser")]), "a");
    expect(full.out.moves).toEqual([]);
    expect(texts(full).at(-1)).toBe("[gm] 이 세계에 방을 더 열 수 없어서 [이동]을 하지 않았어요");
    const gone = boardOf();
    press(gone, kitOf(), entry([M("room", "nowhere")]), "a");
    expect(texts(gone).at(-1)).toBe("[gm] 갈 장소가 없어서 [이동]을 건너뛰었어요");
  });
  it("방에서 정한 사람들: 떼어 보낼 사람 카드 → 고른 사람만 · 아무도 안 고르면 거절 · 다 고르면 방째 · 강제로 끝내면 카드는 끝남", () => {
    const b = boardOf(["a", "b", "c"]);
    press(b, kitOf(), entry([M("split", "alley")]), "a");
    const card = b.out.lines.find((l) => l.kind === "send")!;
    expect(readFlow("send", card.card)).toMatchObject({ t: "send", place: "뒷골목", cands: [{ id: "a" }, { id: "b" }, { id: "c" }], st: "wait" });
    expect(answer(b, kitOf(), "m", "b", false, { t: "send", chars: [] })).toMatchObject({ ok: false, why: "bad_pick" });
    expect(answer(b, kitOf(), "m", "b", false, { t: "send", chars: ["z"] })).toMatchObject({ ok: false, why: "bad_pick" });
    expect(answer(b, kitOf(), "m", "b", false, { t: "send", chars: ["b", "c"] }).ok).toBe(true);
    expect(b.out.moves[0]).toMatchObject({ t: "split", chars: ["b", "c"], madeBy: "u-b" });
    expect(b.room, "누른 하나는 남았어요").toBe("r1");
    expect(readFlow("send", b.out.fixes.at(-1)!.card)).toMatchObject({ st: "done", sent: [{ id: "b" }, { id: "c" }] });
    const all = boardOf(["a", "b"]);
    press(all, kitOf(), entry([M("split", "alley")]), "a");
    expect(answer(all, kitOf(), "m", null, true, { t: "send", chars: ["a", "b"] }).ok).toBe(true);
    expect(all.out.moves[0]).toMatchObject({ t: "room", place: "alley" });
    const v = boardOf();
    press(v, kitOf(), entry([M("split", "alley")]), "a");
    voidRun(v, kitOf(), { gm: true });
    expect(readFlow("send", v.out.fixes.at(-1)!.card)).toMatchObject({ st: "void" });
  });
});
