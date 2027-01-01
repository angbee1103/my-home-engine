import "server-only";
import { defineDoor, invalid } from "@/lib/server/door";
import { blockCtx, checkEntry, flagsOnBy } from "../../blockEdit/check";
import { TOOL } from "../../limits";
import { blocks, checkOne, ctxOf } from "../../lists/check";
import { isListNow } from "../../lists/kinds";
import { titleOf } from "../../lists/sum";
import { checkPlace, placeBaseCtx, placeBlocks, placeMarks } from "../../placeEdit/check";
import { LT } from "../../textList";
import { PE } from "../../textPlaceEdit";
import { ACT_NAME } from "../../textTime";
import { TL } from "../../textTool";
import { LOG_FLT, TOOL_KINDS, undoable, type CheckRow, type LogFlt, type RecentRow, type ToolCheck, type ToolKind, type ToolLog, type ToolLogs, type ToolVal } from "../../tool/form";
import { sayPut } from "../../tool/say";
import { loadBlockBase } from "../blockEdit";
import { done, isFail, iso, type Raw } from "../common";
import { openOf } from "../lists";
import { loadPlaceBase } from "../placeEdit";
import { gmPeek } from "./lists";

/**
 * GM 도구의 읽기만 하는 칸(W9-⑤ · 시안 11-7 "손댄 기록" · "점검 · 최근 고친 것") — 모두 그 세계의 GM · 공동 GM만(Y208).
 *
 * - 기록은 쌓이기만 해요(고치거나 지우는 문이 없어요 — 0025). 글은 그때의 이름으로 지어요. 이름을 안 적어 둔 옛 줄만 지금 이름을 찾아요.
 * - 점검은 [점검하기]를 누를 때만 — 목록 · 장소 · 진입을 모두 읽어서 큰 세계에서는 무거워요. 검사는 각 편집기와 **같은 함수**예요.
 */
const str = (x: unknown): string => (typeof x === "string" ? x : "");
const WORLD_WHAT = ["hunt_stop", "timer"];
const CHAR_WHAT = ["act_fill", "revive"];

type Ask = { id: unknown; flt: LogFlt; q: string; page: number; per: number };
export const w_tool_log = defineDoor<Ask, ToolLogs>({
  name: "w_tool_log", mode: "read", reads: "server", open: "signed_in",
  input: (args) => {
    const r = args[1] && typeof args[1] === "object" ? (args[1] as Raw) : {};
    const int = (x: unknown, a: number, b: number, d: number) => (typeof x === "number" && Number.isInteger(x) ? Math.min(b, Math.max(a, x)) : d);
    return { ok: true, value: { id: args[0], flt: (LOG_FLT as readonly unknown[]).includes(r.flt) ? (r.flt as LogFlt) : "all", q: [...str(r.q).normalize("NFC").trim().toLowerCase()].slice(0, TOOL.q).join(""), page: int(r.page, 1, 1_000_000, 1), per: int(r.per, 1, 50, TOOL.per) } };
  },
  run: async (ctx, { id, flt, q, page, per }) => {
    const w = await gmPeek(ctx, id);
    if (isFail(w)) return w;
    const { tx } = ctx;
    const hit = tx`
      g.world_id = ${w.id}
      ${flt === "char" ? tx`and (g.data ->> 'c' = 'char' or g.what = any(${CHAR_WHAT}))` : flt === "world" ? tx`and (g.data ->> 'c' = 'world' or g.what = any(${WORLD_WHAT}))` : flt === "etc" ? tx`and g.what <> 'tool' and not g.what = any(${[...CHAR_WHAT, ...WORLD_WHAT]})` : tx``}
      ${q ? tx`and (position(${q} in lower(g.data::text)) > 0 or position(${q} in lower(coalesce(m.nickname, ''))) > 0)` : tx``}`;
    const from = tx`from app.w_gm_log g left join app.members m on m.id = g.actor_id where ${hit}`;
    const [c] = (await tx`select count(*)::int as n ${from}`) as unknown as Raw[];
    const n = Number(c!.n);
    const pages = Math.max(1, Math.ceil(n / per));
    const at = Math.min(page, pages);
    const rows = (await tx`select g.id, g.at, g.what, g.data, m.nickname ${from} order by g.at desc, g.id desc limit ${per} offset ${(at - 1) * per}`) as unknown as Raw[];
    const names = await namesFor(ctx.tx, w.id, rows);
    return done({ rows: rows.map((r) => lineOf(r, names)), n, page: at, pages });
  },
});

