import "server-only";
import type { Fail } from "@/lib/data/types";
import { dueOf } from "../../engine/farm";
import { FORBIDDEN, NOT_FOUND, defineDoor, invalid, type DoorCtx } from "@/lib/server/door";
import { isIdLike } from "@/lib/server/ids";
import { gmSide, worldCan } from "../../can";
import { answer, chipsFor, gmChipsFor, press, runFace, settle, voidRun, type Act, type RunWhy } from "../../engine/run";
import { myVotes, stopTimer, tidyTimer, timerFace } from "../../engine/flow";
import { FLOW, ROOM_LIMITS } from "../../limits";
import type { EntryView, RunDone } from "../../types";
import { done, isFail, onceDoor, refuse, stop, type Raw } from "../common";
import { gmLog } from "../gmLog";
import { readWant } from "../../spars";
import { readBattleAct, type BattleSkill, type BattleView } from "../../battleCard";
import { UT } from "../../textBond";
import { skillFace } from "../skills";
import { namesIn } from "./sysDoor";
import { battleMine } from "../../engine/battle";
import { bodyDue } from "../../engine/body";
import { invitesOf } from "../questView";
import { loadBoard, lockRun, needsNotice, saveBoard, type Loaded2 } from "../board";
import { peekRoom, type RoomLock } from "../rooms";

/**
 * 진입 · 블록의 문(W4-① · D6b 8장 · D11-W0-4 4-2).
 *
 * - 차례: 번호표 → 방 잠금(공지가 있는 흐름이면 세계의 열린 방 모두) → 그 방의 캐릭터 잠금 → 권한 → **볼 때 계산** → (밀린 것이 있었으면 그것만 하고 `settled`) → 엔진 → 바뀐 것만 적기 → 실시간.
 * - 무엇을 누르나(진입 번호) · 어느 블록에 답하나(보고 있던 블록 번호) · 누구로(내 캐릭터 · GM은 비움)만 받아요. 주사위 · 횟수 · 플래그는 서버가 DB의 것으로 세요(P16).
 * - 참여자에게 가는 것은 "겉"뿐이에요: 버튼 글 · 종류 · 남은 횟수 · 잠긴 문구(P2 · P3). 조건 · 숨긴 진입 · 블록 · 흐름의 안은 GM 쪽에게도 이 문으로는 안 가요(편집기는 W9-④).
 */

/** 행동 줄의 스킬에 글(효과 · 횟수 · 비용)을 채워요 — 스킬창과 같은 글(W8-①-나) */
async function withSkillText(ctx: DoorCtx, x: Loaded2, bt: BattleView | null): Promise<BattleView | null> {
  if (!bt?.mine.some((m) => m.skills.length || m.coops.length)) return bt;
  const { kit, rules } = x.l.w;
  const defs = new Map([...bt.mine.flatMap((m) => kit.skills?.(m.id) ?? []), ...(kit.bond?.coops ?? [])].map((d) => [d.id, d] as const));
  const items = await namesIn(ctx, x.r.w.id, [...defs.values()].flatMap((d) => (d.cost === "item" && d.costI ? [d.costI] : [])));
  const names = { item: (id: string) => items.get(id) ?? UT.draw.noItem, gauge: (id: string) => kit.live?.gauges.find((g) => g.id === id)?.n ?? "", ail: (id: string) => kit.ails?.get(id)?.n ?? "" };
  const say = <K extends BattleSkill>(k: K): K => { const f = skillFace(defs.get(k.id)!, kit, rules, names, k.used); return { ...k, eff: f.eff, cnt: f.cnt, cost: f.cost }; };
  return { ...bt, mine: bt.mine.map((m) => ({ ...m, skills: m.skills.map(say), coops: m.coops.map(say) })) };
}

const WHY: Record<Exclude<RunWhy, "entry_gone">, Parameters<typeof stop>[0]> = {
  locked: "entry_locked", count_end: "count_end", room_busy: "room_busy", char_busy: "char_busy", not_in_room: "not_in_room", char_dead: "char_dead",
  no_run: "run_gone", late: "late", not_yours: "not_yours", bad_pick: "bad_pick", too_fast: "too_fast", act_none: "act_none", paused: "battle_paused", running: "battle_on", item_gone: "item_gone", item_no: "item_no", skill_no: "skill_no",
  spar_off: "spar_off", spar_real: "spar_real", spar_dare: "spar_dare", spar_mut: "spar_mut", spar_day: "spar_day", spar_who: "spar_who", spar_gone: "spar_gone",
  item_nogive: "item_nogive", item_held: "item_held", item_quest: "item_quest", no_money: "no_money", no_room: "no_room", to_full: "to_full",
};
export const failOf = (why: RunWhy): Fail => (why === "entry_gone" ? NOT_FOUND : stop(WHY[why]));

