import "server-only";
import type { Fail } from "@/lib/data/types";
import { NOT_FOUND, defineDoor, invalid, type DoorCtx } from "@/lib/server/door";
import { isIdLike } from "@/lib/server/ids";
import { worldCan } from "../../can";
import { readFarm, readRecipe, recipeItems, recipeWhole, farmWhole, type FarmDef, type FarmKind, type RecipeDef } from "../../crafts";
import { actLeft } from "../../engine/acts";
import { craftWhy, doCraft, gradeRows, matsNow, outCount, outsKnown, plainOut, shiftBest, takeJob, type MakeRes } from "../../engine/craft";
import { CARRY, careWait, careWhy, doCare, doClear, doPlant, doReap, plantWhy, plotNow, plotsOf, reapWhy, slotsOf } from "../../engine/farm";
import { tidyTimer } from "../../engine/flow";
import { knows } from "../../engine/know";
import { payable } from "../../engine/quest";
import { emit, settle } from "../../engine/run";
import { sumOf } from "../../engine/sheet";
import type { PlotRow, Sheet } from "../../engine/types";
import type { CharBody } from "../../keys";
import { FARM } from "../../limits";
import { dieOf, dieText } from "../../rollRules";
import { KT } from "../../textCraft";
import type { CraftView, FarmSide, FarmView, MakeDone, PlotFace, RecipeFace } from "../../types";
import { loadBoard, lockRun, saveBoard, type Loaded2 } from "../board";
import { done, isFail, onceDoor, peekWorld, stop, type Raw } from "../common";
import { peekRoom } from "../rooms";
import { loadSheets, type WorldKit } from "../sheet";
import { myChar } from "./bag";

/**
 * 제작 · 키우기의 문(W7-① · 기획서 F장 · 10장 · D11-W7-1 3장 ~ 7장).
 *
 * - 무엇을(레시피 · 칸 · 씨앗) · 누구로(내 캐릭터)만 받아요. 굴림 · 등급 · 개수 · 끝나는 때는 늘 서버가 셈해요(Y106 · Y109).
 * - 읽기 = 그 캐릭터의 주인 · GM 쪽만(가방과 같은 자격 — P5-craft · P5-farm). 안 배운 레시피는 이름 · 수도 안 보내요(Y104).
 * - 재료 · 씨앗은 캐릭터 잠금 아래에서 다시 세고 빼요(R31) · 칸 하나에 하나는 DB도 지켜요(R32). 턴으로 안 세요. 다른 방의 진행에 묶인 캐릭터는 막혀요.
 */

type At = { id: string; name: string; can: boolean; s: Sheet; w: WorldKit };
/** 읽기 문의 겉 — 그 캐릭터를 볼 수 있는 사람인가 · 켠 시스템인가 · 지금 이 방에서 할 수 있나 */
async function seat(ctx: DoorCtx, char: unknown, room: unknown, sys: "craft" | "farm"): Promise<At | Fail> {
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
  const here = at?.chars.find((x) => x.id === id);
  const l = await loadSheets(tx, w.id, [id], now, [], here ? { room: at!.id } : {});
  if (!l.w.sys[sys]) return stop(sys === "craft" ? "craft_off" : "farm_off");
  const s = l.now.get(id);
  if (!s) return NOT_FOUND;
  const can = !!at && !!here && own && worldCan(v, sys === "craft" ? "craft.act" : "farm.act", { ...w.t, done: at.done, own, in_room: true, body: here.body as CharBody }).result === "ok";
  return { id, name: c.name as string, can, s, w: l.w };
}
const iso = (t: number) => new Date(t).toISOString();
const statName = (w: WorldKit, id: string) => [...w.rules.stats, ...w.rules.traits].find((x) => x.id === id)?.n ?? "";
/** 목록 줄의 이름(물건 · 시설) */
async function namesIn(ctx: DoorCtx, world: string, ids: readonly string[]): Promise<Map<string, string>> {
  const list = [...new Set(ids)].filter((x) => x);
  if (!list.length) return new Map();
  return new Map(((await ctx.tx`select id, name from app.w_list_items where world_id = ${world} and id = any(${list})`) as unknown as Raw[]).map((r) => [r.id as string, r.name as string]));
}

