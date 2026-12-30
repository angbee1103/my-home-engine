import "server-only";
import { memberish } from "@/lib/auth/can";
import type { Fail } from "@/lib/data/types";
import { NOT_FOUND, defineDoor, invalid, type DoorCtx } from "@/lib/server/door";
import { isIdLike, newId } from "@/lib/server/ids";
import { facItems, boxSetOf, paysOf, readFacility, type BoxSet, type FacilityDef, type PayFrom } from "../../bases";
import { gmSide, worldCan } from "../../can";
import { amountOf } from "../../engine/apply";
import { freeOf } from "../../engine/bag";
import { buildNo, doBuild, facEffects, facsHere, newEntries, type BuildNo } from "../../engine/base";
import { facLv, facName } from "../../engine/facLv";
import { tidyTimer } from "../../engine/flow";
import { moveFree } from "../../engine/quest";
import { emit, settle, type Board } from "../../engine/run";
import { storeDrop, storePut, storeTake, type StoreRow } from "../../engine/store";
import type { BagRow, Effect, Kit, Sheet } from "../../engine/types";
import type { AskCard } from "../../flowCards";
import { ASK, STORE, TRADE } from "../../limits";
import type { CharRules } from "../../rules";
import { ET } from "../../textBase";
import { fxText } from "../../textEffect";
import { catsIn } from "../../bag";
import type { AskDone, BaseView, FacFace, MakeDone, StoreFace, StoreView } from "../../types";
import { addAsk, askCount, askOf, closeAsk, sweepAsk, waitingBuilds, type AskRow } from "../asks";
import { campNews, levelsNow, lockBase, saveLevel, saveStore, storeItems, storeLog, storeLogs, storeRows } from "../base";
import { loadBoard, lockRun, saveBoard, type Loaded2 } from "../board";
import { done, isFail, onceDoor, refuse, stop, type Raw } from "../common";
import { sendRoomNews } from "../live";
import type { WorldKit } from "../sheet";
import { seat, sysDoor, type In, type Out, type Work } from "./sysDoor";

/**
 * 거점 · 공동 창고의 문(W7-② · 기획서 10장 · D11 8-6 · 8-7 · D11-W7-2).
 *
 * - 무엇을(시설 · 물건) · 몇 개 · 어디서 낼지 · 누구로(내 캐릭터)만 받아요. 다음 레벨 · 비용 · 효과 · 칸은 늘 서버가 셈해요(Y116).
 * - 읽기 = 그 캐릭터의 주인 · GM 쪽만 — 구경꾼 · 세계 밖 사람은 창이 아예 없어요(Y113). 숨긴 시설 · 여기 못 짓는 시설 · 플래그 이름 · "숨김" 진입의 이름은 안 보내요(Y114).
 * - 쓰기는 방 → 캐릭터 → 거점(lockBase)의 차례로 잠그고, 잠근 뒤에 레벨 · 창고를 다시 읽어요(R13 · R33 · R34).
 * - "GM 승인"으로 정한 것은 부탁 카드만 남겨요. 비용 · 물건은 GM이 [승인]하는 순간 다시 세고 빼요(Y121).
 */

