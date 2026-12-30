"use client";
/**
 * 목록 관리의 "고치는 중" — 고친 항목마다 { was: 열었을 때 본 것(rev까지), now: 고친 값 }으로 들고 있어요(D6b 13장).
 * [저장] 전에는 세계에 안 걸려요. 새 항목은 `tmp-` 번호로 서로 가리킬 수 있고, 저장하면 서버가 새 번호로 바꿔 줘요.
 */
import { useMemo, useState } from "react";
import { useToast } from "@/components/common/toast/ToastProvider";
import { useRefreshDoors } from "@/lib/data/useDoor";
import { w_list_save, w_list_uses, w_place_save } from "@/lib/world/data";
import { sameValue, worldNameKey } from "@/lib/world/input";
import type { ListKind } from "@/lib/world/keys";
import { blocks, checkOne, ctxOf, fill, newData, type Fault } from "@/lib/world/lists/check";
import { noPics } from "@/lib/world/lists/pics";
import type { ListBase, ListCtx, Raw } from "@/lib/world/lists/spec";
import type { CfgKey, ListCfg, ListOpen, ListProblem, ListSave, ListUses } from "@/lib/world/lists/types";
import { rowRef, usesNow } from "@/lib/world/lists/uses";
import { newPlace, placeCtx } from "@/lib/world/placeEdit/check";
import { LT } from "@/lib/world/textList";
import { PE } from "@/lib/world/textPlaceEdit";
import { whyText } from "@/lib/world/text";
import { reasonOf } from "../useAct";

export type Edit = { was: ListOpen | null; now: ListOpen; del?: true };
type CfgEdits = ListSave["cfg"];
export type Clash = { items: { id: string; now: ListOpen | null }[]; cfg: { key: CfgKey; now: unknown }[] };

const fresh = () => `tmp-${Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => (b % 36).toString(36)).join("")}`;
const catOf = (x: ListOpen) => (typeof x.d.cat === "string" ? x.d.cat : "");

