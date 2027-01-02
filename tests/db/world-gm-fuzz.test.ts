import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { _setHashCostForTests } from "@/lib/server/password";
import { _setStorageForTests } from "@/lib/server/storage";
import type { DoorCtx } from "@/lib/server/door";
import type { BlockBase } from "@/lib/world/blockEdit/form";
import type { Entry } from "@/lib/world/engine/blocks";
import type { Act, Board } from "@/lib/world/engine/run";
import type { Kit } from "@/lib/world/engine/types";
import type { ListBase } from "@/lib/world/lists/spec";
import type { PlaceBase } from "@/lib/world/placeEdit/form";
import { loadBoard } from "@/lib/world/server/board";
import { isFail } from "@/lib/world/server/common";
import { openOf } from "@/lib/world/server/lists";
import { peekRoom } from "@/lib/world/server/rooms";
import type { TryBase } from "@/lib/world/try/form";
import { PERSON_ID } from "../seed/people";
import { P, R, seedPlay } from "../seed/playSeed";
import { SEED_HASH_LOGN, delegatesOf } from "../seed/seedDb";
import { seedState } from "../seed/stateSeed";
import { W, clearWorlds, seedWorlds } from "../seed/worldSeed";
import { rngOf } from "../world/fuzz/gen";
import { anyEdit, crossPair, newEntry, racePair, type Edit, type Look } from "../world/fuzz/gmEdits";
import { validSteps, type Sim } from "../world/fuzz/sim";
import { battleActs, walk, type Walked } from "../world/fuzz/tryDrive";
import { browserKit, restoreDb, snapshotDb, type Browser, type LOGIN, type Snap } from "./browser";
import { shiftTime } from "./fuzzWorld";
import { connect } from "./helpers";
import { memoryStore } from "./memStore";

/**
 * 무작위 조합 시험을 **GM 화면이 만들 수 있는 조합**으로(9단계 뒤 검토 · 28 문서 "더함(2026-12-30)"의 ④ · D11-review-9 2장).
 *
 * 씨앗마다: 기능 테스트 세계(연습실 셋 — 목록 열아홉 가지 · 장소 · 진입 150여 개)에 **진짜 저장 문**으로 무작위 저장을 이어 보내요
 * (세계 설정 · 목록 관리 · 장소와 지도 편집 · 블록 편집기 — 시스템 끄기 · 상태 끄기 · 스탯 빼기 · 쓰는 것 지우기 · 숨기기 · 덜 채움 · 분류의 쓰는 방식 바꾸기 …).
 * 문이 받아 준 것만 남으니 그 세계가 곧 "GM 화면이 만들 수 있는 조합"이에요. 저장이 몇 번 쌓일 때마다:
 *   ① 화면의 읽기 문이 모두 열리나(GM의 편집 화면 · 점검 · 참여자의 놀이 화면과 창 — 서버 오류 0)
 *   ② 그 세계의 자료로 진입을 하나씩 끝까지 눌러 봐요(tests/world/fuzz/tryDrive.ts — 오류 0 · 끝남 · 잠금 풀림 · 판의 모양)
 *   ③ 지운 것의 번호가 세계의 자료 어디에도 안 남았나(쓰는 곳 셈이 놓친 자리가 있으면 여기서 떨어져요)
 * 짝수 씨앗은 캐릭터가 없는 세계(준비 중처럼 — 스탯 · 상태 · 장비칸까지 바뀌어요) · 홀수 씨앗은 캐릭터가 있는 세계(진행 중 — 잠긴 칸은 문이 막아요).
 * 홀수 씨앗은 **노는 중에 저장**도 봐요: 참여자가 진짜 문으로 진입을 누르고 답하는 사이사이에 GM이 저장해요 — 서버 오류 0 · 그 흐름은 끝나거나 GM이 끝낼 수 있어야 해요.
 *
 * 빠른 판은 올릴 때마다 FAST개 · 긴 판: FUZZ_GM_N=200 npm run test:db -- tests/db/world-gm-fuzz.test.ts(`npm run test:fuzz`에도 들어 있어요)
 */
