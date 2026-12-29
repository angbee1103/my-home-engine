import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { DoorCtx } from "@/lib/server/door";
import { _setHashCostForTests } from "@/lib/server/password";
import { _setStorageForTests } from "@/lib/server/storage";
import type { Board } from "@/lib/world/engine/run";
import type { Kit } from "@/lib/world/engine/types";
import { loadBoard } from "@/lib/world/server/board";
import { isFail } from "@/lib/world/server/common";
import { peekRoom } from "@/lib/world/server/rooms";
import { _setRollForTests } from "@/lib/world/server/sheet";
import type { Entry } from "@/lib/world/engine/blocks";
import type { Person } from "../access/types";
import { PERSON_ID } from "../seed/people";
import { P, R, seedPlay } from "../seed/playSeed";
import { SEED_HASH_LOGN, delegatesOf } from "../seed/seedDb";
import { I, seedState } from "../seed/stateSeed";
import { W, clearWorlds, seedWorlds } from "../seed/worldSeed";
import { CANARY, diceOf, makeFlow, rngOf, type Palette } from "../world/fuzz/gen";
import { readLists } from "@/lib/world/items";
import { SPAR_SET_0, type SparBet, type SparWant } from "@/lib/world/spars";
import { Broken, FIGHT_LISTS, Sim, healOf, bodyRowsOf, bodyRulesOf, madSetOf, mindRowsOf, skillRowsOf, bondRowsOf, exploreRowsOf, fightRowsOf, fightSetOf, huntRowsOf, gunBag, liveRowsOf, makeWorld, nextStep, type DriveState, type Req, type Res } from "../world/fuzz/sim";
import { browserKit, restoreDb, snapshotDb, type Browser, type LOGIN, type Snap } from "./browser";
import { connect } from "./helpers";
import { memoryStore } from "./memStore";

/**
 * 블록 무작위 조합 시험 ④ — **같은 씨앗이면 메모리와 진짜 DB의 결과가 같아요**(28 문서 8-3 · D11-review-4 2장).
 *
 * 씨앗마다: 무작위 흐름을 진입 하나로 DB에 넣고 → 그 방의 판을 DB에서 실어 메모리 판을 똑같이 만들고 → 같은 요청 줄(누르기 · 답하기 · 시간 끝 · GM이 끝내기)을
 * 메모리 판과 진짜 문(w_press · w_answer · w_tick · w_run_end · w_timer_stop)에 나란히 보내요. 요청마다 **답**을, 요청마다 **판의 모습**(흐름 · 제한시간 · 플래그 · 횟수 · 일차 · 캐릭터 상태)을,
 * 끝나면 **대화방의 줄**(GM이 보는 것 — 종류 · 범위 · 받는 캐릭터 · 글 · 카드의 상태)을 견줘요.
 * 주사위는 요청마다 같은 씨앗의 것을 양쪽에 줘요. 시간은 DB에 적힌 "끝나는 때"를 앞으로 당겨서 넘겨요(진짜 시계는 그대로).
 *
 * 빠른 판은 올릴 때마다 FAST개 · 긴 판은 FUZZ_DB_N=200 npm run test:db -- tests/db/world-fuzz.test.ts(묶음 끝 · 엔진과 판 싣기 · 적기를 고친 뒤).
 */
const FAST = 12;
const N = Number(process.env.FUZZ_DB_N ?? FAST);
const FROM = Number(process.env.FUZZ_SEED ?? 1);
/** 두 시계(메모리 · DB의 문)의 작은 차가 답을 가르지 않게 — 시간을 넘길 때의 여유 · 초 단위 시간의 가장 짧은 값 */
const SLACK = 3000;
const MIN_SECS = 45;

const sql = connect(8);
_setHashCostForTests(SEED_HASH_LOGN);
const { Browser } = browserKit(sql);
const ENTRY = "e-fuzz";
// 장소(W5-②): 진짜 장소를 심어요 — 판의 방은 here · 다른 장소 · 핀 없는 장소 · 지역(처음 장소 inner) · 없는 번호
const PAL: Palette = {
  flags: { world: "fz-w", room: "fz-r", char: "fz-c", never: "fz-n", ghost: "fz-none" }, item: I.band, itemGhost: "i-none", ending: "n-fz", endingGhost: "n-none", stat: "s1", yt: "fuzzFUZZ_01",
  places: { here: "pl-fz-here", other: "pl-fz-other", hidden: "pl-fz-hidden", ghost: "pl-none", area: "pl-fz-area", inner: "pl-fz-in" },
  // 퀘스트 · 게시판(W6-②) — 진짜 목록 줄 둘 · 목록 설정의 게시판 하나
  quest: { on: "q-fz-on", hard: "q-fz-hard", ghost: "q-none", board: "bdfz" },
  // 레시피(W7-①) — 진짜 목록 줄 둘
  recipe: { on: "rc-fz-on", start: "rc-fz-start", ghost: "rc-none" },
  live: { turn: "gg-fz-turn", day: "gg-fz-day", pet: "pt-fz-dog", summon: "pt-fz-crow", ghost: "gp-none" },
  // 뽑기 표 · 귀한 아이템(W7-⑤) — 진짜 목록 줄
  bond: { free: "gc-fz-free", coin: "gc-fz-coin", hidden: "gc-fz-hid", ghost: "gc-none", rare: "it-fz-rare" },
  // 탐색 표 넷(W9-②-나) — 진짜 목록 줄
  explore: { on: "ex-fz-on", tz: "ex-fz-tz", hidden: "ex-fz-hid", empty: "ex-fz-empty", ghost: "ex-none" },
  // 추적자 셋(W8-②-가) — 진짜 목록 줄
  hunt: { run: "tk-fz-run", fight: "tk-fz-fight", drag: "tk-fz-drag" },
  // 적 둘 · 총 · 탄환 둘(W8-①) — 진짜 목록 줄
  fight: { weak: "en-fz-weak", hard: "en-fz-hard", ghost: "en-none", gun: "it-fz-gun", ammo: "it-fz-ammo", other: "it-fz-ammo2" },
  // 상태이상 셋 · 부활약 · 폭탄(W8-①-나) — 진짜 목록 줄 · 스킬은 하나와 두울에게
  // 광기 셋 · 도달 문구 셋 · 변이 약 둘(W8-②-나) — 진짜 목록 줄
  mind: { echo: "md-fz-echo", wake: "md-fz-wake", fear: "md-fz-fear", pol50: "th-fz-pol", men50: "th-fz-men", hp30: "th-fz-hp", cure: "it-fz-cure", delay: "it-fz-delay" },
  body: { bleed: "ai-fz-bleed", bone: "ai-fz-bone", daze: "ai-fz-daze", ghost: "ai-none", shot: "it-fz-shot", bomb: "it-fz-bomb" },
};
const OWNER: Record<string, Person> = { [P.one]: "co", [P.two]: "co2", [P.dead]: "world_only" };

