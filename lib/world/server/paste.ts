import "server-only";
import type { DoorCtx } from "@/lib/server/door";
import type { Tx } from "@/lib/server/db";
import { newId } from "@/lib/server/ids";
import { worldNameKey } from "../input";
import type { ListKind } from "../keys";
import { IMPORT_UNDO, PASTE } from "../limits";
import { checkOne, ctxOf } from "../lists/check";
import { KINDS, isListNow } from "../lists/kinds";
import { tablesOf, type PasteTable } from "../lists/paste";
import { MODE, SAME, nameOf, reachKey, runPaste, type Had, type PasteAsk, type PasteLook, type PastePut } from "../lists/pasteRun";
import type { ListBase, ListCtx } from "../lists/spec";
import { lineText } from "../text-clean";
import { PA } from "../textPaste";
import type { Raw, WorldLine } from "./common";
import { loadListBase, openOf } from "./lists";
import { afterLists } from "./listsAfter";

/**
 * 표 붙여넣기 · 되돌리기의 DB 쪽(W9-②-다 · D6b 13장 · D11-W9-2 3-4) — 누가 할 수 있나는 문이 먼저 봐요(GM · 공동 GM만 — Y196).
 *
 * - [확인]과 [넣기]가 같은 셈(lists/pasteRun.ts)이에요. 넣기는 보낸 줄이 **전부 되거나 전부 안 돼요.**
 * - 2,000줄이 한 번에 와도 묻는 수가 안 늘게, 읽기 · 쓰기 · "쓰는 곳" 찾기를 모두 묶음으로 해요.
 */
const obj = (x: unknown): Raw => (x && typeof x === "object" && !Array.isArray(x) ? (x as Raw) : {});

/** 화면에서 온 것 → 물음. 모양이 틀리면 null(줄 · 칸 · 글자 수의 끝까지) */
export function readAsk(raw: unknown): PasteAsk | null {
  const r = obj(raw);
  const rows = Array.isArray(r.rows) ? (r.rows as unknown[]) : [];
  if (!isListNow(r.kind) || typeof r.table !== "string" || !(SAME as readonly unknown[]).includes(r.same) || !(MODE as readonly unknown[]).includes(r.mode) || !rows.length || rows.length > PASTE.rows) return null;
  if (!rows.every((x) => Array.isArray(x) && x.length <= PASTE.cols && x.every((c) => typeof c === "string" && c.length <= PASTE.cell))) return null;
  return { kind: r.kind, table: r.table, same: r.same as PasteAsk["same"], mode: r.mode as PasteAsk["mode"], rows: rows as string[][] };
}

export type Planned = { base: ListBase; c: ListCtx; t: PasteTable; look: PasteLook; puts: PastePut[]; raw: Map<string, Raw> };
/** 셈 — 못 쓰는 목록 · 없는 표면 null */
export async function planPaste(tx: Tx, world: string, ask: PasteAsk, rules?: unknown): Promise<Planned | null> {
  const base = await loadListBase(tx, world, rules);
  if (!KINDS[ask.kind]!.on(base)) return null;
  const c = ctxOf(base);
  const t = tablesOf(ask.kind, c).find((x) => x.id === ask.table);
  if (!t) return null;
  const { kind } = ask;
  // 줄에 적힌 이름의 항목만 읽어요(도달 문구는 이름이 내용이라 통째로)
  const at = t.cols.findIndex((x) => x.k === (t.to.t === "main" ? "n" : "@p"));
  const names = [...new Set(ask.rows.map((r) => worldNameKey(lineText(r[at] ?? "", PASTE.cell) ?? "")).filter(Boolean))];
  const list = (await tx`
    select id, kind, name, data, draft, hidden, rev, owner_char from app.w_list_items
     where world_id = ${world} and kind = ${kind} ${kind === "threshold" ? tx`` : tx`and (name_key = any(${names}) or ${kind === "skill"})`}`) as unknown as Raw[];
  const raw = new Map(list.map((r) => [r.id as string, r]));
  const had = new Map<string, Had>();
  for (const r of list) {
    const { owner: _o, ...d } = openOf(r).d;
    void _o;
    const x: Had = { id: r.id as string, n: r.name as string, d, draft: r.draft === true, hidden: r.hidden === true, rev: Number(r.rev), owner: (r.owner_char as string | null) ?? null };
    had.set(kind === "threshold" ? reachKey(x.d) : nameOf(kind, x.n, x.owner), x);
  }
  // "둘 다 두기"가 만들 이름과 겹칠 수 있는 것 — "이름 (2)" 꼴은 이름표로 봐요
  if (ask.same === "both") for (const [id, n] of base.names[kind] ?? []) if (!had.has(worldNameKey(n))) had.set(worldNameKey(n), { id, n, d: {}, draft: false, hidden: false, rev: 0, owner: null });
  const [k] = (await tx`select count(*)::int as n, count(*) filter (where not hidden)::int as live from app.w_list_items where world_id = ${world} and kind = ${kind}`) as unknown as Raw[];
  const per = new Map<string, number>();
  if (kind === "skill") for (const x of list) per.set(x.owner_char as string, (per.get(x.owner_char as string) ?? 0) + 1);
  const { look, puts } = runPaste(t, ask, { c, had, n: Number(k!.n), live: Number(k!.live), per, newId });
  return { base, c, t, look, puts, raw };
}

