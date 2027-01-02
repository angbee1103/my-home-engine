import "server-only";
import type { Fail } from "@/lib/data/types";
import type { Tx } from "@/lib/server/db";
import { NOT_FOUND, defineDoor, invalid, type DoorCtx } from "@/lib/server/door";
import { isIdLike } from "@/lib/server/ids";
import { gmSide, worldCan } from "../../can";
import { freeOf, giveItem, take, usedSlots } from "../../engine/bag";
import { realDay } from "../../engine/acts";
import { spendNext } from "../../engine/sheet";
import { condCtx, emit, settle } from "../../engine/run";
import { tidyTimer } from "../../engine/flow";
import { buyLines, favorOf, favorOn, favorSay, giftOf, linesNow, moveFavor, mpcHere, pctOf, reactOf, sellLines, stageAt, stageBar, unitPrice, type ShopLine } from "../../engine/mpc";
import { moveFree } from "../../engine/quest";
import { doEdu, eduKey, eduStat, eduWhy } from "../../engine/edu";
import { todayOf } from "../../engine/questBlock";
import type { ItemDef, Sheet } from "../../engine/types";
import { BAG, SHOP } from "../../limits";
import { readMpc, type MpcDef, type React } from "../../mpcs";
import { MT } from "../../textMpc";
import { QT } from "../../textQuest";
import type { EduFace, MpcDone, MpcView } from "../../types";
import { boardsHere, faceCtx, questIds, windowFaces } from "../questView";
import { done, isFail, onceDoor, stop, type Raw } from "../common";
import { loadBoard, lockRun, saveBoard, type Loaded2 } from "../board";
import { peekRoom, type RoomLock } from "../rooms";
import { myChar } from "./bag";

/**
 * MPC 창 · 상점 · 선물의 문(W6-① · 기획서 9장 · D6b 10장 · 12장 · D11-W6-1 2장 · 6장).
 *
 * - 창은 **그 방에 그 MPC의 카드**(블록 [상점 열기] · [선물 받기] · 진입 종류 "상점"이 남긴 줄)가 있고, MPC가 **지금 그 장소에 나타나 있을 때만** 열려요.
 *   사고팔 때마다 서버가 다시 봐요(2장 ③ — 방이 옮겨 갔거나 시간대가 바뀌었으면 막혀요 · Y87).
 * - 무엇을 · 몇 개만 받아요. 가격 · 재고 · 호감도는 늘 서버가 DB의 것으로 셈해요(Y89).
 * - 대화방 줄에는 모두가 봐도 되는 것만(누가 무엇을 · 금액). 잔액 · 호감도 · 단계는 그 캐릭터의 주인 · GM 쪽에게만 가는 줄로(Y86).
 * - 턴으로 안 세요 · 행동 횟수도 안 써요(6장 8번). 다른 방의 진행에 묶인 캐릭터는 막혀요(D6b 8-3).
 */

/** 이 방에 이 MPC의 카드가 있나(지운 줄 · 글만 남은 줄은 빼요) */
export async function cardHere(tx: Tx, room: string, mpc: string): Promise<boolean> {
  const rows = (await tx`select 1 from app.w_messages where room_id = ${room} and kind = 'mpc' and deleted_at is null and card ->> 'mpc' = ${mpc} limit 1`) as unknown as Raw[];
  return rows.length > 0;
}

/** MPC 한 명(숨긴 줄 · 다른 세계 · 없는 번호 = 없음) */
export async function mpcOf(tx: Tx, world: string, id: unknown): Promise<MpcDef | null> {
  if (!isIdLike(id)) return null;
  const [row] = (await tx`select id, name, data from app.w_list_items where id = ${id} and world_id = ${world} and kind = 'mpc' and not hidden`) as unknown as Raw[];
  return row ? readMpc(row.id as string, row.name as string, row.data) : null;
}

/** 상점이 쓰는 아이템 번호(따로 넣은 줄 + 분류 전체 줄의 그 분류 · 숨긴 아이템 빼고) */
async function shopItems(tx: Tx, world: string, m: MpcDef): Promise<string[]> {
  const rows = [...m.sell, ...m.buy];
  const ids = rows.filter((r) => !r.i.startsWith("cat:")).map((r) => r.i);
  const cats = rows.filter((r) => r.i.startsWith("cat:")).map((r) => r.i.slice(4));
  if (!ids.length && !cats.length) return [];
  const got = (await tx`
    select id from app.w_list_items
     where world_id = ${world} and kind = 'item' and not hidden and (id = any(${ids}) or data ->> 'cat' = any(${cats}))
     order by ord, name, id limit ${SHOP.rows * 2}`) as unknown as Raw[];
  return got.map((r) => r.id as string);
}

