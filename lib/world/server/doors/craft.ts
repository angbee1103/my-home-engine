import "server-only";
import type { Fail } from "@/lib/data/types";
import { defineDoor, invalid, type DoorCtx } from "@/lib/server/door";
import { isIdLike } from "@/lib/server/ids";
import { readFarm, readRecipe, recipeItems, recipeWhole, farmWhole, type FarmDef, type FarmKind, type RecipeDef } from "../../crafts";
import { actLeft } from "../../engine/acts";
import { craftWhy, doCraft, gradeRows, matsNow, outCount, outsKnown, plainOut, shiftBest, takeJob, type MakeRes } from "../../engine/craft";
import { CARRY, careWait, careWhy, doCare, doClear, doPlant, doReap, plantWhy, plotNow, plotsOf, reapWhy, slotsOf } from "../../engine/farm";
import { knows } from "../../engine/know";
import { payable } from "../../engine/quest";
import { campSlots } from "../../engine/base";
import { facLv, facName } from "../../engine/facLv";
import { emit } from "../../engine/run";
import { sumOf } from "../../engine/sheet";
import type { PlotRow, Sheet } from "../../engine/types";
import { FARM } from "../../limits";
import { dieOf, dieText } from "../../rollRules";
import { KT } from "../../textCraft";
import type { CraftView, FarmSide, FarmView, MakeDone, PlotFace, RecipeFace } from "../../types";
import type { Loaded2 } from "../board";
import { done, isFail, stop, type Raw } from "../common";
import type { WorldKit } from "../sheet";
import { namesIn, seat, sysDoor, type In, type Work } from "./sysDoor";
import { shotFace } from "../../fit";

/**
 * 제작 · 키우기의 문(W7-① · 기획서 F장 · 10장 · D11-W7-1 3장 ~ 7장).
 *
 * - 무엇을(레시피 · 칸 · 씨앗) · 누구로(내 캐릭터)만 받아요. 굴림 · 등급 · 개수 · 끝나는 때는 늘 서버가 셈해요(Y106 · Y109).
 * - 읽기 = 그 캐릭터의 주인 · GM 쪽만(가방과 같은 자격 — P5-craft · P5-farm). 안 배운 레시피는 이름 · 수도 안 보내요(Y104).
 * - 재료 · 씨앗은 캐릭터 잠금 아래에서 다시 세고 빼요(R31) · 칸 하나에 하나는 DB도 지켜요(R32). 턴으로 안 세요. 다른 방의 진행에 묶인 캐릭터는 막혀요.
 */

