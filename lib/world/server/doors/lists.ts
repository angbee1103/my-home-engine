import "server-only";
import { FORBIDDEN, defineDoor, invalid, type DoorCtx } from "@/lib/server/door";
import { isIdLike, newId } from "@/lib/server/ids";
import { gmSide, worldCan } from "../../can";
import { sameValue, worldNameKey } from "../../input";
import { readLists, type Lists } from "../../items";
import type { ListKind } from "../../keys";
import { BOND, GAUGE, LIST_VIEW as V, SKILL } from "../../limits";
import { blocks, checkOne, ctxOf } from "../../lists/check";
import { picsOf } from "../../lists/pics";
import { KINDS, isListNow, maxOf } from "../../lists/kinds";
import type { ListBase, ListCtx } from "../../lists/spec";
import { sumOf, titleOf } from "../../lists/sum";
import { CFG_KEYS, LIST_FLT, type CfgKey, type ListAsk, type ListCfg, type ListFlt, type ListOpen, type ListProblem, type ListPut, type ListRows, type ListSaved, type ListUses } from "../../lists/types";
import { readPet } from "../../pets";
import { LK } from "../../textKinds";
import { LT } from "../../textList";
import { dropCharPics, fileOf } from "../charPics";
import { done, isFail, lockWorld, onceDoor, peekWorld, refuse, type Raw } from "../common";
import { replanPets, restartClock } from "../lively";
import { busyOf, loadListBase, openOf, refsOf, usesOf } from "../lists";
import { noteSkill } from "../note";
import { attachMatPic, dropSpareMatPics } from "../pics";
import { noteEdit } from "../recent";

/**
 * 목록 관리(W9-② · 시안 11-3 · D6b 5-5 · 13장) — **다섯 문 모두 그 세계의 GM · 공동 GM만**(Y191). 참여자에게는 목록이 통째로 "없는 것처럼"이에요.
 *
 * - 저장은 바뀐 항목만, **전부 되거나 전부 안 돼요.** 합치는 단위는 항목 하나(고친 차례 번호 `rev`): 내가 연 뒤로 남이 저장한 항목이 하나라도 있으면
 *   아무것도 저장하지 않고 그 항목의 지금 값을 돌려줘요(R16). 겹치지 않은 항목은 남의 저장을 안 덮어요.
 * - 서버가 화면과 같은 함수(lists/check.ts)로 다시 검사해요. 다른 세계의 번호 · 모르는 효과 · 범위 밖의 값 = 〈고칠 것〉으로 거절(Y192).
 * - 지우기: 쓰는 곳이 있거나 캐릭터가 가졌거나 진행하는 것은 막아요(Y193). 세계 줄을 잠근 채라 그사이 누가 얻을 수 없어요(R57).
 */
const obj = (x: unknown): Raw => (x && typeof x === "object" && !Array.isArray(x) ? (x as Raw) : {});
const TMP = /^tmp-[a-z0-9]{4,24}$/;

async function gmPeek(ctx: DoorCtx, id: unknown) {
  const w = await peekWorld(ctx, id);
  if (isFail(w)) return w;
  return !gmSide(w.t.seat) || worldCan(ctx.viewer, "world.config", w.t).result !== "ok" ? FORBIDDEN : w;
}

/** 화면의 바탕 — 규칙 · 목록 설정 · 고르는 목록의 이름들. 장소 표는 안쪽 읽기 역할에도 안 열려 있어서(0031) 서버 그대로 읽고, 문이 GM 쪽인지 봐요 */
export const w_list_base = defineDoor<{ id: unknown }, ListBase>({
  name: "w_list_base",
  mode: "read",
  reads: "server",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { id: args[0] } }),
  run: async (ctx, { id }) => {
    const w = await gmPeek(ctx, id);
    return isFail(w) ? w : done(await loadListBase(ctx.tx, w.id));
  },
});

