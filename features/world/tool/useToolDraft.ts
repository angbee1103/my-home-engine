"use client";
/**
 * 바꿀 것을 모아 두는 곳(W9-⑤ · 시안 11-7) — [적용] 전에는 세계에 안 걸려요. 값 하나 = 바꿀 것 하나(열쇠 keyOf).
 * 원래 값으로 돌리면 바꿀 것에서 저절로 빠져요. 그사이 값이 바뀌었으면 문이 아무것도 적용하지 않고 지금 값을 주고, 여기서 "원래"를 그 값으로 고쳐요(R62)
 */
import { useState } from "react";
import { useToast } from "@/components/common/toast/ToastProvider";
import { useRefreshDoors } from "@/lib/data/useDoor";
import { w_tool_save } from "@/lib/world/data";
import { TOOL } from "@/lib/world/limits";
import { whyText } from "@/lib/world/text";
import { TL } from "@/lib/world/textTool";
import { keyOf, none, type ToolMany, type ToolPut, type ToolVal, type ToolWhy } from "@/lib/world/tool/form";
import { reasonOf } from "../useAct";

export type Held = ToolPut & { /** 그사이 바뀐 것 — 처음에 본 값 */ first?: ToolVal; stuck?: ToolWhy };
export type HeldMany = ToolMany & { id: number };
export type Spot = Pick<ToolPut, "k" | "at" | "x">;
type Vals = Record<string, ToolVal>;

export function useToolDraft(worldId: string) {
  const toast = useToast();
  const refresh = useRefreshDoors();
  const [puts, setPuts] = useState<Record<string, Held>>({});
  const [many, setMany] = useState<HeldMany[]>([]);
  const [seq, setSeq] = useState(1);
  const [busy, setBusy] = useState(false);
  const list = Object.values(puts);

  const was = (p: Spot, vals: Vals): ToolVal => vals[keyOf(p)] ?? none(p.k);
  /** 지금 화면에 보일 값 — 바꿀 것이 있으면 그 값 */
  const val = (p: Spot, vals: Vals): ToolVal => puts[keyOf(p)]?.to ?? was(p, vals);
  const room = (key: string) => (key in puts || list.length < TOOL.puts ? true : (toast.show(TL.full80), false));
  const put = (p: Spot, vals: Vals, to: ToolVal): boolean => {
    const key = keyOf(p);
    const now = puts[key]?.was ?? was(p, vals);
    if (to === now) return drop(key), false;
    if (!room(key)) return false;
    setPuts((s) => ({ ...s, [key]: { ...p, was: now, to } }));
    return true;
  };
  /** 아이템 주기 — 같은 것을 또 넣으면 개수가 더해져요 */
  const give = (at: string, x: string, g: number | null, n: number): boolean => {
    const key = keyOf({ k: "item", at, x, g });
    if (!room(key)) return false;
    setPuts((s) => ({ ...s, [key]: { k: "item", at, x, g, was: 0, to: Math.min(TOOL.give.max, Number(s[key]?.to ?? 0) + n) } }));
    return true;
  };
  const drop = (key: string) => setPuts((s) => Object.fromEntries(Object.entries(s).filter(([k]) => k !== key)));
  const addMany = (m: ToolMany): boolean => {
    if (many.length >= TOOL.many) return toast.show(TL.fullMany), false;
    setMany((l) => [...l, { ...m, id: seq }]);
    setSeq(seq + 1);
    return true;
  };
  const clear = () => (setPuts({}), setMany([]));

  /** 한 번에 적용 — 다 됐으면 true */
  const save = async (why: string, tell: boolean): Promise<boolean> => {
    if (busy) return false;
    setBusy(true);
    const bare = list.map((p): ToolPut => ({ k: p.k, at: p.at, x: p.x, was: p.was, to: p.to, ...(p.k === "item" ? { g: p.g ?? null } : {}) }));
    const r = await w_tool_save(worldId, { puts: bare, many: many.map((m) => ({ how: m.how, room: m.room, chars: m.chars, what: m.what, x: m.x, g: m.g, n: m.n })), why, tell }).catch(() => null);
    const got = r?.ok ? r.data : null;
    if (got?.saved) clear();
    else if (got) {
      const moved = new Map(got.moved.map((m) => [m.key, m.now]));
      const stuck = new Map(got.stuck.map((m) => [m.key, m.why]));
      setPuts((s) =>
        Object.fromEntries(
          Object.entries(s).flatMap(([k, p]) => {
            const now = moved.get(k);
            const next: Held = { ...p, stuck: stuck.get(k), ...(now === undefined ? {} : { was: now, first: p.first ?? p.was }) };
            return next.to === next.was && p.k !== "item" ? [] : [[k, next]]; // 그사이 누가 같은 값으로 바꿔 뒀으면 할 일이 없어요
          }),
        ),
      );
    }
    await refresh();
    setBusy(false);
    if (got?.saved) {
      const skip = got.skip.map((x) => `${x.n} (${TL.whys[x.why]})`).join(" · ");
      toast.show([TL.saved(got.n, got.told), skip ? TL.skipped(skip) : ""].filter(Boolean).join(" · "));
      return true;
    }
    toast.show(got ? (got.moved.length ? TL.movedTop : TL.stuckTop) : whyText(r ? reasonOf(r) : undefined, TL.failed));
    return false;
  };
  return { puts, list, many, n: list.length + many.length, busy, val, was, put, give, drop, addMany, dropMany: (id: number) => setMany((l) => l.filter((m) => m.id !== id)), clear, save };
}
export type ToolDraft = ReturnType<typeof useToolDraft>;
/** 고치는 칸이 쓰는 것만 — now = 모으지 않고 누르는 대로 바로(시험 플레이 W9-⑤-나) */
export type PutTo = Pick<ToolDraft, "puts" | "val" | "was" | "put" | "give" | "drop"> & { now?: true };
