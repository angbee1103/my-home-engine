/**
 * 시험에서 하는 일 하나(W9-⑤-나) — 놀 때의 문(server/doors/run.ts · place.ts · bag.ts · gacha.ts)과 같은 차례: 싣기 → 볼 때 계산 → 일 → 정리 → 적기.
 * 막히면 통째로 없던 일이고(사본에서 돌려요), 정할 것이 나오면 물음을 돌려줘요(tape.ts).
 */
import type { WorldReason } from "../can";
import { dayEnd, gotTexts } from "../engine/happen";
import { aimAt, aimFits, aimsOf, dropMany, effectsOf, equipItem, unequipItem, useMany as spendMany } from "../engine/bag";
import { bondLines, type BondChange } from "../engine/bond";
import { dies } from "../engine/body";
import { askMut } from "../engine/mutBattle";
import { drawOff, drawOne } from "../engine/drawBlock";
import { favorLines } from "../engine/mpc";
import { lvKey } from "../engine/facLv";
import { payDraw } from "../engine/gacha";
import { stopTimer, tidyTimer } from "../engine/flow";
import { turnOver } from "../engine/lively";
import type { Block, Entry } from "../engine/blocks";
import { answer, fighting, mapMove, press, settle, sys1, voidRun, type RunWhy } from "../engine/run";
import { stunned } from "../engine/sheet";
import type { Kit } from "../engine/types";
import { dayLine, tzLine } from "../day";
import { MOVE_WHY, RUN_WHY } from "../kit/why";
import { FLOW } from "../limits";
import { BT } from "../textBag";
import { KIND_NAME } from "../textList";
import { TY } from "../textTry";
import { draftsIn } from "./panel";
import { applyPut, inOrder } from "../tool/apply";
import type { ToolWhy } from "../tool/form";
import { load, note, save, sys, type Env, type Loaded } from "./board";
import { MATES, ME, type Asked, type Cell, type How, type TryReq } from "./form";
import { addMate, fork, roomOf, roomWith, type TryState } from "./state";
import { Ask, tapeOf } from "./tape";
import type { TryWorld } from "./world";

const PLACE_WORD = "장소";
export type No = { why: WorldReason | "gone" | "tool"; /** 까닭에 붙는 글(잠긴 문구 · GM 도구의 까닭) */ msg?: string; tool?: ToolWhy };
export type Done = { ok: true; st: TryState; /** 밀린 것만 계산하고 끝남(시험 대본끼리 견줄 때만) */ settled?: boolean } | { ok: false; no: No } | { ok: false; ask: Asked; cells: Cell[] };
const no = (why: No["why"], msg?: string): No => ({ why, ...(msg ? { msg } : {}) });
const runNo = (why: RunWhy, msg?: string): No => no(why === "entry_gone" ? "gone" : RUN_WHY[why], msg);

/** cells = 앞에서 굴리고 정한 것 · one = 볼 때 계산에 밀린 것이 있었으면 거기서 끝(놀 때의 문과 똑같이 — 견주는 시험만) */
export function step(w: TryWorld, st: TryState, req: TryReq, how: How, cells: Cell[] = [], o: { roll?: (n: number, m: number) => number; one?: boolean } = {}): Done {
  const s = fork(st);
  const env: Env = { w, s, by: tapeOf(cells, how, o.roll) };
  try {
    const got = act(env, req, o.one === true);
    return got === true || got === null ? { ok: true, st: s, ...(got === true ? { settled: true } : {}) } : { ok: false, no: got };
  } catch (e) {
    if (e instanceof Ask) return { ok: false, ask: e.asked, cells };
    throw e;
  }
}
/** 그 방의 판에서 일 하나 — 밀린 것이 있으면 그것부터 적고, 이어서 해요 */
function on(env: Env, room: string, one: boolean, work: (x: Loaded) => No | null): No | null | true {
  for (let i = 0; i < 4; i++) {
    const x = load(env, room);
    if (!settle(x.b, x.kit)) {
      const bad = work(x);
      if (bad) return bad;
      tidyTimer(x.b, x.kit);
      save(env, x);
      return null;
    }
    tidyTimer(x.b, x.kit);
    save(env, x);
    if (one) return true;
    room = x.b.room;
  }
  return null;
}