/** 제작창 — 아는 레시피와 만드는 중 */
export const w_craft = defineDoor<{ char: unknown; room: unknown }, CraftView>({
  name: "w_craft",
  mode: "read",
  open: "signed_in",
  // 배운 레시피 · 만드는 중은 아무도 직접 못 읽는 표라 서버 그대로 읽고, 그 캐릭터 몫의 겉만 골라 줘요(P5-craft · Y104)
  reads: "server",
  input: (args) => ({ ok: true, value: { char: args[0], room: args[1] ?? null } }),
  run: async (ctx, { char, room }) => {
    const x = await seat(ctx, char, room, "craft");
    if (isFail(x)) return x;
    const { s, w } = x;
    const kit = w.kit;
    const all = ((await ctx.tx`select id, name, data from app.w_list_items where world_id = ${w.world} and kind = 'recipe' and not hidden order by ord, name, id`) as unknown as Raw[]).map((r) => readRecipe(r.id as string, r.name as string, r.data));
    const list = all.filter((r) => recipeWhole(r) && knows(s, r));
    const names = await namesIn(ctx, w.world, [...list.flatMap((r) => [...recipeItems(r), r.fac]), ...(s.jobs ?? []).map((j) => j.item)]);
    const n = (id: string) => names.get(id) ?? "";
    const up = sumOf(s, kit, "grade_prob").p;
    const left = actLeft(s, kit, "craft");
    // 결과가 될 물건이 목록에서 사라진 레시피는 만들 수 없어서 안 보여요
    const whole = list.filter((r) => outsKnown(r, kit.craft, ((id: string) => (names.has(id) ? {} : undefined)) as never));
    const recipes = whole.map((r): RecipeFace => {
      const g = gradeRows(r, kit.craft);
      const p = g?.how === "prob" ? shiftBest(g.rows.map((y) => y.p), up) : (g?.rows.map((y) => y.p) ?? []);
      const mats = matsNow(s, r, kit).map((m) => ({ n: n(m.i), have: m.have, need: m.need }));
      const why = craftWhy(s, r, kit);
      const c = outCount(r, !!g);
      const outs = [...new Set((g ? g.rows.map((y) => y.item) : [plainOut(r).item]).map(n))];
      return {
        id: r.id, n: r.n, mats, out: outs.join(" / ") + (c > 1 ? ` ×${c}` : ""), fac: r.where === "fac" ? { n: n(r.fac) || "시설", lv: r.facLv } : null, stat: statName(w, r.stat), dc: r.succ,
        grade: g ? { how: g.how, rows: g.rows.map((y, i) => ({ n: y.n, p: p[i]! })) } : null, mins: r.mins, learned: r.know === "learn", ready: mats.every((m) => m.have >= m.need),
        why: why === null ? null : why === "craft_mats" ? KT.craft.why.mats(mats.filter((m) => m.have < m.need)) : why === "craft_fac" ? KT.craft.why.fac(n(r.fac) || "시설", r.facLv) : why === "craft_full" ? KT.craft.why.full : why === "act_none" ? KT.craft.why.act : KT.craft.why.gone,
      };
    });
    return done({
      char: { id: x.id, name: x.name }, can: x.can, act: left !== null, die: dieText(dieOf(w.roll, "craft", null)), recipes,
      jobs: [...(s.jobs ?? [])].sort((a, b) => a.ends - b.ends || (a.id < b.id ? -1 : 1)).map((j) => ({ id: j.id, n: n(j.item) || j.rn, c: j.n, grade: j.gn, ends: iso(j.ends), done: j.ends <= kit.now })),
    });
  },
});

