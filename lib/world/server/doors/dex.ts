import "server-only";
import { memberish } from "@/lib/auth/can";
import { toImageRef } from "@/lib/media/refs";
import { FORBIDDEN, NOT_FOUND, defineDoor, invalid, type DoorCtx } from "@/lib/server/door";
import { isIdLike } from "@/lib/server/ids";
import { addNotes } from "@/lib/server/notify/make";
import { queuePush } from "@/lib/server/push/send";
import { kindsOf } from "../../alarms";
import { gmSide, worldCan } from "../../can";
import { handCard, handLines, type DexOut } from "../../engine/dex";
import { chipsFor } from "../../engine/run";
import { readIntroFit, fitPut } from "../../fit";
import { dexNote, dexSetOf, readHandout, type HandoutDef } from "../../handouts";
import { readLists } from "../../items";
import { DEX } from "../../limits";
import { readSys } from "../../rollRules";
import { DT } from "../../textDex";
import type { DexRow, DexView, HandWho } from "../../types";
import { done, iso, isFail, lockWorld, onceDoor, peekWorld, refuse, stop, type Raw } from "../common";
import { loadBoard, lockRun } from "../board";
import { saveDex, seeLearn, spotOf } from "../dex";
import { infosOf } from "../lists";
import { addLine } from "../lines";
import { lockInOrder } from "../once";
import { peekRoom } from "../rooms";
import { roomsNow } from "../tool";
import { myChar } from "./bag";
import { gmPeek } from "./lists";
import { eduSeen } from "./mpc";

/**
 * 도감과 핸드아웃의 문(W10-①-가 · D6b 6 · 10 · 11장 · D11-W10-1) — 도감 보기 w_dex · 공개하기 w_hand_open · 캐릭터에게 주기 w_hand_who · w_hand_give · "봤어요" w_learn_seen.
 *
 * - 도감 = 그 캐릭터의 주인 · GM 쪽. 그 밖에는 없는 캐릭터와 같은 답(Y219). 구경꾼 · 캐릭터를 안 고른 사람은 세계관과 공개된 핸드아웃만.
 * - 못 얻은 것은 **수만**(물음표일 때) — 이름 · 번호 · 그림은 어디에도 안 실어요. 숨김이면 수도 안 보내요(엔딩의 수만 늘 · P8).
 * - 비밀 핸드아웃은 받은 캐릭터의 주인 · GM 쪽에게만. 남의 비밀은 수에도 안 들어가요(Y216). 누가 얻었나는 GM 쪽에게만(P8).
 */
const FILE = (x: unknown): string | null => (typeof x === "string" && x ? x : null);
const picOf = (d: Raw) => ({ pic: FILE(d.pic), ...fitPut(d.pic_fit) });
const obj = (x: unknown): Raw => (x && typeof x === "object" && !Array.isArray(x) ? (x as Raw) : {});
type Got = { char: string; place: string; day: number; at: string; n: number; data: Raw };