const FAST = 4;
const N = Number(process.env.FUZZ_GM_N ?? FAST);
const FROM = Number(process.env.FUZZ_SEED ?? 1);
const EDITS = Number(process.env.FUZZ_GM_EDITS ?? 12);

const sql = connect(8);
_setHashCostForTests(SEED_HASH_LOGN);
const { Browser } = browserKit(sql);
let snap: Snap;
let browsers = new Map<string, Browser>();
let seq = 0;
const key = () => `t-gmfz-${String(++seq).padStart(15, "0")}`;
async function as(who: keyof typeof LOGIN): Promise<Browser> {
  const had = browsers.get(who);
  if (had) return had;
  const b = new Browser();
  await b.signIn(who, false);
  browsers.set(who, b);
  return b;
}
type Ans = { ok?: boolean; error?: string; reason?: string; data?: unknown };
/** 이번 씨앗의 세계 · 그 세계의 방(기본 세트로 새로 만든 세계는 방이 없어요) */
let WORLD: string = W.guest;
let ROOM: string | null = R.open;

beforeAll(async () => {
  process.env.WORLD_LAB = "1";
  snap = await snapshotDb(sql);
  _setStorageForTests(memoryStore());
});
afterAll(async () => {
  delete process.env.WORLD_LAB;
  await clearWorlds(sql);
  await restoreDb(sql, snap);
  await sql.end();
});

/** 기능 테스트 세계 — 시험 자료 위에 연습실 셋(시스템 · 블록 · 장소) */
async function fresh(): Promise<void> {
  await restoreDb(sql, snap);
  browsers = new Map();
  await sql`update app.home_private set delegates = ${sql.json(delegatesOf("all"))}`;
  await sql`delete from app.rate_counters`;
  await seedWorlds(sql);
  await seedPlay(sql);
  await seedState(sql);
  const gm = await as("member1");
  for (const op of ["give", "blocks", "places"]) expect(((await gm.call("w_lab", R.open, op, null, key())).body as Ans).ok, op).toBe(true);
}

/** 문 하나 — 서버 오류면 떨어져요(그 밖의 거절은 답으로) */
async function ask(who: keyof typeof LOGIN, at: () => string, door: string, ...args: unknown[]): Promise<Ans> {
  const r = await (await as(who)).call(door, ...args);
  const body = r.body as Ans;
  if (r.status >= 500 || body.error === "server") throw new Error(`${at()} · ${who}의 ${door} — 서버 오류(${r.status}) ${JSON.stringify(body).slice(0, 300)}`);
  return body;
}
const data = <T,>(a: Ans, what: string): T => {
  expect(a.ok, `${what} ${JSON.stringify(a).slice(0, 300)}`).toBe(true);
  return a.data as T;
};

/** 지금 세계의 모습 — GM의 편집 화면이 받는 것 그대로 */
async function lookNow(at: () => string): Promise<Look> {
  const get = data<{ gm_side: Look["side"] }>(await ask("member1", at, "w_get", WORLD), "w_get");
  const lb = data<ListBase>(await ask("member1", at, "w_list_base", WORLD), "w_list_base");
  const pb = data<PlaceBase>(await ask("member1", at, "w_place_base", WORLD), "w_place_base");
  const bb = data<BlockBase>(await ask("member1", at, "w_block_base", WORLD), "w_block_base");
  const rows = (await sql`select id, kind, name, data, draft, hidden, rev, owner_char from app.w_list_items where world_id = ${WORLD} and kind <> 'skill' order by kind, ord, id`).map((r) => openOf(r as never));
  return { side: get.gm_side, rows, cfg: lb.lists as never, places: pb.places, map: pb.map as never, entries: bb.entries, flags: bb.flags };
}