type Names = { room: Map<string, string>; place: Map<string, string>; char: Map<string, string> };
/** 이름 없이 번호만 적어 둔 옛 줄(방에 넣기 · 지도 이동) */
async function namesFor(tx: Parameters<typeof loadPlaceBase>[0], world: string, rows: readonly Raw[]): Promise<Names> {
  const d = rows.filter((r) => r.what === "room_add" || r.what === "room_move").map((r) => r.data as Raw);
  const get = async (q: Promise<unknown>) => new Map(((await q) as Raw[]).map((r) => [r.id as string, r.name as string]));
  if (!d.length) return { room: new Map(), place: new Map(), char: new Map() };
  const [rooms, places, chars] = [d.map((x) => str(x.room)), d.flatMap((x) => [str(x.from), str(x.to)]), d.flatMap((x) => (Array.isArray(x.chars) ? x.chars.filter((c): c is string => typeof c === "string") : []))];
  const [room, place, char] = await Promise.all([
    get(tx`select id, name from app.w_rooms where world_id = ${world} and id = any(${rooms})` as unknown as Promise<unknown>),
    get(tx`select id, name from app.w_places where world_id = ${world} and id = any(${places})` as unknown as Promise<unknown>),
    get(tx`select id, name from app.w_characters where world_id = ${world} and id = any(${chars})` as unknown as Promise<unknown>),
  ]);
  return { room, place, char };
}

function lineOf(r: Raw, x: Names): ToolLog {
  const d = (r.data ?? {}) as Raw;
  const what = r.what as string;
  const L = TL.log;
  const row = (flt: ToolLog["flt"], text: string, back: ToolLog["back"] = null): ToolLog => ({ id: r.id as string, at: iso(r.at), by: (r.nickname as string | null) ?? null, flt, text: [...text].slice(0, 300).join(""), why: str(d.why), told: d.told === true, back });
  const room = str(d.room);
  const pair = (v: unknown): [unknown, unknown] => (Array.isArray(v) ? [v[0], v[1]] : ["", ""]);
  switch (what) {
    case "tool": {
      if (d.k === "many") return row("char", L.many(d.who === "all" || d.who === "pick" ? TL.many(TL.tos[d.who], Number(d.n)) : TL.many(`"${str(d.who)}"`, Number(d.n)), str(d.t)));
      const k = d.k as ToolKind;
      if (!(TOOL_KINDS as readonly unknown[]).includes(k)) break;
      const p = { k, was: d.was as ToolVal, to: d.to as ToolVal };
      const text = sayPut(p, str(d.xn), d.wn === undefined ? undefined : (v) => str(v === d.was ? d.wn : d.tn));
      return row(d.c === "char" ? "char" : "world", d.an ? `${str(d.an)} · ${text}` : text, undoable(k) ? { k, at: str(d.at), x: str(d.x), to: p.was } : null);
    }
    case "msg_delete": return row("etc", L.msg(str(d.who), room));
    case "room_add": return row("etc", L.add((Array.isArray(d.chars) ? d.chars : []).map((c) => x.char.get(c as string) ?? L.goneC).join(" · "), x.room.get(room) ?? L.gone));
    case "room_move": return row("etc", L.move(x.room.get(room) ?? L.gone, x.place.get(str(d.from)) ?? L.goneP, x.place.get(str(d.to)) ?? L.goneP));
    case "room_delete": return row("etc", L.del(str(d.name)));
    case "room_restore": return row("etc", L.restore(str(d.name)));
    case "act_fill": {
      const kinds = Object.keys((d.add ?? {}) as Raw).flatMap((k) => ACT_NAME[k as "search"] ?? []);
      return row("char", [L.fill(d.all === true ? L.all : L.nChars(Number(d.n ?? 0))), kinds.join(" · ")].filter(Boolean).join(" — "));
    }
    case "hunt_stop": return row("world", L.hunt(d.off === true));
    case "run_end": return row("etc", L.end(str(d.run), room));
    case "timer": return row("world", d.secs === undefined ? L.timerEnd(str(d.label), room) : L.timer(str(d.label), Number(d.secs), room));
    case "battle": {
      if (typeof d.on === "boolean") return row("etc", L.pause(d.on, room));
      const foes = (Array.isArray(d.foes) ? d.foes : []).map((f) => TL.say.move(str((f as unknown[])[0]), String((f as unknown[])[1]), String((f as unknown[])[2])));
      const of = (l: string, v: unknown) => (v === undefined ? [] : [TL.say.move(l, String(pair(v)[0]), String(pair(v)[1]))]);
      return row("etc", L.battle([...foes, ...of(TL.round, d.round), ...of(TL.leftMin, d.left)].join(" · "), room));
    }
    case "revive": return row("char", L.revive(str(d.who), room));
  }
  return row("etc", L.other); // 이 판이 모르는 종류(옛 판으로 되돌린 홈)
}

