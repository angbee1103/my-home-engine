import type { BattleAct } from "@/lib/world/battleCard";
import { battleMine } from "@/lib/world/engine/battle";
import { fighting, type Act, type Board } from "@/lib/world/engine/run";
import type { Kit } from "@/lib/world/engine/types";
import { BAR } from "@/lib/world/limits";
import { BARS } from "@/lib/world/keys";
import { load } from "@/lib/world/try/board";
import { MATES, ME, type How, type TryBase, type TryReq } from "@/lib/world/try/form";
import { startTry, type TryState } from "@/lib/world/try/state";
import { nextDue, step } from "@/lib/world/try/step";
import { tapeOf } from "@/lib/world/try/tape";
import { tryWorld, type TryWorld } from "@/lib/world/try/world";
import { diceOf, type Rng } from "./gen";
import { validSteps, type Sim } from "./sim";

/**
 * GM 화면이 만든 세계를 **시험 플레이의 엔진으로 끝까지 눌러 보는 쪽**(9단계 뒤 검토 · D11-review-9 2장 · 28 문서 8-3 "넓혀 가기").
 *
 * 시험 플레이는 놀 때와 같은 엔진 · 같은 "세계 자료 → 엔진의 모양"(lib/world/kit)을 지나요(tests/db/world-try.test.ts가 같은 답인지 지켜요).
 * 그래서 GM 화면의 문으로 저장한 세계의 자료(TryBase)를 받아 여기서 돌려 보면, 그 세계에서 놀 때 서버가 오류를 낼 조합을 DB 없이 빠르게 찾을 수 있어요.
 *
 * 늘 지켜야 하는 것(28 문서 8-3의 번호):
 *   ③ 엔진이 오류를 던지지 않음(자료를 엔진의 모양으로 바꿀 때 · 시작할 때 · 걸음마다 · 판을 실을 때)
 *   ① 언젠가는 끝남 — 사람의 답 · 시간 보내기 · (막다른 기다림이면) GM의 [강제로 끝내기]로 STEPS걸음 안에
 *   ② 끝난 뒤 흐름 0 · 제한시간 0
 *   판의 모양 — 상태는 0 ~ 100 · 돈과 개수는 0 이상 · 숫자가 아닌 값(NaN) 없음
 */
export class GmBroken extends Error {
  constructor(public code: string, msg: string) {
    super(`[${code}] ${msg}`);
  }
}
const STEPS = 160;
const HOWS: How[] = [{ judge: "roll", luck: "roll" }, { judge: "roll", luck: "roll" }, { judge: "ok", luck: "roll" }, { judge: "fail", luck: "roll" }];

/** 엔진이 던진 오류를 어디서 났는지와 같이 */
function guard<T>(what: () => string, run: () => T): T {
  try {
    return run();
  } catch (e) {
    if (e instanceof GmBroken) throw e;
    const err = e as Error;
    throw new GmBroken("3-오류", `${what()} — ${err.message}\n${(err.stack ?? "").split("\n").slice(1, 6).join("\n")}`);
  }
}
const view = (w: TryWorld, st: TryState, how: How, room = st.at) => load({ w, s: structuredClone(st), by: tapeOf([], how, () => 1) }, room);

/** 판의 모양 — 방마다 실어 보고(실을 때 오류가 나면 놀이 화면이 안 열려요) 캐릭터의 값이 범위 안인지 */
function shapeOk(w: TryWorld, st: TryState, how: How, at: () => string): void {
  for (const room of st.rooms) guard(() => `${at()} · 방 ${room.id}의 판 싣기`, () => view(w, st, how, room.id));
  for (const s of st.sheets.values()) {
    const bad = (what: string) => { throw new GmBroken("3-모양", `${at()} · ${s.id}의 ${what}`); };
    for (const k of BARS) if (!(s.bars[k] >= BAR.min && s.bars[k] <= BAR.max)) bad(`상태 ${k} = ${s.bars[k]}`);
    if (!(s.money >= 0) || !Number.isFinite(s.money)) bad(`돈 = ${s.money}`);
    for (const x of s.bag) if (!(x.n >= 1) || !Number.isInteger(x.n)) bad(`가방 ${x.item} × ${x.n}`);
    for (const [k, v] of Object.entries(s.stats)) if (!Number.isFinite(v)) bad(`스탯 ${k} = ${v}`);
    for (const f of s.fx) if (!Number.isFinite(f.amt)) bad(`효과 ${f.k} = ${f.amt}`);
  }
}