export function useListDraft(worldId: string, base: ListBase) {
  const toast = useToast();
  const refresh = useRefreshDoors();
  const [edits, setEdits] = useState<Record<string, Edit>>({});
  const [cfg, setCfgs] = useState<CfgEdits>({});
  const [clash, setClash] = useState<Clash | null>(null);
  /** 서버가 돌려준 고칠 것 — 그 항목을 다시 고치면 사라져요 */
  const [told, setTold] = useState<ListProblem[]>([]);
  const [busy, setBusy] = useState(false);

  const all = useMemo(() => Object.values(edits), [edits]);
  const ctx: ListCtx = useMemo(() => {
    const lists = { ...base.lists, ...Object.fromEntries(Object.entries(cfg).map(([k, e]) => [k, e!.to])) };
    return ctxOf({ ...base, lists }, all.filter((e) => e.now.kind !== "skill").map((e) => ({ kind: e.now.kind, id: e.now.id, n: e.now.n, draft: e.now.draft, hidden: e.now.hidden, cat: catOf(e.now), gone: e.del === true })));
  }, [base, cfg, all]);

  /** 고친 항목마다의 고칠 것(막는 것만) — 이름이 겹치는지는 이름표로 미리 */
  const faults = useMemo(() => {
    const out = new Map<string, Fault[]>();
    for (const e of all) {
      if (e.del) continue;
      const got = checkOne(e.now.kind, e.now.id, e.now.n, e.now.d, ctx);
      const bad = blocks(got.faults, e.now.draft);
      if (e.now.kind !== "skill" && got.n && [...ctx.names[e.now.kind]].some(([id, x]) => id !== e.now.id && worldNameKey(x.n) === worldNameKey(got.n)))
        bad.push(e.now.kind === "threshold" ? { k: "at", tab: "base", why: LT.why.same } : { k: "n", tab: "", why: LT.why.taken });
      for (const p of told) if (p.id === e.now.id && !bad.some((f) => f.k === p.k)) bad.push({ k: p.k, tab: "", why: p.why });
      if (bad.length) out.set(e.now.id, bad);
    }
    return out;
  }, [all, ctx, told]);

  /** 고치기 — was와 같아지면 "바뀐 것"에서 빠져요 */
  const put = (open: ListOpen, was: ListOpen | null, patch: Partial<Pick<ListOpen, "n" | "d" | "draft" | "hidden">>) => {
    setTold((t) => t.filter((p) => p.id !== open.id));
    setEdits((prev) => {
      const cur = prev[open.id] ?? { was, now: open };
      const now = { ...cur.now, ...patch };
      const { [open.id]: _gone, ...rest } = prev;
      void _gone;
      if (cur.was && sameValue({ n: now.n, d: fill(now.kind, now.d, ctx), draft: now.draft, hidden: now.hidden }, { n: cur.was.n, d: fill(now.kind, cur.was.d, ctx), draft: cur.was.draft, hidden: cur.was.hidden })) return rest;
      return { ...prev, [open.id]: { ...cur, now, del: undefined } };
    });
  };
  /** 새 항목 — name을 주면 이름만 만든 것(덜 채움) */
  const add = (kind: ListKind, o: { name?: string; d?: Raw; draft?: boolean } = {}): string => {
    const id = fresh();
    const used = new Set([...ctx.names[kind].values()].map((x) => worldNameKey(x.n)));
    let i = 1;
    while (used.has(worldNameKey(LT.fresh(kind, i)))) i++;
    const now: ListOpen = { id, kind, n: o.name ?? (kind === "threshold" ? "" : LT.fresh(kind, i)), d: { ...newData(kind, ctx), ...o.d }, rev: 0, draft: o.draft === true, hidden: false };
    setEdits((prev) => ({ ...prev, [id]: { was: null, now } }));
    return id;
  };
  /** 장소 고르는 칸에서 이름만 만들기(W9-③) — 장소는 다른 화면의 것이라 누르는 순간 덜 채운 장소로 바로 저장돼요. 못 만들었으면 빈 글 */
  const addPlace = async (n: string, d: Raw = {}): Promise<string> => {
    const id = fresh();
    const c = placeCtx({ ...ctx, pl: { id, isArea: false, rows: [] } }, { id, isArea: false });
    const r = await w_place_save(worldId, { items: [{ id, n, isArea: false, rev: 0, draft: true, d: { ...newPlace(false, c), ...d } }] }).catch(() => null);
    const got = r?.ok && r.data.saved ? r.data.ids[id] : undefined;
    if (!got) {
      toast.show((r?.ok && !r.data.saved ? r.data.problems[0]?.why : undefined) ?? PE.madeFail);
      return "";
    }
    await refresh();
    toast.show(PE.made(n, "place"));
    return got;
  };
  const del = (open: ListOpen, was: ListOpen | null) =>
    setEdits((prev) => {
      if (!was && open.rev === 0) return Object.fromEntries(Object.entries(prev).filter(([k]) => k !== open.id));
      return { ...prev, [open.id]: { was: prev[open.id]?.was ?? was, now: prev[open.id]?.now ?? open, del: true } };
    });
  const undo = (id?: string) => {
    setTold((t) => (id ? t.filter((p) => p.id !== id) : []));
    setEdits((prev) => (id ? Object.fromEntries(Object.entries(prev).filter(([k]) => k !== id)) : {}));
    if (!id) setCfgs({});
  };
  const setCfg = <K extends CfgKey>(k: K, to: ListCfg[K]) => {
    setTold((t) => t.filter((p) => !(p.id === "" && p.k === k)));
    setCfgs((prev) => {
      const from = prev[k]?.from ?? base.lists[k];
      const { [k]: _gone, ...rest } = prev;
      void _gone;
      return sameValue(from, to) ? rest : { ...prev, [k]: { from, to } };
    });
  };
  const undoCfg = (k: CfgKey) => {
    setTold((t) => t.filter((p) => !(p.id === "" && p.k === k)));
    setCfgs((prev) => Object.fromEntries(Object.entries(prev).filter(([x]) => x !== k)) as CfgEdits);
  };
  /** 지우거나 빼도 되나 — 저장된 쓰는 곳(서버) + 아직 저장 안 한 고침. saved = 저장된 적이 있는 것. 못 물어봤으면 저장할 때 서버가 다시 봐요 */
  const whoUses = async (at: string, saved: boolean): Promise<ListUses> => {
    const r = saved ? await w_list_uses(worldId, at).catch(() => null) : null;
    return usesNow(at, r?.ok ? r.data : null, all);
  };

  /** 저장 — 됐으면 임시 번호 → 새 번호 */
  const send = async (e: Record<string, Edit>, c: CfgEdits): Promise<Record<string, string> | null> => {
    if (busy || (!Object.keys(e).length && !Object.keys(c).length)) return null;
    setBusy(true);
    const r = await w_list_save(worldId, { items: Object.values(e).map((x) => ({ ...x.now, rev: x.was?.rev ?? 0, ...(x.del ? { del: true as const } : {}) })), cfg: c }).catch(() => null);
    setBusy(false);
    if (r?.ok && r.data.saved) {
      await refresh();
      setEdits({});
      setCfgs({});
      setTold([]);
      setClash(null);
      toast.show(LT.saved);
      return r.data.ids;
    }
    if (r?.ok && !r.data.saved) {
      if (r.data.clash.length || r.data.cfg.length) setClash({ items: r.data.clash, cfg: r.data.cfg });
      else {
        setTold(r.data.problems);
        toast.show(r.data.problems[0]?.why ?? LT.fail);
      }
      return null;
    }
    // 그사이 누가 쓰기 시작한 것 — 지우기 · 빼기만 없던 일로 하고 나머지 고침은 그대로 둬요(막힌 채로 안 남게)
    const used = r && !r.ok ? (r.fields ?? []).filter((f) => f.startsWith("used:") || rowRef(f)) : [];
    if (used.length) {
      const kept: string[] = [];
      const edits2 = { ...e };
      for (const f of used.filter((x) => x.startsWith("used:")).map((x) => x.slice(5))) {
        const x = edits2[f];
        if (!x) continue;
        kept.push(x.now.n);
        if (!x.was || sameValue(x.now, x.was)) delete edits2[f];
        else edits2[f] = { ...x, del: undefined };
      }
      const cfg2 = { ...c } as Record<string, { from: { id: string; n: string }[]; to: { id: string }[] }>;
      for (const { k, id } of used.flatMap((x) => rowRef(x) ?? [])) {
        const x = cfg2[k];
        const at = x?.from.findIndex((y) => y.id === id) ?? -1;
        if (!x || at < 0) continue;
        kept.push(x.from[at]!.n);
        const to = [...x.to];
        to.splice(Math.min(at, to.length), 0, x.from[at]!);
        if (sameValue(x.from, to)) delete cfg2[k];
        else cfg2[k] = { from: x.from, to };
      }
      setEdits(edits2);
      setCfgs(cfg2 as CfgEdits);
      toast.show(kept[0] ? LT.uses.back(kept[0]) : LT.why.used);
      return null;
    }
    toast.show(r && !r.ok && r.fields?.includes("pic") ? LT.why.pic : whyText(r ? reasonOf(r) : undefined, LT.fail));
    return null;
  };

  /** 겹친 것마다 고른 대로 — 덮기 = 본 것을 지금 것으로 바꿔 다시 보냄 · 버리기 = 뺌 */
  const settle = async (keep: Record<string, boolean>): Promise<Record<string, string> | null> => {
    const next = { ...edits };
    for (const c of clash?.items ?? []) {
      const e = next[c.id]!;
      if (!keep[c.id]) delete next[c.id];
      else if (c.now) next[c.id] = { ...e, was: c.now, now: { ...e.now, rev: c.now.rev } };
      else {
        // 남이 지운 것을 내 값으로 — 새 항목으로 다시 만들어요
        delete next[c.id];
        if (!e.del) {
          const id = fresh();
          next[id] = { was: null, now: { ...e.now, d: noPics(e.now.d), id, rev: 0 } };
        }
      }
    }
    const c2 = { ...cfg } as Record<CfgKey, { from: unknown; to: unknown } | undefined>;
    for (const c of clash?.cfg ?? []) {
      if (keep[`cfg:${c.key}`]) c2[c.key] = { from: c.now, to: c2[c.key]!.to };
      else delete c2[c.key];
    }
    setClash(null);
    setEdits(next);
    setCfgs(c2 as CfgEdits);
    if (!Object.keys(next).length && !Object.keys(c2).length) {
      await refresh();
      return null;
    }
    return send(next, c2 as CfgEdits);
  };

  const n = all.length + Object.keys(cfg).length;
  // 목록 설정의 고칠 것 — 빈 이름 · 겹친 이름은 여기서 바로, 나머지는 서버가 돌려준 것
  const names = (l: readonly { n: string }[]) => l.some((x) => !x.n.trim()) || new Set(l.map((x) => x.n.trim())).size < l.length;
  const own = (["cats", "rars", "boards"] as const).find((k) => cfg[k] && names(ctx.lists[k])) ?? (cfg.bond && !ctx.lists.bond.name.trim() ? ("bond" as const) : undefined);
  const back = told.find((p) => p.id === "");
  const cfgBad = back ? { k: back.k as CfgKey, why: back.why } : own ? { k: own, why: "" } : undefined;
  return { base, ctx, edits, cfg, faults, cfgBad, n, busy, put, add, del, undo, setCfg, undoCfg, addPlace, whoUses, save: () => send(edits, cfg), clash, closeClash: () => setClash(null), settle };
}
export type ListDraft = ReturnType<typeof useListDraft>;