/** 목록 한 쪽 — 찾기 · 거르기 · 쪽은 서버에서(2,000개까지라서) */
export const w_list_rows = defineDoor<{ id: unknown; ask: ListAsk }, ListRows>({
  name: "w_list_rows",
  mode: "read",
  reads: "server",
  open: "signed_in",
  input: (args) => {
    const r = obj(args[1]);
    if (!isListNow(r.kind)) return { ok: false, fail: invalid("kind") };
    const int = (x: unknown, a: number, b: number, d: number) => (typeof x === "number" && Number.isInteger(x) ? Math.min(b, Math.max(a, x)) : d);
    return {
      ok: true,
      value: {
        id: args[0],
        ask: {
          kind: r.kind, q: typeof r.q === "string" ? [...worldNameKey(r.q)].slice(0, V.q).join("") : "", flt: (LIST_FLT as readonly unknown[]).includes(r.flt) ? (r.flt as ListFlt) : "all",
          cat: typeof r.cat === "string" ? r.cat.slice(0, 20) : "", page: int(r.page, 1, 100_000, 1), per: int(r.per, 1, V.perMax, V.pc),
        },
      },
    };
  },
  run: async (ctx, { id, ask }) => {
    const w = await gmPeek(ctx, id);
    if (isFail(w)) return w;
    const { tx } = ctx;
    const { kind, q, flt, cat } = ask;
    const c = ctxOf(await loadListBase(ctx.tx, w.id));
    const hit = tx`
      l.world_id = ${w.id} and l.kind = ${kind}
      ${q ? (kind === "threshold" ? tx`and position(${q} in lower(l.data ->> 't')) > 0` : tx`and (position(${q} in l.name_key) > 0 or position(${q} in lower(concat_ws(' ', l.data ->> 'd', l.data ->> 't', l.data ->> 'body', l.data ->> 'say', l.data ->> 'inT'))) > 0)`) : tx``}
      ${cat && kind === "item" ? tx`and l.data ->> 'cat' = ${cat}` : tx``} ${flt === "draft" ? tx`and l.draft` : flt === "hidden" ? tx`and l.hidden` : tx``}`;
    const cols = tx`select l.id, l.kind, l.name, l.data, l.draft, l.hidden, l.rev, l.owner_char from app.w_list_items l`;
    const order = tx`order by l.ord, l.name, l.id`;
    const [a] = (await tx`select count(*)::int as n from app.w_list_items where world_id = ${w.id} and kind = ${kind}`) as unknown as Raw[];
    const isBad = (o: ListOpen) => blocks(checkOne(kind, o.id, o.n, o.d, c).faults, o.draft).length > 0;
    let list: ListOpen[];
    let n: number;
    if (flt === "bad") {
      list = ((await tx`${cols} where ${hit} ${order}`) as unknown as Raw[]).map(openOf).filter(isBad);
      n = list.length;
    } else {
      const [k] = (await tx`select count(*)::int as n from app.w_list_items l where ${hit}`) as unknown as Raw[];
      n = Number(k!.n);
      list = [];
    }
    const pages = Math.max(1, Math.ceil(n / ask.per));
    const page = Math.min(ask.page, pages);
    if (flt === "bad") list = list.slice((page - 1) * ask.per, page * ask.per);
    else if (n) list = ((await tx`${cols} where ${hit} ${order} limit ${ask.per} offset ${(page - 1) * ask.per}`) as unknown as Raw[]).map(openOf);
    return done({ rows: list.map((o) => ({ id: o.id, n: titleOf(kind, o.n, o.d, c), sub: sumOf(kind, o.d, c), draft: o.draft, hidden: o.hidden, bad: isBad(o), ...(kind === "item" && typeof o.d.rar === "string" ? { rar: o.d.rar } : {}) })), n, all: Number(a!.n), page, pages });
  },
});

