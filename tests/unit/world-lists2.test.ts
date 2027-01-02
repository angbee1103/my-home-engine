import { describe, expect, it } from "vitest";
import { readFacility } from "@/lib/world/bases";
import { readStage } from "@/lib/world/bonds";
import { readFarm, readRecipe } from "@/lib/world/crafts";
import { readEnemy } from "@/lib/world/enemies";
import { exploreRefs, exploreRows, readExplore } from "@/lib/world/explores";
import { shotFace, type Shot } from "@/lib/world/fit";
import { readGacha } from "@/lib/world/gacha";
import { LISTS_0 } from "@/lib/world/items";
import { METHODS, SYSTEMS, type ListKind } from "@/lib/world/keys";
import { blocks, checkOne, ctxOf, fill, newData, options, rowFirst } from "@/lib/world/lists/check";
import { KIND_ORDER, KINDS } from "@/lib/world/lists/kinds";
import { condSay, drawOnce } from "@/lib/world/lists/more";
import { noPics, picsOf } from "@/lib/world/lists/pics";
import { hasCfg, previewCfg, previewOf, whereOf } from "@/lib/world/lists/preview";
import { tabShown, type Field, type ListBase, type Raw } from "@/lib/world/lists/spec";
import { sumOf } from "@/lib/world/lists/sum";
import { readMpc } from "@/lib/world/mpcs";
import { rowRef, usesIt, usesNow } from "@/lib/world/lists/uses";
import { readPet } from "@/lib/world/pets";
import { readQuest, readTrain } from "@/lib/world/quests";
import { readSys } from "@/lib/world/rollRules";
import { readRules } from "@/lib/world/rules";
import { readTracker } from "@/lib/world/trackers";

/** 목록 관리의 나머지 열셋(W9-②-나 · D11-W9-2 14장) — 칸 · 검사 · 읽기 함수와의 짝 · 미리보기 */
const RULES = readRules({ v: 1, skill: true, bars: { hp: { on: true, n: "체력", start: 100 }, pol: { on: true, n: "오염도", start: 0 }, men: { on: true, n: "정신력", start: 100 } } });
const [S1, T1] = [RULES.stats[0]!.id, RULES.traits[0]!.id];
const base = (o: Partial<ListBase> = {}): ListBase => ({
  rules: RULES, lists: { ...LISTS_0, cats: METHODS.map((m, i) => ({ id: `k${i}`, n: m, m, a: "" })), boards: [{ id: "b1", n: "광장 게시판", m: "gm", c: 3, h: 24 }] }, sys: readSys(Object.fromEntries(SYSTEMS.map((k) => [k, true]))), crit: "x2", craft: "prob", grades: ["보통", "좋음"], skills: 0,
  names: {
    item: [["it1", "붕대", 0, "k0"], ["it2", "천", 0, "k2"], ["itG", "만두", 4, "k0"]], ailment: [["ail1", "출혈", 0]], enemy: [["en1", "그림자", 0]], mpc: [["mp1", "상인", 0]], recipe: [["rc1", "죽", 0]], facility: [["fc1", "부엌", 0]], training: [["tr1", "단련", 0]],
    quest: [["qs1", "배달", 0]], ending: [["ed1", "탈출", 0]], pet: [["pt1", "고양이", 0]], bond_stage: [["bs1", "공명", 0]],
  },
  infos: [], flags: [{ id: "fl1", n: "문 열림" }], places: [{ id: "pl1", n: "다락" }, { id: "camp", n: "거점", k: "c" }, { id: "area", n: "숲", k: "a" }], tz: ["낮", "밤"], chars: [{ id: "ch1", n: "이슬" }], ...o,
});
const c = ctxOf(base());
const hp = (o: Raw = {}) => ({ k: "hp", pick: "", tg: "me", parts: [{ sign: 1, kind: "num", v: 5 }], min: null, max: null, unit: "n", dur: "now", cond: "none", ...o });
const D6 = [{ sign: 1, kind: "dice", v: 1, m: 6 }, { sign: 1, kind: "num", v: 4 }];
const DAY = { what: "day", name: "", st: "", cmp: "ge", val: 3 };
const got = (k: ListKind, o: Raw, w = c) => checkOne(k, "x", "이름", { ...newData(k, w), ...o }, w);
const bad = (k: ListKind, o: Raw, w = c) => got(k, o, w).faults.map((f) => f.k);
const same = (a: object, d: Raw, keys: string[]) => { for (const x of keys) expect((a as Raw)[x], x).toEqual(d[x]); };