let snap: Snap;
let browsers = new Map<string, Browser>();
let seq = 0;
const key = () => `t-fuzz-${String(++seq).padStart(15, "0")}`;
async function as(who: Person): Promise<Browser> {
  const had = browsers.get(who);
  if (had) return had;
  const b = new Browser();
  await b.signIn(who as keyof typeof LOGIN, false);
  browsers.set(who, b);
  return b;
}

beforeAll(async () => {
  snap = await snapshotDb(sql);
  _setStorageForTests(memoryStore());
});
afterAll(async () => {
  _setRollForTests(null);
  await clearWorlds(sql);
  await restoreDb(sql, snap);
  await sql.end();
});

/** 씨앗 하나의 세계 — 시험 자료(playSeed · stateSeed) 위에 플래그 넷 · 엔딩 하나 · 켠 시스템 · 판정 설정 · 무작위 진입 */
async function setup(seed: number): Promise<void> {
  await restoreDb(sql, snap);
  browsers = new Map();
  await sql`update app.home_private set delegates = ${sql.json(delegatesOf("all"))}`;
  await sql`delete from app.rate_counters`;
  await seedWorlds(sql);
  await seedPlay(sql);
  await seedState(sql);
  // 분류 전체에서 뽑는 표(W7-⑤)는 시험 자료의 물건도 정당하게 뽑아요 — 이름에 든 가방 표식을 걷어요(겉의 비밀 검사가 새는 것으로 잘못 보지 않게)
  await sql`update app.w_list_items set name = replace(name, 'CANARY-BAG ', ''), name_key = replace(name_key, 'canary-bag', '') where id = ${I.kit}`;
  const w = makeWorld(seed);
  await sql`update app.w_world_private set rules = coalesce(rules, '{}'::jsonb) || ${sql.json({ sys: { ...w.sys, gauge: w.live, pet: w.live, bond: w.bond, gacha: w.gacha, ailment: w.body, madness: w.mind, pair: w.pair }, spar: w.spar ?? SPAR_SET_0, pair: { n: 2, coop: w.pairCoop }, heal: healOf(w), skill: true, critOn: w.critOn, show: w.show, coop: w.coop } as never)} where world_id = ${W.guest}`;
  for (const [id, scope, tail] of [[PAL.flags.world, "world", "w"], [PAL.flags.room, "room", "r"], [PAL.flags.char, "char", "c"], [PAL.flags.never, "world", "z"]] as const)
    await sql`insert into app.w_flag_defs (id, world_id, name, scope) values (${id}, ${W.guest}, ${`${CANARY.flag}-${tail}`}, ${scope})`;
  await sql`insert into app.w_list_items (id, world_id, kind, name, name_key, data) values (${PAL.ending}, ${W.guest}, 'ending', '엔딩 하나', '엔딩 하나', ${sql.json({ body: "카드 글" } as never)})`;
  // 페어(W8-③-가) — 하나와 두울
  if (w.paired) await sql`insert into app.w_pairs (world_id, a, b, from_char, at) values (${W.guest}, ${P.one < P.two ? P.one : P.two}, ${P.one < P.two ? P.two : P.one}, ${P.one}, now())`;
  const q = PAL.quest!;
  const hp5 = { k: "hp", pick: "", tg: "me", parts: [{ sign: 1, kind: "num", v: 5 }], min: null, max: null, unit: "n", dur: "now", cond: "none" };
  for (const [id, name, data] of [
    [q.on, "심부름", { from: "block", goals: [{ k: "give", x: PAL.item, c: 2 }], rewI: [{ i: PAL.item, c: 1 }], rewC: 5, rewE: [hp5], rep: "again" }],
    [q.hard, "탐험", { from: "block", conds: [{ what: "coin", name: "", st: "", cmp: "ge", val: 10 }], goals: [{ k: "roll", x: PAL.stat }, { k: "place", x: PAL.places!.other }, { k: "flag", x: PAL.flags.world }], rewC: 7, rep: "once", retake: false }],
  ] as const)
    await sql`insert into app.w_list_items (id, world_id, kind, name, name_key, data) values (${id}, ${W.guest}, 'quest', ${name}, ${name}, ${sql.json(data as never)})`;
  for (const [id, name, know] of [[PAL.recipe!.on, "죽 끓이기", "learn"], [PAL.recipe!.start, "묶기", "start"]] as const)
    await sql`insert into app.w_list_items (id, world_id, kind, name, name_key, data) values (${id}, ${W.guest}, 'recipe', ${name}, ${name}, ${sql.json({ know, gm: "none", res: PAL.item, mats: [{ i: PAL.item, c: 1 }] } as never)})`;
  for (const x of liveRowsOf(PAL)) await sql`insert into app.w_list_items (id, world_id, kind, name, name_key, data) values (${x.id}, ${W.guest}, ${x.kind}, ${x.name}, ${x.name}, ${sql.json(x.data as never)})`;
  for (const x of bondRowsOf(PAL)) await sql`insert into app.w_list_items (id, world_id, kind, name, name_key, hidden, data) values (${x.id}, ${W.guest}, ${x.kind}, ${x.name}, ${x.name}, ${x.hidden}, ${sql.json(x.data as never)})`;
  for (const x of exploreRowsOf(PAL)) await sql`insert into app.w_list_items (id, world_id, kind, name, name_key, hidden, data) values (${x.id}, ${W.guest}, 'explore', ${x.name}, ${x.name}, ${x.hidden}, ${sql.json(x.data as never)})`;
  await sql`update app.w_world_private set rules = rules || jsonb_build_object('lists', coalesce(rules -> 'lists', '{}'::jsonb) || ${sql.json({ boards: [{ id: q.board, n: "알림판", m: "gm", c: 3, h: 24 }] } as never)}) where world_id = ${W.guest}`;
  // 전투(W8-①) — 적 · 총 · 탄환의 목록 줄 · 총과 탄환 분류 · 전투 설정 · 셋에 둘은 하나가, 셋에 하나는 두울도 총을 낀 채로
  for (const x of fightRowsOf(PAL)) await sql`insert into app.w_list_items (id, world_id, kind, name, name_key, data) values (${x.id}, ${W.guest}, ${x.kind}, ${x.name}, ${x.name}, ${sql.json(x.data as never)})`;
  for (const x of huntRowsOf(PAL)) await sql`insert into app.w_list_items (id, world_id, kind, name, name_key, data) values (${x.id}, ${W.guest}, 'tracker', ${x.name}, ${x.name}, ${sql.json(x.data as never)})`;
  const [ru] = await sql`select rules -> 'lists' as lists from app.w_world_private where world_id = ${W.guest}`;
  const lists = { ...(ru!.lists as object), cats: [...readLists(ru!.lists).cats, ...FIGHT_LISTS.cats.filter((c) => c.m === "gun" || c.m === "ammo")], madness: madSetOf(w) };
  await sql`update app.w_world_private set rules = rules || ${sql.json({ lists, combat: fightSetOf(PAL, w.fight), ...(({ revive, reviveV }) => ({ revive, reviveV }))(bodyRulesOf(w)) } as never)} where world_id = ${W.guest}`;
  // 저절로 회복 — 체력 칸 하나만
  await sql`update app.w_world_private set rules = jsonb_set(rules, '{bars}', coalesce(rules -> 'bars', '{}'::jsonb) || jsonb_build_object('hp', coalesce(rules #> '{bars,hp}', ${sql.json({ on: true, n: "체력", start: 100 })}) || '{"regen": 10}'::jsonb)) where world_id = ${W.guest}`;
  // 끝에 닿으면(W8-②-나) — 세 상태의 끝 · 오염도와 정신력 켜기
  await sql`update app.w_world_private set rules = rules || ${sql.json({ bars: bodyRulesOf(w, PAL.stat).bars } as never)} where world_id = ${W.guest}`;
  for (const x of [...bodyRowsOf(PAL), ...mindRowsOf(PAL)]) await sql`insert into app.w_list_items (id, world_id, kind, name, name_key, data) values (${x.id}, ${W.guest}, ${x.kind}, ${x.name}, ${x.name}, ${sql.json(x.data as never)})`;
  for (const c of [P.one, P.two]) for (const [i, x] of skillRowsOf(PAL).entries()) await sql`insert into app.w_list_items (id, world_id, kind, name, name_key, data, owner_char, ord) values (${`sk-${x.key}-${c}`}, ${W.guest}, 'skill', ${x.name}, ${x.name}, ${sql.json(x.data as never)}, ${c}, ${i})`;
  for (const [i, c] of [P.one, P.two].entries())
    if (seed % 3 > i)
      for (const g of gunBag(c, seed % 2 ? 5 : 1, PAL))
        await sql`insert into app.w_inventory (id, world_id, character_id, item_id, grade, n, left_n, until_at, slot, slot_at, ord) values (${g.id}, ${W.guest}, ${c}, ${g.item}, null, ${g.n}, null, null, ${g.slot}, 0, ${g.ord + 100})`;
  // 오염도의 끝이 "변이"이고 전투를 켠 세계는 하나가 이미 변이한 채로(변이 전투가 밟히게 — W8-②-나)
  if (w.mind && w.ends.pol === "mut" && w.sys.battle) {
    const t = Date.now();
    await sql`update app.w_char_state set pol = 100, mut = ${sql.json({ bar: "pol", from: t, until: t + 3_600_000 } as never)} where character_id = ${P.one}`;
    await sql`update app.w_characters set body = 'mutated' where id = ${P.one}`;
  }
  // 두울은 정신력이 낮은 채로(광기가 자주 뽑히게)
  if (w.mind) await sql`update app.w_char_state set men = 40 where character_id = ${P.two}`;
  // 절반은 하나가 두 퀘스트를 이미 받은 채로(완료 처리 · 진행도 · 물건 잠금이 밟히게)
  if (seed % 2) await sql`insert into app.w_quests (world_id, character_id, quest_id, st, got_at) values (${W.guest}, ${P.one}, ${q.on}, 'got', now()), (${W.guest}, ${P.one}, ${q.hard}, 'got', now())`;
  // 넷에 하나는 두울과 같이(D11-W6-2 11장 — 물건을 합쳐 세고 같이 끝나요)
  if (seed % 4 === 1) {
    await sql`insert into app.w_quests (world_id, character_id, quest_id, st, got_at) values (${W.guest}, ${P.two}, ${q.on}, 'got', now())`;
    await sql`update app.w_quests set team = 'tm-1' where quest_id = ${q.on}`;
  }
  // 장소 — 지역 줄을 먼저(안쪽 장소의 바깥 열쇠). 해금 · 내보내기는 서버만의 일이라 안 써요(메모리 판에는 없어요)
  const pl = PAL.places!;
  for (const [id, name, kind, data, isArea, area] of [
    [pl.area!, "지역", "normal", { area_start: pl.inner }, true, null],
    [pl.here, "여기", "normal", { text: "여기예요.", when: "every" }, false, null],
    [pl.other, "저기", "normal", { text: "저기예요." }, false, null],
    [pl.hidden, "숨은 곳", "danger", { pin: { m: "none" } }, false, null],
    [pl.inner!, "안쪽", "normal", { text: "안쪽이에요.", can_exit: true }, false, pl.area!],
  ] as const)
    await sql`insert into app.w_places (id, world_id, name, kind, data, is_area, area_id) values (${id}, ${W.guest}, ${name}, ${kind}, ${sql.json(data as never)}, ${isArea}, ${area})`;
  await sql`update app.w_rooms set place_id = ${pl.here} where id = ${R.open}`;
  await sql`insert into app.w_room_marks (room_id, world_id, visited) values (${R.open}, ${W.guest}, ${[pl.here]}) on conflict (room_id) do update set visited = excluded.visited`;
  const flow = makeFlow(seed, { palette: PAL, minSecs: MIN_SECS });
  await sql`insert into app.w_entries (id, world_id, place_id, name, kind, ord, data) values (${ENTRY}, ${W.guest}, null, '무작위', 'act', 1, ${sql.json(flow.data as never)})`;
  // 지금 있는 방 = 이 방 — 하나는 다른 방(r-duo)에도 들어 있는데 메모리 판은 그 방을 몰라요. 정해 두지 않으면 같이 하는 퀘스트의 줄이 "가장 나중에 들어간 방"으로 가요(씨앗 9177)
  await sql`update app.w_char_state set at_room = ${R.open} where character_id in (select character_id from app.w_room_chars where room_id = ${R.open}) and at_room is null`;
}

