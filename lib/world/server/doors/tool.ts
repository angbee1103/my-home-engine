import "server-only";
import { FORBIDDEN, NOT_FOUND, defineDoor, invalid, type DoorCtx } from "@/lib/server/door";
import { isIdLike, newId } from "@/lib/server/ids";
import { addNotes } from "@/lib/server/notify/make";
import { queuePush } from "@/lib/server/push/send";
import { faceOf } from "../../bag";
import { worldCan } from "../../can";
import { dayLine, tzFit, tzLine, tzName } from "../../day";
import { fixBattle } from "../../engine/battle";
import { bodyStep } from "../../engine/body";
import { die } from "../../engine/death";
import { setTimer } from "../../engine/flow";
import type { Sheet } from "../../engine/types";
import { FLOW, TOOL } from "../../limits";
import { cutText } from "../../text-clean";
import { AT } from "../../textAil";
import { ACT_NAME } from "../../textTime";
import { TL } from "../../textTool";
import { applyMany, applyPut, inOrder, valsOf } from "../../tool/apply";
import { CHAR_TOOLS, inFight, keyOf, none, readTool, type ToolBase, type ToolChar, type ToolFix, type ToolLine, type ToolPut, type ToolSave, type ToolSaved, type ToolVal, type ToolWhy, type ToolWorld } from "../../tool/form";
import { sayMany, sayPut } from "../../tool/say";
import type { RunDone } from "../../types";
import { fallIn } from "../battle";
import { saveFlags } from "../board";
import { done, isFail, lockWorld, onceDoor, refuse, stop, type Raw, type WorldLine } from "../common";
import { openByFlag } from "../dex";
import { noteFlow } from "../flowNotes";
import { gmLog } from "../gmLog";
import { applyKicks, noteLocked } from "../kick";
import { arriveBy, ringDue } from "../letters";
import { addLine, sysLine } from "../lines";
import { petNews, tickWorld } from "../lively";
import { sendCharNews, sendFaces, sendRoomNews } from "../live";
import { lockInOrder } from "../once";
import { againLater, deathRooms } from "../regroup";
import type { RoomLock } from "../rooms";
import { loadSheets, saveSheets } from "../sheet";
import { charRows, fightRows, inBattleOf, marksNow, openRooms, roomsNow, toolBase, toolChar, toolLines, toolWorld } from "../tool";
import { unlockLines } from "../unlock";
import { gmPeek } from "./lists";
import { failOf, logged, withBoard } from "./run";

/**
 * GM 도구(W9-⑤ · 시안 11-7 · D11 11장 · D11-W9-5) — **모든 문이 그 세계의 GM · 공동 GM만**(Y208). 참여자에게는 도구가 통째로 "없는 것처럼"이에요.
 *
 * - 바꿀 것을 모았다가 한 번에: **전부 되거나 전부 안 돼요.** 화면이 본 값(was)이 그사이 바뀌었으면 아무것도 적용하지 않고 지금 값을 돌려줘요(R62 · R63).
 * - 세계 줄을 잠가요(나눠 쥐는 놀이의 문이 모두 기다려요) → 방(번호 차례) → 캐릭터. 그래서 읽은 값과 적는 값 사이에 아무도 못 끼어들어요.
 * - 고친 값에는 놀 때와 같은 규칙이 걸려요(체력 0 = 사망이나 변이 …). 전투 · 대련 중인 캐릭터의 상태 · 스탯 · 몸 상태는 그 전투를 멈춰야 돼요(Y211).
 * - 아이템을 빼는 길은 없어요(확정 2026-12-03 · Y14).
 * - 주인에게는 바뀐 값만(알림 + 그 캐릭터의 방에 주인과 GM에게만 보이는 한 줄 — 확정 2027-01-01). 까닭 · 누가 · 플래그 이름은 안 가요(Y210).
 */
type Id = { id: unknown };
const idOf = (args: readonly unknown[]) => ({ ok: true as const, value: { id: args[0] } });