const even = (kit: Kit): Kit => ({ ...kit, roll: (n, m) => Math.round((n * (m + 1)) / 2) });
/** 효과 줄을 글로 — "제작 성공률 +5% · 키우기 칸 +1" */
const sayFx = (list: readonly Effect[], s: Sheet, kit: Kit, rules: CharRules): string => list.map((e) => fxText({ k: e.k, pick: e.pick, amt: amountOf(e, s, s, even(kit)), unit: e.unit }, rules)).join(" · ");
const facDef = async (ctx: DoorCtx, world: string, id: unknown): Promise<FacilityDef | undefined> => {
  const [r] = isIdLike(id) ? ((await ctx.tx`select id, name, data, hidden from app.w_list_items where id = ${id} and world_id = ${world} and kind = 'facility'`) as unknown as Raw[]) : [];
  return r ? readFacility(r.id as string, r.name as string, r.data, r.hidden === true) : undefined;
};
/** 못 짓는 까닭을 글로(누른 사람에게 — 자기 가방 · 창고의 수라 본인에게만 가요) */
function sayNo(no: BuildNo, from: PayFrom, w: WorldKit): string {
  const T = ET.base.why;
  if (no.why === "base_cost") return [no.lack.length ? T.lack(from, no.lack) : "", no.coin ? T.coin(no.coin.have, no.coin.need, w.lists.coin) : ""].filter((x) => x).join(" · ");
  if (no.why === "base_cond") return needText(no, w.kit) || T.cond;
  return T.gone;
}
/** 다른 시설의 레벨이 모자란 줄만 까닭을 알려 줘요(D11-W7-2 7장 5번) — 숨긴 시설 · 다른 베이스캠프의 것 · "이상"이 아닌 줄은 안 알려 줘요 */
function needText(no: Extract<BuildNo, { why: "base_cond" }>, kit: Kit): string {
  const c = no.need;
  const n = c?.what === "fac" && c.cmp === "ge" && (c.at ?? "here") === "here" ? facName(kit, c.name, "") : "";
  return n ? ET.base.why.fac(n, c!.val) : "";
}

/** 거점창 — 지금 보는 방의 베이스캠프 것만(D11 8-6) */
export const w_base = defineDoor<{ char: unknown; room: unknown }, BaseView>({
  name: "w_base",
  mode: "read",
  open: "signed_in",
  // 시설 레벨 · 창고는 아무도 직접 못 읽는 표라 서버 그대로 읽고, 그 캐릭터에게 보이는 겉만 골라 줘요(Y113 · Y114)
  reads: "server",
  input: (args) => ({ ok: true, value: { char: args[0], room: args[1] ?? null } }),
  run: async (ctx, { char, room }) => {
    const x = await seat(ctx, char, room, "base");
    if (isFail(x)) return x;
    const isGm = x.room !== null && gmSide(x.room.w.t.seat) && memberish(ctx.viewer);
    const view = (o: Partial<BaseView>): BaseView => ({ char: { id: x.id, name: x.name }, can: x.can, gm: isGm, place: null, coin: x.w.lists.coin, facs: [], ...o });
    if (!x.room || !x.place || !x.w.kit.base!.camps.has(x.place)) return done(view({}));
    const list = facsHere(x.w.kit, x.place);
    const b2 = await loadBoard(ctx, x.room, false, { items: list.flatMap(facItems) });
    const { b, l } = b2;
    const kit = l.w.kit;
    const s = b.sheets.get(x.id);
    const [p] = (await ctx.tx`select name from app.w_places where id = ${x.place}`) as unknown as Raw[];
    if (!s) return done(view({ place: (p?.name as string | undefined) ?? "" }));
    const store = b.sys.storage ? await storeRows(ctx.tx, l.w.world) : [];
    const asks = await waitingBuilds(ctx.tx, l.w.world, x.place);
    const facs = list.map((f): FacFace => {
      const lv = facLv(kit, f.id, x.place);
      const next = f.levels[lv];
      const pays = lv >= f.maxLv ? [] : paysOf(f, b.sys.storage).map((from) => ({ from, no: buildNo(b, kit, f, x.id, from, store) }));
      const cond = pays.map((y) => y.no).find((n) => n?.why === "base_cond") as Extract<BuildNo, { why: "base_cond" }> | undefined;
      return {
        id: f.id, n: f.n, pic: f.pic, ...(f.fit ? { fit: f.fit } : {}), lv, max: f.maxLv, eff: lv ? sayFx(facEffects(f, lv, kit), s, kit, l.w.rules) : "", who: f.who,
        cond: !f.conds.length ? "none" : cond ? "no" : "ok", need: cond ? needText(cond, kit) : "",
        next: next && lv < f.maxLv ? { lv: lv + 1, eff: sayFx(facEffects(f, lv + 1, kit), s, kit, l.w.rules), news: newEntries(b, kit, b2.entries, f.id, lv, lv + 1), items: next.items.map((i) => ({ n: kit.item(i.i)?.n ?? "", need: i.c })), coin: next.coin } : null,
        pays: pays.map((y) => ({ from: y.from, why: y.no ? sayNo(y.no, y.from, l.w) : null })), ask: asks.get(f.id) ?? null,
      };
    });
    return done(view({ place: (p?.name as string | undefined) ?? "", facs }));
  },
});