const iso = (t: number) => new Date(t).toISOString();
const statName = (w: WorldKit, id: string) => [...w.rules.stats, ...w.rules.traits].find((x) => x.id === id)?.n ?? "";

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
    const names = await namesIn(ctx, w.world, [...list.flatMap(recipeItems), ...(s.jobs ?? []).map((j) => j.item)]);
    const n = (id: string) => names.get(id) ?? "";
    const up = sumOf(s, kit, "grade_prob").p;
    const left = actLeft(s, kit, "craft");
    // 결과가 될 물건이 목록에서 사라진 레시피는 만들 수 없어서 안 보여요
    const whole = list.filter((r) => outsKnown(r, kit.craft, ((id: string) => (names.has(id) ? {} : undefined)) as never));
    const recipes = whole.map((r): RecipeFace => {
      const g = gradeRows(r, kit.craft);
      const p = g?.how === "prob" ? shiftBest(g.rows.map((y) => y.p), up) : (g?.rows.map((y) => y.p) ?? []);
      const mats = matsNow(s, r, kit).map((m) => ({ n: n(m.i), have: m.have, need: m.need }));
      const why = craftWhy(s, r, kit, x.place);
      const fac = r.where === "fac" ? facName(kit, r.fac, "시설") : "";
      const c = outCount(r, !!g);
      const outs = [...new Set((g ? g.rows.map((y) => y.item) : [plainOut(r).item]).map(n))];
      return {
        id: r.id, n: r.n, mats, out: outs.join(" / ") + (c > 1 ? ` ×${c}` : ""), fac: r.where === "fac" ? { id: r.fac, n: fac, lv: r.facLv } : null, stat: statName(w, r.stat), dc: r.succ,
        grade: g ? { how: g.how, rows: g.rows.map((y, i) => ({ n: y.n, p: p[i]! })) } : null, mins: r.mins, learned: r.know === "learn", ready: mats.every((m) => m.have >= m.need),
        why: why === null ? null : why === "craft_mats" ? KT.craft.why.mats(mats.filter((m) => m.have < m.need)) : why === "craft_fac" ? KT.craft.why.fac(fac, r.facLv) : why === "craft_full" ? KT.craft.why.full : why === "act_none" ? KT.craft.why.act : KT.craft.why.gone,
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
    // 데리고 다니는 칸 · 지금 있는 베이스캠프의 칸(W7-② — 다른 베이스캠프의 것은 "거둘 것 N칸"만)
    const here = x.place && kit.base?.on && kit.base.camps.has(x.place) ? x.place : null;
    const plots = (s.farm ?? []).filter((p) => p.place === CARRY || p.place === here);
    const names = await namesIn(ctx, w.world, [...plots.flatMap((p) => { const f = kit.farm?.(p.farm); return f ? f.yield.map((y) => y.i) : []; }), ...seeds.map((f) => f.seed)]);
    const side = (k: FarmKind, place: string): FarmSide => {
      const mine = plotsOf(s, k, place);
      const slots = slotsOf(s, kit, k, place);
      // 칸이 줄었어도 심은 것은 보여요(거둘 수 있게)
      const at = [...new Set([...Array.from({ length: slots }, (_, i) => i), ...mine.map((p) => p.at)])].sort((a, b) => a - b);
      return {
        slots, base: kit.plots?.[k] ?? 0,
        plots: at.map((i) => { const p = mine.find((y) => y.at === i); return { at: i, p: p ? plotFace(p, kit.farm?.(p.farm), w, names) : null }; }),
        // fac = 이 칸에는 못 심는 까닭이 되는 시설(시설에서만 키우는 것 — 그 시설을 지은 베이스캠프의 칸이면 심어요)
        seeds: seeds.filter((f) => f.fk === k).map((f) => ({ id: f.id, n: f.n, seed: names.get(f.seed) ?? "", have: payable(s, f.seed, kit), fac: f.where === "fac" && (place === CARRY || facLv(kit, f.fac, place) < 1) ? facName(kit, f.fac, "시설") : null })),
      };
    };
    // 다른 베이스캠프에서 다 자란 것 — 어디에 몇 칸인지만(D11-W7-2 7장 14번 · 자기가 심은 곳이라 이름은 알아요)
    const far = new Map<string, number>();
    for (const p of s.farm ?? []) if (p.place !== CARRY && p.place !== here && p.ends <= kit.now) far.set(p.place, (far.get(p.place) ?? 0) + 1);
    const ids = [...far.keys(), ...(here ? [here] : [])];
    const places = ids.length ? new Map(((await ctx.tx`select id, name from app.w_places where world_id = ${w.world} and id = any(${ids})`) as unknown as Raw[]).map((r) => [r.id as string, r.name as string])) : new Map<string, string>();
    const left = actLeft(s, kit, "farm");
    return done({
      char: { id: x.id, name: x.name }, can: x.can, act: left !== null, left: left === null || left > 0, die: dieText({ n: w.roll.dieN, m: w.roll.dieM }), crop: side("crop", CARRY), ani: side("ani", CARRY),
      camp: here ? { n: places.get(here) ?? "", crop: side("crop", here), ani: side("ani", here), open: campSlots(s, kit, "crop", here) + campSlots(s, kit, "ani", here) > 0 || plots.some((p) => p.place === here) } : null,
      away: [...far].map(([p, n]) => ({ place: places.get(p) ?? "", n })).filter((a) => a.place),
    });
  },
});
function plotFace(p: PlotRow, f: FarmDef | undefined, w: WorldKit, names: ReadonlyMap<string, string>): PlotFace {
  const now = w.kit.now;
  const t = plotNow(p, f, now);
  const H = 3_600_000;
  return {
    id: p.id, n: f?.n ?? "", ...shotFace(f, f?.stages[Math.min(t.stage, f.stages.length - 1)]), stages: f?.stages.map((y) => y.n) ?? [], stage: t.stage, say: f?.stages[Math.min(t.stage, f.stages.length - 1)]?.t ?? "", fac: f?.where === "fac" ? facName(w.kit, f.fac, "시설") : null,
    from: iso(p.from), ends: iso(p.ends), next: iso(now + t.next), ripe: t.ripe, making: t.making,
    care: f?.care ? { n: f.careN || KT.farm.careNo, h: f.careH, b: f.careB, v: f.careV, done: p.care, from: p.careAt === null ? null : iso(p.careAt + f.careH * H), ok: !t.ripe && careWait(p, f, now) === 0 } : null,
    roll: f?.hchk ? { stat: statName(w, f.hs), dc: f.hv, half: f.failY === "half" } : null,
    out: (f?.yield ?? []).flatMap((y) => { const n = names.get(y.i); return n ? [{ n, a: y.a, b: y.b }] : []; }), one: f?.ymode === "one",
    after: f?.after ?? "gone", again: f?.after === "regrow" ? Math.max(0, f.regN - p.got) : 0, prodH: f?.prodH ?? 0,
  };
}

