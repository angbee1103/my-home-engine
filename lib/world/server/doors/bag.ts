import "server-only";
import { ACT_SYS } from "../../engine/acts";
import type { Fail } from "@/lib/data/types";
import type { Tx } from "@/lib/server/db";
import { FORBIDDEN, NOT_FOUND, defineDoor, invalid, type DoorCtx } from "@/lib/server/door";
import { isIdLike } from "@/lib/server/ids";
import { bagOf, faceOf } from "../../bag";
import { gmSide, worldCan } from "../../can";
import { aimAt, aimFits, aimsOf, dropMany, effectsOf, equipItem, unequipItem, useMany } from "../../engine/bag";
import { dies } from "../../engine/body";
import { BDT } from "../../textBody";
import { stunned } from "../../engine/sheet";
import { syncPets, takeSay, turnOver } from "../../engine/lively";
import { LV } from "../../textPet";
import { AT } from "../../textAil";
import { takeAil } from "../../engine/ail";
import { petNews } from "../lively";
import { anyFighting, fallIn, fightingAnywhere } from "../battle";
import { ringDue } from "../letters";
import { deathRooms } from "../regroup";
import type { Change, Sheet } from "../../engine/types";
import type { CharBody } from "../../keys";
import { BAG, EFFECT } from "../../limits";
import { readLists } from "../../items";
import { readSys } from "../../rollRules";
import { mutates, readRules } from "../../rules";
import { combatSetOf, type CombatSet } from "../../battleSet";
import { BT } from "../../textBag";
import type { BagDone, CharBag, FaceNews, ItemPick } from "../../types";
import { done, isFail, onceDoor, peekWorld, refuse, stop, type Raw } from "../common";
import { addLine, sysLine } from "../lines";
import { bondLines, type BondChange } from "../../engine/bond";
import { favorLines } from "../../engine/mpc";
import { sendFaces } from "../live";
import { myTrades } from "../trades";
import { lockInOrder } from "../once";
import { type RoomLock } from "../rooms";
import { loadSheets, saveSheets, type Loaded } from "../sheet";
import { boundElsewhere, lockRun } from "../board";
import { applyKicks } from "../kick";
import { itemFlags, worldUnlocks } from "../unlock";

/**
 * 가방 · 장비의 문(W3-① · D6b 10장 · 11장 · 12장).
 *
 * - 무엇을 쓸지(가방 줄의 번호)와 누구에게 쓸지만 받아요. 효과의 값 · 주사위 · 남은 개수는 서버가 DB의 것으로 세요(P16).
 * - 잠금의 차례: 세계(나눠 쥠) → 방 → 캐릭터(번호 차례 — 대상까지). 두 기기에서 마지막 하나를 같이 써도 한 번만이에요.
 * - 대화방의 줄에는 **모두가 보는 것만** 적어요: 누가 무엇을 썼나 · 사용 문구 · 막대의 변화. 버프의 숫자 · 남은 턴 · 버린 것은 안 적어요.
 */

/** 가방 속 — 주인 · GM 쪽만. 남의 것 · 못 보는 세계 · 없는 캐릭터는 같은 답(없음) */
export const w_bag = defineDoor<{ char: unknown }, CharBag>({
  name: "w_bag",
  mode: "read",
  open: "signed_in",
  reads: "server",
  input: (args) => ({ ok: true, value: { char: args[0] } }),
  run: async (ctx, { char }) => {
    const { tx, viewer: v } = ctx;
    const [c] = isIdLike(char) ? ((await tx`select id, world_id, owner_id from app.w_characters where id = ${char} and state = 'ok'`) as unknown as Raw[]) : [];
    const w = await peekWorld(ctx, c?.world_id ?? null);
    if (isFail(w)) return w;
    if (!c) return NOT_FOUND;
    const own = v.id !== null && c.owner_id === v.id;
    if (worldCan(v, "bag.see", { ...w.t, own }).result !== "ok") return NOT_FOUND;
    return done(await outOf(tx, await loadSheets(tx, w.id, [c.id as string], ctx.now), c.id as string, own));
  },
});