/** 키우기창 — 칸과 심은 것 · 지금 심을 수 있는 것(씨앗을 가진 것만) */
export const w_farm = defineDoor<{ char: unknown; room: unknown }, FarmView>({
  name: "w_farm",
  mode: "read",
  open: "signed_in",
  // 심은 칸은 아무도 직접 못 읽는 표라 서버 그대로 읽고, 그 캐릭터 몫의 겉만 골라 줘요(P5-farm)
  reads: "server",
  input: (args) => ({ ok: true, value: { char: args[0], room: args[1] ?? null } }),
  run: async (ctx, { char, room }) => {
    const x = await seat(ctx, char, room, "farm");
    if (isFail(x)) return x;
    const { s, w } = x;
    const kit = w.kit;
    // 씨앗을 가진 것만(어떤 작물이 있는지 미리 알려 주지 않게)
    const own = [...new Set(s.bag.map((b) => b.item))];
    const seeds = own.length
      ? ((await ctx.tx`select id, name, data from app.w_list_items where world_id = ${w.world} and kind = 'farm' and not hidden and data ->> 'seed' = any(${own}) order by ord, name, id`) as unknown as Raw[]).map((r) => readFarm(r.id as string, r.name as string, r.data)).filter((f) => farmWhole(f) && payable(s, f.seed, kit) > 0)
      : [];
    const plots = (s.farm ?? []).filter((p) => p.place === CARRY);
    const names = await namesIn(ctx, w.world, [...plots.flatMap((p) => { const f = kit.farm?.(p.farm); return f ? [f.fac, ...f.yield.map((y) => y.i)] : []; }), ...seeds.flatMap((f) => [f.seed, f.fac])]);
    const side = (k: FarmKind): FarmSide => {
      const mine = plotsOf(s, k);
      const slots = slotsOf(s, kit, k);
      // 칸이 줄었어도 심은 것은 보여요(거둘 수 있게)
      const at = [...new Set([...Array.from({ length: slots }, (_, i) => i), ...mine.map((p) => p.at)])].sort((a, b) => a - b);
      return {
        slots, base: kit.plots?.[k] ?? 0,
        plots: at.map((i) => { const p = mine.find((y) => y.at === i); return { at: i, p: p ? plotFace(p, kit.farm?.(p.farm), w, names) : null }; }),
        seeds: seeds.filter((f) => f.fk === k).map((f) => ({ id: f.id, n: f.n, seed: names.get(f.seed) ?? "", have: payable(s, f.seed, kit), fac: f.where === "fac" ? names.get(f.fac) || "시설" : null })),
      };
    };
    const left = actLeft(s, kit, "farm");
    return done({ char: { id: x.id, name: x.name }, can: x.can, act: left !== null, left: left === null || left > 0, die: dieText({ n: w.roll.dieN, m: w.roll.dieM }), crop: side("crop"), ani: side("ani") });
  },
});
function plotFace(p: PlotRow, f: FarmDef | undefined, w: WorldKit, names: ReadonlyMap<string, string>): PlotFace {
  const now = w.kit.now;
  const t = plotNow(p, f, now);
  const H = 3_600_000;
  return {
    id: p.id, n: f?.n ?? "", stages: f?.stages.map((y) => y.n) ?? [], stage: t.stage, say: f?.stages[Math.min(t.stage, f.stages.length - 1)]?.t ?? "", fac: f?.where === "fac" ? names.get(f.fac) || "시설" : null,
    from: iso(p.from), ends: iso(p.ends), next: iso(now + t.next), ripe: t.ripe, making: t.making,
    care: f?.care ? { n: f.careN || KT.farm.careNo, h: f.careH, b: f.careB, v: f.careV, done: p.care, from: p.careAt === null ? null : iso(p.careAt + f.careH * H), ok: !t.ripe && careWait(p, f, now) === 0 } : null,
    roll: f?.hchk ? { stat: statName(w, f.hs), dc: f.hv, half: f.failY === "half" } : null,
    out: (f?.yield ?? []).flatMap((y) => { const n = names.get(y.i); return n ? [{ n, a: y.a, b: y.b }] : []; }), one: f?.ymode === "one",
    after: f?.after ?? "gone", again: f?.after === "regrow" ? Math.max(0, f.regN - p.got) : 0, prodH: f?.prodH ?? 0,
  };
}

/* ── 쓰기 ── */

type In = { room: unknown; char: unknown; what: unknown; key: unknown };
type Work = { x: Loaded2; me: string; s: Sheet };
/** 쓰기 문의 겉: 번호표 → 방 잠금 → 내 캐릭터인가 → 캐릭터 잠금 · 판 싣기 → 볼 때 계산(밀린 것만 했으면 settled) → 묶임 → 일 → 적기 */
function makeDoor(ctx: DoorCtx, name: string, sys: "craft" | "farm", input: In, items: readonly string[], work: (w: Work) => Fail | MakeRes | null) {
  return onceDoor<MakeDone>(ctx, name, input.key, async () => {
    if (!isIdLike(input.room)) return NOT_FOUND;
    const r = await lockRun(ctx, input.room, false);
    if (isFail(r)) return r;
    const me = await myChar(ctx, r, input.char, sys === "craft" ? "craft.act" : "farm.act");
    if (isFail(me)) return me;
    const x = await loadBoard(ctx, r, true, { items });
    const kit = x.l.w.kit;
    if (settle(x.b, kit)) {
      tidyTimer(x.b, kit);
      return (await saveBoard(ctx, x)) ?? done({ settled: true });
    }
    if (!x.b.sys[sys]) return stop(sys === "craft" ? "craft_off" : "farm_off");
    const c = x.b.chars.find((y) => y.id === me.id);
    const s = x.b.sheets.get(me.id);
    if (!c?.alive || !s) return stop("char_dead");
    if (c.busy) return stop("char_busy");
    const got = work({ x, me: me.id, s });
    if (got && isFail(got)) return got;
    tidyTimer(x.b, kit);
    return (await saveBoard(ctx, x)) ?? done({ settled: false, ...(got && !isFail(got) && got.text ? { res: got } : {}) });
  });
}
const io = { mode: "write" as const, open: "signed_in" as const };
const input3 = (args: unknown[]) => (isIdLike(args[2]) ? { ok: true as const, value: { room: args[0], char: args[1], what: args[2] as string, key: args[3] } } : { ok: false as const, fail: invalid("id") });
const tell = (x: Loaded2, text: string, to: string[]) => emit(x.b, x.l.w.kit, { room: x.b.room, kind: "sys", scope: "chars", to, by: null, name: "", text });