/** 그 세계의 창고 설정 */
const boxOf = async (ctx: DoorCtx, world: string): Promise<BoxSet> => boxSetOf(((await ctx.tx`select rules from app.w_world_private where world_id = ${world}`) as unknown as Raw[])[0]?.rules);
/** 이 방에서 창고를 쓸 수 있나("베이스캠프에서만"인 세계 — Y119) */
const storeOpen = (box: BoxSet, kit: Kit, place: string | null): boolean => box.where === "any" || (!!place && kit.base?.camps.has(place) === true);

/** 공동 창고창 — 창고 · 내 가방 · 기록 */
export const w_store = defineDoor<{ char: unknown; room: unknown }, StoreView>({
  name: "w_store",
  mode: "read",
  open: "signed_in",
  // 공동 창고 · 기록은 아무도 직접 못 읽는 표라 서버 그대로 읽고 겉만 골라 줘요(Y113)
  reads: "server",
  input: (args) => ({ ok: true, value: { char: args[0], room: args[1] ?? null } }),
  run: async (ctx, { char, room }) => {
    const x = await seat(ctx, char, room, "storage", (world) => storeItems(ctx.tx, world));
    if (isFail(x)) return x;
    const { s, w } = x;
    const [box, rows, log] = await Promise.all([boxOf(ctx, w.world), storeRows(ctx.tx, w.world), storeLogs(ctx.tx, w.world)]);
    const face = (r: Pick<BagRow, "id" | "item" | "n" | "left" | "grade">, free: number, why: string | null, lock: StoreFace["lock"] = ""): StoreFace[] => {
      const it = w.kit.item(r.item);
      if (!it) return [];
      const rar = w.lists.rars.find((y) => y.id === it.rar);
      return [{ id: r.id, n: it.n, c: r.n, cat: w.lists.cats.find((c) => c.id === it.cat)?.n ?? "", rar: { n: rar?.n ?? "", c: rar?.c ?? "gray" }, pic: it.pic, d: it.d, left: r.left, unit: it.unit, free, why, lock: w.kit.method(it.cat) === "key" ? "key" : lock }];
    };
    const W = ET.store.why;
    return done({
      char: { id: x.id, name: x.name }, can: x.can, gm: x.room !== null && gmSide(x.room.w.t.seat) && memberish(ctx.viewer), why: storeOpen(box, w.kit, x.place) ? null : W.camp, slots: box.n, take: box.take, where: box.where, bag: w.rules.bag,
      rows: rows.flatMap((r) => face(r, r.n, null)),
      mine: s.bag.filter((r) => r.slot === null).sort((a, b) => a.ord - b.ord).flatMap((r) => {
        const free = Math.min(freeOf(s, r.id), moveFree(s, r.id, w.kit));
        const why = w.kit.item(r.item)?.give === false ? W.nogive : freeOf(s, r.id) < 1 ? W.held : free < 1 ? W.quest : null;
        return face(r, why ? 0 : free, why, freeOf(s, r.id) < r.n ? "held" : moveFree(s, r.id, w.kit) < r.n ? "quest" : "");
      }),
      cats: catsIn(w.lists, [...rows, ...s.bag.filter((r) => r.slot === null)].flatMap((r) => w.kit.item(r.item)?.cat ?? [])),
      log,
    });
  },
});

/* ── 쓰기 ── */