/** 읽기 문이 모두 열리나 — GM의 화면 · 참여자의 놀이 화면과 창 */
async function readsOk(at: () => string, chars: boolean): Promise<void> {
  for (const d of ["w_get", "w_list_base", "w_place_base", "w_block_base", "w_tool_base", "w_tool_world", "w_tool_check", "w_items"]) await ask("member1", at, d, WORLD);
  await ask("member1", at, "w_play", WORLD);
  if (ROOM) await ask("member1", at, "w_entries", ROOM);
  await ask("member1", at, "w_places", WORLD, ROOM);
  if (!chars) return;
  await ask("member1", at, "w_tool_char", WORLD, P.one);
  await ask("co", at, "w_play", WORLD);
  await ask("co", at, "w_get", WORLD);
  await ask("co", at, "w_char_desk", WORLD);
  for (const d of ["w_entries", "w_act_view", "w_track"]) await ask("co", at, d, R.open);
  await ask("co", at, "w_places", WORLD, R.open);
  await ask("co", at, "w_dex", WORLD, P.one, false);
  await ask("member1", at, "w_dex", WORLD, null, true);
  for (const d of ["w_bag", "w_char_get"]) await ask("co", at, d, P.one);
  for (const d of ["w_quests", "w_growth", "w_base", "w_store", "w_craft", "w_farm", "w_letters", "w_bond", "w_pet", "w_radio"]) await ask("co", at, d, P.one, R.open);
}

async function tryBase(at: () => string): Promise<TryBase> {
  const t = data<TryBase>(await ask("member1", at, "w_try_base", WORLD), "w_try_base");
  for (let next = t.next; next !== null; ) {
    const more = data<Pick<TryBase, "list" | "next">>(await ask("member1", at, "w_try_more", WORLD, next), "w_try_more");
    t.list.push(...more.list);
    next = more.next;
  }
  return t;
}

/* ── 노는 중에 저장(홀수 씨앗) ── */