/** (GM 쪽) 세계 설정 · 스킬 효과 붙이기 창에서 고르는 아이템 · 생존 게이지 · 상태이상(그 시스템을 켠 세계만 — W7-⑤) — 번호 · 이름 · 분류뿐. 그 사람으로 내려가서 읽어요(남에게는 DB에서 이미 0줄) */
export const w_items = defineDoor<{ id: unknown }, { items: ItemPick[]; coin: string; gauges: { id: string; n: string }[]; ails: { id: string; n: string }[] | null; revive: boolean; mut: boolean; crit: CombatSet["crEff"] }>({
  name: "w_items",
  mode: "read",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { id: args[0] } }),
  run: async (ctx, { id }) => {
    const { tx, viewer: v } = ctx;
    const w = await peekWorld(ctx, id);
    if (isFail(w)) return w;
    if (!gmSide(w.t.seat) || worldCan(v, "world.config", w.t).result !== "ok") return FORBIDDEN;
    const [p] = (await tx`select rules, rules -> 'lists' as lists, rules -> 'sys' as sys from app.w_world_private where world_id = ${w.id}`) as unknown as Raw[];
    const lists = readLists(p?.lists);
    const rows = (await tx`select id, name, data ->> 'cat' as cat from app.w_list_items where world_id = ${w.id} and kind = 'item' and not hidden order by ord, name, id`) as unknown as Raw[];
    const gauges = readSys(p?.sys).gauge ? ((await tx`select id, name from app.w_list_items where world_id = ${w.id} and kind = 'gauge' and not hidden order by ord, name, id`) as unknown as Raw[]) : [];
    const ails = readSys(p?.sys).ailment ? ((await tx`select id, name from app.w_list_items where world_id = ${w.id} and kind = 'ailment' and not hidden order by ord, name, id`) as unknown as Raw[]) : null;
    return done({ ails: ails && ails.map((g) => ({ id: g.id as string, n: g.name as string })), revive: readRules(p?.rules).revive !== "off", mut: mutates(readRules(p?.rules).bars), crit: combatSetOf(p?.rules).crEff, gauges: gauges.map((g) => ({ id: g.id as string, n: g.name as string })), items: rows.map((r) => ({ id: r.id as string, n: r.name as string, cat: lists.cats.find((c) => c.id === r.cat)?.n ?? "" })), coin: lists.coin });
  },
});

/** 가방 속(주인 · GM 쪽에게) — 이 캐릭터가 걸어 둔 교환까지 */
export const outOf = async (tx: Tx, l: Loaded, id: string, mine: boolean): Promise<CharBag> =>
  bagOf(l.now.get(id)!, l.w.kit, l.w.lists, l.w.rules, mine, mine ? await myTrades(tx, id) : [], (k) => l.w.sys[ACT_SYS[k]] === true); // 걸어 둔 교환의 목록(취소 버튼)은 주인에게만

/** 바뀐 것을 적고 · 겉을 방의 채널로 보내고 · 안을 돌려줘요 */
export async function settle(ctx: DoorCtx, l: Loaded, after: Map<string, Sheet>, me: string): Promise<BagDone> {
  const { tx, now } = ctx;
  l.now = after;
  // 이 방에 든 캐릭터의 게이지 줄(W7-④ — 방을 모르는 문이면 다음에 그 방에서)
  for (const id of l.room?.chars ?? []) {
    const s = after.get(id);
    if (!s?.gsay) continue;
    await addLine(tx, l.room!.id, now, { kind: "sys", by: null, text: LV.zeroLine(s.name, s.gsay), scope: "chars", to: [id] });
    after.set(id, takeSay(s).s);
  }
  for (const id of l.room?.chars ?? []) {
    // 상태이상의 줄은 방 전체에(W8-①-나)
    const s = after.get(id);
    if (!s?.asay) continue;
    await addLine(tx, l.room!.id, now, { kind: "sys", by: null, text: AT.line(s.name, s.asay), scope: "room", to: [] });
    after.set(id, takeAil(s).s);
  }
  await fallIn(ctx, l.room, after, l.w.kit);
  const moved = await saveSheets(tx, l.w.world, l.before, after, now);
  // 사망한 캐릭터를 다른 방에서 기다리고 있으면 바로 다시 세요(W8-①)
  deathRooms(ctx, l.before, after);
  const turned = syncPets(l.w.kit, after).filter((id) => after.has(id));
  if (petNews(after.values())) await ringDue(ctx, l.w.world);
  const news = [...new Set([...moved, ...turned])].map((id): FaceNews => {
    const s = after.get(id)!;
    return { id, face: faceOf(s, l.w.kit, l.w.rules), stats: s.stats, traits: s.traits, dead: !s.alive };
  });
  await sendFaces(tx, news);
  return { bag: await outOf(tx, l, me, true), news };
}

