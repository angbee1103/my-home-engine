import { writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LISTS_0 } from "@/lib/world/items";
import { ctxOf } from "@/lib/world/lists/check";
import { LIST_NOW } from "@/lib/world/lists/kinds";
import { readParts, readPasted, splitTsv, tablesOf } from "@/lib/world/lists/paste";
import { nameOf, reachKey, runPaste, type Had, type PasteAsk } from "@/lib/world/lists/pasteRun";
import type { ListBase, Raw } from "@/lib/world/lists/spec";
import type { ListKind } from "@/lib/world/keys";
import { GAUGE } from "@/lib/world/limits";
import { RULES_0 } from "@/lib/world/rules";
import { PA } from "@/lib/world/textPaste";
import { colName, formOf, sheetNames } from "@/lib/world/lists/xlsx";

/** 표 붙여넣기의 읽기와 셈(W9-②-다 · D11-W9-2 3-4) — DB 없이. 진짜 문으로 하는 일은 tests/db/world-paste.test.ts */
const SYS = Object.fromEntries(["ailment", "gauge", "madness", "bond", "craft", "explore", "gacha", "battle", "quest", "growth", "pet", "farm", "base", "shop", "storage", "letter", "endings"].map((k) => [k, true]));
const baseOf = (names: ListBase["names"] = {}, o: Partial<ListBase> = {}): ListBase => ({ rules: { ...RULES_0, skill: true }, lists: LISTS_0, sys: SYS as never, crit: "x2", craft: "prob", grades: [], names, skills: 0, infos: [], flags: [{ id: "f1", n: "비밀 문" }], places: [{ id: "p1", n: "현관" }], tz: ["낮", "밤"], chars: [{ id: "ch1", n: "하나" }, { id: "ch2", n: "두울" }], ...o });
const have = (kind: ListKind, id: string, n: string, d: Raw, o: Partial<Had> = {}): Had => ({ id, n, d, draft: false, hidden: false, rev: 1, owner: null, ...o, ...(kind === "skill" ? {} : {}) });
let id = 0;
function run(kind: ListKind, table: string, rows: string[][] | string, o: { had?: Had[]; base?: ListBase; same?: PasteAsk["same"]; mode?: PasteAsk["mode"]; n?: number; live?: number } = {}) {
  const c = ctxOf(o.base ?? baseOf({ [kind]: (o.had ?? []).map((h) => [h.id, h.n, 0, typeof h.d.cat === "string" ? h.d.cat : undefined] as never) }));
  const t = tablesOf(kind, c).find((x) => x.id === table)!;
  const got = typeof rows === "string" ? readPasted(rows, t, 2000).rows : rows;
  const had = new Map((o.had ?? []).map((h) => [kind === "threshold" ? reachKey(h.d) : nameOf(kind, h.n, h.owner), h]));
  return { ...runPaste(t, { kind, table, same: o.same ?? "skip", mode: o.mode ?? "add", rows: got }, { c, had, n: o.n ?? had.size, live: o.live ?? 0, per: new Map(), newId: () => `n${++id}` }), t };
}
const why = (r: ReturnType<typeof run>) => r.look.bad.map(([i, c, w]) => `${i}:${c < 0 ? "-" : r.t.cols[c]!.l}:${w}`);
const [CAT, RAR] = [LISTS_0.cats.find((x) => x.m === "use")!.n, LISTS_0.rars[0]!.n];
const cat = (m: string) => LISTS_0.cats.find((x) => x.m === m)!;

