"use client";
/**
 * 블록 편집기의 "고치는 중"(W9-④) — 약속은 목록 관리 · 장소 편집과 같아요: 고친 진입마다 { was: 열었을 때 본 것, now: 고친 값 }, [저장] 전에는 세계에 안 걸려요.
 * 여기에만 있는 것: 되돌리기(걸음마다 고치는 중 전체를 쌓아 둠) · 진입의 차례 · 플래그 · 큰 세계에서 진입을 열 때 받기.
 */
import { useMemo, useState } from "react";
import { useToast } from "@/components/common/toast/ToastProvider";
import { useRefreshDoors } from "@/lib/data/useDoor";
import { asks, bad, blockCtx, checkEntry, flagsOnBy, type BlockWorld, type Mark } from "@/lib/world/blockEdit/check";
import { entryOf, renew, type BlockBase, type BlockProblem, type EBlock, type EntryOpen, type FlagRow } from "@/lib/world/blockEdit/form";
import { newBlock } from "@/lib/world/blockEdit/spec";
import { w_block_open, w_block_save } from "@/lib/world/data";
import { entryData } from "@/lib/world/engine/blocks";
import { sameValue, worldNameKey } from "@/lib/world/input";
import type { FlagScope, ListKind } from "@/lib/world/keys";
import { BLOCK_EDIT, ENTRY_LIMITS } from "@/lib/world/limits";
import type { Raw } from "@/lib/world/lists/spec";
import { whyText } from "@/lib/world/text";
import { BE } from "@/lib/world/textBlocks";
import { LT } from "@/lib/world/textList";
import { fresh, listStub, placeStub, rand } from "../lists/stubs";
import { reasonOf } from "../useAct";

export type EntryEdit = { was: EntryOpen | null; now: EntryOpen; del?: true };
type Flags = { add: FlagRow[]; name: Record<string, string>; del: string[] };
type Draft = { edits: Record<string, EntryEdit>; order: Record<string, string[]>; flags: Flags };
export type EntryClash = { id: string; now: EntryOpen | null }[];
type Patch = Partial<Pick<EntryOpen, "n" | "kind" | "place" | "draft" | "d" | "blocks">>;

const NONE: Draft = { edits: {}, order: {}, flags: { add: [], name: {}, del: [] } };
export const newId = () => `b${rand(15)}`;
const at = (p: string | null) => p ?? "";
/** 저장되는 모양으로 견줘요 — 적다 만 글자가 아니라 뜻이 같으면 같은 것 */
const face = (o: EntryOpen) => {
  const e = entryOf(o);
  // 이름을 아직 안 고른 조건 줄은 읽으면서 빠져요 — 세지 않으면 [조건 더하기]로 만든 줄이 "안 바뀐 것"이 되어 바로 사라져요
  const half = (Array.isArray(o.d.conds) ? o.d.conds.length : 0) - e.conds.length;
  return { n: o.n, kind: o.kind, place: o.place, draft: o.draft, d: entryData(e), half };
};
const same = (a: EntryOpen, b: EntryOpen) => sameValue(face(a), face(b)) && sameValue(a.blocks, b.blocks);