/** 고치려고 항목 하나를 열어요(그사이 지워졌으면 null) */
export const w_list_open = defineDoor<{ id: unknown; item: string }, ListOpen | null>({
  name: "w_list_open",
  mode: "read",
  open: "signed_in",
  input: (args) => (isIdLike(args[1]) ? { ok: true, value: { id: args[0], item: args[1] } } : { ok: false, fail: invalid("item") }),
  run: async (ctx, { id, item }) => {
    const w = await gmPeek(ctx, id);
    if (isFail(w)) return w;
    const [r] = (await ctx.tx`select id, kind, name, data, draft, hidden, rev, owner_char from app.w_list_items where id = ${item} and world_id = ${w.id}`) as unknown as Raw[];
    return done(r && isListNow(r.kind) ? openOf(r) : null);
  },
});

/** 쓰는 곳 — 캐릭터 진행 표까지 봐야 해서 서버 그대로 읽어요(겉은 이름과 수뿐) */
export const w_list_uses = defineDoor<{ id: unknown; item: string }, ListUses>({
  name: "w_list_uses",
  mode: "read",
  reads: "server",
  open: "signed_in",
  input: (args) => (isIdLike(args[1]) ? { ok: true, value: { id: args[0], item: args[1] } } : { ok: false, fail: invalid("item") }),
  run: async (ctx, { id, item }) => {
    const w = await gmPeek(ctx, id);
    if (isFail(w)) return w;
    const [r] = (await ctx.tx`select id, kind from app.w_list_items where id = ${item} and world_id = ${w.id}`) as unknown as Raw[];
    return done(r ? await usesOf(ctx.tx, w.id, r.kind as ListKind, r.id as string) : { refs: [], n: 0, held: 0, run: 0 });
  },
});

/* ── 저장 ── */

type In = { id: unknown; items: ListPut[]; cfg: Partial<Record<CfgKey, { from: unknown; to: unknown }>>; key: unknown };
function readIn(args: readonly unknown[]): In | null {
  const r = obj(args[1]);
  const items = Array.isArray(r.items) ? r.items.map(obj) : null;
  if (!items || items.length > V.save) return null;
  const out: ListPut[] = [];
  for (const x of items) {
    const [id, rev] = [x.id, x.rev];
    if (!isListNow(x.kind) || !isIdLike(id) || typeof rev !== "number" || !Number.isInteger(rev) || rev < 0 || (rev === 0) !== TMP.test(id) || out.some((o) => o.id === id)) return null;
    if (rev === 0 && x.del === true) continue; // 만들었다가 지운 것 — 할 일이 없어요
    out.push({ id, kind: x.kind, rev, n: typeof x.n === "string" ? x.n : "", d: obj(x.d), draft: x.draft === true, hidden: x.hidden === true, ...(x.del === true ? { del: true as const } : {}) });
  }
  const cfg: In["cfg"] = {};
  for (const [k, v] of Object.entries(obj(r.cfg))) {
    if (!(CFG_KEYS as readonly string[]).includes(k)) return null;
    cfg[k as CfgKey] = { from: obj(v).from, to: obj(v).to };
  }
  return out.length || Object.keys(cfg).length ? { id: args[0], items: out, cfg, key: args[2] } : null;
}
/** 내용 묶음 안의 임시 번호를 새 번호로 */
function swap(x: unknown, ids: ReadonlyMap<string, string>): unknown {
  if (typeof x === "string") return ids.get(x) ?? x;
  if (Array.isArray(x)) return x.map((v) => swap(v, ids));
  return x && typeof x === "object" ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, swap(v, ids)])) : x;
}
const cfgNow = (l: Lists, k: CfgKey): ListCfg[CfgKey] => l[k];