type Act = "item.use" | "item.equip" | "item.drop" | "item.give" | "trade.offer" | "shop.trade" | "mpc.gift" | "quest.act" | "edu.take" | "craft.act" | "farm.act" | "base.act" | "store.act" | "letter.act" | "comm.act" | "pet.act" | "bond.act" | "gacha.act" | "heal.act";
/** 그 방에 든 살아 있는 내 캐릭터인가 — 아니면 그대로 돌려줄 거절(남의 캐릭터 = 없는 캐릭터) */
export async function myChar(ctx: DoorCtx, r: RoomLock, char: unknown, act: Act): Promise<{ id: string } | Fail> {
  const v = ctx.viewer;
  const base = { ...r.w.t, done: r.done };
  const c = r.chars.find((x) => x.id === char);
  if (c) {
    const a = worldCan(v, act, { ...base, own: c.owner === v.id, in_room: true, body: c.body });
    return a.result === "ok" ? { id: c.id } : refuse(a);
  }
  const [mine] = isIdLike(char) ? ((await ctx.tx`select body from app.w_characters where id = ${char} and world_id = ${r.w.id} and owner_id = ${v.id} and state = 'ok'`) as unknown as Raw[]) : [];
  return mine ? refuse(worldCan(v, act, { ...base, own: true, in_room: false, body: mine.body as CharBody })) : FORBIDDEN;
}

const oneTo = (x: unknown, max: number): x is number => typeof x === "number" && Number.isInteger(x) && x >= 1 && x <= max;
type In = { room: unknown; char: unknown; row: unknown; key: unknown };
/** 문 하나의 겉: 번호표 → 방 잠금 → 내 캐릭터인가 → 캐릭터 잠금 → 읽기 → 일 */
function bagDoor(ctx: DoorCtx, name: string, act: Act, input: In, work: (r: RoomLock, l: Loaded, id: string) => Promise<BagDone | Fail>, others: (r: RoomLock, id: string) => Promise<string[]> = async () => [], notice: () => Promise<boolean> = async () => false) {
  return onceDoor<BagDone>(ctx, name, input.key, async () => {
    // 방 잠금 — 내보내기를 켠 장소의 다른 방 · (세계 범위 장소 열기면) 열린 방 모두도 같이(W5-② · D11-W5-2 6장 2 · 3번)
    if (!isIdLike(input.room)) return NOT_FOUND;
    const r = await lockRun(ctx, input.room, await notice());
    if (isFail(r)) return r;
    const me = await myChar(ctx, r, input.char, act);
    if (isFail(me)) return me;
    const ids = [...new Set([me.id, ...(await others(r, me.id))])];
    await lockInOrder(ctx.tx, { chars: ids });
    // 다른 방의 진행에 묶인 캐릭터는 아이템을 못 써요(대화 · 주사위는 됨 — P14 · R10)
    if (await boundElsewhere(ctx.tx, me.id, r.id, ctx.now)) return stop("char_busy");
    // 이 방에서 싸우는 중이면 쓰기 · 장착은 행동 줄로만(싸우는 사람에게 쓰는 것도 — Y155). 주기 · 버리기는 돼요
    if (act !== "item.drop" && (await anyFighting(ctx.tx, r.id, ids))) return stop("in_battle");
    // 고른 사람이 **다른 방에서** 싸우는 중이어도(이 방에도 같이 든 캐릭터) 밖에서는 못 써 줘요(D11-review-8 3장 ① · Y186)
    if (act !== "item.drop" && (await fightingAnywhere(ctx.tx, r.w.id, ids.filter((id) => id !== me.id)))) return stop("in_battle");
    const l = await loadSheets(ctx.tx, r.w.id, ids, ctx.now);
    l.room = { id: r.id, chars: r.chars.map((c) => c.id) };
    // "행동 못 함"에 걸려 있으면 그 일은 안 되고, 그렇게 누른 것도 한 턴이에요(그래야 풀려요 — D6b 9장)
    const s = l.now.get(me.id)!;
    if (act !== "item.drop" && stunned(s, "item", l.w.kit)) return done({ ...(await settle(ctx, l, new Map(l.now).set(me.id, turnOver(s, l.w.kit)), me.id)), stuck: true as const });
    const out = await work(r, l, me.id);
    if (isFail(out)) return out;
    // 아이템이 줄어든 캐릭터 · 이 방에서 미뤄 둔 캐릭터의 내보내기(D11 9-3)
    await applyKicks(ctx, r.w.id, ids, r.chars.map((c) => c.id));
    return done(out);
  }, { keep: false });
}