/** 재고의 "하루" — 세계 설정 › 행동 횟수의 채우는 기준(실제 하루 / 세계 일차 · 6장 7번) */
const dayKeyOf = (x: Loaded2, now: Date): string => (x.l.w.rules.refillBase === "day" ? `d:${x.b.day}` : `r:${realDay(now.getTime(), x.l.w.rules.refillH)}`);
type Stock = Map<string, { day: string; sold: number }>;
async function stockOf(tx: Tx, mpc: string, items: readonly string[]): Promise<Stock> {
  if (!items.length) return new Map();
  const rows = (await tx`select item_id, day_key, sold from app.w_shop_stock where mpc_id = ${mpc} and item_id = any(${[...items]})`) as unknown as Raw[];
  return new Map(rows.map((r) => [r.item_id as string, { day: r.day_key as string, sold: Number(r.sold) }]));
}
/** 남은 재고(무제한이면 null) */
const leftOf = (l: ShopLine, st: Stock, day: string): number | null => {
  if (l.k === "inf") return null;
  const s = st.get(l.item);
  const sold = !s ? 0 : l.k === "day" ? (s.day === day ? s.sold : 0) : s.sold;
  return Math.max(0, l.n - sold);
};

/** 창에 보이는 탭 — 대화(늘) · 사기 · 팔기(상점 시스템 + MPC의 상점) · 선물(MPC의 선물 + 호감도) · 6장 9번 */
function tabsOf(m: MpcDef, x: Loaded2): MpcView["tabs"] {
  const kit = x.l.w.kit;
  return [
    "talk",
    ...(x.b.sys.shop && m.cShop ? (["buy", "sell"] as const) : []),
    ...(m.cGift && favorOn(m, kit.loveW) ? (["gift"] as const) : []),
    ...(x.b.sys.quest && m.cQuest ? (["quest"] as const) : []),
    ...(x.b.sys.growth && m.cEdu ? (["edu"] as const) : []),
  ];
}

/** 창이 더 실어야 하는 것 — 그 MPC가 주는 퀘스트 · 여는 교육(켠 것만) */
async function extraOf(tx: Tx, world: string, m: MpcDef): Promise<string[]> {
  return [...(m.cQuest ? await questIds(tx, world, "mpc", m.id) : []), ...(m.cEdu ? m.edu.map((e) => e.t) : [])];
}
/** 교육의 오늘 받은 횟수 열쇠(이 방의 캐릭터마다) */
const eduCounts = (m: MpcDef) => (l: Loaded2["l"]): string[] => (m.cEdu ? m.edu.flatMap((e) => [...l.now.keys()].map((c) => eduKey(e.t, c, l.w.kit.today ?? ""))) : []);
/** 교육 탭의 줄 — 못 받는 것도 보이되 막히고 까닭(시안 "단골부터 받을 수 있어요") */
function eduFaces(m: MpcDef, x: Loaded2, s: Sheet | undefined): EduFace[] {
  const kit = x.l.w.kit;
  return m.edu.flatMap((e): EduFace[] => {
    const t = kit.train?.(e.t);
    const of = t && eduStat(t, kit);
    if (!t || !of) return [];
    const no = s ? eduWhy(x.b, kit, m, t, e.s, s) : null;
    const why = no ? QT.mpc.why[no.why] : null;
    const it = t.item ? kit.item(t.item) : undefined;
    const price = [t.coin ? QT.pane.coin(t.coin, x.l.w.lists.coin) : "", it ? QT.pane.item(it.n, t.itemN) : ""].filter((y) => y).join(" + ");
    const cs = [...kit.rules.stats, ...kit.rules.traits].find((y) => y.id === t.cs)?.n ?? "";
    return [{
      id: t.id, n: t.n, say: t.say, up: QT.mpc.up(of.n, t.amt), price: price || QT.mpc.free, day: t.day, left: s ? Math.max(0, t.day - (x.b.counts.get(eduKey(t.id, s.id, todayOf(x.b, kit))) ?? 0)) : t.day,
      roll: t.chk === "yes" ? QT.mpc.roll(cs) : null, why: why === null ? null : typeof why === "function" ? why(no!.arg) : why,
    }];
  });
}