/** 화면에 안 나오는 것은 그대로 — 연습실의 표시 · 스킬의 주인이 넣은 그림과 글 */
const keepOf = (kind: ListKind, was: Raw | undefined): Raw => { const d = obj(was?.data); return Object.fromEntries((kind === "skill" ? ["lab_key", "pic", "pic_fit", "say", "desc"] : ["lab_key"]).flatMap((k) => (d[k] !== undefined ? [[k, d[k]]] : []))); };

type Undo = { v: 1; kind: ListKind; l: string; n: number; made: [id: string, rev: number][]; over: { id: string; rev: number; n: string; d: Raw; draft: boolean }[] };

/** 넣기 — 새것은 한꺼번에 · 덮어쓴 것도 한꺼번에. 되돌리기 묶음을 남겨요(먼저 것은 사라져요) */
export async function writePaste(ctx: DoorCtx, w: WorldLine, ask: PasteAsk, p: Planned): Promise<{ until: string }> {
  const { tx, now } = ctx;
  const { kind } = ask;
  const row = (x: PastePut, i: number) => ({ i, id: x.id, n: x.n, k: worldNameKey(x.n), d: { ...x.d, ...keepOf(kind, x.was ? p.raw.get(x.id) : undefined) }, f: x.draft, o: x.owner });
  const made = p.puts.filter((x) => !x.was).map(row);
  const over = p.puts.filter((x) => x.was).map(row);
  const kept: Undo = { v: 1, kind, l: p.t.l, n: p.look.ok, made: [], over: [] };
  if (made.length) {
    const got = (await tx`
      insert into app.w_list_items (id, world_id, kind, name, name_key, data, draft, hidden, owner_char, ord, created_at, updated_at)
      select x.id, ${w.id}, ${kind}, x.n, x.k, x.d, x.f, false, x.o, (select coalesce(max(ord), 0) from app.w_list_items where world_id = ${w.id} and kind = ${kind}) + 1 + x.i, ${now}::timestamptz, ${now}::timestamptz
        from jsonb_to_recordset(${tx.json(made as never)}::jsonb) as x (i int, id text, n text, k text, d jsonb, f boolean, o text)
      returning id, rev`) as unknown as Raw[];
    kept.made = got.map((r) => [r.id as string, Number(r.rev)]);
  }
  if (over.length) {
    const got = (await tx`
      update app.w_list_items l set name = x.n, name_key = x.k, data = x.d, draft = x.f, rev = l.rev + 1, updated_at = ${now}::timestamptz
        from jsonb_to_recordset(${tx.json(over as never)}::jsonb) as x (id text, n text, k text, d jsonb, f boolean) where l.id = x.id and l.world_id = ${w.id}
      returning l.id, l.rev`) as unknown as Raw[];
    const rev = new Map(got.map((r) => [r.id as string, Number(r.rev)]));
    kept.over = p.puts.flatMap((x) => { const r = x.was && p.raw.get(x.id); return r ? [{ id: x.id, rev: rev.get(x.id)!, n: r.name as string, d: obj(r.data), draft: r.draft === true }] : []; });
  }
  await afterLists(ctx, w, p.puts.map((x) => ({ id: x.id, kind, n: x.n, d: x.d, hidden: x.was?.hidden ?? false, owner: x.owner, was: p.raw.get(x.id) })), p.puts.flatMap((x) => (x.owner ? [x.owner] : [])), p.puts.map((x) => `${kind}:${x.n}`));
  const until = new Date(now.getTime() + IMPORT_UNDO);
  await tx`
    insert into app.w_import_undo (world_id, member_id, k, data, until_at, created_at) values (${w.id}, ${ctx.viewer.id}, 'list', ${tx.json(kept as never)}, ${until}::timestamptz, ${now}::timestamptz)
    on conflict (world_id, member_id) do update set k = excluded.k, data = excluded.data, until_at = excluded.until_at, created_at = excluded.created_at`;
  return { until: until.toISOString() };
}

/* ── 되돌리기 ── */