const OWNER: Record<string, keyof typeof LOGIN> = { [P.one]: "co", [P.two]: "co2" };
/** 그 방의 판을 진짜 싣는 함수로(잠그지 않고) */
async function boardOf(room: string): Promise<{ b: Board; kit: Kit; entries: Entry[] } | null> {
  return sql.begin(async (tx) => {
    const ctx = { tx, now: new Date(), viewer: { id: PERSON_ID.member1, role: "member", delegate: {} } } as unknown as DoorCtx;
    const r = await peekRoom(ctx, room);
    if (isFail(r)) return null;
    const x = await loadBoard(ctx, r, false);
    return { b: x.b, kit: x.l.w.kit as Kit, entries: x.entries };
  }) as Promise<{ b: Board; kit: Kit; entries: Entry[] } | null>;
}
/** 흐름이나 제한시간이 도는 방 */
const busyRooms = async (): Promise<string[]> => (await sql`select room_id from app.w_runs where world_id = ${WORLD} union select room_id from app.w_timers where world_id = ${WORLD}`).map((x) => x.room_id as string);
/** 참여자가 진입 하나를 눌러요 */
async function pressOne(at: () => string, r: ReturnType<typeof rngOf>): Promise<string | null> {
  const x = await boardOf(R.open);
  if (!x || !x.entries.length) return null;
  const e = r.pick(x.entries);
  const char = r.pick([P.one, P.two]);
  const res = await ask(OWNER[char]!, () => `${at()} · 〈${e.name}〉 누르기`, "w_press", R.open, e.id, char, x.b.day, key());
  return `${res.ok ? "▶" : "▷"} ${char}가 〈${e.name}〉 누름${res.ok ? "" : ` — ${res.reason ?? res.error}`}`;
}
/** 도는 것을 끝까지 — 사람의 답 · 시간 · (안 되면) GM이 끝내기. edit = 사이사이에 GM이 저장 */
async function driveAll(at: () => string, r: ReturnType<typeof rngOf>, edit: () => Promise<void>): Promise<number> {
  let n = 0;
  for (; n < 60; n++) {
    const rooms = await busyRooms();
    if (!rooms.length) break;
    const room = r.pick(rooms);
    const x = await boardOf(room);
    if (!x) throw new Error(`${at()} · 흐름이 도는 방 ${room}을 못 읽어요`);
    if (r.chance(0.2)) await edit();
    const here = () => `${at()} · 방 ${room} · ${x.b.run?.wait?.t ?? (x.b.timer ? "제한시간" : "-")}`;
    const w = x.b.run?.wait;
    const fake = { board: x.b, now: Date.now(), fightKit: () => x.kit, p: { item: "" } } as unknown as Sim;
    const acts: { char: string | null; block: string; act: Act }[] = !w ? []
      : w.t === "battle" && w.left === null && !w.spar ? battleActs(x.b, x.kit, r).map((a) => ({ ...a, block: w.block }))
      : validSteps(fake, r).flatMap((s) => (s.t === "req" && s.req.t === "answer" ? [{ char: s.req.char, block: s.req.block, act: s.req.act }] : []));
    const p = r.int(0, 99);
    if (acts.length && p < 75) {
      const a = r.pick(acts);
      await ask(a.char === null ? "member1" : (OWNER[a.char] ?? "member1"), here, "w_answer", room, a.block, a.act, a.char, key());
    } else if (p < 90) {
      await shiftTime(sql, 3 * 3_600_000);
      await ask("member1", here, "w_tick", room, key());
    } else {
      await ask("member1", here, "w_run_end", room, key());
      await ask("member1", here, "w_timer_stop", room, key());
    }
  }
  // 남은 것은 GM이 끝내요 — 끝낼 수는 있어야 해요
  for (const room of await busyRooms()) {
    await ask("member1", () => `${at()} · 방 ${room} 끝내기`, "w_run_end", room, key());
    await ask("member1", () => `${at()} · 방 ${room} 제한시간 멈추기`, "w_timer_stop", room, key());
  }
  const left = await busyRooms();
  if (left.length) throw new Error(`${at()} · GM의 [강제로 끝내기] · [제한시간 멈추기] 뒤에도 흐름이 남았어요(방 ${left.join(" · ")})`);
  return n;
}

/** 가방의 것 하나로 — 끼고 있으면 빼고 · 아니면 쓰거나 껴요(GM이 분류의 쓰는 방식 · 장비칸 · 효과를 바꾼 뒤에도 서버 오류가 없어야 해요) */
async function bagAct(at: () => string, r: ReturnType<typeof rngOf>, all = false): Promise<void> {
  const rows = await sql`select id, slot from app.w_inventory where character_id = ${P.one} order by ord, id`;
  for (const x of all ? rows : rows.length ? [r.pick(rows)] : []) {
    const here = () => `${at()} · 하나의 가방 줄 ${x.id as string}`;
    if (x.slot !== null) await ask("co", here, "w_item_unequip", R.open, P.one, x.id, key());
    else if (all || r.chance(0.5)) await ask("co", here, "w_item_equip", R.open, P.one, x.id, null, key());
    else await ask("co", here, "w_item_use", R.open, P.one, x.id, r.chance(0.5) ? [P.one] : [], key());
  }
}

/** 지운 것의 번호가 세계의 자료에 남았나 — 지난 대화 · 기록 · 번호표는 빼고(그것들은 옛 모습을 적어 둔 것) */
const PAST = ["w_messages", "w_message_gm", "w_gm_log", "w_recent_edits", "w_import_undo", "w_requests", "w_notes"];
async function leftOf(id: string): Promise<string[]> {
  const tables = (await sql`select c.relname as t from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'app' and c.relkind = 'r' and c.relname like 'w\\_%' order by 1`).map((x) => x.t as string).filter((t) => !PAST.includes(t));
  const out: string[] = [];
  for (const t of tables) {
    const [x] = await sql`select count(*)::int as n from ${sql(`app.${t}`)} x where position(${id} in x::text) > 0`;
    if (Number(x!.n)) out.push(`${t} × ${x!.n}`);
  }
  return out;
}

