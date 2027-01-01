import "server-only";
import type { Tx } from "@/lib/server/db";
import type { DoorCtx } from "@/lib/server/door";
import type { Fail } from "@/lib/data/types";
import { faceOf } from "../bag";
import { hasNotice, readEntry, walk, type Block, type Entry } from "../engine/blocks";
import { readDayRules, tzFit } from "../day";
import { hourOn } from "../engine/placeFx";
import type { PlaceDef } from "../engine/places";
import type { Sheet } from "../engine/types";
import { TT } from "../textTime";
import type { Timer } from "../engine/flow";
import { reap } from "../engine/death";
import { meetKey } from "../engine/battle";
import { betsOf, sparKey } from "../engine/sparAsk";
import { todayOf } from "../engine/questBlock";
import { readFlow } from "../flowCards";
import { FLOW, ROOM_LIMITS } from "../limits";
import { placesById } from "./places";
import { noteFlow } from "./flowNotes";
import type { BgmOut } from "../engine/happen";
import { keysFor, newOut, placeSeen, type BChar, type Board, type Card, type Emit, type Moved, type Run } from "../engine/run";
import { readQuest } from "../quests";
import { readRoll, readSys } from "../rollRules";
import { readChoice, readGive, readJudge, shownPart, type RichCard } from "../runCards";
import type { FaceNews } from "../types";
import { isFail, peekWorld, stop, type Raw } from "./common";
import { addLine, changeLine } from "./lines";
import { cut, sendFaces, sendRoomNews } from "./live";
import { battleRefs, trackersOf, wakeRefs, warnAt } from "./battle";
import { chaseData, readChase } from "../trackers";
import { dropRoomNotes } from "./roomNotes";
import { voidWaits } from "./asks";
import { deathRooms } from "./regroup";
import { arriveBy, ringDue, saveLetters } from "./letters";
import { petNews, tickWorld } from "./lively";
import { syncPets, takeSay } from "../engine/lively";
import { LV } from "../textPet";
import { AT } from "../textAil";
import { takeAil } from "../engine/ail";
import { skillKey } from "../engine/skill";
import { lockInOrder } from "./once";
import { peekRoom, type RoomLock } from "./rooms";
import { loadSheets, saveSheets, type Loaded } from "./sheet";
import { applyKicks, changedChars, kickRoomsFor, lockedRooms, noteLocked } from "./kick";
import { matesOf } from "./team";
import { opensWorldPlace, unlockLines, worldUnlocks } from "./unlock";
import { fitPut } from "../fit";

/**
 * 블록 엔진의 판(lib/world/engine/run.ts의 Board)을 DB에서 싣고 · 바뀐 것만 적는 곳(W4-① · D11-W0-4 4-2).
 *
 * 잠금의 차례: 세계(나눠 쥠) → 방(공지가 있는 흐름이면 그 세계의 열린 방 모두 · 번호 차례) → 그 방의 캐릭터(번호 차례).
 * 판에는 **잠근 방과 그 방의 캐릭터만** 실어요. 세계 하나인 횟수(세계 전체 · 세계 하나)는 조건부로 적어서, 두 방이 같이 써도 하나만 돼요(늦은 쪽 = late).
 */
export type Loaded2 = {
  r: RoomLock; l: Loaded; b: Board; entries: Entry[]; rules: Raw; /** 실을 때의 일차(일차 +1을 조건부로 적어요 — R7) */ day0: number;
  /** 실을 때 켜져 있던 플래그 열쇠(해금 알림 줄은 새로 켜진 것만 — W5-②) */ on0: Set<string>;
  /** 실을 때 대련에 걸린 것이 있었나(적을 때 잠금 표를 다시 써요 — W8-③-나) */
  bets0: boolean;
};

/** 방을 잠가요 — notice = 그 흐름에 "모든 대화방 공지"가 있음(세계의 열린 방을 번호 차례로 모두 먼저) */
export async function lockRun(ctx: DoorCtx, room: string, notice: boolean, sys = false): Promise<RoomLock | Fail> {
  const { tx } = ctx;
  const [at] = (await tx`select world_id from app.w_rooms where id = ${room}`) as unknown as Raw[];
  if (!at) return { ok: false, error: "notfound" };
  const world = at.world_id as string;
  await tx`select 1 from app.w_worlds where id = ${world} for share`;
  const rooms = notice ? ((await tx`select id from app.w_rooms where world_id = ${world} and done_at is null`) as unknown as Raw[]).map((r) => r.id as string) : [];
  // 내보내기(W5-② · D11-W5-2 6장 3번): 이 방에 든 캐릭터가 함께 든, 내보내기를 켠 장소의 다른 열린 방도 같이(번호 차례) — 잠그기 전에 읽고, 잠근 뒤 다시 봐요
  const inRoom = async () => ((await tx`select character_id from app.w_room_chars where room_id = ${room}`) as unknown as Raw[]).map((r) => r.character_id as string);
  // 퀘스트를 같이 하는, 다른 방에 있는 캐릭터(D11-W6-2 11장) — 완료 카드를 그 방에도 적고 · 건넨 물건이 줄어 내보내질 수 있어서 그 사람들의 방도 같이
  const first = await inRoom();
  const mates = await matesOf(tx, world, first);
  const kick = await kickRoomsFor(tx, world, [...first, ...mates.map((m) => m.id)]);
  const got = await lockInOrder(tx, { rooms: [...new Set([room, ...rooms, ...kick, ...mates.flatMap((m) => m.room ?? [])])] });
  if (!got.rooms.includes(room)) return { ok: false, error: "notfound" };
  noteLocked(ctx, got.rooms);
  const again = await kickRoomsFor(tx, world, await inRoom());
  if (again.some((r) => !got.rooms.includes(r))) return stop("late");
  return peekRoom(ctx, room, undefined, sys);
}

/** 그 방에 뜨는 진입 — 장소 없는 진입(모든 방) + 그 방의 장소에 달린 진입(W5-①). 장소 없는 방에는 장소 없는 진입만 */
export async function entriesOf(tx: Tx, world: string, place: string | null): Promise<Entry[]> {
  const rows = (await tx`
    select id, place_id, name, kind, ord, rev, data from app.w_entries
     where world_id = ${world} and (place_id is null ${place ? tx`or place_id = ${place}` : tx``}) and data ->> 'draft' is distinct from 'true' order by place_id nulls first, ord, id`) as unknown as Raw[];
  return rows.map((r) => readEntry({ id: r.id as string, place_id: (r.place_id as string | null) ?? null, name: r.name as string, kind: r.kind as string, ord: Number(r.ord), rev: Number(r.rev), data: r.data }));
}

