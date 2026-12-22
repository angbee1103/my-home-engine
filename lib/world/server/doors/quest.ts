import "server-only";
import type { Fail } from "@/lib/data/types";
import { NOT_FOUND, defineDoor, invalid, type DoorCtx } from "@/lib/server/door";
import { isIdLike } from "@/lib/server/ids";
import { gmSide, worldCan } from "../../can";
import { condCtx, emit, noRun, settle } from "../../engine/run";
import { tidyTimer } from "../../engine/flow";
import { mpcHere } from "../../engine/mpc";
import { finishQuest, giveQuest, namesOf, todayOf } from "../../engine/questBlock";
import { allMet, boardQuests, goalsNow, rowOf, rowWhy, setRow, startQuest, takeWhy, markPlace, teamOf } from "../../engine/quest";
import { areaOf } from "../../engine/questBlock";
import type { Sheet } from "../../engine/types";
import type { CharBody } from "../../keys";
import { QUEST } from "../../limits";
import type { QuestDef } from "../../quests";
import { QT } from "../../textQuest";
import type { QuestBoardView, QuestDone, QuestsView } from "../../types";
import { done, isFail, onceDoor, peekWorld, stop, type Raw } from "../common";
import { loadBoard, lockRun, questFx, saveBoard, type Loaded2 } from "../board";
import { placesById } from "../places";
import { boardsHere, faceCtx, invitesOf, questFace, questIds, windowFaces, type FaceCtx } from "../questView";
import { peekRoom, type RoomLock } from "../rooms";
import { matesOf } from "../team";
import { loadSheets } from "../sheet";
import { opensWorldPlace, worldUnlocks } from "../unlock";
import { cardHere } from "./mpc";
import { myChar } from "./bag";

/**
 * 퀘스트 · 게시판의 문(W6-② · 기획서 E장 · 9장 · D11 7장 10번 · D11-W6-2 4장 ~ 6장).
 *
 * - 무엇을(퀘스트 번호) · 누구로(내 캐릭터)만 받아요. 진행도 · 받는 조건 · 주는 곳인지는 늘 서버가 DB의 것으로 셈해요(Y94 · Y95 · P16).
 * - 받기 = 이 방에서 열린 창(MPC 카드 · 게시판 카드)이 있고 주는 곳이 지금 여기일 때만. 조건이 안 맞는 퀘스트 = 없는 퀘스트와 같은 답(Y93).
 * - 완료 = 완수 조건을 다 채우고 주는 곳에서(블록이 준 것은 어느 방에서나 — 2장 ②). 보상 한 번은 캐릭터 잠금 아래에서 상태를 다시 봐서 지켜요(R29).
 * - 받음 · 완료 카드는 방 모두 · 초대 · 포기의 줄은 그 사람(들)과 GM 쪽에게만(Y100). 턴 · 행동 횟수를 안 써요. 다른 방의 진행에 묶인 캐릭터는 막혀요.
 */