/** 잠그고 새로 읽어요 — 기다리는 동안 다른 방에서 짓거나 꺼냈을 수 있어요 */
async function fresh(ctx: DoorCtx, x: Loaded2): Promise<StoreRow[]> {
  const kit = x.l.w.kit;
  await lockBase(ctx.tx, x.r.w.id, ctx.now);
  kit.base = { ...kit.base!, lv: await levelsNow(ctx.tx, x.r.w.id) };
  return storeRows(ctx.tx, x.r.w.id);
}
/** 지어요 — 레벨 · 창고 · 기록까지 적어요(판은 부르는 쪽이 적어요) */
async function build(ctx: DoorCtx, x: Loaded2, f: FacilityDef, me: string, from: PayFrom, store: readonly StoreRow[]): Promise<void> {
  const { b, l } = x;
  const kit = l.w.kit;
  const place = b.place!;
  const cost = f.levels[facLv(kit, f.id, place)]!;
  const s0 = b.sheets.get(me)!;
  const got = doBuild(b, kit, f, me, from, store, x.entries, (list) => sayFx(list, s0, kit, l.w.rules));
  await saveLevel(ctx.tx, l.w.world, f.id, place, got.lv, ctx.now);
  if (from === "box" && cost.items.length) {
    await saveStore(ctx.tx, l.w.world, store, got.store);
    await storeLog(ctx, l.w.world, { day: b.day, char: s0.name, kind: "pay", items: cost.items.map((i) => ({ n: kit.item(i.i)!.n, c: i.c })), fac: f.n });
  }
  // 이 베이스캠프에 있는 방들의 화면이 새로 받게(시설 효과 · 진입 · 시설창)
  await campNews(ctx.tx, l.w.world, place);
}
/** 부탁 카드를 남겨요(비용 · 물건은 그대로) — GM에게 알림 하나 */
async function ask(ctx: DoorCtx, w: Work, card: Omit<AskCard, "v" | "t" | "st" | "who">, note: string, row: { kind: "build"; fac: string; place: string; lv: number; pay: PayFrom } | { kind: "take"; row: string; n: number }): Promise<Out | Fail> {
  if ((await askCount(ctx.tx, w.me)) >= ASK.max) return stop("ask_many");
  const { b, l } = w.x;
  const c: AskCard = { v: 1, t: "ask", ...card, who: { id: w.me, n: w.s.name }, st: "wait" };
  // 창고의 것은 구경꾼에게 안 보이는 것이라 부탁한 캐릭터와 GM 쪽에게만(Y113) · 시설은 방 모두에게
  const line = emit(b, l.w.kit, { room: b.room, kind: "ask", scope: card.what === "take" ? "chars" : "room", to: card.what === "take" ? [w.me] : [], by: null, name: "", text: ET.ask.head(c.what, c.who.n, c.name, c.n), card: c, ...(note ? { gm: { t: "note", entry: "", block: "", text: note } } : {}) });
  b.out.notes.push({ kind: "w_ask", to: "gm" });
  const base = { id: newId(), world: l.w.world, room: b.room, message: line.id, char: w.me };
  return { asked: true, after: () => addAsk(ctx.tx, { ...base, ...row } as AskRow, ctx.now) };
}

const io = { mode: "write" as const, open: "signed_in" as const };