/** 전투에서 고를 수 있는 것 — 행동 줄이 주는 것 안에서(아이템 · 스킬 · 회복도) */
export function battleActs(b: Board, kit: Kit, r: Rng): { char: string; act: Act }[] {
  const run = b.run!;
  const w = run.wait!;
  if (w.t !== "battle") return [];
  const foes = w.foes.filter((f) => f.hp > 0).map((f) => f.id);
  return fighting(run).filter((c) => !w.acts[c]).map((c) => {
    const m = battleMine(b, kit, [c])?.mine[0];
    const foe = foes.length && r.chance(0.7) ? r.pick(foes) : null;
    const pool: BattleAct[] = [{ t: "hit", foe }, { t: "hit", foe }, { t: "flee" }];
    if (m?.gun) pool.push({ t: "gun", foe, ammo: m.gun.ammo[0]?.id ?? null });
    for (const h of m?.heals ?? []) pool.push({ t: "heal", k: h.k, to: c, lv: 0 });
    for (const k of m?.skills ?? []) if (!k.why) pool.push({ t: "skill", id: k.id, to: k.aims ? [c] : [], foes: k.foes && foes.length ? [foes[0]!] : [] });
    for (const i of m?.items ?? []) pool.push({ t: "item", row: i.row, ...((i.aims ?? 1) > 1 ? { to: null, tos: [c] } : { to: i.aim ? c : null }) });
    return { char: c, act: { t: "battle", round: w.round, a: r.pick(pool) } as Act };
  });
}

export type Walked = { runs: number; steps: number; ends: number; waits: Record<string, number> };
export type WalkOpt = { /** 눌러 볼 진입 수의 끝 */ entries?: number; /** 장소를 옮겨 보는 수 */ moves?: number };