/** 퀘스트창 — 그 캐릭터의 주인 · GM 쪽만(가방과 같은 자격 — P5-quest). room = 지금 보는 방(그 캐릭터가 든 방이면 진행도 · 완료를 그 방 기준으로) */
export const w_quests = defineDoor<{ char: unknown; room: unknown }, QuestsView>({
  name: "w_quests",
  mode: "read",
  open: "signed_in",
  // 퀘스트 표는 아무도 직접 못 읽는 표라 서버 그대로 읽고, 그 캐릭터 몫의 겉만 골라 줘요(P5 · Y93)
  reads: "server",
  input: (args) => ({ ok: true, value: { char: args[0], room: args[1] ?? null } }),
  run: async (ctx, { char, room }) => {
    const { tx, viewer: v, now } = ctx;
    const [c] = isIdLike(char) ? ((await tx`select id, name, world_id, owner_id from app.w_characters where id = ${char} and state = 'ok'`) as unknown as Raw[]) : [];
    const w = await peekWorld(ctx, c?.world_id ?? null);
    if (isFail(w)) return w;
    if (!c) return NOT_FOUND;
    const id = c.id as string;
    const own = v.id !== null && c.owner_id === v.id;
    if (worldCan(v, "bag.see", { ...w.t, own }).result !== "ok") return NOT_FOUND;
    const r = isIdLike(room) ? await peekRoom(ctx, room, w) : null;
    const at = r && !isFail(r) && r.w.id === w.id ? r : null;
    const inRoom = at?.chars.find((x) => x.id === id);
    const base = { char: { id, name: c.name as string } };
    let s: Sheet | undefined;
    let fx: FaceCtx;
    if (at && inRoom) {
      const x = await loadBoard(ctx, at, false);
      if (!x.b.sys.quest) return stop("quest_off");
      s = x.b.sheets.get(id);
      fx = faceCtx(x, await boardsHere(tx, at.id, at.place), own ? await waiting(ctx, w.id, id) : undefined);
    } else {
      // 이 방에 없는 캐릭터 — 보기만. 플래그 조건은 세계 · 그 캐릭터 것까지(방의 플래그는 그 방에서 봐요)
      const mates = await matesOf(tx, w.id, [id]);
      const all = [id, ...mates.map((m) => m.id)];
      const l = await loadSheets(tx, w.id, all, now);
      if (!l.w.sys.quest) return stop("quest_off");
      s = l.now.get(id);
      const qs = Object.keys(s?.quests ?? {}).flatMap((q) => l.w.kit.quest?.(q) ?? []);
      const flags = qs.flatMap((q) => q.goals.filter((g) => g.k === "flag").map((g) => g.x));
      const [places, on] = await Promise.all([
        placesById(tx, w.id, qs.flatMap((q) => q.goals.filter((g) => g.k === "place").map((g) => g.x))),
        flags.length ? tx`select flag_id, character_id from app.w_flag_values where world_id = ${w.id} and flag_id = any(${flags}) and room_id is null and (character_id is null or character_id = any(${all}::text[]))` : Promise.resolve([]),
      ]);
      const lit = new Set((on as unknown as Raw[]).map((f) => `${f.flag_id}@${f.character_id ?? ""}`));
      fx = { kit: l.w.kit, coin: l.w.lists.coin, names: namesOf(places, l.w.kit), goal: { flagOn: (f, c) => lit.has(`${f}@`) || lit.has(`${f}@${c}`), place: null, area: null }, here: () => false, all: () => l.now.values() };
    }
    const quests = Object.keys(s?.quests ?? {}).flatMap((q) => {
      const d = fx.kit.quest?.(q);
      const st = s!.quests![q]!.st;
      return d && (st === "got" || st === "done") ? [{ f: questFace(d, s!, fx), at: s!.quests![q]!.at }] : [];
    });
    const can = !!at && !!inRoom && own && worldCan(v, "quest.act", { ...w.t, done: at.done, own, in_room: true, body: inRoom.body as CharBody }).result === "ok";
    return done({
      ...base, can,
      // 최근에 받은 것부터
      quests: quests.sort((a, b) => b.at - a.at || (a.f.id < b.f.id ? -1 : 1)).map((x) => x.f),
      invs: invitesOf(s, fx.kit).map(({ q, from }) => { const f = questFace(q, null, fx); return { id: q.id, n: f.n, d: f.d, from, rew: f.rew }; }),
    });
  },
});
/** 내가 보낸 초대 가운데 답을 기다리는 것(퀘스트 → 받은 캐릭터의 이름) */
async function waiting(ctx: DoorCtx, world: string, char: string): Promise<Map<string, string[]>> {
  const rows = (await ctx.tx`
    select q.quest_id, c.name from app.w_quests q join app.w_characters c on c.id = q.character_id
     where q.world_id = ${world} and q.inv ->> 'from' = ${char} order by c.name, c.id`) as unknown as Raw[];
  const out = new Map<string, string[]>();
  for (const r of rows) out.set(r.quest_id as string, [...(out.get(r.quest_id as string) ?? []), r.name as string]);
  return out;
}

