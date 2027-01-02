import type { DoorCtx } from "@/lib/server/door";
import type { Entry } from "@/lib/world/engine/blocks";
import type { Board } from "@/lib/world/engine/run";
import type { Kit } from "@/lib/world/engine/types";
import { readLists } from "@/lib/world/items";
import { loadBoard } from "@/lib/world/server/board";
import { isFail } from "@/lib/world/server/common";
import { peekRoom } from "@/lib/world/server/rooms";
import { SPAR_SET_0, type SparBet } from "@/lib/world/spars";
import { PERSON_ID } from "../seed/people";
import { P, R, seedPlay } from "../seed/playSeed";
import { delegatesOf } from "../seed/seedDb";
import { I, seedState } from "../seed/stateSeed";
import { W, seedWorlds } from "../seed/worldSeed";
import { CANARY, makeFlow, type Palette } from "../world/fuzz/gen";
import { FIGHT_LISTS, healOf, bodyRowsOf, bodyRulesOf, madSetOf, mindRowsOf, skillRowsOf, bondRowsOf, exploreRowsOf, fightRowsOf, fightSetOf, huntRowsOf, handRowsOf, gunBag, liveRowsOf, makeWorld } from "../world/fuzz/sim";
import type { Sql } from "postgres";

/** 무작위 조합 시험의 세계를 DB에 심고 · 판의 모습을 견줄 모양으로(world-fuzz = 메모리 ↔ 진짜 문 · world-try = 메모리 ↔ 시험 플레이가 같이 써요) */
export const ENTRY = "e-fuzz";
// 장소(W5-②): 진짜 장소를 심어요 — 판의 방은 here · 다른 장소 · 핀 없는 장소 · 지역(처음 장소 inner) · 없는 번호
export const PAL: Palette = {
  flags: { world: "fz-w", room: "fz-r", char: "fz-c", never: "fz-n", ghost: "fz-none" }, item: I.band, itemGhost: "i-none", ending: "n-fz", endingGhost: "n-none", stat: "s1", yt: "fuzzFUZZ_01",
  places: { here: "pl-fz-here", other: "pl-fz-other", hidden: "pl-fz-hidden", ghost: "pl-none", area: "pl-fz-area", inner: "pl-fz-in" },
  // 퀘스트 · 게시판(W6-②) — 진짜 목록 줄 둘 · 목록 설정의 게시판 하나
  quest: { on: "q-fz-on", hard: "q-fz-hard", ghost: "q-none", board: "bdfz" },
  // 레시피(W7-①) — 진짜 목록 줄 둘
  recipe: { on: "rc-fz-on", start: "rc-fz-start", ghost: "rc-none" },
  hand: { all: "ho-fz-all", self: "ho-fz-self", flag: "ho-fz-flag", ghost: "ho-none" },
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

/** 씨앗 하나의 세계 — 시험 자료(playSeed · stateSeed) 위에 플래그 넷 · 엔딩 하나 · 켠 시스템 · 판정 설정 · 무작위 진입 */
export async function seedFuzz(sql: Sql, seed: number, minSecs: number): Promise<void> {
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
  for (const x of handRowsOf(PAL)) await sql`insert into app.w_list_items (id, world_id, kind, name, name_key, data) values (${x.id}, ${W.guest}, 'handout', ${x.name}, ${x.name}, ${sql.json(x.data as never)})`;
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
  const flow = makeFlow(seed, { palette: PAL, minSecs });
  await sql`insert into app.w_entries (id, world_id, place_id, name, kind, ord, data) values (${ENTRY}, ${W.guest}, null, '무작위', 'act', 1, ${sql.json(flow.data as never)})`;
  // 지금 있는 방 = 이 방 — 하나는 다른 방(r-duo)에도 들어 있는데 메모리 판은 그 방을 몰라요. 정해 두지 않으면 같이 하는 퀘스트의 줄이 "가장 나중에 들어간 방"으로 가요(씨앗 9177)
  await sql`update app.w_char_state set at_room = ${R.open} where character_id in (select character_id from app.w_room_chars where room_id = ${R.open}) and at_room is null`;
}

/** DB에 적힌 "끝나는 때"를 ms만큼 앞으로(= 시간이 그만큼 흐름) — 흐름의 기다림 · 제한시간 · 퍼즐의 마지막으로 낸 때 */
export async function shiftTime(sql: Sql, ms: number): Promise<void> {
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

/** 그 방의 판을 진짜 싣는 함수로(잠그지 않고) — 메모리 판의 처음 모습 · 요청마다 견줄 모습 */
export async function fuzzBoard(sql: Sql, room: string = R.open): Promise<{ b: Board; kit: Omit<Kit, "now" | "roll" | "id">; entry: Entry }> {
  return sql.begin(async (tx) => {
    const ctx = { tx, now: new Date(), viewer: { id: PERSON_ID.member1, role: "member", delegate: {} } } as unknown as DoorCtx;
    const r = await peekRoom(ctx, room);
    if (isFail(r)) throw new Error("방을 못 읽었어요");
    const x = await loadBoard(ctx, r, false);
    const k = x.l.w.kit;
    return { b: x.b, kit: { rules: k.rules, item: k.item, method: k.method, battle: false, recipe: k.recipe, dex: k.dex, quest: k.quest, board: k.board, questOn: k.questOn, today: k.today, live: k.live, bond: k.bond, gacha: k.gacha, explore: k.explore, itemsOf: k.itemsOf, hides: k.hides, rars: k.rars, catName: k.catName, pair: k.pair, spar: k.spar, skills: k.skills, skillFx: k.skillFx, enemy: k.enemy, trackers: k.trackers, ails: k.ails, mind: k.mind, fight: k.fight, catA: k.catA, guns: k.guns }, entry: x.entries.find((e) => e.id === ENTRY)! };
  }) as Promise<{ b: Board; kit: Omit<Kit, "now" | "roll" | "id">; entry: Entry }>;
}

type Rec = Record<string, unknown>;
export const sorted = <T,>(l: T[]): T[] => [...l].sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1));
const betOf = (x: SparBet) => [x.i?.n ?? null, x.i?.c ?? 0, x.coin];
/** 판의 모습에서 견줄 것(줄 · 흐름의 번호와 때는 빼고) */
export function digest(b: Board): Rec {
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
      know: [...(s.know ?? [])].sort(), hands: [...(s.hands ?? [])].sort(),
      mut: s.mut?.bar ?? null, mads: sorted((s.mads ?? []).map((m) => [m.mad, m.left, m.until !== null])), met: [...(s.met ?? [])].sort(),
      ails: sorted((s.ails ?? []).map((a) => [a.ail, a.n, a.left])), gauges: sorted(Object.entries(s.gauges ?? {}).map(([id, g]) => [id, g.v])), pet: s.pet ? [s.pet.pet, s.pet.hp, s.pet.grow, s.pet.low] : null,
      bonds: sorted(Object.entries(s.bonds ?? {}).filter(([, n]) => n)), pity: sorted(Object.entries(s.pity ?? {}).filter(([, n]) => n)),
    })),
    seen: [...b.seen].filter((k) => b.chars.some((c) => k.startsWith(`${c.id}:`))).sort(),
  };
}