/** 그 방의 판을 진짜 싣는 함수로(잠그지 않고) — 메모리 판의 처음 모습 · 요청마다 견줄 모습 */
async function boardNow(room: string = R.open): Promise<{ b: Board; kit: Omit<Kit, "now" | "roll" | "id">; entry: Entry }> {
  return sql.begin(async (tx) => {
    const ctx = { tx, now: new Date(), viewer: { id: PERSON_ID.member1, role: "member", delegate: {} } } as unknown as DoorCtx;
    const r = await peekRoom(ctx, room);
    if (isFail(r)) throw new Error("방을 못 읽었어요");
    const x = await loadBoard(ctx, r, false);
    const k = x.l.w.kit;
    return { b: x.b, kit: { rules: k.rules, item: k.item, method: k.method, battle: false, recipe: k.recipe, quest: k.quest, board: k.board, questOn: k.questOn, today: k.today, live: k.live, bond: k.bond, gacha: k.gacha, explore: k.explore, itemsOf: k.itemsOf, hides: k.hides, rars: k.rars, catName: k.catName, pair: k.pair, spar: k.spar, skills: k.skills, skillFx: k.skillFx, enemy: k.enemy, trackers: k.trackers, ails: k.ails, mind: k.mind, fight: k.fight, catA: k.catA, guns: k.guns }, entry: x.entries.find((e) => e.id === ENTRY)! };
  }) as Promise<{ b: Board; kit: Omit<Kit, "now" | "roll" | "id">; entry: Entry }>;
}

