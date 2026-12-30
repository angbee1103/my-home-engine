"use client";
/**
 * 장소 · 지도 편집의 "고치는 중"(W9-③) — 약속은 목록 관리(lists/useListDraft.ts)와 같아요: 고친 장소마다 { was: 열었을 때 본 것, now: 고친 값 }.
 * [저장] 전에는 세계에 안 걸려요. 새 장소 · 새 플래그는 `tmp-` 번호로 서로 가리킬 수 있고, 저장하면 서버가 새 번호로 바꿔 줘요.
 * 장소는 300곳까지라 통째로 들고 있어요 — 점검 · 고르는 칸 · 지도가 모두 고치는 중의 모습(list)을 봐요.
 */
import { useMemo, useState } from "react";
import { useToast } from "@/components/common/toast/ToastProvider";
import { useRefreshDoors } from "@/lib/data/useDoor";
import { w_place_save, w_place_uses } from "@/lib/world/data";
import { sameValue, worldNameKey } from "@/lib/world/input";
import { fillAll, type Fault } from "@/lib/world/lists/check";
import type { Raw } from "@/lib/world/lists/spec";
import { checkPlace, newPlace, placeBaseCtx, placeBlocks, placeCtx, placeMarks, type PlaceWorld } from "@/lib/world/placeEdit/check";
import { areaOf, noPlacePics, placeUsesIn, tidyLinks, type MapSet, type PlaceBase, type PlaceOpen, type PlaceProblem, type PlaceUses } from "@/lib/world/placeEdit/form";
import { placeFields } from "@/lib/world/placeEdit/spec";
import { whyText } from "@/lib/world/text";
import { LT } from "@/lib/world/textList";
import { PE } from "@/lib/world/textPlaceEdit";
import { reasonOf } from "../useAct";

export type PlaceEdit = { was: PlaceOpen | null; now: PlaceOpen; del?: true };
type Edits = Record<string, PlaceEdit>;
type MapEdits = { from: MapSet; to: MapSet } | null;
export type PlaceClash = { items: { id: string; now: PlaceOpen | null }[]; map?: MapSet };
type Patch = Partial<Pick<PlaceOpen, "n" | "d" | "draft">>;

const fresh = () => `tmp-${Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => (b % 36).toString(36)).join("")}`;
export const usedNow = (u: PlaceUses): boolean => u.refs.length > 0 || u.rooms > 0 || u.built > 0 || u.run > 0;