/** 받은 자료로 세계를 만들고 — 진입을 골라 하나씩 끝까지 */
export function walk(t: TryBase, r: Rng, seed: number, o: WalkOpt = {}): Walked {
  const w = guard(() => "세계 자료를 엔진의 모양으로", () => tryWorld(t, t.entries, t.flags));
  const out: Walked = { runs: 0, steps: 0, ends: 0, waits: {} };
  const ids = [...w.order];
  const pick = ids.length <= (o.entries ?? 24) ? ids : Array.from({ length: o.entries ?? 24 }, () => r.pick(ids));
  const places = w.set.list.filter((p) => !p.isArea).map((p) => p.id);
  const now = 1_800_000_000_000;
  for (const id of pick) {
    const how = r.pick(HOWS);
    const open = w.open.get(id)!;
    const place = open.place && w.set.by.has(open.place) ? open.place : places.length && r.chance(0.8) ? r.pick(places) : "";
    const tzN = Array.isArray((w.raw as { tzN?: unknown }).tzN) ? ((w.raw as { tzN: unknown[] }).tzN.length || 1) : 1;
    let n = 0;
    const at = () => `진입 〈${open.n}〉(${id}) · ${n}번째 걸음`;
    let st = guard(() => `${at()} · 시작`, () => startTry(w, { ...how, place, entry: "", who: "even", mates: r.int(0, 3), stats: {}, bars: {}, bag: [], copy: "", day: r.pick([1, 1, 2, 5]), tz: r.int(0, tzN - 1), lv: r.chance(0.5) ? Object.fromEntries(w.base.facs.map(([f]) => [f, r.int(0, 2)])) : {}, on: t.flags.filter(() => r.chance(0.2)).map((f) => f.id) }, null, now));
    const go = (q: TryReq): boolean => {
      n++;
      out.steps++;
      const got = guard(() => `${at()} · ${JSON.stringify(q).slice(0, 300)}`, () => step(w, st, q, how, [], { roll: diceOf(r) }));
      if (got.ok) st = got.st;
      else if ("ask" in got) throw new GmBroken("3-물음", `${at()} · 정하지 않은 물음이 나왔어요`);
      return got.ok;
    };
    shapeOk(w, st, how, at);
    out.runs++;
    go({ t: "press", entry: id, char: ME, force: r.chance(0.75) });
    for (let i = 0; i < (o.moves ?? 1); i++) if (places.length && r.chance(0.3)) go({ t: "move", to: r.pick(places), force: r.chance(0.5) });
    for (;;) {
      if (n > STEPS) throw new GmBroken("1-끝나지 않음", `${at()} · ${STEPS}걸음 안에 안 끝났어요(${st.rooms.map((x) => x.run?.wait?.t ?? (x.timer ? "제한시간" : "-")).join(" · ")})`);
      const busy = st.rooms.find((x) => x.run || x.timer);
      if (!busy) break;
      st.at = busy.id;
      const x = view(w, st, how, busy.id);
      const wait = x.b.run?.wait;
      if (wait) out.waits[wait.t] = (out.waits[wait.t] ?? 0) + 1;
      const p = r.int(0, 99);
      const due = nextDue(st);
      if (p < 3) { go({ t: "end" }); out.ends++; continue; }
      if (due && p < 18) { go({ t: "wait", ms: due.ms + 1 }); continue; }
      if (!x.b.run && busy.timer) { go(p < 40 ? { t: "timer" } : { t: "wait", ms: (due?.ms ?? 0) + 1 }); continue; }
      const fake = { board: x.b, now: st.now, fightKit: () => x.kit, p: { item: "" } } as unknown as Sim;
      const ok = wait?.t === "battle" && wait.left === null && !wait.spar ? battleActs(x.b, x.kit, r).map((a) => ({ t: "answer" as const, block: wait.block, char: a.char, act: a.act })) : guard(() => `${at()} · 바른 답 고르기`, () => validSteps(fake, r)).flatMap((s) => (s.t === "req" && s.req.t === "answer" ? [{ t: "answer" as const, block: s.req.block, char: s.req.char, act: s.req.act }] : []));
      if (ok.length && go(r.pick(ok))) continue;
      if (due) { go({ t: "wait", ms: due.ms + 1 }); continue; }
      // 사람의 답으로도 시간으로도 안 끝나는 자리 — GM이 끝내요(끝낼 수는 있어야 해요)
      out.ends++;
      if (!go({ t: "end" }) && !go({ t: "timer" })) throw new GmBroken("1-끝나지 않음", `${at()} · GM의 [강제로 끝내기]도 안 돼요(${wait?.t ?? "제한시간"})`);
    }
    if (st.rooms.some((x) => x.run || x.timer)) throw new GmBroken("2-잠금", `${at()} · 끝났는데 흐름 · 제한시간이 남았어요`);
    // 끝난 뒤 — 하루를 넘기고 · 가방의 것을 하나 써 보고 · 판의 모양
    if (r.chance(0.3)) go({ t: "day", to: st.day + 1 });
    const me = st.sheets.get(ME);
    const row = me?.alive && me.bag.length && r.chance(0.5) ? r.pick(me.bag) : null;
    if (row) go(row.slot === null ? { t: "use", char: ME, row: row.id, to: r.chance(0.5) ? [ME] : [r.pick([ME, ...MATES.filter((m) => st.sheets.has(m))])], n: 1 } : { t: "off", char: ME, row: row.id });
    shapeOk(w, st, how, at);
  }
  void seed;
  return out;
}