/** 블록이 보여 주는 엔딩 번호(판에 그 엔딩의 이름 · 카드 글을 같이 실으려고 — W4-③) */
export function endingRefs(list: readonly Block[]): string[] {
  const out = new Set<string>();
  walk(list, (b) => {
    if (b.t === "ending" && b.v.name) out.add(b.v.name);
  });
  return [...out];
}

/** [이동] 블록이 가리키는 장소(판에 그 장소를 같이 실으려고 — W5-①) */
export function placeRefs(list: readonly Block[]): string[] {
  const out = new Set<string>();
  walk(list, (b) => {
    if (b.t === "move" && b.v.place) out.add(b.v.place);
    // 효과 "장소 열기"가 가리키는 곳(W5-② — 그 장소의 해금 플래그를 알아야 켜요)
    if (b.t === "effect") for (const e of b.v.list) if ((e as { k?: unknown }).k === "place_open" && typeof (e as { pick?: unknown }).pick === "string") out.add((e as { pick: string }).pick);
  });
  return [...out];
}

/** 블록이 주고 빼는 아이템 번호(얻기 · 잃기 · 편지에 넣은 것 — 판에 그 아이템의 정의를 같이 실으려고) */
export function itemRefs(list: readonly Block[]): string[] {
  const out = new Set<string>();
  walk(list, (b) => {
    if ((b.t === "gain" || b.t === "lose") && b.v.kind === "item" && b.v.name) out.add(b.v.name);
    if (b.t === "letter" && b.v.item) out.add(b.v.item);
  });
  return [...out];
}

/** 블록이 가르치는 레시피 번호([얻기 · 레시피] · 효과 "레시피 배우기" — W7-①) · 주는 펫([얻기 · 펫] · 효과 "펫 얻기" — W7-④) */
export function recipeRefs(list: readonly Block[]): string[] {
  const out = new Set<string>();
  walk(list, (b) => {
    if (b.t === "draw" && b.v.table) out.add(b.v.table); // 뽑기 표(W7-⑤)
    if (b.t === "gain" && (b.v.kind === "recipe" || b.v.kind === "pet" || b.v.kind === "explore") && b.v.name) out.add(b.v.name); // 탐색 표(W9-②-나)
    if (b.t === "effect") for (const e of b.v.list) if (["learn_recipe", "pet_get"].includes((e as { k: string }).k) && typeof (e as { pick?: unknown }).pick === "string") out.add((e as { pick: string }).pick);
  });
  return [...out];
}
/** [퀘스트] 블록이 가리키는 퀘스트 번호(판에 그 퀘스트의 정의를 같이 실으려고 — W6-②) */
export function questRefs(list: readonly Block[], mode?: "give" | "done"): string[] {
  const out = new Set<string>();
  walk(list, (b) => {
    if (b.t === "quest" && b.v.quest && (!mode || b.v.mode === mode)) out.add(b.v.quest);
  });
  return [...out];
}
/** 그 퀘스트들의 보상 효과를 블록처럼(보상이 세계 범위 해금 플래그를 켜면 열린 방을 모두 먼저 잠가야 해요 — needsNotice · 퀘스트 완료 문) */
export async function questFx(tx: Tx, ids: readonly string[]): Promise<Block[]> {
  if (!ids.length) return [];
  const rows = (await tx`select id, name, data from app.w_list_items where id = any(${[...ids]}) and kind = 'quest'`) as unknown as Raw[];
  return rows.map((r): Block => ({ id: r.id as string, t: "effect", v: { memo: "", once: "no", list: readQuest(r.id as string, r.name as string, r.data).rewE, who: "presser", tw: "flag", twn: "" }, br: [] }));
}