export const w_tool_base = defineDoor<Id, ToolBase>({
  name: "w_tool_base", mode: "read", reads: "server", open: "signed_in", input: idOf,
  run: async (ctx, { id }) => {
    const w = await gmPeek(ctx, id);
    return isFail(w) ? w : done(await toolBase(ctx.tx, w.id, ctx.now));
  },
});
/** 캐릭터 한 명의 지금 값 */
export const w_tool_char = defineDoor<Id & { char: string }, ToolChar>({
  name: "w_tool_char", mode: "read", reads: "server", open: "signed_in",
  input: (args) => (isIdLike(args[1]) ? { ok: true, value: { id: args[0], char: args[1] } } : { ok: false, fail: invalid("char") }),
  run: async (ctx, { id, char }) => {
    const w = await gmPeek(ctx, id);
    if (isFail(w)) return w;
    const c = w.status === "prep" ? null : await toolChar(ctx.tx, w.id, char, ctx.now);
    return c ? done(c) : NOT_FOUND;
  },
});
/** 한꺼번에 주기의 미리보기 */
export const w_tool_lines = defineDoor<Id, ToolLine[]>({
  name: "w_tool_lines", mode: "read", reads: "server", open: "signed_in", input: idOf,
  run: async (ctx, { id }) => {
    const w = await gmPeek(ctx, id);
    return isFail(w) ? w : done(w.status === "prep" ? [] : await toolLines(ctx.tx, w.id, ctx.now));
  },
});
export const w_tool_world = defineDoor<Id, ToolWorld>({
  name: "w_tool_world", mode: "read", reads: "server", open: "signed_in", input: idOf,
  run: async (ctx, { id }) => {
    const w = await gmPeek(ctx, id);
    return isFail(w) ? w : done(await toolWorld(ctx.tx, w.id, ctx.now));
  },
});

/* ── 적용 ── */

type Room = { id: string; n: string; tz: number; chars: string[] };
const isChar = (k: ToolPut["k"]): boolean => (CHAR_TOOLS as readonly string[]).includes(k);

export const w_tool_save = defineDoor<{ id: unknown; save: ToolSave; key: unknown }, ToolSaved>({
  name: "w_tool_save",
  mode: "write",
  open: "signed_in",
  input: (args) => {
    const save = readTool(args[1]);
    return save ? { ok: true, value: { id: args[0], save, key: args[2] } } : { ok: false, fail: invalid("puts") };
  },
  run: (ctx, input) =>
    onceDoor<ToolSaved>(ctx, "w_tool_save", input.key, async () => {
      const w = await lockWorld(ctx, input.id);
      if (isFail(w)) return w;
      const a = worldCan(ctx.viewer, "gm.tool", w.t);
      return a.result !== "ok" ? (a.result === "hidden" ? FORBIDDEN : refuse(a)) : apply(ctx, w, input.save);
    }),
});