export const w_list_save = defineDoor<In, ListSaved>({
  name: "w_list_save",
  mode: "write",
  open: "signed_in",
  input: (args) => {
    const v = readIn(args);
    return v ? { ok: true, value: v } : { ok: false, fail: invalid("items") };
  },
  run: (ctx, input) =>
    onceDoor<ListSaved>(ctx, "w_list_save", input.key, async () => {
      const { tx, viewer: v, now } = ctx;
      const w = await lockWorld(ctx, input.id);
      if (isFail(w)) return w;
      const a = worldCan(v, "world.config", w.t);
      if (a.result !== "ok") return refuse(a);
      const [p] = (await tx`select rules from app.w_world_private where world_id = ${w.id} for update`) as unknown as Raw[];
      const rules = obj(p?.rules);
      const lists = readLists(rules.lists);

      // ① 그사이 남이 바꾼 것 — 하나라도 있으면 아무것도 저장하지 않아요
      const had = new Map(
        ((await tx`select id, kind, name, name_key, data, draft, hidden, rev, owner_char from app.w_list_items where world_id = ${w.id} and id = any(${input.items.filter((x) => x.rev).map((x) => x.id)}) order by id for update`) as unknown as Raw[]).map((r) => [r.id as string, r]),
      );
      const clash = input.items.flatMap((x) => {
        const r = had.get(x.id);
        if (!x.rev || (r && r.kind === x.kind && Number(r.rev) === x.rev)) return [];
        // 내가 지우려던 것을 남도 지웠으면 그대로 됐어요
        return !r && x.del ? [] : [{ id: x.id, now: r && r.kind === x.kind ? openOf(r) : null }];
      });
      const cfgClash = (Object.keys(input.cfg) as CfgKey[]).filter((k) => !sameValue(cfgNow(lists, k), input.cfg[k]!.from) && !sameValue(cfgNow(lists, k), input.cfg[k]!.to)).map((k) => ({ key: k, now: cfgNow(lists, k) as unknown }));
      if (clash.length || cfgClash.length) return done({ saved: false as const, clash, cfg: cfgClash, problems: [] });

      // ② 목록 설정 — 읽기 함수가 그대로 받아들이는 모양만
      const nextLists = { ...obj(rules.lists), ...Object.fromEntries(Object.entries(input.cfg).map(([k, x]) => [k, x!.to])) };
      const after = readLists(nextLists);
      const problems: ListProblem[] = [];
      for (const k of Object.keys(input.cfg) as CfgKey[]) if (!sameValue(cfgNow(after, k), input.cfg[k]!.to)) problems.push({ id: "", k, why: LT.why.choice });
      if (problems.length) return done({ saved: false as const, clash: [], cfg: [], problems });

      // ③ 새 번호를 매기고 화면과 같은 검사로
      const ids = new Map(input.items.filter((x) => !x.rev).map((x) => [x.id, newId()]));
      const items = input.items.map((x) => ({ ...x, tmp: x.id, id: ids.get(x.id) ?? x.id, d: swap(x.d, ids) as Raw }));
      const puts = items.filter((x) => !x.del);
      const dels = items.filter((x) => x.del && had.has(x.id));
      const base = await loadListBase(tx, w.id, { ...rules, lists: nextLists });
      const c: ListCtx = ctxOf(base, items.filter((x) => x.kind !== "skill").map((x) => ({ kind: x.kind, id: x.id, n: x.n, draft: x.draft, hidden: x.hidden, cat: typeof x.d.cat === "string" ? x.d.cat : "", byG: Array.isArray(x.d.effG), gone: x.del === true })));
      const say = (x: { tmp: string }, k: string, why: string) => void problems.push({ id: x.tmp, k, why });
      const good = puts.map((x) => {
        const spec = KINDS[x.kind]!;
        if (!spec.on(base)) say(x, "", LT.why.choice);
        // 스킬의 주인은 만들 때 한 번만 골라요
        const owner = x.kind === "skill" ? (x.rev ? ((had.get(x.id)!.owner_char as string | null) ?? "") : String(x.d.owner ?? "")) : null;
        const got = checkOne(x.kind, x.id, x.n, owner === null ? x.d : { ...x.d, owner }, c);
        for (const f of blocks(got.faults, x.draft)) say(x, f.k, f.why);
        const { owner: _o, ...d } = got.d;
        void _o;
        return { ...x, n: got.n, d: owner === null ? got.d : d, owner };
      });
      await namesFree(ctx, w.id, good, dels, say);
      await roomFor(ctx, w.id, good, dels, say);
      if (problems.length) return done({ saved: false as const, clash: [], cfg: [], problems });

      // ④ 쓰기 — 이름을 서로 맞바꿔도 되게, 이름이 바뀌는 줄은 잠깐 비켜 둬요
      const moved = good.filter((x) => x.rev && had.get(x.id)!.name_key !== worldNameKey(x.n)).map((x) => x.id);
      if (moved.length) await tx`update app.w_list_items set name_key = '~' || id where id = any(${moved})`;
      if (Object.keys(input.cfg).length) await tx`update app.w_world_private set rules = ${tx.json({ ...rules, lists: nextLists } as never)} where world_id = ${w.id}`;
      for (const x of good) {
        const was = had.get(x.id);
        const old = obj(was?.data);
        // 그림(대표 · 단계 · 표정마다 — 스킬의 그림은 주인 것) — 새로 넣은 것만 붙여요. 다른 항목에 붙은 그림은 못 가져와요
        const mine = new Set(picsOf(old).map((f) => f.file));
        let bad = "";
        if (x.kind !== "skill") for (const f of picsOf(x.d)) if (!bad && !mine.has(f.file) && !(await attachMatPic(tx, v.id!, w.id, f.file, x.id))) bad = f.k;
        if (bad) {
          problems.push({ id: x.tmp, k: bad, why: LT.why.pic });
          continue;
        }
        // 화면에 안 나오는 것은 그대로 — 연습실의 표시 · 스킬의 주인이 넣은 그림과 글
        const keep = Object.fromEntries((x.kind === "skill" ? ["lab_key", "pic", "say", "desc"] : ["lab_key"]).flatMap((k) => (old[k] !== undefined ? [[k, old[k]]] : [])));
        const data = tx.json({ ...x.d, ...keep } as never);
        if (was) await tx`update app.w_list_items set name = ${x.n}, name_key = ${worldNameKey(x.n)}, data = ${data}, draft = ${x.draft}, hidden = ${x.hidden}, rev = rev + 1, updated_at = ${now}::timestamptz where id = ${x.id}`;
        else
          await tx`
            insert into app.w_list_items (id, world_id, kind, name, name_key, data, draft, hidden, owner_char, ord, created_at, updated_at)
            values (${x.id}, ${w.id}, ${x.kind}, ${x.n}, ${worldNameKey(x.n)}, ${data}, ${x.draft}, ${x.hidden}, ${x.owner},
                    (select coalesce(max(ord), 0) + 1 from app.w_list_items where world_id = ${w.id} and kind = ${x.kind}), ${now}::timestamptz, ${now}::timestamptz)`;
      }
      if (problems.length) return invalid("pic"); // 여기까지 쓴 것도 통째로 없던 일

      // ⑤ 지우기 — 위의 고친 것이 들어간 뒤에 봐요(쓰던 곳을 같이 고쳤으면 지울 수 있게)
      const cut = (["cats", "rars", "boards"] as const).flatMap((k) => (input.cfg[k] ? (lists[k] as readonly { id: string }[]).filter((x) => !(after[k] as readonly { id: string }[]).some((y) => y.id === x.id)).map((x) => ({ k, id: x.id })) : []));
      const used = await usedNow(ctx, w.id, dels, cut);
      if (used.length) return invalid(...used);
      if (dels.length) {
        await tx`delete from app.w_list_items where world_id = ${w.id} and id = any(${dels.map((x) => x.id)})`;
      }

      // ⑥ 뒷정리 — 안 쓰는 그림 · 스킬 주인에게 알림 · 게이지의 시계 · 최근 고친 것
      await dropSpareMatPics(ctx, w.id, items.filter((x) => x.kind !== "skill").map((x) => x.id), good.flatMap((x) => (x.kind === "skill" ? [] : picsOf(x.d).map((f) => f.file))));
      const owners = new Set([...good.flatMap((x) => (x.owner ? [x.owner] : [])), ...dels.flatMap((x) => (x.kind === "skill" ? [had.get(x.id)!.owner_char as string] : []))]);
      for (const o of owners) {
        const [ch] = (await tx`select owner_id, pic from app.w_characters where id = ${o}`) as unknown as Raw[];
        if (dels.some((x) => had.get(x.id)!.owner_char === o)) await dropCharPics(ctx, [o], fileOf(ch?.pic));
        if (ch?.owner_id) await noteSkill(ctx, w, ch.owner_id as string, o);
      }
      // 줄어드는 때가 바뀌었거나 다시 보이는 게이지는 지금부터 세요 — 그동안 밀린 몫이 한꺼번에 깎이지 않게(D11-W7-4 12-9)
      const clock = good.some((x) => x.kind === "gauge" && x.rev && ((had.get(x.id)!.hidden === true && !x.hidden) || obj(had.get(x.id)!.data).when !== x.d.when || obj(had.get(x.id)!.data).hours !== x.d.hours));
      if (clock) await restartClock(tx, [w.id], now);
      const pets = good.filter((x) => x.kind === "pet" && x.rev && (["hunger", "hp"] as const).some((k) => !sameValue(obj(had.get(x.id)!.data)[k], x.d[k]))).map((x) => readPet(x.id, x.n, x.d, x.hidden));
      if (pets.length) await replanPets(tx, w.id, pets, now);
      await noteEdit(tx, w.id, v.id!, "list", [...items.map((x) => `${x.kind}:${x.del ? String(had.get(x.id)?.name ?? "") : (good.find((g) => g.id === x.id)?.n ?? x.n)}`), ...Object.keys(input.cfg).map((k) => `cfg:${k}`)].slice(0, V.note), now);
      return done({ saved: true as const, ids: Object.fromEntries(ids) });
    }),
});