/** 창의 겉(그 캐릭터 몫) */
function viewOf(m: MpcDef, x: Loaded2, items: readonly ItemDef[], st: Stock, day: string, mine: { id: string; name: string }[], me: string | null, can: boolean, q: { ids: readonly string[]; boards: ReadonlySet<string> }): MpcView {
  const kit = x.l.w.kit;
  const s = me ? x.b.sheets.get(me) : undefined;
  const tabs = tabsOf(m, x);
  const on = favorOn(m, kit.loveW);
  const n = s ? favorOf(s, m.id) : 0;
  const st0 = on ? stageAt(m, n) : -1;
  const bar = stageBar(m, n);
  // 막대(5씩 끊어서 — 숫자로 다음 단계의 기준이 드러나지 않게 · Y90)
  const fill = bar.to === null ? 100 : Math.min(95, Math.floor(((n - bar.from) / Math.max(1, bar.to - bar.from)) * 20) * 5);
  const pct = s ? pctOf(m, s, kit) : 0;
  const shop = tabs.includes("buy");
  const sells = shop ? sellLines(m, items) : [];
  const buys = shop ? buyLines(m, items, kit) : [];
  const tz = x.b.dayRules.tzOn ? x.b.tz : null;
  const quests = q.ids.flatMap((id) => kit.quest?.(id) ?? []);
  const boards = q.boards;
  return {
    id: m.id, name: m.n, d: m.d, pic: m.pic, ...(m.fit ? { fit: m.fit } : {}),
    lines: linesNow(m, n, tz, kit.loveW),
    tabs, coin: x.l.w.lists.coin, chars: mine,
    me: s
      ? {
          char: s.id, name: s.name, money: s.money, used: usedSlots(s), max: kit.rules.bag,
          favor: on ? { n, stage: st0 >= 0 ? m.stages[st0]!.n : "", bar: fill, top: bar.to === null } : null,
          pct,
        }
      : null,
    buy: sells.map((l) => {
      const it = items.find((i) => i.id === l.item)!;
      return { item: l.item, n: it.n, d: it.d, price: unitPrice(l.base, pct), base: l.base, left: leftOf(l, st, day), k: l.k };
    }),
    sell: s ? s.bag.filter((b) => b.slot === null && moveFree(s, b.id, kit) > 0).flatMap((b) => {
      const l = buys.find((y) => y.item === b.item);
      const it = kit.item(b.item);
      return l && it ? [{ row: b.id, n: it.n, count: moveFree(s, b.id, kit), price: l.base }] : [];
    }) : [],
    gift: s && tabs.includes("gift") ? s.bag.filter((b) => b.slot === null && moveFree(s, b.id, kit) > 0).flatMap((b) => {
      const it = kit.item(b.item);
      return it && kit.method(it.cat) !== "key" ? [{ row: b.id, n: it.n, count: moveFree(s, b.id, kit) }] : [];
    }) : [],
    quests: tabs.includes("quest") ? windowFaces(quests, quests.filter((q) => !q.hidden && q.goals.length), me, x, faceCtx(x, boards)) : [],
    edu: tabs.includes("edu") ? eduFaces(m, x, s) : [],
    can,
  };
}

/** 그 MPC로 판을 싣고 · 카드 · 나타나 있나를 봐요 — 공통 앞부분 */
async function loadMpc(ctx: DoorCtx, r: RoomLock, mpcId: unknown, lock: boolean): Promise<Fail | { m: MpcDef; x: Loaded2; items: ItemDef[]; more: string[] }> {
  const { tx } = ctx;
  const m = await mpcOf(tx, r.w.id, mpcId);
  if (!m || !(await cardHere(tx, r.id, m.id))) return stop("mpc_gone");
  const ids = await shopItems(tx, r.w.id, m);
  const more = await extraOf(tx, r.w.id, m);
  const x = await loadBoard(ctx, r, lock, { items: [...ids, ...more], counts: eduCounts(m) });
  const kit = x.l.w.kit;
  if (!mpcHere(m, condCtx(x.b, kit, null))) return stop("mpc_gone");
  const items = ids.map((id) => kit.item(id)).filter((i): i is ItemDef => !!i);
  return { m, x, items, more };
}

/** 그 캐릭터가 지금 이 MPC의 교육 칸에서 보는 것(배울 곳에 적어 둘 모습 — W10-①-가). 교육 칸이 없으면 빈 목록 */
export async function eduSeen(ctx: DoorCtx, r: RoomLock, mpc: unknown, char: string): Promise<Fail | { mpc: { id: string; n: string }; list: EduFace[] }> {
  const got = await loadMpc(ctx, r, mpc, false);
  if (isFail(got)) return got;
  return { mpc: { id: got.m.id, n: got.m.n }, list: tabsOf(got.m, got.x).includes("edu") ? eduFaces(got.m, got.x, got.x.b.sheets.get(char)) : [] };
}

