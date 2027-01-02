import { describe, expect, it } from "vitest";
import { cutPlace, gainHand, gainInfo, handCard, handLines, metFoe, takeDex } from "@/lib/world/engine/dex";
import type { Kit, Sheet } from "@/lib/world/engine/types";
import { readFlow } from "@/lib/world/flowCards";
import { DEX_0, checkDexSet, dexSetOf, readHandout } from "@/lib/world/handouts";
import { DEX } from "@/lib/world/limits";
import { ME, type How, type TryBase, type TryReq, type TrySetup } from "@/lib/world/try/form";
import { startTry, type TryState } from "@/lib/world/try/state";
import { step } from "@/lib/world/try/step";
import { tryWorld } from "@/lib/world/try/world";
import { DT } from "@/lib/world/textDex";

/** 도감 · 핸드아웃 · 정보(W10-①-가 · D11-W10-1) — DB 없이 엔진만 */
const sheet = (id: string): Sheet => ({ id, name: id, hands: [] }) as unknown as Sheet;
const SELF = readHandout("h1", "쪽지", { open: "never", self: true, body: "글" });
const ALL = readHandout("h2", "안내문", { open: "all", body: "글" });
const kit = (o: Partial<NonNullable<Kit["dex"]>> = {}) => ({ dex: { on: true, handOn: true, hand: (id: string) => [SELF, ALL].find((h) => h.id === id), info: () => undefined, spot: () => ({ p: "마당", d: 3 }), ...o } }) as unknown as Kit;

describe("핸드아웃의 모양", () => {
  it("모르는 공개 방법은 비밀로 · 비밀이 아니면 본인 공개는 꺼짐 · 플래그는 플래그로 공개일 때만", () => {
    expect(readHandout("h", "n", { open: "hack", self: true, flag: "f1" })).toMatchObject({ open: "never", self: true, flag: "" });
    expect(readHandout("h", "n", { open: "all", self: true })).toMatchObject({ open: "all", self: false });
    expect(readHandout("h", "n", { open: "flag", flag: "f1" }).flag).toBe("f1");
    expect(readHandout("h", "가".repeat(99), { body: "a\u202Eb\r\n" + "x".repeat(DEX.body) })).toMatchObject({ n: "가".repeat(DEX.name) });
    expect([...readHandout("h", "n", { body: "a\u202Eb\r\n" + "x".repeat(DEX.body) }).body]).toHaveLength(DEX.body);
  });
  it("도감 설정 — 모르는 칸 · 값은 안 받아요 · 없으면 처음 값(아이템만 숨김)", () => {
    expect(checkDexSet(DEX_0)).toEqual(DEX_0);
    for (const bad of [null, {}, { ...DEX_0, item: "show" }, { ...DEX_0, hack: "q" }, { info: "q" }]) expect(checkDexSet(bad)).toBeNull();
    expect([dexSetOf({}), dexSetOf({ dex: { info: "zz" } })]).toEqual([DEX_0, DEX_0]);
  });
});