/** 방에 든 캐릭터를 잠그고 판을 실어요. 방은 먼저 잠가 둬요(lockRun) */
export async function loadBoard(ctx: DoorCtx, r: RoomLock, lock = true, extra: { items?: readonly string[]; /** 더 실을 횟수 열쇠(교육의 하루 횟수 — W6-②) */ counts?: (l: Loaded) => readonly string[] } = {}): Promise<Loaded2> {
  const { tx, now } = ctx;
  const world = r.w.id;
  const ids = r.chars.map((c) => c.id);
  // 퀘스트를 같이 하는, 이 방에 없는 캐릭터도 같이 잠그고 실어요(D11-W6-2 11장). 잠그는 문은 잠그기 전에, 읽기만 하는 문은 아래에서 한꺼번에
  let mates = lock ? await matesOf(tx, world, ids) : [];
  if (lock && ids.length) await lockInOrder(tx, { chars: [...ids, ...mates.map((m) => m.id)] });
  // 서로 기다릴 것 없는 물음은 한 번에 보내요(W5-③-나 · D11-W5-3 15장 — 같은 연결에서 줄지어 보내 오가는 횟수를 줄임 · 차례 · 결과는 그대로)
  const busyQ = ids.length
    ? Promise.all([
        tx`select room_id, bound from app.w_runs where world_id = ${world} and room_id <> ${r.id} and bound && ${ids}::text[]`,
        // 제한시간이 도는 다른 방에 든 캐릭터도 이 방에서 묶여요(D6b 8-3 · Y60 — 그때그때 셈 · D11-W4-3 6장 3번)
        tx`
          select rc.character_id, t.room_id from app.w_timers t join app.w_room_chars rc on rc.room_id = t.room_id
           where t.world_id = ${world} and t.room_id <> ${r.id} and t.ends > ${now}::timestamptz and rc.character_id = any(${ids}::text[])`,
      ])
    : Promise.resolve([[], []]);
  const [entries, runRows, tmRows, wsRows, pRows, busyRows, defsRows, valsRows, mkRows, openRows, here, mates1, tkRows] = await Promise.all([
    entriesOf(tx, world, r.place),
    tx`select data from app.w_runs where room_id = ${r.id}`,
    tx`select data from app.w_timers where room_id = ${r.id}`,
    tx`select day, hunt_off from app.w_world_state where world_id = ${world}`,
    tx`select rules from app.w_world_private where world_id = ${world}`,
    busyQ,
    // 플래그 — 정의(번호 → 범위) · 켜진 값(세계 · 이 방 · 이 방의 캐릭터)
    tx`select id, name, scope from app.w_flag_defs where world_id = ${world}`,
    tx`
      select flag_id, room_id, character_id from app.w_flag_values
       where world_id = ${world} and ((room_id is null and character_id is null) or room_id = ${r.id} or character_id = any(${ids}::text[]))`,
    // 장소(W5-①) — 이 방이 와 본 곳 · 더 열 수 있는 방 수
    tx`select visited, hunt, hunt_rest from app.w_room_marks where room_id = ${r.id}`,
    tx`select count(*)::int as n from app.w_rooms where world_id = ${world} and done_at is null`,
    hereChars(tx, r.id, ids),
    lock ? Promise.resolve(mates) : matesOf(tx, world, ids),
    // 추적자(W8-②-가) — 이 요청에서 나타날 수도 있어서 늘 실어요(대개는 몇 줄 · 없으면 0줄)
    tx`select id, name, data from app.w_list_items where world_id = ${world} and kind = 'tracker' and not hidden order by ord, name, id`,
  ]);
  mates = mates1;
  const all = [...ids, ...mates.map((m) => m.id)];
  const [run] = runRows as unknown as Raw[];
  const runNow = (run?.data as Run | undefined) ?? null;
  if (runNow && typeof runNow.day !== "number") runNow.day = 0; // 일차를 모르던 흐름(W4-③ 앞) — 일차 +1은 안 맞음으로
  const [tm] = tmRows as unknown as Raw[];
  const timer = (tm?.data as Timer | undefined) ?? null;
  const [ws] = wsRows as unknown as Raw[];
  const day = Number(ws?.day ?? 1);
  const blocks = [...entries.flatMap((e) => e.blocks), ...(runNow?.snap ?? []), ...(timer?.after ?? [])];
  const [p] = pRows as unknown as Raw[];
  const rules = (p?.rules ?? {}) as Raw;
  const busy = new Map<string, string>();
  for (const x of busyRows[0] as unknown as Raw[]) for (const c of x.bound as string[]) busy.set(c, x.room_id as string);
  for (const x of busyRows[1] as unknown as Raw[]) if (!busy.has(x.character_id as string)) busy.set(x.character_id as string, x.room_id as string);
  const defs = defsRows as unknown as Raw[];
  const on = new Set((valsRows as unknown as Raw[]).map((v) => (v.room_id ? `${v.flag_id}@r` : v.character_id ? `${v.flag_id}@${v.character_id}` : (v.flag_id as string))));
  const [mk] = mkRows as unknown as Raw[];
  const [open] = openRows as unknown as Raw[];
  // 추적자 · 그 "싸울 적" · 끌려가는 곳(전투를 끈 세계에서는 안 나와서 안 실어요)
  const trackers = readSys(rules.sys).battle ? trackersOf(tkRows as unknown as Raw[]) : [];
  const foeIds = [...new Set([...battleRefs(blocks), ...trackers.flatMap((t) => (t.deal === "fight" && t.foe ? [t.foe] : []))])];
  // 캐릭터 · 장소(이 방의 장소 + 블록이 가리키는 곳) · 엔딩 · 본 엔딩도 한 번에
  const [l, places, endings, seen, mateFlags] = await Promise.all([
    loadSheets(tx, world, all, now, [...itemRefs(blocks), ...questRefs(blocks), ...recipeRefs(blocks), ...foeIds, ...(extra.items ?? [])], { room: r.id }),
    placesById(tx, world, [...(r.place ? [r.place] : []), ...placeRefs(blocks), ...wakeRefs(rules, foeIds), ...trackers.flatMap((t) => (t.fail === "drag" && t.fPl ? [t.fPl] : []))]),
    endingDefs(tx, world, endingRefs(blocks)),
    seenOf(tx, ids),
    // 같이 하는 사람의 "그 캐릭터만" 플래그(완수 조건 "플래그"를 한 명이라도 채웠나)
    mates.length ? tx`select flag_id, character_id from app.w_flag_values where world_id = ${world} and character_id = any(${mates.map((m) => m.id)}::text[])` : Promise.resolve([]),
  ]);
  for (const f of mateFlags as unknown as Raw[]) on.add(`${f.flag_id}@${f.character_id}`);
  // 퀘스트가 가리키는 장소(가 볼 곳의 이름 · 보상 "장소 열기"의 해금 플래그 — W6-②)
  const qs = [...new Set([...questRefs(blocks), ...(extra.items ?? []), ...[...l.now.values()].flatMap((s) => Object.keys(s.quests ?? {}))])].flatMap((id) => l.w.kit.quest?.(id) ?? []);
  const far = [...new Set(qs.flatMap((q) => [...q.goals.filter((g) => g.k === "place").map((g) => g.x), ...q.rewE.filter((e) => e.k === "place_open").map((e) => e.pick)]))].filter((id) => id && !places.has(id));
  if (far.length) for (const [id, p] of await placesById(tx, world, far)) places.set(id, p);
  const chars: BChar[] = r.chars.map((c) => ({ id: c.id, name: c.name, owner: c.owner, alive: c.body !== "dead" && l.now.has(c.id), busy: busy.get(c.id) ?? null }));
  const keys = [...keysFor(entries, blocks, ids, r.id, now.getTime(), day, l.w.kit.dayH), ...foeIds.flatMap((e) => ids.map((c) => meetKey(e, c))), ...(extra.counts?.(l) ?? []),
    // 전투에서 쓰는 스킬의 횟수(하루 · 세계당 — W8-①-나)
    ...(runNow?.wait?.t === "battle" || foeIds.length ? ids.flatMap((c) => [...(l.w.kit.skills?.(c) ?? []), ...(l.w.kit.bond?.on ? l.w.kit.bond.coops : [])].flatMap((d) => skillKey(d, c, l.w.kit) ?? [])) : [])];
  // 대련의 하루 횟수(W8-③-나) — 정한 세계에서만
  if (l.w.sys.spar && l.w.kit.spar!.day) keys.push(...ids.map((c) => sparKey(c, todayOf({ day }, l.w.kit))));
  const counts = new Map(((await tx`select k, n from app.w_counters where world_id = ${world} and k = any(${keys})`) as unknown as Raw[]).map((x) => [x.k as string, Number(x.n)]));
  // 시간대 · 장소 효과(W5-③-가) — 방의 시간대(시간대 수보다 크면 첫 시간대) · 이 방이 "지금 있는 방"인 캐릭터에게 머무는 동안 효과 · 실제 N시간마다(볼 때 계산)
  const dayRules = readDayRules(rules);
  const tz = tzFit(dayRules, r.tz);
  const sheets = new Map(l.now);
  const hourLine = timeOn(l, sheets, { place: r.place ? (places.get(r.place) ?? null) : null, here, paused: r.w.status !== "live" });
  Object.assign(l.w.kit, { trackers });
  const b: Board = {
    tz, hunt: { off: ws?.hunt_off === true, rest: Number(mk?.hunt_rest ?? 0), chase: readChase(mk?.hunt) },
    place: r.place, places, visited: new Set((mk?.visited as string[] | undefined) ?? []), meta: { mode: r.mode, hidden: r.hidden }, roomsLeft: Math.max(0, ROOM_LIMITS.open - Number(open?.n ?? 0)),
    room: r.id, sysName: (r.w.row.sys_name as string) || "", chars, sheets,
    flags: { scope: new Map(defs.map((d) => [d.id as string, d.scope as "world" | "room" | "char"])), names: new Map(defs.map((d) => [d.id as string, d.name as string])), on },
    coin: l.w.lists.coin, counts, bump: new Map(), mpcs: new Map((l.w.kit.mpcs ?? []).map((m) => [m.id, m.n])), run: runNow, roll: readRoll(rules), sys: readSys(rules.sys), out: newOut(),
    // 줄은 잠근 방에만 적어요(잠금의 차례 — locked.ts)
    away: new Map(mates.map((m) => [m.id, m.room && lockedRooms(ctx).has(m.room) ? m.room : null])),
    day, dayRules, timer, endings, seen,
  };
  // 퀘스트의 "장소 가기"(W6-②) — 이 방이 "지금 있는 방"인 캐릭터는 이 장소에 와 있어요(방 만들기 · 방에 넣기 · 내보내기로 온 것도 여기서 채워져요)
  for (const c of here) if (chars.some((x) => x.id === c && x.alive)) placeSeen(b, l.w.kit, c); // 사망한 캐릭터는 방과 같이 옮겨져도 "가 본 것"이 아니에요(W8-①)
  if (hourLine) b.out.lines.push({ id: l.w.kit.id(), room: r.id, kind: "sys", scope: "room", to: [], by: null, name: "", text: hourLine });
  return { r, l, b, entries, rules, day0: day, on0: new Set(on), bets0: betsOf(runNow).length > 0 };
}