type As = { as: "gm" } | { as: "char"; id: string };
/** 누구로 하나 — 캐릭터 번호면 그 방에 든 살아 있는 내 캐릭터(남의 캐릭터 = 없는 캐릭터) · 비우면 GM 쪽 */
export function whoOf(ctx: DoorCtx, r: RoomLock, char: string | null, act: "entry.press" | "run.answer"): As | Fail {
  const v = ctx.viewer;
  const base = { ...r.w.t, done: r.done };
  if (char === null) {
    const a = worldCan(v, act, { ...base, as: "gm" });
    return a.result === "ok" ? { as: "gm" } : a.result === "hidden" ? FORBIDDEN : refuse(a);
  }
  const c = r.chars.find((x) => x.id === char);
  if (!c || c.owner !== v.id) return FORBIDDEN;
  const a = worldCan(v, act, { ...base, as: "char", own: true, in_room: true, body: c.body });
  return a.result === "ok" ? { as: "char", id: c.id } : refuse(a);
}

/** 볼 때 계산 → 밀린 것이 있었으면 그것만 적고 끝(settled) · 없으면 일 */
export async function withBoard(ctx: DoorCtx, room: unknown, entry: string | null, gate: (r: RoomLock) => As | Fail | null, work: (x: Loaded2, who: As | null) => Fail | RunDone): Promise<Fail | { ok: true; data: RunDone }> {
  if (!isIdLike(room)) return NOT_FOUND;
  const notice = await needsNotice(ctx.tx, room, entry);
  const r = await lockRun(ctx, room, notice);
  if (isFail(r)) return r;
  // "열린 방을 모두 잠글까"는 잠그기 전에 읽은 것이라, 방을 잠근 뒤에 한 번 더 봐요 — 기다리는 사이에 이 방에 공지 · 일차 +1 · 세계 전체 엔딩이 든 흐름이나 제한시간이 생겼으면
  // 다른 방을 안 잠근 채 그 방들에 줄을 쓰게 돼요(잠금의 차례가 깨짐). 그때는 늦은 쪽으로 답해요 — 다시 누르면 제대로 잠가요(D11-review-4 3장 ⑦)
  if (!notice && (await needsNotice(ctx.tx, room, entry))) return stop("late");
  const who = gate(r);
  if (who && isFail(who)) return who;
  const x = await loadBoard(ctx, r);
  const kit = x.l.w.kit;
  if (settle(x.b, kit)) {
    tidyTimer(x.b, kit);
    const bad = await saveBoard(ctx, x);
    return bad ?? done({ settled: true as const, run: x.b.run?.id ?? null });
  }
  const out = work(x, who);
  if (isFail(out)) return out;
  // 블록이 멈추는 플래그를 켰으면 그 거래에서 바로 제한시간을 멈춰요(W4-③)
  tidyTimer(x.b, kit);
  const bad = await saveBoard(ctx, x);
  return bad ?? done(out);
}

/** GM이 흐름에 손댄 일이 정말 됐을 때만 기록에 한 줄(W9-⑤ — 밀린 것만 하고 끝난 요청 · 막힌 요청은 안 적어요) */
export async function logged(ctx: DoorCtx, what: "run_end" | "timer" | "battle", data: () => Raw, went: ReturnType<typeof withBoard>, room: unknown): ReturnType<typeof withBoard> {
  const r = await went;
  if (!r.ok || r.data.settled) return r;
  const [x] = (await ctx.tx`select world_id, name from app.w_rooms where id = ${room as string}`) as unknown as Raw[];
  if (x) await gmLog(ctx.tx, x.world_id as string, ctx.viewer.id, ctx.now, what, { room: x.name, ...data() });
  return r;
}