/** 창 열기 · 다시 보기 — char = 고른 내 캐릭터(비우면 첫 캐릭터 · 캐릭터가 없는 GM 쪽은 보기만) */
export const w_mpc = defineDoor<{ room: unknown; mpc: unknown; char: unknown }, MpcView>({
  name: "w_mpc",
  mode: "read",
  open: "signed_in",
  // 호감도 · 재고는 아무도 직접 못 읽는 표라 서버 그대로 읽고, 그 사람 몫의 겉만 골라 줘요(Y86 · Y90)
  reads: "server",
  input: (args) => ({ ok: true, value: { room: args[0], mpc: args[1], char: args[2] ?? null } }),
  run: async (ctx, { room, mpc, char }) => {
    const r = await peekRoom(ctx, room);
    if (isFail(r)) return r;
    const v = ctx.viewer;
    const mine = r.chars.filter((c) => v.id !== null && c.owner === v.id && c.body !== "dead").map((c) => ({ id: c.id, name: c.name }));
    const gm = gmSide(r.w.t.seat) && worldCan(v, "world.config", r.w.t).result === "ok";
    // 구경꾼 · 사망 관전 · 방에 내 캐릭터가 없는 참여자 = 없는 창(Y86 · Y87)
    if (!mine.length && !gm) return NOT_FOUND;
    const got = await loadMpc(ctx, r, mpc, false);
    if (isFail(got)) return got;
    const me = mine.find((c) => c.id === char)?.id ?? mine[0]?.id ?? null;
    const can = me !== null && worldCan(v, "shop.trade", { ...r.w.t, done: r.done, own: true, in_room: true, body: "ok" }).result === "ok";
    const day = dayKeyOf(got.x, ctx.now);
    return done(viewOf(got.m, got.x, got.items, await stockOf(ctx.tx, got.m.id, got.items.map((i) => i.id)), day, mine, me, can, { ids: got.more, boards: await boardsHere(ctx.tx, r.id, r.place) }));
  },
});

type In = { room: unknown; mpc: unknown; char: unknown; key: unknown };
/**
 * 쓰기 문의 겉: 번호표 → 방 잠금 → 내 캐릭터인가 → 캐릭터 잠금 · 판 싣기 → 볼 때 계산(밀린 것만 했으면 settled) → 카드 · MPC가 있나 → 묶임 → 일 → 적기
 */
function mpcDoor(ctx: DoorCtx, name: string, act: "shop.trade" | "mpc.gift" | "edu.take", input: In, work: (a: { m: MpcDef; x: Loaded2; items: ItemDef[]; me: string; s: Sheet; day: string }) => Promise<Fail | React>) {
  return onceDoor<MpcDone>(ctx, name, input.key, async () => {
    if (!isIdLike(input.room)) return NOT_FOUND;
    const r = await lockRun(ctx, input.room, false);
    if (isFail(r)) return r;
    const me = await myChar(ctx, r, input.char, act);
    if (isFail(me)) return me;
    const m0 = await mpcOf(ctx.tx, r.w.id, input.mpc);
    if (!m0 || !(await cardHere(ctx.tx, r.id, m0.id))) return stop("mpc_gone");
    const ids = await shopItems(ctx.tx, r.w.id, m0);
    const more = await extraOf(ctx.tx, r.w.id, m0);
    const x = await loadBoard(ctx, r, true, { items: [...ids, ...more], counts: eduCounts(m0) });
    const kit = x.l.w.kit;
    // 밀린 것(흐름의 시간 끝 · 제한시간)이 있었으면 그것만 적고 끝 — 화면이 새로 받아 다시 눌러요(진입의 문과 같은 규칙)
    if (settle(x.b, kit)) {
      tidyTimer(x.b, kit);
      const bad = await saveBoard(ctx, x);
      return bad ?? done({ settled: true as const });
    }
    if (!mpcHere(m0, condCtx(x.b, kit, null))) return stop("mpc_gone");
    const c = x.b.chars.find((y) => y.id === me.id);
    if (!c?.alive) return stop("char_dead");
    if (c.busy) return stop("char_busy");
    const s = x.b.sheets.get(me.id);
    if (!s) return stop("not_in_room");
    const items = ids.map((id) => kit.item(id)).filter((i): i is ItemDef => !!i);
    const day = dayKeyOf(x, ctx.now);
    // 막힌 까닭이거나, 된 일의 이름(그때의 대사)
    const bad = await work({ m: m0, x, items, me: me.id, s, day });
    if (typeof bad !== "string") return bad;
    const saved = await saveBoard(ctx, x);
    if (saved) return saved;
    const mine = r.chars.filter((y) => y.owner === ctx.viewer.id && y.body !== "dead").map((y) => ({ id: y.id, name: y.name }));
    return done({ settled: false as const, said: reactOf(m0, bad), view: viewOf(m0, x, items, await stockOf(ctx.tx, m0.id, items.map((i) => i.id)), day, mine, me.id, true, { ids: more, boards: await boardsHere(ctx.tx, r.id, r.place) }) });
  });
}