export const w_dex = defineDoor<{ id: unknown; char: unknown; gm: boolean }, DexView>({
  name: "w_dex",
  mode: "read",
  open: "anyone",
  // 도감 · 받은 핸드아웃 · 목록 표는 아무도 직접 못 읽는 표라 서버 그대로 읽고, 그 사람이 봐도 되는 것만 골라 줘요(Y219 · Y216)
  reads: "server",
  input: (args) => ({ ok: true, value: { id: args[0], char: args[1] ?? null, gm: args[2] === true } }),
  run: async (ctx, { id, char, gm: asGm }) => {
    const { tx, viewer: v } = ctx;
    const w = await peekWorld(ctx, id);
    if (isFail(w)) return w;
    if (worldCan(v, "world.enter", w.t).result !== "ok") return NOT_FOUND;
    const gm = asGm && gmSide(w.t.seat) && memberish(v);
    if (asGm && !gm) return FORBIDDEN;
    const [c] = !gm && isIdLike(char) ? ((await tx`select id, name, owner_id, body from app.w_characters where id = ${char} and world_id = ${w.id} and state = 'ok' and owner_id is not null`) as unknown as Raw[]) : [];
    if (!gm && char !== null && (!c || worldCan(v, "bag.see", { ...w.t, own: v.id !== null && c.owner_id === v.id }).result !== "ok")) return NOT_FOUND;
    const me = (c?.id as string | undefined) ?? null;
    const inside = gm || me !== null;
    const [p] = (await tx`select rules from app.w_world_private where world_id = ${w.id}`) as unknown as Raw[];
    const rules = obj(p?.rules);
    const sys = readSys(rules.sys);
    const on = { dex: sys.dex, end: sys.endings && inside };
    if (!on.dex && !on.end) return stop("dex_off");
    const how = dexSetOf(rules);
    const lists = readLists(rules.lists);
    const who = gm ? null : me ? [me] : [];
    const mine = who === null ? tx`` : tx`and character_id = any(${who}::text[])`;
    const [dex, hands, ends, items, infos, bag, chars, flags] = (await Promise.all([
      on.dex && inside ? tx`select character_id, kind, ref_id, n, place, day, data, at from app.w_dex where world_id = ${w.id} and kind in ('info', 'enemy', 'tracker', 'item') ${mine} order by at, ref_id` : [],
      on.dex ? tx`
        select h.character_id, h.handout_id, h.open, h.place, h.day, h.at, l.name, l.data from app.w_handouts h join app.w_list_items l on l.id = h.handout_id
         where h.world_id = ${w.id} ${gm ? tx`` : tx`and (h.character_id = any(${who ?? []}::text[]) or h.open or l.data ->> 'open' = 'all')`} order by h.at, h.handout_id` : [],
      on.end ? tx`select character_id, ending_id, at, day, place from app.w_endings where world_id = ${w.id} ${mine} order by at, ending_id` : [],
      inside ? tx`
        select id, kind, name, data, hidden, draft from app.w_list_items l where world_id = ${w.id}
           and kind = any(${[...(on.dex ? ["item", "enemy", "tracker", ...(gm ? ["handout"] : [])] : []), ...(on.end ? ["ending"] : [])]}::text[])
           ${gm ? tx`` : tx`and (exists (select 1 from app.w_dex d where d.character_id = ${me} and d.kind = l.kind and d.ref_id = l.id) or exists (select 1 from app.w_endings e where e.character_id = ${me} and e.ending_id = l.id))`}
         order by ord, name, id` : [],
      on.dex && inside && (gm || how.info === "q") ? infosOf(tx, w.id) : [],
      me ? tx`select item_id, sum(n)::int as n from app.w_inventory where character_id = ${me} group by item_id` : [],
      gm ? tx`select id, name from app.w_characters where world_id = ${w.id} and state = 'ok' and owner_id is not null order by approved_at, id` : [],
      gm ? tx`select id, name from app.w_flag_defs where world_id = ${w.id}` : [],
    ])) as unknown as Raw[][];
    const nameOf = new Map(chars!.map((x) => [x.id as string, x.name as string]));
    const flagOf = new Map(flags!.map((x) => [x.id as string, x.name as string]));
    const got = new Map<string, Got[]>();
    const put = (k: string, x: Raw) => void got.set(k, [...(got.get(k) ?? []), { char: x.character_id as string, place: x.place as string, day: Number(x.day), at: iso(x.at), n: Number(x.n ?? 0), data: obj(x.data) }]);
    for (const x of dex!) if (!gm || nameOf.has(x.character_id as string)) put(`${x.kind}:${x.ref_id}`, x);
    for (const x of ends!) if (!gm || nameOf.has(x.character_id as string)) put(`ending:${x.ending_id}`, x);
    const at = (g: readonly Got[]) => ({ place: g[0]?.place ?? "", day: g[0]?.day ?? 0, at: g[0]?.at ?? null, ...(gm ? { who: [...new Set(g.map((x) => x.char))].map((x) => nameOf.get(x)!) } : {}) });

    const rows: DexRow[] = [];
    // 정보 — 제목이 같으면 하나. 내용은 얻을 때의 글(GM 쪽은 지금 블록의 글까지)
    const titles = new Map<string, Got[]>([...got].flatMap(([k, g]): [string, Got[]][] => (k.startsWith("info:") ? [[k.slice(5), g]] : [])));
    const blocks = new Map(infos!.map((x) => [x.name as string, x.id as string]));
    if (gm) for (const t of blocks.keys()) if (!titles.has(t)) titles.set(t, []);
    const now = gm && blocks.size ? await bodies(ctx, w.id) : new Map<string, string>();
    for (const [t, g] of titles) rows.push({ k: "info", id: `i:${t}`, n: t, b: typeof g[0]?.data.b === "string" ? (g[0].data.b as string) : (now.get(t) ?? ""), pic: null, ...at(g) });
    // 핸드아웃 — 같은 것을 여럿이 받았어도 한 줄. 공개 = 비밀이 아니거나 · 누구의 것이든 공개됨
    const hs = new Map<string, { def: HandoutDef; list: Raw[] }>();
    for (const x of hands!) {
      if (gm && !nameOf.has(x.character_id as string)) continue;
      const k = x.handout_id as string;
      hs.set(k, { def: hs.get(k)?.def ?? readHandout(k, x.name as string, x.data), list: [...(hs.get(k)?.list ?? []), x] });
    }
    if (gm) for (const x of items!) if (x.kind === "handout" && x.draft !== true && !hs.has(x.id as string)) hs.set(x.id as string, { def: readHandout(x.id as string, x.name as string, x.data), list: [] });
    const canOpen = me !== null && worldCan(v, "quest.act", { ...w.t, done: false, own: true, in_room: true, body: c!.body as "ok" }).result === "ok";
    for (const { def, list } of hs.values()) {
      const open = def.open === "all" || list.some((x) => x.open === true);
      const own = list.find((x) => x.character_id === me);
      const g = (own ? [own] : inside ? list : []).map((x): Got => ({ char: x.character_id as string, place: x.place as string, day: Number(x.day), at: iso(x.at), n: 0, data: {} }));
      rows.push({
        k: "ho", id: def.id, n: def.n, b: def.body, pic: def.pic, ...(def.fit ? { fit: def.fit } : {}), ...at(own || gm ? g : []), sec: !open,
        // 공개 방법은 받은 사람 · GM 쪽에게만(플래그의 이름은 GM 쪽에게만 — P2)
        ...(own || gm ? { how: def.open, self: def.self } : {}), ...(gm && def.flag ? { flag: flagOf.get(def.flag) ?? "" } : {}),
        can: !open && list.length > 0 && (gm || (!!own && def.self && canOpen)), ...(gm ? { who: list.map((x) => nameOf.get(x.character_id as string)!) } : {}),
      });
    }
    const catOf = new Map(lists.cats.map((x) => [x.id, x.n]));
    const have = new Map(bag!.map((x) => [x.item_id as string, Number(x.n)]));
    const endRows: DexRow[] = [];
    for (const x of items!) {
      const d = obj(x.data);
      const k = x.kind as string;
      const g = got.get(`${k}:${x.id}`) ?? [];
      if (k === "handout" || (!g.length && (!gm || x.draft === true))) continue;
      const base = { id: x.id as string, n: x.name as string, ...picOf(d), ...at(g) };
      if (k === "ending") endRows.push({ k: "end", ...base, b: typeof d.body === "string" ? d.body : "" });
      else if (k === "item") rows.push({ k: "item", ...base, b: typeof d.d === "string" ? d.d : "", cat: catOf.get(d.cat as string) ?? "", ...(me ? { have: have.get(x.id as string) ?? 0 } : {}) });
      else if (k === "enemy" || k === "tracker") rows.push({ k, ...base, b: dexNote(d.dex), kill: g.reduce((a, y) => a + y.n, 0) });
    }
    // 전체 수 — 물음표인 것만. 얻은 뒤 목록에서 숨기거나 지운 것도 얻은 수에 들어가서, 전체는 늘 얻은 수보다 작지 않게
    const all: DexView["all"] = { info: null, enemy: null, item: null };
    let endAll = endRows.length;
    if (inside) {
      const ids = (k: string) => new Set([...rows, ...endRows].flatMap((r) => (r.k === k ? [r.id] : [])));
      const cnt = (await tx`select kind, id from app.w_list_items where world_id = ${w.id} and not hidden and not draft and kind = any(${[...(on.dex && !gm && how.item === "q" ? ["item"] : []), ...(on.dex && !gm && how.enemy === "q" && sys.battle ? ["enemy", "tracker"] : []), ...(on.end ? ["ending"] : [])]}::text[])`) as unknown as Raw[];
      const plus = (k: string, of = k) => { const have0 = ids(of); return have0.size + cnt.filter((x) => x.kind === k && !have0.has(x.id as string)).length; };
      if (on.dex && !gm) {
        if (how.info === "q") all.info = new Set([...titles.keys(), ...blocks.keys()]).size;
        if (how.enemy === "q") all.enemy = plus("enemy") + plus("tracker");
        if (how.item === "q") all.item = plus("item");
      }
      if (on.end) endAll = plus("ending", "end");
    }
    const pic = toImageRef(w.row.intro_pic);
    return done({
      char: me ? { id: me, name: c!.name as string } : null, gm, on,
      lore: { t: w.name, b: (w.row.intro as string) ?? "", pic: pic && "file" in pic ? { file: pic.file, fit: readIntroFit(w.row.intro_fit) } : null },
      rows, ends: endRows, all, endAll, how, cats: lists.cats.map((x) => x.n),
    });
  },
});
/** 지금 블록에 적힌 정보의 글(제목 → 내용) — GM 쪽의 도감에만 */
async function bodies(ctx: DoorCtx, world: string): Promise<Map<string, string>> {
  const rows = (await ctx.tx`
    select btrim(x.v -> 'v' ->> 'title') as t, x.v -> 'v' ->> 'body' as b from app.w_entries e, jsonb_path_query(e.data, '$.** ? (@.t == "gain" && @.v.kind == "info")') x (v)
     where e.world_id = ${world} and e.data ->> 'draft' is distinct from 'true' and position('"info"' in e.data::text) > 0 order by x.v ->> 'id' desc`) as unknown as Raw[];
  return new Map(rows.map((r) => [(r.t as string | null) ?? "", (r.b as string | null) ?? ""]));
}