/** 행동 횟수를 채우는 때(세계 설정 › 채우는 시각 · 처음 값 새벽 5시)까지 — "오늘 하루" 효과가 끝나는 때(엔진의 dayEnd와 같은 셈 · W5-③-가) */
import { dayEnd } from "../../engine/happen";
export { dayEnd };

/**
 * 쓰기 — to = 고른 캐릭터(그럴 물건일 때만 · "고른 여러 명"은 번호 목록) · n = 몇 개(안 적으면 하나 — 그사이 열려 있던 옛 화면).
 * 여러 개는 하나씩 차례로 쓰는 것과 같고 더 바뀔 것이 없으면 멈춰요 — 실제로 쓴 수만 줄고, 대화방에는 한 줄(R58). 바뀔 것이 없으면 안 쓴 것으로(막힘 + 까닭 · 물건은 그대로) */
export const w_item_use = defineDoor<In & { to: string[]; list: boolean; n: number }, BagDone>({
  name: "w_item_use",
  mode: "write",
  open: "signed_in",
  input: (args) => {
    const list = Array.isArray(args[3]);
    const to = (list ? args[3] : args[3] === null || args[3] === undefined ? [] : [args[3]]) as unknown[];
    if (to.length > EFFECT.picks.max || !to.every(isIdLike) || new Set(to).size !== to.length) return { ok: false, fail: invalid("to") };
    const many = typeof args[4] === "number"; // 옛 화면은 넷째 다음이 바로 번호표(글자)예요
    if (many && !oneTo(args[4], BAG.use)) return { ok: false, fail: invalid("n") };
    return { ok: true, value: { room: args[0], char: args[1], row: args[2], to: to as string[], list, n: many ? (args[4] as number) : 1, key: args[many ? 5 : 4] } };
  },
  run: (ctx, input) =>
    bagDoor(
      ctx, "w_item_use", "item.use", input,
      async (r, l, me) => {
        const room = r.chars.filter((c) => c.owner !== null && c.body !== "dead" && l.now.has(c.id)).map((c) => c.id);
        const b = l.now.get(me)!.bag.find((x) => x.id === input.row && x.slot === null);
        const it = b && l.w.kit.item(b.item);
        // 안 고르는 물건에 대상을 보낸 것은 무시해요. 고른 사람이 그사이 빠졌거나 사망했으면 막아요
        const aims = it && b ? aimsOf(effectsOf(it, b.grade)) : 0;
        const to = aims ? input.to : [];
        // 고른 여러 명 — 정한 수를 넘거나, 한 명짜리에 목록이 오면 통째로 거절(스킬과 같게 · Y145)
        if (to.length > Math.max(1, aims) || (aims === 1 && input.list)) return stop("target_many");
        // 부활이 든 물건은 같은 방의 사망한 캐릭터에게만(Y10 — W8-①-나) · 변이를 푸는 물건은 같은 방의 변이한 캐릭터에게만(유예가 끝난 사람은 이미 사망한 사람 — W8-②-나 · R50)
        const at = it && b ? aimAt(effectsOf(it, b.grade)) : "live";
        const fits = (id: string) => { const s0 = l.now.get(id); return at === "live" ? room.includes(id) : r.chars.some((c) => c.id === id && c.owner !== null) && aimFits(s0, at) && !dies(s0!, l.w.kit); };
        if (!to.every(fits)) return stop("target_gone");
        const got = useMany(l.now, { me, pick: to[0] ?? null, picks: to, room }, String(input.row), input.n, l.w.kit, dayEnd(l.w.kit.now, l.w.kit.dayH));
        if (!got.ok) return stop(got.why);
        const name = (id: string) => got.all.get(id)!.name;
        await sysLine(ctx.tx, r.id, ctx.now, BT.line.use(name(me), got.item.n, got.item.say, barSays(got.changes, me, name, (k) => l.w.rules.bars[k].n), got.used));
        // 호감도(W6-① — 효과 "호감도")는 그 캐릭터의 주인 · GM 쪽에게만(Y86)
        // 써서 남을 낫게 했으면 유대(W8-①-나 — 바뀐 것이 보일 때만 한 줄)
        for (const t of bondLines(got.changes.filter((c): c is BondChange => c.t === "bond"), name, l.w.kit)) await sysLine(ctx.tx, r.id, ctx.now, t);
        for (const f of favorLines(got.changes, l.w.kit, name)) await addLine(ctx.tx, r.id, ctx.now, { kind: "sys", by: null, text: f.text, scope: "chars", to: [f.to] });
        const res = await settle(ctx, l, got.all, me);
        // 장소 열기 · 플래그 켜기(W5-②) — 범위대로 켜고, 새로 열린 장소는 알림 줄
        if (got.flags.length) await itemFlags(ctx, r.w.id, r.id, got.flags);
        return { ...res, used: got.used };
      },
      async (r, me) => {
        // 잠글 사람: 고른 캐릭터 · "같은 방 전원" 물건이면 그 방의 모두
        const alive = r.chars.filter((c) => c.owner !== null && c.body !== "dead").map((c) => c.id);
        const [x] = isIdLike(input.row)
          ? ((await ctx.tx`select l.data from app.w_inventory i join app.w_list_items l on l.id = i.item_id where i.id = ${input.row} and i.character_id = ${me}`) as unknown as Raw[])
          : [];
        const downs = r.chars.filter((c) => c.owner !== null && c.body === "dead").map((c) => c.id);
        const all = x && /"tg"\s*:\s*"room"/.test(JSON.stringify(x.data));
        return all ? [...new Set([...alive, ...input.to.filter((id) => downs.includes(id))])] : input.to.filter((id) => alive.includes(id) || downs.includes(id));
      },
      async () => {
        // 세계 범위 해금 플래그를 켜는 물건이면 열린 방을 모두 먼저 잠가요(알림 줄)
        if (!isIdLike(input.row)) return false;
        const [x] = (await ctx.tx`select l.data, l.world_id from app.w_inventory i join app.w_list_items l on l.id = i.item_id where i.id = ${input.row}`) as unknown as Raw[];
        if (!x || !/"(place_open|flag_on)"/.test(JSON.stringify(x.data))) return false;
        const u = await worldUnlocks(ctx.tx, x.world_id as string);
        const fx = JSON.stringify(x.data);
        return [...u.flags, ...u.places.keys()].some((id) => fx.includes(`"${id}"`));
      },
    ),
});