/** 게시판 창 — 이 방에 그 게시판 카드가 있고 방이 그 장소에 있을 때만. char = 고른 내 캐릭터(비우면 첫 캐릭터 · 캐릭터가 없는 GM 쪽은 보기만) */
export const w_board = defineDoor<{ room: unknown; board: unknown; char: unknown }, QuestBoardView>({
  name: "w_board",
  mode: "read",
  open: "signed_in",
  reads: "server",
  input: (args) => ({ ok: true, value: { room: args[0], board: args[1], char: args[2] ?? null } }),
  run: async (ctx, { room, board, char }) => {
    const { tx, viewer: v, now } = ctx;
    const r = await peekRoom(ctx, room);
    if (isFail(r)) return r;
    const mine = r.chars.filter((c) => v.id !== null && c.owner === v.id && c.body !== "dead").map((c) => ({ id: c.id, name: c.name }));
    const gm = gmSide(r.w.t.seat) && worldCan(v, "world.config", r.w.t).result === "ok";
    if (!mine.length && !gm) return NOT_FOUND;
    const open = await boardsHere(tx, r.id, r.place);
    if (typeof board !== "string" || !open.has(board)) return stop("board_gone");
    const x = await loadBoard(ctx, r, false, { items: await questIds(tx, r.w.id, "board", board) });
    if (!x.b.sys.quest) return stop("quest_off");
    const kit = x.l.w.kit;
    const b = kit.board?.(board);
    if (!b) return stop("board_gone");
    const me = mine.find((c) => c.id === char)?.id ?? mine[0]?.id ?? null;
    const all = await boardList(ctx, x, board);
    const can = me !== null && worldCan(v, "quest.act", { ...r.w.t, done: r.done, own: true, in_room: true, body: "ok" }).result === "ok";
    return done({ id: b.id, name: b.n, rand: b.m === "rand" ? b.h : null, chars: mine, me, quests: windowFaces(all, boardQuests(b, all, now.getTime()), me, x, faceCtx(x, open)), can });
  },
});
/** 판에 실은, 그 게시판의 퀘스트(차례 그대로) */
async function boardList(ctx: DoorCtx, x: Loaded2, board: string): Promise<QuestDef[]> {
  return (await questIds(ctx.tx, x.r.w.id, "board", board)).flatMap((id) => x.l.w.kit.quest?.(id) ?? []);
}

type In = { room: unknown; char: unknown; quest: unknown; key: unknown };
type Work = { q: QuestDef; x: Loaded2; me: string; s: Sheet; boards: Set<string> };
/** 쓰기 문의 겉: 번호표 → 방 잠금 → 내 캐릭터인가 → 캐릭터 잠금 · 판 싣기 → 볼 때 계산(밀린 것만 했으면 settled) → 묶임 → 일 → 적기 */
function questDoor(ctx: DoorCtx, name: string, input: In, work: (w: Work) => Promise<Fail | null>, o: { fx?: boolean } = {}) {
  return onceDoor<QuestDone>(ctx, name, input.key, async () => {
    const { tx } = ctx;
    if (!isIdLike(input.room)) return NOT_FOUND;
    if (!isIdLike(input.quest)) return stop("quest_gone");
    const quest = input.quest as string;
    // 보상이 세계 범위 해금 플래그를 켜면 그 순간 열린 방 모두에 알림 줄 — 방을 모두 먼저 잠가요(블록과 같은 규칙)
    const notice = o.fx === true && (await opensAll(ctx, input.room as string, quest));
    const r = await lockRun(ctx, input.room as string, notice);
    if (isFail(r)) return r;
    if (o.fx && !notice && (await opensAll(ctx, r.id, quest))) return stop("late");
    const me = await myChar(ctx, r, input.char, "quest.act");
    if (isFail(me)) return me;
    const x = await loadBoard(ctx, r, true, { items: await itemsFor(ctx, r, quest) });
    const kit = x.l.w.kit;
    if (settle(x.b, kit)) {
      tidyTimer(x.b, kit);
      const bad = await saveBoard(ctx, x);
      return bad ?? done({ settled: true });
    }
    if (!x.b.sys.quest) return stop("quest_off");
    const c = x.b.chars.find((y) => y.id === me.id);
    const s = x.b.sheets.get(me.id);
    if (!c?.alive || !s) return stop("char_dead");
    if (c.busy) return stop("char_busy");
    const q = kit.quest?.(quest);
    if (!q) return stop("quest_gone");
    const bad = await work({ q, x, me: me.id, s, boards: await boardsHere(tx, r.id, r.place) });
    if (bad) return bad;
    tidyTimer(x.b, kit);
    return (await saveBoard(ctx, x)) ?? done({ settled: false });
  });
}
async function opensAll(ctx: DoorCtx, room: string, quest: string): Promise<boolean> {
  const fx = await questFx(ctx.tx, [quest]);
  if (!fx.length || !(fx[0]!.v as { list: unknown[] }).list.length) return false;
  const [w] = (await ctx.tx`select world_id from app.w_rooms where id = ${room}`) as unknown as Raw[];
  return !!w && opensWorldPlace(fx, await worldUnlocks(ctx.tx, w.world_id as string));
}
/** 판에 더 실을 것 — 그 퀘스트 · 게시판 퀘스트면 그 게시판의 것 모두(무작위로 뜨는 것을 셈하려고) */
async function itemsFor(ctx: DoorCtx, r: RoomLock, quest: string): Promise<string[]> {
  const [row] = (await ctx.tx`select data ->> 'from' as f, data ->> 'board' as b from app.w_list_items where id = ${quest} and world_id = ${r.w.id} and kind = 'quest'`) as unknown as Raw[];
  return row?.f === "board" && row.b ? [quest, ...(await questIds(ctx.tx, r.w.id, "board", row.b as string))] : [quest];
}
const io = { mode: "write" as const, open: "signed_in" as const };
const input3 = (args: unknown[]) => ({ ok: true as const, value: { room: args[0], char: args[1], quest: args[2], key: args[3] } });
const say = (x: Loaded2, text: string, to: string[]) => emit(x.b, x.l.w.kit, { room: x.b.room, kind: "sys", scope: "chars", to, by: null, name: "", text });