/** 이 방이 "지금 있는 방"인 캐릭터(지금 있는 방을 모르면 이 방으로 — D11 6장) */
async function hereChars(tx: Tx, room: string, ids: readonly string[]): Promise<Set<string>> {
  if (!ids.length) return new Set();
  const rows = (await tx`select character_id, at_room from app.w_char_state where character_id = any(${[...ids]})`) as unknown as Raw[];
  const away = new Set(rows.filter((x) => x.at_room !== null && x.at_room !== room).map((x) => x.character_id as string));
  return new Set(ids.filter((id) => !away.has(id)));
}
/**
 * 판을 실을 때의 시간 몫(W5-③-가) — 이 방이 "지금 있는 방"인 캐릭터의 장소 효과 "실제 N시간마다"를 셈해요(바뀐 한 벌은 sheets에).
 * 시간대 · 머무는 동안 효과는 캐릭터를 실을 때 이미 달려 있어요(loadSheets). 밀린 효과의 줄(한 줄)을 돌려줘요 —
 * 부르는 쪽이 판의 out에 넣어요(적지 않는 문이면 다음에 다시 셈해요 · 셈한 때도 안 적혀서 두 번 걸리지 않아요)
 */
function timeOn(l: Loaded, sheets: Map<string, Sheet>, x: { place: PlaceDef | null; here: Set<string>; paused: boolean }): string {
  if (!x.place) return "";
  const lines: string[] = [];
  for (const id of x.here) {
    const s = sheets.get(id);
    if (!s) continue;
    const got = hourOn(x.place, s, l.w.kit, x.paused);
    if (got.s !== s) sheets.set(id, got.s);
    if (got.text) lines.push(got.text);
  }
  return lines.length ? TT.fxLine(x.place.name, lines.join(" · ")) : "";
}

/** 엔딩 목록 항목(이름 · 카드 글) — 목록 관리 › 엔딩의 내용 묶음 `{ body, pic }`(D6b 5-5 · W4-③) */
async function endingDefs(tx: Tx, world: string, ids: readonly string[]): Promise<Board["endings"]> {
  if (!ids.length) return new Map();
  const rows = (await tx`select id, name, data from app.w_list_items where world_id = ${world} and kind = 'ending' and id = any(${[...ids]}) and not hidden`) as unknown as Raw[];
  return new Map(rows.map((r) => [r.id as string, { n: r.name as string, card: typeof (r.data as Raw | null)?.body === "string" ? ((r.data as Raw).body as string).slice(0, FLOW.ending.card) : "", pic: typeof (r.data as Raw | null)?.pic === "string" ? ((r.data as Raw).pic as string) : null, ...fitPut((r.data as Raw | null)?.pic_fit) }]));
}
/** 방에 든 캐릭터가 본 엔딩("캐릭터:엔딩") */
async function seenOf(tx: Tx, ids: readonly string[]): Promise<Set<string>> {
  if (!ids.length) return new Set();
  const rows = (await tx`select character_id, ending_id from app.w_endings where character_id = any(${[...ids]})`) as unknown as Raw[];
  return new Set(rows.map((r) => `${r.character_id as string}:${r.ending_id as string}`));
}

/**
 * 그 흐름(또는 누를 진입 · 이 방 제한시간의 끝나면 갈래)에 세계의 열린 방 모두에 닿는 블록(공지 · 일차 +1 · 세계 전체 엔딩)이 있나 —
 * 문이 방을 잠그기 전에 봐요(잠그지 않고 읽어요)
 */
export async function needsNotice(tx: Tx, room: string, entry: string | null): Promise<boolean> {
  const [run] = (await tx`select data from app.w_runs where room_id = ${room}`) as unknown as Raw[];
  if (run && hasNotice((run.data as Run).snap ?? [])) return true;
  const [tm] = (await tx`select data from app.w_timers where room_id = ${room}`) as unknown as Raw[];
  if (tm && hasNotice((tm.data as Timer).after ?? [])) return true;
  const [e] = entry ? ((await tx`select data from app.w_entries where id = ${entry}`) as unknown as Raw[]) : [];
  const blocks = e ? readEntry({ id: entry!, place_id: null, name: "x", kind: "search", ord: 0, rev: 1, data: e.data }).blocks : [];
  if (hasNotice(blocks)) return true;
  // 세계 범위 해금 플래그를 켤 수 있는 흐름 — 그 순간 열린 방 모두에 알림 줄(W5-② · D11-W5-2 6장 2번)
  const all = [...blocks, ...(((run?.data as Run | undefined)?.snap) ?? []), ...(((tm?.data as Timer | undefined)?.after) ?? [])];
  if (!all.length) return false;
  // [퀘스트 · 완료 처리]의 보상도(W6-②)
  all.push(...(await questFx(tx, questRefs(all, "done"))));
  const [w] = (await tx`select world_id from app.w_rooms where id = ${room}`) as unknown as Raw[];
  return !!w && opensWorldPlace(all, await worldUnlocks(tx, w.world_id as string));
}

/** 횟수 열쇠에서 방 · 캐릭터 칸(그 방 · 캐릭터가 사라지면 같이 지워지게) */
function ownerOf(k: string): { room: string | null; char: string | null } {
  const p = k.split(":");
  return { room: p[2] === "r" ? (p[3] ?? null) : null, char: p[2] === "c" ? (p[3] ?? null) : null };
}