const barSays = (changes: readonly Change[], me: string, name: (id: string) => string, bar: (k: "hp" | "pol" | "men") => string): string[] =>
  changes.flatMap((c) => (c.t === "bar" ? [BT.line.bar(c.who === me ? null : name(c.who), bar(c.k), c.by, c.to)] : c.t === "gauge" ? [BT.line.bar(c.who === me ? null : name(c.who), c.n, c.by, c.to)] : c.t === "pet" ? [LV.take(c.n, c.kept)] : c.t === "ail" || c.t === "revive" || c.t === "mut" ? [`${c.who === me ? "" : `${name(c.who)} `}${c.t === "ail" ? AT.change(c.n, c.how, c.lv) : c.t === "mut" ? (c.how === "cure" ? BDT.cured(c.n) : BDT.delayed(c.left)) : AT.revived(c.to)}`] : []));

/** 장착 — at = 다 찬 장비칸에서 몇 번째 것과 바꿀지(안 적으면 첫 칸) */
export const w_item_equip = defineDoor<In & { at: number | null }, BagDone>({
  name: "w_item_equip",
  mode: "write",
  open: "signed_in",
  input: (args) => {
    const at = args[3] ?? null;
    return at === null || (typeof at === "number" && Number.isInteger(at)) ? { ok: true, value: { room: args[0], char: args[1], row: args[2], at, key: args[4] } } : { ok: false, fail: invalid("at") };
  },
  run: (ctx, input) =>
    bagDoor(ctx, "w_item_equip", "item.equip", input, async (r, l, me) => {
      const got = equipItem(l.now.get(me)!, String(input.row), input.at, l.w.kit);
      if (!got.ok) return stop(got.why);
      await sysLine(ctx.tx, r.id, ctx.now, BT.line.equip(got.s.name, got.item.n, got.slot, got.off?.n ?? null));
      return settle(ctx, l, new Map(l.now).set(me, got.s), me);
    }),
});