/** 짓기 · 레벨 올리기 — fac = 시설 · pay = 물건을 어디서 낼까. 몇 레벨이 되는지 · 비용은 서버가(Y115 · Y116 · R33) */
export const w_base_build = defineDoor<In & { what: string; pay: PayFrom }, MakeDone>({
  ...io,
  name: "w_base_build",
  input: (args) =>
    isIdLike(args[2]) && (args[3] === "inv" || args[3] === "box") ? { ok: true, value: { room: args[0], char: args[1], what: args[2] as string, pay: args[3], key: args[4] } } : { ok: false, fail: invalid("pay") },
  run: (ctx, input) =>
    sysDoor(ctx, "w_base_build", "base", input, async (world) => { const f = await facDef(ctx, world, input.what); return f ? facItems(f) : []; }, async (w) => {
      const { x, me } = w;
      const store = await fresh(ctx, x);
      const kit = x.l.w.kit;
      const f = kit.base!.facs.find((y) => y.id === input.what);
      const no = buildNo(x.b, kit, f, me, input.pay, store);
      if (no) return stop(no.why);
      const place = x.b.place!;
      if ((await waitingBuilds(ctx.tx, x.l.w.world, place)).has(f!.id)) return stop("ask_wait");
      const lv = facLv(kit, f!.id, place);
      if (f!.who === "gm" && !w.gm) {
        const c = f!.levels[lv]!;
        const cost = ET.base.cost(c.items.map((i) => ({ n: kit.item(i.i)!.n, c: i.c })), c.coin, x.l.w.lists.coin, false);
        return ask(ctx, w, { what: "build", name: f!.n, n: lv + 1 }, ET.gm.cost(cost, input.pay), { kind: "build", fac: f!.id, place, lv: lv + 1, pay: input.pay });
      }
      await build(ctx, x, f!, me, input.pay, store);
      return {};
    }),
});

const count = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= TRADE.count.min && v <= TRADE.count.max;
type Move = In & { what: string; n: number };
const inputN = (args: unknown[]) => (isIdLike(args[2]) && count(args[3]) ? { ok: true as const, value: { room: args[0], char: args[1], what: args[2] as string, n: args[3] as number, key: args[4] } } : { ok: false as const, fail: invalid("n") });
const tell = (b: Board, kit: Kit, text: string, to: string) => emit(b, kit, { room: b.room, kind: "sys", scope: "chars", to: [to], by: null, name: "", text });

/** 창고에 넣기 — what = 내 가방의 줄 · 주고받을 수 없는 것 · 퀘스트와 교환이 잠근 것 · 장착 중은 못 넣어요(Y119 · Y9 — 주기 · 교환과 같은 검사) */
export const w_store_put = defineDoor<Move, MakeDone>({
  ...io,
  name: "w_store_put",
  input: inputN,
  run: (ctx, input) =>
    sysDoor(ctx, "w_store_put", "storage", input, (world) => storeItems(ctx.tx, world), async ({ x, me, s }) => {
      const { b, l } = x;
      const box = await boxOf(ctx, l.w.world);
      if (!storeOpen(box, l.w.kit, b.place)) return stop("store_camp");
      const rows = await fresh(ctx, x);
      const got = storePut(s, rows, input.what, input.n, box.n, l.w.kit);
      if (!got.ok) return stop(got.why);
      b.sheets.set(me, got.s);
      await saveStore(ctx.tx, l.w.world, rows, got.rows);
      await storeLog(ctx, l.w.world, { day: b.day, char: s.name, kind: "put", items: [{ n: got.it.n, c: input.n }] });
      tell(b, l.w.kit, ET.line.put(s.name, got.it.n, input.n), me);
      await sendRoomNews(ctx.tx, { room: b.room }); // 같은 방에서 창고를 열어 둔 사람의 창도 새로(내용은 안 실어요)
      return {};
    }),
});