/**
 * 판에서 바뀐 것을 적어요 — 캐릭터 상태 · 횟수(조건부) · 흐름 · 새 줄 · 고친 카드 · 실시간.
 * 세계 하나인 횟수를 그사이 다른 방이 썼으면 "late"(거래가 통째로 없던 일이 돼요).
 */
export async function saveBoard(ctx: DoorCtx, x: Loaded2): Promise<Fail | null> {
  const { tx, now } = ctx;
  const { b, r, l } = x;
  const world = r.w.id;
  // 생존 게이지의 줄(W7-④ — 0이 됨 · 0인 동안의 효과): 이 방에 든 캐릭터 것만 · 그 캐릭터의 주인과 GM 쪽에게만. 다른 방으로 간 사람 것은 거기서 다음에
  for (const c of b.chars) {
    const got = b.sheets.get(c.id)?.gsay ? takeSay(b.sheets.get(c.id)!) : null;
    if (!got) continue;
    b.sheets.set(c.id, got.s);
    b.out.lines.push({ id: l.w.kit.id(), room: b.room, kind: "sys", scope: "chars", to: [c.id], by: null, name: "", text: LV.zeroLine(c.name, got.text) });
  }
  // 상태이상의 줄(W8-①-나) — 막대가 모두에게 보여서 방 전체에. 이 방에 든 캐릭터 것만
  for (const c of b.chars) {
    const got = b.sheets.get(c.id)?.asay ? takeAil(b.sheets.get(c.id)!) : null;
    if (!got) continue;
    b.sheets.set(c.id, got.s);
    b.out.lines.push({ id: l.w.kit.id(), room: b.room, kind: "sys", scope: "room", to: [], by: null, name: "", text: AT.line(c.name, got.text) });
  }
  // 턴이 끝나며(게이지 · 걸린 효과) 체력이 0이 된 사람도 그 자리에서 사망(W8-①)
  reap(b, l.w.kit);
  // 방 · 장소가 바뀐 것(W5-① — [이동]) — 새 방을 먼저 만들어야 그 방의 횟수 · 플래그 · 줄 · 흐름을 적을 수 있어요(W5-② — 새 방 횟수 열쇠)
  if (b.out.moves.length) await saveMoves(ctx, world, b.out.moves);
  for (const [k, seen] of [...b.bump].sort(([a], [c]) => (a < c ? -1 : 1))) {
    const n = b.counts.get(k) ?? seen + 1;
    const o = ownerOf(k);
    const got = await tx`
      insert into app.w_counters (world_id, k, n, room_id, character_id, at) values (${world}, ${k}, ${n}, ${o.room}, ${o.char}, ${now}::timestamptz)
      on conflict (world_id, k) do update set n = ${n}, at = ${now}::timestamptz where app.w_counters.n = ${seen}
      returning n`;
    if (!got.length) return stop("late");
  }
  // 방의 시간대(W5-③-가 — [시간 넘기기] 다음 · 정한 시간대). 그 방을 보는 화면이 위치 줄을 새로 받아요
  for (const [room, tz] of [...b.out.tzs].sort(([a], [c]) => (a < c ? -1 : 1))) {
    await tx`update app.w_rooms set tz = ${tz} where id = ${room} and world_id = ${world}`;
    await sendRoomNews(tx, { room });
  }
  // 블록이 켜고 끈 플래그(W4-②) — 방 잠금 아래에서 그 순간 방에 든 캐릭터로 정해져 있어요(R28). "방" 플래그는 흐름이 지금 있는 방(옮겨 가기 전 방은 열쇠에 적혀 있어요)
  await saveFlags(tx, world, b.room, b.out.flags, now);
  // 블록이 바꾼 브금(W4-②)
  if (b.out.bgm.length) await saveBgm(tx, world, r.id, b.out.bgm, now);
  // 일차(W4-③) — 실을 때의 일차일 때만(R7 · 그사이 다른 방이 올렸으면 late)
  if (b.out.day !== null) {
    // 한 요청에 두 번 넘어갈 수도 있어요(흐름의 끝 + 제한시간의 "끝나면" 갈래) — 엔진이 센 만큼 그대로(고침 2026-12-25 · 무작위 조합 씨앗 73637)
    const ups = Math.max(1, b.out.day - x.day0);
    const got = await tx`
      insert into app.w_world_state (world_id, day, day_n, day_at, updated_at) values (${world}, ${b.out.day}, ${ups}, ${now}::timestamptz, ${now}::timestamptz)
      on conflict (world_id) do update set day = excluded.day, day_n = app.w_world_state.day_n + excluded.day_n, day_at = excluded.day_at, updated_at = excluded.updated_at where app.w_world_state.day = ${x.day0}
      returning day`;
    if (!got.length) return stop("late");
  }
  // 제한시간(W4-③) — 흐름이 [이동]으로 다른 방에 옮겨 갔으면 옮기기 전 방의 몫(stash)도(W5-①)
  for (const t of [...b.out.stash, ...(b.out.timerChanged ? [{ room: b.room, timer: b.timer }] : [])]) {
    if (!t.timer) await tx`delete from app.w_timers where room_id = ${t.room}`;
    else
      await tx`
        insert into app.w_timers (room_id, world_id, data, ends, updated_at) values (${t.room}, ${world}, ${tx.json(t.timer as never)}, ${new Date(t.timer.ends)}, ${now}::timestamptz)
        on conflict (room_id) do update set data = excluded.data, ends = excluded.ends, updated_at = excluded.updated_at`;
  }
  // 추적자 자리(W8-②-가) — 방마다 쉬는 굴림 · 따라붙은 추적자
  for (const [room, h] of [...b.out.hunts].sort(([a], [c]) => (a < c ? -1 : 1)))
    await tx`
      insert into app.w_room_marks (room_id, world_id, hunt, hunt_rest, updated_at) values (${room}, ${world}, ${h.chase ? tx.json(chaseData(h.chase) as never) : null}, ${h.rest}, ${now}::timestamptz)
      on conflict (room_id) do update set hunt = excluded.hunt, hunt_rest = excluded.hunt_rest, updated_at = excluded.updated_at`;
  // 본 엔딩(W4-③) — 세계 전체면 그 세계의 승인된 살아 있는 캐릭터 모두
  for (const e of b.out.endings) {
    if (e.chars === "world")
      await tx`
        insert into app.w_endings (world_id, character_id, ending_id, room_id, at)
        select ${world}, c.id, ${e.ending}, ${r.id}, ${now}::timestamptz from app.w_characters c
         where c.world_id = ${world} and c.state = 'ok' and c.owner_id is not null and c.body <> 'dead' and c.id <> all(${b.chars.map((c) => c.id)}::text[])
        on conflict (character_id, ending_id) do nothing`;
    // 이 방의 사람은 판이 아는 대로(이 요청에서 사망하거나 깨어난 사람은 DB의 몸 상태가 아직 옛것이에요 — W8-①)
    const mine = e.chars === "world" ? b.chars.filter((c) => b.seen.has(`${c.id}:${e.ending}`)).map((c) => c.id) : e.chars;
    if (mine.length)
      await tx`
        insert into app.w_endings (world_id, character_id, ending_id, room_id, at)
        select ${world}, x, ${e.ending}, ${r.id}, ${now}::timestamptz from unnest(${mine}::text[]) x
        on conflict (character_id, ending_id) do nothing`;
  }
  // 캐릭터 상태(턴이 지나 끝난 효과 · 판정에 쓴 "다음 한 번" · 블록이 주고 뺀 것)
  // 실을 때 밀린 게이지 · 배고픔을 셈한 캐릭터는 DB에 적힌 그대로와 견줘요(그 몫도 적히게 — W7-④)
  const base = new Map([...l.now].map(([id, s]) => [id, l.live.has(id) ? l.before.get(id)! : s]));
  const moved = await saveSheets(tx, world, base, b.sheets, now);
  deathRooms(ctx, base, b.sheets); // 사망한 캐릭터를 기다리던 흐름은 바로 다시 세요(W8-①)
  // 펫이 바뀌었으면 버프를 받는 사람의 겉도(W7-④)
  const seen = [...new Set([...moved, ...syncPets(l.w.kit, b.sheets).filter((id) => b.sheets.has(id)), ...[...b.out.faced].filter((id) => b.sheets.has(id))])];
  if (seen.length)
    await sendFaces(tx, seen.map((id): FaceNews => {
      const s = b.sheets.get(id)!;
      return { id, face: faceOf(s, l.w.kit, l.w.rules), stats: s.stats, traits: s.traits, dead: !s.alive };
    }));
  // 새 줄(차례대로) — 공지는 그 세계의 열린 방 모두에
  let open: string[] | null = null;
  for (const e of b.out.lines) {
    if (e.room === "*") {
      open ??= ((await tx`select id from app.w_rooms where world_id = ${world} and done_at is null order by id`) as unknown as Raw[]).map((q) => q.id as string);
      for (const room of open) await put(tx, world, room, now, { ...e, id: room === r.id ? e.id : "" });
    } else await put(tx, world, e.room, now, e);
  }
  // 해금 알림 줄(W5-②) — 새로 켜진 해금 플래그 · 그 장소가 이제 보이는 잠근 방에
  if (b.out.flags.size) await unlockLines(ctx, world, x.on0, b.out.flags, b.room, r.id);
  for (const f of b.out.fixes) {
    await changeLine(tx, f.room ?? r.id, f.id, now, { t: "run", card: f.card as Card, text: f.text });
    if (f.gm) await tx`insert into app.w_message_gm (message_id, world_id, data) values (${f.id}, ${world}, ${tx.json(f.gm as never)}) on conflict (message_id) do update set data = excluded.data`;
  }
  // 흐름 — 끝났으면 줄을 지우고, 이어지면 지금 모습으로. [이동]으로 누른 사람을 따라 새 방에 갔으면 원래 방의 줄은 지워요(W5-①)
  if (b.room !== r.id) await tx`delete from app.w_runs where room_id = ${r.id}`;
  if (b.out.runChanged || b.run) {
    if (!b.run) await tx`delete from app.w_runs where room_id = ${b.room}`;
    else {
      // 한 요청에서 흐름이 끝나고 다른 흐름이 열릴 수 있어요(추적자 — W8-②-가 · 제한시간의 "끝나면" 갈래) — 이름표(번호 · 진입 · 누른 사람)도 새 흐름의 것으로
      const w = b.run.wait;
      const deadline = w && (w.t === "choice" || w.t === "vote" || w.t === "battle" || w.t === "hunt") && w.ends ? new Date(w.ends) : null;
      await tx`
        insert into app.w_runs (id, world_id, room_id, entry_id, presser, bound, data, deadline, warn_at, created_at, updated_at)
        values (${b.run.id}, ${world}, ${b.room}, ${b.run.entry}, ${b.run.presser}, ${b.run.bound}, ${tx.json(b.run as never)}, ${deadline}, ${warnAt(b.run, now.getTime())}, ${now}::timestamptz, ${now}::timestamptz)
        on conflict (room_id) do update set id = excluded.id, entry_id = excluded.entry_id, presser = excluded.presser, created_at = case when app.w_runs.id = excluded.id then app.w_runs.created_at else excluded.created_at end, warn_at = case when app.w_runs.deadline is not distinct from excluded.deadline then app.w_runs.warn_at else excluded.warn_at end, bound = excluded.bound, data = excluded.data, deadline = excluded.deadline, updated_at = excluded.updated_at`;
    }
  }
  // 대련에 걸린 것의 잠금(W8-③-나) — 도는 흐름의 거울이라 바뀔 때마다 통째로 다시 써요. 흐름의 줄이 지워지면 저절로 같이 지워져요
  const bets = betsOf(b.run);
  if (b.out.runChanged && (x.bets0 || bets.length)) {
    await tx`delete from app.w_spar_offers where room_id = ${b.room}`;
    for (const { char, bet } of bets) {
      if (bet.i) await tx`insert into app.w_spar_offers (world_id, room_id, character_id, k, row_id, n, created_at) select ${world}, ${b.room}, ${char}, 'item', i.id, ${bet.i.c}, ${now}::timestamptz from app.w_inventory i where i.id = ${bet.i.row} and i.character_id = ${char}`;
      if (bet.coin) await tx`insert into app.w_spar_offers (world_id, room_id, character_id, k, n, created_at) values (${world}, ${b.room}, ${char}, 'coin', ${bet.coin}, ${now}::timestamptz)`;
    }
  }
  // 캐릭터의 지금 있는 방(W5-① — 진입을 누른 방 · 옮겨 간 방)
  for (const [char, room] of [...b.out.at].sort(([a], [c]) => (a < c ? -1 : 1))) await tx`update app.w_char_state set at_room = ${room} where character_id = ${char}`;
  // 편지 · 훈련과 교육의 기록(W7-③) · 다음 시간대를 기다리던 편지의 도착(방의 시간대가 바뀜 · 일차가 넘어감) → 도착했으면 바로 알려요
  let came = await saveLetters(tx, world, { letters: b.out.letters, grow: b.out.grow, day: b.day, room: b.room }, now);
  if (b.out.day !== null) came = (await arriveBy(tx, { world }, now)) || came;
  else if (b.out.tzs.size) came = (await arriveBy(tx, { rooms: [...b.out.tzs.keys()] }, now)) || came;
  // 일차가 넘어갔으면 다른 방 캐릭터의 게이지 · 배고픔도 · 펫에게 알릴 일이 생겼으면 바로(W7-④)
  if (b.out.day !== null) await tickWorld(tx, world, now);
  if (came || b.out.day !== null || petNews(b.sheets.values())) await ringDue(ctx, world);
  // 알림(투표 시작 · 스토리 진행 — W4-③)
  // 흐름이 [이동]으로 옮겨 간 방이면 그 방 · 그 방의 캐릭터로(W5-①)
  if (b.out.notes.length) await noteFlow(ctx, b.room === r.id ? r : { ...r, id: b.room, chars: r.chars.filter((c) => b.chars.some((x) => x.id === c.id)) }, b.out.notes);
  // 내보내기(W5-② · D11 9-3) — 플래그(그 캐릭터만)가 꺼졌거나 아이템이 줄어든 캐릭터 · 이 방에서 미뤄 둔 캐릭터
  await applyKicks(ctx, world, changedChars(l.now, b.sheets, b.out.flags), r.chars.map((c) => c.id));
  return null;
}