/** 모든 칸을 한 번씩 채운 모습 */
const FULL: Partial<Record<ListKind, Raw>> = {
  recipe: { gm: "world", g0: "it1", g1: "itG", res: "it2", gN: 2, fail: "it2", mats: [{ i: "it1", c: 2 }], know: "learn", where: "fac", fac: "fc1", facLv: 2, stat: T1, succ: 12, time: "min", mins: 45, okT: "됐다", ngT: "탔다" },
  explore: { byTz: true, rows: [{ kind: "item", ref: "it1", min: 1, max: 1, w: 5 }], rowsT: [[{ kind: "item", ref: "it1", min: 1, max: 3, w: 5 }], [{ kind: "cat", ref: "k0", min: 1, max: 1, w: 3 }]] },
  gacha: { autoW: false, rows: [{ i: "it1", c: 1, w: 30 }, { i: "cat:k0", c: 2, w: 70 }], cost: "item", costI: "it2", costIN: 3, ceil: true, ceilN: 20, ceilR: "r3", fx: false },
  enemy: { pic: "f1", hp: 40, atk: D6, atkN: 2, inT: "온다", atkT: [{ t: "할퀸다" }], dieT: "흩어진다", hitE: [hp({ tg: "me", parts: [{ sign: -1, kind: "num", v: 2 }], pct: 50 })], meetE: [], meet1: false, spE: [], weak: [{ x: S1, m: 1.5 }, { x: "cat:k1", m: 2 }], drops: [{ kind: "item", ref: "it1", min: 1, max: 2, pct: 50 }, { kind: "cat", ref: "k0", min: 1, max: 1, pct: 10 }, { kind: "coin", ref: "", min: 100, max: 5000, pct: 100 }], rewB: 3 },
  tracker: { pic: "f1", inT: "긁는 소리", when: "pturn", pct: 20, places: ["pl1"], conds: [DAY], deal: "fight", foe: "en1", rs: S1, rv: 15, fail: "ail", fAil: "ail1", chase: { on: true, n: 4, unit: "move" } },
  mpc: {
    d: "소개", pm: "many", pic: "f1", faces: [{ n: "웃음", p: "f2" }], place: "area", conds: [DAY], cShop: true, cGift: true, cEdu: true, cQuest: true, loveOn: true, stages: [{ id: "s1", n: "낯섦", a: 0 }, { id: "s2", n: "단골", a: 20 }],
    lines: [{ w: "always", t: "어서 와", face: "웃음" }, { w: "st:s2", t: "왔구나", face: "" }, { w: "tz:1", t: "늦었네", face: "" }, { w: "like", t: "이걸 나한테?", face: "웃음" }], likes: [{ i: "it1", v: 5 }], hates: [{ i: "cat:k2", v: 3 }], other: 2, edu: [{ t: "tr1", s: "s2" }], sell: [{ i: "it1", p: null, k: "day", n: 3 }, { i: "cat:k0", p: 10, k: "inf", n: 1 }], buy: [{ i: "it2", p: 4 }], adj: [{ s: "s2", v: -10 }],
  },
  quest: {
    d: "설명", from: "board", board: "b1", conds: [{ what: "bond", name: "mp1", st: "", cmp: "ge", val: 10 }], goals: [{ k: "give", x: "it1", c: 2, t: "" }, { k: "kill", x: "en1", c: 3, t: "" }, { k: "place", x: "area", c: 1, t: "" }, { k: "flag", x: "fl1", c: 1, t: "불 켜기" }, { k: "roll", x: S1, c: 1, t: "" }],
    rewI: [{ i: "it2", c: 1 }], rewC: 50, rewL: [{ m: "mp1", v: 5 }], rewB: 2, rewE: [hp()], letter: true, letT: "고마워요", lfrom: "mp1", rep: "daily", retake: false, invite: false,
  },
  training: { say: "땀", stat: T1, amt: 2, conds: [{ what: "stat", name: S1, st: "", cmp: "ge", val: 5 }], coin: 30, item: "it1", itemN: 2, chk: "yes", cs: S1, cv: 14, day: 3 },
  bond_stage: { at: 40, d: "설명" },
  pet: {
    pic: "f1", hp: 25, role: "atk", atk: D6, buff: [hp({ k: "atk", dur: "always" })], stages: [{ n: "새끼", a: 0, h: "졸림", p: "f2", atk: D6, buff: [] }, { n: "다 큼", a: 50, h: "", p: null, atk: D6, buff: [hp({ k: "atk", dur: "always" })] }], byS: true, withN: 2, get: "summon", ss: S1, sv: 13,
    hunger: { when: "hour", every: 8, amt: 2 }, feeds: [{ item: "it1", hp: 5, grow: 3 }, { item: "cat:k0", hp: 0, grow: 1 }],
  },
  farm: { fk: "ani", pic: "f1", seed: "it1", where: "fac", fac: "fc1", stages: [{ n: "알", h: 0.5, t: "톡", p: "f2" }, { n: "닭", h: 12, t: "", p: null }], care: true, careN: "모이", careH: 6, careB: "chk", careV: 2, hchk: true, hs: S1, hv: 11, ymode: "one", yield: [{ i: "it1", a: 1, b: 3, w: 5 }, { i: "it2", a: 1, b: 1, w: 1 }], failY: "half", after: "prod", prodH: 24 },
  facility: { pic: "f1", maxLv: 2, conds: [{ what: "fac", name: "fc1", st: "", cmp: "ge", val: 1, at: "camp" }], who: "gm", pay: "both", camps: ["camp"], levels: [{ coin: 0, items: [], eff: [] }, { coin: 100, items: [{ i: "it1", c: 5 }], eff: [hp({ k: "stat", pick: S1, dur: "always" })] }] },
  ending: { pic: "f1", body: "문이 열렸다." },
};
const READ: Partial<Record<ListKind, (d: Raw) => object>> = {
  explore: (d) => readExplore("x", "이름", d), gacha: (d) => readGacha("x", "이름", d), enemy: (d) => ({ ...readEnemy("x", "이름", d), atkT: readEnemy("x", "이름", d).atkT.map((t) => ({ t })) }), tracker: (d) => readTracker("x", "이름", d), mpc: (d) => readMpc("x", "이름", d),
  quest: (d) => readQuest("x", "이름", d), training: (d) => readTrain("x", "이름", d), bond_stage: (d) => readStage("x", "이름", d), pet: (d) => readPet("x", "이름", d), farm: (d) => readFarm("x", "이름", d), facility: (d) => readFacility("x", "이름", d),
  recipe: (d) => { const r = readRecipe("x", "이름", d); return { ...r, g0: r.g[0], g1: r.g[1], g2: r.g[2], time: r.mins ? "min" : "now" }; },
};