describe("붙여넣은 글 읽기", () => {
  it("따옴표로 싼 칸의 줄바꿈 · 탭 · 따옴표 · 빈 줄 · 윈도우 줄바꿈", () => {
    expect(splitTsv('이름\t설명\r\n붕대\t"첫 줄\n둘째 ""줄"""\r\n\r\n"그냥" 시작\t"열린 따옴표\n')).toEqual([["이름", "설명"], ["붕대", '첫 줄\n둘째 "줄"'], ['"그냥" 시작', '"열린 따옴표']]);
    expect(splitTsv("")).toEqual([]);
  });
  it("첫 줄이 칸 이름이면 차례가 달라도 맞춰요 · 모르는 칸은 알려요 · 탭이 없으면 알려요 · 많으면 잘라요", () => {
    const t = tablesOf("item", ctxOf(baseOf()))[0]!;
    const got = readPasted("설명\t이름\t메모\n감는 것\t붕대\t아무 말", t, 10);
    expect([got.head, got.lost, got.rows[0]![0], got.rows[0]![t.cols.findIndex((c) => c.k === "d")]]).toEqual([true, ["메모"], "붕대", "감는 것"]);
    expect(readPasted("붕대 하나", t, 10).noTab).toBe(true);
    expect(readPasted("붕대\t소모품\n통조림\t소모품\n사탕\t소모품", t, 2)).toMatchObject({ more: true, head: false, rows: { length: 2 } });
    expect(readPasted(`붕대${"\t".repeat(t.cols.length)}넘친 칸`, t, 2).extra).toBe(true);
  });
  it("수치 — 숫자 · 주사위 · 스탯 배수 · 잇기 · %", () => {
    const S = [{ id: "s1", n: "힘" }, { id: "s2", n: "힘줄" }];
    const of = (x: string) => readParts(x, S)?.parts.map((p) => `${p.sign < 0 ? "-" : "+"}${p.kind}:${p.v}${p.kind === "dice" ? `d${p.m}` : p.kind === "stat" ? `x${p.mul}` : ""}`);
    expect(of("1D6 + 힘×2 − 3")).toEqual(["+dice:1d6", "+stat:s1x2", "-num:3"]);
    expect(of("-2")).toEqual(["-num:2"]);
    expect(of("힘줄*0.5+힘")).toEqual(["+stat:s2x0.5", "+stat:s1x1"]);
    expect(readParts("10%", S)).toMatchObject({ pct: true, parts: [{ v: "10" }] });
    for (const x of ["두 개", "1D", "힘2", "+", "3힘", ""]) expect(readParts(x, S), x).toBeNull();
  });
});

describe("표 만들기", () => {
  it("스무 목록 모두 표가 나오고 · 칸 이름이 안 겹치고 · 그림과 조건은 없어요", () => {
    const c = ctxOf(baseOf({}, { grades: ["실패작", "보통"] }));
    for (const k of LIST_NOW) {
      const all = tablesOf(k, c);
      expect(all[0]!.id, k).toBe("main");
      expect(new Set(all.map((t) => t.id)).size, k).toBe(all.length);
      expect(new Set(all.map((t) => t.l)).size, `${k} 표 이름`).toBe(all.length);
      for (const t of all) {
        expect(new Set(t.cols.map((x) => x.l)).size, `${k} ${t.id}`).toBe(t.cols.length);
        expect(t.cols.map((x) => x.k), `${k} ${t.id}`).not.toEqual(expect.arrayContaining(["pic"]));
        expect(t.cols.some((x) => ["conds", "p_fit"].includes(x.k)), `${k} ${t.id}`).toBe(false);
        for (const x of t.cols) expect(typeof x.help({ c, d: {}, r: {} }), `${k} ${t.id} ${x.k}`).toBe("string");
      }
    }
    expect(tablesOf("recipe", c)[0]!.cols.map((x) => x.l)).toContain("보통이면");
  });
});