export const w_item_unequip = defineDoor<In, BagDone>({
  name: "w_item_unequip",
  mode: "write",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { room: args[0], char: args[1], row: args[2], key: args[3] } }),
  run: (ctx, input) =>
    bagDoor(ctx, "w_item_unequip", "item.equip", input, async (r, l, me) => {
      const got = unequipItem(l.now.get(me)!, String(input.row), l.w.kit);
      if (!got.ok) return stop(got.why);
      if (got.item) await sysLine(ctx.tx, r.id, ctx.now, BT.line.unequip(got.s.name, got.item.n));
      return settle(ctx, l, new Map(l.now).set(me, got.s), me);
    }),
});

/** 버리기 — row = 가방 줄 하나(n개) · 또는 고른 줄들의 목록(줄마다 화면에서 본 수 · W9-②-다). 목록은 하나라도 못 버리면 아무것도 안 버려요. 대화방에는 안 적어요(가방 속은 남이 못 보는 것이라서). 버린 물건은 사라져요 */
export const w_item_drop = defineDoor<In & { rows: { id: string; n: number }[] }, BagDone>({
  name: "w_item_drop",
  mode: "write",
  open: "signed_in",
  input: (args) => {
    const list = Array.isArray(args[2]) ? (args[2] as unknown[]) : [{ id: args[2], n: args[3] }];
    const rows = list.flatMap((x) => { const o = x as Raw | null; return o && typeof o === "object" && typeof o.id === "string" && isIdLike(o.id) && oneTo(o.n, BAG.safe) ? [{ id: o.id, n: o.n as number }] : []; });
    if (!rows.length || rows.length !== list.length || rows.length > BAG.safe || new Set(rows.map((x) => x.id)).size !== rows.length) return { ok: false, fail: invalid(Array.isArray(args[2]) ? "rows" : "n") };
    return { ok: true, value: { room: args[0], char: args[1], row: rows[0]!.id, rows, key: args[4] } };
  },
  run: (ctx, input) =>
    bagDoor(ctx, "w_item_drop", "item.drop", input, async (_r, l, me) => {
      const got = dropMany(l.now.get(me)!, input.rows, l.w.kit);
      return got.ok ? settle(ctx, l, new Map(l.now).set(me, got.s), me) : stop(got.why);
    }),
});