/** 이 방의 진입 버튼 줄 — 내 캐릭터마다(그 방에 든 살아 있는 것) · GM 쪽에는 GM 겉과 "진행 중" */
export const w_entries = defineDoor<{ room: unknown }, EntryView>({
  name: "w_entries",
  mode: "read",
  open: "anyone",
  // 횟수 기록(w_counters) · 도는 흐름(w_runs)은 아무도 직접 못 읽는 표라 서버 그대로 읽고, 겉만 골라 줘요(P3)
  reads: "server",
  input: (args) => ({ ok: true, value: { room: args[0] } }),
  run: async (ctx, { room }) => {
    const r = await peekRoom(ctx, room);
    if (isFail(r)) return r;
    const v = ctx.viewer;
    const gm = gmSide(r.w.t.seat) && worldCan(v, "run.force_end", r.w.t).result === "ok";
    const mine = r.chars.filter((c) => v.id !== null && c.owner === v.id && c.body !== "dead");
    const empty: EntryView = { chars: [], chips: {}, gm: null, run: null, busy: null, day: 1, timer: null, votes: [], invs: {}, due: {}, dueNext: null, battle: null, late: false };
    if (!gm && !mine.length) return done(empty);
    const x = await loadBoard(ctx, r, false);
    const kit = x.l.w.kit;
    const chips = Object.fromEntries(mine.map((c) => [c.id, chipsFor(x.b, kit, x.entries, c.id)]));
    const run = x.b.run;
    // 다 된 제작 · 거둘 칸(W7-①) — 내 캐릭터 것만(시스템 탭의 딱지)
    const due = mine.map((c) => ({ id: c.id, ...dueOf(x.b.sheets.get(c.id), kit.now, x.b.sys) }));
    // 도착해서 아직 안 읽은 편지(W7-③) — 오는 중인 것은 수에도 안 넣어요(Y122)
    const mail = new Map(
      x.b.sys.letter && mine.length
        ? ((await ctx.tx`select to_char, count(*)::int as n from app.w_letters where to_char = any(${mine.map((c) => c.id)}) and read_at is null and arrive_at <= ${ctx.now}::timestamptz group by to_char`) as unknown as Raw[]).map((m) => [m.to_char as string, Number(m.n)] as const)
        : [],
    );
    const nexts = due.flatMap((d) => (d.next === null ? [] : [d.next]));
    // 진행 중인 방: 이름은 그 사람에게 보이는 진입일 때만(숨긴 진입의 이름이 새지 않게)
    const seen = run ? Object.values(chips).flat().find((c) => c.id === run.entry) : undefined;
    return done({
      chars: mine.map((c) => ({ id: c.id, name: c.name, busy: x.b.chars.find((b) => b.id === c.id)?.busy !== null })),
      chips,
      gm: gm ? gmChipsFor(x.b, x.entries) : null,
      run: gm ? runFace(x.b) : null,
      busy: run ? { name: gm ? run.name : (seen?.name ?? null) } : null,
      // W4-③: 지금 일차(진입을 누를 때 같이 보내요 — R7) · 이 방의 제한시간 겉 · 익명 투표의 내 표(그 사람에게만 — Y57)
      day: x.b.day,
      timer: timerFace(x.b),
      votes: myVotes(x.b, mine.map((c) => c.id)),
      invs: x.b.sys.quest ? Object.fromEntries(mine.map((c): [string, number] => [c.id, invitesOf(x.b.sheets.get(c.id), kit).length]).filter(([, n]) => n > 0)) : {},
      due: Object.fromEntries(due.map((d) => ({ ...d, letter: mail.get(d.id) ?? 0 })).filter((d) => d.craft + d.farm + d.letter > 0).map((d) => [d.id, { craft: d.craft, farm: d.farm, letter: d.letter }])),
      // 전투(W8-①) — 내 캐릭터의 행동 줄(고른 행동 · 총과 탄환 · 쓸 물건)은 여기로만 가요(P4) · late = 밀린 사망 · 변이 · 증상이 있음(화면이 볼 때 계산을 불러요)
      battle: await withSkillText(ctx, x, battleMine(x.b, kit, mine.map((c) => c.id))),
      late: !r.done && x.b.chars.some((c) => { const s = x.b.sheets.get(c.id); return !!s && bodyDue(s, kit); }),
      dueNext: nexts.length ? new Date(Math.min(...nexts)).toISOString() : null,
    });
  },
});

