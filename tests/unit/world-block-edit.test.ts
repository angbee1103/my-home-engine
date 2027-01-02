import { describe, expect, it } from "vitest";
import { asks, bad, blockCtx, checkEntry, flagsOnBy, type BlockWorld } from "@/lib/world/blockEdit/check";
import { flagSpots, flagUsesNow } from "@/lib/world/blockEdit/flags";
import { BOX, layout } from "@/lib/world/blockEdit/flow";
import { ROOT, blockFiles, count, cut, depthOf, dropFork, each, ends, entryOf, entryOpenOf, fork, inner, insert, landAt, locate, mapBlock, moveTo, renew, slotOf, shut, type EBlock, type EntryOpen } from "@/lib/world/blockEdit/form";
import { paint, retext, tidy } from "@/lib/world/blockEdit/rich";
import { forkSay, rest, sumBlock, sumEntry, waitSay } from "@/lib/world/blockEdit/say";
import { BLOCKS, fieldsOf, isOwn, newBlock } from "@/lib/world/blockEdit/spec";
import { BLOCK_KINDS, entryData, readBlocks, readEntry, readRich, richText, type BlockKind } from "@/lib/world/engine/blocks";
import { labBattleEntries } from "@/lib/world/labBattle";
import { labEntries } from "@/lib/world/labBlocks";
import { SYSTEMS } from "@/lib/world/keys";
import { ENTRY_LIMITS as L } from "@/lib/world/limits";
import type { ListBase, Raw } from "@/lib/world/lists/spec";
import { LISTS_0 } from "@/lib/world/items";
import { readSys } from "@/lib/world/rollRules";
import { readRules } from "@/lib/world/rules";
import { BE, BLOCK_NAME } from "@/lib/world/textBlocks";

/** 세계형 W9-④ 블록 편집기의 셈(D11-W9-4) — 블록 나무 · 검사 · 흐름도 자리 · 서식 · 플래그. 문과 권한은 tests/db/world-block-edit.test.ts */
const RULES = readRules({ v: 1, skill: true, bars: { hp: { on: true, n: "체력", start: 100 } } });
const base = (): ListBase => ({
  rules: RULES, lists: LISTS_0, sys: readSys(Object.fromEntries(SYSTEMS.map((k) => [k, true]))), crit: "x2", craft: "prob", grades: ["보통", "좋음"], skills: 0,
  names: { item: [["it1", "붕대", 0, ""]] }, infos: [], flags: [], places: [{ id: "pl1", n: "다락" }], tz: ["낮", "밤"], chars: [{ id: "ch1", n: "이슬" }],
});
const flags = [{ id: "fw", n: "정전", scope: "world" as const }, { id: "fc", n: "감염", scope: "char" as const }];
const mk = (crit = true, on: string[] = ["fw", "fc"]): BlockWorld => ({ c: blockCtx({ base: base(), mpcs: {}, boards: {}, crit }, flags), on: new Set(on), drafts: new Map() });
const w = mk();
const c = w.c;
let n = 0;
const id = () => `b${++n}`;
const T = (t: string, v: Raw = {}): EBlock => ({ ...newBlock("text", id(), c), v: { ...newBlock("text", id(), c).v, body: [{ t }], ...v } });
const B = (t: BlockKind, v: Raw = {}, ch: Record<string, EBlock[]> = {}): EBlock => { const b = newBlock(t, id(), c); return fork({ ...b, v: { ...b.v, ...v }, br: Object.entries(ch).map(([k, l]) => ({ k, ch: l })) }); };
const E = (blocks: EBlock[], o: Partial<EntryOpen> = {}): EntryOpen => { const e = entryOpenOf(readEntry({ id: "e1", place_id: null, name: "문 열기", kind: "act", ord: 0, rev: 1, data: {} })); return { ...e, blocks, ...o, d: { ...e.d, ...o.d } }; };
const END = () => newBlock("end", id(), c);
/** 정해진 씨앗의 아무 나무 */
function tree(seed: number, depth = 0): EBlock[] {
  let s = seed;
  const r = (m: number) => ((s = (s * 48271) % 2147483647), s % m);
  return Array.from({ length: 1 + r(4) }, () => {
    const t = BLOCK_KINDS[r(BLOCK_KINDS.length)]!;
    const b = newBlock(t, id(), c);
    return depth < 3 && b.br.length ? { ...b, br: b.br.map((x) => ({ k: x.k, ch: r(3) ? tree(r(1e6) + 1, depth + 1) : [] })) } : b;
  });
}

