import { describe, expect, it } from "vitest";
import { BLOCK_KINDS, readBlocks, walk, type Block, type BlockKind } from "@/lib/world/engine/blocks";
import { readEntry } from "@/lib/world/engine/blocks";
import { ENTRY_SYS, ROLL_SYS, SYSTEMS, type SysKey } from "@/lib/world/keys";
import { LAB_OPS } from "@/lib/world/lab";
import { LAB_SYS, labEntries } from "@/lib/world/labBlocks";
import { labPlaceEntries, labPlaces } from "@/lib/world/labPlaces";
import { fxWorldOf } from "@/lib/world/engine/fxWorld";
import { LAB_MAD_SET, labMads, labMutEnd, labMutEntries, labMutMeds, labReaches } from "@/lib/world/labMut";
import { readMad, readReach } from "@/lib/world/minds";
import { madUse, mutUse, reachUse } from "@/lib/world/engine/body";
import { LAB_DROP_FOE, LAB_HUNT_AT, labDropFoe, labHuntEntries, labTrackers } from "@/lib/world/labHunt";
import { readTracker } from "@/lib/world/trackers";
import { labDexEntries, labHands } from "@/lib/world/labDex";
import { readHandout } from "@/lib/world/handouts";
import { LAB_CATS, labArms, labBattleEntries, labFoes, type LabArmKey } from "@/lib/world/labBattle";
import { labAilEntries, labAils, labFightSkills, labMeds } from "@/lib/world/labAil";
import { readAil } from "@/lib/world/ailments";
import { ailUse } from "@/lib/world/engine/ail";
import { seenOf } from "@/lib/world/kit/ails";
import { readEnemy } from "@/lib/world/enemies";
import { validEffect } from "@/lib/world/engine/valid";
import { LISTS_0, checkItem, readItem } from "@/lib/world/items";
import { ENTRY_LIMITS } from "@/lib/world/limits";
import { W_DONE, wOrder } from "../access/worldPlan";
import { AIL_PARTS, BASE_PARTS, BATTLE_PARTS, HUNT_PARTS, MUT_PARTS, BLOCK_BUNDLE, BLOCK_SYS, CRAFT_PARTS, LETTER_PARTS, BOND_PARTS, EXPLORE_PARTS, FX_PARTS, LIVE_PARTS, MPC_PARTS, QUEST_PARTS, SYS_BUNDLE, TIME_PARTS, W3_PARTS } from "../world/coverage";
import { LAB_BOARDS, LAB_PLACE_ITEMS, labMpcs, labQuests, labTrains } from "@/lib/world/labPlaces";
import { LAB_CRAFT_ITEMS, labFarms, labRecipes } from "@/lib/world/labCraft";
import { LAB_GAUGE_NAME, LAB_PET_NAME, labGauges, labLiveEff, labPets } from "@/lib/world/labLive";
import { readGauge, readPet } from "@/lib/world/pets";
import { LAB_BOND_ITEMS, LAB_COOPS, LAB_SKILL, LAB_STAGES, labStackSkill, labExplores, labManySkill, labTables } from "@/lib/world/labBond";
import { readStage, sortStages } from "@/lib/world/bonds";
import { checkSkill, readCoop, readSkill } from "@/lib/world/skills";
import { readGacha } from "@/lib/world/gacha";
import { labFacs } from "@/lib/world/labBase";
import { readFacility } from "@/lib/world/bases";
import { farmWhole, readFarm, readRecipe, recipeWhole } from "@/lib/world/crafts";
import { readExplore, type ExploreDef } from "@/lib/world/explores";
import { labItems } from "@/lib/world/lab";
import { RULES_0 } from "@/lib/world/rules";
import { readLists } from "@/lib/world/items";
import { readQuest, readTrain } from "@/lib/world/quests";
import { readMpc } from "@/lib/world/mpcs";
import { entryMpc } from "@/lib/world/engine/mpc";

/**
 * 빠짐 검사(28 문서 8-2) — 끝낸 묶음의 블록 · 시스템이 연습실에 다 있나. 목록은 tests/world/coverage.ts.
 * 연습 진입은 서버가 넣는 것과 같은 함수(readEntry)로 읽어서, 읽다가 떨어져 나가는 블록이 없는지도 봐요.
 */
const ids = { place: (k: string) => `pl-${k}`, flag: (k: string) => `fl-${k}`, item: (k: string) => `it-${k}`, mpc: (k: string) => `mp-${k}`, quest: (k: string) => `qs-${k}`, train: (k: string) => `tr-${k}`, recipe: (k: string) => `rc-${k}`, fac: (k: string) => `fc-${k}`, gauge: (k: string) => `gz-${k}`, pet: (k: string) => `pt-${k}`, explore: (k: string) => `ex-${k}`, table: (k: string) => `gc-${k}` };
const made = { item: ids.item, stat: "s1", look: "s3", fac: "fc-bench", garden: "fc-garden" };
const facs = labFacs({ item: ids.item, look: "s3", fac: ids.fac, rest: ids.place("rest") }).map((f) => readFacility(ids.fac(f.key), f.name, f.data));
const recipes = labRecipes(made).map((r) => readRecipe(ids.recipe(r.key), r.name, r.data));
const gauges = labGauges({ item: ids.item, stat: "s1", look: "s3" }).map((g) => readGauge(ids.gauge(g.key), LAB_GAUGE_NAME[g.key], g.data));
const pets = labPets({ item: ids.item, stat: "s1", look: "s3" }).map((p) => readPet(ids.pet(p.key), LAB_PET_NAME[p.key], p.data));
const tables = labTables({ item: ids.item }).map((t) => readGacha(ids.table(t.key), t.name, t.data));
const stages = sortStages(LAB_STAGES.map((t, i) => readStage(`bs${i}`, t.name, t.data)));
const coops = LAB_COOPS.map((t, i) => readCoop(`cp${i}`, t.name, t.data));
const skill = readSkill("sk", LAB_SKILL.name, LAB_SKILL.data, "c1");
const farms = labFarms(made).map((f) => readFarm(`fm-${f.key}`, f.name, f.data));
// 블록 연습실 + 장소 연습실(W5-① — [이동] · 지도 · 탐색)
const lab = [...labEntries({ fw: "f-w", fc: "f-c" }, "i-band", "p-"), ...labDexEntries({ hand: (k) => `ho-${k}`, flag: "f-o" }, "h-"), ...labPlaceEntries(ids, "q-"), ...labBattleEntries({ foe: (k) => `en-${k}`, item: (k) => `it-${k}` }, "x-", "s1"), ...labAilEntries({ ail: (k) => `ai-${k}`, item: (k) => `it-${k}` }, "y-"), ...labHuntEntries({ tk: (k) => `tk-${k}`, foe: "en-drop", flag: "f-h" }, "z-"), ...labMutEntries((k) => `it-${k}`, "m-")];
const hands = labHands("f-o").map((h) => readHandout(`ho-${h.key}`, h.name, h.data));
const read = lab.map((e, i) => readEntry({ id: `e${i}`, place_id: null, name: e.name, kind: e.kind, ord: i, rev: 1, data: e.data }));