function act(env: Env, req: TryReq, one: boolean): No | null | true {
  const { w, s } = env;
  const at = (char: string | null) => (char ? roomWith(s, char)?.id : undefined) ?? s.at;
  // 문 앞 — 없는 · 사망한 캐릭터로는 못 해요(볼 때 계산보다 먼저 · server/doors/run.ts whoOf)
  const who = req.t === "press" || req.t === "answer" ? req.char : req.t === "mut" && !req.gm ? req.me : null;
  if (who !== null) {
    const c = s.sheets.get(who);
    if (!c) return no("not_in_room");
    if (!c.alive) return no("char_dead");
  }
  switch (req.t) {
    case "press": {
      const done = on(env, at(req.char), one, ({ b, kit }) => {
        const e0 = w.entry(req.entry);
        const e = e0 && req.force ? forced(e0, press0(b, kit, e0)) : e0;
        const got = press(b, kit, e, req.char);
        return got.ok ? null : runNo(got.why, got.msg);
      });
      const e1 = done === null ? w.entry(req.entry) : undefined;
      for (const d of e1 ? draftsIn(w, e1) : []) {
        const link = `${d.kind}:${d.id}`;
        if (!s.lines.some((x) => x.l.gm?.block === link && x.l.gm.entry === TY.mark)) note(s, s.at, TY.stub(d.kind === "place" ? PLACE_WORD : KIND_NAME[d.kind], d.n), link);
      }
      return done;
    }
    case "answer":
      return on(env, at(req.char), one, ({ b, kit }) => {
        // 시험의 시계는 멈춰 있어서 "너무 빨리 다시 냄"이 안 걸리게
        if (b.run?.wait?.t === "puzzle" && !one) b.run.wait.last = {};
        const got = answer(b, kit, req.block, req.char, req.char === null, req.act);
        return got.ok ? null : runNo(got.why, got.msg);
      });
    case "mut":
      return on(env, at(req.me), one, ({ b, kit }) => { const got = askMut(b, kit, req.me, req.to, req.gm); return got.ok ? null : no(got.why); });
    case "tick":
      return on(env, s.at, one, () => null);
    case "end":
      return on(env, s.at, one, ({ b, kit }) => { const got = voidRun(b, kit, { gm: true }); return got.ok ? null : runNo(got.why); });
    case "timer":
      return on(env, s.at, one, ({ b, kit }) => { const got = stopTimer(b, kit); return got.ok ? null : runNo(got.why); });
    case "wait":
      return pass(env, req.ms);
    case "move":
      return on(env, s.at, one, ({ b, kit }) => {
        const got = mapMove(b, kit, w.set.by.get(req.to), w.set.links, !w.defs.sys.map || w.set.map.linkOnly, b.chars.find((c) => c.alive)?.name ?? "", req.force === true);
        return got.ok ? null : got.why === "place_gone" ? no("gone") : no(MOVE_WHY[got.why], got.msg);
      });
    case "use": case "equip": case "off": case "toss":
      return on(env, at(req.char), one, (x) => bag(x, req));
    case "draw":
      return on(env, at(req.char), one, (x) => draw(env, x, req.line, req.char));
    case "put":
      return on(env, at(req.puts[0]?.at ?? null), one, ({ b, kit }) => {
        for (const p of inOrder(req.puts)) {
          const bad = applyPut(b.sheets, p, kit);
          if (bad) return { why: "tool", tool: bad };
        }
        return null;
      });
    case "flag":
      return on(env, s.at, one, ({ b }) => {
        b.out.flags.set(req.key === `${req.key.split("@")[0]}@r:${b.room}` ? `${req.key.split("@")[0]}@r` : req.key, req.on);
        return null;
      });
    case "cnt":
      if (req.to > 0) s.counts.set(req.key, req.to);
      else s.counts.delete(req.key);
      return null;
    case "day": {
      const to = Math.max(1, Math.min(FLOW.time.dayMax, req.to));
      if (to > s.day) s.dayN += to - s.day;
      s.day = to;
      for (const r of s.rooms) sys(s, r.id, dayLine(load(env, r.id).wk.dayRules, to, ""));
      return all(env);
    }
    case "tz": {
      const r = roomOf(s, s.at);
      r.tz = req.to;
      sys(s, r.id, tzLine(load(env, r.id).wk.dayRules, s.day, req.to, ""));
      return all(env);
    }
    case "lv":
      for (const c of w.base.camps) if (req.to > 0) s.lv.set(lvKey(req.fac, c), req.to); else s.lv.delete(lvKey(req.fac, c));
      return all(env);
    case "pair":
      s.pairs = [...s.pairs.filter((p) => !(p.includes(req.a) && p.includes(req.b))), ...(req.on ? [[req.a, req.b] as [string, string]] : [])];
      return all(env);
    case "mates":
      return mates(env, req.n);
  }
}
/** 바뀐 세계로 방마다 볼 때 계산(체력 0 · 밀린 시간) */
function all(env: Env): null {
  for (const r of [...env.s.rooms]) for (let i = 0; i < 6 && on(env, r.id, true, () => null) === true; i++);
  return null;
}