/** DB에 적힌 "끝나는 때"를 ms만큼 앞으로(= 시간이 그만큼 흐름) — 흐름의 기다림 · 제한시간 · 퍼즐의 마지막으로 낸 때 */
async function passTime(ms: number): Promise<void> {
  for (const run of await sql`select room_id, data from app.w_runs`) {
    const d = run.data as { since: number; wait: { ends?: number | null; last?: Record<string, number> } | null };
    d.since -= ms;
    if (d.wait && typeof d.wait.ends === "number") d.wait.ends -= ms;
    if (d.wait?.last) for (const c of Object.keys(d.wait.last)) d.wait.last[c]! -= ms;
    await sql`update app.w_runs set data = ${sql.json(d as never)}, deadline = deadline - ${ms} * interval '1 millisecond' where room_id = ${run.room_id as string}`;
  }
  // 변이의 유예 · 실제 시간인 증상(W8-②-나)
  for (const c of await sql`select character_id, mut, mads from app.w_char_state where mut is not null or mads <> '[]'::jsonb`) {
    const mut = c.mut as { from: number; until: number } | null;
    const mads = (c.mads as { from: number; until: number | null }[]).map((m) => ({ ...m, from: m.from - ms, until: m.until === null ? null : m.until - ms }));
    await sql`update app.w_char_state set mut = ${mut ? sql.json({ ...mut, from: mut.from - ms, until: mut.until - ms } as never) : null}, mads = ${sql.json(mads as never)} where character_id = ${c.character_id as string}`;
  }
  for (const tm of await sql`select room_id, data from app.w_timers`) {
    const d = tm.data as { ends: number };
    d.ends -= ms;
    await sql`update app.w_timers set data = ${sql.json(d as never)}, ends = ${new Date(d.ends)} where room_id = ${tm.room_id as string}`;
  }
}

/** 요청 하나를 진짜 문에 — 답을 메모리 판의 답과 같은 모양으로 */
async function door(req: Req, room: string = R.open, one = true): Promise<Res> {
  const who = (char: string | null): Person => (char === null ? "member1" : (OWNER[char] ?? "co"));
  // 시계 보기는 참여자가(갈라진 새 방 · 하나가 떠난 방은 핀 없는 장소에 있을 수 있어서 — 볼 수 있는 GM이) · one = 하나가 그 방에 있나
  const b = await (req.t === "press" || req.t === "answer" ? as(who(req.char)) : req.t === "spar" || (req.t === "mut" && !req.gm) ? as(who(req.me)) : as(req.t === "tick" && room === R.open && one ? "co" : "member1"));
  const r =
    req.t === "press" ? await b.call("w_press", room, ENTRY, req.char, req.day, key())
    : req.t === "answer" ? await b.call("w_answer", room, req.block, req.act, req.char, key())
    : req.t === "tick" ? await b.call("w_tick", room, key())
    : req.t === "end" ? await b.call("w_run_end", room, key())
    : req.t === "mut" ? await b.call("w_mut_fight", room, req.gm ? null : req.me, req.gm ? req.me : null, req.to, key())
    : req.t === "spar" ? await b.call("w_spar", room, req.me, req.to, req.x, key())
    : await b.call("w_timer_stop", room, key());
  const body = r.body as { ok?: boolean; error?: string; reason?: string; data?: { settled?: boolean } };
  if (r.status !== 200 && body.error === "server") return { ok: false, why: `서버 오류(${r.status})` };
  if (body.ok) return { ok: true, settled: body.data?.settled === true };
  return { ok: false, why: body.error === "blocked" ? (body.reason ?? "blocked") : (body.error ?? "?") };
}

