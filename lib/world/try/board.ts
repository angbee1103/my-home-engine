/**
 * 시험의 판 싣기 · 적기(W9-⑤-나) — 서버의 loadBoard · saveBoard(lib/world/server/board.ts)가 DB에 하는 일을 **메모리에 같은 차례로** 해요.
 * 차례가 어긋나면 놀 때와 다르게 돌아요: 서버 쪽을 고치면 여기도 같이(tests/db/world-try.test.ts가 같은 대본으로 둘을 견줘요).
 */
import { HUNT_0 } from "../trackers";
import { condsOk, kickDest, kickedOut, lookIn, type PlaceDef } from "../engine/places";
import { tzFit } from "../day";
import { handKey } from "../engine/dex";
import { DT } from "../textDex";
import { condCtx, newOut, placeSeen, regroup, type Board, type Emit } from "../engine/run";
import { tidyTimer } from "../engine/flow";
import type { Kit, Sheet } from "../engine/types";
import { lastLines } from "../kit/board";
import { freshen, timeOn, type PetLine, type Spot } from "../kit/fresh";
import { changedChars } from "../kit/kick";
import { cardsOf, lineOfEmit } from "../kit/lines";
import type { WorldKit } from "../kit/make";
import { ROOM_LIMITS, TRY } from "../limits";
import { PLT } from "../textPlace";
import { readFlow } from "../flowCards";
import { TY } from "../textTry";
import { windowOf } from "./panel";
import { roomOf, type TryRoom, type TryState } from "./state";
import { kitNow, type TryWorld } from "./world";

export type Env = { w: TryWorld; s: TryState; by: Pick<Kit, "roll" | "rig"> };
export type Loaded = { b: Board; kit: Kit; wk: WorldKit; /** 실은 방 */ room: string; /** 실을 때 켜져 있던 플래그 */ on0: Set<string>; before: Map<string, Sheet> };

const alive = (s: TryState, id: string) => s.sheets.get(id)?.alive === true;
/** 퀘스트를 같이 하는, 이 방에 없는 캐릭터(server/team.ts와 같은 뜻) */
function matesOf(s: TryState, ids: readonly string[]): string[] {
  const teams = new Set(ids.flatMap((id) => Object.entries(s.sheets.get(id)?.quests ?? {}).flatMap(([q, r]) => (r.st === "got" && r.team ? [`${q}:${r.team}`] : []))));
  if (!teams.size) return [];
  return [...s.sheets.keys()].filter((id) => !ids.includes(id) && alive(s, id) && Object.entries(s.sheets.get(id)!.quests ?? {}).some(([q, r]) => r.st === "got" && teams.has(`${q}:${r.team}`))).sort();
}

export function load({ w, s, by }: Env, roomId: string): Loaded {
  const room = roomOf(s, roomId);
  const wk = kitNow(w, s, s.skills, { ...by, id: () => `try-${++s.n}` });
  const { kit } = wk;
  const ids = [...room.chars];
  const mates = matesOf(s, ids);
  const at = (id: string): TryRoom | undefined => s.rooms.find((r) => r.chars.includes(id));
  const before = new Map([...ids, ...mates].map((id) => [id, structuredClone(s.sheets.get(id)!)] as const));
  const spots = new Map([...before.keys()].flatMap((id): [string, Spot][] => { const r = at(id); return r ? [[id, { place: r.place, tz: r.tz }]] : []; }));
  const pets = [...s.sheets.values()].flatMap((x): PetLine[] => {
    if (!x.pet || !(before.has(x.id) || (x.pet.buff && before.has(x.pet.buff)))) return [];
    const to = x.pet.buff;
    return [{ char: x.id, row: structuredClone(x.pet), ok: x.alive, together: !!to && alive(s, to) && !!at(x.id)?.chars.includes(to) }];
  });
  const { now: fresh } = freshen(wk, before, spots, w.set.by, pets);
  const sheets = new Map(fresh);
  const hourLine = timeOn(wk, sheets, { place: room.place ? (w.set.by.get(room.place) ?? null) : null, here: ids, paused: false });
  const on = new Set([...s.on].flatMap((k) => {
    const [f, who] = k.split("@") as [string, string | undefined];
    return who === undefined || before.has(who) ? [k] : who === `r:${room.id}` ? [`${f}@r`] : [];
  }));
  const b: Board = {
    tz: tzFit(wk.dayRules, room.tz), hunt: { off: false, rest: room.hunt.rest, chase: room.hunt.chase },
    place: room.place, places: w.set.by, visited: new Set(room.visited), meta: { mode: "all", hidden: false }, roomsLeft: Math.max(0, ROOM_LIMITS.open - s.rooms.length),
    room: room.id, sysName: w.sysName, chars: ids.map((id) => ({ id, name: before.get(id)!.name, owner: "try", alive: before.get(id)!.alive, busy: null })), sheets,
    flags: { scope: w.scope, names: w.names, on }, coin: wk.lists.coin, counts: new Map(s.counts), bump: new Map(), mpcs: new Map((kit.mpcs ?? []).map((m) => [m.id, m.n])), run: structuredClone(room.run), roll: w.roll, sys: wk.sys, out: newOut(),
    away: new Map(mates.map((id) => [id, at(id)?.id ?? null])), day: s.day, dayRules: wk.dayRules, timer: structuredClone(room.timer), endings: w.endings, seen: new Set(s.seen),
  };
  for (const c of b.chars) if (c.alive) placeSeen(b, kit, c.id);
  if (hourLine) b.out.lines.push({ id: kit.id(), room: room.id, kind: "sys", scope: "room", to: [], by: null, name: "", text: hourLine });
  return { b, kit, wk, room: room.id, on0: new Set(on), before: fresh };
}

