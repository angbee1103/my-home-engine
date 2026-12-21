"use client";
/**
 * 세계 설정의 "고치는 중" 값 — 바뀐 칸만 { from: 내가 고치기 시작할 때 본 값, to: 새 값 }으로 들고 있어요.
 * from은 처음 고친 순간에 굳어요: 그사이 다른 GM이 저장해 화면의 자료가 새로 와도, 서버가 "내가 본 값과 달라요"를 알아챌 수 있게.
 */
import { useCallback, useMemo, useState } from "react";
import { useRefreshDoors } from "@/lib/data/useDoor";
import { w_save } from "@/lib/world/data";
import { sameValue } from "@/lib/world/input";
import { WT, whyText } from "@/lib/world/text";
import type { WorldDetail, WorldFieldKey, WorldFields, WorldPatch } from "@/lib/world/types";
import { useToast } from "@/components/common/toast/ToastProvider";
import { reasonOf } from "../useAct";
import { errorsOf, fieldsOf, type Edits } from "./fields";

export type Clash = { key: WorldFieldKey; now: unknown; mine: unknown };

export function useWorldDraft(d: WorldDetail) {
  const toast = useToast();
  const refresh = useRefreshDoors();
  const [edits, setEdits] = useState<Edits>({});
  const [taken, setTaken] = useState<string | null>(null);
  const [clash, setClash] = useState<Clash[] | null>(null);
  const [busy, setBusy] = useState(false);

  const saved = useMemo(() => fieldsOf(d), [d]);
  const now = useMemo(() => {
    const out = { ...saved } as Record<WorldFieldKey, unknown>;
    for (const [k, e] of Object.entries(edits)) out[k as WorldFieldKey] = e!.to;
    return out as WorldFields;
  }, [saved, edits]);
  const changed = Object.keys(edits) as WorldFieldKey[];
  const errors = errorsOf(now, edits, taken);

  const set = useCallback(
    (patch: Partial<WorldFields>) =>
      setEdits((prev) => {
        const next = { ...prev } as Record<WorldFieldKey, { from: unknown; to: unknown } | undefined>;
        for (const [k, to] of Object.entries(patch) as [WorldFieldKey, unknown][]) {
          const from = prev[k] ? prev[k]!.from : saved[k];
          if (sameValue(from, to)) delete next[k];
          else next[k] = { from, to };
        }
        return next as Edits;
      }),
    [saved],
  );
  const undo = useCallback((k?: WorldFieldKey) => setEdits((prev) => (k ? (Object.fromEntries(Object.entries(prev).filter(([x]) => x !== k)) as Edits) : {})), []);

  const send = async (e: Edits): Promise<boolean> => {
    if (busy || !Object.keys(e).length) return false;
    setBusy(true);
    const r = await w_save(d.id, e as WorldPatch).catch(() => null);
    setBusy(false);
    if (r?.ok && r.data.saved) {
      await refresh();
      setEdits({});
      setTaken(null);
      setClash(null);
      toast.show(WT.set.saved);
      return true;
    }
    if (r?.ok && !r.data.saved) {
      setClash(r.data.conflicts.map((c) => ({ key: c.key, now: c.now, mine: e[c.key]?.to })));
      return false;
    }
    if (r && !r.ok && r.fields?.includes("name_taken")) setTaken(now.name.trim());
    if (r && !r.ok && ["people_over", "per_char_over", "rules_locked", "bag_held"].includes(r.reason ?? "")) await refresh();
    toast.show(r && !r.ok && r.fields?.includes("name_taken") ? WT.nameDup : whyText(r ? reasonOf(r) : undefined, WT.failed));
    return false;
  };

  /** 겹친 칸마다 고른 대로: 덮기 = "본 값"을 지금 값으로 바꿔 다시 보냄 · 버리기 = 그 칸을 뺌 */
  const settle = async (keep: Partial<Record<WorldFieldKey, boolean>>) => {
    const next = { ...edits } as Record<WorldFieldKey, { from: unknown; to: unknown } | undefined>;
    for (const c of clash ?? []) {
      if (keep[c.key]) next[c.key] = { from: c.now, to: c.mine };
      else delete next[c.key];
    }
    setClash(null);
    setEdits(next as Edits);
    if (Object.keys(next).length) await send(next as Edits);
    else await refresh();
  };

  return { saved, now, edits, changed, errors, set, undo, busy, save: () => send(edits), clash, closeClash: () => setClash(null), settle };
}
export type WorldDraft = ReturnType<typeof useWorldDraft>;