/** 진입 누르기 — char = 누르는 내 캐릭터(비우면 GM 쪽이 시스템으로 — 조건 · 횟수 · 턴 없음) */
export const w_press = defineDoor<{ room: unknown; entry: string; char: string | null; day: number | null; key: unknown }, RunDone>({
  name: "w_press",
  mode: "write",
  open: "signed_in",
  input: (args) => {
    const char = args[2] ?? null;
    // day = 화면이 보고 있던 일차(일차 +1은 이 일차일 때만 — R7 · W4-③). 번호표는 늘 끝 — 일차 없이 넷만 오면(옛 화면) 그때의 일차
    const five = args.length >= 5;
    const day = five ? (args[3] ?? null) : null;
    const dayOk = day === null || (typeof day === "number" && Number.isInteger(day) && day >= 1 && day <= FLOW.time.dayMax);
    return isIdLike(args[1]) && (char === null || isIdLike(char)) && dayOk ? { ok: true, value: { room: args[0], entry: args[1] as string, char: char as string | null, day: day as number | null, key: five ? args[4] : args[3] } } : { ok: false, fail: invalid("entry") };
  },
  run: (ctx, input) =>
    onceDoor<RunDone>(ctx, "w_press", input.key, () =>
      withBoard(ctx, input.room, input.entry, (r) => whoOf(ctx, r, input.char, "entry.press"), (x, who) => {
        const e = x.entries.find((y) => y.id === input.entry);
        const got = press(x.b, x.l.w.kit, e, who?.as === "char" ? who.id : null, input.day);
        return got.ok ? { settled: false, run: got.run, ...(got.stuck ? { stuck: true as const } : {}) } : failOf(got.why);
      }),
    { keep: false }),
});

const ACTS = ["pick", "roll", "choose", "join", "vote", "tie", "guess", "send", "battle", "pause", "yes", "drop"] as const;
function readAct(raw: unknown): Act | null {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  if (!(ACTS as readonly unknown[]).includes(o.t)) return null;
  if (o.t === "pick") return typeof o.n === "number" && Number.isInteger(o.n) && o.n >= 0 && o.n < 16 ? { t: "pick", n: o.n } : null;
  // 투표(-1 = 기권) · 동점에서 GM이 고르기 · 퍼즐 답(글자 수 끝은 엔진이 다시 봐요)
  if (o.t === "vote" || o.t === "tie") return typeof o.n === "number" && Number.isInteger(o.n) && o.n >= (o.t === "vote" ? -1 : 0) && o.n < 64 ? { t: o.t, n: o.n } : null;
  if (o.t === "guess") return typeof o.a === "string" && o.a.length <= FLOW.puzzle.guess * 2 ? { t: "guess", a: o.a } : null;
  if (o.t === "choose") return isIdLike(o.char) ? { t: "choose", char: o.char as string } : null;
  // 떼어 보낼 사람(W5-①) — 한 명 이상 · 한 방의 끝까지
  if (o.t === "send") return Array.isArray(o.chars) && o.chars.length >= 1 && o.chars.length <= ROOM_LIMITS.chars && o.chars.every(isIdLike) ? { t: "send", chars: [...new Set(o.chars as string[])] } : null;
  // 전투의 행동(W8-①) — 보고 있던 라운드와 같이(다르면 늦었어요) · GM의 일시정지와 다시 시작
  if (o.t === "battle") {
    const a = readBattleAct(o.a);
    return a && typeof o.round === "number" && Number.isInteger(o.round) && o.round >= 1 ? { t: "battle", round: o.round, a } : null;
  }
  if (o.t === "pause") return typeof o.on === "boolean" ? { t: "pause", on: o.on } : null;
  // 변이 전투 · 대련의 [수락] · [거절](W8-②-나 · W8-③-나 — 대련이면 거는 것도)
  if (o.t === "yes") {
    const dare = o.dare === undefined ? undefined : readWant(o.dare);
    return typeof o.on === "boolean" && dare !== null ? { t: "yes", on: o.on, ...(dare ? { dare } : {}) } : null;
  }
  return { t: o.t as "roll" | "join" | "drop" };
}
/** 기다리는 블록에 답하기 — block = 보고 있던 블록(그사이 지나갔으면 late) · char = 답하는 내 캐릭터(GM 쪽은 비움) */
export const w_answer = defineDoor<{ room: unknown; block: string; act: Act; char: string | null; key: unknown }, RunDone>({
  name: "w_answer",
  mode: "write",
  open: "signed_in",
  input: (args) => {
    const act = readAct(args[2]);
    const char = args[3] ?? null;
    return act && isIdLike(args[1]) && (char === null || isIdLike(char)) ? { ok: true, value: { room: args[0], block: args[1] as string, act, char: char as string | null, key: args[4] } } : { ok: false, fail: invalid("act") };
  },
  run: (ctx, input) =>
    onceDoor<RunDone>(ctx, "w_answer", input.key, () => {
      const went = withBoard(ctx, input.room, null, (r) => whoOf(ctx, r, input.char, "run.answer"), (x, who) => {
        const got = answer(x.b, x.l.w.kit, input.block, who?.as === "char" ? who.id : null, who?.as === "gm", input.act);
        return got.ok ? { settled: false, run: x.b.run?.id ?? null } : failOf(got.why);
      });
      // GM의 전투 멈추기 · 다시 시작은 손댄 기록에(W9-⑤ — 전에는 빠져 있었어요)
      const act = input.act;
      return act.t === "pause" ? logged(ctx, "battle", () => ({ on: act.on }), went, input.room) : went;
    },
    { keep: false }),
});