/* ── 적기 ── */

const stamp = (s: TryState) => new Date(s.now + ++s.k).toISOString();
function put(s: TryState, e: Emit): void {
  // "모든 대화방"의 줄은 지금 있는 방마다 한 줄씩(나중에 생긴 방에는 없어요 — 놀 때와 같게)
  for (const room of e.room === "*" ? s.rooms.map((r) => r.id) : [e.room]) s.lines.push({ room, l: lineOfEmit(e, stamp(s)) });
  if (s.lines.length > TRY.lines) s.lines.splice(0, s.lines.length - TRY.lines);
}
export const sys = (s: TryState, room: string, text: string, scope: Emit["scope"] = "room", to: string[] = []): void => put(s, { id: `try-${++s.n}`, room, kind: "sys", scope, to, by: null, name: "", text });
/** 시험에서만 나오는 한 줄(놀 때는 없는 줄) — link = 누르면 갈 항목("종류:번호") */
export const note = (s: TryState, room: string, text: string, link = ""): void => put(s, { id: `try-${++s.n}`, room, kind: "sys", scope: "gm", to: [], by: null, name: "", text, gm: { t: "note", entry: TY.mark, block: link, text } });

export function save(env: Env, x: Loaded): void {
  const { w, s } = env;
  const { b, kit } = x;
  const was = roomOf(s, x.room);
  lastLines(b, kit);
  for (const m of b.out.moves) {
    if (m.t === "room") {
      const r = roomOf(s, m.room);
      r.place = m.place;
      if (!r.visited.includes(m.place)) r.visited.push(m.place);
      continue;
    }
    const from = roomOf(s, m.from);
    from.chars = from.chars.filter((c) => !m.chars.includes(c));
    s.rooms.push({ id: m.room, name: m.name, place: m.place, tz: from.tz, chars: [...m.chars], visited: [m.place], run: null, timer: null, hunt: { rest: HUNT_0.rest, chase: null } });
  }
  const now = roomOf(s, b.room);
  for (const k of b.bump.keys()) s.counts.set(k, b.counts.get(k) ?? 0);
  for (const [room, tz] of b.out.tzs) roomOf(s, room).tz = tz;
  for (const [k, on] of b.out.flags) {
    const key = k.endsWith("@r") ? `${k}:${b.room}` : k;
    if (on) s.on.add(key);
    else s.on.delete(key);
  }
  for (const g of b.out.bgm) note(s, b.room, TY.bgm(g.scope === "world", g.v === null ? null : (g.v as { title?: string; off?: true }).title || ((g.v as { off?: true }).off ? "" : TY.noTitle)));
  if (b.out.day !== null) {
    s.dayN += Math.max(1, b.out.day - s.day);
    s.day = b.out.day;
  }
  for (const t of [...b.out.stash, ...(b.out.timerChanged ? [{ room: b.room, timer: b.timer }] : [])]) roomOf(s, t.room).timer = t.timer;
  for (const [room, h] of b.out.hunts) roomOf(s, room).hunt = { rest: h.rest, chase: h.chase };
  for (const e of b.out.endings) for (const c of e.chars === "world" ? [...s.sheets.keys()].filter((id) => alive(s, id) && !b.chars.some((y) => y.id === id)) : e.chars) s.seen.add(`${c}:${e.ending}`);
  for (const k of b.seen) s.seen.add(k);
  for (const [id, sh] of b.sheets) s.sheets.set(id, sh);
  opens(env, b);
  for (const e of b.out.lines) {
    put(s, e);
    const win = e.kind === "mpc" || e.kind === "board" || e.kind === "base" ? windowOf(readFlow(e.kind, e.card)) : null;
    if (win) note(s, e.room, TY.opens(win));
  }
  if (b.out.flags.size) unlocks(env, x);
  for (const f of b.out.fixes) {
    const i = s.lines.findIndex((l) => l.l.id === f.id);
    if (i < 0) continue;
    const l = s.lines[i]!.l;
    s.lines[i] = { ...s.lines[i]!, l: { ...l, text: f.text, rev: stamp(s), ...cardsOf({ kind: l.kind, card: f.card, gm_note: f.gm ?? l.gm ?? null }, false) } };
  }
  if (b.room !== x.room) was.run = null;
  if (b.out.runChanged || b.run) now.run = b.run;
  for (const t of b.out.trace) {
    const e = w.holder(t.block) ?? "";
    s.trail.push({ k: ++s.n, entry: e, block: t.block, n: w.open.get(e)?.n ?? "" });
  }
  if (s.trail.length > TRY.trail) s.trail.splice(0, s.trail.length - TRY.trail);
  for (const l of b.out.letters) s.letters.push({ id: l.id, to: l.to, title: l.title, from: l.from, at: l.arrive, came: l.arrive <= s.now });
  // 보던 방의 흐름이 [이동]으로 옮겨 갔으면 따라가요
  if (s.at === x.room && b.room !== x.room) s.at = b.room;
  const died = [...b.out.died];
  kicks(env, changedChars(x.before, b.sheets, b.out.flags));
  // 사망한 사람을 기다리던 흐름은 바로 다시 세요(server/regroup.ts deathRooms)
  for (const id of died) {
    const r = s.rooms.find((y) => y.chars.includes(id) && y.run);
    if (r) again(env, r.id);
  }
}
/** 방금 켜진 플래그로 공개되는 비밀 핸드아웃의 줄 — 받은 사람이 있는 것만 · 이미 켜져 있을 때 받았으면 처음부터 공개(server/dex.ts와 같은 셈) */
function opens(env: Env, b: Board): void {
  const { w, s } = env;
  const mine = (f: string, c: string) => s.on.has(f) || s.on.has(`${f}@r:${b.room}`) || s.on.has(`${f}@${c}`);
  for (const x of b.out.dex) if (x.k === "handout") { const h = w.defs.hands.get(x.id); if (h?.open === "flag" && mine(h.flag, x.char)) s.opened.add(h.id); }
  for (const [k, on] of b.out.flags) {
    if (!on) continue;
    const [f, at] = k.split("@") as [string, string | undefined];
    const who = at === undefined ? [...s.sheets.keys()] : at === "r" || at.startsWith("r:") ? roomOf(s, at === "r" ? b.room : at.slice(2)).chars : [at];
    for (const h of w.defs.hands.values()) {
      if (h.open !== "flag" || h.flag !== f || s.opened.has(h.id) || !who.some((c) => s.sheets.get(c)?.hands?.includes(handKey("handout", h.id)))) continue;
      s.opened.add(h.id);
      sys(s, b.room, DT.line.flag(h.n));
    }
  }
}
/** 그 방에서 기다리던 것을 지금 있는 사람으로 다시 세요 */
function again(env: Env, room: string): void {
  const x = load(env, room);
  if (!regroup(x.b, x.kit)) return;
  tidyTimer(x.b, x.kit);
  save(env, x);
}