/**
 * 방 · 장소가 바뀐 것 적기(W5-① · D11-W5-1 4장) — 방째: 방의 장소를 바꾸고 출입증을 새로(볼 수 없게 된 사람의 옛 출입증으로 글이 안 가게 · Y4)
 * 새 방: 원래 방의 열람 · 숨김 · 시간대(W5-③-가 — 같은 이야기의 같은 순간 · D11-W5-3 9장 1번)를 이어받아 만들고 → 옮겨진 캐릭터를 원래 방에서 빼서 새 방에 넣어요(걸어 둔 교환은 취소 · 그 방 알림은 지움 · 출입증은 새로 — w_room_chars의 빼기와 같은 차례)
 */
async function saveMoves(ctx: DoorCtx, world: string, moves: readonly Moved[]): Promise<void> {
  const { tx, now } = ctx;
  for (const m of moves) {
    if (m.t === "room") {
      await tx`update app.w_rooms set place_id = ${m.place} where id = ${m.room}`;
      await markVisit(tx, world, m.room, m.place, now);
      await cut(tx, { room: m.room });
      continue;
    }
    await tx`
      insert into app.w_rooms (id, world_id, name, made_by, by_gm, mode, hidden, place_id, tz, created_at)
      values (${m.room}, ${world}, ${m.name}, ${m.madeBy}, false, ${m.mode}, ${m.mode === "members" && m.hidden}, ${m.place},
              coalesce((select tz from app.w_rooms where id = ${m.from}), 0), ${now}::timestamptz)`;
    const owners = ((await tx`select owner_id from app.w_characters where id = any(${m.chars}) and owner_id is not null`) as unknown as Raw[]).map((x) => x.owner_id as string);
    await voidWaits(tx, { room: m.from, chars: m.chars }, now);
    await tx`delete from app.w_room_chars where room_id = ${m.from} and character_id = any(${m.chars})`;
    for (const [i, c] of m.chars.entries())
      await tx`insert into app.w_room_chars (room_id, character_id, added_at) values (${m.room}, ${c}, ${new Date(now.getTime() + i)}::timestamptz) on conflict do nothing`;
    await dropRoomNotes(tx, [m.from], owners);
    await markVisit(tx, world, m.room, m.place, now);
    await cut(tx, { room: m.from });
    await sendRoomNews(tx, { room: m.room });
  }
}
async function markVisit(tx: Tx, world: string, room: string, place: string, now: Date): Promise<void> {
  await tx`
    insert into app.w_room_marks (room_id, world_id, visited, updated_at) values (${room}, ${world}, ${[place]}, ${now}::timestamptz)
    on conflict (room_id) do update set visited = (select coalesce(array_agg(distinct x), '{}') from unnest(app.w_room_marks.visited || excluded.visited) x), updated_at = excluded.updated_at`;
}