/* ── 조건 무시하고 누르기 ── */

const press0 = (b: Loaded["b"], kit: Kit, e: Entry): boolean => {
  // 조건 · 횟수를 지워도 막히나(시스템 꺼짐 · MPC가 없는 곳 · 안 지은 시설) — 판의 사본에서 눌러만 봐요
  const got = press({ ...b, run: null, sheets: new Map(b.sheets), counts: new Map(b.counts), bump: new Map(), out: { ...b.out, lines: [], fixes: [], trace: [], turned: new Set(), at: new Map(), flags: new Map(), notes: [], grow: [], letters: [], moves: [], tzs: new Map(), hunts: new Map(), endings: [], bgm: [], stash: [], died: [], told: new Set(), faced: new Set() } }, { ...kit, roll: (n) => n, rig: undefined, id: () => "x" }, { ...free(e), blocks: [] }, b.chars.find((c) => c.alive)?.id ?? null);
  return got.ok || got.why !== "entry_gone" && got.why !== "locked";
};
const free = (e: Entry): Entry => ({ ...e, conds: [], hide: "lock", cnt: "none", tod: "", act: "" });
/** 종류가 기대는 것(꺼진 시스템 …)에 막히면 종류만 "행동"으로 바꿔 블록은 그대로 돌려요 */
export function forced(e: Entry, fits: boolean): Entry {
  if (fits) return free(e);
  const tail: Block[] = e.kind === "shop" && e.open ? [{ id: `${e.id}~open`, t: "shop", v: { memo: "", once: "no", shop: e.open, tab: "buy" }, br: [] }] : e.kind === "facility" && e.open ? [{ id: `${e.id}~fac`, t: "board", v: { memo: "", once: "no", board: "", fac: e.open }, br: [] }] : [];
  return { ...free(e), kind: "act", open: "", blocks: [...e.blocks, ...tail] };
}

/* ── 시간 ── */

/** 다음에 끝나는 것까지 남은 시간(없으면 null) — 선택지 · 투표 · 전투의 턴 · 도주 판정 · 제한시간 · 편지 */
export function nextDue(s: TryState): { ms: number; what: "wait" | "battle" | "timer" | "letter" } | null {
  const list = [
    ...s.rooms.flatMap((r) => {
      const d = r.run?.wait;
      const ends = d && "ends" in d ? d.ends : null;
      return [...(ends ? [{ at: ends, what: d!.t === "battle" ? ("battle" as const) : ("wait" as const) }] : []), ...(r.timer ? [{ at: r.timer.ends, what: "timer" as const }] : [])];
    }),
    ...s.letters.filter((l) => !l.came).map((l) => ({ at: l.at, what: "letter" as const })),
  ].sort((a, b) => a.at - b.at);
  return list[0] ? { ms: Math.max(0, list[0].at - s.now), what: list[0].what } : null;
}
/** ms만큼 흘러요 — 그사이 끝나는 것을 **차례로** 하나씩(놀 때 끝날 때마다 화면이 부르는 것처럼) */
function pass(env: Env, ms: number): null {
  const { s } = env;
  const to = s.now + Math.max(0, ms);
  for (let i = 0; i < 200; i++) {
    const d = nextDue(s);
    if (!d || s.now + d.ms > to) break;
    s.now += d.ms;
    came(env);
    all(env);
    if (!d.ms && nextDue(s)?.ms === 0) break; // 안 줄어드는 것(멈춘 전투 …)에서 맴돌지 않게
  }
  s.now = Math.max(s.now, to);
  came(env);
  return all(env);
}
function came(env: Env): void {
  const { s } = env;
  for (const l of s.letters)
    if (!l.came && l.at <= s.now) {
      l.came = true;
      note(s, roomWith(s, l.to)?.id ?? s.at, TY.letter(s.sheets.get(l.to)?.name ?? "", l.from, l.title));
    }
}

/* ── 가방 · 뽑기 ── */