type Rec = Record<string, unknown>;
const sorted = <T,>(l: T[]): T[] => [...l].sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1));
const betOf = (x: SparBet) => [x.i?.n ?? null, x.i?.c ?? 0, x.coin];
/** 판의 모습에서 견줄 것(줄 · 흐름의 번호와 때는 빼고) */
function digest(b: Board): Rec {
  const w = b.run?.wait;
  const wait: Rec | null = !w ? null
    : w.t === "choice" ? { t: w.t, block: w.block, who: w.who, open: w.open, votes: w.votes, tdef: w.tdef, timed: w.ends !== null }
    : w.t === "roll" ? { t: w.t, block: w.block, mode: w.mode, need: w.need, got: w.got.map((g) => [g.id, g.dice, g.total, g.res]), joined: w.joined }
    : w.t === "pick" || w.t === "send" ? { t: w.t, block: w.block }
    : w.t === "vote" ? { t: w.t, block: w.block, ids: w.ids, votes: w.votes, round: w.round, gm: w.gm, tied: w.tied, timed: w.ends !== null }
    : w.t === "battle" ? { t: w.t, block: b.run?.entry === ENTRY ? w.block : "auto", round: w.round, foes: w.foes.map((f) => [f.id, f.n, f.hp, (f.ails ?? []).map((a) => [a.ail, a.n, a.left]), (f.fx ?? []).map((x) => [x.k, x.amt, x.left])]), used: [...(w.used ?? [])].sort(), taken: w.taken ?? {}, who: w.who, acts: Object.fromEntries(Object.entries(w.acts).map(([c, a]) => [c, a.t === "item" ? "item" : a])), out: w.out, paused: w.left !== null, ...(w.spar ? { spar: { dealt: w.spar.dealt, bets: Object.fromEntries(Object.entries(w.spar.bets).map(([c, x]) => [c, betOf(x)])), v: Object.fromEntries(Object.entries(w.spar.v ?? {}).map(([c, x]) => [c, x.hp, x.ails.map((a) => [a.ail, a.n, a.left]), x.fx.map((f) => [f.k, f.amt, f.left])])) } } : {}) }
    // 저절로 나타난 추적자의 블록 번호는 두 판이 달라요
    : w.t === "hunt" ? { t: w.t, tk: w.tk.id, need: w.need, got: w.got, out: w.out }
    : w.t === "mutask" ? { t: w.t, me: w.me, need: w.need, got: w.got, timed: w.ends !== null }
    : w.t === "sparask" ? { t: w.t, me: w.me, to: w.to, real: w.real, max: w.max, bet: betOf(w.bet) }
    : { t: w.t, block: w.block, left: w.left, wrong: w.wrong, guessed: Object.keys(w.last).sort() };
  return {
    day: b.day, hunt: b.hunt,
    // 그 캐릭터만의 플래그는 이 방에 있는 사람 것만(진짜 판은 이 방 사람 것만 실어요 — 떼어 보낸 사람 것은 그 방에서 견줘요)
    flags: [...b.flags.on].filter((k) => !k.includes("@") || k.endsWith("@r") || b.chars.some((c) => k.endsWith(`@${c.id}`))).sort(),
    run: b.run ? { entry: b.run.entry, presser: b.run.presser, pos: b.run.pos, bound: b.run.bound, rollers: b.run.rollers, day: b.run.day, wait } : null,
    timer: b.timer ? { label: b.timer.label, secs: b.timer.secs, stop: b.timer.stop, presser: b.timer.presser, after: b.timer.after.length, day: b.timer.day ?? null } : null,
    chars: b.chars.map((c) => [c.id, c.alive, c.busy]),
    // 그 방에 든 캐릭터의 것만(흐름이 [이동]으로 새 방에 가면 메모리 판은 떠난 방 사람의 한 벌도 들고 있어요 — W5-②)
    sheets: [...b.sheets.values()].filter((s) => b.chars.some((c) => c.id === s.id)).map((s) => ({
      id: s.id, alive: s.alive, money: s.money, dare: s.dareC ?? 0, held: sorted(Object.entries(s.held).map(([r, n]) => [s.bag.find((x) => x.id === r)?.item ?? "?", n])), bars: s.bars, stats: s.stats,
      bag: sorted(s.bag.map((x) => [x.item, x.n, x.left, x.slot])), fx: sorted(s.fx.map((f) => [f.k, f.pick, f.amt, f.ends, f.left, f.uses ?? null])), claims: sorted(s.claims.map((c) => [c.item, c.n, c.src])),
      quests: sorted(Object.entries(s.quests ?? {}).map(([id, r]) => [id, r.st, [...r.prog].sort(), r.n, r.day, r.via, r.team !== ""])),
      know: [...(s.know ?? [])].sort(),
      mut: s.mut?.bar ?? null, mads: sorted((s.mads ?? []).map((m) => [m.mad, m.left, m.until !== null])), met: [...(s.met ?? [])].sort(),
      ails: sorted((s.ails ?? []).map((a) => [a.ail, a.n, a.left])), gauges: sorted(Object.entries(s.gauges ?? {}).map(([id, g]) => [id, g.v])), pet: s.pet ? [s.pet.pet, s.pet.hp, s.pet.grow, s.pet.low] : null,
      bonds: sorted(Object.entries(s.bonds ?? {}).filter(([, n]) => n)), pity: sorted(Object.entries(s.pity ?? {}).filter(([, n]) => n)),
    })),
    seen: [...b.seen].filter((k) => b.chars.some((c) => k.startsWith(`${c.id}:`))).sort(),
  };
}

async function asRow(req: Req, item: string | undefined): Promise<Req> {
  // 대련에 거는 물건(W8-③-나)도 같은 물건의 줄로
  if (item !== undefined && (req.t === "spar" || (req.t === "answer" && req.act.t === "yes"))) {
    const char = req.t === "spar" ? req.me : req.char;
    const bet = req.t === "spar" ? req.x.bet : (req.act as { dare?: SparWant }).dare!;
    const mine = await sql`select id, slot from app.w_inventory where character_id = ${char} and item_id = ${item} order by ord, id`;
    const row = (mine.some((x) => x.id === bet.i!.row) ? bet.i!.row : mine.find((x) => x.slot === null)?.id) as string | undefined;
    const to: SparWant = { ...bet, i: { row: row ?? bet.i!.row, c: bet.i!.c } };
    return req.t === "spar" ? { ...req, x: { ...req.x, bet: to } } : { ...req, act: { ...req.act, dare: to } as never };
  }
  if (item === undefined || req.t !== "answer" || req.act.t !== "battle" || req.act.a.t !== "item") return req;
  const [r] = await sql`select id from app.w_inventory where character_id = ${req.char} and item_id = ${item} and slot is null order by ord, id limit 1`;
  return r ? { ...req, act: { ...req.act, a: { ...req.act.a, row: r.id as string } } } : req;
}