/**
 * 플래그 값 적기 — 열쇠: 세계 = 플래그 / 방 = 플래그@r(흐름이 지금 있는 방) · 플래그@r:방(흐름이 [이동]으로 떠나기 전 방 — W5-①) / 캐릭터 = 플래그@캐릭터.
 * 켜짐 = 줄 넣기(있으면 그대로) · 꺼짐 = 줄 지우기
 */
export async function saveFlags(tx: Tx, world: string, room: string, out: ReadonlyMap<string, boolean>, now: Date): Promise<void> {
  for (const [k, on] of [...out].sort(([a], [c]) => (a < c ? -1 : 1))) {
    const [flag, at] = k.split("@") as [string, string | undefined];
    const roomId = at === "r" ? room : at?.startsWith("r:") ? at.slice(2) : null;
    const charId = at && at !== "r" && !at.startsWith("r:") ? at : null;
    if (on)
      await tx`
        insert into app.w_flag_values (world_id, flag_id, room_id, character_id, at)
        select ${world}, ${flag}, ${roomId}, ${charId}, ${now}::timestamptz where exists (select 1 from app.w_flag_defs where id = ${flag} and world_id = ${world})
        on conflict (flag_id, coalesce(room_id, ''), coalesce(character_id, '')) do nothing`;
    else
      await tx`
        delete from app.w_flag_values where flag_id = ${flag} and world_id = ${world}
          and coalesce(room_id, '') = ${roomId ?? ""} and coalesce(character_id, '') = ${charId ?? ""}`;
  }
}

/** 브금 적기 — 이 방 · 세계 전체. 바뀐 범위의 화면이 새로 받아요(곡 이름 · 들리는 차례 — D6b 14장) */
async function saveBgm(tx: Tx, world: string, room: string, list: readonly BgmOut[], now: Date): Promise<void> {
  let worldNews = false;
  for (const x of list) {
    const v = x.v === null ? null : tx.json({ ...x.v, fade: x.fade } as never);
    const at = x.room ?? room;
    if (x.scope === "world") {
      worldNews = true;
      await tx`insert into app.w_world_state (world_id, bgm, updated_at) values (${world}, ${v}, ${now}::timestamptz)
               on conflict (world_id) do update set bgm = excluded.bgm, updated_at = excluded.updated_at`;
    } else
      await tx`insert into app.w_room_marks (room_id, world_id, bgm, updated_at) values (${at}, ${world}, ${v}, ${now}::timestamptz)
               on conflict (room_id) do update set bgm = excluded.bgm, updated_at = excluded.updated_at`;
  }
  if (worldNews) await sendRoomNews(tx, { world });
  else for (const at of new Set(list.map((x) => x.room ?? room))) await sendRoomNews(tx, { room: at });
}