async function apply(ctx: DoorCtx, w: WorldLine, { puts, many, why, tell }: ToolSave) {
  const { tx, now, viewer: v } = ctx;
  const world = w.id;
  // ① 누구와 어느 방 — 이 세계의 것만(Y209). 받을 사람 가운데 그사이 나간 사람은 아래에서 빠져요
  const [people, rooms] = [await charRows(tx, world), (await openRooms(tx, world)) as Room[]];
  const person = new Map(people.map((c) => [c.id, c]));
  const room = new Map(rooms.map((r) => [r.id, r]));
  const roomPut = (p: ToolPut) => p.k === "tz" || (p.at !== "" && !isChar(p.k) && room.has(p.at));
  for (const p of puts) if (p.at !== "" && !person.has(p.at) && !(room.has(p.at) && !isChar(p.k))) return invalid("at");
  if (many.some((m) => m.chars.some((c) => !person.has(c)) || (m.room && !room.has(m.room)))) return invalid("chars");
  const scopes = new Map(((await tx`select id, name, scope from app.w_flag_defs where world_id = ${world} and id = any(${puts.filter((p) => p.k === "flag").map((p) => p.x)}::text[])`) as unknown as Raw[]).map((r) => [r.id as string, r]));
  for (const p of puts) if (p.k === "flag" && scopes.get(p.x)?.scope !== (p.at === "" ? "world" : roomPut(p) ? "room" : "char")) return invalid("flag");
  const bonds = puts.filter((p) => p.k === "bond").map((p) => p.x);
  if (bonds.some((id) => !person.has(id))) return invalid("bond");
  const ids = [...new Set([...puts.filter((p) => person.has(p.at)).map((p) => p.at), ...bonds, ...many.flatMap((m) => m.chars)])].sort();

  // ② 잠그기 — 세계(이미) → 방 → 캐릭터. 세계 전체에 줄이 가는 일(일차 · 세계 플래그)이면 열린 방 모두
  const wide = puts.some((p) => p.k === "day" || (p.k === "flag" && p.at === ""));
  const near = rooms.filter((r) => wide || puts.some((p) => p.at === r.id) || r.chars.some((c) => ids.includes(c))).map((r) => r.id);
  const got = await lockInOrder(tx, { rooms: near, chars: ids });
  noteLocked(ctx, got.rooms);

  // ③ 화면이 본 값과 지금 값 — 하나라도 다르면 아무것도 안 해요
  const extra = [...puts.flatMap((p) => (p.k === "item" || p.k === "quest" ? [p.x] : p.k === "petk" && p.to ? [p.to as string] : [])), ...many.flatMap((m) => (m.what === "item" ? [m.x] : []))];
  let l = await loadSheets(tx, world, ids, now, extra);
  const marks = await marksNow(tx, world, { chars: ids, rooms: rooms.map((r) => r.id) });
  const [ws] = (await tx`select day from app.w_world_state where world_id = ${world}`) as unknown as Raw[];
  const day0 = Number(ws?.day ?? 1);
  const { dayRules } = l.w;
  const vals: Record<string, ToolVal> = { ...marks, ...Object.assign({}, ...[...l.now.values()].map((s) => valsOf(s, l.w.kit))), [keyOf({ k: "day", at: "", x: "" })]: day0, ...Object.fromEntries(rooms.map((r) => [keyOf({ k: "tz", at: r.id, x: "" }), tzFit(dayRules, r.tz)])) };
  const moved = puts.flatMap((p) => {
    const nowV = p.k === "item" ? 0 : (vals[keyOf(p)] ?? none(p.k));
    return nowV === p.was ? [] : [{ key: keyOf(p), now: nowV }];
  });
  if (moved.length) return done<ToolSaved>({ saved: false, moved, stuck: [] });

  // ④ 못 하는 것 — 전투 중인 캐릭터 · 없는 시간대 …
  const stuck: { key: string; why: ToolWhy }[] = [];
  const no = (p: ToolPut, x: ToolWhy | null) => void (x && stuck.push({ key: keyOf(p), why: x }));
  const fights = await fightRows(tx, world);
  const busy = new Set(fights.filter((f) => f.w.left === null).flatMap(inBattleOf));
  for (const p of puts) {
    if (inFight(p.k) && busy.has(p.at)) no(p, "battle");
    if (p.k === "tz" && (!dayRules.tzOn || (p.to as number) >= dayRules.tzN.length)) no(p, "range");
  }
  // 한 번 걸어 봐요(적지 않아요) — 가방 가득 · 범위 밖 · 없어진 것이 있으면 아무것도 하기 전에 까닭을 돌려줘요
  const mine = inOrder(puts.filter((x) => isChar(x.k)));
  const dry = new Map<string, Sheet>(l.now);
  if (!stuck.length) for (const p of mine) no(p, applyPut(dry, p, l.w.kit));
  if (stuck.length) return done<ToolSaved>({ saved: false, moved: [], stuck });

  // ⑤ 일차를 먼저 — 넘어간 만큼의 일(횟수 · 게이지 · 배고픔)이 그 뒤에 적은 값보다 앞서게
  const dayPut = puts.find((p) => p.k === "day");
  if (dayPut) {
    await jumpDay(ctx, w, rooms, day0, dayPut.to as number, dayRules);
    l = await loadSheets(tx, world, ids, now, extra);
  }
  const { kit, rules } = l.w;
  const after = new Map<string, Sheet>(l.now);
  for (const p of mine) if (applyPut(after, p, kit)) return stop("late"); // 일차를 넘긴 사이에 안 되게 된 것 — 일차까지 통째로 없던 일
  const skips = many.map((m) => applyMany(after, m, kit, busy));

  // ⑥ 몸 상태 — 놀 때와 같은 셈으로(닿은 문구 · 증상 · 변이 · 사망). 방에 들어 있으면 그 방에 줄이 남아요
  const at = await roomsNow(tx, ids);
  for (const r of new Set([...at.values()].map((x) => x.id))) {
    const here = ids.filter((c) => at.get(c)?.id === r && after.get(c) !== l.now.get(c));
    for (const c of here) if (!l.now.get(c)!.alive && after.get(c)!.alive) await sysLine(tx, r, now, AT.revive.line(after.get(c)!.name, after.get(c)!.bars.hp));
    if (here.length) await fallIn(ctx, { id: r, chars: here }, after, kit);
  }
  for (const c of ids) {
    const s = after.get(c);
    if (at.has(c) || !s?.alive || s === l.now.get(c)) continue;
    const step = bodyStep(s, kit);
    after.set(c, step.died ? die(step.s) : step.s);
  }

  // ⑦ 적기 — 상태 → 횟수 → 플래그 → 시간대
  const turned = await saveSheets(tx, world, l.before, after, now);
  for (const p of puts) if (p.k === "cnt") await tx`update app.w_counters set n = ${p.to as number}, at = ${now}::timestamptz where world_id = ${world} and k = ${p.x}`;
  const flags = new Map(puts.filter((p) => p.k === "flag").map((p) => [p.at === "" ? p.x : roomPut(p) ? `${p.x}@r:${p.at}` : `${p.x}@${p.at}`, p.to as boolean] as const));
  await saveFlags(tx, world, "", flags, now);
  await openByFlag(tx, world, "", flags); // 비밀 핸드아웃의 공개(W10-①-가 — GM이 켠 플래그는 줄 없이 도감에만)
  // 새로 켜진 해금 플래그의 알림 줄 — 캐릭터의 것은 그 캐릭터가 있는 방에
  const own = (k: string) => person.has(k.split("@")[1] ?? "");
  await unlockLines(ctx, world, new Set(), new Map([...flags].filter(([k]) => !own(k))), "", "");
  for (const [k, on] of flags) if (on && own(k) && at.has(k.split("@")[1]!)) await unlockLines(ctx, world, new Set(), new Map([[k, on]]), at.get(k.split("@")[1]!)!.id, "");
  const tzs = puts.filter((p) => p.k === "tz");
  for (const p of tzs) {
    await tx`update app.w_rooms set tz = ${p.to as number} where id = ${p.at} and world_id = ${world}`;
    await sysLine(tx, p.at, now, tzLine(dayRules, (dayPut?.to as number | undefined) ?? day0, p.to as number, ""));
    await sendRoomNews(tx, { room: p.at });
  }
  const came = tzs.length ? await arriveBy(tx, { rooms: tzs.map((p) => p.at) }, now) : false;

  // ⑧ 화면 · 다른 방의 기다림
  await sendFaces(tx, turned.map((id) => ({ id, face: faceOf(after.get(id)!, kit, rules), stats: after.get(id)!.stats, traits: after.get(id)!.traits, dead: !after.get(id)!.alive })));
  if (turned.length) await sendCharNews(tx, turned);
  for (const r of new Set(puts.filter((p) => p.k === "flag" && p.at === "").length ? near : puts.filter((p) => p.k === "flag" && roomPut(p)).map((p) => p.at))) await sendRoomNews(tx, { room: r });
  await applyKicks(ctx, world, puts.filter((p) => p.k === "flag" && person.has(p.at)).map((p) => p.at));
  if (dayPut || came || petNews(after.values())) await ringDue(ctx, world);
  deathRooms(ctx, l.now, after);
  againLater(ctx, rooms.filter((r) => near.includes(r.id)).map((r) => r.id));

  // ⑨ 손댄 기록 · 주인에게
  const names = { ...(await entryNames(ctx, world, puts)), ...Object.fromEntries([...scopes].map(([id, f]) => [id, f.name as string])) };
  const thing = (p: ToolPut): string => {
    switch (p.k) {
      case "bar": return rules.bars[p.x as "hp"].n;
      case "gauge": return kit.live?.gauges.find((g) => g.id === p.x)?.n ?? "";
      case "ail": return kit.ails?.get(p.x)?.n ?? "";
      case "mad": return kit.mind?.get(p.x)?.n ?? "";
      case "stat": return rules.stats.find((s) => s.id === p.x)?.n ?? "";
      case "trait": return rules.traits.find((s) => s.id === p.x)?.n ?? "";
      case "coin": return l.w.lists.coin;
      case "item": return kit.item(p.x)?.n ?? "";
      case "act": return ACT_NAME[p.x as "search"];
      case "favor": return kit.mpc?.(p.x)?.n ?? "";
      case "bond": return person.get(p.x)!.n;
      case "quest": return kit.quest?.(p.x)?.n ?? "";
      case "petk": return kit.live?.pet((p.to || p.was) as string)?.n ?? "";
      case "cnt": return names[p.x.split(":")[1]!] ?? "";
      default: return names[p.x] ?? "";
    }
  };
  const tz = (x: ToolVal) => tzName(dayRules, x as number);
  const g = newId();
  const lines = new Map<string, string[]>();
  const say = (char: string, text: string) => void lines.set(char, [...(lines.get(char) ?? []), text]);
  for (const p of puts) {
    const text = sayPut(p, thing(p), p.k === "tz" ? tz : undefined);
    await gmLog(tx, world, v.id, now, "tool", { g, c: person.has(p.at) ? "char" : "world", k: p.k, at: p.at, x: p.x, was: p.was, to: p.to, an: person.get(p.at)?.n ?? room.get(p.at)?.n ?? "", xn: thing(p), ...(p.g === undefined || p.g === null ? {} : { gr: p.g }), ...(p.k === "tz" ? { wn: tz(p.was), tn: tz(p.to) } : {}), ...(why ? { why } : {}), told: tell && told(p) });
    if (!told(p)) continue;
    say(p.at, text);
    if (p.k === "bond") say(p.x, sayPut(p, person.get(p.at)!.n));
  }
  for (const [i, m] of many.entries()) {
    const out = new Set(skips[i]!.map((x) => x.id));
    const text = sayMany(m, m.what === "item" ? (kit.item(m.x)?.n ?? "") : m.what === "coin" ? l.w.lists.coin : m.what === "bar" ? rules.bars[m.x as "hp"].n : m.x ? ACT_NAME[m.x as "search"] : "");
    const ok = m.chars.filter((c) => !out.has(c));
    await gmLog(tx, world, v.id, now, "tool", { g, c: "char", k: "many", who: m.how === "room" ? (room.get(m.room)?.n ?? "") : m.how, n: ok.length, t: text, names: ok.slice(0, 12).map((c) => person.get(c)!.n), ...(why ? { why } : {}), told: tell });
    for (const c of ok) say(c, text);
  }
  const n = tell ? await tellOwners(ctx, world, lines, at, person) : 0;
  return done<ToolSaved>({ saved: true, n: puts.length + many.length, told: n, skip: skips.flat().map((x) => ({ n: person.get(x.id)!.n, why: x.why })) });
}
/** 주인에게 알릴 것인가 — 플래그 · 진입 횟수는 참여자가 모르는 것이라 줄도 알림도 없어요(P3 · Y210). 세계의 것은 모두가 봐요 */
const told = (p: ToolPut): boolean => isChar(p.k);
async function entryNames(ctx: DoorCtx, world: string, puts: readonly ToolPut[]): Promise<Record<string, string>> {
  const ids = puts.filter((p) => p.k === "cnt").map((p) => p.x.split(":")[1]!);
  return ids.length ? Object.fromEntries(((await ctx.tx`select id, name from app.w_entries where world_id = ${world} and id = any(${ids})`) as unknown as Raw[]).map((r) => [r.id as string, r.name as string])) : {};
}

