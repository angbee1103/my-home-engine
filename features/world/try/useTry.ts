"use client";
/**
 * 시험 플레이 한 판(W9-⑤-나 · D11-W9-5 5장) — 세계의 자료를 한 번 받고, 그 뒤로는 이 브라우저에서만 돌아요(서버로 가는 것은 아직 안 받은 큰 진입을 여는 읽기뿐).
 * 지금 모습은 걸음마다 쌓아 둬서 [한 걸음 되돌리기]는 앞 모습으로 바꾸기만 해요. 새로 고치면 사라져요.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useToast } from "@/components/common/toast/ToastProvider";
import { useDoor } from "@/lib/data/useDoor";
import type { EntryOpen, FlagRow } from "@/lib/world/blockEdit/form";
import { w_block_open, w_try_base, w_try_char, w_try_more } from "@/lib/world/data";
import { dayLabel } from "@/lib/world/day";
import type { Act } from "@/lib/world/engine/run";
import type { Raw } from "@/lib/world/kit/raw";
import { TRY } from "@/lib/world/limits";
import { listBaseOf } from "@/lib/world/lists/base";
import { ctxOf } from "@/lib/world/lists/check";
import type { ListCtx } from "@/lib/world/lists/spec";
import { whyText } from "@/lib/world/text";
import { TL } from "@/lib/world/textTool";
import { TY } from "@/lib/world/textTry";
import { keyOf, none } from "@/lib/world/tool/form";
import { note } from "@/lib/world/try/board";
import { ME, type Asked, type Cell, type How, type TryBase, type TryChar, type TryReq, type TryRow, type TrySetup } from "@/lib/world/try/form";
import { evenStats, firstPlace, startTry, type TryState } from "@/lib/world/try/state";
import { step, type No } from "@/lib/world/try/step";
import { look, entryRow } from "@/lib/world/try/view";
import { tryWorld, type TryWorld } from "@/lib/world/try/world";
import type { PutTo } from "../tool/useToolDraft";

/** 세계의 자료 — 목록이 크면 나눠서 끝까지 */
function useTryBase(worldId: string, entries: boolean, on: boolean) {
  const q = useDoor("w_try_base", [worldId, entries], () => w_try_base(worldId, entries), on, true);
  const first = q.data?.ok ? q.data.data : null;
  const [got, setGot] = useState<{ of: TryBase; list: TryRow[]; next: number | null; fail: boolean } | null>(null);
  const now = got && got.of === first ? got : null;
  const next = now ? now.next : (first?.next ?? null);
  const fail = now?.fail === true;
  useEffect(() => {
    if (!first || next === null || fail) return;
    let off = false;
    void w_try_more(worldId, next).catch(() => null).then((r) => {
      if (off) return;
      const had = now?.list ?? [];
      setGot(r?.ok ? { of: first, list: [...had, ...r.data.list], next: r.data.next, fail: false } : { of: first, list: had, next, fail: true });
    });
    return () => { off = true; };
  }, [first, next, fail, worldId, now]);
  const base = useMemo(() => (first && next === null ? { ...first, list: now ? [...first.list, ...now.list] : first.list, next: null } : null), [first, next, now]);
  return { base, fail: fail || q.data?.ok === false || q.isError, again: () => { if (fail && now) setGot({ ...now, fail: false }); else void q.refetch(); } };
}

export type Session = { w: TryWorld; /** 시작할 때의 세계 — 편집기에서 그사이 고쳤나 */ src: TryWorld; c: ListCtx; hist: { st: TryState; key: string }[]; copied: TryChar | null };
type Pending = { req: TryReq; ask: Asked; cells: Cell[]; key: string };
export type TryIn = {
  worldId: string; on: boolean;
  /** 블록 편집기에서 — 저장 안 한 진입과 플래그 그대로 */ own?: { entries: readonly EntryOpen[]; flags: readonly FlagRow[]; /** 보고 있던 진입 */ entry: string };
  /** 지나온 블록을 눌렀을 때 — 안 주면 새 탭의 블록 편집기로 */ onBlock?: (entry: string, block: string) => void;
};
const SET_0: Omit<TrySetup, "place"> = { entry: "", judge: "roll", luck: "roll", who: "even", mates: 0, stats: {}, bars: {}, bag: [], copy: "", day: 1, tz: 0, lv: {}, on: [] };