describe("나머지 열세 목록", () => {
  const more = Object.keys(FULL) as ListKind[];
  it("열셋 · 차례는 시안 그대로", () => {
    expect(more.length).toBe(13);
    expect(KIND_ORDER.flatMap((g) => g.kinds).filter((k) => more.includes(k))).toEqual(["pet", "recipe", "explore", "gacha", "enemy", "tracker", "mpc", "quest", "training", "bond_stage", "farm", "facility", "ending"]);
  });
  for (const k of more)
    it(`${k}: 다 채운 항목이 그대로 저장되고 · 놀이 쪽 읽기 함수가 같은 값으로 읽어요`, () => {
      const r = got(k, FULL[k]!);
      expect(r.faults).toEqual([]);
      for (const [key, v] of Object.entries(FULL[k]!)) expect(r.d[key], key).toEqual(v);
      expect(checkOne(k, "x", "이름", r.d, c)).toEqual(r);
      const read = READ[k];
      // 놀이 쪽이 안 쓰는 열쇠(표정의 그림 …)까지 똑같이 읽는지
      if (read) same(read(r.d), r.d, Object.keys(FULL[k]!));
      expect(sumOf(k, r.d, c), "한 줄 요약").not.toContain("없어진");
      const p = previewOf(k, "이름", r.d, c);
      expect([p.where, p.where === whereOf(k), JSON.stringify(p).includes("undefined"), JSON.stringify(p).includes("없어진")]).toEqual([p.where, true, false, false]);
      expect(p.where).not.toBe("");
      // 빈 새 항목도 화면이 멈추지 않아요
      const empty = newData(k, c);
      expect(typeof sumOf(k, empty, c) + typeof previewOf(k, "", empty, c).t).toBe("stringstring");
      expect(typeof sumOf(k, { junk: 1 }, c) + typeof previewOf(k, "", fill(k, { stages: "x", rows: 3, atk: null }, c), c).t).toBe("stringstring");
    });
});