describe("기본 표", () => {
  it("적은 칸만 들어가고 나머지는 처음 값 · 꼭 필요한 칸이 비면 덜 채움 · 못 읽은 칸은 까닭과 함께 막혀요", () => {
    const r = run("item", "main", `이름\t분류\t희귀도\t한 칸에 겹치기 (최대)\t살 때 가격 (기본)\n붕대\t${CAT}\t${RAR}\t5\t1,200\n이상한 것\t소모픔\t${RAR}\t열개\t\n장갑\t${cat("equip").n}\t${RAR}\t\t`);
    expect(run("ailment", "main", "이름\t설명\n출혈\t피가 남").puts[0], "표시 글자가 비었어요").toMatchObject({ n: "출혈", draft: true });
    expect(r.look.st).toEqual(["new", "bad", "new"]);
    expect(why(r)).toEqual([`1:분류:${PA.why.none}`, `1:한 칸에 겹치기 (최대):${PA.why.num}`]);
    expect(r.puts[0]).toMatchObject({ n: "붕대", draft: false, d: { stack: 5, buy: 1200, give: true } });
    expect(r.puts[1]).toMatchObject({ n: "장갑", draft: false });
    expect(r.look.ok).toBe(2);
  });
  it("그 분류에서 안 쓰는 칸은 무시하고 알려요", () => {
    const r = run("item", "main", `이름\t분류\t장비칸\n약초\t${cat("mat").n}\t무기`);
    expect(r.look.note).toHaveLength(1);
    expect(r.look.st).toEqual(["new"]);
  });
  const band = have("item", "i1", "붕대", { cat: cat("use").id, rar: LISTS_0.rars[0]!.id, d: "옛 설명", say: "", eff: [], when: "any", stack: 10, noSell: false, buy: 5, sell: null, give: true });
  it("같은 이름 — 건너뛰기 · 덮어쓰기(적은 칸만) · 둘 다 두기", () => {
    const text = "이름\t설명\t살 때 가격 (기본)\n붕대\t새 설명\t";
    expect(run("item", "main", text, { had: [band] }).look).toMatchObject({ st: ["skip"], ok: 0, same: 1 });
    expect(run("item", "main", text, { had: [band], same: "over" }).puts[0]).toMatchObject({ id: "i1", d: { d: "새 설명", buy: 5 }, was: { id: "i1" } });
    const both = run("item", "main", `${text}\n붕대\t또\t`, { had: [band], same: "both" });
    expect(both.puts.map((x) => x.n)).toEqual(["붕대 (2)", "붕대 (3)"]);
    // 이름이 길면 (2)가 들어가게 앞을 줄여요
    const long = have("item", "i2", "가".repeat(20), band.d);
    expect(run("item", "main", `이름\t설명\n${"가".repeat(20)}\tㅇ`, { had: [long], same: "both" }).puts[0]!.n).toBe(`${"가".repeat(16)} (2)`);
  });
  it("보이지 않는 글자가 섞인 이름도 같은 이름으로 봐요(겹친 채로 들어가지 않게)", () => {
    expect(run("item", "main", [["붕\u200b대\u200b", ""], ["\u200b", ""]], { had: [band] }).look.st).toEqual(["skip", "bad"]);
  });
  it("표 안에서 같은 이름이 두 번 · 한도", () => {
    const two = "이름\t설명\n사탕\t하나\n사탕\t둘";
    expect(run("item", "main", two).look.st).toEqual(["new", "skip"]);
    expect(run("item", "main", two, { same: "over" }).look.st[1]).toBe("bad");
    expect(run("item", "main", two, { n: 1999, same: "both" }).look.st[1]).toBe("full");
    expect(run("gauge", "main", "이름\t시작값\n배고픔\t100", { live: GAUGE.max }).look.st).toEqual(["full"]);
  });
  it("도달 문구는 상태 · 수치 · 방향이 이름 · 스킬은 주인까지", () => {
    const at = have("threshold", "t1", "x", { bar: "hp", at: 30, dir: "down", t: "옛 글", eff: [] });
    const text = "상태\t수치\t방향\t문구\n체력\t30\t내려갈 때\t새 글\n체력\t10\t내려갈 때\t더";
    const c = ctxOf(baseOf());
    const dir = tablesOf("threshold", c)[0]!.cols[2]!.opts!({ c, d: {}, r: {} })[0]!.n;
    const r = run("threshold", "main", text.replaceAll("내려갈 때", dir), { had: [at], same: "over" });
    expect(r.look.st).toEqual(["over", "new"]);
    const sk = have("skill", "k1", "기합", { eff: [], cnt: "bat" }, { owner: "ch1" });
    expect(run("skill", "main", "이름\t주인 캐릭터\n기합\t두울\n기합\t하나", { had: [sk] }).look.st).toEqual(["draft", "skip"]);
  });
});