/** 그 방의 캐릭터에게 이제 보이나 — 해금 알림 줄(server/unlock.ts) */
function unlocks(env: Env, x: Loaded): void {
  const { w, s } = env;
  const fresh = [...x.b.out.flags].flatMap(([k, on]): { f: string; rooms: string[] }[] => {
    if (!on) return [];
    const [f, at] = k.split("@") as [string, string | undefined];
    if (at === undefined) return x.on0.has(f) ? [] : [{ f, rooms: s.rooms.map((r) => r.id) }];
    if (at === "r") return x.b.room === x.room && x.on0.has(k) ? [] : [{ f, rooms: [x.b.room] }];
    if (at.startsWith("r:")) return at.slice(2) === x.room && x.on0.has(`${f}@r`) ? [] : [{ f, rooms: [at.slice(2)] }];
    return x.on0.has(k) ? [] : [{ f, rooms: [x.b.room] }];
  });
  const said = new Set<string>();
  for (const { f, rooms } of fresh) {
    const places = w.set.list.filter((p) => p.unlock === "flag" && p.unlockFlag === f);
    if (!places.length) continue;
    for (const r of rooms) {
      const y = load(env, r);
      const chars = y.b.chars.flatMap((c) => (c.alive ? [y.b.sheets.get(c.id)!] : []));
      if (!chars.length) continue;
      for (const p of places) {
        if (said.has(`${r}:${p.id}`) || lookIn(p, w.set.by, { chars, cond: (c) => condCtx(y.b, y.kit, c?.id ?? null) }) !== "yes") continue;
        said.add(`${r}:${p.id}`);
        sys(s, r, PLT.line.unlock(p.name));
      }
    }
  }
}