describe("블록 27종", () => {
  it("새 블록은 저장을 막지 않고, 저장했다 열어도 그대로예요", () => {
    for (const t of BLOCK_KINDS) {
      const e = E([newBlock(t, "b1", c)]);
      expect(bad(checkEntry(e, w)), t).toEqual([]);
      const back = entryOpenOf(entryOf(e));
      expect(back.blocks.map((b) => [b.id, b.t, b.br.map((x) => x.k)]), t).toEqual(e.blocks.map((b) => [b.id, b.t, b.br.map((x) => x.k)]));
      for (const f of fieldsOf(t)) if (f.t !== "note" && f.k in e.blocks[0]!.v && !(isOwn(f) && ["cnt", "die", "clock"].includes(f.t)) && !["list", "ans", "foes"].includes(f.k)) expect(back.blocks[0]!.v[f.k], `${t} ${f.k}`).toEqual(e.blocks[0]!.v[f.k]);
      expect(entryData(entryOf(back)), t).toEqual(entryData(entryOf(e)));
      expect(BLOCK_NAME[t][0].length, t).toBeGreaterThan(0);
      expect(!!BLOCKS[t].br, t).toBe(newBlock(t, "x", c).br.length > 0);
      expect(typeof sumBlock(e.blocks[0]!, c), t).toBe("string");
      waitSay(e.blocks[0]!);
    }
  });
  it("받는 사람의 열쇠가 to인 블록 — 읽은 것을 다시 읽어도 그대로(백업 되살리기 · 편집기)", () => {
    for (const t of ["gain", "quest", "letter", "draw"] as const)
      for (const to of ["presser", "room", "picked", "branch", "cond"]) {
        const once = readBlocks([{ id: "a", t, v: { to } }]);
        expect(once[0]!.v, t).toMatchObject({ to, who: to });
        expect(readBlocks(once), t).toEqual(once);
        // 예전에 읽은 채로 저장된 것(who만)
        expect(readBlocks([{ id: "a", t, v: { who: to } }])[0]!.v, t).toMatchObject({ who: to });
        // 고치면 고친 것이 이겨요
        expect(readBlocks([{ id: "a", t, v: { ...once[0]!.v, to: "room" } }])[0]!.v, t).toMatchObject({ who: "room" });
      }
  });
  it("연습 진입 — 두 번 읽어도 한 번 읽은 것과 같아요", () => {
    for (const e of [...labEntries({ fw: "f-w", fc: "f-c" }, "i-band", "p-"), ...labBattleEntries({ foe: (k) => `en-${k}`, item: (k) => `it-${k}` }, "x-", "s1")]) {
      const one = entryData(readEntry({ id: "e", place_id: null, name: e.name, kind: e.kind, ord: 0, rev: 1, data: e.data }));
      expect(entryData(readEntry({ id: "e", place_id: null, name: e.name, kind: e.kind, ord: 0, rev: 1, data: one })), e.name).toEqual(one);
      // 편집기는 빈 갈래까지 갖춰요 — 빈 갈래와 갈래의 차례를 빼면 같아요
      const thin = (x: unknown): unknown => (Array.isArray(x) ? x.map(thin) : x && typeof x === "object" ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, k === "br" ? (v as { k: string; ch: unknown[] }[]).filter((y) => y.ch.length).sort((a, b) => (a.k < b.k ? -1 : 1)).map(thin) : thin(v)])) : x);
      expect(thin(entryData(entryOf(entryOpenOf(readEntry({ id: "e", place_id: null, name: e.name, kind: e.kind, ord: 0, rev: 1, data: one }))))), e.name).toEqual(thin(one));
    }
  });
});