type Out = { saved: number; tried: number; walked: Walked[]; by: Record<string, number>; kinds: Record<string, [number, number]>; plays: number; began: number; mid: number; gone: number; pairs: number; purged: number };
async function one(seed: number): Promise<Out> {
  await fresh();
  WORLD = W.guest;
  ROOM = R.open;
  // 다섯에 하나는 **기본 세트로 새로 만든 세계**(GM이 실제로 시작하는 자리 — 예시 항목 스물넷 · 장소와 진입은 0)에서 시작해요
  const base = seed % 5 === 0;
  const chars = !base && seed % 2 === 1;
  if (base) {
    WORLD = data<{ id: string }>(await ask("member1", () => `씨앗 ${seed} · 기본 세트로 새 세계`, "w_create", { board: W.board, name: `기본 세트 ${seed}`, how: "base" }, key()), "w_create").id;
    ROOM = null;
  } else if (!chars) await sql`delete from app.w_characters where world_id = ${WORLD}`;
  const r = rngOf(seed * 7907 + 5);
  const done: string[] = [];
  const at = () => `씨앗 ${seed}(${base ? "기본 세트로 새로 만든 세계" : chars ? "캐릭터 있음" : "캐릭터 없음"}) · 저장 ${done.length}번째\n  ${done.join("\n  ")}\n `;
  const out: Out = { saved: 0, tried: 0, walked: [], by: {}, kinds: {}, plays: 0, began: 0, mid: 0, gone: 0, pairs: 0, purged: 0 };
  const check = async (i: number) => {
    await readsOk(at, chars);
    const t = await tryBase(at);
    try {
      out.walked.push(walk(t, rngOf(seed * 31 + i), seed, { entries: 40 }));
    } catch (e) {
      throw new Error(`${at()} · ${(e as Error).message}`);
    }
  };
  /** 저장 하나를 문에 — 답을 적고 · 지운 것이면 그 번호가 어디에도 안 남았는지 */
  const send = async (who0: "member1" | "member2", e: Edit): Promise<boolean> => {
    const who = base ? "member1" : who0; // 새로 만든 세계에는 공동 GM이 없어요 — 같은 사람의 두 기기로
    out.tried++;
    const res = await ask(who, () => `${at()} · ${e.what}`, e.door, WORLD, e.arg, key());
    const saved = res.ok === true && (res.data as { saved?: boolean } | undefined)?.saved !== false;
    const why = ((res.data as { problems?: { k: string; why: string }[] } | undefined)?.problems ?? []).slice(0, 3).map((x) => `${x.k} ${x.why}`).join(" / ");
    done.push(`${saved ? "○" : "×"} ${who === "member2" ? "(공동 GM) " : ""}${e.what}${saved ? "" : ` — ${res.error ?? (why || "겹침")}${res.reason ? `(${res.reason})` : ""}`}`);
    if (process.env.FUZZ_GM_WHY && !saved && /^새 /.test(e.what)) console.log(done[done.length - 1]);
    const kind = e.what.replace(/ 〈.*〉/, "").replace(/\(.*\)/, "").replace(/^목록 › \S+/, "목록 ›");
    const k = (out.kinds[kind] ??= [0, 0]);
    k[1]++;
    if (!saved) return false;
    k[0]++;
    out.saved++;
    out.by[e.door] = (out.by[e.door] ?? 0) + 1;
    return true;
  };
  const goneOk = async (e: Edit): Promise<void> => {
    if (!e.gone) return;
    out.gone++;
    const left = await leftOf(e.gone);
    if (left.length) throw new Error(`${at()} · 지운 것(${e.gone})의 번호가 남아 있어요 — ${left.join(" · ")}`);
  };
  /** GM의 저장 하나 — 받아 주면 true. 가끔은 같은 화면을 보던 두 GM이 **같은 순간에**(하나는 새로 쓰게 하고 하나는 그것을 지워요 · 아니면 아무 저장 둘) */
  const save = async (): Promise<boolean> => {
    const l = await lookNow(at);
    if (r.chance(0.15)) {
      const p = r.int(0, 9);
      const pair = p < 4 ? racePair(r, l) : p < 7 ? crossPair(r, l) : ([anyEdit(r, l, !chars), anyEdit(r, l, !chars)] as [Edit | null, Edit | null]);
      const [a, b] = pair ?? [null, null];
      if (a && b) {
        out.pairs++;
        const [x, y] = await Promise.all([send("member1", a), send("member2", b)]);
        if (x) await goneOk(a);
        if (y) await goneOk(b);
        return x || y;
      }
    }
    const e: Edit | null = anyEdit(r, l, !chars);
    if (!e) return false;
    const saved = await send("member1", e);
    if (saved) await goneOk(e);
    // 쓰는 곳이 있어서 못 지운 것 — GM이 하듯이 쓰는 곳부터 치우고 다시 지워요(셋에 하나)
    if (!saved && e.gone && r.chance(0.35)) return purge(e);
    return saved;
  };
  /** 쓰는 곳(진입 · 목록의 항목)을 차례로 지운 뒤 그것을 지워요 — 지워졌으면 번호가 어디에도 안 남아야 해요 */
  const purge = async (e: Edit): Promise<boolean> => {
    const id = e.gone!;
    for (let round = 0; round < 3; round++) {
      const l = await lookNow(at);
      const isFlag = l.flags.some((f) => f.id === id);
      const isPlace = l.places.some((p) => p.id === id);
      const uses = await ask("member1", at, isFlag ? "w_flag_uses" : isPlace ? "w_place_uses" : "w_list_uses", WORLD, id);
      const refs = ((uses.data as { refs?: { at: string; id: string }[] } | undefined)?.refs ?? []).filter((x) => x.id && x.id !== id);
      const here = isPlace ? l.entries.filter((x) => x.place === id).map((x) => ({ at: "entry", id: x.id })) : [];
      const cut = [...refs, ...here];
      if (!cut.length) break;
      const ents = l.entries.filter((x) => cut.some((c) => (c.at === "entry" || c.at === "move") && c.id === x.id));
      const rows = l.rows.filter((x) => cut.some((c) => c.at === "list" && c.id === x.id));
      if (ents.length) await send("member1", { door: "w_block_save", what: `(치우기) 진입 ${ents.length}개 지우기`, arg: { items: ents.map((x) => ({ ...x, del: true })) } });
      if (rows.length) await send("member1", { door: "w_list_save", what: `(치우기) 항목 ${rows.length}개 지우기`, arg: { items: rows.map((x) => ({ ...x, del: true })), cfg: {} } });
      if (!ents.length && !rows.length) break;
    }
    const l = await lookNow(at);
    const row = l.rows.find((x) => x.id === id);
    const place = l.places.find((x) => x.id === id);
    const again: Edit | null = row ? { door: "w_list_save", what: `(치운 뒤) 〈${row.n}〉 지우기`, arg: { items: [{ ...row, del: true }], cfg: {} }, gone: id }
      : place ? { door: "w_place_save", what: `(치운 뒤) 장소 〈${place.n}〉 지우기`, arg: { items: [{ ...place, del: true }] }, gone: id }
      : l.flags.some((f) => f.id === id) ? { door: "w_block_save", what: "(치운 뒤) 플래그 지우기", arg: { items: [], flags: { del: [id] } }, gone: id } : null;
    if (!again || !(await send("member1", again))) return false;
    out.purged++;
    await goneOk(again);
    return true;
  };
  await check(0);
  // 캐릭터가 있는 세계는 낄 수 있는 것을 다 낀 채로 시작해요(장비를 낀 사람이 있는 동안의 저장)
  if (chars) await bagAct(at, r, true);
  // 새로 만든 세계는 진입부터 몇 개(눌러 볼 것이 있게)
  if (base) for (let i = 0; i < 6; i++) await send("member1", newEntry(r, await lookNow(at), 9000 + i));
  for (let i = 1; i <= EDITS; i++) {
    const saved = await save();
    // 노는 중에 저장 — 누르고 · (기다리는 사이에) 저장하고 · 끝까지
    if (chars && i % 2 === 0) {
      const said = await pressOne(at, r);
      if (said) {
        done.push(said);
        out.plays++;
        const mid = async () => { out.mid += (await save()) ? 1 : 0; };
        if ((await busyRooms()).length) {
          out.began++;
          await mid();
        }
        const steps = await driveAll(at, r, mid);
        done.push(`  … ${steps}걸음 뒤 끝남`);
      }
      await bagAct(at, r);
    }
    if (saved && (i % 3 === 0 || i === EDITS)) await check(i);
  }
  await check(EDITS + 1);
  return out;
}