function bag({ b, kit }: Loaded, q: Extract<TryReq, { t: "use" | "equip" | "off" | "toss" }>): No | null {
  const me = b.sheets.get(q.char);
  const c = b.chars.find((x) => x.id === q.char);
  if (!me || !c) return no("not_in_room");
  if (!c.alive) return no("char_dead");
  const fights = fighting(b.run);
  if (q.t !== "toss" && [q.char, ...(q.t === "use" ? q.to : [])].some((id) => fights.includes(id))) return no("in_battle");
  if (q.t !== "toss" && stunned(me, "item", kit)) {
    b.sheets.set(me.id, turnOver(me, kit));
    return null;
  }
  const say = (t: string) => sys1(b, kit, "room", t);
  if (q.t === "equip") {
    const got = equipItem(me, q.row, null, kit);
    if (!got.ok) return no(got.why as WorldReason);
    say(BT.line.equip(got.s.name, got.item.n, got.slot, got.off?.n ?? null));
    b.sheets.set(me.id, got.s);
    return null;
  }
  if (q.t === "off") {
    const got = unequipItem(me, q.row, kit);
    if (!got.ok) return no(got.why as WorldReason);
    if (got.item) say(BT.line.unequip(got.s.name, got.item.n));
    b.sheets.set(me.id, got.s);
    return null;
  }
  if (q.t === "toss") {
    const got = dropMany(me, [{ id: q.row, n: q.n }], kit);
    if (!got.ok) return no(got.why as WorldReason);
    b.sheets.set(me.id, got.s);
    return null;
  }
  const row = me.bag.find((x) => x.id === q.row && x.slot === null);
  const it = row && kit.item(row.item);
  const fx = it && row ? effectsOf(it, row.grade) : [];
  const room = b.chars.filter((x) => x.alive).map((x) => x.id);
  const to = aimsOf(fx) ? q.to : [];
  if (to.length > Math.max(1, aimsOf(fx))) return no("target_many");
  const aim = aimAt(fx);
  if (!to.every((id) => { const t = b.sheets.get(id); return aim === "live" ? room.includes(id) : b.chars.some((x) => x.id === id) && aimFits(t, aim) && !dies(t!, kit); })) return no("target_gone");
  const got = spendMany(b.sheets, { me: me.id, pick: to[0] ?? null, picks: to, room }, q.row, q.n, kit, dayEnd(kit.now, kit.dayH));
  if (!got.ok) return no(got.why as WorldReason);
  const name = (id: string) => got.all.get(id)!.name;
  for (const [id, t] of got.all) b.sheets.set(id, t);
  say(BT.line.use(me.name, got.item.n, got.item.say, gotTexts(got.changes, me.id, name, kit), got.used));
  for (const t of bondLines(got.changes.filter((x): x is BondChange => x.t === "bond"), name, kit)) say(t);
  for (const f of favorLines(got.changes, kit, name)) sys1(b, kit, "chars", f.text, [f.to]);
  // 장소 열기 · 플래그 켜기 — 범위대로(server/unlock.ts itemFlags)
  for (const u of got.flags) {
    const p = u.k === "place_open" ? b.places.get(u.pick) : undefined;
    const f = u.k === "place_open" ? (p?.unlock === "flag" ? p.unlockFlag : "") : u.pick;
    const scope = f ? b.flags.scope.get(f) : undefined;
    if (scope === "world") b.out.flags.set(f, true);
    else if (scope === "room") b.out.flags.set(`${f}@r`, true);
    else if (scope === "char") for (const id of u.who) b.out.flags.set(`${f}@${id}`, true);
  }
  return null;
}
/** 비용이 있는 뽑기 카드의 [뽑기](server/doors/gacha.ts w_draw) */
function draw(env: Env, { b, kit }: Loaded, line: string, char: string): No | null {
  const l = env.s.lines.find((x) => x.l.id === line)?.l;
  const c = l?.flow?.t === "gacha" ? l.flow : null;
  const s = b.sheets.get(char);
  const g = c && kit.gacha?.(c.table);
  if (!c || c.st !== "open" || !s?.alive || !c.who.some((x) => x.id === char) || !g || g.cost === "reward" || drawOff(b, kit, c.table)) return no("draw_gone");
  if ((b.place ?? "") !== c.place) return no("draw_away");
  const paid = payDraw(s, g, c.n, kit);
  if (!paid) return no("draw_cost");
  return drawOne(b, kit, g, paid, c.n, false) ? null : no("draw_gone");
}

/* ── 동료 ── */

function mates(env: Env, n: number): No | null {
  const { w, s } = env;
  const r = roomWith(s, ME) ?? roomOf(s, s.at);
  const want = MATES.slice(0, n) as readonly string[];
  const have = MATES.filter((id) => s.sheets.has(id)) as readonly string[];
  if (s.rooms.some((y) => y.run)) return no("room_busy");
  for (const id of have.filter((x) => !want.includes(x))) {
    s.sheets.delete(id);
    s.pairs = s.pairs.filter((p) => !p.includes(id));
    for (const y of s.rooms) y.chars = y.chars.filter((c) => c !== id);
    for (const k of [...s.on]) if (k.endsWith(`@${id}`)) s.on.delete(k);
  }
  s.rooms = s.rooms.filter((y) => y.chars.length || y.id === r.id);
  const { kit } = load(env, r.id);
  for (const id of want.filter((x) => !have.includes(x))) addMate(w, s, r, id, kit);
  return null;
}