/** 꺼내요 — 창고 · 가방 · 기록 · 줄(판은 부르는 쪽이 적어요) */
async function takeOut(ctx: DoorCtx, x: Loaded2, rows: readonly StoreRow[], me: string, row: string, n: number): Promise<Fail | null> {
  const { b, l } = x;
  const s = b.sheets.get(me)!;
  const got = storeTake(rows, s, row, n, l.w.kit);
  if (!got.ok) return stop(got.why);
  b.sheets.set(me, got.s);
  await saveStore(ctx.tx, l.w.world, rows, got.rows);
  await storeLog(ctx, l.w.world, { day: b.day, char: s.name, kind: "take", items: [{ n: got.it.n, c: n }] });
  tell(b, l.w.kit, ET.line.took(s.name, got.it.n, n), me);
  await sendRoomNews(ctx.tx, { room: b.room });
  return null;
}
/** 창고에서 꺼내기 — what = 창고의 줄 · 가방에 다 들어가야(Y120). "GM 승인"인 세계면 부탁 카드 */
export const w_store_take = defineDoor<Move, MakeDone>({
  ...io,
  name: "w_store_take",
  input: inputN,
  run: (ctx, input) =>
    sysDoor(ctx, "w_store_take", "storage", input, (world) => storeItems(ctx.tx, world), async (w) => {
      const { x, me, s } = w;
      const { b, l } = x;
      const box = await boxOf(ctx, l.w.world);
      if (!storeOpen(box, l.w.kit, b.place)) return stop("store_camp");
      const rows = await fresh(ctx, x);
      if (box.take === "gm" && !w.gm) {
        const got = storeTake(rows, s, input.what, input.n, l.w.kit);
        if (!got.ok) return stop(got.why);
        return ask(ctx, w, { what: "take", name: got.it.n, n: input.n }, "", { kind: "take", row: input.what, n: input.n });
      }
      return (await takeOut(ctx, x, rows, me, input.what, input.n)) ?? {};
    }),
});

/**
 * 창고에서 바로 버리기(2026-12-30) — rows = 창고의 줄마다 화면에서 본 수. 하나라도 못 버리면 아무것도 안 버려요.
 * 꺼내기에 GM 승인을 받는 세계는 버리기도 GM 쪽만(승인 없이 물건을 없애지 못하게 · Y197). 버린 것은 되돌릴 수 없어서 기록에 누가 버렸는지 남아요
 */
export const w_store_drop = defineDoor<In & { rows: { id: string; n: number }[] }, MakeDone>({
  ...io,
  name: "w_store_drop",
  input: (args) => {
    const list = Array.isArray(args[2]) ? (args[2] as unknown[]) : [];
    const rows = list.flatMap((x) => { const o = x as Raw | null; return o && typeof o === "object" && isIdLike(o.id) && count(o.n) ? [{ id: o.id as string, n: o.n as number }] : []; });
    if (!rows.length || rows.length !== list.length || rows.length > STORE.slots.max || new Set(rows.map((x) => x.id)).size !== rows.length) return { ok: false, fail: invalid("rows") };
    return { ok: true, value: { room: args[0], char: args[1], what: rows[0]!.id, rows, key: args[3] } };
  },
  run: (ctx, input) =>
    sysDoor(ctx, "w_store_drop", "storage", input, (world) => storeItems(ctx.tx, world), async ({ x, me, s, gm }) => {
      const { b, l } = x;
      const box = await boxOf(ctx, l.w.world);
      if (!storeOpen(box, l.w.kit, b.place)) return stop("store_camp");
      if (box.take === "gm" && !gm) return stop("store_drop_gm");
      const rows = await fresh(ctx, x);
      const got = storeDrop(rows, input.rows, l.w.kit);
      if (!got.ok) return stop(got.why);
      await saveStore(ctx.tx, l.w.world, rows, got.rows);
      // 기록 한 줄에 담는 가짓수가 정해져 있어서 나눠 적어요
      for (let i = 0; i < got.gone.length; i += STORE.logItems) await storeLog(ctx, l.w.world, { day: b.day, char: s.name, kind: "drop", items: got.gone.slice(i, i + STORE.logItems) });
      tell(b, l.w.kit, ET.line.dropped(s.name, got.gone), me);
      await sendRoomNews(ctx.tx, { room: b.room });
      return {};
    }),
});

/**
 * 부탁에 답하기 — line = 부탁 카드의 줄 번호 · act = ok 승인 · no 거절(GM 쪽) / cancel(부탁한 사람). 승인하는 순간 조건 · 비용 · 자리를 다시 봐요(Y121):
 * 비용이 모자라졌으면 거절(부탁은 그대로 — 채워지면 다시 승인) · 그사이 다른 사람이 지었거나 그 베이스캠프를 떠났거나 물건이 없어졌으면 저절로 취소
 */