/**
 * people = 방의 사람도 바꿔요(8단계 뒤 검토에서 더함 — D11-review-4 2-6의 "DB 견주기에서 방의 사람 바꾸기") — 메모리 판이 흉내 내는 것을 **진짜 문으로**:
 *   GM이 방에서 캐릭터를 뺌(w_room_chars — 누른 캐릭터면 그 방의 진행이 결과 없이 끝나고, 아니면 저장된 뒤 새 거래로 다시 세요) · GM의 [부활시키기](w_revive).
 * 메모리 판의 흉내(Sim.leave · reviveBtn)와 서버의 길(voidRuns · regroup)이 같은 답을 내는지 요청마다 견줘요. 같이 하는 퀘스트를 심는 씨앗(넷에 하나 — 홀수)은 빼요:
 * 방을 나간 사람의 물건도 합쳐 세는데 메모리 판은 나간 사람의 한 벌을 안 들고 있어요.
 */
/**
 * twice = 두 기기에서 동시에(8단계 뒤 검토에서 더함 — D11-review-4 2-6의 "동시에 누르기") — 요청을 가끔 **번호표만 달리 두 번, 같은 순간에** 보내요.
 *   문은 방을 잠그는 차례대로 하나씩 되니까, 메모리 판에 같은 요청을 두 번 이어 보낸 것과 답 둘(차례는 상관없이) · 판 · 끝의 줄이 같아야 해요.
 *   둘 다 되거나(두 번 적용) 서로 기다리다 멈추면(서버 오류) 여기서 떨어져요 — 정답지 R 줄이 문마다 하나씩 보는 것을 무작위 상태 전부에서 봐요.
 */