describe("얻기", () => {
  it("이미 아는 정보 · 받은 핸드아웃은 바뀐 것 없음 · 핸드아웃을 끈 세계도", () => {
    const a = gainInfo(sheet("a"), kit(), { t: "소문", b: "글" })!;
    expect([a.dex!.length, gainInfo(a, kit(), { t: "소문", b: "다른 글" })]).toEqual([1, null]);
    const b = gainHand(a, kit(), SELF)!;
    expect(gainHand(b, kit(), SELF)).toBeNull();
    expect(gainHand(sheet("a"), kit({ handOn: false }), SELF)).toBeNull();
  });
  it("비밀 핸드아웃의 줄은 사람마다 따로 · 누가 같이 받았는지 안 실려요 / 비밀이 아니면 한 줄에 모두", () => {
    const who = [{ id: "a", n: "가" }, { id: "b", n: "나" }];
    expect(handLines(SELF, who).map((l) => [l.to, l.text.includes("가") && l.text.includes("나"), JSON.stringify(l.card).includes("나") === (l.to[0] === "b")])).toEqual([[["a"], false, true], [["b"], false, true]]);
    expect(handLines(ALL, who).map((l) => l.to)).toEqual([[]]);
    expect(readFlow("handout", JSON.parse(JSON.stringify(handCard(SELF, who, true))))).toMatchObject({ sec: false, shown: true });
  });
  it("쌓아 둔 것을 꺼내면 한 벌에는 안 남고 · 다른 방 사람의 것은 적기만 · 같은 정보는 줄 하나에 모여요", () => {
    const sheets = new Map(["a", "b", "c"].map((id) => [id, gainInfo(sheet(id), kit(), { t: "소문", b: "글" })!]));
    sheets.set("a", metFoe(sheets.get("a")!, kit(), "enemy", "en1", 2));
    const got = takeDex(sheets, kit(), new Set(["a", "b"]));
    expect([got.out.length, got.lines.length, got.lines[0]!.text]).toEqual([4, 1, "a · b — 정보 \"소문\" 획득"]);
    expect(got.out[0]).toMatchObject({ char: "a", at: { p: "마당", d: 3 } });
    expect([...sheets.values()].some((s) => s.dex)).toBe(false);
    expect(takeDex(sheets, kit(), new Set(["a"])).out).toEqual([]);
    expect([...cutPlace("가".repeat(80))]).toHaveLength(DEX.place);
  });
});

describe("시험 플레이에서도 같게", () => {
  const blk = (id: string, t: string, v: Record<string, unknown>) => ({ id, t, v: { memo: "", once: "no", ...v }, br: [] }) as never;
  const open = (id: string, blocks: never[]) => ({ id, n: id, kind: "act", place: null, ord: 1, rev: 1, draft: false, d: {}, blocks }) as never;
  const B = {
    id: "w1", status: "prep", sysName: "관측자", day: 1, next: null, on: [], lvs: [], chars: [], links: [], entries: [], places: [], rules: { sys: {} },
    list: [{ id: "h9", kind: "handout", name: "봉투", data: { open: "flag", flag: "f1", body: "비밀 글" }, hidden: false, draft: false }, { id: "h1", kind: "handout", name: "쪽지", data: { open: "never", self: true, body: "글" }, hidden: false, draft: false }],
    flags: [{ id: "f1", n: "때", scope: "world" }],
  } as unknown as TryBase;
  const SET: TrySetup = { place: "", entry: "", judge: "roll", luck: "roll", who: "even", mates: 0, stats: {}, bars: {}, bag: [], copy: "", day: 1, tz: 0, lv: {}, on: [] };
  const HOW: How = { judge: "roll", luck: "roll" };
  const w = tryWorld(B, [open("e1", [blk("b1", "gain", { kind: "handout", name: "h9", to: "presser" })]), open("e2", [blk("b2", "flag", { name: "f1", on: true })]), open("e3", [blk("b3", "gain", { kind: "info", title: "소문", body: "글", to: "presser" })])], B.flags);
  const go = (s: TryState, req: TryReq): TryState => { const r = step(w, s, req, HOW, [], {}); if (!r.ok) throw new Error(JSON.stringify(r)); return r.st; };
  const press = (entry: string): TryReq => ({ t: "press", entry, char: ME, force: false });
  const start = () => startTry(w, SET, null, Date.parse("2027-01-02T03:00:00Z"));
  it("비밀 핸드아웃을 받고 플래그를 켜면 공개 줄이 한 번 · 안 받았으면 줄이 없어요", () => {
    const none = go(start(), press("e2"));
    expect(none.lines.some((l) => l.l.text === DT.line.flag("봉투"))).toBe(false);
    const a = go(start(), press("e1"));
    expect(a.lines.at(-1)!.l.flow).toMatchObject({ t: "handout", sec: true });
    const b = go(go(a, press("e2")), press("e2"));
    expect(b.lines.filter((l) => l.l.text === DT.line.flag("봉투"))).toHaveLength(1);
  });
  it("정보는 카드 한 번 · 다시 얻으면 카드가 안 나와요", () => {
    const a = go(go(start(), press("e3")), press("e3"));
    expect(a.lines.filter((l) => l.l.flow?.t === "info")).toHaveLength(1);
  });
});