export function useBlockDraft(worldId: string, base: BlockBase) {
  const toast = useToast();
  const refresh = useRefreshDoors();
  const [st, setSt] = useState<{ cur: Draft; hist: Draft[]; key: string }>({ cur: NONE, hist: [], key: "" });
  const [got, setGot] = useState<{ of: BlockBase; list: Record<string, EntryOpen> }>({ of: base, list: {} });
  const [clash, setClash] = useState<EntryClash | null>(null);
  /** 서버가 돌려준 고칠 것 — 그 진입을 다시 고치면 사라져요 */
  const [told, setTold] = useState<BlockProblem[]>([]);
  const [busy, setBusy] = useState(false);
  const { edits, order, flags: fl } = st.cur;

  /** 한 걸음 — key가 앞 걸음과 같으면(같은 칸에 이어 쓰는 글자) 한 걸음으로 묶여요 */
  const step = (fn: (d: Draft) => Draft, key = "") =>
    setSt((s) => {
      const cur = fn(s.cur);
      return cur === s.cur ? s : { cur, key, hist: key && key === s.key ? s.hist : [...s.hist, s.cur].slice(-BLOCK_EDIT.undo) };
    });

  const seen = got.of === base ? got.list : {};
  /** 저장된 진입(열어 본 큰 진입은 블록까지) */
  const saved = useMemo(() => base.entries.map((e) => (e.lazy ? (got.of === base ? got.list[e.id] : undefined) : undefined) ?? e), [base, got]);
  const flags = useMemo(() => [...base.flags.filter((f) => !fl.del.includes(f.id)).map((f) => (fl.name[f.id] === undefined ? f : { ...f, n: fl.name[f.id]! })), ...fl.add], [base.flags, fl]);
  /** 지울 것까지 넣은 줄 · 뺀 줄 */
  const rows = useMemo(() => [...saved.map((e) => edits[e.id]?.now ?? e), ...Object.values(edits).filter((e) => !e.was).map((e) => e.now)], [saved, edits]);
  const list = useMemo(() => rows.filter((e) => !edits[e.id]?.del), [rows, edits]);
  const ctx = useMemo(() => blockCtx(base, flags), [base, flags]);
  // 켜는 플래그가 정말 달라졌을 때만 모든 진입을 다시 검사해요
  const onKey = useMemo(() => [...new Set([...base.onOut, ...list.flatMap((e) => (e.lazy ? [] : flagsOnBy(e.blocks, base.placeFlag)))])].sort().join("\n"), [base, list]);
  const world: BlockWorld = useMemo(() => ({ c: ctx, on: new Set(onKey.split("\n")), drafts: new Map(base.drafts) }), [ctx, onKey, base.drafts]);
  const seenMarks = useMemo(() => ({ of: world, map: new WeakMap<EntryOpen, Mark[]>() }), [world]);
  const marksOf = (e: EntryOpen): Mark[] => {
    if (e.lazy) return [];
    let m = seenMarks.map.get(e);
    if (!m) seenMarks.map.set(e, (m = checkEntry(e, seenMarks.of)));
    const back = told.filter((p) => p.id === e.id && !m!.some((x) => !x.ask && x.b === p.b && x.k === p.k)).map((p): Mark => ({ b: p.b, k: p.k, why: p.why }));
    return back.length ? [...m, ...back] : m;
  };
  /** 고친 진입 가운데 저장을 막는 것 */
  const faults = Object.values(edits).filter((e) => !e.del && bad(marksOf(e.now)).length > 0).map((e) => e.now.id);
  const askN = list.reduce((n, e) => n + asks(marksOf(e)).length, 0);

  /** 그 장소의 진입들 — 고친 차례가 있으면 그대로, 새로 온 것은 맨 뒤 */
  const natural = (p: string | null) => rows.filter((e) => at(e.place) === at(p)).sort((a, b) => Number(a.rev === 0 || edits[a.id]?.was?.place !== undefined && at(edits[a.id]!.was!.place) !== at(p)) - Number(b.rev === 0 || edits[b.id]?.was?.place !== undefined && at(edits[b.id]!.was!.place) !== at(p)));
  const rowsAt = (p: string | null): EntryOpen[] => {
    const l = natural(p);
    const o = order[at(p)];
    return o ? [...o.flatMap((id) => l.find((e) => e.id === id) ?? []), ...l.filter((e) => !o.includes(e.id))] : l;
  };

  /** 여러 진입을 한 걸음으로(다른 진입으로 블록 옮기기) */
  const putAll = (l: readonly { open: EntryOpen; patch: Patch }[], key = "") => {
    setTold((t) => t.filter((p) => !l.some((x) => x.open.id === p.id)));
    step((d) => {
      const next = { ...d.edits };
      for (const { open, patch } of l) {
        const cur = next[open.id] ?? { was: open, now: open };
        const now = { ...cur.now, ...patch };
        if (cur.was && !cur.del && same(now, cur.was)) delete next[open.id];
        else next[open.id] = { ...cur, now };
      }
      return { ...d, edits: next };
    }, key);
  };
  const put = (open: EntryOpen, patch: Patch, key = "") => putAll([{ open, patch }], key && `${open.id}:${key}`);
  /** 지운 진입 살리기 — 지우기 전에 고친 것은 그대로 */
  const undel = (id: string) =>
    step((d) => {
      const cur = d.edits[id];
      if (!cur?.del) return d;
      const { [id]: _c, ...rest } = d.edits;
      void _c;
      return { ...d, edits: cur.was && same(cur.now, cur.was) ? rest : { ...rest, [id]: { was: cur.was, now: cur.now } } };
    });
  /** 새 진입 — after가 있으면 그 진입 바로 아래(복제) */
  const add = (place: string | null, o: Partial<EntryOpen> = {}, after?: string): string => {
    const id = fresh();
    const used = new Set(rows.map((e) => worldNameKey(e.n)));
    let i = 1;
    while (used.has(worldNameKey(BE.fresh(i)))) i++;
    const blank = entryOf({ id, n: "x", kind: "search", place, ord: 0, rev: 0, draft: false, d: {}, blocks: [] });
    const { blocks: _b, ...d0 } = entryData(blank);
    void _b;
    const now: EntryOpen = { n: BE.fresh(i), kind: "search", ord: 0, draft: false, d: d0, blocks: [newBlock("end", newId(), ctx)], ...o, id, place, rev: 0 };
    const l = after ? rowsAt(place).map((e) => e.id) : null;
    step((d) => ({ ...d, edits: { ...d.edits, [id]: { was: null, now } }, ...(l ? { order: { ...d.order, [at(place)]: l.flatMap((x) => (x === after ? [x, id] : [x])) } } : {}) }));
    return id;
  };
  const copy = (e: EntryOpen): string => {
    const { lazy: _l, ...rest } = e;
    void _l;
    return add(e.place, { ...rest, n: [...BE.copyName(e.n)].slice(0, ENTRY_LIMITS.name).join(""), blocks: e.blocks.map((b) => renew(b, newId)) }, e.id);
  };
  const del = (open: EntryOpen) =>
    step((d) => {
      const cur = d.edits[open.id] ?? { was: open, now: open };
      return cur.was ? { ...d, edits: { ...d.edits, [open.id]: { ...cur, del: true } } } : { ...d, edits: Object.fromEntries(Object.entries(d.edits).filter(([k]) => k !== open.id)), order: Object.fromEntries(Object.entries(d.order).map(([k, l]) => [k, l.filter((x) => x !== open.id)])) };
    });
  const shift = (e: EntryOpen, by: number) => {
    const l = rowsAt(e.place).map((x) => x.id);
    const i = l.indexOf(e.id);
    if (i + by < 0 || i + by >= l.length) return;
    [l[i], l[i + by]] = [l[i + by]!, l[i]!];
    const k = at(e.place);
    const plain = natural(e.place).map((x) => x.id);
    step((d) => ({ ...d, order: sameValue(l, plain) ? Object.fromEntries(Object.entries(d.order).filter(([x]) => x !== k)) : { ...d.order, [k]: l } }));
  };
  /** 진입 하나의 고침만 없던 일로(바뀐 것 창) — 이것도 한 걸음이라 [되돌리기]로 다시 살아나요 */
  const drop = (id: string) => (setTold((t) => t.filter((p) => p.id !== id)), step((d) => ({ ...d, edits: Object.fromEntries(Object.entries(d.edits).filter(([k]) => k !== id)), order: Object.fromEntries(Object.entries(d.order).map(([k, l]) => [k, d.edits[id]?.was ? l : l.filter((x) => x !== id)])) })));
  const dropOrder = (k: string) => step((d) => ({ ...d, order: Object.fromEntries(Object.entries(d.order).filter(([x]) => x !== k)) }));
  const dropAll = () => (setTold([]), step(() => NONE));
  const back = () => {
    if (!st.hist.length) return;
    setTold([]);
    setSt((s) => (s.hist.length ? { cur: s.hist.at(-1)!, hist: s.hist.slice(0, -1), key: "" } : s));
  };

  /* 플래그 */
  const flag = {
    /** 새 플래그 — 같은 이름이 있으면 그것 */
    add: (n: string, scope: FlagScope): string => {
      const had = flags.find((f) => worldNameKey(f.n) === worldNameKey(n));
      if (had) return had.id;
      const id = fresh();
      step((d) => ({ ...d, flags: { ...d.flags, add: [...d.flags.add, { id, n, scope }] } }));
      return id;
    },
    name: (id: string, n: string) =>
      step((d) => {
        const own = d.flags.add.some((f) => f.id === id);
        const { [id]: _w, ...rest } = d.flags.name;
        void _w;
        const was = base.flags.find((f) => f.id === id)?.n;
        return { ...d, flags: own ? { ...d.flags, add: d.flags.add.map((f) => (f.id === id ? { ...f, n } : f)) } : { ...d.flags, name: n === was ? rest : { ...rest, [id]: n } } };
      }, `flag:${id}`),
    del: (id: string) => step((d) => ({ ...d, flags: d.flags.add.some((f) => f.id === id) ? { ...d.flags, add: d.flags.add.filter((f) => f.id !== id) } : { ...d.flags, name: Object.fromEntries(Object.entries(d.flags.name).filter(([k]) => k !== id)), del: [...d.flags.del, id] } })),
    /** 바뀐 것 창에서 하나만 없던 일로 */
    drop: (id: string) => step((d) => ({ ...d, flags: { add: d.flags.add.filter((f) => f.id !== id), name: Object.fromEntries(Object.entries(d.flags.name).filter(([k]) => k !== id)), del: d.flags.del.filter((x) => x !== id) } })),
  };
  const flagBad = (id: string): string => {
    const f = flags.find((x) => x.id === id);
    if (!f) return "";
    if (!f.n.trim()) return LT.why.name;
    return flags.some((x) => x.id !== id && worldNameKey(x.n) === worldNameKey(f.n)) ? BE.why.flagTaken : (told.find((p) => p.id === id)?.why ?? "");
  };
  const badFlag = [...fl.add.map((f) => f.id), ...Object.keys(fl.name)].find((id) => flagBad(id));

  /** 큰 세계에서 아직 안 받은 진입 — 열 때 */
  const load = async (id: string): Promise<boolean> => {
    if (seen[id]) return true;
    const r = await w_block_open(worldId, id).catch(() => null);
    if (!r?.ok || !r.data) return false;
    setGot((g) => ({ of: base, list: { ...(g.of === base ? g.list : {}), [id]: r.data! } }));
    return true;
  };
  /** 고르는 칸에서 이름만 만들기 — 목록 · 장소는 다른 화면의 것이라 누르는 순간 저장돼요 */
  const stub = async (kind: ListKind | "place", n: string, d?: Raw): Promise<string> => {
    const r = kind === "place" ? await placeStub(worldId, ctx, n, d) : await listStub(worldId, ctx, kind, n, d);
    if (r.id) await refresh();
    toast.show(r.id ? BE.made(n) : r.why);
    return r.id;
  };

  const send = async (d: Draft): Promise<Record<string, string> | null> => {
    if (busy) return null;
    setBusy(true);
    const dead = new Set(Object.values(d.edits).filter((e) => e.del).map((e) => e.now.id));
    const r = await w_block_save(worldId, {
      items: Object.values(d.edits).map((e) => { const { lazy: _l, ...x } = e.now; void _l; return { ...x, rev: e.was?.rev ?? 0, ...(e.del ? { del: true as const } : {}) }; }),
      order: Object.fromEntries(Object.entries(d.order).map(([k, l]) => [k, l.filter((x) => !dead.has(x))])),
      flags: { add: d.flags.add, name: Object.entries(d.flags.name).map(([id, n]) => ({ id, n, from: base.flags.find((f) => f.id === id)?.n ?? "" })), del: d.flags.del },
    }).catch(() => null);
    setBusy(false);
    if (r?.ok && r.data.saved) {
      await refresh();
      setSt({ cur: NONE, hist: [], key: "" });
      setTold([]);
      setClash(null);
      toast.show(BE.saved(askN));
      return r.data.ids;
    }
    if (r?.ok && !r.data.saved) {
      if (r.data.clash.length) setClash(r.data.clash);
      else {
        setTold(r.data.problems);
        toast.show(r.data.problems[0]?.why ?? LT.fail);
      }
      return null;
    }
    // 그사이 누가 쓰기 시작한 플래그 — 지우기만 없던 일로 하고 나머지 고침은 그대로 둬요
    const used = r && !r.ok ? (r.fields ?? []).filter((f) => f.startsWith("used:")).map((f) => f.slice(5)) : [];
    if (used.length) {
      setSt((s) => ({ ...s, cur: { ...d, flags: { ...d.flags, del: d.flags.del.filter((x) => !used.includes(x)) } } }));
      toast.show(BE.flags.back(base.flags.find((f) => f.id === used[0])?.n ?? ""));
      return null;
    }
    toast.show(r && !r.ok && r.fields?.includes("pic") ? LT.why.pic : whyText(r ? reasonOf(r) : undefined, LT.fail));
    return null;
  };
  /** 겹친 것마다 고른 대로 — keep 내 값으로 덮기 · drop 내 것 버리기 · copy 내 것을 복제 진입으로(D6b 13장) */
  const settle = async (how: Record<string, "keep" | "drop" | "copy">): Promise<Record<string, string> | null> => {
    const next = { ...edits };
    for (const c of clash ?? []) {
      const e = next[c.id];
      if (!e) continue;
      delete next[c.id];
      const h = how[c.id];
      if (h === "keep" && c.now) next[c.id] = { ...e, was: c.now, now: { ...e.now, rev: c.now.rev } };
      else if (!e.del && (h === "copy" || (h === "keep" && !c.now))) {
        const id = fresh();
        next[id] = { was: null, now: { ...e.now, id, rev: 0, n: h === "copy" ? [...BE.clash.copyName(e.now.n)].slice(0, ENTRY_LIMITS.name).join("") : e.now.n, blocks: e.now.blocks.map((b: EBlock) => renew(b, newId)) } };
      }
    }
    const d = { ...st.cur, edits: next };
    setClash(null);
    setSt((s) => ({ ...s, cur: d, key: "" }));
    if (!Object.keys(next).length && !changes(d)) {
      await refresh();
      return null;
    }
    return send(d);
  };
  const changes = (d: Draft) => Object.keys(d.edits).length + Object.keys(d.order).length + d.flags.add.length + Object.keys(d.flags.name).length + d.flags.del.length;
  const n = changes(st.cur);
  return {
    base, ctx, world, flags, fl, rows, list, edits, order, marksOf, faults, askN, n, busy, canUndo: st.hist.length > 0, rowsAt, put, putAll, undel, add, copy, del, shift, drop, dropOrder, dropAll, back, flag, flagBad, badFlag, load, stub,
    save: () => send(st.cur), clash, closeClash: () => setClash(null), settle,
  };
}
export type BlockDraft = ReturnType<typeof useBlockDraft>;