/* ── 공개하기 ── */

type Done = { done: true };
/** 비밀 핸드아웃을 모두에게 — 받은 사람 본인(본인 공개가 켜진 것만 · 이 방에 든 살아 있는 내 캐릭터로) · GM 쪽. 이 방에 공개 카드가 나오고, 도감에는 세계 모두에게. 되돌릴 수 없어요 */
export const w_hand_open = defineDoor<{ room: unknown; char: unknown; hand: unknown; key: unknown }, Done>({
  name: "w_hand_open",
  mode: "write",
  open: "signed_in",
  input: (args) => (isIdLike(args[2]) ? { ok: true, value: { room: args[0], char: args[1] ?? null, hand: args[2], key: args[3] } } : { ok: false, fail: invalid("hand") }),
  run: (ctx, { room, char, hand, key }) =>
    onceDoor<Done>(ctx, "w_hand_open", key, async () => {
      const { tx, now } = ctx;
      if (!isIdLike(room)) return NOT_FOUND;
      const r = await lockRun(ctx, room, false);
      if (isFail(r)) return r;
      const gm = char === null;
      if (gm) {
        const a = worldCan(ctx.viewer, "gm.tool", r.w.t);
        if (a.result !== "ok") return refuse(a);
      } else {
        const me = await myChar(ctx, r, char, "quest.act");
        if (isFail(me)) return me;
      }
      const list = (await tx`
        select h.character_id, h.open, c.name as cn, l.id, l.name, l.data from app.w_handouts h join app.w_list_items l on l.id = h.handout_id join app.w_characters c on c.id = h.character_id
         where h.world_id = ${r.w.id} and h.handout_id = ${hand as string} ${gm ? tx`` : tx`and h.character_id = ${char as string}`} order by h.at, h.character_id for update of h`) as unknown as Raw[];
      if (!list.length) return stop("hand_gone");
      const def = readHandout(list[0]!.id as string, list[0]!.name as string, list[0]!.data);
      const [any] = (await tx`select 1 as x from app.w_handouts where world_id = ${r.w.id} and handout_id = ${def.id} and open limit 1`) as unknown as Raw[];
      if (def.open === "all" || any) return stop("hand_open");
      if (!gm && !def.self) return stop("hand_self");
      await tx`update app.w_handouts set open = true where handout_id = ${def.id} and character_id = any(${list.map((x) => x.character_id as string)})`;
      const who = list.map((x) => ({ id: x.character_id as string, n: x.cn as string }));
      await addLine(tx, r.id, now, { kind: "handout", by: null, text: gm ? DT.line.flag(def.n) : DT.card.textShown(who[0]!.n, def.n), card: handCard(def, gm ? [] : who, true) });
      return done({ done: true as const });
    }),
});