async function one(seed: number, people = false, twice = false): Promise<{ steps: number; seen: ReadonlySet<string>; swaps: string[]; pairs: number }> {
  await setup(seed);
  const [{ seq0 }] = (await sql`select seq as seq0 from app.w_rooms where id = ${R.open}`) as unknown as [{ seq0: string }];
  // 메모리의 새 방 번호 → 진짜 DB의 새 방 번호(생긴 차례대로 짝지어요 — [이동]으로 갈라진 방 · W5-②)
  const known = new Set((await sql`select id from app.w_rooms`).map((r) => r.id as string));
  const map = new Map<string, string>([[R.open, R.open]]);
  const dbRoom = (mem: string) => map.get(mem) ?? R.open;
  const start = await boardNow();
  const sim = new Sim(makeWorld(seed), null, PAL, start.b, start.kit, start.entry);
  const r = rngOf(seed * 7919 + 13);
  const st: DriveState = { left: r.int(1, 3), joined: 0 };
  let shift = 0;
  let steps = 0;
  const at = (what: string) => `씨앗 ${seed} · ${steps}번째 걸음 · ${what}`;
  // 방의 사람 바꾸기는 따로 굴려요(요청을 고르는 주사위의 차례는 그대로)
  const pr = rngOf(seed * 104729 + 7);
  const tw = rngOf(seed * 15485863 + 3);
  let pairs = 0;
  let outs = 0;
  /** 바꾼 걸음마다 — 무엇을 기다리던 방이었나(얼마나 넓게 밟나를 긴 판에서 봐요) */
  const swaps: string[] = [];
  /** 요청 하나가 끝난 뒤 — 새로 생긴 방을 짝짓고 · 판의 모습 · 방마다 든 캐릭터와 장소를 견줘요 */
  const same = async (what: string): Promise<void> => {
    // 한 요청에 새 방이 여럿이면 생긴 때가 같아서 차례로는 못 짝지어요 — 장소 · 든 캐릭터로 짝지어요(같은 모습이면 생긴 차례)
    const fresh = (await sql`
      select r.id, r.place_id, coalesce((select array_agg(character_id) from app.w_room_chars where room_id = r.id), '{}') as chars from app.w_rooms r order by r.created_at`)
      .filter((r) => !known.has(r.id as string))
      .map((r) => ({ id: r.id as string, look: JSON.stringify([r.place_id ?? null, [...(r.chars as string[])].sort()]) }));
    for (const r of fresh) known.add(r.id);
    const newMem = sim.made.filter((m) => !map.has(m));
    expect(fresh.length, at(`새 방 수 — ${what}`)).toBe(newMem.length);
    const left = [...fresh];
    for (const m of newMem) {
      const r = sim.rooms.get(m);
      const look = JSON.stringify([r?.place ?? null, [...(r?.chars ?? [])].sort()]);
      const i = Math.max(0, left.findIndex((x) => x.look === look));
      map.set(m, left.splice(i, 1)[0]!.id);
    }
    expect(digest((await boardNow(dbRoom(sim.board.room))).b), at(`판의 모습 — ${what}`)).toEqual(digest(sim.board));
    // 방마다 든 캐릭터 · 장소(W5-②)
    for (const [m, r] of sim.rooms) {
      const got = await sql`select r.place_id, coalesce((select array_agg(character_id order by character_id) from app.w_room_chars where room_id = r.id), '{}') as chars from app.w_rooms r where r.id = ${dbRoom(m)}`;
      expect([got[0]?.place_id ?? null, [...((got[0]?.chars as string[] | undefined) ?? [])].sort()], at(`방 ${m}의 장소 · 캐릭터`)).toEqual([r.place, [...r.chars].sort()]);
    }
  };
  /**
   * 방의 사람을 바꾸는 걸음 하나 — 진짜 문을 부르고 메모리 판에 같은 일을 해요. 그 문이 남기는 줄(퇴장 · 부활 한 줄)은 메모리 판이 모르는 줄이라,
   * 진짜 방의 새 줄에서 "다시 세기가 낸 줄"(메모리 판도 내는 뒤쪽 줄)을 뺀 앞쪽을 그대로 옮겨 적어요 — 끝의 줄 견주기가 다시 세기의 줄과 차례를 그대로 봐요
   */
  const swap = async (how: "leave" | "revive", id: string): Promise<void> => {
    sim.now = Date.now() + shift;
    const memRoom = sim.board.room;
    const room = dbRoom(memRoom);
    const [{ s0 }] = (await sql`select coalesce(max(seq), 0) as s0 from app.w_messages where room_id = ${room}`) as unknown as [{ s0: string }];
    _setRollForTests(diceOf(rngOf(seed * 31 + steps)));
    const gm = await as("member1");
    const res = how === "leave" ? await gm.call("w_room_chars", room, { add: [], remove: [id] }, key()) : await gm.call("w_revive", room, id, "gm", key());
    const ok = (res.body as { ok?: boolean }).ok === true;
    const run0 = sim.board.run;
    const n0 = sim.log.length;
    if (how === "leave") {
      expect(ok, at(`방에서 빼기 — ${id} · ${JSON.stringify(res.body)}`)).toBe(true);
      sim.leave(id);
      // 누른(묶인) 캐릭터가 빠져 결과 없이 끝난 진행 — 기다리던 카드는 "끝난 진행"으로(메모리 판은 카드를 닫기만 해요)
      const row = run0?.wait && !sim.board.run ? sim.log.find((x) => x.id === run0.wait!.card) : undefined;
      if (row) row.st = "void";
      sim.request({ t: "crowd" }, diceOf(rngOf(seed * 31 + steps)));
      sim.gone(id);
    } else expect(ok, at(`부활 버튼 — ${id} · ${JSON.stringify(res.body)}`)).toBe(sim.reviveBtn(id));
    const mine = sim.log.slice(n0).filter((l) => l.room === memRoom || l.room === "*").length;
    const fresh = await sql`select kind, scope, body from app.w_messages where room_id = ${room} and seq > ${s0} order by seq`;
    const doors = fresh.slice(0, Math.max(0, fresh.length - mine));
    expect(doors.every((x) => x.kind === "sys" && x.scope === "room"), at(`${how} 문이 남긴 줄 — ${JSON.stringify(fresh.map((x) => x.body))}`)).toBe(true);
    sim.log.splice(n0, 0, ...doors.map((x, i) => ({ id: `door-${steps}-${i}`, kind: "sys", scope: "room", to: [], text: x.body as string, st: null, room: memRoom })));
    for (const [m, i] of sim.born) if (i > n0) sim.born.set(m, i + doors.length);
    const w0 = run0?.wait;
    swaps.push(`${how}:${w0 ? `${w0.t}${w0.t === "battle" ? (w0.spar ? "·대련" : w0.mut ? "·변이" : "") : ""}` : "없음"}`);
    await same(`${how} — ${id}`);
  };
  for (;;) {
    // 기다리는 흐름이 있을 때 가끔: GM이 한 명을 방에서 빼거나(둘까지 · 한 명은 남겨요) 사망한 사람을 부활시켜요
    if (people && sim.board.run && pr.chance(0.08)) {
      const b = sim.board;
      const down = sim.world.revive && b.run?.wait?.t !== "battle" ? b.chars.find((c) => !c.alive && b.sheets.has(c.id)) : undefined;
      const how = down && pr.chance(0.5) ? "revive" : outs < 2 && b.chars.length > 1 ? "leave" : null;
      if (how) {
        if (++steps > 400) throw new Error(at("400걸음 안에 안 끝났어요"));
        if (how === "leave") outs++;
        await swap(how, how === "revive" ? down!.id : pr.pick(b.chars).id);
        continue;
      }
    }
    const s = nextStep(sim, r, st, { mutate: false, slack: SLACK });
    if (!s) break;
    if (++steps > 400) throw new Error(at("400걸음 안에 안 끝났어요"));
    const req: Req = s.t === "req" ? s.req : { t: "end" };
    if (s.t === "deadend") sim.deadEnds.push(s.what);
    else if (s.t !== "req") throw new Error(at("방의 사람을 바꾸는 걸음은 여기서 안 써요"));
    if (s.t === "req" && s.adv) {
      await passTime(s.adv);
      shift += s.adv;
    }
    sim.now = Date.now() + shift;
    const memRoom = sim.board.room;
    const oneIn = sim.board.chars.some((c) => c.id === P.one);
    // 놀다가 생긴 가방 줄의 번호는 두 판이 달라요 — 전투에서 쓰는 물건은 같은 물건의 줄로 바꿔 보내요(W8-①)
    const betRow = req.t === "spar" ? req.x.bet.i?.row : req.t === "answer" && req.act.t === "yes" ? req.act.dare?.i?.row : undefined;
    const rowItem = betRow !== undefined ? sim.board.sheets.get((req.t === "spar" ? req.me : req.t === "answer" ? req.char : null) ?? "")?.bag.find((x) => x.id === betRow)?.item : req.t === "answer" && req.act.t === "battle" && req.act.a.t === "item" ? sim.board.sheets.get(req.char ?? "")?.bag.find((x) => x.id === (req.act as { a: { row: string } }).a.row)?.item : undefined;
    const auto = sim.board.run && sim.board.run.entry !== ENTRY ? (sim.board.run.wait?.block ?? null) : null;
    const dice = diceOf(rngOf(seed * 31 + steps));
    const dead0 = sim.board.chars.filter((c) => !c.alive).length;
    const room0 = sim.board.room;
    const mem = sim.request(req, dice);
    // 두 기기에서 동시에 — 앞 요청에서 사망한 사람이 있거나 흐름이 다른 방으로 갔으면 안 해요(서버는 저장한 뒤 새 거래로 다른 방을 다시 세는데, 그 사이에 둘째 요청이 끼면 주사위의 차례가 메모리 판과 달라져요)
    const dbl = twice && s.t === "req" && tw.chance(0.3) && sim.board.room === room0 && sim.board.chars.filter((c) => !c.alive).length === dead0;
    const mem2 = dbl ? sim.request(req, dice) : null;
    _setRollForTests(diceOf(rngOf(seed * 31 + steps)));
    const mine = await asRow(req, rowItem);
    // 저절로 나타난 추적자의 블록 번호도 두 판이 달라요(W8-②-가) — 메모리 판의 그 번호로 답하는 것은 진짜 판의 번호로
    const theirs = auto !== null && mine.t === "answer" && mine.block === auto ? ((await sql`select data -> 'wait' ->> 'block' as b from app.w_runs where room_id = ${dbRoom(memRoom)}`)[0]?.b as string | null) : null;
    const send = () => door(theirs && mine.t === "answer" ? { ...mine, block: theirs } : mine, dbRoom(memRoom), oneIn);
    // 없는 캐릭터로 누른 것: 그 방을 볼 수 없는 사람이면 "없는 방"이 먼저예요(핀 없는 장소로 갈라진 방 — 더 단단한 쪽)
    const fit = (db: Res, m: Res): Res => ("char" in req && req.char === "c-none" && !db.ok && !m.ok && db.why === "notfound" ? { ...db, why: m.why } : db);
    if (mem2) {
      pairs++;
      const got = await Promise.all([send(), send()]);
      const want = sorted([mem, mem2]);
      expect(sorted(got.map((db, i) => fit(db, want[i]!))), at(`두 기기에서 동시에 — ${JSON.stringify(req)}`)).toEqual(want);
    } else expect(fit(await send(), mem), at(`답 — ${JSON.stringify(req)}`)).toEqual(mem);
    await same(JSON.stringify(req));
  }
  sim.final();
  // 횟수 기록(세계의 것 전부) · 대화방의 줄(GM이 보는 것)
  const counts = await sql`select k, n from app.w_counters where world_id = ${W.guest} order by k`;
  // 방 번호가 든 열쇠는 진짜 DB의 방 번호로(갈라진 방 — W5-②)
  const asDb = (k: string) => k.replace(/:r:([^:]+)/, (x, m: string) => (map.has(m) ? `:r:${dbRoom(m)}` : x)); // "r:날짜"(스킬의 하루 횟수)는 방이 아니에요
  // 차례는 JS에서(Supabase의 글자 차례는 작업 공간의 DB와 달라요 — 12-20 자동 시험에서 찾음)
  expect(counts.map((c) => [c.k as string, Number(c.n)] as [string, number]).sort(([a], [b]) => (a < b ? -1 : 1)), at("횟수 기록")).toEqual([...sim.board.counts].filter(([, n]) => n > 0).map(([k, n]) => [asDb(k), n] as [string, number]).sort(([a], [b]) => (a < b ? -1 : 1)));
  const st0 = (card: unknown): string | null => (card && typeof card === "object" && "st" in card ? ((card as { st: string }).st ?? null) : null);
  const rows: Record<string, unknown>[] = [];
  // 방마다(W5-② — [이동]으로 갈라진 방도): 그 방의 줄 + "모든 대화방" 줄(그 방이 생긴 뒤의 것)
  for (const [m] of sim.rooms) {
    const got = await sql`
      select m.kind, m.scope, m.body, m.card, coalesce((select array_agg(t.character_id order by t.character_id) from app.w_message_targets t where t.message_id = m.id), '{}') as to_chars
        from app.w_messages m where m.room_id = ${dbRoom(m)} and (m.room_id <> ${R.open} or m.seq > ${seq0}) order by m.seq`;
    rows.push(...got);
    const born = sim.born.get(m) ?? 0;
    const want = sim.log.filter((l, i) => l.room === m || (l.room === "*" && i >= born));
    const by = (a: string, b: string) => (a < b ? -1 : 1);
    // 나중에 오는 편지의 "언제"(W7-③)는 두 시계가 달라서(메모리 판의 시계만 앞으로 감) 빼고 견줘요
    const say = (t: string) => t.replace(/ 편지 · \d\d\.\d\d \d\d:\d\d에 도착$/, " 편지 · (때)");
    expect(got.map((x) => [x.kind, x.scope, [...(x.to_chars as string[])].sort(by), say(x.body as string), st0(x.card)]), at(`대화방의 줄 — ${m}`)).toEqual(want.map((l) => [l.kind, l.scope, [...l.to].sort(by), say(l.text), l.st]));
  }
  // 진짜 DB에 저장된 것에도 겉에 비밀이 없어요(GM만 보는 줄 · GM 덧칸은 빼고)
  for (const m of rows) if (m.scope !== "gm") expect(JSON.stringify([m.body, m.card]).includes("CANARY-"), at(`저장된 줄에 숨겨야 하는 것 — ${String(m.body)}`)).toBe(false);
  // 흐름이 [이동]으로 떠난 방의 제한시간은 그 방에서 시간이 되면 끝나요(메모리의 away와 같은 방들 — W5-①)
  expect((await sql`select 1 from app.w_runs`).length, at("끝난 뒤 남은 흐름")).toBe(0);
  expect((await sql`select room_id from app.w_timers`).map((t) => t.room_id as string).sort(), at("끝난 뒤 남은 제한시간")).toEqual([...sim.away.keys()].map(dbRoom).sort());
  return { steps, seen: sim.seen, swaps, pairs };
}

