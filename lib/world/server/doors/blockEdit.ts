import "server-only";
import { defineDoor, invalid } from "@/lib/server/door";
import { isIdLike, newId } from "@/lib/server/ids";
import { bad, blockCtx, checkEntry, flagsOnBy, type BlockWorld } from "../../blockEdit/check";
import { blockFiles, entryOf, type BlockBase, type BlockProblem, type BlockSaved, type EBlock, type EntryOpen, type EntryPut, type FlagRow, type FlagUses } from "../../blockEdit/form";
import { worldCan } from "../../can";
import { BLOCK_KINDS, entryData, type BlockKind } from "../../engine/blocks";
import { worldNameKey } from "../../input";
import { ENTRY_KINDS, FLAG_SCOPES, type EntryKind, type FlagScope } from "../../keys";
import { ENTRY_LIMITS, LIST_VIEW, PLACE, WORLD_SIZE } from "../../limits";
import { lineText } from "../../text-clean";
import { BE } from "../../textBlocks";
import { LT } from "../../textList";
import { flagUsesOf, loadBlockBase, loadFlags, openRow } from "../blockEdit";
import { done, isFail, lockWorld, onceDoor, refuse, type Raw } from "../common";
import { sendRoomNews } from "../live";
import { attachBlockFile, dropSpareBlockFiles } from "../pics";
import { noteEdit } from "../recent";
import { gmPeek } from "./lists";

/**
 * 블록 편집기(W9-④ · 시안 10-1 · D6b 5장 · 13장 · D11-W9-4) — **네 문 모두 그 세계의 GM · 공동 GM만**(Y204). 참여자에게는 블록 · 조건 · 플래그 · 덜 채운 진입이 통째로 "없는 것처럼"이에요.
 *
 * - 저장은 바뀐 진입만, **전부 되거나 전부 안 돼요.** 합치는 단위는 진입 하나(블록 묶음째 · 고친 차례 번호 `rev`) — 목록 관리와 같은 약속이에요. 차례(ord)는 rev를 안 올려요.
 * - 서버가 화면과 같은 함수(blockEdit/check.ts)로 다시 검사해요. 〈고칠 것〉만 막고 〈확인할 것〉은 저장돼요(확정 2027-01-01). 다른 세계의 번호 · 범위 밖의 값 · 남의 그림 = 거절(Y205).
 * - 도는 중인 흐름은 시작할 때의 사본으로 가서, 고치거나 지워도 끝까지 그대로예요.
 * - 플래그: 새로 · 이름 바꾸기 · 지우기(쓰는 곳이 하나라도 있으면 막아요 — Y207). 범위는 만들 때 한 번(D6b 5-4).
 */
const obj = (x: unknown): Raw => (x && typeof x === "object" && !Array.isArray(x) ? (x as Raw) : {});
const TMP = /^tmp-[a-z0-9]{4,24}$/;
/** 엔진이 읽는 블록 번호의 모양 — 다르면 그 블록이 말없이 빠져요 */
const BLOCK_ID = /^[A-Za-z0-9_-]{1,64}$/;

export const w_block_base = defineDoor<{ id: unknown }, BlockBase>({
  name: "w_block_base",
  mode: "read",
  reads: "server",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { id: args[0] } }),
  run: async (ctx, { id }) => {
    const w = await gmPeek(ctx, id);
    if (isFail(w)) return w;
    const [p] = (await ctx.tx`select rules from app.w_world_private where world_id = ${w.id}`) as unknown as Raw[];
    return done(await loadBlockBase(ctx.tx, w.id, p?.rules));
  },
});

/** 진입 하나를 블록까지(바탕에 다 못 실은 큰 세계에서 — 그사이 지워졌으면 null) */
export const w_block_open = defineDoor<{ id: unknown; entry: string }, EntryOpen | null>({
  name: "w_block_open",
  mode: "read",
  reads: "server",
  open: "signed_in",
  input: (args) => (isIdLike(args[1]) ? { ok: true, value: { id: args[0], entry: args[1] as string } } : { ok: false, fail: invalid("entry") }),
  run: async (ctx, { id, entry }) => {
    const w = await gmPeek(ctx, id);
    if (isFail(w)) return w;
    const [r] = (await ctx.tx`select id, place_id, name, kind, ord, rev, data from app.w_entries where id = ${entry} and world_id = ${w.id}`) as unknown as Raw[];
    return done(r ? openRow(r) : null);
  },
});