/** 남은 시간이 0이 되면(화면이 불러요) — 볼 때 계산만. 그 방을 읽을 수 있는 로그인한 사람 누구나 */
export const w_tick = defineDoor<{ room: unknown; key: unknown }, RunDone>({
  name: "w_tick",
  mode: "write",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { room: args[0], key: args[1] } }),
  run: (ctx, input) =>
    onceDoor<RunDone>(ctx, "w_tick", input.key, () =>
      withBoard(
        ctx, input.room, null,
        // 완료한 방 · 완결한 세계에서는 밀린 것도 계산하지 않아요(닫힌 방에 "끝나면" 갈래의 줄이 생기지 않게 — D11-review-4 3장 ⑥)
        (r) => (r.w.status !== "live" && r.w.status !== "rest" ? stop("world_done") : r.done ? stop("room_done") : null),
        (x) => ({ settled: false, run: x.b.run?.id ?? null }),
      ),
    { keep: false }),
});

/** GM의 [강제로 끝내기] — 결과 없이 끝나고 방에 한 줄 */
export const w_run_end = defineDoor<{ room: unknown; key: unknown }, RunDone>({
  name: "w_run_end",
  mode: "write",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { room: args[0], key: args[1] } }),
  run: (ctx, input) =>
    onceDoor<RunDone>(ctx, "w_run_end", input.key, () => {
      let was = "";
      return logged(ctx, "run_end", () => ({ run: was }), withBoard(
        ctx, input.room, null,
        (r) => {
          const a = worldCan(ctx.viewer, "run.force_end", r.w.t);
          return a.result === "ok" ? null : a.result === "hidden" ? NOT_FOUND : refuse(a);
        },
        (x) => {
          was = x.b.run?.name ?? "";
          const got = voidRun(x.b, x.l.w.kit, { gm: true });
          return got.ok ? { settled: false, run: null } : failOf(got.why);
        },
      ), input.room);
    },
    { keep: false }),
});

/** GM의 [제한시간 멈추기] — 결과 없이("끝나면" 갈래 안 돎) · 방에 한 줄(W4-③ · D11-W4-3 6장 6번 — W9-⑤ GM 도구에서 당겨 옴) */
export const w_timer_stop = defineDoor<{ room: unknown; key: unknown }, RunDone>({
  name: "w_timer_stop",
  mode: "write",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { room: args[0], key: args[1] } }),
  run: (ctx, input) =>
    onceDoor<RunDone>(ctx, "w_timer_stop", input.key, () => {
      let was = "";
      return logged(ctx, "timer", () => ({ label: was }), withBoard(
        ctx, input.room, null,
        (r) => {
          const a = worldCan(ctx.viewer, "run.force_end", r.w.t);
          return a.result === "ok" ? null : a.result === "hidden" ? NOT_FOUND : refuse(a);
        },
        (x) => {
          was = x.b.timer?.label ?? "";
          const got = stopTimer(x.b, x.l.w.kit);
          return got.ok ? { settled: false, run: x.b.run?.id ?? null } : failOf(got.why);
        },
      ), input.room);
    },
    { keep: false }),
});