describe("블록 나무", () => {
  const x = () => T("가");
  it("넣기 — [끝] 뒤로는 안 들어가고, 갈래 안에도 그 자리에", () => {
    const [a, b] = [x(), END()];
    const p = B("prob", { rows: [{ p: 50 }] });
    expect(insert([a, b], ROOT, 9, p).map((q) => q.id)).toEqual([a.id, p.id, b.id]);
    expect(insert([a, b], ROOT, 0, p).map((q) => q.id)).toEqual([p.id, a.id, b.id]);
    const d = x();
    const l = insert([p, b], { in: p.id, k: "rest" }, 0, d);
    expect(locate(l, d.id)).toMatchObject({ i: 0, slot: { in: p.id, k: "rest" } });
    expect(count(l)).toBe(3);
    expect(inner(l[0]!)).toBe(1);
    expect(count(cut(l, d.id))).toBe(2);
    expect(cut(l, "none")).toEqual(l);
    expect(mapBlock(l, d.id, (q) => ({ ...q, v: { ...q.v, memo: "메모" } }))[0]!.br.find((y) => y.k === "rest")!.ch[0]!.v.memo).toBe("메모");
  });
  it("줄을 빼면 그 갈래만 빠지고 뒤 갈래가 따라와요", () => {
    const [a, b, d] = [x(), x(), x()];
    const p = B("prob", { rows: [{ p: 10 }, { p: 20 }] }, { 0: [a], 1: [b], rest: [d] });
    expect(dropFork(p, 0).map((y) => [y.k, y.ch[0]!.id])).toEqual([["0", b.id], ["rest", d.id]]);
    expect(rest(p.v)).toBe(70);
    expect(forkSay(p, "rest")).toContain("70");
  });
  it("복사한 블록의 번호는 안쪽까지 다 새것", () => {
    const l = tree(77);
    const ids = new Set<string>();
    each(l, (b) => ids.add(b.id));
    const m = l.map((b) => renew(b, id));
    each(m, (b) => expect(ids.has(b.id)).toBe(false));
    expect(count(m)).toBe(count(l));
  });
  it("끝나는 갈래 — 모든 갈래가 끝나야 아래로 안 와요 · 제한시간은 따로 돌아서 안 세요", () => {
    const one = B("prob", { rows: [{ p: 50 }] }, { 0: [END()] });
    const both = B("prob", { rows: [{ p: 50 }] }, { 0: [END()], rest: [x(), END()] });
    expect([shut(one), shut(both), ends([both, x()]), ends([x()])]).toEqual([false, true, true, false]);
    expect(shut(B("timer", {}, { after: [END()] }))).toBe(false);
    const marks = checkEntry(E([both, x()]), w);
    expect(marks.some((m) => m.ask && m.why === BE.chk.deadAll)).toBe(true);
    expect(bad(marks)).toEqual([]);
  });
});