export const w_flag_uses = defineDoor<{ id: unknown; flag: string }, FlagUses>({
  name: "w_flag_uses",
  mode: "read",
  reads: "server",
  open: "signed_in",
  input: (args) => (isIdLike(args[1]) ? { ok: true, value: { id: args[0], flag: args[1] as string } } : { ok: false, fail: invalid("flag") }),
  run: async (ctx, { id, flag }) => {
    const w = await gmPeek(ctx, id);
    if (isFail(w)) return w;
    const [r] = (await ctx.tx`select 1 from app.w_flag_defs where id = ${flag} and world_id = ${w.id}`) as unknown as Raw[];
    return done(r ? await flagUsesOf(ctx.tx, w.id, flag) : { refs: [], run: 0, now: 0 });
  },
});

/* ── 저장 ── */

type In = { id: unknown; items: EntryPut[]; order: Record<string, string[]>; add: FlagRow[]; name: { id: string; n: string }[]; del: string[]; key: unknown };
/** 블록 나무의 모양만 — 값의 검사는 checkEntry가 해요. 모르는 종류 · 모양이 틀린 줄이 하나라도 있으면 통째로 거절(null) */
function readTree(raw: unknown, depth = 0, n = { n: 0 }): EBlock[] | null {
  if (!Array.isArray(raw) || depth > ENTRY_LIMITS.depth + 1) return null;
  const out: EBlock[] = [];
  for (const x of raw.map(obj)) {
    if (typeof x.id !== "string" || !BLOCK_ID.test(x.id) || !(BLOCK_KINDS as readonly unknown[]).includes(x.t) || !Array.isArray(x.br) || ++n.n > ENTRY_LIMITS.blocks * 2) return null;
    const br: EBlock["br"] = [];
    for (const y of x.br.map(obj)) {
      const ch = readTree(y.ch, depth + 1, n);
      if (!ch || typeof y.k !== "string" || !/^[A-Za-z0-9_-]{1,16}$/.test(y.k)) return null;
      br.push({ k: y.k, ch });
    }
    out.push({ id: x.id, t: x.t as BlockKind, v: obj(x.v), br });
  }
  return out;
}
function readIn(args: readonly unknown[]): In | null {
  const r = obj(args[1]);
  const f = obj(r.flags);
  const [items, add, name, del] = [r.items ?? [], f.add ?? [], f.name ?? [], f.del ?? []];
  if (![items, add, name, del].every((l) => Array.isArray(l) && l.length <= LIST_VIEW.save)) return null;
  const ids = new Set<string>();
  const fresh = (id: unknown): id is string => isIdLike(id) && !ids.has(id as string) && !!ids.add(id as string);
  const out: EntryPut[] = [];
  for (const x of (items as unknown[]).map(obj)) {
    const rev = x.rev;
    if (!fresh(x.id) || typeof rev !== "number" || !Number.isInteger(rev) || rev < 0 || (rev === 0) !== TMP.test(x.id) || !(ENTRY_KINDS as readonly unknown[]).includes(x.kind)) return null;
    if (rev === 0 && x.del === true) continue; // 만들었다가 지운 것
    const blocks = x.del === true ? [] : readTree(x.blocks);
    if (!blocks || !(x.place === null || isIdLike(x.place))) return null;
    out.push({ id: x.id, n: typeof x.n === "string" ? x.n : "", kind: x.kind as EntryKind, place: x.place as string | null, ord: 0, rev, draft: x.draft === true, d: obj(x.d), blocks, ...(x.del === true ? { del: true as const } : {}) });
  }
  const adds: FlagRow[] = [];
  for (const x of (add as unknown[]).map(obj)) {
    const n = lineText(x.n, WORLD_SIZE.flagName);
    if (!fresh(x.id) || !TMP.test(x.id) || !n || !(FLAG_SCOPES as readonly unknown[]).includes(x.scope)) return null;
    adds.push({ id: x.id, n, scope: x.scope as FlagScope });
  }
  const names: In["name"] = [];
  for (const x of (name as unknown[]).map(obj)) {
    const n = lineText(x.n, WORLD_SIZE.flagName);
    if (!fresh(x.id) || TMP.test(x.id) || !n) return null;
    names.push({ id: x.id, n });
  }
  if (!(del as unknown[]).every((x) => fresh(x) && !TMP.test(x))) return null;
  const order: Record<string, string[]> = {};
  for (const [k, l] of Object.entries(obj(r.order))) {
    if (!(k === "" || isIdLike(k)) || !Array.isArray(l) || l.length > WORLD_SIZE.entries || !l.every((x) => isIdLike(x)) || new Set(l).size !== l.length || Object.keys(order).length >= PLACE.max) return null;
    order[k] = l as string[];
  }
  return out.length || adds.length || names.length || (del as string[]).length || Object.keys(order).length ? { id: args[0], items: out, order, add: adds, name: names, del: del as string[], key: args[2] } : null;
}
/** 내용 안의 임시 번호를 새 번호로 */
function swap<T>(x: T, ids: ReadonlyMap<string, string>): T {
  if (typeof x === "string") return (ids.get(x) ?? x) as T;
  if (Array.isArray(x)) return x.map((v) => swap(v, ids)) as T;
  return x && typeof x === "object" ? (Object.fromEntries(Object.entries(x).map(([k, v]) => [k, swap(v, ids)])) as T) : x;
}