const tabOn = (m: MpcDef, x: Loaded2, t: "buy" | "sell" | "gift") => tabsOf(m, x).includes(t);
const line = (x: Loaded2, text: string, to: string[] = []) => emit(x.b, x.l.w.kit, { room: x.b.room, kind: "sys", scope: to.length ? "chars" : "room", to, by: null, name: "", text });

/** 사기 — 무엇을(아이템 번호) · 몇 개(1 ~ 20). 값 · 재고는 서버가 셈해요. 가방에 다 들어가야 해요(〈받을 것〉으로 안 감 · D6b 18장 ③) */
export const w_shop_buy = defineDoor<In & { item: unknown; n: unknown }, MpcDone>({
  name: "w_shop_buy",
  mode: "write",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { room: args[0], mpc: args[1], char: args[2], item: args[3], n: args[4], key: args[5] } }),
  run: (ctx, input) =>
    mpcDoor(ctx, "w_shop_buy", "shop.trade", input, async ({ m, x, items, me, s, day }) => {
      const { tx, now } = ctx;
      const kit = x.l.w.kit;
      if (!x.b.sys.shop) return stop("shop_off");
      if (!tabOn(m, x, "buy")) return stop("mpc_gone");
      const n = input.n;
      if (typeof n !== "number" || !Number.isInteger(n) || n < SHOP.buy.min || n > SHOP.buy.max) return stop("bad_count");
      const l = sellLines(m, items).find((y) => y.item === input.item);
      const it = l && kit.item(l.item);
      if (!l || !it) return stop("item_gone");
      // 재고가 있는 물건인가 — 남은 수는 아래 한 줄(조건부로 늘리기)만 봐요. 미리 읽고 막으면 동시에 닿은 둘이 같은 남은 수를 보고 둘 다 지나가요(R13)
      const limited = l.k !== "inf";
      const cost = unitPrice(l.base, pctOf(m, s, kit)) * n;
      if (s.money < cost) return stop("no_money");
      const got = giveItem(s, it, n, kit, "strict");
      if (got.rest > 0) return stop("no_room");
      // 재고 — 늦게 닿은 쪽은 여기서 0줄(R13: 동시에 사도 한 사람만 · 다른 방의 카드로 같은 MPC를 사도 같은 줄에서 막혀요)
      if (limited) {
        const dk = l.k === "day" ? day : "";
        const ok = (await tx`
          insert into app.w_shop_stock (world_id, mpc_id, item_id, day_key, sold, updated_at) values (${x.r.w.id}, ${m.id}, ${l.item}, ${dk}, ${n}, ${now}::timestamptz)
          on conflict (mpc_id, item_id) do update
             set sold = (case when app.w_shop_stock.day_key = excluded.day_key then app.w_shop_stock.sold else 0 end) + excluded.sold, day_key = excluded.day_key, updated_at = excluded.updated_at
           where (case when app.w_shop_stock.day_key = excluded.day_key then app.w_shop_stock.sold else 0 end) + excluded.sold <= ${l.n}
          returning sold`) as unknown as Raw[];
        if (!ok.length) return stop("sold_out");
      }
      // 상점 가격 "다음 N번"은 한 번 살 때마다 줄어요(D11-W6-1 4장)
      x.b.sheets.set(me, spendNext({ ...got.s, money: s.money - cost }, kit, "shop_price"));
      line(x, MT.line.buy(s.name, m.n, it.n, n, cost, x.l.w.lists.coin));
      return "buy";
    }),
});