/** 장소에서 내보내기(server/kick.ts) — 시험의 캐릭터는 방 하나에만 들어 있어요 */
function kicks(env: Env, changed: readonly string[]): void {
  const { w, s } = env;
  if (!w.set.list.some((p) => p.kick)) return;
  for (const c of [...new Set([...changed, ...s.due])].sort()) {
    const r = s.rooms.find((y) => y.chars.includes(c));
    const p = r?.place ? w.set.by.get(r.place) : undefined;
    s.due.delete(c);
    if (!r || !p?.kick || !alive(s, c)) continue;
    if (r.run?.bound.includes(c) || (r.timer && r.timer.ends > s.now)) {
      s.due.add(c);
      continue;
    }
    const x = load(env, r.id);
    const me = x.b.sheets.get(c)!;
    const charFlag = (f: string) => w.scope.get(f) === "char";
    if (!kickedOut(p, condCtx(x.b, x.kit, c), charFlag)) continue;
    // 그곳에 혼자 들어간 모습으로 봐요
    const alone = (q: PlaceDef) => ({ ...condCtx(x.b, x.kit, c), roomN: 1, place: q.id, area: q.area, flagOn: (f: string, who: string | null) => (w.scope.get(f) === "room" ? false : condCtx(x.b, x.kit, c).flagOn(f, who)) });
    const look = (q: PlaceDef) => ({ chars: [me], cond: () => alone(q) });
    const dest = kickDest(p, w.set.by, w.set.links, w.set.map.start, (q) => lookIn(q, w.set.by, look(q)) === "yes" && condsOk(q, look(q)) && !kickedOut(q, alone(q), charFlag));
    const text = (room: string, first: boolean) => dest!.text && (dest!.when === "every" || first) && put(s, { id: `try-${++s.n}`, room, kind: "acct", scope: "room", to: [], by: "acct", name: w.sysName, text: dest!.text });
    if (r.chars.filter((y) => alive(s, y)).length <= 1 && dest) {
      const first = !r.visited.includes(dest.id);
      r.place = dest.id;
      if (first) r.visited.push(dest.id);
      sys(s, r.id, PLT.line.kickRoom(me.name, p.name, dest.name));
      text(r.id, first);
      continue;
    }
    r.chars = r.chars.filter((y) => y !== c);
    sys(s, r.id, PLT.line.kickOut(me.name, p.name));
    const to = dest ?? p; // 갈 곳이 없으면 방 없이 기다려요 — 시험에서는 혼자 든 방으로 보여 줘요
    const id = `try-${++s.n}`;
    s.rooms.push({ id, name: to.name, place: dest?.id ?? null, tz: r.tz, chars: [c], visited: dest ? [dest.id] : [], run: null, timer: null, hunt: { rest: HUNT_0.rest, chase: null } });
    if (dest) {
      sys(s, id, PLT.line.kickIn(me.name, dest.name));
      text(id, true);
    }
    if (r.run) again(env, r.id);
  }
}