/* ── 캐릭터에게 주기(목록 관리 › 핸드아웃 · 확정 2027-01-02 ③) ── */

async function giveTo(ctx: DoorCtx, world: string, hand: string): Promise<{ def: HandoutDef; hidden: boolean; chars: { id: string; n: string; owner: string; had: boolean }[] } | null> {
  const [l] = (await ctx.tx`select id, name, data, hidden, draft from app.w_list_items where id = ${hand} and world_id = ${world} and kind = 'handout'`) as unknown as Raw[];
  if (!l || l.draft === true) return null;
  const chars = (await ctx.tx`
    select c.id, c.name, c.owner_id, h.handout_id is not null as had from app.w_characters c left join app.w_handouts h on h.character_id = c.id and h.handout_id = ${hand}
     where c.world_id = ${world} and c.state = 'ok' and c.owner_id is not null and c.body <> 'dead' order by c.approved_at, c.id`) as unknown as Raw[];
  return { def: readHandout(l.id as string, l.name as string, l.data), hidden: l.hidden === true, chars: chars.map((c) => ({ id: c.id as string, n: c.name as string, owner: c.owner_id as string, had: c.had === true })) };
}
/** 줄 수 있는 캐릭터들 — GM 쪽만 */
export const w_hand_who = defineDoor<{ id: unknown; hand: unknown }, HandWho>({
  name: "w_hand_who",
  mode: "read",
  open: "signed_in",
  // 받은 핸드아웃의 표는 아무도 직접 못 읽어요. 문이 GM 쪽인지 먼저 봐요(Y218)
  reads: "server",
  input: (args) => (isIdLike(args[1]) ? { ok: true, value: { id: args[0], hand: args[1] } } : { ok: false, fail: invalid("hand") }),
  run: async (ctx, { id, hand }) => {
    const w = await gmPeek(ctx, id);
    if (isFail(w)) return w;
    const g = await giveTo(ctx, w.id, hand as string);
    return g ? done({ n: g.def.n, open: g.def.open, chars: g.chars.map(({ id: c, n, had }) => ({ id: c, n, had })) }) : NOT_FOUND;
  },
});
/** 고른 캐릭터들에게 바로 — 지금 있는 방에 카드(비밀이면 그 사람 · GM 쪽에게만), 방에 없으면 도감과 알림만. 이미 받은 캐릭터는 건너뛰어요. 답 = 새로 받은 수 */
export const w_hand_give = defineDoor<{ id: unknown; hand: string; chars: string[]; key: unknown }, { n: number }>({
  name: "w_hand_give",
  mode: "write",
  open: "signed_in",
  input: (args) => {
    const list = Array.isArray(args[2]) ? [...new Set(args[2] as unknown[])] : [];
    return isIdLike(args[1]) && list.length > 0 && list.length <= DEX.give && list.every(isIdLike) ? { ok: true, value: { id: args[0], hand: args[1] as string, chars: list as string[], key: args[3] } } : { ok: false, fail: invalid("chars") };
  },
  run: (ctx, { id, hand, chars, key }) =>
    onceDoor<{ n: number }>(ctx, "w_hand_give", key, async () => {
      const { tx, now, viewer: v } = ctx;
      const w = await lockWorld(ctx, id);
      if (isFail(w)) return w;
      const a = worldCan(v, "gm.tool", w.t);
      if (a.result !== "ok") return refuse(a);
      const [p] = (await tx`select rules from app.w_world_private where world_id = ${w.id}`) as unknown as Raw[];
      if (!readSys(obj(p?.rules).sys).handout) return stop("dex_off");
      const at = await roomsNow(tx, chars);
      await lockInOrder(tx, { rooms: [...new Set([...at.values()].map((r) => r.id))], chars });
      const g = await giveTo(ctx, w.id, hand);
      if (!g || g.hidden) return stop("hand_gone");
      if (chars.some((c) => !g.chars.some((x) => x.id === c))) return stop("target_gone");
      const to = g.chars.filter((c) => chars.includes(c.id) && !c.had);
      const where = await roomsNow(tx, chars); // 잠근 뒤에 다시
      const rooms = new Map<string | null, typeof to>();
      for (const c of to) { const r = where.get(c.id)?.id ?? null; rooms.set(r, [...(rooms.get(r) ?? []), c]); }
      for (const [room, list] of [...rooms].sort(([x], [y]) => String(x).localeCompare(String(y)))) {
        const spot = room ? await spotOf(tx, w.id, room) : { p: "", d: 0 };
        await saveDex(tx, w.id, list.map((c): DexOut => ({ k: "handout", id: g.def.id, at: spot, told: true, char: c.id })), now, room);
        if (room && at.get(list[0]!.id)?.id === room) for (const l of handLines(g.def, list.map((c) => ({ id: c.id, n: c.n })))) await addLine(tx, room, now, { kind: l.kind, by: null, text: l.text, card: l.card, scope: l.to.length ? "chars" : "room", to: l.to });
      }
      const ids = [...new Set(to.map((c) => c.owner))].filter((x) => x !== v.id);
      if (ids.length) {
        const rows = (await tx`select m.id, p.kinds from unnest(${ids}::text[]) as m(id) left join app.w_prefs p on p.world_id = ${w.id} and p.member_id = m.id order by m.id`) as unknown as Raw[];
        const ring = await addNotes(tx, rows.filter((x) => kindsOf(obj(p?.rules).al, x.kinds).w_hand).map((x) => x.id as string), { kind: "w_hand", ref_kind: "world", ref_id: w.id, group_key: `w_hand:${w.id}`, actor_id: null }, now);
        if (ring.length) queuePush(ctx, ring);
      }
      return done({ n: to.length });
    }),
});