/**
 * 일차를 바꿔요 — 올리면 넘어간 만큼 다 일어나요(모든 열린 방에 일차 줄 하나 · 일차 기준 횟수 · 일차마다 줄어드는 게이지와 배고픔 · 다음 시간대를 기다리던 편지).
 * 내리면 숫자만 — 지난 일을 되돌리지 않고, 다시 올려도 이미 채운 일차에서는 또 안 채워져요(D11 11장 · R25)
 */
async function jumpDay(ctx: DoorCtx, w: WorldLine, rooms: readonly Room[], from: number, to: number, rules: Parameters<typeof dayLine>[0]): Promise<void> {
  const { tx, now } = ctx;
  const ups = Math.max(0, to - from);
  await tx`
    insert into app.w_world_state (world_id, day, day_n, day_at, updated_at) values (${w.id}, ${to}, ${ups}, ${now}::timestamptz, ${now}::timestamptz)
    on conflict (world_id) do update set day = excluded.day, day_n = app.w_world_state.day_n + excluded.day_n, day_at = excluded.day_at, updated_at = excluded.updated_at`;
  if (ups) {
    for (const r of rooms) await addLine(tx, r.id, now, { kind: "day", by: null, text: dayLine(rules, to, ""), card: { v: 1, t: "day", day: to } });
    await arriveBy(tx, { world: w.id }, now);
    await tickWorld(tx, w.id, now);
    await noteFlow(ctx, { w, id: "", chars: [] } as unknown as RoomLock, [{ kind: "w_story", to: "world" }]);
  }
  await sendRoomNews(tx, { world: w.id });
}