export function usePlaceDraft(worldId: string, base: PlaceBase) {
  const toast = useToast();
  const refresh = useRefreshDoors();
  const [edits, setEdits] = useState<Edits>({});
  const [map, setMapEdit] = useState<MapEdits>(null);
  const [newFlags, setFlags] = useState<{ id: string; n: string }[]>([]);
  const [clash, setClash] = useState<PlaceClash | null>(null);
  /** 서버가 돌려준 고칠 것 — 그 장소를 다시 고치면 사라져요 */
  const [told, setTold] = useState<PlaceProblem[]>([]);
  const [busy, setBusy] = useState(false);

  const mapNow = map?.to ?? base.map;
  /** 지울 것까지 넣은 줄(목록) · 뺀 줄(그 밖의 모두) */
  const rows = useMemo(() => tidyLinks([...base.places.map((p) => edits[p.id]?.now ?? p), ...Object.values(edits).filter((e) => !e.was && !base.places.some((p) => p.id === e.now.id)).map((e) => e.now)]), [base.places, edits]);
  const list = useMemo(() => rows.filter((p) => !edits[p.id]?.del), [rows, edits]);
  /** 쓰이는 새 플래그만 — 만들었다가 떼어 낸 것은 저장에 안 들어가요 */
  const flags = useMemo(() => (newFlags.length ? newFlags.filter((f) => Object.values(edits).some((e) => !e.del && JSON.stringify(e.now.d).includes(`"${f.id}"`))) : newFlags), [newFlags, edits]);
  const ctx = useMemo(() => placeBaseCtx(base.base, list, newFlags), [base.base, list, newFlags]);
  const mapOn = base.base.sys.map;
  const world: PlaceWorld = useMemo(() => ({ list, ways: base.ways, opened: new Set(base.opened), mapOn, linkOnly: !mapOn || mapNow.linkOnly }), [list, base.ways, base.opened, mapOn, mapNow.linkOnly]);
  const marks = useMemo(() => placeMarks(world), [world]);

  const faults = useMemo(() => {
    const out = new Map<string, Fault[]>();
    for (const e of Object.values(edits)) {
      const now = list.find((p) => p.id === e.now.id);
      if (!now) continue;
      const bad = placeBlocks(checkPlace(now, ctx, world).faults, now.draft);
      for (const p of told) if (p.id === now.id && !bad.some((f) => f.k === p.k)) bad.push({ k: p.k, tab: "", why: p.why });
      if (bad.length) out.set(now.id, bad);
    }
    return out;
  }, [edits, list, ctx, world, told]);

  const same = (a: PlaceOpen, b: PlaceOpen) => {
    const d = (o: PlaceOpen) => fillAll(placeFields(o.isArea), o.d, placeCtx(ctx, o));
    return a.n === b.n && a.draft === b.draft && sameValue(d(a), d(b));
  };
  /** 고치기 — was와 같아지면 "바뀐 것"에서 빠져요. 지역을 바꾸면 이 장소의 연결과 "나갈 수 있음"을 비워요(다른 겹끼리는 못 이어요) */
  const put = (open: PlaceOpen, patch: Patch) => {
    setTold((t) => t.filter((p) => p.id !== open.id));
    const next = { ...open, ...patch };
    const moved = areaOf(next) !== areaOf(open);
    if (moved) {
      const linked = list.some((p) => (p.id === open.id ? (p.d.links as unknown[] | undefined)?.length : JSON.stringify(p.d.links ?? []).includes(`"${open.id}"`)));
      next.d = { ...next.d, links: [], can_exit: false, kick_to: "" };
      if (linked) toast.show(PE.areaMoved);
    }
    setEdits((prev) => {
      const cur = prev[open.id] ?? { was: open, now: open };
      if (cur.was && same(next, cur.was)) return Object.fromEntries(Object.entries(prev).filter(([k]) => k !== open.id));
      return { ...prev, [open.id]: { was: cur.was, now: next } };
    });
  };
  const freshName = (isArea: boolean) => {
    const used = new Set(rows.map((p) => worldNameKey(p.n)));
    let i = 1;
    while (used.has(worldNameKey(PE.fresh(isArea, i)))) i++;
    return PE.fresh(isArea, i);
  };
  const add = (isArea: boolean, o: { n?: string; d?: Raw; draft?: boolean } = {}): string => {
    const id = fresh();
    const now: PlaceOpen = { id, isArea, rev: 0, draft: o.draft === true, n: o.n ?? freshName(isArea), d: { ...newPlace(isArea, placeCtx(ctx, { id, isArea })), ...o.d } };
    setEdits((prev) => ({ ...prev, [id]: { was: null, now } }));
    return id;
  };
  /** 새 플래그 — 같은 이름이 있으면 그것을 골라요(세계 전체에 하나) */
  const addFlag = (n: string): string => {
    const got = ctx.flags.find((f) => worldNameKey(f.n) === worldNameKey(n));
    if (got) return got.id;
    const id = fresh();
    setFlags((prev) => [...prev, { id, n }]);
    return id;
  };
  const del = (open: PlaceOpen) =>
    setEdits((prev) => {
      const cur = prev[open.id] ?? { was: open, now: open };
      return cur.was ? { ...prev, [open.id]: { ...cur, del: true } } : Object.fromEntries(Object.entries(prev).filter(([k]) => k !== open.id));
    });
  const undo = (id?: string) => {
    setTold((t) => (id ? t.filter((p) => p.id !== id) : []));
    setEdits((prev) => (id ? Object.fromEntries(Object.entries(prev).filter(([k]) => k !== id)) : {}));
    if (id) return;
    setMapEdit(null);
    setFlags([]);
  };
  const setMap = (o: Partial<MapSet>) => {
    setTold((t) => t.filter((p) => p.id !== ""));
    setMapEdit((prev) => {
      const from = prev?.from ?? base.map;
      const to = { ...(prev?.to ?? base.map), ...o };
      return sameValue(from, to) ? null : { from, to };
    });
  };
  const undoMap = () => (setTold((t) => t.filter((p) => p.id !== "")), setMapEdit(null));
  /** 지워도 되나 — 저장된 쓰는 곳(서버) + 고치는 중까지 얹은 장소끼리의 것. 못 물어봤으면 저장할 때 서버가 다시 봐요 */
  const whoUses = async (open: PlaceOpen): Promise<PlaceUses> => {
    const r = open.rev ? await w_place_uses(worldId, open.id).catch(() => null) : null;
    const out = r?.ok ? r.data : { refs: [], rooms: 0, built: 0, run: 0 };
    return { ...out, refs: [...placeUsesIn(open.id, list, mapNow.start), ...out.refs] };
  };

  const send = async (e: Edits, m: MapEdits): Promise<Record<string, string> | null> => {
    if (busy || (!Object.keys(e).length && !m)) return null;
    setBusy(true);
    // 겹이 달라져서 떨어진 연결까지 화면에 보이는 그대로 보내요
    const live = new Map(tidyLinks([...base.places.filter((p) => !e[p.id]), ...Object.values(e).map((x) => x.now)]).map((p) => [p.id, p]));
    const items = Object.values(e).map((x) => ({ ...live.get(x.now.id)!, rev: x.was?.rev ?? 0, ...(x.del ? { del: true as const } : {}) }));
    const r = await w_place_save(worldId, { items, ...(m ? { map: m } : {}), ...(flags.length ? { flags } : {}) }).catch(() => null);
    setBusy(false);
    if (r?.ok && r.data.saved) {
      await refresh();
      setEdits({});
      setMapEdit(null);
      setFlags([]);
      setTold([]);
      setClash(null);
      toast.show(LT.saved);
      return r.data.ids;
    }
    if (r?.ok && !r.data.saved) {
      if (r.data.clash.length || r.data.map) setClash({ items: r.data.clash, map: r.data.map });
      else {
        setTold(r.data.problems);
        toast.show(r.data.problems[0]?.why ?? LT.fail);
      }
      return null;
    }
    // 그사이 누가 쓰기 시작한 장소 — 지우기만 없던 일로 하고 나머지 고침은 그대로 둬요
    const used = r && !r.ok ? (r.fields ?? []).filter((f) => f.startsWith("used:")).map((f) => f.slice(5)) : [];
    const back = used.flatMap((id) => (e[id] ? [e[id]] : []));
    if (back.length) {
      setEdits(Object.fromEntries(Object.entries(e).flatMap(([k, x]): [string, PlaceEdit][] => (!used.includes(k) ? [[k, x]] : !x.was || same(x.now, x.was) ? [] : [[k, { was: x.was, now: x.now }]]))));
      toast.show(PE.uses.back(back[0]!.now.n));
      return null;
    }
    toast.show(r && !r.ok && r.fields?.includes("pic") ? LT.why.pic : whyText(r ? reasonOf(r) : undefined, LT.fail));
    return null;
  };

  /** 겹친 것마다 고른 대로 — 덮기 = 본 것을 지금 것으로 바꿔 다시 보냄 · 버리기 = 뺌. 남이 지운 장소를 덮으면 새 장소로 다시 만들어요 */
  const settle = async (keep: Record<string, boolean>): Promise<Record<string, string> | null> => {
    const next = { ...edits };
    for (const c of clash?.items ?? []) {
      const e = next[c.id];
      if (!e) continue;
      delete next[c.id];
      if (!keep[c.id]) continue;
      if (c.now) next[c.id] = { ...e, was: c.now, now: { ...e.now, rev: c.now.rev } };
      else if (!e.del) {
        const id = fresh();
        next[id] = { was: null, now: { ...e.now, d: noPlacePics(e.now.d), id, rev: 0 } };
      }
    }
    const m = clash?.map && map ? (keep.map ? { from: clash.map, to: map.to } : null) : map;
    setClash(null);
    setEdits(next);
    setMapEdit(m);
    if (!Object.keys(next).length && !m) {
      await refresh();
      return null;
    }
    return send(next, m);
  };

  const cfgBad = told.find((p) => p.id === "")?.why;
  const n = Object.keys(edits).length + (map ? 1 : 0) + flags.length;
  return { base, ctx, world, list, rows, marks, faults, edits, map, mapNow, mapOn, flags, cfgBad, n, busy, put, add, addFlag, del, undo, setMap, undoMap, whoUses, save: () => send(edits, map), clash, closeClash: () => setClash(null), settle };
}
export type PlaceDraft = ReturnType<typeof usePlaceDraft>;