export const w_block_save = defineDoor<In, BlockSaved>({
  name: "w_block_save",
  mode: "write",
  open: "signed_in",
  input: (args) => {
    const v = readIn(args);
    return v ? { ok: true, value: v } : { ok: false, fail: invalid("items") };
  },
  run: (ctx, input) =>
    onceDoor<BlockSaved>(ctx, "w_block_save", input.key, async () => {
      const { tx, viewer: v, now } = ctx;
      const w = await lockWorld(ctx, input.id);
      if (isFail(w)) return w;
      const a = worldCan(v, "world.config", w.t);
      if (a.result !== "ok") return refuse(a);
      const [p] = (await tx`select rules from app.w_world_private where world_id = ${w.id}`) as unknown as Raw[];

      // ① 그사이 남이 바꾼 진입 — 하나라도 있으면 아무것도 저장하지 않아요
      const had = new Map(((await tx`select id, place_id, name, kind, ord, rev, data from app.w_entries where world_id = ${w.id} and id = any(${input.items.filter((x) => x.rev).map((x) => x.id)}) order by id for update`) as unknown as Raw[]).map((r) => [r.id as string, r]));
      const clash = input.items.flatMap((x) => {
        const r = had.get(x.id);
        if (!x.rev || (r && Number(r.rev) === x.rev)) return [];
        return !r && x.del ? [] : [{ id: x.id, now: r ? openRow(r) : null }];
      });
      if (clash.length) return done({ saved: false as const, clash, problems: [] });

      // ② 플래그 — 이름은 세계 안에서 하나
      const problems: BlockProblem[] = [];
      const say = (id: string, b: string, k: string, why: string) => void problems.push({ id, b, k, why });
      const base = await loadBlockBase(tx, w.id, p?.rules, true);
      const ids = new Map([...input.items.filter((x) => !x.rev), ...input.add].map((x) => [x.id, newId()]));
      const renamed = new Map(input.name.map((x) => [x.id, x.n]));
      const cutF = new Set(input.del);
      const flags = [...base.flags.filter((f) => !cutF.has(f.id)).map((f) => ({ ...f, n: renamed.get(f.id) ?? f.n })), ...input.add.map((f) => ({ ...f, id: ids.get(f.id)! }))];
      const keys = new Map<string, number>();
      for (const f of flags) keys.set(worldNameKey(f.n), (keys.get(worldNameKey(f.n)) ?? 0) + 1);
      for (const f of [...input.add, ...input.name]) if ((keys.get(worldNameKey(f.n)) ?? 0) > 1) say(f.id, "", "n", BE.why.flagTaken);
      if (input.add.length && flags.length > WORLD_SIZE.flags) say(input.add[0]!.id, "", "n", LT.why.full);

      // ③ 새 번호를 매기고, 고친 것까지 얹은 세계로 화면과 같은 검사
      const items = input.items.map((x) => ({ ...x, tmp: x.id, id: ids.get(x.id) ?? x.id, d: swap(x.d, ids), blocks: swap(x.blocks, ids) }));
      const dels = items.filter((x) => x.del && had.has(x.id));
      const good = items.filter((x) => !x.del);
      const mine = new Set(items.map((x) => x.id));
      const rest = base.entries.filter((e) => !mine.has(e.id));
      // 지운 플래그를 가리키는 칸 · 조건은 〈없어진 항목〉으로 막혀요
      const c = blockCtx(base, flags);
      const world: BlockWorld = { c, drafts: new Map(base.drafts), on: new Set([...base.onOut, ...rest.flatMap((e) => flagsOnBy(e.blocks, base.placeFlag)), ...good.flatMap((e) => flagsOnBy(e.blocks, base.placeFlag))]) };
      // 블록 번호는 세계 안에서 하나 — "한 번만 실행"이 이 번호로 세요
      const used = new Set<string>();
      const collect = (l: readonly EBlock[]): void => l.forEach((b) => (used.add(b.id), b.br.forEach((x) => collect(x.ch))));
      rest.forEach((e) => collect(e.blocks));
      const rows = good.map((x) => {
        const o: EntryOpen = { id: x.id, n: x.n, kind: x.kind, place: x.place, ord: 0, rev: x.rev, draft: x.draft, d: x.d, blocks: x.blocks };
        for (const m of bad(checkEntry(o, world))) say(x.tmp, m.b, m.k, m.why);
        const twice = (l: readonly EBlock[]): void => l.forEach((b) => (used.has(b.id) ? say(x.tmp, b.id, "", BE.why.dup) : used.add(b.id), b.br.forEach((y) => twice(y.ch))));
        twice(o.blocks);
        const e = entryOf({ ...o, n: lineText(o.n, ENTRY_LIMITS.name) ?? "" });
        const lab = obj(had.get(x.id)?.data).lab;
        const data = { ...entryData(e), ...(lab === undefined ? {} : { lab }) };
        return { x, o, e, data };
      });
      // 크기는 DB가 재는 대로(한글은 글자 수의 세 배) — 도는 흐름의 사본이 들어갈 자리를 남겨요
      const sizes = (await tx`select pg_column_size(t.d) as n from unnest(${rows.map((r) => JSON.stringify(r.data))}::text[]) with ordinality x (d, i), lateral (select x.d::jsonb as d) t order by x.i`) as unknown as Raw[];
      rows.forEach((r, i) => Number(sizes[i]!.n) > ENTRY_LIMITS.snap * 0.9 && say(r.x.tmp, "", "blocks", BE.why.size));
      if (rest.length + good.length > WORLD_SIZE.entries && good.some((x) => !x.rev)) say(good.find((x) => !x.rev)!.tmp, "", "", BE.why.over);
      if (problems.length) return done({ saved: false as const, clash: [], problems });

      // ④ 그림 · 영상 — 새로 넣은 것은 내가 올린 떠도는 것만
      for (const { x } of rows)
        for (const f of blockFiles(x.blocks))
          if (!(await attachBlockFile(tx, v.id!, w.id, f.file, f.k))) return invalid("pic"); // 붙이던 것도 통째로 없던 일

      // ⑤ 쓰기 — 플래그 → 진입 → 차례 → 지우기. 플래그 이름을 서로 맞바꿔도 되게 잠깐 비켜 둬요
      for (const f of input.add) await tx`insert into app.w_flag_defs (id, world_id, name, scope, ord) values (${ids.get(f.id)!}, ${w.id}, ${f.n}, ${f.scope}, (select coalesce(max(ord), 0) + 1 from app.w_flag_defs where world_id = ${w.id}))`;
      const names = input.name.filter((f) => base.flags.some((g) => g.id === f.id && g.n !== f.n));
      for (const f of names) await tx`update app.w_flag_defs set name = left('~' || id, 20) where id = ${f.id} and world_id = ${w.id}`;
      for (const f of names) await tx`update app.w_flag_defs set name = ${f.n} where id = ${f.id} and world_id = ${w.id}`;
      for (const { x, e, data } of rows) {
        const was = had.get(x.id);
        // 장소를 옮긴 진입은 그 장소의 맨 뒤로(차례를 따로 보냈으면 아래에서)
        const last = tx`(select coalesce(max(ord), 0) + 1 from app.w_entries where world_id = ${w.id} and place_id is not distinct from ${e.place})`;
        if (was) await tx`update app.w_entries set name = ${e.name}, kind = ${e.kind}, place_id = ${e.place}, data = ${tx.json(data as never)}, ord = ${was.place_id === e.place ? (was.ord as number) : last}, rev = rev + 1, updated_at = ${now}::timestamptz where id = ${x.id} and world_id = ${w.id}`;
        else await tx`insert into app.w_entries (id, world_id, place_id, name, kind, ord, data, created_at, updated_at) values (${x.id}, ${w.id}, ${e.place}, ${e.name}, ${e.kind}, ${last}, ${tx.json(data as never)}, ${now}::timestamptz, ${now}::timestamptz)`;
      }
      if (dels.length) {
        await tx`delete from app.w_entries where world_id = ${w.id} and id = any(${dels.map((x) => x.id)})`;
        for (const x of dels) await tx`delete from app.w_counters where world_id = ${w.id} and starts_with(k, ${`e:${x.id}:`})`;
      }
      for (const [k, l] of Object.entries(input.order)) {
        // 그사이 남이 더한 진입은 적은 것들 뒤에 그대로
        const at = l.map((id) => ids.get(id) ?? id);
        const now1 = ((await tx`select id from app.w_entries where world_id = ${w.id} and place_id is not distinct from ${k || null} order by ord, id`) as unknown as Raw[]).map((r) => r.id as string);
        const next = [...at.filter((id) => now1.includes(id)), ...now1.filter((id) => !at.includes(id))];
        if (next.length) await tx`update app.w_entries e set ord = x.i from unnest(${next}::text[]) with ordinality x (id, i) where e.id = x.id and e.world_id = ${w.id} and e.ord <> x.i`;
      }
      // 지우는 플래그는 위의 고친 것이 들어간 뒤에 봐요(쓰던 곳을 같이 고쳤으면 지울 수 있게) — 막히면 통째로 없던 일
      const live = new Set((await loadFlags(tx, w.id)).map((f) => f.id));
      const stuck: string[] = [];
      for (const id of input.del) {
        if (!live.has(id)) continue;
        const u = await flagUsesOf(tx, w.id, id);
        if (u.refs.length || u.run) stuck.push(`used:${id}`);
      }
      if (stuck.length) return invalid(...stuck);
      if (input.del.length) await tx`delete from app.w_flag_defs where world_id = ${w.id} and id = any(${input.del})`;

      // ⑥ 뒷정리 — 안 쓰는 그림 · 최근 고친 것 · 보고 있는 화면이 새로 받게
      if (rows.some(({ x }) => blockFiles(x.blocks).length || blockFiles(openRow(had.get(x.id) ?? { data: {} }).blocks).length) || dels.length) await dropSpareBlockFiles(ctx, w.id);
      const what = [...items.map((x) => (x.del ? String(had.get(x.id)?.name ?? "") : x.n)), ...input.add.map((f) => `flag:${f.n}`), ...names.map((f) => `flag:${f.n}`), ...base.flags.filter((f) => cutF.has(f.id)).map((f) => `flag:${f.n}`), ...(Object.keys(input.order).length ? ["cfg:order"] : [])];
      await noteEdit(tx, w.id, v.id!, "entry", what.slice(0, LIST_VIEW.note), now);
      await sendRoomNews(tx, { world: w.id });
      return done({ saved: true as const, ids: Object.fromEntries(ids) });
    }),
});