describe("여러 줄짜리 칸 · 효과의 표", () => {
  const item = (o: Raw = {}) => have("item", "i1", "붕대", { cat: cat("use").id, rar: LISTS_0.rars[0]!.id, d: "", say: "", eff: [], when: "any", stack: 10, noSell: false, buy: null, sell: null, give: true, ...o });
  it("효과 — 이름으로 읽고 · 빈 칸은 처음 값 · 틀린 칸에 까닭", () => {
    const text = "아이템 이름\t효과 종류\t고를 것\t누구에게\t몇 명까지\t수치\t얼마 동안\tN\n붕대\t체력\t\t고른 여러 명\t3\t1D6+2\t바로\t\n붕대\t없는 효과\t\t\t\t1\t\t\n없는 것\t체력\t\t\t\t1\t\t\n붕대\t체력\t\t\t\t두 개\t\t";
    const c = ctxOf(baseOf({ item: [["i1", "붕대", 0, cat("use").id]] }));
    const hp = tablesOf("item", c).find((t) => t.id === "e:eff")!.cols.find((x) => x.k === "k")!.opts!({ c, d: item().d, r: {} })[0]!.n;
    const r = run("item", "e:eff", text.replaceAll("\t체력\t", `\t${hp}\t`), { had: [item()] });
    expect(r.look.st).toEqual(["add", "bad", "bad", "bad"]);
    expect(r.puts[0]!.d.eff).toMatchObject([{ k: "hp", tg: "picks", tgN: 3, dur: "now", parts: [{ kind: "dice", v: 1, m: 6 }, { kind: "num", v: 2 }] }]);
    expect(why(r)).toEqual([`1:효과 종류:${PA.why.none}`, `2:아이템 이름:${PA.why.noPar("없는 것", "아이템")}`, `3:수치:${PA.why.val}`]);
  });
  it("이름이 바뀐 효과 — 옛 표의 \"행동 횟수\"도 \"행동 횟수 최대\"로 읽어요", () => {
    const row = (k: string) => `아이템 이름\t효과 종류\t고를 것\t수치\t얼마 동안\n붕대\t${k}\t탐색\t1\t오늘 하루`;
    for (const k of ["행동 횟수", "행동 횟수 최대"]) expect(run("item", "e:eff", row(k), { had: [item()] }).puts[0]?.d.eff, k).toMatchObject([{ k: "act_max", pick: "explore", dur: "day" }]);
    // 고를 것도 화면의 이름으로(전에는 영어 열쇠로만 읽혔어요)
    const stun = run("item", "e:eff", "아이템 이름\t효과 종류\t고를 것\t얼마 동안\tN\n붕대\t행동 못 함\t전투 행동\tN턴 동안\t2", { had: [item()] });
    expect([stun.puts[0]?.d.eff, why(stun)]).toMatchObject([[{ k: "stun", pick: "battle", dur: "turn", durN: 2 }], []]);
  });
  it("뒤에 더하기 · 바꾸기(그 이름의 옛 줄만 비움) · 한 항목의 줄 끝", () => {
    const old = { k: "men", pick: "", tg: "me", parts: [{ sign: 1, kind: "num", v: 1 }], min: null, max: null, unit: "n", dur: "now", cond: "none" };
    const c = ctxOf(baseOf({ item: [["i1", "붕대", 0, cat("use").id]] }));
    const hp = tablesOf("item", c).find((t) => t.id === "e:eff")!.cols.find((x) => x.k === "k")!.opts!({ c, d: item().d, r: {} })[0]!.n;
    const rows = [["붕대", hp, "", "", "", "5"], ["붕대", hp, "", "", "", "7"]];
    const r = (mode: "add" | "replace") => (run("item", "e:eff", rows, { had: [item({ eff: [old] })], mode }).puts[0]!.d.eff as Raw[]).length;
    expect([r("add"), r("replace")]).toEqual([3, 2]);
    expect(run("item", "e:eff", Array.from({ length: 13 }, () => rows[0]!), { had: [item()] }).look.st.filter((s) => s === "bad")).toHaveLength(1);
  });
  it("모아 놓으면 안 되는 줄(같은 재료 두 번)은 그 항목의 줄을 모두 빼요 · 덜 채운 항목은 다 차면 저절로 풀려요", () => {
    const c0 = baseOf({ item: [["i1", "붕대", 0], ["i2", "천", 0]], recipe: [["r1", "붕대 감기", 1]] });
    const rec = have("recipe", "r1", "붕대 감기", { gm: "none", res: "i1", resN: 1, mats: [], know: "start", where: "any", stat: "", succ: 10, time: "now", fail: "" }, { draft: true });
    const ok = run("recipe", "r:mats", [["붕대 감기", "천", "2"]], { base: c0, had: [rec] });
    expect(ok.puts[0]).toMatchObject({ draft: false, d: { mats: [{ i: "i2", c: 2 }] } });
    const dup = run("recipe", "r:mats", [["붕대 감기", "천", "2"], ["붕대 감기", "천", "1"]], { base: c0, had: [rec] });
    expect([dup.look.st, dup.puts.length]).toEqual([["bad", "bad"], 0]);
  });
  it("시설의 레벨 · 시간대별 탐색 표 — 번호나 이름으로 바깥 줄을 골라요 · 꺼진 칸의 표는 막아요", () => {
    const b = baseOf({ item: [["i1", "판자", 0]], facility: [["fc", "작업대", 0]], explore: [["ex", "숲", 0]] });
    const fac = have("facility", "fc", "작업대", { maxLv: 2, camps: [], conds: [], who: "all", pay: "inv", levels: [{ coin: 0, items: [], eff: [] }, { coin: 0, items: [], eff: [] }] });
    const r = run("facility", "r:levels/items", [["작업대", "2", "판자", "3"], ["작업대", "3", "판자", "1"]], { base: b, had: [fac] });
    expect((r.puts[0]!.d.levels as Raw[]).map((l) => l.items)).toEqual([[], [{ i: "i1", c: 3 }]]);
    expect(why(r)).toEqual([`1:레벨:${PA.why.idx(2)}`]);
    expect((run("facility", "r:levels", [["작업대", "1", "30"]], { base: b, had: [fac] }).puts[0]!.d.levels as Raw[])[0]).toMatchObject({ coin: 30 });
    const ex = (on: boolean) => have("explore", "ex", "숲", { byTz: on, rows: [{ kind: "item", ref: "i1", min: 1, max: 1, w: 1 }], ...(on ? { rowsT: [[{ kind: "item", ref: "i1", min: 1, max: 1, w: 1 }], []] } : {}) });
    const night = [["숲", "밤", "판자", "1", "2", "5"]];
    expect((run("explore", "r:rowsT/rows", night, { base: b, had: [ex(true)] }).puts[0]!.d.rowsT as Raw[][])[1]).toEqual([{ kind: "item", ref: "i1", min: 1, max: 2, w: 5 }]);
    expect(why(run("explore", "r:rowsT/rows", night, { base: b, had: [ex(false)] }))).toEqual([`0:탐색 표 이름:${PA.why.noTable("숲")}`]);
  });
  it("이름 묶음(맞는 탄환)은 겹치면 한 번만", () => {
    const lists = { ...LISTS_0, cats: [...LISTS_0.cats, { id: "cg", n: "총", m: "gun" as const, a: "" }, { id: "ca", n: "탄환", m: "ammo" as const, a: "" }] };
    const b = baseOf({ item: [["g1", "권총", 0, "cg"], ["a1", "9mm", 0, "ca"]] }, { lists });
    const gun = have("item", "g1", "권총", { cat: "cg", rar: LISTS_0.rars[0]!.id, d: "", gun: { hit: { n: 1, m: 4, add: 0 }, am: [] }, stack: 1, noSell: false, buy: null, sell: null, give: true });
    expect((run("item", "i:gun.am", [["권총", "9mm"], ["권총", "9mm"]], { base: b, had: [gun] }).puts[0]!.d.gun as Raw).am).toEqual(["a1"]);
  });
});