/** 내가 방금 넣은 것의 겉(목록 화면의 띠) — 아직 되돌릴 수 있을 때만 */
export async function undoFaceOf(ctx: DoorCtx, world: string): Promise<ListBase["undo"] | null> {
  const [r] = (await ctx.tx`select data ->> 'kind' as kind, data ->> 'l' as l, (data ->> 'n')::int as n, until_at from app.w_import_undo where world_id = ${world} and member_id = ${ctx.viewer.id} and k = 'list' and until_at > ${ctx.now}::timestamptz`) as unknown as Raw[];
  return r && isListNow(r.kind) ? { kind: r.kind, l: r.l as string, n: Number(r.n), until: (r.until_at as Date).toISOString() } : null;
}

export type KeptWhy = keyof typeof PA.undo.why;
export type PasteUndone = { n: number; kept: { n: string; why: KeptWhy }[]; keptN: number };

/** 그것을 가졌거나 진행하는 캐릭터가 있는 번호들(server/lists.ts `heldOf`의 묶음 판 — 두 답이 같은지 시험이 견줘요) */
export async function heldSet(tx: Tx, world: string, kind: ListKind, ids: readonly string[]): Promise<Set<string>> {
  const l = [...ids];
  if (!l.length) return new Set();
  const inText = async (q: Promise<unknown>) => scan(((await q) as Raw[]).map((r) => String(r.x)), new Set(l));
  const of = async (q: Promise<unknown>) => new Set(((await q) as Raw[]).map((r) => r.id as string));
  switch (kind) {
    case "item":
      return of(tx`
        select item_id as id from app.w_inventory where item_id = any(${l}) union select item_id from app.w_claims where item_id = any(${l}) union select item_id from app.w_crafting where item_id = any(${l})
        union select item_id from app.w_storage where world_id = ${world} and item_id = any(${l}) union select item_id from app.w_letters where item_id = any(${l}) and not taken` as unknown as Promise<unknown>);
    case "ailment": return of(tx`select ail_id as id from app.w_char_ails where world_id = ${world} and ail_id = any(${l})` as unknown as Promise<unknown>);
    case "madness": return inText(tx`select mads::text as x from app.w_char_state where world_id = ${world} and mads is not null` as unknown as Promise<unknown>);
    case "gauge": return inText(tx`select gauges::text as x from app.w_char_state where world_id = ${world} and gauges is not null` as unknown as Promise<unknown>);
    case "recipe": return of(tx`select recipe_id as id from app.w_recipes where recipe_id = any(${l}) union select recipe_id from app.w_crafting where recipe_id = any(${l})` as unknown as Promise<unknown>);
    case "gacha": return of(tx`select table_id as id from app.w_gacha_pity where world_id = ${world} and table_id = any(${l}) and n > 0` as unknown as Promise<unknown>);
    case "pet": return of(tx`select pet_id as id from app.w_pets where pet_id = any(${l}) union select item_id from app.w_claims where pet and item_id = any(${l})` as unknown as Promise<unknown>);
    case "mpc": return of(tx`select mpc_id as id from app.w_favor where mpc_id = any(${l}) and n > 0` as unknown as Promise<unknown>);
    case "quest": return of(tx`select quest_id as id from app.w_quests where quest_id = any(${l})` as unknown as Promise<unknown>);
    case "farm": return of(tx`select farm_id as id from app.w_farm_slots where farm_id = any(${l})` as unknown as Promise<unknown>);
    case "facility": return of(tx`select facility_id as id from app.w_facility_levels where facility_id = any(${l}) union select facility_id from app.w_asks where facility_id = any(${l})` as unknown as Promise<unknown>);
    case "handout": return of(tx`select handout_id as id from app.w_handouts where handout_id = any(${l})` as unknown as Promise<unknown>);
    case "ending": return of(tx`select ending_id as id from app.w_endings where ending_id = any(${l})` as unknown as Promise<unknown>);
    default: return new Set();
  }
}
/** 글 묶음 안에 따옴표째 적힌 번호들 — 번호마다 뒤지지 않고 한 번만 훑어요 */
function scan(texts: readonly string[], want: ReadonlySet<string>): Set<string> {
  const out = new Set<string>();
  for (const t of texts) for (const m of t.matchAll(/"([A-Za-z0-9_-]{1,120})"/g)) if (want.has(m[1]!)) out.add(m[1]!);
  return out;
}