/** 받기 — MPC 창 · 게시판 창에서 */
export const w_quest_take = defineDoor<In, QuestDone>({
  ...io,
  name: "w_quest_take",
  input: input3,
  run: (ctx, input) =>
    questDoor(ctx, "w_quest_take", input, async ({ q, x, me, s, boards }) => {
      const { b } = x;
      const kit = x.l.w.kit;
      // 이 방에서 그 퀘스트가 걸린 창이 열려 있고 주는 곳이 지금 여기인가 — 아니면 없는 퀘스트와 같은 답(Y94)
      if (q.from === "block") return stop("quest_gone");
      if (q.from === "mpc") {
        const m = kit.mpc?.(q.mpc);
        if (!m?.cQuest || !(await cardHere(ctx.tx, x.r.id, m.id)) || !mpcHere(m, condCtx(b, kit, null))) return stop("quest_gone");
      } else {
        const d = kit.board?.(q.board);
        if (!d || !boards.has(d.id) || !boardQuests(d, await boardList(ctx, x, d.id), ctx.now.getTime()).some((y) => y.id === q.id)) return stop("quest_gone");
      }
      const why = takeWhy(q, s, condCtx(b, kit, me), todayOf(b, kit));
      if (why) return stop(why);
      giveQuest(b, kit, q, [me]);
      return null;
    }),
});

/** 완료하기 — 완수 조건을 다 채우고(같이 하는 사람의 것을 합쳐서 — D11-W6-2 11장), 주는 곳에서(블록이 준 것은 어느 방에서나). 한 명이 누르면 같이 하는 사람 모두 끝나요 */
export const w_quest_done = defineDoor<In, QuestDone>({
  ...io,
  name: "w_quest_done",
  input: input3,
  run: (ctx, input) =>
    questDoor(ctx, "w_quest_done", input, async ({ q, x, me, s, boards }) => {
      const kit = x.l.w.kit;
      if (rowOf(s, q.id).st !== "got") return stop("quest_none");
      const fx = faceCtx(x, boards);
      const team = teamOf(x.b.sheets.values(), q.id, s);
      // 잠그는 사이에 누가 막 들어왔으면 한 번 더(그 사람을 빠뜨린 채 끝내지 않게)
      if ((await matesOf(ctx.tx, x.r.w.id, x.b.chars.map((c) => c.id))).some((m) => !x.b.sheets.has(m.id))) return stop("late");
      if (!allMet(goalsNow(q, s, fx.goal, team))) return stop("quest_short");
      if (!fx.here(q)) return stop("quest_away");
      finishQuest(x.b, kit, noRun(q.n, me, kit.now), "", q, [me]);
      return null;
    }, { fx: true }),
});

/** 포기 — 나만 빠져요(같이 하던 사람은 그대로). 진행이 사라지고 물건 잠금이 풀려요. 다시 받기는 퀘스트의 칸(retake)을 따라요 */
export const w_quest_quit = defineDoor<In, QuestDone>({
  ...io,
  name: "w_quest_quit",
  input: input3,
  run: (ctx, input) =>
    questDoor(ctx, "w_quest_quit", input, async ({ q, x, me, s }) => {
      const r = rowOf(s, q.id);
      if (r.st !== "got") return stop("quest_none");
      x.b.sheets.set(me, setRow(s, q.id, { ...r, st: "quit", prog: [], team: "" }));
      say(x, QT.line.quit(s.name, q.n), [me]);
      return null;
    }),
});

/** 초대받을 수 있나 — 아직 안 받았거나(한 번짜리를 끝냄 · 오늘 이미 함은 안 됨), 혼자 하고 있거나 */
function canJoin(x: Loaded2, q: QuestDef, t: Sheet, today: string): boolean {
  const r = rowOf(t, q.id);
  return r.st === "got" ? teamOf(x.b.sheets.values(), q.id, t).length === 1 : !rowWhy(q, r, today);
}