it("2,000줄도 금방 — 이름표를 줄마다 다시 만들지 않아요", () => {
  const names = Array.from({ length: 2000 }, (_, i) => [`i${i}`, `물건 ${i}`, 0, cat("mat").id] as never);
  const b = baseOf({ item: names, recipe: [["r1", "큰 레시피", 0]] });
  const rows = Array.from({ length: 2000 }, (_, i) => [`새 물건 ${i}`, CAT, RAR]);
  const t0 = performance.now();
  expect(run("item", "main", rows, { base: b, n: 0 }).look.ok).toBe(2000);
  expect(performance.now() - t0).toBeLessThan(3000);
});

describe("양식(.xlsx)", () => {
  it("시트 이름은 31자까지 · 못 쓰는 글자 빼기 · 안 겹치게 / 열 이름", () => {
    expect(sheetNames(["가/나", "가 나", "x".repeat(40), "x".repeat(40)])).toEqual(["가 나", "가 나 2", "x".repeat(31), `${"x".repeat(29)} 2`]);
    expect([0, 25, 26, 701, 702].map(colName)).toEqual(["A", "Z", "AA", "ZZ", "AAA"]);
  });
  it("스무 목록 모두 만들어지고 · 첫 줄을 그대로 붙여넣으면 칸 이름으로 알아봐요", () => {
    const c = ctxOf(baseOf({ item: [["i1", "A & B <\"특수\">", 0, "c1"]] }));
    for (const k of LIST_NOW) {
      const z = new TextDecoder().decode(formOf(k, c));
      expect(z.startsWith("PK"), k).toBe(true);
      for (const t of tablesOf(k, c)) {
        const got = readPasted(`${t.cols.map((x) => x.l).join("\t")}\n${t.cols.map(() => "가").join("\t")}`, t, 10);
        expect([got.head, got.lost, got.rows.length], `${k} ${t.id}`).toEqual([t.cols.length > 1 || got.head, [], 1]);
      }
    }
    if (process.env.FORM_OUT) for (const k of ["item", "facility", "threshold"] as const) writeFileSync(`${process.env.FORM_OUT}/${k}.xlsx`, formOf(k, c));
  });
});