describe("빠짐 검사", () => {
  it("블록 27종 · 시스템 29가지 모두 켜는 묶음이 적혀 있어요(바른 모양)", () => {
    expect(Object.keys(BLOCK_BUNDLE).sort()).toEqual([...BLOCK_KINDS].sort());
    expect(Object.keys(SYS_BUNDLE).sort()).toEqual([...SYSTEMS].sort());
    expect([...Object.values(BLOCK_BUNDLE), ...Object.values(SYS_BUNDLE)].filter((b) => Number.isNaN(wOrder(b)))).toEqual([]);
  });

  it("연습 진입은 읽어도 그대로예요(떨어져 나가는 블록 · 갈래 0 · 이름은 버튼 글 끝 안)", () => {
    for (const [i, e] of lab.entries()) {
      let raw = 0;
      const count = (l: unknown[]) => l.forEach((b) => { raw++; count(((b as { br?: { ch: unknown[] }[] }).br ?? []).flatMap((x) => x.ch)); });
      count((e.data.blocks as unknown[]) ?? []);
      let got = 0;
      walk(read[i]!.blocks, () => void got++);
      expect(got, e.name).toBe(raw);
      expect(read[i]!.name, e.name).toBe(e.name);
      expect([...e.name].length).toBeLessThanOrEqual(ENTRY_LIMITS.name);
    }
    // 블록 번호는 세계 안에서 하나("한 번만 실행"의 열쇠)
    const ids: string[] = [];
    for (const e of read) walk(e.blocks, (b) => void ids.push(b.id));
    expect(new Set(ids).size).toBe(ids.length);
    expect(readBlocks([]).length).toBe(0);
  });

  it("끝낸 묶음의 블록은 블록 연습실에 다 쓰였어요", () => {
    const used = new Set<BlockKind>();
    for (const e of read) walk(e.blocks, (b) => void used.add(b.t));
    const missing = BLOCK_KINDS.filter((k) => W_DONE.includes(BLOCK_BUNDLE[k]) && !used.has(k));
    expect(missing).toEqual([]);
  });

  it("끝낸 묶음의 시스템은 연습실에 있어요(진입 · 판정의 종류 · 블록)", () => {
    const used = new Set<SysKey>();
    for (const e of read) {
      const s = ENTRY_SYS[e.kind];
      if (s) used.add(s);
      walk(e.blocks, (b) => {
        if (b.t === "roll") used.add(ROLL_SYS[b.v.kind]);
        // 블록이 부르는 시스템(W4-③ — 투표 · 제한시간 · 퍼즐은 블록 자체가 그 시스템)
        const s2 = BLOCK_SYS[b.t];
        if (s2) used.add(s2);
      });
    }
    // 지도(W5-①): 장소 연습실의 장소 · 연결이 지도 탭에 떠요
    if (labPlaces(ids).places.length && labPlaces(ids).links.length) used.add("map");
    // 제작 · 키우기(W7-①): 장소 연습실의 레시피 · 키울 것이 시스템 탭에 떠요
    if (recipes.length && recipes.every(recipeWhole)) used.add("craft");
    if (farms.length && farms.every(farmWhole)) used.add("farm");
    // 거점 · 공동 창고(W7-②): 시설과 창고에 넣을 물건(· 못 넣는 물건)이 시스템 탭에 떠요
    if (facs.length && facs.every((f) => f.n && f.levels.length === f.maxLv)) used.add("base");
    if (facs.some((f) => f.pay !== "inv") && LAB_CRAFT_ITEMS.some((i) => i.data.give === false)) used.add("storage");
    // 편지 · 통신 · 성장(W7-③): [편지] 블록이 든 진입 · 무전에 쓸 물건 · 행동 횟수 "훈련"을 쓰는 진입
    for (const e of read) {
      walk(e.blocks, (b) => void (b.t === "letter" && used.add("letter")));
      if (e.act === "train") used.add("growth");
    }
    if (LAB_CRAFT_ITEMS.some((i) => i.key === "handy")) used.add("comm");
    // 펫 · 생존 게이지(W7-④): 목록의 줄이 상태 칸 · 시스템 탭에 떠요
    if (gauges.length && gauges.every((g) => g.n)) used.add("gauge");
    if (pets.length && pets.every((p) => p.n && p.hp > 0)) used.add("pet");
    // 유대 · 스킬 · 뽑기(W7-⑤): 단계 · 스킬이 시스템 탭에 · 뽑기 표를 [뽑기]가 가리켜요
    if (stages.length && coops.length && skill.eff.length) used.add("bond");
    for (const e of read) walk(e.blocks, (b) => void (b.t === "draw" && tables.some((t) => t.id === b.v.table && t.rows.length) && used.add("gacha")));
    // 전투(W8-①)는 블록이, 회복은 + 메뉴와 행동 줄이 — 연습 진입 "전투"가 있으면 둘 다 눌러 볼 수 있어요
    for (const e of read) walk(e.blocks, (b) => void (b.t === "battle" && (used.add("battle"), used.add("heal"))));
    // 상태이상(W8-①-나): [효과] 블록이 목록의 상태이상을 걸어요
    for (const e of read) walk(e.blocks, (b) => void (b.t === "effect" && b.v.list.some((x) => (x as { k: string }).k === "ail_add") && used.add("ailment")));
    // 정신력 · 광기(W8-②-나): 광기 표가 있고 [효과] 블록이 정신력을 깎아요
    if (labMads("s1").length) for (const e of read) walk(e.blocks, (b) => void (b.t === "effect" && b.v.list.some((x) => (x as { k: string }).k === "men") && used.add("madness")));
    // 페어(W8-③-가): 표 하나와 멤버 목록의 단추뿐이라 연습실 재료가 따로 없어요 — "페어끼리만"인 세계에서 쓰는 협동 스킬이 있으면 돼요
    if (coops.some((c) => c.ppl === "2") && coops.some((c) => c.ppl === "3")) used.add("pair");
    // 대련(W8-③-나): 진입이 아니라 + 메뉴라서 — 연습실이 시스템을 켜고, 걸 수 있는(주고받는) 연습 물건이 있으면 돼요
    if (LAB_SYS.includes("spar") && labArms({ gun: "cgun", ammo: "cammo" }, "e1", (k) => `it-${k}`).some((a) => a.data.give !== false)) used.add("spar");
    // 핸드아웃 · 도감 · 엔딩 수집(W10-①-가): 핸드아웃을 주는 블록 · 도감에 쌓일 정보 · 본 엔딩을 적는 블록
    for (const e of read) walk(e.blocks, (b) => {
      if (b.t === "gain" && b.v.kind === "handout" && hands.some((h) => h.id === b.v.name)) used.add("handout");
      if (b.t === "gain" && b.v.kind === "info") used.add("dex");
      if (b.t === "ending") used.add("endings");
    });
    const missing = SYSTEMS.filter((k) => W_DONE.includes(SYS_BUNDLE[k]) && !used.has(k));
    expect(missing).toEqual([]);
  });

  it("W5-③-가의 칸(시간대 · 행동 횟수 · 장소 효과)은 장소 연습실에 하나씩 있어요", () => {
    const places = labPlaces(ids).places;
    const effs = places.flatMap((p) => (((p.data.eff as { list?: { dur: string }[] } | undefined)?.list) ?? []));
    const items = LAB_PLACE_ITEMS.flatMap((i) => ((i.data.eff as { k: string }[] | undefined) ?? []));
    const times: string[] = [];
    const acts: string[] = [];
    for (const e of read) walk(e.blocks, (b) => void (b.t === "time" ? times.push(b.v.mode) : (b.t === "lose" || b.t === "gain") && b.v.kind === "act" && acts.push(b.t)));
    const has: Record<(typeof TIME_PARTS)[number]["key"], boolean> = {
      tzNext: times.includes("next"), tzSet: times.includes("set"), tod: read.some((e) => e.tod !== ""), act: read.some((e) => e.act !== ""),
      costAct: places.some((p) => ((p.data.cost as { rows?: { k: string }[] } | undefined)?.rows ?? []).some((r) => r.k === "act")),
      refill: items.some((e) => e.k === "act_refill"), plus: items.some((e) => e.k === "act_max"), loseAct: acts.includes("lose"), backAct: acts.includes("gain"),
      enter: effs.some((e) => e.dur === "enter"), pturn: effs.some((e) => e.dur === "pturn"), phour: effs.some((e) => e.dur === "phour"), always: effs.some((e) => e.dur === "always"),
    };
    for (const p of TIME_PARTS) if (W_DONE.includes(p.bundle)) expect(has[p.key], p.part).toBe(true);
  });

  it("W6-①의 칸(MPC · 상점 · 호감도 · 선물)은 장소 연습실에 하나씩 있어요", () => {
    const mpcs = labMpcs(ids).map((m) => readMpc(ids.mpc(m.key), m.name, m.data));
    const fxs: string[] = [];
    const conds: string[] = [];
    for (const e of read) walk(e.blocks, (b) => {
      if (b.t === "effect") for (const f of b.v.list) fxs.push(f.k);
      if (b.t === "cond") conds.push(b.v.what);
    });
    const items = LAB_PLACE_ITEMS.map((i) => i.data);
    const has: Record<(typeof MPC_PARTS)[number]["key"], boolean> = {
      mpcEntry: read.some((e) => e.kind === "mpc" && mpcs.some((m) => m.n === e.name) && entryMpc(e, mpcs) !== ""),
      shopEntry: read.some((e) => e.kind === "shop" && mpcs.some((m) => m.id === e.open)),
      favorFx: fxs.includes("favor"), bondCond: conds.includes("bond"),
      stages: mpcs.some((m) => m.stages.length >= 3 && m.lines.some((l) => l.w.startsWith("st:"))),
      likes: mpcs.some((m) => m.likes.length > 0), hates: mpcs.some((m) => m.hates.length > 0),
      stockN: mpcs.some((m) => m.sell.some((r) => r.k === "n")), stockDay: mpcs.some((m) => m.sell.some((r) => r.k === "day")),
      catRow: mpcs.some((m) => m.sell.some((r) => r.i.startsWith("cat:"))), adj: mpcs.some((m) => m.adj.length > 0),
      tzMpc: mpcs.some((m) => m.conds.some((c) => c.what === "tz")), keyItem: items.some((d) => d.cat === "c4"), sell: mpcs.some((m) => m.buy.length > 0),
    };
    for (const p of MPC_PARTS) if (W_DONE.includes(p.bundle)) expect(has[p.key], p.part).toBe(true);
  });

  it("W6-②의 칸(퀘스트 · 게시판 · 교육)은 장소 연습실에 하나씩 있어요", () => {
    const qs = labQuests(ids).map((q) => readQuest(ids.quest(q.key), q.name, q.data));
    const ts = labTrains(ids).map((t) => readTrain(ids.train(t.key), t.name, t.data));
    const mpcs = labMpcs(ids).map((m) => readMpc(ids.mpc(m.key), m.name, m.data));
    const boards = readLists({ boards: LAB_BOARDS.map(({ id, n, m, c, h }) => ({ id, n, m, c, h })) }).boards;
    const goal = (k: string) => qs.some((q) => q.goals.some((g) => g.k === k));
    const conds = read.flatMap((e) => e.conds.filter((c) => c.what === "quest").map((c) => c.st));
    const blocks: Block[] = [];
    for (const e of read) walk(e.blocks, (b) => void blocks.push(b));
    const has: Record<(typeof QUEST_PARTS)[number]["key"], boolean> = {
      give: goal("give"), place: goal("place"), flag: qs.some((q) => q.goals.some((g) => g.k === "flag" && g.t)), roll: goal("roll"),
      fromMpc: qs.some((q) => mpcs.some((m) => m.id === q.mpc && m.cQuest)), fromBoard: qs.some((q) => boards.some((b) => b.id === q.board)), fromBlock: qs.some((q) => q.from === "block"),
      daily: qs.some((q) => q.rep === "daily"), again: qs.some((q) => q.rep === "again"), conds: qs.some((q) => q.conds.length > 0), noRetake: qs.some((q) => !q.retake), noInvite: qs.some((q) => !q.invite),
      rewItem: qs.some((q) => q.rewI.length > 0), rewCoin: qs.some((q) => q.rewC > 0), rewLove: qs.some((q) => q.rewL.length > 0), rewFx: qs.some((q) => q.rewE.length > 0),
      rand: boards.some((b) => b.m === "rand" && qs.filter((q) => q.board === b.id).length > b.c),
      eduStage: mpcs.some((m) => m.edu.some((e) => e.s && ts.some((t) => t.id === e.t))), eduItem: ts.some((t) => t.item !== ""), eduRoll: ts.some((t) => t.chk === "yes"),
      done: blocks.some((b) => b.t === "quest" && b.v.mode === "done"), condNone: conds.includes("none"), condGot: conds.includes("got"),
      tail: read.some((e) => e.kind === "mpc" && mpcs.some((m) => m.cQuest && m.id === entryMpc(e, mpcs)) && !e.blocks.some((b) => ["shop", "gift", "edu"].includes(b.t))),
    };
    for (const p of QUEST_PARTS) if (W_DONE.includes(p.bundle)) expect(has[p.key], p.part).toBe(true);
  });

  it("W7-①의 칸(제작 · 키우기)은 연습실에 하나씩 있어요", () => {
    const books = labItems(RULES_0, { arm: "e1", body: "e2", ring: "e3" }).flatMap((i) => (i.data.eff as { k: string }[] | undefined) ?? []);
    const fxs = LAB_CRAFT_ITEMS.flatMap((i) => ((i.data.eff as { k: string }[] | undefined) ?? []).map((e) => e.k));
    const gains: string[] = [];
    for (const e of read) walk(e.blocks, (b) => void (b.t === "gain" && b.v.kind === "recipe" && gains.push(b.v.name)));
    const has: Record<(typeof CRAFT_PARTS)[number]["key"], boolean> = {
      world: recipes.some((r) => r.gm === "world"), own: recipes.some((r) => r.gm === "own"), none: recipes.some((r) => r.gm === "none"), learn: recipes.some((r) => r.know === "learn"), start: recipes.some((r) => r.know === "start"),
      mins: recipes.some((r) => r.mins > 0), fac: recipes.some((r) => r.where === "fac"), fail: recipes.some((r) => r.fail !== ""), byGrade: LAB_CRAFT_ITEMS.some((i) => Array.isArray(i.data.effG)),
      book: books.some((e) => e.k === "learn_recipe"), gain: gains.some((id) => recipes.some((r) => r.id === id && r.know === "learn")),
      crop: farms.some((f) => f.fk === "crop"), ani: farms.some((f) => f.fk === "ani"), careAmt: farms.some((f) => f.care && f.careB === "amt"), careChk: farms.some((f) => f.care && f.careB === "chk" && f.hchk),
      check: farms.some((f) => f.hchk), one: farms.some((f) => f.ymode === "one" && f.yield.length > 1), regrow: farms.some((f) => f.after === "regrow"), prod: farms.some((f) => f.after === "prod"), gone: farms.some((f) => f.after === "gone"),
      half: farms.some((f) => f.failY === "half"), fx: ["craft_rate", "grade_prob", "farm_slots", "grow_fast"].every((k) => fxs.includes(k)), ripe: LAB_OPS.includes("ripe"),
    };
    for (const p of CRAFT_PARTS) if (W_DONE.includes(p.bundle)) expect(has[p.key], p.part).toBe(true);
  });

  it("W7-②의 칸(거점 · 공동 창고)은 연습실에 하나씩 있어요", () => {
    const eff = facs.flatMap((f) => f.levels.flatMap((l) => (l.eff as { k: string }[]).map((e) => e.k)));
    const conds = read.flatMap((e) => e.conds.filter((c) => c.what === "fac"));
    const camps = labPlaces(ids).places.filter((p) => p.kind === "camp");
    const has: Record<(typeof BASE_PARTS)[number]["key"], boolean> = {
      levels: facs.some((f) => f.maxLv >= 3), coin: facs.some((f) => f.levels.some((l) => l.coin > 0)), items: facs.every((f) => f.levels.some((l) => l.items.length > 0)), conds: facs.some((f) => f.conds.some((c) => c.what === "fac" && facs.some((x) => x.id === c.name))),
      gm: facs.some((f) => f.who === "gm"), inv: facs.some((f) => f.pay === "inv"), box: facs.some((f) => f.pay === "box"), both: facs.some((f) => f.pay === "both"), camps: facs.some((f) => f.camps.some((c) => camps.some((p) => ids.place(p.key) === c))),
      fx: eff.length > 0, slots: eff.includes("farm_slots"), recipe: recipes.some((r) => r.where === "fac" && r.facLv === 1 && facs.some((f) => f.id === r.fac)), recipe2: recipes.some((r) => r.where === "fac" && r.facLv > 1), farm: farms.some((f) => f.where === "fac" && facs.some((x) => x.id === f.fac)),
      lockEntry: read.some((e) => e.kind === "facility" && e.hide === "lock" && facs.some((f) => f.id === e.open)), hideEntry: read.some((e) => e.kind === "facility" && e.hide === "hide" && facs.some((f) => f.id === e.open)),
      condHere: conds.some((c) => c.at === "here"), condAt: conds.some((c) => camps.some((p) => ids.place(p.key) === c.at)), nogive: LAB_CRAFT_ITEMS.some((i) => i.data.give === false), two: camps.length >= 2,
    };
    for (const p of BASE_PARTS) if (W_DONE.includes(p.bundle)) expect(has[p.key], p.part).toBe(true);
  });

  it("W7-③의 칸(편지 · 통신 · 성장)은 장소 연습실에 하나씩 있어요", () => {
    const mails: Extract<Block, { t: "letter" }>["v"][] = [];
    for (const e of read) walk(e.blocks, (b) => void (b.t === "letter" && mails.push(b.v)));
    const qs = labQuests(ids).map((q) => readQuest(ids.quest(q.key), q.name, q.data));
    const mpcs = labMpcs(ids).map((m) => readMpc(ids.mpc(m.key), m.name, m.data));
    const trains = read.filter((e) => e.act === "train");
    const rolls = (e: (typeof read)[number]) => { let n = 0; walk(e.blocks, (b) => void (b.t === "roll" && n++)); return n > 0; };
    const has: Record<(typeof LETTER_PARTS)[number]["key"], boolean> = {
      now: mails.some((m) => m.by === "wait" && m.wait === 0), wait: mails.some((m) => m.by === "wait" && m.wait > 0), at: mails.some((m) => m.by === "at"), item: mails.some((m) => m.item), dice: mails.some((m) => m.icnt.m > 0), all: mails.some((m) => m.who === "room"),
      quest: qs.some((q) => q.letter && q.letT), lfrom: qs.some((q) => q.letter && mpcs.some((m) => m.id === q.lfrom)),
      handy: LAB_CRAFT_ITEMS.some((i) => i.key === "handy"), cell: LAB_CRAFT_ITEMS.some((i) => i.key === "cell"),
      train: trains.some((e) => !rolls(e)), aim: trains.some(rolls), two: trains.length >= 2, edu: mpcs.some((m) => m.edu.length > 0),
    };
    for (const p of LETTER_PARTS) if (W_DONE.includes(p.bundle)) expect(has[p.key], p.part).toBe(true);
  });

  it("W7-④의 칸(펫 · 생존 게이지)은 장소 연습실에 하나씩 있어요", () => {
    const blocks: Block[] = [];
    for (const e of read) walk(e.blocks, (b) => void blocks.push(b));
    const effs = labLiveEff({ gauge: ids.gauge, pet: ids.pet }).flatMap((x) => x.eff) as { k: string; parts: { sign: number }[] }[];
    const zero = gauges.flatMap((g) => g.zeroE as { dur: string }[]);
    const when = (w: string) => gauges.some((g) => g.when === w);
    const got = blocks.flatMap((b) => (b.t === "gain" && b.v.kind === "pet" ? pets.filter((p) => p.id === b.v.name) : []));
    const has: Record<(typeof LIVE_PARTS)[number]["key"], boolean> = {
      hour: when("hour"), turn: when("turn"), day: when("day"), sleep: when("sleep"), nap: blocks.some((b) => b.t === "time" && b.v.sleep), zeroNow: zero.some((e) => e.dur === "now"), zeroStay: zero.some((e) => e.dur === "always"),
      fill: gauges.some((g) => g.fill.length > 0), fxMinus: effs.some((e) => e.k === "gauge" && e.parts[0]!.sign < 0), fxBlock: blocks.some((b) => b.t === "effect" && b.v.list.some((e) => e.k === "gauge")),
      cost: labPlaces(ids).places.some((p) => ((p.data.cost as { rows?: { k: string }[] } | undefined)?.rows ?? []).some((r) => r.k === "gauge")),
      gain: got.length > 0, summon: got.some((p) => p.get === "summon"), egg: effs.some((e) => e.k === "pet_get"), cond: read.some((e) => e.conds.some((c) => c.what === "pet")),
      byS: pets.some((p) => p.byS && p.stages.length > 1), grow: pets.some((p) => p.withN > 0) && read.some((e) => e.kind === "search"), hungryHour: pets.some((p) => p.hunger.when === "hour"), hungryTurn: pets.some((p) => p.hunger.when === "turn"), full: pets.some((p) => p.hunger.when === "none"),
      feedCat: pets.some((p) => p.feeds.some((f) => f.item.startsWith("cat:"))), feedBoth: pets.some((p) => p.feeds.some((f) => f.hp > 0 && f.grow > 0)), roleAtk: pets.some((p) => p.role === "atk"),
    };
    for (const p of LIVE_PARTS) if (W_DONE.includes(p.bundle)) expect(has[p.key], p.part).toBe(true);
  });

  it("W7-⑤의 칸(유대 · 스킬 · 뽑기)은 장소 연습실에 하나씩 있어요", () => {
    const blocks: Block[] = [];
    for (const e of read) walk(e.blocks, (b) => void blocks.push(b));
    const fx = blocks.flatMap((b) => (b.t === "effect" ? b.v.list.filter((e) => e.k === "bond").map((e) => ({ who: b.v.who, sign: e.parts[0]!.sign })) : []));
    const draws = blocks.flatMap((b) => (b.t === "draw" ? tables.filter((t) => t.id === b.v.table).map((t) => ({ t, n: b.v.n })) : []));
    const has: Record<(typeof BOND_PARTS)[number]["key"], boolean> = {
      each: blocks.some((b) => b.t === "roll" && b.v.who === "each"), fxUp: fx.some((f) => f.who === "room" && f.sign > 0), fxDown: fx.some((f) => f.sign < 0), fxOne: fx.some((f) => f.who === "presser"),
      reward: labQuests(ids).some((q) => readQuest(ids.quest(q.key), q.name, q.data).rewB > 0), cond: read.some((e) => e.conds.some((c) => c.what === "bond" && c.name === "room")),
      stages: stages.length === 3 && stages[0]!.at === 0, coop: coops.length === 3 && coops.every((c) => c.bond > 0), coop3: coops.some((c) => c.ppl === "3"), coopSum: coops.some((c) => (c.eff as { parts: { who?: string }[] }[]).some((e) => e.parts.some((x) => x.who === "sum"))), coopCost: coops.some((c) => c.cost !== "none"), skill: (skill.eff as { tg: string }[]).some((e) => e.tg === "pick"), skillCost: skill.cost !== "none", skillDay: skill.cnt === "day",
      free: draws.some((d) => d.t.cost === "reward"), coin: draws.some((d) => d.t.cost === "coin"), item: draws.some((d) => d.t.cost === "item" && d.t.costI !== ""), many: draws.some((d) => d.n > 1), ceil: draws.some((d) => d.t.ceil),
      cat: draws.some((d) => d.t.rows.some((r) => r.i.startsWith("cat:"))), auto: draws.some((d) => d.t.autoW), luck: LAB_BOND_ITEMS.some((i) => (i.data.eff as { k: string }[]).some((e) => e.k === "gacha_luck")), egg: draws.some((d) => d.t.rows.some((r) => r.i === ids.item("egg2"))),
    };
    for (const p of BOND_PARTS) if (W_DONE.includes(p.bundle)) expect(has[p.key], p.part).toBe(true);
    // 연습 스킬은 GM이 붙이는 창과 같은 검사를 지나요
    expect(checkSkill({ ...LAB_SKILL.data, n: LAB_SKILL.name }, { stats: RULES_0.stats, traits: [], bars: { hp: { on: true }, pol: { on: true }, men: { on: true } } }, { item: () => true }).ok).toBe(true);
  });

  it("W9-②-나의 칸([얻기 · 탐색 표])은 장소 연습실에 하나씩 있어요", () => {
    const finds = labExplores({ item: ids.item }).map((t) => readExplore(`ex-${t.key}`, t.name, t.data));
    const got: { t: ExploreDef; cnt: { n: number; m: number }; rare: boolean }[] = [];
    let rolls = 0;
    const seek = (list: readonly Block[]) => list.forEach((b) => {
      if (b.t === "gain" && b.v.kind === "explore") for (const t of finds) if (t.id === b.v.name) got.push({ t, cnt: b.v.cnt, rare: b.v.rare });
      if (b.t === "roll" && b.br.filter((x) => x.ch.some((y) => y.t === "gain" && y.v.kind === "explore")).length > 1) rolls++;
      b.br.forEach((x) => seek(x.ch));
    });
    for (const e of read) seek(e.blocks);
    const rows = got.flatMap((g) => [...g.t.rows, ...g.t.rowsT.flat()]);
    const has: Record<(typeof EXPLORE_PARTS)[number]["key"], boolean> = {
      item: rows.some((r) => r.kind === "item"), cat: rows.some((r) => r.kind === "cat"), range: rows.some((r) => r.min < r.max), tz: got.some((g) => g.t.byTz && g.t.rowsT.length === 2), many: got.some((g) => g.cnt.n > 1), dice: got.some((g) => g.cnt.m > 1), rare: got.some((g) => g.rare), byRoll: rolls > 0,
    };
    for (const p of EXPLORE_PARTS) if (W_DONE.includes(p.bundle)) expect(has[p.key], p.part).toBe(true);
  });

  it("W7-⑥의 칸(효과 규칙)은 연습 물건 · 블록 연습실 · 연습 스킬에 하나씩 있어요", () => {
    const list = labItems(RULES_0, { arm: "e1", body: "e2", ring: "e3" });
    const effs = list.flatMap((i) => (i.data.eff as { k: string; dur: string; durN?: number }[] | undefined) ?? []);
    const layer = labStackSkill(RULES_0.stats[0]!.id);
    const many = labManySkill(RULES_0.stats[0]!.id);
    const all: Block[] = [];
    for (const e of read) walk(e.blocks, (b) => void all.push(b));
    const has: Record<(typeof FX_PARTS)[number]["key"], boolean> = {
      one: effs.some((e) => e.k === "roll_search" && e.dur === "turn" && e.durN === 1), nextN: effs.some((e) => e.k === "roll_stat" && e.dur === "next" && e.durN === 2), nextCraft: effs.some((e) => e.k === "craft_rate" && e.dur === "next" && e.durN === 2),
      story: effs.some((e) => e.dur === "story"), trap: all.some((b) => b.t === "effect" && b.v.list.some((e) => e.k === "stun" && e.pick === "all" && e.durN === 1)),
      layer: (layer.data.eff as unknown[]).length === 2 && layer.data.stack === 3, gear: list.some((i) => i.data.cat === "c2" && i.data.unit === "turn"),
      many: (many.data.eff as { tg: string; tgN: number }[]).every((e) => e.tg === "picks" && e.tgN === 3),
    };
    for (const p of FX_PARTS) if (W_DONE.includes(p.bundle)) expect(has[p.key], p.part).toBe(true);
    for (const x of [layer, many]) expect(checkSkill({ ...x.data, n: x.name }, { stats: RULES_0.stats, traits: [], bars: { hp: { on: true }, pol: { on: true }, men: { on: true } } }, { item: () => true }).ok).toBe(true);
  });

  it("W3의 시스템 연습실 몫은 연습 단추가 채워요", () => {
    for (const p of W3_PARTS) {
      expect(W_DONE, p.part).toContain(p.bundle);
      expect(LAB_OPS, p.part).toContain(p.op);
    }
  });

  it("W8-①-가의 칸(전투 · 총과 탄환)은 블록 연습실에 하나씩 있어요 · 적과 총은 저장할 때와 같은 검사를 지나요", () => {
    const lists = { ...LISTS_0, cats: [...LISTS_0.cats, ...LAB_CATS] };
    const world = { stats: RULES_0.stats, traits: RULES_0.traits, bars: { hp: { on: true }, pol: { on: true }, men: { on: true } } } as unknown as Parameters<typeof checkItem>[3];
    const raw = labArms({ gun: "cgun", ammo: "cammo" }, RULES_0.eq[0]!.id, (k: LabArmKey) => `it-${k}`);
    for (const a of raw) expect(checkItem(`it-${a.key}`, { ...a.data, n: a.name }, lists, world, RULES_0.eq), a.name).toMatchObject({ ok: true });
    const arms = raw.map((a) => readItem(`it-${a.key}`, a.name, a.data, lists, world, RULES_0.eq));
    const foes = labFoes("s1").map((f) => ({ raw: f.data, d: readEnemy(`en-${f.key}`, f.name, f.data) }));
    for (const { raw: r, d } of foes)
      for (const k of ["hitE", "meetE", "spE"] as const) {
        expect(d[k].length, `${d.n} ${k}`).toBe((r[k] as unknown[]).length);
        for (const e of d[k]) expect(validEffect(e, { ctx: "enemy" }, world), `${d.n} ${k}`).toMatchObject({ ok: true });
      }
    const gun = arms.find((a) => a.gun)!;
    const fits = arms.filter((a) => a.ammo && gun.gun!.am.includes(a.id));
    const fights: Extract<Block, { t: "battle" }>[] = [];
    for (const e of read) walk(e.blocks, (b) => void (b.t === "battle" && fights.push(b)));
    const br = (k: string) => fights.some((f) => f.br.some((x) => x.k === k && x.ch.length));
    const has: Record<(typeof BATTLE_PARTS)[number]["key"], boolean> = {
      gun: gun.gun!.am.length === 2, ammo2: fits.length === 2, wrong: arms.some((a) => a.ammo && !gun.gun!.am.includes(a.id)), dice: arms.some((a) => a.ammo && a.ammo.dmg.m > 0 && a.ammo.dmg.add > 0), flat: arms.some((a) => a.ammo?.dmg.m === 0),
      weapon: arms.some((a) => a.eff.some((e) => e.k === "atk")), item: arms.some((a) => a.eff.some((e) => e.k === "hp" && e.tg === "pick")), win: br("win"), lose: br("lose"), flee: br("flee"), noLose: fights.some((f) => !f.br.some((x) => x.k === "lose" && x.ch.length)),
      many: fights.some((f) => f.v.foes.length > 1), roll: fights.some((f) => f.v.foes.some((x) => x.c.m > 0)), intro: fights.some((f) => f.v.intro !== ""),
      weak: foes.some((f) => f.d.weak.length > 0), twice: foes.some((f) => f.d.atkN === 2), hitE: foes.some((f) => f.d.hitE.length > 0), meetE: foes.some((f) => f.d.meetE.length > 0), spE: foes.some((f) => f.d.spE.length > 1), say: foes.some((f) => f.d.inT && f.d.atkT.length > 1 && f.d.dieT),
    };
    for (const p of BATTLE_PARTS) if (W_DONE.includes(p.bundle)) expect(has[p.key], p.part).toBe(true);
  });

  it("W8-①-나: 상태이상 넷 · 약과 폭탄 · 전투 스킬 · 몸 상태 진입이 온전하고, 할 일마다 하나씩 있어요", () => {
    const raw = { sys: { ailment: true }, revive: "self" };
    const ail = (k: string) => `ai-${k}`;
    const defs = labAils({ stat: "s1", gauze: "it-gauze", pill: "it-pill" }).map((a) => readAil(ail(a.key), a.name, a.data));
    const seen = seenOf(raw, { ...RULES_0, revive: "self" }, defs);
    const ails = defs.map((d) => ailUse(d, seen));
    expect(ails.map((a) => a.now.length + a.stay.length), "떨어져 나간 효과").toEqual(defs.map((d) => d.eff.length));
    const meds = labMeds(ail).map((m) => checkItem(`it-${m.key}`, { ...m.data, n: m.name }, LISTS_0, seen, RULES_0.eq));
    expect(meds.map((m) => (m.ok ? "ok" : JSON.stringify(m)))).toEqual(meds.map(() => "ok"));
    const items = meds.flatMap((m) => (m.ok ? [m.value] : []));
    const skills = labFightSkills({ stat: "s1", ail }).map((k) => checkSkill({ ...k.data, n: k.name }, seen, { item: () => true }));
    expect(skills.map((m) => (m.ok ? "ok" : JSON.stringify(m)))).toEqual(skills.map(() => "ok"));
    const eff = skills.flatMap((k) => (k.ok ? k.value.eff : []));
    const it = (f: (e: (typeof eff)[number]) => boolean) => items.some((i) => i.eff.some(f));
    const time: unknown[] = [];
    for (const e of read) walk(e.blocks, (b) => void (b.t === "time" && b.v.sleep && time.push(b)));
    const has: Record<(typeof AIL_PARTS)[number]["key"], boolean> = {
      turn: ails.some((a) => a.dur === "turn"), hour: ails.some((a) => a.dur === "hour"), cure: ails.some((a) => a.dur === "cure"), up: ails.some((a) => a.stack === "up"), time: ails.some((a) => a.stack === "time"), no: ails.some((a) => a.stack === "no"),
      min: ails.some((a) => a.tick === "min"), auto: ails.some((a) => a.auto > 0), now: ails.some((a) => a.now.length > 0), stay: ails.some((a) => a.stay.some((e) => e.k === "stat")), stun: ails.some((a) => a.stay.some((e) => e.k === "stun")),
      mark: ails.every((a) => a.mark !== ""), cureI: ails.some((a) => a.cureI.length > 0), cureA: ails.some((a) => a.cureA !== ""),
      revive: it((e) => e.k === "revive"), pill: it((e) => e.k === "ail_cure"), foeN: it((e) => e.tg === "foeN"), foes: it((e) => e.tg === "foes"),
      taunt: eff.some((e) => e.k === "taunt"), cover: eff.some((e) => e.k === "cover"), multi: eff.some((e) => e.k === "multi"), counter: eff.some((e) => e.k === "counter"), foeAil: eff.some((e) => e.k === "foe_ail"), skRevive: eff.some((e) => e.k === "revive"),
      pet: pets.some((p) => p.role === "atk" && p.atk.length > 0), sleep: time.length > 0, die: lab.some((e) => e.name.includes("쓰러지기")),
    };
    for (const p of AIL_PARTS) if (W_DONE.includes(p.bundle)) expect(has[p.key], p.part).toBe(true);
  });

  it("W8-②-가: 추적자 셋 · 떨어뜨리는 적 · 연습 진입이 온전하고, 할 일마다 하나씩 있어요", () => {
    const raw = labTrackers({ flag: "f-h", stat: "s1", foe: "en-drop", bleed: "ai-bleed" });
    const tks = raw.map((t) => ({ k: t.key, d: readTracker(`tk-${t.key}`, t.name, { ...t.data, places: LAB_HUNT_AT[t.key].places.map(ids.place), ...(LAB_HUNT_AT[t.key].to ? { fPl: ids.place(LAB_HUNT_AT[t.key].to!) } : {}) }) }));
    // 고른 장소 · 끌려갈 곳이 장소 연습실에 정말 있고, 고른 장소는 모두 위험 지역이에요(아니면 영영 안 나타나요)
    const spots = labPlaces(ids).places;
    for (const t of tks) for (const p of LAB_HUNT_AT[t.k].places) expect(spots.find((x) => x.key === p)?.kind, `${t.d.n} · ${p}`).toBe("danger");
    expect(spots.some((x) => x.key === LAB_HUNT_AT.hand.to)).toBe(true);
    // 저절로 나타나는 것은 모두 플래그를 켠 동안만
    for (const t of tks) expect(t.d.conds, t.d.n).toHaveLength(1);
    const foe = readEnemy("en-drop", LAB_DROP_FOE, labDropFoe({ gauze: "it-gauze", ammo: "cammo" }));
    expect(foe.drops).toHaveLength(3);
    const calls: Extract<Block, { t: "battle" }>[] = [];
    const flags: Block[] = [];
    for (const e of read) walk(e.blocks, (b) => { if (b.t === "battle" && b.v.foes.some((f) => f.n.startsWith("tk-"))) calls.push(b); if (b.t === "flag" && b.v.name === "f-h") flags.push(b); });
    const br = (k: string) => calls.some((f) => f.br.some((x) => x.k === k && x.ch.length));
    const any = (f: (t: (typeof tks)[number]["d"]) => boolean) => tks.some((t) => f(t.d));
    const has: Record<(typeof HUNT_PARTS)[number]["key"], boolean> = {
      enter: any((t) => t.when === "enter"), pturn: any((t) => t.when === "pturn"), places: any((t) => t.places.length > 0), all: any((t) => t.places.length === 0), conds: any((t) => t.conds.length > 0), run: any((t) => t.deal === "run"), fight: any((t) => t.deal === "fight" && t.foe !== ""),
      dmg: any((t) => t.fail === "dmg" && t.fDmg.length > 0), ail: any((t) => t.fail === "ail" && t.fAil !== ""), drag: any((t) => t.fail === "drag" && t.fPl !== ""), chaseT: any((t) => t.chase.on && t.chase.unit === "turn"), chaseM: any((t) => t.chase.on && t.chase.unit === "move"), noChase: any((t) => !t.chase.on),
      call: calls.length === 3, win: br("win"), lose: br("lose"), flee: br("flee"), dItem: foe.drops.some((d) => d.kind === "item"), dCat: foe.drops.some((d) => d.kind === "cat"), dCoin: foe.drops.some((d) => d.kind === "coin"), dPct: foe.drops.some((d) => d.pct < 100), dMany: foe.drops.some((d) => d.max > d.min), rewB: foe.rewB > 0, flag: flags.length === 2,
    };
    for (const p of HUNT_PARTS) if (W_DONE.includes(p.bundle)) expect(has[p.key], p.part).toBe(true);
  });

  it("W8-②-나: 광기 넷 · 문구 셋 · 약 둘 · 연습 진입 다섯이 온전하고, 할 일마다 하나씩 있어요", () => {
    const end = labMutEnd("s1");
    const bars = { ...RULES_0.bars, pol: { ...RULES_0.bars.pol, on: true, ...end }, men: { ...RULES_0.bars.men, on: true } };
    const w = fxWorldOf({ ...RULES_0, bars });
    expect(mutUse(bars, w).pol, "변이한 동안 효과가 검사에서 안 떨어져요").toHaveLength(end.mutE.length);
    const mads = labMads("s1").map((m) => madUse(readMad(`md-${m.key}`, m.name, m.data), w));
    const reach = labReaches("s1").map((m) => reachUse(readReach(`th-${m.key}`, m.data)!, w));
    for (const [i, m] of labMads("s1").entries()) expect(mads[i]!.now.length + mads[i]!.stay.length, m.name).toBe((m.data.eff as unknown[]).length);
    for (const [i, m] of labReaches("s1").entries()) expect(reach[i]!.now.length + reach[i]!.stay.length, m.name).toBe((m.data.eff as unknown[]).length);
    const meds = labMutMeds().map((m) => readItem(`it-${m.key}`, m.name, m.data, LISTS_0, w, RULES_0.eq));
    const has: Record<(typeof MUT_PARTS)[number]["key"], boolean> = {
      end: end.end === "mut" && end.mut !== "", mutE: end.mutE.length > 0, cure: meds.some((m) => m.eff.some((e) => e.k === "mut_cure")), delay: meds.some((m) => m.eff.some((e) => e.k === "mut_delay")),
      mHour: mads.some((m) => m.dur === "hour"), mCure: mads.some((m) => m.dur === "cure"), mTurn: mads.some((m) => m.dur === "turn"), mText: mads.some((m) => !m.now.length && !m.stay.length), mNow: mads.some((m) => m.now.length > 0), mStay: mads.some((m) => m.stay.length > 0),
      both: LAB_MAD_SET.when === "both", up: reach.some((r) => r.dir === "up"), down: reach.some((r) => r.dir === "down"), rNow: reach.some((r) => r.now.length > 0), rStay: reach.some((r) => r.stay.length > 0), rText: reach.some((r) => !r.now.length && !r.stay.length),
      goMut: lab.some((e) => e.name.startsWith("변이 · 오염도")), goMad: lab.some((e) => e.name.startsWith("광기 ·")), goReach: lab.some((e) => e.name.startsWith("수치 도달")), back: lab.some((e) => e.name.startsWith("수치 되돌리기")),
    };
    for (const p of MUT_PARTS) if (W_DONE.includes(p.bundle)) expect(has[p.key], p.part).toBe(true);
  });

  it("W10-①-가: 연습 핸드아웃 셋 — 비밀 아님 · 본인 공개 · 플래그로 공개가 하나씩", () => {
    for (const [i, h] of labHands("f-o").entries()) expect([hands[i]!.n, hands[i]!.open], h.name).toEqual([h.name, h.open]);
    expect([hands.some((h) => h.open === "all"), hands.some((h) => h.open === "never" && h.self), hands.some((h) => h.open === "flag" && h.flag === "f-o")]).toEqual([true, true, true]);
  });
});