/** 엔진의 줄 하나를 대화에 넣어요(id가 비었으면 새 번호) */
async function put(tx: Tx, world: string, room: string, now: Date, e: Emit): Promise<void> {
  const id = e.id || undefined;
  if (e.kind === "sys") {
    await addLine(tx, room, now, { id, kind: "sys", by: null, text: e.text, scope: e.scope, to: e.to });
    return;
  }
  if (e.kind === "acct") {
    const card: RichCard = { v: 1, rich: e.rich ?? (e.text ? [{ t: e.text }] : []), ...shownPart(e), ...(e.notice ? { notice: true as const } : {}), ...(e.pic ? { pic: e.pic, ...(e.fit ? { fit: e.fit } : {}) } : {}) };
    await addLine(tx, room, now, { id, kind: "acct", by: e.by ?? "acct", name: e.name, text: e.text, scope: e.scope, to: e.to, card });
    return;
  }
  const card = e.kind === "choice" ? readChoice(e.card) : e.kind === "item" ? readGive(e.card) : e.kind === "judge" ? readJudge(e.card) : readFlow(e.kind, e.card);
  const made = await addLine(tx, room, now, { id, kind: e.kind, by: null, text: e.text, scope: e.scope, to: e.to, card });
  if (e.gm) await tx`insert into app.w_message_gm (message_id, world_id, data) values (${made.id}, ${world}, ${tx.json(e.gm as never)}) on conflict (message_id) do nothing`;
}

/**
 * 결과 없이 끝내요(누른 사람이 그 방에서 빠짐 · 사망은 볼 때 계산이 · 방 완료 · 세계에서 나감은 여기) — 기다리던 카드는 "끝난 진행"으로.
 * 방이 영영 잠기지 않게요. 전투 · 도주 판정은 사람이 빠져도 남은 사람으로 이어져서 여기서 안 끝내요(다시 세기가 해요 — regroup.ts · W8-①). 부르는 쪽이 방(또는 세계)을 잠근 채예요.
 */
export async function voidRuns(tx: Tx, at: { room?: string; chars?: readonly string[]; world?: string }, now: Date): Promise<number> {
  const chars = at.chars ? [...at.chars] : null;
  if (chars && !chars.length) return 0;
  const rows = (await tx`
    select room_id, data from app.w_runs
     where ${at.room === undefined ? tx`true` : tx`room_id = ${at.room}`}
       and ${at.world === undefined ? tx`true` : tx`world_id = ${at.world}`}
       and ${chars === null ? tx`true` : tx`coalesce(data #>> '{wait,t}', '') not in ('battle', 'hunt') and (presser = any(${chars}) or bound && ${chars}::text[])`}
     order by room_id`) as unknown as Raw[];
  for (const row of rows) {
    const run = row.data as Run;
    if (run.wait?.card) {
      const [m] = (await tx`select kind, card, body from app.w_messages where id = ${run.wait.card}`) as unknown as Raw[];
      const card = m ? (m.kind === "vote" || m.kind === "puzzle" || m.kind === "send" || m.kind === "battle" || m.kind === "hunt" || m.kind === "mutask" || m.kind === "sparask" ? readFlow(m.kind as string, m.card) : (readChoice(m.card) ?? readJudge(m.card) ?? readGive(m.card))) : null;
      if (card) await changeLine(tx, row.room_id as string, run.wait.card, now, { t: "run", card: { ...card, st: "void" } as typeof card, text: m!.body as string });
    }
    // 대련이면 신청 카드도(W8-③-나) — 걸린 것의 잠금은 흐름의 줄과 같이 사라져요
    if (run.wait?.t === "battle" && run.wait.spar) await voidAskCard(tx, row.room_id as string, run.wait.spar.ask.card, now);
    await tx`delete from app.w_runs where room_id = ${row.room_id as string}`;
  }
  return rows.length;
}

async function voidAskCard(tx: Tx, room: string, id: string, now: Date): Promise<void> {
  const [m] = (await tx`select card, body from app.w_messages where id = ${id} and room_id = ${room}`) as unknown as Raw[];
  const card = m ? readFlow("sparask", m.card) : null;
  if (card?.t === "sparask") await changeLine(tx, room, id, now, { t: "run", card: { ...card, st: "void" }, text: m!.body as string });
}

/**
 * 제한시간을 결과 없이 끝내요(방 완료 · 세계 완결) — 시작 카드는 "끝난 진행"으로 · "끝나면" 갈래는 안 돌아요.
 * 완료한 방의 제한시간이 남으면 그 방 캐릭터가 다른 방에서 끝나는 때까지(길면 9999분) 계속 묶이고, 누가 그 방을 열어 두면 닫힌 방에서 "끝나면" 갈래가 돌아요(D11-review-4 3장 ⑥).
 * 부르는 쪽이 방(또는 세계)을 잠근 채예요.
 */
export async function voidTimers(tx: Tx, at: { room: string } | { world: string }, now: Date): Promise<number> {
  const rows = (await tx`select room_id, data from app.w_timers where ${"room" in at ? tx`room_id = ${at.room}` : tx`world_id = ${at.world}`} order by room_id`) as unknown as Raw[];
  for (const row of rows) {
    const t = row.data as Timer;
    const [m] = t.card ? ((await tx`select kind, card, body from app.w_messages where id = ${t.card} and room_id = ${row.room_id as string}`) as unknown as Raw[]) : [];
    const card = m?.kind === "timer" ? readFlow("timer", m.card) : null;
    if (card && card.t === "timer" && card.st === "run") await changeLine(tx, row.room_id as string, t.card, now, { t: "run", card: { ...card, st: "void" }, text: m!.body as string });
    await tx`delete from app.w_timers where room_id = ${row.room_id as string}`;
  }
  return rows.length;
}

/** 그 캐릭터가 다른 방의 흐름에 묶여 있나(P14 · R10) — 아이템 · 주기 · 교환 문이 캐릭터를 잠근 뒤에 봐요 */
export async function boundElsewhere(tx: Tx, char: string, room: string, now?: Date): Promise<boolean> {
  if ((await tx`select 1 from app.w_runs where room_id <> ${room} and ${char} = any(bound) limit 1`).length > 0) return true;
  // 제한시간이 도는 다른 방에 든 캐릭터(D6b 8-3 · Y60)
  return (await tx`
    select 1 from app.w_timers t join app.w_room_chars rc on rc.room_id = t.room_id
     where t.room_id <> ${room} and rc.character_id = ${char} and t.ends > ${now ?? new Date()}::timestamptz limit 1`).length > 0;
}

export { isFail, peekWorld };