export function useTry({ worldId, on, own, onBlock }: TryIn) {
  const toast = useToast();
  const { base, fail, again } = useTryBase(worldId, !own, on);
  const [more, setMore] = useState<Record<string, EntryOpen>>({});
  const entries = useMemo(() => (own ? own.entries : (base?.entries ?? []).map((e) => (e.lazy ? (more[e.id] ?? e) : e))), [own, base, more]);
  const flags = own?.flags ?? base?.flags;
  const w = useMemo(() => (base && flags ? tryWorld(base, entries, flags) : null), [base, entries, flags]);
  const c = useMemo(
    () => (base && flags ? ctxOf(listBaseOf(base.rules, { skills: 0, names: base.list.map((r) => ({ ...r, cat: (r.data as Raw | null)?.cat })), flags: flags.map((f) => ({ id: f.id, name: f.n })), places: base.places, chars: [] })) : null),
    [base, flags],
  );
  const [set1, setSet1] = useState<Partial<TrySetup>>({});
  const set = useMemo((): TrySetup | null => {
    if (!w || !base) return null;
    const e = own ? entries.find((x) => x.id === own.entry) : undefined;
    const d = { ...SET_0, place: e?.place ?? firstPlace(w), entry: e?.id ?? "", stats: evenStats(w.defs.rules), day: base.day, on: base.on, lv: Object.fromEntries(base.lvs.map(([f, , n]) => [f, Math.max(n, ...base.lvs.filter((x) => x[0] === f).map((x) => x[2]))])), ...set1 };
    // 그사이 없어진 장소 · 진입은 고르지 않은 것으로
    return { ...d, place: d.place && !w.set.by.has(d.place) ? "" : d.place, entry: d.entry && !w.open.has(d.entry) ? "" : d.entry };
  }, [w, base, set1, own, entries]);
  const [se, setSe] = useState<Session | null>(null);
  const [ask, setAsk] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);
  const how: How | null = set && { judge: set.judge, luck: set.luck };

  const say = (n: No) => toast.show(n.tool ? TL.whys[n.tool] : n.msg || whyText(n.why, TY.fail));
  /** 걸음 하나 — 같은 칸을 이어 고치는 것은 한 걸음으로 묶여요(key) */
  const go = (x: Session, req: TryReq, cells: Cell[] = [], key = "", h: How = how!): boolean => {
    const st = x.hist.at(-1)!.st;
    const r = step(x.w, st, req, h, cells);
    if (r.ok) {
      setAsk(null);
      const last = x.hist.at(-1)!;
      const hist = key && last.key === key && x.hist.length > 1 ? x.hist.slice(0, -1) : x.hist;
      setSe({ ...x, hist: [...hist, { st: r.st, key }].slice(-TRY.undo - 1) });
      return true;
    }
    setSe(x);
    if ("ask" in r) setAsk({ req, ask: r.ask, cells: r.cells, key });
    else {
      setAsk(null);
      say(r.no);
    }
    return false;
  };
  const act = (req: TryReq, key = "") => (se ? go(se, req, [], key) : false);

  /** 아직 안 받은 큰 진입이면 받아서 세계를 다시 만들어요 */
  const filled = async (x: TryWorld, id: string): Promise<TryWorld | null> => {
    const o = x.open.get(id);
    if (!o?.lazy) return x;
    setBusy(true);
    const r = await w_block_open(worldId, id).catch(() => null);
    setBusy(false);
    if (!r?.ok || !r.data) return toast.show(TY.lost), null;
    const e = r.data;
    setMore((m) => ({ ...m, [id]: e }));
    return tryWorld(base!, x.order.map((k) => (k === id ? e : x.open.get(k)!)), x.flags);
  };
  const pressEntry = async (x: Session, entry: string, char: string, force: boolean) => {
    const w1 = await filled(x.w, entry);
    if (w1) go({ ...x, w: w1 }, { t: "press", entry, char, ...(force ? { force } : {}) });
  };
  const begin = (copied: TryChar | null) => {
    if (!w || !c || !set) return;
    const st = startTry(w, set, copied, Date.now());
    const x0 = look(w, st);
    note(st, st.at, TY.began(w.allPlaces.get(set.place)?.name || TY.noPlace, dayLabel(x0.wk.dayRules, st.day), set.mates));
    const x: Session = { w, src: w, c, hist: [{ st, key: "" }], copied };
    setAsk(null);
    setSe(x);
    const e = set.entry ? w.entry(set.entry) : undefined;
    if (e) void pressEntry(x, e.id, ME, entryRow(w, x0, e, ME, c).st !== "open");
  };
  const start = async () => {
    if (!set || busy) return;
    if (set.who !== "copy") return begin(null);
    setBusy(true);
    const r = await w_try_char(worldId, set.copy).catch(() => null);
    setBusy(false);
    if (r?.ok) begin(r.data);
    else toast.show(TY.copyFail);
  };

  const st = se?.hist.at(-1)?.st ?? null;
  // 카드에 넘기는 함수는 늘 같은 것으로(줄마다 다시 그리지 않게) — 부르는 때의 지금 모습에서 해요
  const live = useRef(act);
  useEffect(() => { live.current = act; });
  const answer = useCallback(async (block: string, a: Act, char: string | null) => void live.current({ t: "answer", block, act: a, char }), []);

  /** 옆 칸에서 바로 바꾸기 — GM 도구의 칸이 쓰는 모양 */
  const putTo: PutTo = {
    now: true, puts: {}, drop: () => undefined,
    was: (p, vals) => vals[keyOf(p)] ?? none(p.k), val: (p, vals) => vals[keyOf(p)] ?? none(p.k),
    put: (p, vals, to) => {
      const was = vals[keyOf(p)] ?? none(p.k);
      if (was === to) return false;
      const room = se?.hist.at(-1)!.st.rooms.some((r) => r.id === p.at);
      const key = typeof to === "number" ? keyOf(p) : "";
      if (p.k === "flag") return act({ t: "flag", key: p.at ? `${p.x}@${room ? "r:" : ""}${p.at}` : p.x, on: to === true });
      if (p.k === "cnt") return act({ t: "cnt", key: p.x, to: Number(to) });
      if (p.k === "day") return act({ t: "day", to: Number(to) }, key);
      if (p.k === "tz") return act({ t: "tz", to: Number(to) });
      return act({ t: "put", puts: [{ ...p, was, to }] }, key);
    },
    give: (at, x, g, n) => act({ t: "put", puts: [{ k: "item", at, x, g, was: 0, to: n }] }),
  };
  return {
    worldId, base, w, c, set, fail, again, busy, own: !!own, onBlock,
    edit: (p: Partial<TrySetup>) => setSet1((x) => ({ ...x, ...p })),
    se, st, ask, stale: !!own && !!se && !!w && se.src !== w, start: () => void start(), restart: () => (se ? begin(se.copied) : undefined), stop: () => (setSe(null), setAsk(null)),
    canUndo: !!ask || (se?.hist.length ?? 0) > 1, undo: () => (ask ? setAsk(null) : setSe((x) => (x && x.hist.length > 1 ? { ...x, hist: x.hist.slice(0, -1) } : x))),
    act, answer, press: (entry: string, char: string, force: boolean) => void (se && pressEntry(se, entry, char, force)),
    reply: (cell: Cell) => { if (se && ask) void go(se, ask.req, [...ask.cells, cell], ask.key); }, cancel: () => setAsk(null),
    see: (room: string) => setSe((x) => (x ? { ...x, hist: [...x.hist.slice(0, -1), { st: { ...x.hist.at(-1)!.st, at: room }, key: "" }] } : x)),
    putTo,
  };
}
export type Try = ReturnType<typeof useTry>;