/* ── 배울 곳의 "봤어요"(28 문서 8-7) ── */

/**
 * 읽기 문은 DB에 못 적어서, 훈련 버튼이 보이거나 MPC의 교육 칸을 열면 화면이 한 번 알려요. 무엇을 봤는지는 화면의 말을 안 믿고 **서버가 다시 셈**해요(Y220):
 * 훈련 = 지금 이 방에서 그 캐릭터의 진입 줄에 보이는 것(장소에 달린 것 · 잠긴 것까지) · 교육 = 그 MPC의 교육 칸에 보이는 것.
 */
export const w_learn_seen = defineDoor<{ room: unknown; char: unknown; mpc: unknown }, Done>({
  name: "w_learn_seen",
  mode: "write",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { room: args[0], char: args[1], mpc: args[2] ?? null } }),
  run: async (ctx, { room, char, mpc }) => {
    const { tx, now } = ctx;
    const r = await peekRoom(ctx, room);
    if (isFail(r)) return r;
    const me = await myChar(ctx, r, char, "edu.take");
    if (isFail(me)) return me;
    if (mpc !== null) {
      const got = await eduSeen(ctx, r, mpc, me.id);
      if (isFail(got)) return got;
      const at = await spotOf(tx, r.w.id, r.id);
      await seeLearn(tx, r.w.id, me.id, "edu", got.list.map((t) => ({ ref: `${got.mpc.id}:${t.id}`, place: at.p, n: t.n, by: got.mpc.n, u: t.up, c: t.price })), at.d, now);
      return done({ done: true as const });
    }
    const x = await loadBoard(ctx, r, false);
    if (!x.b.sys.growth) return stop("edu_off");
    const seen = chipsFor(x.b, x.l.w.kit, x.entries, me.id).filter((c) => c.act?.k === "train");
    const at = x.l.w.kit.dex!.spot!();
    await seeLearn(tx, r.w.id, me.id, "train", seen.map((c) => ({ ref: c.id, place: x.entries.find((e) => e.id === c.id)?.place ? at.p : "", n: c.name, a: c.act!.n })), at.d, now);
    return done({ done: true as const });
  },
});