describe("검사 — 고칠 것과 확인할 것", () => {
  const why = (b: EBlock[], o: Partial<EntryOpen> = {}, at = w) => checkEntry(E(b, o), at).map((m) => [m.k, !!m.ask]);
  it("쓰다 만 것은 알리기만, 틀린 것은 막아요", () => {
    expect(why([T("")])).toEqual([["body", true]]);
    expect(why([T("가".repeat(L.body + 1))])).toContainEqual(["body", false]);
    expect(why([B("prob", { rows: [{ p: 60 }, { p: 60 }] })])).toEqual([["rows", false]]);
    expect(why([B("move")])).toEqual([["place", true]]);
    expect(why([B("move", { place: "없는-곳" })])).toEqual([["place", false]]);
    expect(why([B("gain", { kind: "coin", cnt: "많이" })])).toEqual([["cnt", false]]);
    expect(why([B("bgm", { url: "https://example.com" })])).toEqual([["url", false]]);
    expect(why([], { n: " " })).toContainEqual(["n", false]);
  });
  it("플래그 — 켜는 곳이 없으면 알려요 · 고치는 중에 켜는 블록을 넣으면 사라져요", () => {
    const e = { d: { conds: [{ what: "flag", name: "fw", st: "on", cmp: "eq", val: 0 }] } };
    expect(asks(checkEntry(E([T("가")], e), mk(true, []))).map((m) => m.k)).toEqual(["conds"]);
    const on = flagsOnBy([B("prob", { rows: [{ p: 5 }] }, { 0: [B("flag", { name: "fw" })] }), B("effect", { list: [{ k: "place_open", pick: "pl" }] })], { pl: "fc" });
    expect(on).toEqual(["fw", "fc"]);
    expect(checkEntry(E([T("가")], e), mk(true, on))).toEqual([]);
  });
  it("[잃기] · [얻기]의 행동 횟수 — 안 고름 · 하루 횟수를 안 정한 종류 · 끈 시스템은 알리기만 · 없는 종류는 막아요", () => {
    const at = (explore: number, on = true): BlockWorld => { const b = base(); return { ...w, c: blockCtx({ base: { ...b, rules: { ...b.rules, acts: { ...b.rules.acts, explore } }, sys: { ...b.sys, explore: on } }, mpcs: {}, boards: {}, crit: true }, flags) }; };
    for (const t of ["lose", "gain"] as const) {
      expect(why([B(t, { kind: "act", name: "explore" })], {}, at(3))).toEqual([]);
      expect(why([B(t, { kind: "act", name: "" })], {}, at(3))).toEqual([["name", true]]);
      expect(why([B(t, { kind: "act", name: "explore" })], {}, at(0))).toEqual([["name", true]]);
      expect(why([B(t, { kind: "act", name: "explore" })], {}, at(3, false))).toEqual([["name", true]]);
      expect(why([B(t, { kind: "act", name: "fly" })], {}, at(3))).toEqual([["name", false]]);
      expect(why([B(t, { kind: "act", name: "explore", cnt: "0" })], {}, at(3))).toEqual([["cnt", false]]);
      expect(sumBlock(B(t, { kind: "act", name: "explore", cnt: "2" }), c)).toBe("행동 횟수 · 탐색 2");
      // 저장했다 다시 읽어도 그대로(★ kind = act · name = 종류)
      expect(readBlocks([{ id: "z", t, v: { kind: "act", name: "explore", cnt: "2" } }])[0]!.v).toMatchObject({ kind: "act", name: "explore", cnt: { n: 2, m: 0, add: 0 } });
    }
  });
  it("깊이 · 수의 끝", () => {
    const deep = (d: number): EBlock => B("prob", { rows: [{ p: 5 }] }, d > 1 ? { 0: [deep(d - 1)] } : {});
    expect(depthOf([deep(L.depth)])).toBe(L.depth);
    expect(bad(checkEntry(E([deep(L.depth)]), w))).toEqual([]);
    expect(bad(checkEntry(E([deep(L.depth + 1)]), w)).length).toBe(1);
    expect(bad(checkEntry(E(Array.from({ length: L.blocks + 1 }, () => T("가"))), w)).length).toBe(1);
  });
  it("진입 한 줄 요약", () => {
    expect(sumEntry(E([]), c)).toContain(BE.sum.always);
    expect(sumEntry(E([], { d: { cnt: "daily", cntN: 2, cntBy: "room" } }), c)).toContain("2");
  });
});