export const w_tool_recent = defineDoor<{ id: unknown }, RecentRow[]>({
  name: "w_tool_recent", mode: "read", reads: "server", open: "signed_in",
  input: (args) => ({ ok: true, value: { id: args[0] } }),
  run: async (ctx, { id }) => {
    const w = await gmPeek(ctx, id);
    if (isFail(w)) return w;
    const rows = (await ctx.tx`select e.k, e.what, e.at, m.nickname from app.w_recent_edits e left join app.members m on m.id = e.member_id where e.world_id = ${w.id} order by e.at desc, e.id desc`) as unknown as Raw[];
    return done(rows.map((r) => ({ at: iso(r.at), by: (r.nickname as string | null) ?? null, k: r.k as string, what: (Array.isArray(r.what) ? r.what : []).filter((x): x is string => typeof x === "string") })));
  },
});

export const w_tool_check = defineDoor<{ id: unknown }, ToolCheck>({
  name: "w_tool_check", mode: "read", reads: "server", open: "signed_in",
  input: (args) => (args.length >= 1 ? { ok: true, value: { id: args[0] } } : { ok: false, fail: invalid("id") }),
  run: async (ctx, { id }) => {
    const w = await gmPeek(ctx, id);
    if (isFail(w)) return w;
    const { tx } = ctx;
    const [p] = (await tx`select rules from app.w_world_private where world_id = ${w.id}`) as unknown as Raw[];
    const [b, pl, items] = await Promise.all([
      loadBlockBase(tx, w.id, p?.rules, true), loadPlaceBase(tx, w.id, p?.rules),
      tx`select id, kind, name, data, draft, hidden, rev, owner_char from app.w_list_items where world_id = ${w.id} order by kind, ord, name, id` as unknown as Promise<Raw[]>,
    ]);
    const out: CheckRow[] = [];
    const n: ToolCheck["n"] = { list: { bad: 0, ask: 0, draft: 0 }, place: { bad: 0, ask: 0, draft: 0 }, entry: { bad: 0, ask: 0, draft: 0 } };
    const add = (r: CheckRow) => void (n[r.at][r.st]++, n[r.at].bad + n[r.at].ask + n[r.at].draft <= TOOL.check && out.push(r));
    // 목록 — 숨긴 항목은 새로 안 나와서 안 봐요
    const c = ctxOf(b.base);
    for (const r of items) {
      if (!isListNow(r.kind) || r.hidden === true) continue;
      const o = openOf(r);
      const bad = blocks(checkOne(o.kind, o.id, o.n, o.d, c).faults, o.draft);
      const row = { at: "list" as const, kind: o.kind, id: o.id, n: titleOf(o.kind, o.n, o.d, c) || LT.noName };
      if (bad.length) add({ ...row, why: bad[0]!.why, st: "bad" });
      else if (o.draft) add({ ...row, why: LT.badge.draft, st: "draft" });
    }
    // 장소 — 칸의 고칠 것 · 나가는 길
    const world = { list: pl.places, ways: pl.ways, opened: new Set(pl.opened), mapOn: pl.base.sys.map, linkOnly: !pl.base.sys.map || pl.map.linkOnly };
    const pc = placeBaseCtx(pl.base, pl.places);
    const marks = placeMarks(world);
    for (const o of pl.places) {
      const bad = placeBlocks(checkPlace(o, pc, world).faults, o.draft);
      const row = { at: "place" as const, kind: "", id: o.id, n: o.n || LT.noName };
      const m = marks.get(o.id);
      if (bad.length) add({ ...row, why: bad[0]!.why, st: "bad" });
      else if (o.draft) add({ ...row, why: LT.badge.draft, st: "draft" });
      else if (m) add({ ...row, why: PE.badge[m], st: "ask" });
    }
    // 진입
    const bw = { c: blockCtx(b, b.flags), drafts: new Map(b.drafts), on: new Set([...b.onOut, ...b.entries.flatMap((e) => flagsOnBy(e.blocks, b.placeFlag))]) };
    for (const e of b.entries) {
      const got = checkEntry(e, bw);
      const hard = got.find((m) => !m.ask);
      const row = { at: "entry" as const, kind: "", id: e.id, n: e.n || LT.noName };
      if (hard && !e.draft) add({ ...row, why: hard.why, st: "bad" });
      else if (e.draft) add({ ...row, why: LT.badge.draft, st: "draft" });
      else if (got.length) add({ ...row, why: got[0]!.why, st: "ask" });
    }
    return done({ rows: out, n });
  },
});