/* ── 쓰기 ── */

/** 일의 답(결과 글)을 문의 답으로 */
const makeDoor = (ctx: DoorCtx, name: string, sys: "craft" | "farm", input: In, items: readonly string[], work: (w: Work) => Fail | MakeRes | null) =>
  sysDoor(ctx, name, sys, input, items, (w) => {
    const got = work(w);
    return got === null ? {} : isFail(got) ? got : { res: got };
  });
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
      const why = craftWhy(s, r, kit, x.b.place);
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

/** 심기 · 넣기 — 무엇을(키울 것) · 몇 번째 칸에(Y108 · R32) · camp = 지금 있는 베이스캠프의 칸에(W7-② — 어느 베이스캠프인지는 방의 장소로 서버가 정해요) */
export const w_farm_plant = defineDoor<In & { what: string; at: number; camp: boolean }, MakeDone>({
  ...io,
  name: "w_farm_plant",
  input: (args) => {
    const at = args[3];
    // 번호표는 늘 끝 — 다섯만 오면(옛 화면) 데리고 다니는 칸
    const six = args.length >= 6;
    if (six && typeof args[4] !== "boolean") return { ok: false, fail: invalid("camp") };
    return isIdLike(args[2]) && typeof at === "number" && Number.isInteger(at) && at >= 0 && at < FARM.slots ? { ok: true, value: { room: args[0], char: args[1], what: args[2] as string, at, camp: six && args[4] === true, key: six ? args[5] : args[4] } } : { ok: false, fail: invalid("at") };
  },
  run: (ctx, input) =>
    makeDoor(ctx, "w_farm_plant", "farm", input, [input.what], ({ x, me, s }) => {
      const kit = x.l.w.kit;
      const f = kit.farm?.(input.what);
      const place = input.camp ? (x.b.place ?? "") : CARRY;
      if (input.camp && !place) return stop("farm_away");
      const why = plantWhy(s, f, input.at, kit, place);
      if (why) return stop(why);
      doPlant(x.b, kit, f!, me, input.at, place);
      return null;
    }),
});
/** 그 칸 — 베이스캠프의 칸은 지금 이 방이 그 베이스캠프일 때만(Y117). 다른 베이스캠프의 것이면 "farm_away" */
const plotOf = (s: Sheet, id: string, place: string | null): PlotRow | undefined | Fail => {
  const p = (s.farm ?? []).find((y) => y.id === id);
  return p && p.place !== CARRY && p.place !== place ? stop("farm_away") : p;
};

export const w_farm_care = defineDoor<In & { what: string }, MakeDone>({
  ...io,
  name: "w_farm_care",
  input: input3,
  run: (ctx, input) =>
    makeDoor(ctx, "w_farm_care", "farm", input, [], ({ x, me, s }) => {
      const kit = x.l.w.kit;
      const p = plotOf(s, input.what, x.b.place);
      if (isFail(p)) return p;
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
      const p = plotOf(s, input.what, x.b.place);
      if (isFail(p)) return p;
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
      const p = plotOf(s, input.what, x.b.place);
      if (isFail(p)) return p;
      if (!p) return stop("farm_empty");
      doClear(x.b, x.l.w.kit, x.l.w.kit.farm?.(p.farm), p, me);
      return null;
    }),
});