export const w_ask_answer = defineDoor<{ line: unknown; act: "ok" | "no" | "cancel"; key: unknown }, AskDone>({
  ...io,
  name: "w_ask_answer",
  input: (args) => (args[1] === "ok" || args[1] === "no" || args[1] === "cancel" ? { ok: true, value: { line: args[0], act: args[1], key: args[2] } } : { ok: false, fail: invalid("act") }),
  run: (ctx, { line, act, key }) =>
    onceDoor<AskDone>(ctx, "w_ask_answer", key, async () => {
      const { tx, now, viewer: v } = ctx;
      const [m] = isIdLike(line) ? ((await tx`select room_id, scope from app.w_messages where id = ${line} and kind = 'ask' and deleted_at is null`) as unknown as Raw[]) : [];
      if (!m) return NOT_FOUND;
      const r = await lockRun(ctx, m.room_id as string, false);
      if (isFail(r)) return r;
      const a = await askOf(tx, line as string);
      const [c0] = a ? ((await tx`select owner_id from app.w_characters where id = ${a.char}`) as unknown as Raw[]) : [];
      const own = v.id !== null && c0?.owner_id === v.id;
      // 창고의 부탁은 두 쪽에게만 간 줄이라, 못 보는 사람에게는 없는 줄과 같은 답
      if (m.scope !== "room" && !own && !(gmSide(r.w.t.seat) && memberish(v))) return NOT_FOUND;
      const can = worldCan(v, "ask.answer", { ...r.w.t, act, own, done: r.done });
      if (can.result !== "ok") return refuse(can);
      if (!a || a.room !== r.id) return (await sweepAsk(tx, r.id, line as string, now)) ? done<AskDone>({ settled: false, st: "void" }) : stop("ask_gone");
      const end = async (st: "ok" | "no" | "cancel" | "void") => {
        await closeAsk(tx, a, st, now);
        return done<AskDone>({ settled: false, st });
      };
      if (act !== "ok") return end(act);
      const f = a.kind === "build" ? await facDef(ctx, r.w.id, a.fac) : undefined;
      const x = await loadBoard(ctx, r, true, { items: a.kind === "take" ? await storeItems(tx, r.w.id) : f ? facItems(f) : [] });
      const kit = x.l.w.kit;
      if (settle(x.b, kit)) {
        tidyTimer(x.b, kit);
        return (await saveBoard(ctx, x)) ?? done<AskDone>({ settled: true, st: null });
      }
      if (!x.b.sys[a.kind === "build" ? "base" : "storage"]) return stop(a.kind === "build" ? "base_off" : "store_off");
      const c = x.b.chars.find((y) => y.id === a.char);
      if (!c?.alive || !x.b.sheets.get(a.char)) return end("void");
      if (c.busy) return stop("char_busy");
      const rows = await fresh(ctx, x);
      if (a.kind === "build") {
        const here = facsHere(kit, a.place).find((y) => y.id === a.fac);
        if (x.b.place !== a.place || !kit.base!.camps.has(a.place) || !here || facLv(kit, a.fac, a.place) !== a.lv - 1) return end("void");
        const no = buildNo(x.b, kit, here, a.char, a.pay, rows);
        if (no) return stop(no.why);
        await build(ctx, x, here, a.char, a.pay, rows);
      } else {
        const box = await boxOf(ctx, r.w.id);
        if (!storeOpen(box, kit, x.b.place)) return stop("store_camp");
        const bad = await takeOut(ctx, x, rows, a.char, a.row, a.n);
        if (bad && "reason" in bad && bad.reason === "store_gone") return end("void");
        if (bad) return "reason" in bad && bad.reason === "no_room" ? stop("to_full") : bad;
      }
      const res = await end("ok");
      tidyTimer(x.b, kit);
      return (await saveBoard(ctx, x)) ?? res;
    }),
});