/** 방금 넣은 것 되돌리기 — 그사이 캐릭터가 얻었거나 · 다른 곳에서 쓰게 됐거나 · 고친 것은 남기고 알려요. 되돌릴 것이 없으면 null */
export async function undoPaste(ctx: DoorCtx, w: WorldLine): Promise<PasteUndone | null> {
  const { tx, now } = ctx;
  const [r] = (await tx`delete from app.w_import_undo where world_id = ${w.id} and member_id = ${ctx.viewer.id} and k = 'list' returning data, until_at`) as unknown as Raw[];
  const u = r && (r.until_at as Date).getTime() > now.getTime() ? (r.data as Undo) : null;
  if (!u || u.v !== 1 || !isListNow(u.kind)) return null;
  const { kind } = u;
  const cur = new Map(((await tx`select id, kind, name, data, draft, hidden, rev, owner_char from app.w_list_items where world_id = ${w.id} and id = any(${[...u.made.map(([id]) => id), ...u.over.map((x) => x.id)]}) order by id for update`) as unknown as Raw[]).map((x) => [x.id as string, x]));
  const kept: PasteUndone["kept"] = [];
  const keep = (id: string, why: KeptWhy) => void kept.push({ n: String(cur.get(id)?.name ?? ""), why });

  // ① 새로 생긴 것 — 지워도 되는 것만
  const same = u.made.filter(([id, rev]) => { const c = cur.get(id); if (c && Number(c.rev) !== rev) keep(id, "moved"); return c !== undefined && Number(c.rev) === rev; }).map(([id]) => id);
  const held = await heldSet(tx, w.id, kind, same);
  const run = same.length ? scan(((await tx`
    select data::text as x from app.w_runs where world_id = ${w.id} union all select data::text from app.w_timers where world_id = ${w.id} union all select hunt::text from app.w_room_marks where world_id = ${w.id} and hunt is not null`) as unknown as Raw[]).map((x) => String(x.x)), new Set(same)) : new Set<string>();
  const drop = new Set(same.filter((id) => (held.has(id) ? (keep(id, "held"), false) : run.has(id) ? (keep(id, "run"), false) : true)));
  if (drop.size) {
    const texts = (await tx`
      select id, data::text as x from app.w_list_items where world_id = ${w.id}
      union all select null, data::text from app.w_entries where world_id = ${w.id} union all select null, data::text from app.w_places where world_id = ${w.id}
      union all select null, (rules - 'lists')::text from app.w_world_private where world_id = ${w.id}`) as unknown as Raw[];
    const by = texts.map((t) => ({ id: t.id as string | null, uses: scan([String(t.x)], drop) })).filter((t) => t.uses.size);
    // 남기는 것이 가리키는 것도 남겨요 — 더 안 바뀔 때까지
    for (let again = true; again; ) {
      again = false;
      for (const t of by) if (t.id === null || !drop.has(t.id)) for (const id of t.uses) if (id !== t.id && drop.delete(id)) {
        keep(id, "used");
        again = true;
      }
    }
  }
  const owners = new Set<string>();
  for (const id of drop) if (cur.get(id)!.owner_char) owners.add(cur.get(id)!.owner_char as string);
  if (drop.size) await tx`delete from app.w_list_items where world_id = ${w.id} and id = any(${[...drop]})`;

  // ② 덮어쓴 것 — 옛 값으로. 옛 값이 가리키던 것이 그사이 없어졌으면 지금 것을 남겨요
  const back: { id: string; n: string; k: string; d: Raw; f: boolean }[] = [];
  if (u.over.length) {
    const c = ctxOf(await loadListBase(tx, w.id));
    for (const x of u.over) {
      const r1 = cur.get(x.id);
      if (!r1) continue;
      if (Number(r1.rev) !== x.rev) { keep(x.id, "moved"); continue; }
      const own = (d: Raw) => (kind === "skill" ? { ...d, owner: (r1.owner_char as string | null) ?? "" } : d);
      const old = checkOne(kind, x.id, x.n, own(x.d), c).faults.filter((f) => !f.soft);
      const nowF = checkOne(kind, x.id, r1.name as string, own(obj(r1.data)), c).faults;
      if (old.some((f) => !nowF.some((g) => g.k === f.k && g.why === f.why))) { keep(x.id, "gone"); continue; }
      back.push({ id: x.id, n: x.n, k: worldNameKey(x.n), d: x.d, f: x.draft });
      if (r1.owner_char) owners.add(r1.owner_char as string);
    }
    if (back.length)
      await tx`
        update app.w_list_items l set name = x.n, name_key = x.k, data = x.d, draft = x.f, rev = l.rev + 1, updated_at = ${now}::timestamptz
          from jsonb_to_recordset(${tx.json(back as never)}::jsonb) as x (id text, n text, k text, d jsonb, f boolean) where l.id = x.id and l.world_id = ${w.id}`;
  }
  if (drop.size + back.length)
    await afterLists(ctx, w, back.map((x) => ({ id: x.id, kind, n: x.n, d: x.d, hidden: cur.get(x.id)!.hidden === true, owner: null, was: cur.get(x.id)! })), owners, [...drop].map((id) => `${kind}:${String(cur.get(id)!.name)}`).concat(back.map((x) => `${kind}:${x.n}`)));
  return { n: drop.size + back.length, kept: kept.slice(0, 50), keptN: kept.length };
}