/** 초대 — 같은 방의 살아 있는 다른 캐릭터에게(여럿 한꺼번에). 하나라도 안 되면 아무에게도 안 보내요(Y97) */
export const w_quest_invite = defineDoor<In & { to: string[] }, QuestDone>({
  ...io,
  name: "w_quest_invite",
  input: (args) => {
    const to = args[3];
    if (!Array.isArray(to) || !to.length || to.length > QUEST.invite || !to.every(isIdLike) || new Set(to).size !== to.length) return { ok: false, fail: invalid("to") };
    return { ok: true, value: { room: args[0], char: args[1], quest: args[2], to: to as string[], key: args[4] } };
  },
  run: (ctx, input) =>
    questDoor(ctx, "w_quest_invite", input, async ({ q, x, me, s }) => {
      const { b } = x;
      const r = rowOf(s, q.id);
      if (r.st !== "got") return stop("quest_none");
      if (!q.invite || q.hidden || r.via === "invite") return stop("invite_off");
      const today = todayOf(b, x.l.w.kit);
      for (const id of input.to) {
        const t = b.sheets.get(id);
        const c = b.chars.find((y) => y.id === id);
        // 끝낸 사람 · 이미 누구와 같이 하는 사람 · 이미 초대가 와 있는 사람 — 까닭은 안 알려 줘요(남의 퀘스트라서 — P5-quest).
        // 혼자 받아서 하고 있는 사람은 초대할 수 있어요(수락하면 하던 것을 이어서 같이 — D11-W6-2 11장)
        if (id === me || !c?.alive || c.owner === null || !t || rowOf(t, q.id).inv || !canJoin(x, q, t, today)) return stop("invite_no");
      }
      // 보낸 사람에게 팀 표시 — 있으면 그대로(같은 팀에 더 부르기)
      const team = r.team || x.l.w.kit.id();
      if (!r.team) b.sheets.set(me, setRow(s, q.id, { ...r, team }));
      for (const id of input.to) {
        const t = b.sheets.get(id)!;
        b.sheets.set(id, setRow(t, q.id, { ...rowOf(t, q.id), inv: { from: me, n: s.name, team } }));
      }
      const names = input.to.map((id) => b.sheets.get(id)!.name);
      // 초대한 사람과 받은 사람마다 따로 한 줄 — 여럿에게 보내도 누가 또 초대받았는지는 서로 모르게(초대는 두 사람에게만)
      for (const [i, id] of input.to.entries()) say(x, QT.line.invite(s.name, [names[i]!], q.n), [me, id]);
      return null;
    }),
});

/** 초대에 답하기 — 받은 캐릭터의 주인만. 수락하면 받는 조건을 안 보고 받아서 보낸 사람과 같이 해요(6장 4번 · 11장). 혼자 하던 것이면 채운 것을 그대로 가지고 들어가요 */
export const w_quest_answer = defineDoor<In & { ok: boolean }, QuestDone>({
  ...io,
  name: "w_quest_answer",
  input: (args) => (typeof args[3] === "boolean" ? { ok: true, value: { room: args[0], char: args[1], quest: args[2], ok: args[3], key: args[4] } } : { ok: false, fail: invalid("ok") }),
  run: (ctx, input) =>
    questDoor(ctx, "w_quest_answer", input, async ({ q, x, me, s }) => {
      const { b } = x;
      const kit = x.l.w.kit;
      const r = rowOf(s, q.id);
      if (!r.inv) return stop("invite_gone");
      const to = [me, r.inv.from];
      if (input.ok) {
        if (q.hidden || !q.goals.length) return stop("invite_gone");
        const why = r.st === "got" ? null : rowWhy(q, r, todayOf(b, kit));
        if (why) return stop(why);
        // 그사이 다른 사람과 같이 하게 됐으면 두 팀에 들 수 없어요
        if (!canJoin(x, q, s, todayOf(b, kit))) return stop("invite_gone");
        // 부른 쪽이 그사이 모두 끝냈거나 포기했으면 혼자 해요
        const team = r.inv.team && (await ctx.tx`select 1 from app.w_quests where world_id = ${x.r.w.id} and quest_id = ${q.id} and team = ${r.inv.team} and st = 'got' limit 1`).length ? r.inv.team : "";
        if (r.st === "got") b.sheets.set(me, setRow(s, q.id, { ...r, inv: null, team }));
        else b.sheets.set(me, markPlace(startQuest(s, q, "invite", kit.now, team), kit, b.place, areaOf(b)));
      } else b.sheets.set(me, setRow(s, q.id, { ...r, inv: null }));
      say(x, input.ok ? QT.line.yes(s.name, q.n) : QT.line.no(s.name, q.n), to);
      return null;
    }),
});