describe("검사(시안 `errsOf`)", () => {
  it("비어 있음은 덜 채운 항목이면 안 막고 · 틀린 것은 막아요", () => {
    const e = got("recipe", {}).faults;
    expect([e.map((f) => f.k).sort(), blocks(e, true)]).toEqual([["mats", "res"], []]);
    expect(blocks(got("quest", { goals: [{ k: "give", x: "없음", c: 1, t: "" }] }).faults, true).map((f) => f.k)).toEqual(["goals"]);
    expect(got("tracker", {}).faults.map((f) => f.k)).toEqual(["inT"]);
    expect(got("mpc", { pm: "many" }).faults.map((f) => f.k)).toEqual(["pic", "faces"]);
  });
  it("레시피 — 등급 2 ~ 5개 · 확률 합 100 · 점수는 아래로 커야 · 등급마다 효과가 다른 아이템은 못 써요 · 같은 재료 두 줄", () => {
    const mats = [{ i: "it1", c: 1 }];
    const own = (l: [number, string][]) => ({ gm: "own", mats, own: l.map(([p, i], n) => ({ n: `등급${n}`, p, i })) });
    expect([bad("recipe", own([[60, "it1"], [40, "it2"]])), bad("recipe", own([[60, "it1"], [30, "it2"]])), bad("recipe", own([[100, "it1"]])), bad("recipe", own([[60, "it1"], [40, "itG"]]))]).toEqual([[], ["own"], ["own"], ["own"]]);
    const score = ctxOf(base({ craft: "score" }));
    expect([bad("recipe", own([[0, "it1"], [5, "it2"]]), score), bad("recipe", own([[5, "it1"], [5, "it2"]]), score)]).toEqual([[], ["own"]]);
    expect(bad("recipe", { res: "it1", mats: [...mats, ...mats] })).toEqual(["mats"]);
    // 등급을 끈 세계는 결과 하나 · 켠 세계는 등급 칸 하나만 있어도 돼요
    expect([bad("recipe", { mats, g1: "it1" }), bad("recipe", { mats, g1: "it1" }, ctxOf(base({ grades: [] })))]).toEqual([[], ["res"]]);
    // 등급을 잠깐 껐어도 등급 칸은 남아요
    expect(got("recipe", { mats, res: "it1", g1: "it2" }, ctxOf(base({ grades: [] }))).d.g1).toBe("it2");
  });
  it("최소 > 최대 · 소수 칸 · 화폐의 큰 수 · 먹이 한 줄은 둘 중 하나는", () => {
    const row = (o: Raw) => ({ rows: [{ kind: "item", ref: "it1", min: 1, max: 1, w: 1, ...o }] });
    expect([bad("explore", row({ min: 3 })), bad("explore", row({ w: 0 })), bad("explore", row({ kind: "cat", ref: "없음" })), bad("explore", row({ kind: "cat", ref: "k0" }))]).toEqual([["rows"], ["rows"], ["rows"], []]);
    expect([bad("enemy", { weak: [{ x: S1, m: 1 }] }), bad("enemy", { weak: [{ x: S1, m: 1.25 }] }), bad("enemy", { weak: [{ x: S1, m: 1.3 }] })]).toEqual([["weak"], ["weak"], []]);
    expect(bad("enemy", { drops: [{ kind: "item", ref: "it1", min: 100, max: 200, pct: 1 }] })).toEqual(["drops"]);
    expect(bad("pet", { feeds: [{ item: "it1", hp: 0, grow: 0 }] })).toEqual(["feeds"]);
    expect([bad("enemy", { atk: [] }), bad("enemy", { atk: [{ sign: 1, kind: "stat", v: S1 }] }), bad("enemy", { atk: [{ sign: 1, kind: "num", v: null }] })]).toEqual([["atk"], ["atk"], ["atk"]]);
  });
  it("조건 — 그 자리에서 되는 종류 · 있는 것만", () => {
    const one = (o: Raw) => ({ inT: "글", conds: [{ ...DAY, ...o }] });
    expect([bad("tracker", one({})), bad("tracker", one({ what: "item", name: "it1" })), bad("tracker", one({ what: "flag", name: "없음", st: "on" })), bad("tracker", one({ what: "flag", name: "", st: "on" }))]).toEqual([[], ["conds"], ["conds"], ["conds"]]);
    expect(bad("quest", { goals: [{ k: "give", x: "it1", c: 1, t: "" }], conds: [{ what: "item", name: "it1", st: "", cmp: "ge", val: 1 }] })).toEqual([]);
    expect(condSay({ what: "fac", name: "fc1", st: "", cmp: "ge", val: 2, at: "camp" }, c)).toBe("거점 부엌 시설 레벨 2 이상");
    expect(condSay({ what: "모름" }, c)).toBe("고칠 것");
  });
  it("호감도 단계 — 번호는 저절로 · 겹치지 않고, 지운 단계를 가리키는 줄은 고칠 것", () => {
    const f = KINDS.mpc!.tabs.flatMap((t) => t.fields).find((x) => x.t === "rows" && x.k === "stages") as Extract<Field, { t: "rows" }>;
    expect(rowFirst(f, {}, c, ["s1", "s3"])).toEqual({ id: "s2", n: "", a: 0 });
    const r = got("mpc", { loveOn: true, stages: [{ n: "가", a: 0 }, { id: "s1", n: "나", a: 5 }] });
    expect((r.d.stages as Raw[]).map((s) => s.id)).toEqual(["s2", "s1"]);
    expect(bad("mpc", { loveOn: true, stages: [], lines: [{ w: "st:s9", t: "글" }] })).toEqual(["lines"]);
    expect(options("when", c, { stages: [{ id: "s1", n: "단골" }] }).map((o) => o.id)).toEqual(["always", "st:s1", "tz:0", "tz:1"]);
  });
  it("기능을 잠깐 꺼도 적은 줄은 남아요 — 상점 · 교육 · 시간대별 표 / 그림을 안 쓰면 그림은 빠져요", () => {
    const r = got("mpc", { ...FULL.mpc, cShop: false, cEdu: false, pm: "none" });
    expect([r.faults, (r.d.sell as []).length, (r.d.edu as []).length, r.d.pic, r.d.faces]).toEqual([[], 2, 1, null, []]);
    expect(KINDS.mpc!.tabs.filter((t) => tabShown(t, r.d, c)).map((t) => t.id)).toEqual(["base", "can", "talk", "love"]);
    const off = ctxOf(base({ tz: [] }));
    expect(got("explore", FULL.explore!, off)).toMatchObject({ faults: [], d: { byTz: true, rowsT: FULL.explore!.rowsT } });
    expect(got("explore", { ...FULL.explore, byTz: false }).d.rowsT, "시간대별을 끄면 그 표는 비워요").toEqual([]);
    // 시간대가 늘면 빈 표가 하나 생기고 고칠 것으로
    expect(bad("explore", FULL.explore!, ctxOf(base({ tz: ["낮", "밤", "새벽"] })))).toEqual(["rowsT"]);
  });
  it("시설의 레벨은 최대 레벨 수만큼 · 어느 레벨의 어느 칸인지 적어 줘요", () => {
    expect((got("facility", { maxLv: 3 }).d.levels as []).length).toBe(3);
    const e = got("facility", { maxLv: 2, levels: [{ coin: 0, items: [], eff: [] }, { coin: 0, items: [{ i: "", c: 1 }], eff: [] }] }).faults;
    expect(e.map((f) => [f.k, f.why])).toEqual([["levels", "2레벨 · 비용 아이템 — 1번째 줄 아이템 — 비어 있음"]]);
  });
  it("단계마다 효과 따로를 켜면 기본 값이 단계마다 복사돼요 · 끄면 단계의 값은 비워요", () => {
    const f = KINDS.pet!.tabs.flatMap((t) => t.fields).find((x) => x.t === "tgl" && x.k === "byS") as Extract<Field, { t: "tgl" }>;
    const d = { role: "atk", atk: D6, buff: [], stages: [{ n: "새끼", a: 0 }] };
    expect(f.fill!(d, c)).toEqual({ stages: [{ n: "새끼", a: 0, atk: D6, buff: [] }] });
    expect((got("pet", { ...FULL.pet, byS: false }).d.stages as Raw[]).map((s) => [s.atk, s.buff])).toEqual([[[], []], [[], []]]);
  });
});