/** 팔기 — 가방의 그 줄에서 1개. 값은 사는 물건 줄의 값(보정 없음 — 2장 ④) */
export const w_shop_sell = defineDoor<In & { row: unknown }, MpcDone>({
  name: "w_shop_sell",
  mode: "write",
  open: "signed_in",
  input: (args) => (isIdLike(args[3]) ? { ok: true, value: { room: args[0], mpc: args[1], char: args[2], row: args[3], key: args[4] } } : { ok: false, fail: invalid("row") }),
  run: (ctx, input) =>
    mpcDoor(ctx, "w_shop_sell", "shop.trade", input, async ({ m, x, items, me, s }) => {
      const kit = x.l.w.kit;
      if (!x.b.sys.shop) return stop("shop_off");
      if (!tabOn(m, x, "sell")) return stop("mpc_gone");
      const b = s.bag.find((y) => y.id === input.row);
      if (!b) return stop("item_gone");
      if (b.slot !== null) return stop("item_worn");
      const it = kit.item(b.item);
      const l = it && buyLines(m, items, kit).find((y) => y.item === it.id);
      if (!it || !l) return stop("not_bought");
      if (freeOf(s, b.id) < 1) return stop("item_held");
      if (moveFree(s, b.id, kit) < 1) return stop("item_quest"); // 진행 중인 퀘스트에 건네야 하는 물건(Y96)
      x.b.sheets.set(me, { ...take(s, b.id, 1), money: Math.min(BAG.moneyMax, s.money + l.base) });
      line(x, MT.line.sell(s.name, m.n, it.n, l.base, x.l.w.lists.coin));
      return "sell";
    }),
});

/** 선물 — 가방의 그 줄에서 1개. "팔 수 없음" · 주고받기 끔이어도 돼요 · 중요 아이템 · 장착 중 · 교환에 건 것은 안 돼요(Y88) */
export const w_gift = defineDoor<In & { row: unknown }, MpcDone>({
  name: "w_gift",
  mode: "write",
  open: "signed_in",
  input: (args) => (isIdLike(args[3]) ? { ok: true, value: { room: args[0], mpc: args[1], char: args[2], row: args[3], key: args[4] } } : { ok: false, fail: invalid("row") }),
  run: (ctx, input) =>
    mpcDoor(ctx, "w_gift", "mpc.gift", input, async ({ m, x, me, s }) => {
      const kit = x.l.w.kit;
      if (!tabOn(m, x, "gift")) return stop("mpc_gone");
      const b = s.bag.find((y) => y.id === input.row);
      if (!b) return stop("item_gone");
      if (b.slot !== null) return stop("item_worn");
      const it = kit.item(b.item);
      if (!it) return stop("item_gone");
      if (kit.method(it.cat) === "key") return stop("gift_no");
      if (freeOf(s, b.id) < 1) return stop("item_held");
      if (moveFree(s, b.id, kit) < 1) return stop("item_quest");
      const g = giftOf(m, it);
      const after = take(s, b.id, 1);
      const fav = moveFavor(after, m, g.by, kit.loveW);
      x.b.sheets.set(me, fav?.s ?? after);
      line(x, MT.line.gift(s.name, m.n, it.n));
      if (fav) line(x, favorSay(fav.ch, m.n, s.name, g.kind), [me]);
      return g.kind === "other" ? "gift" : g.kind;
    }),
});

/** 교육 받기(W6-② · D11-W6-2 3장 · Y99) — 그 MPC가 여는 교육 하나. 값 · 횟수 · 판정은 서버가 셈해요. 실패해도 값과 횟수를 써요(2장 ④) */
export const w_edu = defineDoor<In & { train: unknown }, MpcDone>({
  name: "w_edu",
  mode: "write",
  open: "signed_in",
  input: (args) => (isIdLike(args[3]) ? { ok: true, value: { room: args[0], mpc: args[1], char: args[2], train: args[3], key: args[4] } } : { ok: false, fail: invalid("train") }),
  run: (ctx, input) =>
    mpcDoor(ctx, "w_edu", "edu.take", input, async ({ m, x, me, s }) => {
      const kit = x.l.w.kit;
      if (!x.b.sys.growth) return stop("edu_off");
      const e = m.cEdu ? m.edu.find((y) => y.t === input.train) : undefined;
      const t = e && kit.train?.(e.t);
      if (!t || !eduStat(t, kit)) return stop("edu_gone");
      const no = eduWhy(x.b, kit, m, t, e.s, s);
      if (no) return stop(no.why);
      doEdu(x.b, kit, m, t, me);
      return "edu";
    }),
});