describe("블록 무작위 조합 — 메모리와 진짜 DB가 같은 결과", () => {
  it(`씨앗 ${FROM} ~ ${FROM + N - 1}: 요청마다 같은 답 · 같은 판 · 끝에 같은 줄`, async () => {
    let [steps, pairs] = [0, 0];
    const swaps = new Map<string, number>();
    for (let seed = FROM; seed < FROM + N; seed++) {
      // 짝수 씨앗은 방의 사람도 바꿔요(진짜 방 문 · 부활 버튼 — 8단계 뒤 검토)
      // 셋에 하나는 요청을 가끔 두 기기에서 동시에
      const got = await one(seed, seed % 2 === 0, seed % 3 === 0).catch((e: unknown) => {
        // 메모리 판이 스스로 찾은 깨짐(Broken)에는 씨앗이 없어요 — 다시 돌려 볼 수 있게 붙여요
        if (e instanceof Broken) e.message = `씨앗 ${seed} · ${e.message}`;
        throw e;
      });
      steps += got.steps;
      pairs += got.pairs;
      for (const k of got.swaps) swaps.set(k, (swaps.get(k) ?? 0) + 1);
    }
    expect(steps).toBeGreaterThan(N * 2);
    const total = [...swaps.values()].reduce((a, n) => a + n, 0);
    console.log(`[무작위 조합 · DB 견주기] 씨앗 ${N}개 · 걸음 ${steps} · 두 기기에서 동시에 ${pairs}번 · 방의 사람을 바꾼 걸음 ${total} — ${[...swaps].sort().map(([k, n]) => `${k} ${n}`).join(" · ")}`);
    if (N >= FAST) expect(total, "방의 사람을 바꾼 걸음이 한 번도 없었어요").toBeGreaterThan(0);
    if (N >= FAST) expect(pairs, "두 기기에서 동시에 보낸 요청이 한 번도 없었어요").toBeGreaterThan(0);
  }, 60_000 + N * 6_000);
  // 협동 스킬(W8-③-가)은 두 사람이 같은 라운드에 맞춰야 해서 드물게 나와요 — 나가는 씨앗을 골라 늘 견줘요(흐름을 만드는 쪽이 바뀌어 안 나오게 되면 떨어져요 → 긴 판에서 새 씨앗을 찾아 바꿔 적어요)
  it("협동 스킬이 나가는 씨앗: 두 판의 비용 · 횟수 · 효과가 같아요", async () => {
    const seen = new Set<string>();
    for (const seed of [29, 234]) for (const k of (await one(seed)).seen) seen.add(k);
    expect(seen.has("battle:coop")).toBe(true);
  }, 90_000);
});