/** 바뀐 값의 줄(그 캐릭터의 방에 주인과 GM에게만) + 알림 하나. 내 캐릭터를 고친 것은 나에게 알림 0. 답 = 알림을 받은 주인 수 */
async function tellOwners(ctx: DoorCtx, world: string, lines: ReadonlyMap<string, readonly string[]>, at: ReadonlyMap<string, { id: string }>, person: ReadonlyMap<string, { n: string; owner: string }>): Promise<number> {
  const { tx, now, viewer: v } = ctx;
  for (const [c, list] of [...lines].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const r = at.get(c);
    if (r) await addLine(tx, r.id, now, { kind: "sys", by: null, scope: "chars", to: [c], text: cutText(TL.line(`${person.get(c)!.n} ${list.join(" · ")}`), TOOL.line) });
  }
  const to = [...new Set([...lines.keys()].map((c) => person.get(c)!.owner))].filter((id) => id !== v.id);
  const sent = await addNotes(tx, to, { kind: "w_gm", ref_kind: "world", ref_id: world, group_key: `w_gm:${world}`, actor_id: null }, now);
  if (sent.length) queuePush(ctx, sent);
  return sent.length;
}

/* ── 바로 되는 것 ── */

function readFix(raw: unknown): ToolFix | null {
  const r = raw && typeof raw === "object" ? (raw as Raw) : {};
  const int = (x: unknown, a: number, b: number): x is number => typeof x === "number" && Number.isInteger(x) && x >= a && x <= b;
  if (r.t === "timer") return int(r.secs, 1, FLOW.timer.n.max * 60) ? { t: "timer", secs: r.secs } : null;
  if (r.t !== "battle") return null;
  const foes = r.foes === undefined ? undefined : r.foes && typeof r.foes === "object" && !Array.isArray(r.foes) ? (r.foes as Record<string, unknown>) : null;
  if (foes === null || (foes && (Object.keys(foes).length > 40 || !Object.entries(foes).every(([k, n]) => /^[a-z0-9]{1,12}$/.test(k) && int(n, 1, 1_000_000))))) return null;
  if (!(r.round === undefined || int(r.round, 1, TOOL.round)) || !(r.left === undefined || int(r.left, 1, 86_400))) return null;
  if (!(foes && Object.keys(foes).length) && r.round === undefined && r.left === undefined) return null;
  return { t: "battle", ...(foes ? { foes: foes as Record<string, number> } : {}), ...(r.round === undefined ? {} : { round: r.round as number }), ...(r.left === undefined ? {} : { left: r.left as number }) };
}
/** 멈춘 전투의 적 체력 · 라운드 · 남은 시간(Y14) · 도는 제한시간의 남은 시간 — 누르면 바로 */
export const w_tool_fix = defineDoor<{ room: unknown; fix: ToolFix; key: unknown }, RunDone>({
  name: "w_tool_fix",
  mode: "write",
  open: "signed_in",
  input: (args) => {
    const fix = readFix(args[1]);
    return fix ? { ok: true, value: { room: args[0], fix, key: args[2] } } : { ok: false, fail: invalid("fix") };
  },
  run: (ctx, { room, fix, key }) =>
    onceDoor<RunDone>(ctx, "w_tool_fix", key, () => {
      let data: Raw = {};
      const went = withBoard(
        ctx, room, null,
        (r) => {
          const a = worldCan(ctx.viewer, "gm.tool", r.w.t);
          return a.result === "ok" ? null : a.result === "hidden" ? NOT_FOUND : refuse(a);
        },
        (x) => {
          const wait = x.b.run?.wait;
          const was = wait?.t === "battle" ? { round: wait.round, left: wait.left, foes: new Map(wait.foes.map((f) => [f.id, { n: f.n, hp: f.hp }])) } : null;
          if (fix.t === "timer") {
            data = { label: x.b.timer?.label ?? "", secs: fix.secs };
            const got = setTimer(x.b, x.l.w.kit, fix.secs);
            return got.ok ? { settled: false, run: x.b.run?.id ?? null } : failOf(got.why);
          }
          const got = fixBattle(x.b, x.l.w.kit, { ...fix, ...(fix.left === undefined ? {} : { left: fix.left * 1000 }) });
          if (!got.ok) return failOf(got.why);
          data = {
            foes: Object.entries(fix.foes ?? {}).map(([id, hp]) => [was!.foes.get(id)!.n, was!.foes.get(id)!.hp, hp]),
            ...(fix.round === undefined ? {} : { round: [was!.round, fix.round] }), ...(fix.left === undefined ? {} : { left: [Math.round((was!.left ?? 0) / 1000), fix.left] }),
          };
          return { settled: false, run: x.b.run?.id ?? null };
        },
      );
      return logged(ctx, fix.t, () => data, went, room);
    }, { keep: false }),
});