describe("끌어서 옮기기", () => {
  const ids = (l: readonly EBlock[] | null) => l?.map((b) => b.id);
  it("같은 줄에서 앞 · 뒤로 · 제자리면 아무것도 안 해요", () => {
    const [a, b, d] = [T("가"), T("나"), T("다")];
    const l = [a, b, d];
    expect(ids(moveTo(l, a.id, ROOT, 2))).toEqual([b.id, a.id, d.id]);
    expect(ids(moveTo(l, a.id, ROOT, 3))).toEqual([b.id, d.id, a.id]);
    expect(ids(moveTo(l, d.id, ROOT, 0))).toEqual([d.id, a.id, b.id]);
    for (const i of [1, 2]) expect(moveTo(l, b.id, ROOT, i)).toBeNull();
    expect(moveTo(l, "없음", ROOT, 0)).toBeNull();
  });
  it("[끝] 뒤는 끝 앞으로 · [끝]을 스스로 옮길 때는 그대로", () => {
    const [a, b, z] = [T("가"), T("나"), END()];
    const l = [a, b, z];
    expect(landAt(l, a.id, ROOT, 3)).toBe(2);
    expect(ids(moveTo(l, a.id, ROOT, 3))).toEqual([b.id, a.id, z.id]);
    expect(moveTo(l, b.id, ROOT, 3)).toBeNull();
    expect(moveTo(l, z.id, ROOT, 3)).toBeNull();
    expect(ids(moveTo(l, z.id, ROOT, 0))).toEqual([z.id, a.id, b.id]);
  });
  it("갈래 안팎 · 자기 안으로는 못 가요 · 블록 수는 늘 그대로", () => {
    const [a, x] = [T("가"), T("안")];
    const box = B("roll", {}, { ok: [x], fail: [] });
    const l = [a, box];
    const s = { in: box.id, k: "fail" };
    const into = moveTo(l, a.id, s, 0)!;
    expect([ids(into), ids(slotOf(into, s))]).toEqual([[box.id], [a.id]]);
    expect(ids(moveTo(into, x.id, ROOT, 0))).toEqual([x.id, box.id]);
    expect([landAt(l, box.id, s, 0), moveTo(l, box.id, { in: box.id, k: "ok" }, 0)]).toEqual([null, null]);
    for (let k = 1; k <= 40; k++) {
      const t = tree(k * 104729);
      const all: EBlock[] = [];
      each(t, (b) => void all.push(b));
      for (const b of all) for (const to of all) for (const br of to.br) {
        const r = moveTo(t, b.id, { in: to.id, k: br.k }, k % 4);
        if (!r) continue;
        const got: string[] = [];
        each(r, (q) => void got.push(q.id));
        expect(got.sort()).toEqual(all.map((q) => q.id).sort());
      }
    }
  });
});

describe("흐름도의 자리", () => {
  it("아무 나무에서나 상자가 하나씩 · 안 겹치고 · 판 안에", () => {
    for (let s = 1; s <= 60; s++) {
      const l = tree(s * 7919);
      const f = layout(l);
      expect(f.nodes.length, `${s}`).toBe(count(l));
      f.nodes.forEach((a, i) => {
        expect(a.x >= 0 && a.x + BOX.w <= f.w + 0.5 && a.y + BOX.h <= f.h + 0.5, `${s} 판 밖`).toBe(true);
        for (const b of f.nodes.slice(i + 1)) expect(a.x + BOX.w <= b.x || b.x + BOX.w <= a.x || a.y + BOX.h <= b.y || b.y + BOX.h <= a.y, `${s} 겹침`).toBe(true);
      });
    }
    expect(layout([])).toMatchObject({ nodes: [], lines: [] });
  });
  it("상자마다 든 줄과 차례 · 갈래 이름표는 상자와 안 겹쳐요", () => {
    for (let s = 1; s <= 40; s++) {
      const l = tree(s * 7919);
      const f = layout(l);
      for (const x of f.nodes) expect([slotOf(l, x.s)[x.i]?.id, slotOf(l, x.s).length]).toEqual([x.b.id, x.n]);
      for (const h of f.chips) for (const x of f.nodes) expect(h.x + h.w <= x.x || x.x + BOX.w <= h.x || h.y + BOX.chip <= x.y || x.y + BOX.h <= h.y, `${s} 이름표`).toBe(true);
    }
  });
  it("앞이 끝나서 안 오는 블록은 흐리게", () => {
    const t = T("가");
    expect(layout([END(), t]).nodes.map((x) => x.dead)).toEqual([false, true]);
  });
});