describe("무작위 조합 — GM 화면이 만들 수 있는 조합", () => {
  it(`씨앗 ${FROM} ~ ${FROM + N - 1}: 저장 문이 받아 준 세계는 화면이 열리고 · 진입이 오류 없이 끝나요`, async () => {
    const sum = { saved: 0, tried: 0, runs: 0, steps: 0, ends: 0, plays: 0, began: 0, mid: 0, gone: 0, pairs: 0, purged: 0, by: {} as Record<string, number>, kinds: {} as Record<string, [number, number]>, waits: {} as Record<string, number> };
    for (let seed = FROM; seed < FROM + N; seed++) {
      const got = await one(seed);
      sum.saved += got.saved;
      sum.tried += got.tried;
      sum.plays += got.plays;
      sum.began += got.began;
      sum.pairs += got.pairs;
      sum.purged += got.purged;
      for (const [k, [a, b]] of Object.entries(got.kinds)) { const x = (sum.kinds[k] ??= [0, 0]); x[0] += a; x[1] += b; }
      sum.mid += got.mid;
      sum.gone += got.gone;
      for (const [k, n] of Object.entries(got.by)) sum.by[k] = (sum.by[k] ?? 0) + n;
      for (const w of got.walked) {
        sum.runs += w.runs;
        sum.steps += w.steps;
        sum.ends += w.ends;
        for (const [k, n] of Object.entries(w.waits)) sum.waits[k] = (sum.waits[k] ?? 0) + n;
      }
    }
    console.log(`[GM 화면 조합] 씨앗 ${N}개 · 저장 ${sum.saved} / ${sum.tried}(${JSON.stringify(sum.by)}) · 눌러 본 진입 ${sum.runs} · 걸음 ${sum.steps} · GM이 끝낸 것 ${sum.ends} · 기다림 ${JSON.stringify(sum.waits)} · 지운 것 ${sum.gone}(쓰는 곳부터 치우고 ${sum.purged}) · 두 GM이 동시에 ${sum.pairs}쌍 · 진짜 문으로 누른 진입 ${sum.plays}(기다리게 된 것 ${sum.began}) · 그 사이의 저장 ${sum.mid}`);
    if (process.env.FUZZ_GM_KINDS) console.log(Object.entries(sum.kinds).sort().map(([k, [a, b]]) => `  ${k}: ${a} / ${b}`).join("\n"));
    // 얼마나 밟았나 — 씨앗이 넷은 돼야 따져요(기본 세트에서 시작한 세계 하나만 돌리면 눌러 볼 진입이 몇 없어요)
    if (N >= 4) {
      expect(sum.saved).toBeGreaterThan(N * 2);
      expect(sum.runs).toBeGreaterThan(N * 20);
    }
  }, 120_000 + N * 20_000);
});