type Good = ListPut & { tmp: string; owner: string | null };
type Say = (x: { tmp: string }, k: string, why: string) => void;

/** 같은 이름 — 이 세계의 같은 목록 안에서 하나만(스킬은 캐릭터마다라 안 봐요) */
async function namesFree(ctx: DoorCtx, world: string, good: readonly Good[], dels: readonly { id: string }[], say: Say): Promise<void> {
  const mine = good.filter((x) => x.kind !== "skill");
  if (!mine.length) return;
  const skip = [...good, ...dels].map((x) => x.id);
  const seen = new Set(((await ctx.tx`select kind, name_key from app.w_list_items where world_id = ${world} and owner_char is null and id <> all(${skip}) and name_key = any(${mine.map((x) => worldNameKey(x.n))})`) as unknown as Raw[]).map((r) => `${r.kind as string}\n${r.name_key as string}`));
  // 도달 문구는 이름이 내용이라, 이름이 다르게 저장된 옛 줄(연습실)의 내용도 견줘요
  const reach = mine.some((x) => x.kind === "threshold") ? ((await ctx.tx`select data from app.w_list_items where world_id = ${world} and kind = 'threshold' and id <> all(${skip})`) as unknown as Raw[]).map((r) => obj(r.data)) : [];
  for (const x of mine) {
    const k = `${x.kind}\n${worldNameKey(x.n)}`;
    if (seen.has(k) || (x.kind === "threshold" && reach.some((d) => d.bar === x.d.bar && d.at === x.d.at && d.dir === x.d.dir))) say(x, x.kind === "threshold" ? "at" : "n", x.kind === "threshold" ? LT.why.same : LT.why.taken);
    seen.add(k);
  }
}
/** 한도 — 목록마다의 수 · 쓰는(안 숨긴) 게이지 수 · 한 캐릭터의 스킬 수 */
async function roomFor(ctx: DoorCtx, world: string, good: readonly Good[], dels: readonly { id: string }[], say: Say): Promise<void> {
  const skip = [...good, ...dels].map((x) => x.id);
  const rows = (await ctx.tx`select kind, owner_char, count(*)::int as n, count(*) filter (where not hidden)::int as live from app.w_list_items where world_id = ${world} and id <> all(${skip}) group by 1, 2`) as unknown as Raw[];
  for (const kind of new Set(good.map((x) => x.kind))) {
    const mine = good.filter((x) => x.kind === kind);
    const of = rows.filter((r) => r.kind === kind);
    const fresh = mine.find((x) => !x.rev) ?? mine[0]!;
    if (mine.some((x) => !x.rev) && of.reduce((s, r) => s + Number(r.n), 0) + mine.length > maxOf(kind)) say(fresh, "", LT.why.full);
    if (kind === "gauge" && of.reduce((s, r) => s + Number(r.live), 0) + mine.filter((x) => !x.hidden).length > GAUGE.max) say(fresh, "", LT.why.gauge(GAUGE.max));
    if (kind === "bond_stage" && of.reduce((s, r) => s + Number(r.n), 0) + mine.length > BOND.stages) say(fresh, "", LK.why.bond(BOND.stages));
    if (kind === "skill")
      for (const o of new Set(mine.map((x) => x.owner)))
        if (mine.some((x) => x.owner === o && !x.rev) && Number(of.find((r) => r.owner_char === o)?.n ?? 0) + mine.filter((x) => x.owner === o).length > SKILL.per) say(mine.find((x) => x.owner === o && !x.rev)!, "owner", LT.why.perChar);
  }
}
/** 지우려는 것 가운데 아직 쓰는 것의 번호(목록 설정이면 `cats:c1`) */
async function usedNow(ctx: DoorCtx, world: string, dels: readonly { id: string; kind: ListKind }[], cut: readonly { k: "cats" | "rars" | "boards"; id: string }[]): Promise<string[]> {
  const { tx } = ctx;
  const gone = new Set(dels.map((x) => x.id));
  const out = new Set<string>();
  const cats = cut.filter((x) => x.k === "cats").map((x) => x.id);
  for (const r of await refsOf(tx, world, [...gone, ...cats.map((x) => `cat:${x}`)])) if (!(r.at === "list" && gone.has(r.id))) out.add(r.ref.startsWith("cat:") ? `cats:${r.ref.slice(4)}` : `used:${r.ref}`);
  for (const x of dels) if (!out.has(`used:${x.id}`) && (await busyOf(tx, world, x.kind, x.id))) out.add(`used:${x.id}`);
  for (const x of cut) {
    if (x.k === "boards") {
      const [b] = (await tx`
        select 1 where exists (select 1 from app.w_list_items where world_id = ${world} and kind = 'quest' and data ->> 'from' = 'board' and data ->> 'board' = ${x.id})
          or exists (select 1 from app.w_entries where world_id = ${world} and position(${`"board": "${x.id}"`}::text in data::text) > 0)`) as unknown as Raw[];
      if (b) out.add(`boards:${x.id}`);
      continue;
    }
    // 드롭 · 탐색 표의 분류 줄은 { kind: "cat", ref }로 적혀 있어요
    if (x.k === "cats") {
      const [c] = (await tx`select 1 from app.w_list_items where world_id = ${world} and kind in ('enemy', 'explore') and jsonb_path_exists(data, '$.** ? (@.kind == "cat" && @.ref == $c)', ${tx.json({ c: x.id } as never)}) limit 1`) as unknown as Raw[];
      if (c) out.add(`cats:${x.id}`);
    }
    const [r] = (await tx`select 1 from app.w_list_items where world_id = ${world} and ((kind = 'item' and data ->> ${x.k === "cats" ? "cat" : "rar"} = ${x.id}) ${x.k === "rars" ? tx`or (kind = 'gacha' and data ->> 'ceilR' = ${x.id})` : tx``}) limit 1`) as unknown as Raw[];
    if (r) out.add(`${x.k}:${x.id}`);
  }
  return [...out];
}