/** 만들기 — 레시피 번호만. 재료 · 판정 · 등급은 서버가(Y105 · Y106 · R31) */
export const w_craft_make = defineDoor<In & { what: string }, MakeDone>({
  ...io,
  name: "w_craft_make",
  input: input3,
  run: (ctx, input) =>
    makeDoor(ctx, "w_craft_make", "craft", input, [input.what], ({ x, me, s }) => {
      const kit = x.l.w.kit;
      const r: RecipeDef | undefined = kit.recipe?.(input.what);
      const why = craftWhy(s, r, kit);
      if (why) return stop(why);
      if (!outsKnown(r!, kit.craft, kit.item)) return stop("craft_gone");
      return doCraft(x.b, kit, r!, me);
    }),
});

/** 완성품 받기 — 다 된 것만 · 가방에 다 들어가야(Y107) */
export const w_craft_take = defineDoor<In & { what: string }, MakeDone>({
  ...io,
  name: "w_craft_take",
  input: input3,
  run: (ctx, input) =>
    makeDoor(ctx, "w_craft_take", "craft", input, [], ({ x, me, s }) => {
      const got = takeJob(s, input.what, x.l.w.kit);
      if (!got.ok) return stop(got.why);
      x.b.sheets.set(me, got.s);
      tell(x, KT.line.took(s.name, got.it.n, got.job.n), [me]);
      return null;
    }),
});

/** 심기 · 넣기 — 무엇을(키울 것) · 몇 번째 칸에(Y108 · R32) */
export const w_farm_plant = defineDoor<In & { what: string; at: number }, MakeDone>({
  ...io,
  name: "w_farm_plant",
  input: (args) => {
    const at = args[3];
    return isIdLike(args[2]) && typeof at === "number" && Number.isInteger(at) && at >= 0 && at < FARM.slots ? { ok: true, value: { room: args[0], char: args[1], what: args[2] as string, at, key: args[4] } } : { ok: false, fail: invalid("at") };
  },
  run: (ctx, input) =>
    makeDoor(ctx, "w_farm_plant", "farm", input, [input.what], ({ x, me, s }) => {
      const kit = x.l.w.kit;
      const f = kit.farm?.(input.what);
      const why = plantWhy(s, f, input.at, kit);
      if (why) return stop(why);
      doPlant(x.b, kit, f!, me, input.at);
      return null;
    }),
});
const plotOf = (s: Sheet, id: string): PlotRow | undefined => (s.farm ?? []).find((p) => p.id === id && p.place === CARRY);

export const w_farm_care = defineDoor<In & { what: string }, MakeDone>({
  ...io,
  name: "w_farm_care",
  input: input3,
  run: (ctx, input) =>
    makeDoor(ctx, "w_farm_care", "farm", input, [], ({ x, me, s }) => {
      const kit = x.l.w.kit;
      const p = plotOf(s, input.what);
      const f = p && kit.farm?.(p.farm);
      const why = careWhy(s, p, f, kit);
      if (why) return stop(why);
      doCare(x.b, kit, f!, p!, me);
      return null;
    }),
});
export const w_farm_reap = defineDoor<In & { what: string }, MakeDone>({
  ...io,
  name: "w_farm_reap",
  input: input3,
  run: (ctx, input) =>
    makeDoor(ctx, "w_farm_reap", "farm", input, [], ({ x, me, s }) => {
      const kit = x.l.w.kit;
      const p = plotOf(s, input.what);
      const f = p && kit.farm?.(p.farm);
      const why = reapWhy(p, f, kit.now);
      if (why) return stop(why);
      return doReap(x.b, kit, f!, p!, me);
    }),
});
/** 비우기 — 되돌릴 수 없고 씨앗은 안 돌아와요(화면이 한 번 물어요 · D11-W7-1 7장 8번) */
export const w_farm_clear = defineDoor<In & { what: string }, MakeDone>({
  ...io,
  name: "w_farm_clear",
  input: input3,
  run: (ctx, input) =>
    makeDoor(ctx, "w_farm_clear", "farm", input, [], ({ x, me, s }) => {
      const p = plotOf(s, input.what);
      if (!p) return stop("farm_empty");
      doClear(x.b, x.l.w.kit, x.l.w.kit.farm?.(p.farm), p, me);
      return null;
    }),
});