describe("그림 · 탐색 표 · 목록 설정", () => {
  it("한 항목의 그림 여러 장 — 대표 · 단계 · 표정 / 복제하면 그림은 빠져요", () => {
    expect([picsOf(FULL.pet!).map((x) => x.file), picsOf(FULL.mpc!).map((x) => x.k), picsOf({ stages: "x", faces: [null, { p: 3 }] })]).toEqual([["f1", "f2"], ["pic", "faces"], []]);
    expect([picsOf(noPics(FULL.farm!)), (noPics(FULL.farm!).stages as []).length]).toEqual([[], 2]);
  });
  const fit = (shape: string, o: Raw = {}) => ({ shape, crop: { zoom: 100, x: 50, y: 50, ...o } });
  it("그림마다의 맞춤 — 고른 모양 · 자리 그대로 · 손대지 않은 것과 틀린 것은 안 적어요 · 자리가 정해진 그림은 그 모양으로", () => {
    const d = got("ending", { pic: "f1", pic_fit: fit("tall", { zoom: 200, x: 0 }) }).d;
    expect(d.pic_fit).toEqual(fit("tall", { zoom: 200, x: 0 }));
    expect(got("ending", { pic: "f1", pic_fit: fit("orig", { zoom: 200 }) }).d).not.toHaveProperty("pic_fit");
    expect(got("ending", { pic: "f1", pic_fit: fit("url(x)") }).d).not.toHaveProperty("pic_fit");
    expect(got("ending", { pic: null, pic_fit: fit("tall") }, c).d).not.toHaveProperty("pic_fit");
    expect(got("enemy", { ...FULL.enemy, pic_fit: fit("tall", { y: 0 }) }).d.pic_fit).toEqual(fit("wide", { y: 0 }));
    expect(got("enemy", { ...FULL.enemy, pic_fit: fit("wide") }).d).not.toHaveProperty("pic_fit");
    const pet = got("pet", { ...FULL.pet, stages: [{ n: "새끼", a: 0, h: "", p: "f2", p_fit: fit("sq") }, { n: "다 큼", a: 5, h: "", p: null, p_fit: fit("sq") }] }).d;
    expect((pet.stages as Raw[]).map((s) => s.p_fit)).toEqual([fit("sq"), undefined]);
    expect(JSON.stringify(noPics(pet))).not.toContain("_fit");
    expect(readPet("x", "이름", pet).stages[0]!.fit).toEqual(fit("sq"));
    // 단계에 그림이 있으면 그 그림의 맞춤, 없으면 대표 그림과 그 맞춤
    const def = { pic: "a", fit: fit("wide") as Shot };
    expect([shotFace(def, { p: "b" }), shotFace(def, { p: null, fit: fit("sq") as Shot }), shotFace(undefined)]).toEqual([{ pic: "b" }, { pic: "a", fit: fit("wide") }, { pic: null }]);
  });
  it("MPC의 표정 이름을 바꾸면 대사도 따라가고 · 빼면 기본 그림 · 반응은 켠 기능의 것만 고를 수 있어요", () => {
    const f = KINDS.mpc!.tabs.flatMap((t) => t.fields).find((x) => x.t === "rows" && x.k === "faces") as Extract<Field, { t: "rows" }>;
    const was = { faces: [{ n: "웃음", p: "a" }, { n: "화남", p: "b" }], lines: [{ w: "always", t: "x", face: "웃음" }, { w: "always", t: "y", face: "화남" }] };
    const faces = (now: Raw) => (f.follow!(was, now).lines as Raw[]).map((l) => l.face);
    expect(faces({ ...was, faces: [{ n: "미소", p: "a" }, { n: "화남", p: "b" }] })).toEqual(["미소", "화남"]);
    expect(faces({ ...was, faces: [{ n: "화남", p: "b" }] })).toEqual(["", "화남"]);
    expect(faces({ ...was, faces: [...was.faces, { n: "", p: null }] })).toEqual(["웃음", "화남"]);
    const when = (d: Raw) => options("when", c, d).map((o) => o.id);
    expect([when({ cShop: true }).slice(-2), when({ cGift: true }).slice(-3), when({}).includes("buy")]).toEqual([["buy", "sell"], ["like", "hate", "gift"], false]);
    expect(bad("mpc", { ...FULL.mpc, lines: [{ w: "always", t: "x", face: "없는 표정" }] })).toEqual(["lines"]);
    expect(bad("mpc", { ...FULL.mpc, cShop: false, lines: [{ w: "buy", t: "x", face: "" }] }), "기능을 잠깐 꺼도").toEqual([]);
  });
  it("쓰는 곳 — 저장된 것에 아직 저장 안 한 고침을 얹어요(떼어 냄 · 지움은 빼고 · 새로 건 것은 더함)", () => {
    const ref = (id: string) => ({ at: "list" as const, kind: "quest" as const, id, n: id });
    const e = (id: string, d: Raw, del?: true) => ({ now: { id, kind: "quest" as const, n: id, d }, ...(del ? { del } : {}) });
    const on = { from: "board", board: "b1" };
    const saved = { refs: [ref("q1"), ref("q2"), ref("q3"), { at: "entry" as const, id: "e1", n: "우물" }], n: 4, held: 0, run: 0 };
    const now = usesNow("boards:b1", saved, [e("q1", { ...on, board: "b2" }), e("q2", on, true), e("q3", on), e("tmp-1", on), e("q9", { from: "mpc", board: "b1" })]);
    expect([now.refs.map((r) => r.id), now.n]).toEqual([["q3", "e1", "tmp-1"], 3]);
    expect(usesNow("boards:b1", null, []).n).toBe(0);
    expect([usesIt("cats:k0", "explore", FULL.explore!), usesIt("cats:k1", "enemy", FULL.enemy!), usesIt("cats:k9", "enemy", FULL.enemy!), usesIt("rars:r3", "gacha", FULL.gacha!), usesIt("en1", "quest", FULL.quest!), usesIt("en", "quest", FULL.quest!)]).toEqual([true, true, false, true, true, false]);
    expect([rowRef("boards:b1"), rowRef("boards:"), rowRef("bond:b1"), rowRef(`cats:${"x".repeat(41)}`)]).toEqual([{ k: "boards", id: "b1" }, null, null, null]);
  });
  it("표 읽기 — 시간대 · 가리키는 것 · 한 번 뽑아 보기", () => {
    const t = readExplore("x", "숲", FULL.explore);
    expect([exploreRows(t, 1)[0]!.kind, exploreRows(t, null)[0]!.max, exploreRows(t, 5)[0]!.max]).toEqual(["cat", 1, 1]);
    expect(exploreRefs(t)).toEqual({ items: ["it1", "it1"], cats: ["k0"] });
    expect(readExplore("x", "숲", { rows: [{ kind: "item", ref: "a b", min: 1, max: 1, w: 1 }, { kind: "cat", ref: "k0", min: 5, max: 2, w: 0 }] }).rows).toEqual([{ kind: "cat", ref: "k0", min: 2, max: 5, w: 1 }]);
    expect([drawOnce(FULL.explore!, 0, c, () => 0.99), drawOnce(FULL.explore!, 1, c, () => 0), drawOnce({}, null, c)]).toEqual(["[얻기] 찾은 것 — 붕대 3개", `[얻기] 찾은 것 — ${METHODS[0]} 분류 중 하나 1개`, "나오는 것 없음"]);
  });
  it("모든 상태이상에 걸리는 효과는 〈없어진 항목〉이 아니라 〈모든 상태이상〉으로 적어요", () => {
    expect(sumOf("item", { ...newData("item", c), eff: [{ k: "ail_resist", pick: "", tg: "me", parts: [{ sign: 1, kind: "num", v: 10 }], min: null, max: null, unit: "n", dur: "always", cond: "none" }] }, c)).toContain("모든 상태이상");
  });
  it("목록 설정의 미리보기", () => {
    for (const k of ["item", "madness", "quest", "bond_stage"] as const) expect([hasCfg(k), previewCfg(k, c).kv.length > 0]).toEqual([true, true]);
    expect(hasCfg("mpc")).toBe(false);
  });
});