describe("굵게 · 색", () => {
  it("글을 고쳐도 다른 자리의 서식은 그대로 · 새로 쓴 글자는 앞 글자를 따라가요", () => {
    const l = paint([{ t: "문이 열렸다" }], 0, 2, { b: true });
    expect(l).toEqual([{ t: "문이", b: true }, { t: " 열렸다" }]);
    expect(retext(l, "문이 확 열렸다")).toEqual([{ t: "문이", b: true }, { t: " 확 열렸다" }]);
    expect(retext(l, "문들이 열렸다")).toEqual([{ t: "문들이", b: true }, { t: " 열렸다" }]);
    expect(retext(l, "")).toEqual([]);
  });
  it("한 번 더 누르면 벗겨지고, 지우기는 둘 다", () => {
    const l = paint(paint([{ t: "가나다" }], 1, 2, { b: true }), 1, 2, { c: "point" });
    expect(l[1]).toEqual({ t: "나", b: true, c: "point" });
    expect(paint(l, 1, 2, { b: true })[1]).toEqual({ t: "나", c: "point" });
    expect(paint(l, 0, 3, null)).toEqual([{ t: "가나다" }]);
  });
  it("아무렇게나 고쳐도 글은 늘 적은 그대로", () => {
    let l = [{ t: "처음 글" }] as ReturnType<typeof tidy>;
    let s = 5;
    const r = (m: number) => ((s = (s * 48271) % 2147483647), s % m);
    for (let i = 0; i < 400; i++) {
      const t = richText(l);
      if (r(2)) { const a = r(t.length + 1); const next = t.slice(0, a) + "가나다라 ".slice(0, r(6)) + t.slice(Math.min(t.length, a + r(4))); l = retext(l, next); expect(richText(l)).toBe(next); }
      else { const a = r(t.length + 1); l = paint(l, a, a + r(6), [{ b: true as const }, { c: "ink" as const }, null][r(3)]!); expect(richText(l)).toBe(t); }
      expect(l).toEqual(tidy(l));
      expect(richText(readRich(l))).toBe(richText(l));
    }
  });
});

describe("플래그를 쓰는 곳", () => {
  it("켜고 끄는 자리와 보는 자리를 갈라요", () => {
    const blocks = [B("flag", { name: "fw" }), B("cond", { what: "flag", name: "fc" }), B("effect", { list: [{ k: "flag_on", pick: "fc" }] })];
    expect([flagSpots({ blocks }, "fw"), flagSpots({ blocks }, "fc"), flagSpots({ blocks }, "none")]).toEqual([{ on: true, see: false }, { on: true, see: true }, { on: false, see: false }]);
    // 저장된 쓰는 곳 + 고치는 중 — 아직 안 받은 진입은 서버의 것 그대로
    const got = { refs: [{ at: "entry" as const, id: "e1", n: "옛 이름", on: true }, { at: "entry" as const, id: "e2", n: "큰 진입", on: false }, { at: "entry" as const, id: "gone", n: "지운 것", on: true }, { at: "place" as const, id: "p", n: "문", on: false }], run: 1, now: 2 };
    expect(flagUsesNow("fw", got, [E([T("가")]), { ...E([]), id: "e2", lazy: true }])).toEqual({ refs: [got.refs[1], got.refs[3]], run: 1, now: 2 });
    expect(flagUsesNow("fw", null, [E(blocks)]).refs).toEqual([{ at: "entry", id: "e1", n: "문 열기", on: true }]);
  });
  it("블록의 그림 · 영상을 갈래 안까지 모아요", () => {
    const p = B("prob", { rows: [{ p: 5 }] }, { 0: [T("가", { pic: "f1" })], rest: [T("나", { clip: { file: "f2", w: 1, h: 1 } })] });
    expect(blockFiles([p]).map((f) => [f.k, f.file])).toEqual([["pic", "f1"], ["clip", "f2"]]);
  });
});
